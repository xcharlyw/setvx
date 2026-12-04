import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

import { decodeTextBytes, looksLikeRekordboxTxt, parseRekordboxTxt, parseTxtDuration, playlistNameFromFile } from "../src/domain/rekordboxTxt";

const bytes = new Uint8Array(readFileSync(join(__dirname, "fixtures", "playlist-utf16.txt")));

describe("Rekordbox playlist .txt", () => {
  it("decodes UTF-16 LE with BOM and UTF-8", () => {
    const text = decodeTextBytes(bytes);
    expect(text.startsWith("#\tArtwork\tBPM")).toBe(true);
    expect(text).toContain("Ümlaut Ørkestra");
    expect(decodeTextBytes(new TextEncoder().encode("﻿Title\tArtist"))).toBe("Title\tArtist");
  });
  it("parses tracks by header names into one playlist", () => {
    const text = decodeTextBytes(bytes);
    expect(looksLikeRekordboxTxt(text)).toBe(true);
    const lib = parseRekordboxTxt(text, "Blakan Rave 7-11");
    expect(lib.playlists).toEqual([{ path: ["Blakan Rave 7-11"], name: "Blakan Rave 7-11", trackIds: ["txt-1", "txt-2", "txt-3"], missing: 0 }]);
    expect(lib.tracks.get("txt-1")).toEqual({
      trackId: "txt-1", title: "1A - First Tune (Extended Mix)", artist: "Demo Artist, Other", bpm: 152, key: "1A", durationSec: 233, location: null,
    });
    expect(lib.tracks.get("txt-3")).toMatchObject({ bpm: null, key: null, durationSec: 3723 });
  });
  it("works with German headers", () => {
    const lib = parseRekordboxTxt("Nr.\tTitel\tInterpret\tBPM\tTonart\tZeit\nx\tSong\tArtist\t128,50\t8A\t5:00", "P");
    expect(lib.tracks.get("txt-1")).toMatchObject({ title: "Song", artist: "Artist", bpm: 128.5, key: "8A", durationSec: 300 });
  });
  it("rejects other text files with a clear message", () => {
    expect(looksLikeRekordboxTxt("hello world")).toBe(false);
    expect(() => parseRekordboxTxt("a\tb\n1\t2", "P")).toThrow(/Track Title/);
  });
  it("helpers", () => {
    expect(playlistNameFromFile("file:///x/Inbox/Blakan_Rave_7-11.txt")).toBe("Blakan Rave 7-11");
    expect(parseTxtDuration("03:53")).toBe(233);
    expect(parseTxtDuration("")).toBeNull();
  });
});
