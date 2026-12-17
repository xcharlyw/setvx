/**
 * One deck of the phone mixer: loads a queue track into the native engine,
 * polls its position and exposes the button actions. All cue / tempo logic is
 * pure and lives in src/domain; this hook only wires it to the engine.
 */
import { useCallback, useEffect, useRef, useState } from "react";
import { deckAudio } from "../../modules/deck-audio";

import { estimateBpm } from "@/domain/bpm";
import { removeCue, type Cue } from "@/domain/cues";
import { syncRate } from "@/domain/deckSync";
import {
  FLAT_EQ,
  PITCH_RANGES,
  eqDb,
  faderFromPitchPercent,
  pitchPercentFromFader,
  playStart,
  pressCue,
  pressHotcue,
  rateFromPitch,
  effectiveBpm,
  type EqKnobs,
  type TransportInput,
  type TransportResult,
} from "@/domain/mixer";
import { normalizePeaks } from "@/domain/waveform";
import { parseKey, formatCamelot } from "@/domain/camelot";
import { updateMixerTrack, type MixerTrack } from "@/db/repo";
import { mixerFileUri } from "@/lib/mixerFiles";

export interface DeckView {
  track: MixerTrack | null;
  loading: boolean;
  error: string | null;
  durationSec: number | null;
  peaks: number[];
  playing: boolean;
  positionSec: number;
  bpm: number | null;
  key: string | null;
  gridStartSec: number;
  cues: Cue[];
  pitchFader: number;
  pitchRange: number;
  eq: EqKnobs;
  volume: number;
  /** BPM you hear (track BPM × rate). */
  heardBpm: number | null;
}

const EMPTY: DeckView = {
  track: null,
  loading: false,
  error: null,
  durationSec: null,
  peaks: [],
  playing: false,
  positionSec: 0,
  bpm: null,
  key: null,
  gridStartSec: 0,
  cues: [],
  pitchFader: 0,
  pitchRange: 8,
  eq: FLAT_EQ,
  volume: 1,
  heardBpm: null,
};

