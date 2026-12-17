import { isAudioName } from "../src/domain/audioName";

/**
 * "Open in SetVX" for a Rekordbox XML (Files, AirDrop, Mail): iOS hands the
 * app a file:// URL; send it to the import screen.
 */
export function redirectSystemPath({ path }: { path: string; initial: boolean }): string {
  try {
    if (path.startsWith("file://") || path.startsWith("/private/") || path.startsWith("/var/")) {
      const uri = path.startsWith("file://") ? path : `file://${path}`;
      if (isAudioName(uri.split("?")[0])) return `/mixer?file=${encodeURIComponent(uri)}`;
      return `/import?file=${encodeURIComponent(uri)}`;
    }
  } catch {
    // fall through
  }
  return path;
}
