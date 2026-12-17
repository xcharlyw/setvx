import { describe, expect, it } from "vitest";

import { isAudioName, titleFromName } from "../src/domain/audioName";

import { deckGains, eqDb, faderFromPitchPercent, pitchPercentFromFader, pressCue, pressHotcue, playStart, rateFromPitch, effectiveBpm, type TransportInput } from "../src/domain/mixer";
import { estimateBpm, flipBpm } from "../src/domain/bpm";
import { normalizePeaks, playheadIndex, resamplePeaks } from "../src/domain/waveform";
import { MAIN_CUE_SLOT } from "../src/domain/cues";

describe("deckGains", () => {
  it("multiplies channel volume with the crossfader", () => {
    expect(deckGains(1, 1, -1)).toEqual({ a: 1, b: expect.closeTo(0, 9) });
    const g = deckGains(0.5, 1, 0, "linear");
    expect(g.a).toBeCloseTo(0.25, 9);
    expect(g.b).toBeCloseTo(0.5, 9);
  });
  it("clamps bad volumes", () => {
    expect(deckGains(2, -1, -1).a).toBe(1);
    expect(deckGains(NaN, 1, 1).a).toBe(0);
  });
});

describe("eqDb", () => {
  it("is flat in the middle, kills at the left and boosts at the right", () => {
    expect(eqDb(0)).toBe(0);
    expect(eqDb(-1)).toBe(-26);
    expect(eqDb(-0.5)).toBe(-13);
    expect(eqDb(1)).toBe(6);
    expect(eqDb(5)).toBe(6);
  });
});

describe("pitch", () => {
  it("maps the fader to percent and back", () => {
    expect(pitchPercentFromFader(0.5, 8)).toBe(4);
    expect(pitchPercentFromFader(-2, 8)).toBe(-8);
    expect(faderFromPitchPercent(4, 8)).toBe(0.5);
    expect(rateFromPitch(8)).toBeCloseTo(1.08, 9);
  });
  it("computes the heard BPM", () => {
    expect(effectiveBpm(125, 1.04)).toBeCloseTo(130, 9);
    expect(effectiveBpm(null, 1)).toBeNull();
  });
});

const base: TransportInput = { playing: false, positionSec: 10.02, durationSec: 300, cues: [], bpm: 120, gridStartSec: 0 };

describe("CUE button", () => {
  it("sets the cue on the beat grid when stopped", () => {
    const r = pressCue(base);
    expect(r.cues).toEqual([{ slot: MAIN_CUE_SLOT, positionSec: 10, label: "" }]);
    expect(r.seekTo).toBeUndefined();
  });
  it("returns to the cue and pauses while playing", () => {
    const withCue = pressCue(base).cues;
    const r = pressCue({ ...base, playing: true, positionSec: 42, cues: withCue });
    expect(r).toMatchObject({ seekTo: 10, pause: true });
  });
  it("sets a cue on the fly when playing without one", () => {
    const r = pressCue({ ...base, playing: true });
    expect(r.cues).toHaveLength(1);
    expect(r.pause).toBeUndefined();
  });
  it("moves the cue when stopped elsewhere", () => {
    const withCue = pressCue(base).cues;
    const r = pressCue({ ...base, positionSec: 20, cues: withCue });
    expect(r.cues[0].positionSec).toBe(20);
  });
});

describe("hotcues", () => {
  it("sets an empty slot, then jumps to it", () => {
    const set = pressHotcue(base, 2);
    expect(set.cues).toEqual([{ slot: 2, positionSec: 10, label: "" }]);
    expect(set.seekTo).toBeUndefined();
    const jump = pressHotcue({ ...base, playing: true, positionSec: 99, cues: set.cues }, 2);
    expect(jump.seekTo).toBe(10);
    expect(jump.pause).toBeUndefined();
  });
  it("rejects slots beyond A–D", () => {
    expect(() => pressHotcue(base, 4)).toThrow(RangeError);
  });
  it("restarts a finished track from the top", () => {
    expect(playStart(300, 300)).toBe(0);
    expect(playStart(12, 300)).toBe(12);
  });
});

function clicks(bpm: number, seconds: number, firstSec: number, rate = 100) {
  const env = new Float64Array(seconds * rate).fill(0.05);
  const period = (60 / bpm) * rate;
  for (let t = firstSec * rate; t < env.length; t += period) env[Math.round(t)] = 1;
  return env;
}

describe("estimateBpm", () => {
  it("finds 128 BPM and the first beat", () => {
    const e = estimateBpm(clicks(128, 60, 0.3));
    expect(e).not.toBeNull();
    expect(e!.bpm).toBeGreaterThan(127.5);
    expect(e!.bpm).toBeLessThan(128.5);
    expect(e!.gridStartSec % (60 / 128)).toBeCloseTo(0.3 % (60 / 128), 1);
  });
  it("finds 90 BPM", () => {
    expect(estimateBpm(clicks(90, 60, 0))!.bpm).toBeCloseTo(90, 0);
  });
  it("gives up on silence and on very short clips", () => {
    expect(estimateBpm(new Float64Array(6000))).toBeNull();
    expect(estimateBpm(clicks(128, 3, 0))).toBeNull();
  });
  it("flips half / double time", () => {
    expect(flipBpm(140, "half")).toBe(70);
    expect(flipBpm(87.5, "double")).toBe(175);
  });
});

describe("waveform", () => {
  it("max-pools peaks", () => {
    expect(resamplePeaks([0, 1, 0, 0, 0.5, 0, 0, 0], 2)).toEqual([1, 0.5]);
    expect(resamplePeaks([0.2, 0.8], 4)).toEqual([0.2, 0.2, 0.8, 0.8]);
    expect(resamplePeaks([], 3)).toEqual([0, 0, 0]);
  });
  it("normalizes and locates the playhead", () => {
    expect(normalizePeaks([0.25, 0.5])).toEqual([0.5, 1]);
    expect(normalizePeaks([0, 0])).toEqual([0, 0]);
    expect(playheadIndex(150, 300, 100)).toBe(50);
    expect(playheadIndex(400, 300, 100)).toBe(99);
    expect(playheadIndex(1, null, 100)).toBe(0);
  });
});


describe("audio names", () => {
  it("accepts audio and rejects Rekordbox XML", () => {
    expect(isAudioName("file:///x/Inbox/Track%20One.MP3")).toBe(true);
    expect(isAudioName("a.flac")).toBe(true);
    expect(isAudioName("collection.xml")).toBe(false);
    expect(isAudioName("noextension")).toBe(false);
  });
  it("makes a title", () => {
    expect(titleFromName("Some_Track.mp3")).toBe("Some Track");
    expect(titleFromName(".mp3")).toBe("Untitled");
  });
});
