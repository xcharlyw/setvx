/**
 * SetVX two-deck audio engine (local files only, iOS). Elsewhere (web export,
 * unit tests) `deckAudio` is null and the mixer screen says so.
 */
import { requireOptionalNativeModule, type EventSubscription } from "expo";

export interface DeckLoadResult {
  durationSec: number;
  sampleRate: number;
  /** 1024 amplitude peaks 0…1 over the whole track. */
  peaks: number[];
  /** Loudness envelope at 100 Hz, for the BPM estimate. */
  envelope: number[];
  title: string;
  artist: string;
}

export interface DeckState {
  positionSec: number;
  playing: boolean;
}

interface NativeDeckAudio {
  load(deck: number, uri: string): Promise<DeckLoadResult>;
  unload(deck: number): void;
  play(deck: number): void;
  pause(deck: number): void;
  seek(deck: number, sec: number): void;
  setRate(deck: number, rate: number): void;
  setGain(deck: number, gain: number): void;
  setEq(deck: number, low: number, mid: number, high: number): void;
  getState(deck: number): DeckState;
  addListener(event: "onEnded", listener: (e: { deck: number }) => void): EventSubscription;
}

export const deckAudio = requireOptionalNativeModule<NativeDeckAudio>("SetVXDeckAudio");
