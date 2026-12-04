import { useFocusEffect, useLocalSearchParams, useRouter } from "expo-router";
import { activateKeepAwakeAsync, deactivateKeepAwake } from "expo-keep-awake";
import * as ScreenOrientation from "expo-screen-orientation";
import { StatusBar } from "expo-status-bar";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Modal, Pressable, Text, View, type LayoutChangeEvent } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { PressableBox } from "@/components/PressableBox";
import { SegmentDigits } from "@/components/SegmentDigits";
import { useDbQuery } from "@/db/db";
import { getGig } from "@/db/repo";
import { dueAlerts, markFired, planAlerts, type FiredLog } from "@/domain/alerts";
import { timerPalette, type TimerPalette } from "@/domain/color";
import {
  ADJUST_STEP_MS,
  adjust,
  canAdjust,
  displayAt,
  formatDigits,
  MAX_SET_MS,
  MINUTE_MS,
  newQuickTimer,
  phaseAt,
  startNow,
  stop,
  type TimerDisplay,
  type TimerRun,
} from "@/domain/timer";
import { emptyLive, liveOf, runForGig, syncGigFrom } from "@/domain/sync";
import * as Bridge from "../modules/watch-bridge";
import { playPattern } from "@/lib/alertPatterns";
import { phoneAlertsEnabled } from "@/lib/phoneAlerts";
import { setLive, useLive } from "@/lib/watchSync";
import { KEYS, readJSON, useTimerColor, writeJSON } from "@/lib/settings";
import { useNow } from "@/lib/useNow";
import { useReduceMotion } from "@/lib/useReduceMotion";

/**
 * Booth mode / iPhone timer: full-screen landscape (either way round), pure
 * black, big DSEG7 digits in the chosen timer color, a key row like a stage
 * timer. The layout never changes; only colors (blink) and labels do.
 *
 * Protection against accidental taps: −5 / +5, RESET and STOP act on a long
 * press while a timer runs; ±5 can be undone for 6 s. Long-press EXIT to
 * leave. The screen stays awake only while a timer runs.
 *
 * `/timer?gig=<id>`: booth mode for a gig. The run comes from the gig plus
 * its live state (late start, ±5, stop), which is shared with the Watch so
 * both show the same absolute end time.
 */

const TIME_LEFT_OFFSETS = [10, 5];
const PRESETS = [60, 90, 120];
const MAX_MIN = MAX_SET_MS / MINUTE_MS;
const UNDO_MS = 6_000;

interface Undo {
  previous: TimerRun;
  delta: number;
  until: number;
}

function clock(ms: number): string {
  return new Date(ms).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
}

