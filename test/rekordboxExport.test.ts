import { describe, expect, it } from "vitest";

import { buildRekordboxXml, escapeXml, exportFileName, tracksWithoutLocation, type ExportTrack } from "../src/domain/rekordboxExport";
import { parseRekordboxText } from "../src/domain/rekordbox";

const track = (o: Partial<ExportTrack> & { id: number }): ExportTrack => ({
  title: `Track ${o.id}`,
  artist: "Artist",
  bpm: 128,
  key: "Am",
  durationSec: 300,
  location: `file://localhost/Volumes/SSD/${o.id}.mp3`,
  cues: [],
  ...o,
});

describe("buildRekordboxXml", () => {
  const tracks = [
    track({ id: 7, title: 'Rock & "Roll" <1>', cues: [{ slot: -1, positionSec: 1.5, label: "start" }, { slot: 0, positionSec: 65.25, label: "drop" }] }),
    track({ id: 3, bpm: null, key: null, location: null }),
  ];
  const xml = buildRekordboxXml("Fri Set", tracks);

  it("is parsed by SetVX's own Rekordbox reader, order kept", () => {
    const lib = parseRekordboxText(xml);
    expect([...lib.tracks.keys()]).toEqual(["7", "3"]);
    expect(lib.tracks.get("7")).toMatchObject({ title: 'Rock & "Roll" <1>', bpm: 128, key: "Am", durationSec: 300 });
    expect(lib.playlists).toHaveLength(1);
    expect(lib.playlists[0]).toMatchObject({ name: "Fri Set", trackIds: ["7", "3"], missing: 0 });
  });

  it("writes cues as POSITION_MARKs (main = Num -1, hotcues 0..7)", () => {
    expect(xml).toContain('<POSITION_MARK Name="start" Type="0" Start="1.500" Num="-1"/>');
    expect(xml).toContain('<POSITION_MARK Name="drop" Type="0" Start="65.250" Num="0"/>');
    expect(xml).toContain('<TEMPO Inizio="0.000" Bpm="128.00" Metro="4/4" Battito="1"/>');
  });

  it("counts tracks Rekordbox cannot locate", () => {
    expect(tracksWithoutLocation(tracks)).toBe(1);
  });

  it("an empty playlist is still valid", () => {
    expect(parseRekordboxText(buildRekordboxXml("Empty", [])).playlists[0].trackIds).toEqual([]);
  });
});

describe("escaping and names", () => {
  it("escapes XML and drops control characters", () => {
    expect(escapeXml(`a&b<c>"d"'e'\u0001`)).toBe("a&amp;b&lt;c&gt;&quot;d&quot;&apos;e&apos;");
  });
  it("makes safe file names", () => {
    expect(exportFileName("Fri / Set: #1")).toBe("SetVX-Fri-Set-1.xml");
    expect(exportFileName("///")).toBe("SetVX-playlist.xml");
    expect(exportFileName("Café Nacht")).toBe("SetVX-Café-Nacht.xml");
  });
});
