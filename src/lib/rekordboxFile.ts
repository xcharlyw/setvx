/**
 * Reads a Rekordbox XML from disk in chunks and streams it through the
 * parser, yielding to the UI between chunks so the app never freezes.
 */
import { File } from "expo-file-system";

import { RekordboxError, RekordboxParser, type RbLibrary } from "@/domain/rekordbox";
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
    for (;;) {
      if (isCancelled()) return null;
      const bytes = await handle.readBytes(CHUNK);
      if (bytes.length === 0) break;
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
