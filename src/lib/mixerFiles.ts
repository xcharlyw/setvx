/**
 * Audio files of the phone mixer. Picked or shared files are copied into
 * Documents/mixer so they stay playable; only the file name is stored.
 */
import { isAudioName, titleFromName } from "@/domain/audioName";
import * as DocumentPicker from "expo-document-picker";
import { Directory, File, Paths } from "expo-file-system";

export interface ImportedAudio {
  file: string;
  title: string;
}

function mixerDir(): Directory {
  const dir = new Directory(Paths.document, "mixer");
  if (!dir.exists) dir.create({ idempotent: true });
  return dir;
}

export function mixerFileUri(file: string): string {
  return new File(mixerDir(), file).uri;
}

function safeName(name: string): string {
  const clean = name.replace(/[^\w.\- ()]+/g, "_").slice(-80);
  return `${Date.now().toString(36)}-${clean}`;
}

/** Copies one file into the mixer folder. */
export async function importAudioFile(uri: string, name: string): Promise<ImportedAudio> {
  if (!isAudioName(name)) throw new Error(`"${name}" is not a supported audio file (mp3, m4a, wav, aiff, flac, aac).`);
  const stored = safeName(name);
  const source = new File(uri);
  if (!source.exists) throw new Error("The file is no longer there. Pick it again.");
  await source.copy(new File(mixerDir(), stored));
  return { file: stored, title: titleFromName(name) };
}

/** Files app picker; the system copies the picks to the cache, we move them on. */
export async function pickAudioFiles(): Promise<ImportedAudio[]> {
  const res = await DocumentPicker.getDocumentAsync({ type: "audio/*", multiple: true, copyToCacheDirectory: true });
  if (res.canceled) return [];
  const out: ImportedAudio[] = [];
  for (const a of res.assets) {
    try {
      out.push(await importAudioFile(a.uri, a.name));
    } finally {
      try {
        const tmp = new File(a.uri);
        if (tmp.exists) tmp.delete();
      } catch {
        // Cache cleanup is best effort.
      }
    }
  }
  return out;
}

export function deleteMixerFile(file: string) {
  try {
    const f = new File(mixerDir(), file);
    if (f.exists) f.delete();
  } catch {
    // Best effort only.
  }
}