export default function TimerScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const reduceMotion = useReduceMotion();
  const [hex] = useTimerColor();
  const palette = useMemo(() => timerPalette(hex), [hex]);

  const { gig: gigParam } = useLocalSearchParams<{ gig?: string }>();
  const gigDbId = gigParam ? Number(gigParam) : null;
  const isGig = gigDbId != null;
  const gigRow = useDbQuery(`gig:${gigDbId}`, () => (gigDbId == null ? null : getGig(gigDbId)));
  const syncGig = useMemo(() => (gigRow ? syncGigFrom(gigRow, []) : null), [gigRow]);
  const live = useLive(syncGig?.id ?? "");

  const [quickRun, setQuickRun] = useState<TimerRun | null>(() => readJSON<TimerRun>(KEYS.phoneRun));
  const gigRun = useMemo(() => (syncGig ? runForGig(syncGig, live) : null), [syncGig, live]);
  const run = isGig ? gigRun : quickRun;

  const [presetMin, setPresetState] = useState<number>(() => readJSON<number>(KEYS.phonePresetMin) ?? 60);
  const [undo, setUndo] = useState<Undo | null>(null);
  const [customOpen, setCustomOpen] = useState(false);
  const [area, setArea] = useState({ width: 0, height: 0 });
  const firedKey = isGig && syncGig ? `${KEYS.phoneFired}.${syncGig.id}` : KEYS.phoneFired;
  const fired = useRef<{ key: string; runId: string | null; log: FiredLog } | null>(null);
  // All alerts of the run; dueAlerts only fires those due in the last few seconds.
  const plan = useMemo(() => (run ? planAlerts(run, 0) : []), [run]);
  const playing = useRef(false);

  const now = useNow(250);

  const setRun = useCallback(
    (next: TimerRun | null) => {
      if (isGig) {
        if (!syncGig) return;
        setLive(next ? liveOf(next, Date.now()) : { ...emptyLive(syncGig.id), editedAtMs: Date.now() });
        return;
      }
      setQuickRun(next);
      writeJSON(KEYS.phoneRun, next);
    },
    [isGig, syncGig],
  );

  const setPreset = useCallback((min: number) => {
    const clamped = Math.min(MAX_MIN, Math.max(1, Math.round(min)));
    setPresetState(clamped);
    writeJSON(KEYS.phonePresetMin, clamped);
  }, []);

  // Landscape while this screen is shown, portrait again when leaving.
  useFocusEffect(
    useCallback(() => {
      ScreenOrientation.lockAsync(ScreenOrientation.OrientationLock.LANDSCAPE);
      return () => {
        ScreenOrientation.lockAsync(ScreenOrientation.OrientationLock.PORTRAIT_UP);
      };
    }, []),
  );

  const display: TimerDisplay | null = run ? displayAt(run, now, reduceMotion) : null;
  const active = display != null && display.phase !== "stopped";

  // Screen stays awake only while a timer runs.
  useEffect(() => {
    if (active) activateKeepAwakeAsync("setvx-timer");
    else deactivateKeepAwake("setvx-timer");
    return () => {
      deactivateKeepAwake("setvx-timer");
    };
  }, [active]);

  // In-app alerts: once per (id, instant). The fired log belongs to one run.
  useEffect(() => {
    if (!run || playing.current) return;
    if (!fired.current || fired.current.key !== firedKey) {
      fired.current = { key: firedKey, ...(readJSON<{ runId: string | null; log: FiredLog }>(firedKey) ?? { runId: null, log: {} }) };
    }
    if (fired.current.runId !== run.id) fired.current = { key: firedKey, runId: run.id, log: {} };
    const due = dueAlerts(plan, now, fired.current.log);
    if (due.length === 0) return;
    fired.current = { ...fired.current, log: markFired(fired.current.log, due) };
    writeJSON(firedKey, { runId: fired.current.runId, log: fired.current.log });
    playing.current = true;
    // The sound comes from the iPhone notification; only if those are off, play it here.
    if (!phoneAlertsEnabled()) Bridge.playAlertSound(due[0].kind);
    playPattern(due[0].kind).finally(() => {
      playing.current = false;
    });
  }, [now, run, plan, firedKey]);

  // Undo is offered for UNDO_MS after a ±5 press (derived, no timer state).
  const liveUndo = undo && now <= undo.until ? undo : null;

  // ------------------------------------------------------------ actions

  const start = () => setRun(newQuickTimer(String(Date.now()), Date.now(), presetMin, TIME_LEFT_OFFSETS));

  const doAdjust = (delta: number) => {
    if (!active || !run) {
      setPreset(presetMin + delta / MINUTE_MS);
      return;
    }
    const t = Date.now();
    if (!canAdjust(run, delta, t)) return;
    setUndo({ previous: run, delta, until: t + UNDO_MS });
    setRun(adjust(run, delta, t));
  };

  const doUndo = () => {
    if (!liveUndo) return;
    setRun(liveUndo.previous);
    setUndo(null);
  };

  // ------------------------------------------------------------ view

  const onLayout = (e: LayoutChangeEvent) => {
    const { width, height } = e.nativeEvent.layout;
    setArea({ width, height });
  };

  const idleDigits = formatDigits(presetMin * 60, presetMin >= 60);
  const digits = display?.digits ?? idleDigits;
  const backdrop = display?.backdrop ?? (idleDigits.length > 5 ? "8:88:88" : "88:88");
  const lit = display?.dim ? palette.dim : palette.full;
  const label = !display
    ? isGig
      ? "GIG NOT FOUND"
      : `READY · ${presetMin} MIN`
    : display.phase === "overtime"
      ? "OVERTIME"
      : display.phase === "stopped"
        ? "STOPPED"
        : display.phase === "upcoming"
          ? `${(gigRow?.club ?? "").toUpperCase()} · STARTS IN`
          : isGig
            ? (gigRow?.club ?? "SET").toUpperCase()
            : `QUICK ${Math.round((run!.durationMs + run!.adjustMs) / MINUTE_MS)}`;
  const phase = run ? phaseAt(run, now) : null;
  const canStartNow = isGig && run != null && run.actualStartMs == null && (phase === "upcoming" || phase === "running");
  const endText = display ? `ENDS ${clock(display.endMs)}` : "";
  const canMinus = active && run ? canAdjust(run, -ADJUST_STEP_MS, now) : !isGig && presetMin > 5;
  const canPlus = active && run ? canAdjust(run, ADJUST_STEP_MS, now) : !isGig && presetMin + 5 <= MAX_MIN;

  return (
    <View
      style={{
        flex: 1,
        backgroundColor: "#000",
        paddingTop: Math.max(insets.top, 8),
        paddingBottom: Math.max(insets.bottom, 8),
        paddingLeft: Math.max(insets.left, 16),
        paddingRight: Math.max(insets.right, 16),
      }}
    >
      <StatusBar hidden />

      {/* Label row — fixed height, the "+" space is always reserved. */}
      <View style={{ height: 28, flexDirection: "row", alignItems: "center", gap: 12 }}>
        <Pressable
          onLongPress={() => router.back()}
          delayLongPress={600}
          accessibilityRole="button"
          accessibilityLabel="Exit timer, long press"
          hitSlop={10}
        >
          <Text style={{ color: palette.label, fontSize: 12, fontWeight: "700", letterSpacing: 1 }}>
            ‹ HOLD TO EXIT
          </Text>
        </Pressable>
        <View style={{ flex: 1, flexDirection: "row", justifyContent: "center", alignItems: "center", gap: 6 }}>
          <Text
            style={{ color: palette.full, fontSize: 18, fontWeight: "900", opacity: display?.overtime ? 1 : 0 }}
          >
            +
          </Text>
          <Text style={{ color: palette.label, fontSize: 14, fontWeight: "700", letterSpacing: 2 }}>{label}</Text>
        </View>
        <Text style={{ color: palette.label, fontSize: 14, fontWeight: "700", letterSpacing: 1, minWidth: 110, textAlign: "right" }}>
          {endText}
        </Text>
      </View>

      {/* Digits fill the remaining space. */}
      <View style={{ flex: 1, alignItems: "center", justifyContent: "center" }} onLayout={onLayout}>
        {area.width > 0 && (
          <SegmentDigits
            digits={digits}
            backdrop={backdrop}
            litColor={lit}
            unlitColor={palette.unlit}
            width={area.width * 0.97}
            maxFontSize={area.height * 0.92}
          />
        )}
      </View>

      {/* Thin progress bar. */}
      <View style={{ height: 4, borderRadius: 2, backgroundColor: palette.track, marginBottom: 10, overflow: "hidden" }}>
        <View style={{ height: 4, width: `${(display?.progress ?? 0) * 100}%`, backgroundColor: palette.full }} />
      </View>

      {/* Key row, like a stage timer. */}
      <View style={{ height: 52, flexDirection: "row", gap: 6 }}>
        {isGig ? (
          <Key
            label={phase === "upcoming" ? "START NOW" : "LATE START"}
            palette={palette}
            disabled={!canStartNow}
            hold
            holdMs={800}
            wide
            onAction={() => run && setRun(startNow(run, Date.now()))}
          />
        ) : (
          <>
            {PRESETS.map((m) => (
              <Key key={m} label={String(m)} palette={palette} disabled={active} selected={!active && presetMin === m} onPress={() => setPreset(m)} />
            ))}
            <Key label="CUSTOM" palette={palette} disabled={active} onPress={() => setCustomOpen(true)} />
          </>
        )}
        <Key label="−5" palette={palette} disabled={!canMinus} hold={active} onAction={() => doAdjust(-ADJUST_STEP_MS)} />
        <Key label="+5" palette={palette} disabled={!canPlus} hold={active} onAction={() => doAdjust(ADJUST_STEP_MS)} />
        <Key
          label="RESET"
          palette={palette}
          disabled={!run || (isGig && !live?.actualStartMs && !live?.adjustMs && !live?.stoppedAtMs)}
          hold
          onAction={() => {
            setUndo(null);
            setRun(null);
          }}
        />
        {active ? (
          <Key label="STOP" palette={palette} hold holdMs={1000} wide onAction={() => { setUndo(null); setRun(stop(run!, Date.now())); }} />
        ) : (
          <Key label="START" palette={palette} wide strong disabled={isGig} onPress={start} />
        )}
      </View>

      {liveUndo && (
        <PressableBox
          onPress={doUndo}
          style={{
            position: "absolute",
            top: Math.max(insets.top, 8) + 34,
            alignSelf: "center",
            paddingHorizontal: 16,
            paddingVertical: 8,
            borderRadius: 18,
            backgroundColor: palette.track,
          }}
          accessibilityRole="button"
        >
          <Text style={{ color: palette.full, fontWeight: "800", letterSpacing: 1 }}>
            UNDO {liveUndo.delta > 0 ? "+5" : "−5"}
          </Text>
        </PressableBox>
      )}

      <CustomDurationModal
        key={customOpen ? `open-${presetMin}` : "closed"}
        visible={customOpen}
        initial={presetMin}
        palette={palette}
        onClose={() => setCustomOpen(false)}
        onSet={(m) => {
          setPreset(m);
          setCustomOpen(false);
        }}
      />
    </View>
  );
}

