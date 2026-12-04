/**
 * Reads a Rekordbox XML from disk in chunks and streams it through the
 * parser, yielding to the UI between chunks so the app never freezes.
 * A Rekordbox playlist export (.txt, tab-separated, usually UTF-16) is
 * detected from its first bytes and read in one go (it is small).
 */
import { File } from "expo-file-system";

import { RekordboxError, RekordboxParser, type RbLibrary } from "@/domain/rekordbox";
import { decodeTextBytes, looksLikeRekordboxTxt, parseRekordboxTxt, playlistNameFromFile } from "@/domain/rekordboxTxt";
import { Utf8StreamDecoder } from "@/domain/utf8";

const CHUNK = 256 * 1024;

const nextFrame = () => new Promise<void>((resolve) => setTimeout(resolve, 0));

export async function readRekordboxFile(uri: string, onProgress: (fraction: number) => void, isCancelled: () => boolean): Promise<RbLibrary | null> {
  let file: File;
  try {
    file = new File(uri);
  } catch {
    throw new RekordboxError("SetVX cannot open this file. Try saving it to Files first, then import it from there.");
  }
  if (!file.exists) throw new RekordboxError("The file is no longer there. Pick it again.");
  const handle = file.open();
  try {
    const total = handle.size ?? file.size ?? 0;
    const decoder = new Utf8StreamDecoder();
    const parser = new RekordboxParser();
    let read = 0;
    let first = true;
    for (;;) {
      if (isCancelled()) return null;
      const bytes = await handle.readBytes(CHUNK);
      if (bytes.length === 0) break;
      if (first) {
        first = false;
        if (isPlaylistText(bytes, uri)) return await readPlaylistText(handle, bytes, uri, total, onProgress, isCancelled);
      }
      read += bytes.length;
      parser.push(decoder.decode(bytes));
      onProgress(total > 0 ? Math.min(1, read / total) : 0);
      await nextFrame();
    }
    parser.push(decoder.decode(new Uint8Array(0), true));
    return parser.end();
  } finally {
    handle.close();
  }
}

const MAX_TXT_BYTES = 20 * 1024 * 1024;

/** UTF-16 BOM, or a .txt name and not XML. */
function isPlaylistText(head: Uint8Array, uri: string): boolean {
  if ((head[0] === 0xff && head[1] === 0xfe) || (head[0] === 0xfe && head[1] === 0xff)) return true;
  const name = decodeURIComponent(uri).toLowerCase();
  const start = new Utf8StreamDecoder().decode(head.slice(0, 64), true).replace(/^\uFEFF/, "").trimStart();
  return name.endsWith(".txt") && !start.startsWith("<");
}

async function readPlaylistText(
  handle: ReturnType<File["open"]>,
  head: Uint8Array,
  uri: string,
  total: number,
  onProgress: (fraction: number) => void,
  isCancelled: () => boolean,
): Promise<RbLibrary | null> {
  const chunks: Uint8Array[] = [head];
  let size = head.length;
  for (;;) {
    if (isCancelled()) return null;
    const bytes = await handle.readBytes(CHUNK);
    if (bytes.length === 0) break;
    size += bytes.length;
    if (size > MAX_TXT_BYTES) throw new RekordboxError("This text file is too large for a playlist export.");
    chunks.push(bytes);
    onProgress(total > 0 ? Math.min(1, size / total) : 0);
    await nextFrame();
  }
  const all = new Uint8Array(size);
  let at = 0;
  for (const c of chunks) {
    all.set(c, at);
    at += c.length;
  }
  const text = decodeTextBytes(all);
  if (!looksLikeRekordboxTxt(text)) {
    throw new RekordboxError(
      "This text file is not a Rekordbox playlist export. In Rekordbox: right-click a playlist › Export a playlist to a file › text (.txt), or File › Export Collection in xml format.",
    );
  }
  return parseRekordboxTxt(text, playlistNameFromFile(decodeURIComponent(uri)));
}

/** Removes the copy iOS puts into Documents/Inbox for "Open in". */
export function cleanUpInboxCopy(uri: string) {
  if (!uri.includes("/Inbox/")) return;
  try {
    const f = new File(uri);
    if (f.exists) f.delete();
  } catch {
    // Best effort only.
  }
}
