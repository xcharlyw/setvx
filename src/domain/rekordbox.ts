/**
 * Streaming parser for Rekordbox collection XML (File → Export Collection in
 * xml format). Text is pushed in chunks of any size; only the parts SetVX
 * needs are kept: tracks (title, artist, BPM, key, duration, location) and
 * playlists with their order and folder path.
 *
 * Pure TypeScript, no I/O: src/lib/rekordboxFile.ts feeds it from disk.
 */

export interface RbTrack {
  trackId: string;
  title: string;
  artist: string;
  bpm: number | null;
  key: string | null;
  durationSec: number | null;
  location: string | null;
}

export interface RbPlaylist {
  /** Folder names from the root down, then the playlist name. */
  path: string[];
  name: string;
  /** TrackIDs in playlist order (unresolved entries are dropped). */
  trackIds: string[];
  /** Entries that point at no track in the collection. */
  missing: number;
}

export interface RbLibrary {
  product: string | null;
  version: string | null;
  tracks: Map<string, RbTrack>;
  playlists: RbPlaylist[];
}

export class RekordboxError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "RekordboxError";
  }
}

const NOT_REKORDBOX =
  "This is not a Rekordbox collection. In Rekordbox choose File → Export Collection in xml format, then pick that file.";

const ENTITY_RE = /&(#x[0-9a-fA-F]+|#[0-9]+|amp|lt|gt|quot|apos);/g;

export function decodeEntities(s: string): string {
  if (s.indexOf("&") < 0) return s;
  return s.replace(ENTITY_RE, (_, e: string) => {
    switch (e) {
      case "amp":
        return "&";
      case "lt":
        return "<";
      case "gt":
        return ">";
      case "quot":
        return '"';
      case "apos":
        return "'";
    }
    const cp = e[1] === "x" ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
    if (!Number.isFinite(cp) || cp < 0 || cp > 0x10ffff) return "�";
    return String.fromCodePoint(cp);
  });
}

const ATTR_RE = /([A-Za-z_:][\w:.-]*)\s*=\s*(?:"([^"]*)"|'([^']*)')/g;

function parseAttrs(src: string): Record<string, string> {
  const out: Record<string, string> = {};
  ATTR_RE.lastIndex = 0;
  let m: RegExpExecArray | null;
  while ((m = ATTR_RE.exec(src))) out[m[1]] = decodeEntities(m[2] ?? m[3] ?? "");
  return out;
}

function num(v: string | undefined): number | null {
  if (v == null || v.trim() === "") return null;
  const n = Number(v);
  return Number.isFinite(n) && n > 0 ? n : null;
}

interface OpenNode {
  name: string;
  /** For a playlists NODE: its path and, for a playlist, the collected keys. */
  path?: string[];
  playlist?: { keyType: number; keys: string[] };
}

export class RekordboxParser {
  private buf = "";
  private stack: OpenNode[] = [];
  private sawRoot = false;
  private lineHint = 1;
  private library: RbLibrary = { product: null, version: null, tracks: new Map(), playlists: [] };
  private rawPlaylists: { path: string[]; name: string; keyType: number; keys: string[] }[] = [];

  /** Feed the next piece of text. */
  push(text: string): void {
    this.buf += text;
    this.drain(false);
  }

  /** All text pushed: resolve playlists and return the library. */
  end(): RbLibrary {
    this.drain(true);
    if (!this.sawRoot) throw new RekordboxError(NOT_REKORDBOX);
    if (this.stack.length) {
      throw new RekordboxError("The file ends too early. It may be incomplete. Export it from Rekordbox again.");
    }
    const byLocation = new Map<string, string>();
    for (const t of this.library.tracks.values()) if (t.location) byLocation.set(t.location, t.trackId);
    this.library.playlists = this.rawPlaylists.map((p) => {
      const trackIds: string[] = [];
      let missing = 0;
      for (const k of p.keys) {
        const id = p.keyType === 1 ? byLocation.get(k) : this.library.tracks.has(k) ? k : undefined;
        if (id) trackIds.push(id);
        else missing++;
      }
      return { path: p.path, name: p.name, trackIds, missing };
    });
    return this.library;
  }

