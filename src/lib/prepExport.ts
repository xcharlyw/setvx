/**
 * Writes the Rekordbox XML of a prepared playlist to the app cache and opens
 * the iOS share sheet (AirDrop, Files, Mail …). Local file only, no network.
 */
import { File, Paths } from "expo-file-system";
import { Share } from "react-native";

import { buildRekordboxXml, exportFileName, type ExportTrack } from "@/domain/rekordboxExport";

export async function shareRekordboxXml(playlistName: string, tracks: readonly ExportTrack[]): Promise<void> {
  const file = new File(Paths.cache, exportFileName(playlistName));
  file.create({ overwrite: true });
  file.write(buildRekordboxXml(playlistName, tracks));
  try {
    await Share.share({ url: file.uri });
  } finally {
    // The share sheet has copied what it needs; do not leave the export lying around.
    try {
      if (file.exists) file.delete();
    } catch {
      // Best effort only.
    }
  }
}
