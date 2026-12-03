/**
 * "Open in SetVX" for a Rekordbox XML (Files, AirDrop, Mail): iOS hands the
 * app a file:// URL; send it to the import screen.
 */
export function redirectSystemPath({ path }: { path: string; initial: boolean }): string {
  try {
    if (path.startsWith("file://") || path.startsWith("/private/") || path.startsWith("/var/")) {
      const uri = path.startsWith("file://") ? path : `file://${path}`;
      return `/import?file=${encodeURIComponent(uri)}`;
    }
  } catch {
    // fall through
  }
  return path;
}