  private drain(final: boolean) {
    const buf = this.buf;
    let i = 0;
    const len = buf.length;
    while (i < len) {
      const lt = buf.indexOf("<", i);
      if (lt < 0) {
        this.countLines(buf, i, len);
        i = len;
        break;
      }
      this.countLines(buf, i, lt);
      i = lt;
      // Comments, processing instructions, doctype, CDATA.
      if (buf.startsWith("<!--", i)) {
        const e = buf.indexOf("-->", i + 4);
        if (e < 0) break;
        this.countLines(buf, i, e);
        i = e + 3;
        continue;
      }
      if (buf.startsWith("<![CDATA[", i)) {
        const e = buf.indexOf("]]>", i + 9);
        if (e < 0) break;
        i = e + 3;
        continue;
      }
      if (buf.startsWith("<?", i)) {
        const e = buf.indexOf("?>", i + 2);
        if (e < 0) break;
        i = e + 2;
        continue;
      }
      if (buf.startsWith("<!", i)) {
        const e = buf.indexOf(">", i + 2);
        if (e < 0) break;
        i = e + 1;
        continue;
      }
      if (i + 1 >= len) break;
      // Find the closing '>' outside quotes.
      let j = i + 1;
      let quote = 0;
      for (; j < len; j++) {
        const c = buf.charCodeAt(j);
        if (quote) {
          if (c === quote) quote = 0;
        } else if (c === 34 || c === 39) {
          quote = c;
        } else if (c === 62) {
          break;
        }
      }
      if (j >= len) break; // tag continues in the next chunk
      this.handleTag(buf.slice(i + 1, j));
      this.countLines(buf, i, j);
      i = j + 1;
    }
    this.buf = buf.slice(i);
    if (final && this.buf.trim().length) {
      throw new RekordboxError("The file ends in the middle of a tag. It may be incomplete. Export it from Rekordbox again.");
    }
    if (!this.sawRoot && this.buf.length > 64 * 1024) throw new RekordboxError(NOT_REKORDBOX);
  }

  private countLines(buf: string, from: number, to: number) {
    for (let k = from; k < to; k++) if (buf.charCodeAt(k) === 10) this.lineHint++;
  }

  private fail(msg: string): never {
    throw new RekordboxError(`${msg} (around line ${this.lineHint}). The file looks damaged. Export it from Rekordbox again.`);
  }

  private handleTag(inner: string) {
    if (inner[0] === "/") {
      const name = inner.slice(1).trim();
      const top = this.stack.pop();
      if (!top || top.name !== name) this.fail(`Unexpected </${name}>`);
      if (top.playlist && top.path) {
        this.rawPlaylists.push({ path: top.path, name: top.path[top.path.length - 1], keyType: top.playlist.keyType, keys: top.playlist.keys });
      }
      return;
    }
    const selfClosing = inner.endsWith("/");
    const body = selfClosing ? inner.slice(0, -1) : inner;
    const nameMatch = /^([A-Za-z_:][\w:.-]*)/.exec(body);
    if (!nameMatch) this.fail("Broken tag");
    const name = nameMatch[1];
    const rest = body.slice(name.length);

    if (!this.sawRoot) {
      if (name !== "DJ_PLAYLISTS") throw new RekordboxError(NOT_REKORDBOX);
      this.sawRoot = true;
      this.library.version = parseAttrs(rest).Version ?? null;
    }

    const parent = this.stack[this.stack.length - 1];
    const node: OpenNode = { name };

    if (name === "PRODUCT" && parent?.name === "DJ_PLAYLISTS") {
      const a = parseAttrs(rest);
      this.library.product = [a.Name, a.Version].filter(Boolean).join(" ") || null;
    } else if (name === "TRACK" && parent?.name === "COLLECTION") {
      this.addCollectionTrack(parseAttrs(rest));
    } else if (name === "TRACK" && parent?.playlist) {
      const key = parseAttrs(rest).Key;
      if (key != null) parent.playlist.keys.push(key);
    } else if (name === "NODE" && (parent?.name === "PLAYLISTS" || parent?.path)) {
      const a = parseAttrs(rest);
      const nodeName = a.Name ?? "";
      // The top NODE is Rekordbox's invisible "ROOT" folder.
      const isRoot = parent.name === "PLAYLISTS";
      node.path = isRoot ? [] : [...(parent.path ?? []), nodeName];
      if (a.Type === "1") {
        node.playlist = { keyType: a.KeyType === "1" ? 1 : 0, keys: [] };
        if (selfClosing) {
          this.rawPlaylists.push({ path: node.path, name: nodeName, keyType: node.playlist.keyType, keys: [] });
        }
      }
    }

    if (!selfClosing) this.stack.push(node);
  }

  private addCollectionTrack(a: Record<string, string>) {
    const id = a.TrackID;
    if (!id) return;
    const total = num(a.TotalTime);
    this.library.tracks.set(id, {
      trackId: id,
      title: (a.Name ?? "").trim(),
      artist: (a.Artist ?? "").trim(),
      bpm: num(a.AverageBpm) != null ? Math.round(num(a.AverageBpm)! * 100) / 100 : null,
      key: a.Tonality?.trim() || null,
      durationSec: total != null ? Math.round(total) : null,
      location: a.Location || null,
    });
  }
}

/** Parse a whole string (tests, small files). */
export function parseRekordboxText(text: string): RbLibrary {
  const p = new RekordboxParser();
  p.push(text);
  return p.end();
}

/** "Folder / Sub / Playlist" */
export function playlistPathLabel(path: string[]): string {
  return path.join(" / ");
}

/** Stable key of a playlist across imports. */
export function playlistKey(path: string[]): string {
  return path.join("\u001f");
}
