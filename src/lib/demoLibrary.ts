/**
 * A small made-up demo library (invented tracks and artists) so the app can
 * be tried without Rekordbox, e.g. by App Review. Imported through the same
 * path as a real Rekordbox XML, so re-adding it never duplicates tracks.
 */
import type { RbLibrary, RbTrack } from "@/domain/rekordbox";

const TRACKS: [string, string, number, string, number][] = [
  ["Nightfall Intro", "Luna Varga", 122.0, "8A", 312],
  ["Deep Signal", "Kai Sörensen", 123.0, "8A", 348],
  ["Warehouse Lights", "Mira & Theo", 124.0, "9A", 336],
  ["Analog Heart", "Jonas Brandt", 124.0, "9A", 301],
  ["Café Nocturne", "Élise Moreau", 125.0, "10A", 289],
  ["Tunnel Vision", "Okoro", 125.0, "10A", 355],
  ["Pulse Theory", "Nadia K.", 126.0, "11A", 322],
  ["Concrete Garden", "The Rotary Club", 126.0, "11A", 297],
  ["Low End Prayer", "Sam Whitlock", 127.0, "12A", 341],
  ["Glasshouse", "Yuki Tan", 127.0, "12A", 318],
  ["Strobe Ritual", "Ana Ruiz", 128.0, "1A", 305],
  ["Overdrive 303", "Bassline Collective", 129.0, "2A", 290],
  ["Sunrise Run", "Mats Ek", 128.0, "2A", 333],
  ["Afterglow", "Lena Hart", 126.0, "3A", 351],
  ["Last Call (Closing Edit)", "Ödön", 124.0, "3A", 379],
  ["Slow Bloom", "Iris Vale", 118.0, "6A", 402],
];

export const DEMO_PLAYLIST_PATH = ["SetVX Demo", "Demo Set 90 min"];

export function demoLibrary(): RbLibrary {
  const tracks = new Map<string, RbTrack>();
  TRACKS.forEach(([title, artist, bpm, key, durationSec], i) => {
    const trackId = `demo-${i + 1}`;
    tracks.set(trackId, { trackId, title, artist, bpm, key, durationSec, location: `setvx-demo://${i + 1}` });
  });
  return {
    product: "SetVX demo",
    version: null,
    tracks,
    playlists: [{ path: DEMO_PLAYLIST_PATH, name: DEMO_PLAYLIST_PATH[1], trackIds: [...tracks.keys()], missing: 0 }],
  };
}