interface KeyProps {
  label: string;
  palette: TimerPalette;
  disabled?: boolean;
  selected?: boolean;
  strong?: boolean;
  wide?: boolean;
  /** Require a long press (accidental-tap protection). */
  hold?: boolean;
  holdMs?: number;
  onPress?: () => void;
  onAction?: () => void;
}

function Key({ label, palette, disabled, selected, strong, wide, hold, holdMs = 450, onPress, onAction }: KeyProps) {
  const act = onAction ?? onPress;
  return (
    <PressableBox
      disabled={disabled}
      onPress={hold ? undefined : act}
      onLongPress={hold ? act : undefined}
      delayLongPress={holdMs}
      accessibilityRole="button"
      accessibilityLabel={hold ? `${label}, long press` : label}
      accessibilityState={{ disabled: !!disabled, selected: !!selected }}
      style={{
        flex: wide ? 1.5 : 1,
        borderRadius: 8,
        borderWidth: 1,
        borderColor: selected || strong ? palette.full : "#2a2a2a",
        backgroundColor: "#111111",
        alignItems: "center",
        justifyContent: "center",
        opacity: disabled ? 0.3 : 1,
      }}
      pressedStyle={{ backgroundColor: palette.track }}
    >
      <Text style={{ color: strong || selected ? palette.full : palette.label, fontSize: 15, fontWeight: "800", letterSpacing: 1 }}>
        {label}
      </Text>
      {hold && !disabled && (
        <Text style={{ color: palette.dim, fontSize: 9, fontWeight: "700", letterSpacing: 1 }}>HOLD</Text>
      )}
    </PressableBox>
  );
}