export function useDeck(index: 0 | 1) {
  const [v, setV] = useState<DeckView>(EMPTY);
  const ref = useRef(v);
  const patch = useCallback((p: Partial<DeckView>) => {
    ref.current = { ...ref.current, ...p };
    setV(ref.current);
  }, []);

  const rate = rateFromPitch(pitchPercentFromFader(v.pitchFader, v.pitchRange));

  // Engine follows the controls.
  useEffect(() => {
    deckAudio?.setRate(index, rate);
  }, [index, rate]);
  useEffect(() => {
    deckAudio?.setEq(index, eqDb(v.eq.low), eqDb(v.eq.mid), eqDb(v.eq.high));
  }, [index, v.eq]);

  // Position polling while a track is loaded.
  const loaded = v.track != null && !v.loading;
  useEffect(() => {
    const audio = deckAudio;
    if (!audio || !loaded) return;
    const t = setInterval(() => {
      const s = audio.getState(index);
      const cur = ref.current;
      if (s.playing !== cur.playing || Math.abs(s.positionSec - cur.positionSec) > 0.02) patch({ playing: s.playing, positionSec: s.positionSec });
    }, 60);
    return () => clearInterval(t);
  }, [index, loaded, patch]);

  useEffect(
    () => () => {
      deckAudio?.pause(index);
    },
    [index],
  );

  const load = useCallback(
    async (track: MixerTrack) => {
      if (!deckAudio) {
        patch({ error: "Audio playback needs the iPhone app build." });
        return;
      }
      deckAudio.pause(index);
      patch({ ...EMPTY, track, loading: true, volume: ref.current.volume, eq: ref.current.eq, pitchRange: ref.current.pitchRange });
      try {
        const res = await deckAudio.load(index, mixerFileUri(track.file));
        let bpm = track.bpm;
        let grid = track.gridStartSec;
        if (bpm == null) {
          const est = estimateBpm(res.envelope);
          if (est) {
            bpm = est.bpm;
            grid = est.gridStartSec;
          }
        }
        updateMixerTrack(track.id, { durationSec: res.durationSec, bpm, gridStartSec: grid, ...(track.title ? {} : { title: res.title }) });
        deckAudio.setRate(index, 1);
        patch({
          loading: false,
          durationSec: res.durationSec,
          peaks: normalizePeaks(res.peaks),
          bpm,
          key: track.key,
          gridStartSec: grid,
          cues: track.cues,
          pitchFader: 0,
          heardBpm: bpm,
        });
      } catch (e) {
        patch({ loading: false, error: e instanceof Error ? e.message : String(e), track: null });
      }
    },
    [index, patch],
  );

  const eject = useCallback(() => {
    deckAudio?.unload(index);
    patch({ ...EMPTY, volume: ref.current.volume, eq: ref.current.eq, pitchRange: ref.current.pitchRange });
  }, [index, patch]);

  const saveCues = (cues: Cue[]) => {
    const t = ref.current.track;
    patch({ cues });
    if (t) updateMixerTrack(t.id, { cues });
  };

  const input = (): TransportInput => {
    const c = ref.current;
    return { playing: c.playing, positionSec: c.positionSec, durationSec: c.durationSec, cues: c.cues, bpm: c.bpm, gridStartSec: c.gridStartSec };
  };
  const apply = (r: TransportResult) => {
    saveCues(r.cues);
    if (r.seekTo !== undefined) {
      deckAudio?.seek(index, r.seekTo);
      patch({ positionSec: r.seekTo });
    }
    if (r.pause) {
      deckAudio?.pause(index);
      patch({ playing: false });
    }
  };

  return {
    view: { ...v, heardBpm: effectiveBpm(v.bpm, rate) },
    rate,
    load,
    eject,
    togglePlay() {
      const c = ref.current;
      if (!deckAudio || !c.track || c.loading) return;
      if (c.playing) {
        deckAudio.pause(index);
        patch({ playing: false });
      } else {
        const from = playStart(c.positionSec, c.durationSec);
        if (from !== c.positionSec) deckAudio.seek(index, from);
        deckAudio.play(index);
        patch({ playing: true, positionSec: from });
      }
    },
    cue() {
      if (ref.current.track) apply(pressCue(input()));
    },
    hotcue(slot: number) {
      if (ref.current.track) apply(pressHotcue(input(), slot));
    },
    clearHotcue(slot: number) {
      saveCues(removeCue(ref.current.cues, slot));
    },
    seekFraction(f: number) {
      const c = ref.current;
      if (!c.durationSec) return;
      const sec = Math.min(c.durationSec, Math.max(0, f * c.durationSec));
      deckAudio?.seek(index, sec);
      patch({ positionSec: sec });
    },
    setPitchFader: (f: number) => patch({ pitchFader: f }),
    setPitchRange: (r: number) => patch({ pitchRange: r, pitchFader: faderFromPitchPercent(pitchPercentFromFader(ref.current.pitchFader, ref.current.pitchRange), r) }),
    setEq: (eq: EqKnobs) => patch({ eq }),
    setVolume: (volume: number) => patch({ volume }),
    setBpm(bpm: number) {
      const t = ref.current.track;
      patch({ bpm });
      if (t) updateMixerTrack(t.id, { bpm });
    },
    setKey(text: string) {
      const t = ref.current.track;
      const parsed = parseKey(text);
      const key = parsed ? formatCamelot(parsed) : text.trim() === "" ? null : ref.current.key;
      patch({ key });
      if (t) updateMixerTrack(t.id, { key });
    },
    /** Match this deck's tempo to `masterHeardBpm`. Returns false when it cannot (no BPM). */
    syncTo(masterHeardBpm: number | null): boolean {
      const c = ref.current;
      if (!c.bpm || !masterHeardBpm) return false;
      const r = syncRate(masterHeardBpm, c.bpm, PITCH_RANGES[PITCH_RANGES.length - 1]);
      if (!r) return false;
      const range = PITCH_RANGES.find((x) => Math.abs(r.pitchPercent) <= x) ?? PITCH_RANGES[PITCH_RANGES.length - 1];
      patch({ pitchRange: range, pitchFader: faderFromPitchPercent(r.pitchPercent, range) });
      return true;
    },
  };
}

export type DeckController = ReturnType<typeof useDeck>;
