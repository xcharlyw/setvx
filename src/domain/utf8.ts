/**
 * Streaming UTF-8 decoder: bytes arrive in chunks and a multi-byte character
 * may be split across two chunks. Invalid sequences become U+FFFD.
 * (Hermes has no TextDecoder with `stream: true`, so this is done by hand.)
 */
export class Utf8StreamDecoder {
  private pending: number[] = [];
  private bomChecked = false;

  decode(chunk: Uint8Array, final = false): string {
    let bytes: Uint8Array = chunk;
    if (this.pending.length) {
      const merged = new Uint8Array(this.pending.length + chunk.length);
      merged.set(this.pending, 0);
      merged.set(chunk, this.pending.length);
      bytes = merged;
      this.pending = [];
    }
    let i = 0;
    if (!this.bomChecked && bytes.length >= 3) {
      this.bomChecked = true;
      if (bytes[0] === 0xef && bytes[1] === 0xbb && bytes[2] === 0xbf) i = 3;
    } else if (!this.bomChecked && final) {
      this.bomChecked = true;
    } else if (!this.bomChecked) {
      // Too short to tell yet: keep for the next chunk.
      this.pending = Array.from(bytes);
      return "";
    }

    const units = new Uint16Array(bytes.length);
    let n = 0;
    const len = bytes.length;
    while (i < len) {
      const b = bytes[i];
      if (b < 0x80) {
        units[n++] = b;
        i++;
        continue;
      }
      let need: number;
      let cp: number;
      let min: number;
      if (b >= 0xc2 && b <= 0xdf) {
        need = 1;
        cp = b & 0x1f;
        min = 0x80;
      } else if (b >= 0xe0 && b <= 0xef) {
        need = 2;
        cp = b & 0x0f;
        min = 0x800;
      } else if (b >= 0xf0 && b <= 0xf4) {
        need = 3;
        cp = b & 0x07;
        min = 0x10000;
      } else {
        units[n++] = 0xfffd;
        i++;
        continue;
      }
      if (!final && i + need >= len) {
        // Incomplete sequence at the end of a chunk: wait for more bytes,
        // unless what we have is already invalid.
        let ok = true;
        for (let k = 1; i + k < len; k++) if ((bytes[i + k] & 0xc0) !== 0x80) ok = false;
        if (ok) {
          this.pending = Array.from(bytes.subarray(i));
          break;
        }
      }
      let valid = true;
      let k = 1;
      for (; k <= need; k++) {
        if (i + k >= len) {
          valid = false;
          break;
        }
        const c = bytes[i + k];
        if ((c & 0xc0) !== 0x80) {
          valid = false;
          break;
        }
        cp = (cp << 6) | (c & 0x3f);
      }
      if (!valid || cp < min || cp > 0x10ffff || (cp >= 0xd800 && cp <= 0xdfff)) {
        units[n++] = 0xfffd;
        i += Math.max(1, k);
        continue;
      }
      if (cp >= 0x10000) {
        const v = cp - 0x10000;
        units[n++] = 0xd800 + (v >> 10);
        units[n++] = 0xdc00 + (v & 0x3ff);
      } else {
        units[n++] = cp;
      }
      i += need + 1;
    }
    return unitsToString(units, n);
  }
}

function unitsToString(units: Uint16Array, n: number): string {
  let out = "";
  const STEP = 8192;
  for (let s = 0; s < n; s += STEP) {
    out += String.fromCharCode.apply(null, Array.from(units.subarray(s, Math.min(n, s + STEP))));
  }
  return out;
}
