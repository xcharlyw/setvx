/** Audio file types the phone mixer accepts (AVAudioFile decodes all of these). */
export const AUDIO_EXTENSIONS = ["mp3", "m4a", "aac", "wav", "aif", "aiff", "flac", "caf", "alac"];

export function isAudioName(name: string): boolean {
  let n = name;
  try {
    n = decodeURIComponent(name);
  } catch {
    // keep the raw name
  }
  const dot = n.lastIndexOf(".");
  return dot >= 0 && AUDIO_EXTENSIONS.includes(n.slice(dot + 1).toLowerCase());
}

/** "Some_Track.mp3" → "Some Track" */
export function titleFromName(name: string): string {
  return name.replace(/\.[^.]+$/, "").replace(/_+/g, " ").trim() || "Untitled";
}
