/**
 * Writes a Rekordbox collection XML (File → Import in Rekordbox) holding one
 * playlist with its BPM/key and the SetVX cues as POSITION_MARKs.
 * Generated at runtime and shared as a file; nothing is sent over a network.
 */
import { MAIN_CUE_SLOT, type Cue } from "./cues";

export interface ExportTrack {
  id: number;
  title: string;
  artist: string;
  bpm: number | null;
  /** Standard / Rekordbox key text, e.g. "Am". */
  key: string | null;
  durationSec: number | null;
  location: string | null;
  cues: readonly Cue[];
}

export function escapeXml(s: string): string {
  return s
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;")
    // Characters XML 1.0 forbids.
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F￾￿]/g, "");
}

const sec3 = (n: number) => n.toFixed(3);

function trackXml(t: ExportTrack): string {
  const attrs = [
    `TrackID="${t.id}"`,
    `Name="${escapeXml(t.title)}"`,
    `Artist="${escapeXml(t.artist)}"`,
    t.durationSec != null ? `TotalTime="${Math.round(t.durationSec)}"` : "",
    t.bpm != null ? `AverageBpm="${t.bpm.toFixed(2)}"` : "",
    t.key ? `Tonality="${escapeXml(t.key)}"` : "",
    `Location="${escapeXml(t.location ?? "")}"`,
  ].filter(Boolean);
  const cues = [...t.cues].sort((a, b) => a.slot - b.slot);
  const children: string[] = [];
  if (t.bpm != null) children.push(`      <TEMPO Inizio="0.000" Bpm="${t.bpm.toFixed(2)}" Metro="4/4" Battito="1"/>`);
  for (const c of cues) {
    // Type 0 = cue; Num -1 = memory/main cue, 0..7 = hotcue pad.
    const num = c.slot === MAIN_CUE_SLOT ? -1 : c.slot;
    children.push(`      <POSITION_MARK Name="${escapeXml(c.label)}" Type="0" Start="${sec3(c.positionSec)}" Num="${num}"/>`);
  }
  return children.length
    ? `    <TRACK ${attrs.join(" ")}>\n${children.join("\n")}\n    </TRACK>`
    : `    <TRACK ${attrs.join(" ")}/>`;
}

export function buildRekordboxXml(playlistName: string, tracks: readonly ExportTrack[]): string {
  const lines = [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<DJ_PLAYLISTS Version="1.0.0">',
    '  <PRODUCT Name="SetVX" Version="1.0.0" Company="SoulVX"/>',
    `  <COLLECTION Entries="${tracks.length}">`,
    ...tracks.map(trackXml),
    "  </COLLECTION>",
    "  <PLAYLISTS>",
    '    <NODE Type="0" Name="ROOT" Count="1">',
    `      <NODE Name="${escapeXml(playlistName)}" Type="1" KeyType="0" Entries="${tracks.length}">`,
    ...tracks.map((t) => `        <TRACK Key="${t.id}"/>`),
    "      </NODE>",
    "    </NODE>",
    "  </PLAYLISTS>",
    "</DJ_PLAYLISTS>",
    "",
  ];
  return lines.join("\n");
}

/** Tracks Rekordbox will not be able to find on disk. */
export function tracksWithoutLocation(tracks: readonly ExportTrack[]): number {
  return tracks.filter((t) => !t.location).length;
}

/** A safe file name stem. */
export function exportFileName(playlistName: string): string {
  const stem = playlistName.replace(/[^\p{L}\p{N} _-]+/gu, "").trim().replace(/\s+/g, "-").slice(0, 60) || "playlist";
  return `SetVX-${stem}.xml`;
}
