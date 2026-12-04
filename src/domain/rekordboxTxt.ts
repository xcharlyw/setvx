/**
 * Rekordbox playlist export as text (playlist › right-click › Export a
 * playlist to a file › .txt). Tab-separated, usually UTF-16 with a BOM; the
 * columns are whatever the user shows in Rekordbox, so they are mapped by
 * their header names (English, German, French, Spanish, Dutch, Italian).
 * Result: an RbLibrary with ONE playlist, so the normal import flow
 * (choose → preview → import, no duplicates) works unchanged.
 */
import { RekordboxError, type RbLibrary, type RbTrack } from "./rekordbox";
import { Utf8StreamDecoder } from "./utf8";

/** UTF-16 LE/BE (BOM or zero-byte pattern) or UTF-8. No TextDecoder (Hermes). */
export function decodeTextBytes(bytes: Uint8Array): string {
  const b0 = bytes[0];
  const b1 = bytes[1];
  let enc: "utf-16le" | "utf-16be" | "utf-8" = "utf-8";
  if (b0 === 0xff && b1 === 0xfe) enc = "utf-16le";
  else if (b0 === 0xfe && b1 === 0xff) enc = "utf-16be";
  else if (bytes.length >= 4 && b1 === 0 && bytes[3] === 0 && b0 !== 0) enc = "utf-16le";
  else if (bytes.length >= 4 && b0 === 0 && bytes[2] === 0 && b1 !== 0) enc = "utf-16be";
  if (enc === "utf-8") return new Utf8StreamDecoder().decode(bytes, true).replace(/^\uFEFF/, "");
  // Decode UTF-16 by hand (TextDecoder may lack utf-16 on Hermes).
  const start = (b0 === 0xff && b1 === 0xfe) || (b0 === 0xfe && b1 === 0xff) ? 2 : 0;
  const units: number[] = [];
  for (let i = start; i + 1 < bytes.length; i += 2) {
    units.push(enc === "utf-16le" ? bytes[i] | (bytes[i + 1] << 8) : (bytes[i] << 8) | bytes[i + 1]);
  }
  let out = "";
  for (let i = 0; i < units.length; i += 8192) out += String.fromCharCode(...units.slice(i, i + 8192));
  return out;
}

const COLUMNS: Record<"title" | "artist" | "bpm" | "key" | "time" | "location", string[]> = {
  title: ["track title", "title", "titel", "titre", "título", "titolo", "naam"],
  artist: ["artist", "interpret", "künstler", "artiste", "artista", "artiest"],
  bpm: ["bpm"],
  key: ["key", "tonart", "tonalité", "tonalidad", "toonsoort", "tonalità"],
  time: ["time", "zeit", "länge", "durée", "duración", "tiempo", "duur", "tempo", "durata", "length", "duration"],
  location: ["location", "speicherort", "pfad", "emplacement", "ubicación", "locatie", "posizione"],
};

function findColumn(headers: string[], names: string[]): number {
  return headers.findIndex((h) => names.includes(h));
}

/** "03:53" → 233, "1:02:03" → 3723. */
export function parseTxtDuration(s: string): number | null {
  const parts = s.trim().split(":").map((p) => Number(p));
  if (parts.length < 2 || parts.some((p) => !Number.isFinite(p) || p < 0)) return null;
  const sec = parts.reduce((acc, p) => acc * 60 + p, 0);
  return sec > 0 ? Math.round(sec) : null;
}

/** "Blakan_Rave_7-11.txt" → "Blakan Rave 7-11". */
export function playlistNameFromFile(fileName: string): string {
  const base = fileName.replace(/^.*[\\/]/, "").replace(/\.[^.]+$/, "");
  const name = base.replace(/_/g, " ").replace(/\s+/g, " ").trim();
  return name || "Rekordbox playlist";
}

export function looksLikeRekordboxTxt(text: string): boolean {
  const first = text.split(/\r?\n/, 1)[0] ?? "";
  if (!first.includes("\t")) return false;
  const headers = first.split("\t").map((h) => h.trim().toLowerCase());
  return findColumn(headers, COLUMNS.title) >= 0;
}

export function parseRekordboxTxt(text: string, playlistName: string): RbLibrary {
  const lines = text.split(/\r?\n/);
  const headers = (lines[0] ?? "").split("\t").map((h) => h.trim().toLowerCase());
  const col = {
    title: findColumn(headers, COLUMNS.title),
    artist: findColumn(headers, COLUMNS.artist),
    bpm: findColumn(headers, COLUMNS.bpm),
    key: findColumn(headers, COLUMNS.key),
    time: findColumn(headers, COLUMNS.time),
    location: findColumn(headers, COLUMNS.location),
  };
  if (col.title < 0) {
    throw new RekordboxError(
      "This text file is not a Rekordbox playlist export (no \"Track Title\" column). In Rekordbox: right-click the playlist › Export a playlist to a file › text (.txt), or use File › Export Collection in xml format.",
    );
  }
  const tracks = new Map<string, RbTrack>();
  const trackIds: string[] = [];
  const cell = (cells: string[], i: number) => (i >= 0 ? (cells[i] ?? "").trim() : "");
  lines.slice(1).forEach((line, i) => {
    if (!line.trim()) return;
    const cells = line.split("\t");
    const title = cell(cells, col.title);
    if (!title) return;
    const bpm = Number(cell(cells, col.bpm).replace(",", "."));
    const id = `txt-${i + 1}`;
    tracks.set(id, {
      trackId: id,
      title,
      artist: cell(cells, col.artist),
      bpm: Number.isFinite(bpm) && bpm > 0 ? Math.round(bpm * 100) / 100 : null,
      key: cell(cells, col.key) || null,
      durationSec: parseTxtDuration(cell(cells, col.time)),
      location: cell(cells, col.location) || null,
    });
    trackIds.push(id);
  });
  if (!trackIds.length) throw new RekordboxError("This playlist export has no tracks.");
  const name = playlistName.trim() || "Rekordbox playlist";
  return { product: "rekordbox (txt)", version: null, tracks, playlists: [{ path: [name], name, trackIds, missing: 0 }] };
}