function CustomDurationModal({
  visible,
  initial,
  palette,
  onClose,
  onSet,
}: {
  visible: boolean;
  initial: number;
  palette: TimerPalette;
  onClose: () => void;
  onSet: (minutes: number) => void;
}) {
  // Re-mounted (key) each time it opens, so this starts from `initial`.
  const [min, setMin] = useState(initial);
  const bump = (d: number) => setMin((m) => Math.min(MAX_MIN, Math.max(1, m + d)));
  const digits = formatDigits(min * 60, min >= 60);

  return (
    <Modal visible={visible} transparent animationType="fade" supportedOrientations={["landscape"]} onRequestClose={onClose}>
      <View style={{ flex: 1, backgroundColor: "rgba(0,0,0,0.92)", alignItems: "center", justifyContent: "center", gap: 18 }}>
        <Text style={{ color: palette.label, fontWeight: "800", letterSpacing: 2 }}>CUSTOM LENGTH</Text>
        <SegmentDigits digits={digits} backdrop={digits.length > 5 ? "8:88:88" : "88:88"} litColor={palette.full} unlitColor={palette.unlit} width={360} />
        <View style={{ flexDirection: "row", gap: 8 }}>
          {[-30, -5, -1, 1, 5, 30].map((d) => (
            <PressableBox
              key={d}
              onPress={() => bump(d)}
              style={{
                width: 64,
                height: 44,
                borderRadius: 8,
                borderWidth: 1,
                borderColor: "#2a2a2a",
                backgroundColor: "#111",
                alignItems: "center",
                justifyContent: "center",
              }}
              pressedStyle={{ backgroundColor: palette.track }}
            >
              <Text style={{ color: palette.label, fontWeight: "800" }}>{d > 0 ? `+${d}` : `−${-d}`}</Text>
            </PressableBox>
          ))}
        </View>
        <View style={{ flexDirection: "row", gap: 12 }}>
          <PressableBox onPress={onClose} accessibilityRole="button" style={{ paddingHorizontal: 24, paddingVertical: 10 }}>
            <Text style={{ color: palette.label, fontWeight: "800", letterSpacing: 1 }}>CANCEL</Text>
          </PressableBox>
          <PressableBox
            onPress={() => onSet(min)}
            accessibilityRole="button"
            style={{ paddingHorizontal: 28, paddingVertical: 10, borderRadius: 8, borderWidth: 1, borderColor: palette.full }}
            pressedStyle={{ backgroundColor: palette.track }}
          >
            <Text style={{ color: palette.full, fontWeight: "900", letterSpacing: 1 }}>SET {min} MIN</Text>
          </PressableBox>
        </View>
      </View>
    </Modal>
  );
}
