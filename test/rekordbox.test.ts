/// <reference types="node" />
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

import { parseRekordboxText, RekordboxError, RekordboxParser, type RbLibrary } from "../src/domain/rekordbox";
import { Utf8StreamDecoder } from "../src/domain/utf8";

const bytes = new Uint8Array(readFileSync(join(__dirname, "fixtures", "rekordbox-small.xml")));

function parseInChunks(data: Uint8Array, size: number): RbLibrary {
  const dec = new Utf8StreamDecoder();
  const p = new RekordboxParser();
  for (let i = 0; i < data.length; i += size) p.push(dec.decode(data.subarray(i, i + size)));
  p.push(dec.decode(new Uint8Array(0), true));
  return p.end();
}

function summary(lib: RbLibrary) {
  return {
    product: lib.product,
    tracks: [...lib.tracks.values()],
    playlists: lib.playlists,
  };
}

describe("Utf8StreamDecoder", () => {
  it("matches Node for every split point", () => {
    const text = "aä€😀zé";
    const enc = new TextEncoder().encode(text);
    for (let cut = 0; cut <= enc.length; cut++) {
      const d = new Utf8StreamDecoder();
      expect(d.decode(enc.subarray(0, cut)) + d.decode(enc.subarray(cut), true)).toBe(text);
    }
  });

  it("strips the BOM and replaces invalid bytes", () => {
    const d = new Utf8StreamDecoder();
    expect(d.decode(new Uint8Array([0xef, 0xbb, 0xbf, 0x41, 0xff, 0x42]), true)).toBe("A�B");
    const e = new Utf8StreamDecoder();
    expect(e.decode(new Uint8Array([0xc3]), true)).toBe("�");
  });
});

describe("Rekordbox parser", () => {
  const whole = parseInChunks(bytes, bytes.length);

  it("reads tracks with entities, unicode and odd attributes", () => {
    expect(whole.product).toBe("rekordbox 7.0.0");
    expect(whole.tracks.size).toBe(5);
    expect(whole.tracks.get("101")).toEqual({
      trackId: "101",
      title: "Nacht & Nebel",
      artist: "Jürgen Ö",
      bpm: 132,
      key: "8A",
      durationSec: 372,
      location: "file://localhost/Music/nacht.mp3",
    });
    expect(whole.tracks.get("102")).toMatchObject({ title: "Emoji 🎧 Track", artist: "DJ ☃ é", bpm: 124.5, key: "11B" });
    expect(whole.tracks.get("103")).toMatchObject({ title: 'Single "quoted"', artist: "A 'n B", bpm: null, key: null });
    expect(whole.tracks.get("104")).toMatchObject({ location: null, bpm: 100 });
    expect(whole.tracks.get("105")).toMatchObject({ title: "Odd > attr", artist: "X > Y" });
  });

  it("reads playlists in order, with folder paths and both key types", () => {
    expect(whole.playlists).toEqual([
      { path: ["Warmup"], name: "Warmup", trackIds: ["103", "101"], missing: 1 },
      { path: ["Club Gigs", "Berghain & Co"], name: "Berghain & Co", trackIds: ["102", "101"], missing: 0 },
      { path: ["Club Gigs", "Empty"], name: "Empty", trackIds: [], missing: 0 },
      { path: ["Peak"], name: "Peak", trackIds: ["105", "104"], missing: 0 },
    ]);
  });

  it("gives the same result for any chunk size", () => {
    const expected = summary(whole);
    for (const size of [1, 2, 3, 7, 13, 64, 1000]) expect(summary(parseInChunks(bytes, size))).toEqual(expected);
  });

  it("handles a big generated collection quickly", () => {
    const n = 20000;
    let xml = '<?xml version="1.0"?><DJ_PLAYLISTS Version="1.0.0"><COLLECTION Entries="' + n + '">';
    for (let i = 1; i <= n; i++) xml += `<TRACK TrackID="${i}" Name="Track ${i}" Artist="Artist ${i % 97}" TotalTime="${200 + (i % 300)}" AverageBpm="12${i % 10}.00" Tonality="${(i % 12) + 1}A" Location="file://localhost/m/${i}.mp3"><TEMPO Inizio="0" Bpm="120" Metro="4/4" Battito="1"/></TRACK>`;
    xml += '</COLLECTION><PLAYLISTS><NODE Type="0" Name="ROOT" Count="1"><NODE Name="All" Type="1" KeyType="0" Entries="' + n + '">';
    for (let i = 1; i <= n; i++) xml += `<TRACK Key="${i}"/>`;
    xml += "</NODE></NODE></PLAYLISTS></DJ_PLAYLISTS>";
    const data = new TextEncoder().encode(xml);
    const t0 = Date.now();
    const lib = parseInChunks(data, 256 * 1024);
    expect(Date.now() - t0).toBeLessThan(5000);
    expect(lib.tracks.size).toBe(n);
    expect(lib.playlists[0].trackIds.length).toBe(n);
  });

  it("rejects files that are not Rekordbox collections", () => {
    expect(() => parseRekordboxText('<?xml version="1.0"?><plist><dict/></plist>')).toThrow(/not a Rekordbox collection/);
    expect(() => parseRekordboxText("hello")).toThrow(RekordboxError);
    expect(() => parseRekordboxText("")).toThrow(/not a Rekordbox collection/);
  });

  it("reports truncated and broken files clearly", () => {
    const text = new TextDecoder().decode(bytes);
    expect(() => parseRekordboxText(text.slice(0, text.indexOf("</COLLECTION>")))).toThrow(/ends too early|middle of a tag/);
    expect(() => parseRekordboxText(text.slice(0, text.indexOf("<NODE Name=\"Peak\"") + 10))).toThrow(/middle of a tag/);
    expect(() => parseRekordboxText(text.replace("</COLLECTION>", "</COLLECTON>"))).toThrow(/Unexpected <\/COLLECTON> \(around line \d+\)/);
  });
});
