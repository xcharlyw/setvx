/**
 * Musical keys and the Camelot wheel (pure). Accepts Camelot ("8A", "08a"),
 * Rekordbox/standard names ("Am", "F#m", "Abm", "C", "Bb") and long names
 * ("A minor", "C major").
 */
export interface CamelotKey {
  /** 1..12 */
  number: number;
  /** A = minor, B = major */
  letter: "A" | "B";
}

const NOTE_PC: Record<string, number> = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };

/** Camelot number of a minor key by pitch class (0 = C). */
const MINOR_NUMBER: Record<number, number> = { 8: 1, 3: 2, 10: 3, 5: 4, 0: 5, 7: 6, 2: 7, 9: 8, 4: 9, 11: 10, 6: 11, 1: 12 };

export function parseKey(text: string | null | undefined): CamelotKey | null {
  if (!text) return null;
  const t = text.trim();
  const c = /^(\d{1,2})\s*([ABab])$/.exec(t);
  if (c) {
    const n = Number(c[1]);
    return n >= 1 && n <= 12 ? { number: n, letter: c[2].toUpperCase() as "A" | "B" } : null;
  }
  const m = /^([A-Ga-g])\s*([#♯b♭]?)\s*(m|min|minor|maj|major|M)?$/.exec(t.replace(/\s+/g, " "));
  if (!m) return null;
  let pc = NOTE_PC[m[1].toUpperCase()];
  if (m[2] === "#" || m[2] === "♯") pc += 1;
  else if (m[2] === "b" || m[2] === "♭") pc -= 1;
  pc = (pc + 12) % 12;
  const q = m[3] ?? "";
  const minor = q === "m" || q === "min" || q === "minor";
  if (minor) return { number: MINOR_NUMBER[pc], letter: "A" };
  // A major key shares its Camelot number with its relative minor (3 semitones down).
  return { number: MINOR_NUMBER[(pc + 9) % 12], letter: "B" };
}

export function formatCamelot(k: CamelotKey): string {
  return `${k.number}${k.letter}`;
}

/** "8A" for any readable key text, else null. */
export function toCamelot(text: string | null | undefined): string | null {
  const k = parseKey(text);
  return k ? formatCamelot(k) : null;
}

/** Steps around the wheel (0..6). */
function ring(a: number, b: number): number {
  const d = Math.abs(a - b) % 12;
  return Math.min(d, 12 - d);
}

/**
 * Harmonic distance: 0 same key, 1 neighbour (±1 same letter) or relative
 * (same number, other letter), then 2..7 for further steps. null = unknown.
 */
export function keyDistance(a: CamelotKey | null, b: CamelotKey | null): number | null {
  if (!a || !b) return null;
  const steps = ring(a.number, b.number);
  return a.letter === b.letter ? steps : steps + 1;
}

/** Mixes without a clash: same key, ±1 on the wheel, or the relative key. */
export function keysCompatible(a: string | null | undefined, b: string | null | undefined): boolean {
  const d = keyDistance(parseKey(a), parseKey(b));
  return d != null && d <= 1;
}
