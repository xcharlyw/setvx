import { Link } from "expo-router";
import { useState } from "react";
import { Linking, Pressable, ScrollView, Switch, Text, View } from "react-native";

import { HsvPicker } from "@/components/HsvPicker";
import { TimerPreview } from "@/components/TimerPreview";
import { checkColor, contrastOnBlack, hexToHsv, hsvToHex, parseHex, TIMER_COLOR_PRESETS } from "@/domain/color";
import { playTestPatterns } from "@/lib/alertPatterns";
import { KEYS, useStoredString, useTimerColor } from "@/lib/settings";
import { SUPPORT_EMAIL, SUPPORT_URL } from "@/lib/links";
import { colors } from "@/theme/colors";
import { syncColor, testVibrationOnWatch, useWatchSync } from "@/lib/watchSync";

export default function SettingsScreen() {
  const [hex, setStoredHex] = useTimerColor();
  // Every color change also goes to the Watch.
  const setHex = (h: string) => {
    setStoredHex(h);
    syncColor(h.toUpperCase());
  };
  const watch = useWatchSync();
  const [watchTest, setWatchTest] = useState("");
  const isPreset = TIMER_COLOR_PRESETS.some((p) => p.hex === hex.toUpperCase());
  const [customOpen, setCustomOpen] = useState(!isPreset);
  const [hsv, setHsv] = useState(() => hexToHsv(hex));
  const [testStep, setTestStep] = useState("");
  const [testing, setTesting] = useState(false);
  const [phoneAlerts, setPhoneAlerts] = useStoredString(KEYS.phoneAlerts);

  const customHex = hsvToHex(hsv.h, hsv.s, hsv.v);
  const check = checkColor(customHex);
  const previewHex = customOpen ? customHex : hex;
  const contrast = contrastOnBlack(parseHex(customHex)!);

  const runTest = async () => {
    if (testing) return;
    setTesting(true);
    await playTestPatterns(setTestStep);
    setTesting(false);
  };

  return (
    <ScrollView className="flex-1 bg-base" contentContainerClassName="p-5 gap-6 pb-12">
      <View className="gap-3">
        <Text className="text-xs font-bold tracking-widest text-muted">TIMER COLOR</Text>
        <TimerPreview hex={previewHex} />
        <Text className="text-sm text-muted">
          Used on the Watch, Always On and the iPhone timer. Digits, dim blink, unlit segments, labels and the progress
          bar all come from this one color. The background stays black.
        </Text>

        <View className="flex-row flex-wrap gap-2">
          {TIMER_COLOR_PRESETS.map((p) => {
            const selected = !customOpen && p.hex === hex.toUpperCase();
            return (
              <Pressable
                key={p.id}
                onPress={() => {
                  setHex(p.hex);
                  setHsv(hexToHsv(p.hex));
                  setCustomOpen(false);
                }}
                accessibilityRole="button"
                accessibilityState={{ selected }}
                className={`flex-row items-center gap-2 rounded-full border px-3 py-2 ${selected ? "border-accent" : "border-line"}`}
              >
                <View style={{ width: 16, height: 16, borderRadius: 8, backgroundColor: p.hex }} />
                <Text className="text-fg">{p.name}</Text>
              </Pressable>
            );
          })}
          <Pressable
            onPress={() => setCustomOpen(true)}
            accessibilityRole="button"
            accessibilityState={{ selected: customOpen }}
            className={`flex-row items-center gap-2 rounded-full border px-3 py-2 ${customOpen ? "border-accent" : "border-line"}`}
          >
            <View style={{ width: 16, height: 16, borderRadius: 8, backgroundColor: customHex }} />
            <Text className="text-fg">Custom</Text>
          </Pressable>
        </View>

        {customOpen && (
          <View className="gap-3 rounded-2xl bg-surface p-4">
            <HsvPicker h={hsv.h} s={hsv.s} v={hsv.v} onChange={setHsv} />
            <Text className="text-muted">
              {customHex} · contrast on black {contrast.toFixed(1)}:1
            </Text>
            {check === "tooDark" && (
              <Text className="font-semibold text-danger">Too dark to read on black. Pick a brighter color.</Text>
            )}
            {check === "warn" && (
              <Text className="font-semibold text-accent">Low contrast: may be hard to read in a dark booth.</Text>
            )}
            <Pressable
              disabled={check === "tooDark"}
              onPress={() => setHex(customHex)}
              accessibilityRole="button"
              className={`items-center rounded-xl py-3 ${check === "tooDark" ? "bg-surface-2" : "bg-accent"}`}
            >
              <Text className={`font-bold ${check === "tooDark" ? "text-muted" : "text-on-accent"}`}>
                {hex.toUpperCase() === customHex ? "Custom color in use" : "Use this color"}
              </Text>
            </Pressable>
          </View>
        )}
      </View>

      <View className="gap-3">
        <Text className="text-xs font-bold tracking-widest text-muted">ALERTS</Text>
        <View className="flex-row items-center justify-between rounded-2xl bg-surface p-4">
          <View className="flex-1 pr-3">
            <Text className="font-semibold text-fg">Alerts on iPhone too</Text>
            <Text className="text-sm text-muted">Sound + vibration on the iPhone at the same times as the Watch, even when SetVX is closed.</Text>
          </View>
          <Switch
            value={phoneAlerts !== "off"}
            onValueChange={(on) => setPhoneAlerts(on ? "on" : "off")}
            trackColor={{ true: colors.accent }}
          />
        </View>
        <Text className="text-sm text-muted">
          Both ring when the iPhone is unlocked or in booth mode. When the iPhone is locked and you wear the Watch, iOS may show iPhone alerts on the
          Watch instead; the Watch still has its own SetVX alerts. Ring/silent switch and Focus apply to the iPhone sound (add SetVX to a Focus&apos;s
          allowed apps to hear it in Do Not Disturb).
        </Text>
      </View>

      <View className="gap-3">
        <Text className="text-xs font-bold tracking-widest text-muted">TEST ALERTS</Text>
        <Pressable
          onPress={runTest}
          disabled={testing}
          accessibilityRole="button"
          className="items-center rounded-xl border border-accent py-3"
        >
          <Text className="font-bold text-accent">{testing ? testStep || "Playing…" : "Play both alerts on iPhone"}</Text>
        </Pressable>
        <Pressable
          onPress={async () => {
            setWatchTest("Sending…");
            try {
              await testVibrationOnWatch();
              setWatchTest("Playing on the Watch ✓");
            } catch (e) {
              setWatchTest(e instanceof Error ? e.message : "The Watch did not answer.");
            }
          }}
          disabled={!watch.status.installed}
          accessibilityRole="button"
          className={`items-center rounded-xl border py-3 ${watch.status.installed ? "border-accent" : "border-line"}`}
        >
          <Text className={`font-bold ${watch.status.installed ? "text-accent" : "text-muted"}`}>Play on the Watch</Text>
        </Pressable>
        <Text className="text-sm text-muted">
          {watchTest ||
            (watch.status.installed
              ? watch.status.reachable
                ? "Watch connected."
                : "Open SetVX on the Watch (or raise your wrist) so it can be reached."
              : watch.status.paired
                ? "SetVX is not installed on the Watch."
                : "No Apple Watch paired.")}
        </Text>
        <Text className="text-sm text-muted">1: set starts soon (da-da … da-da) · 2: time left (buzz buzz buzz).</Text>
      </View>

      <View className="gap-1 overflow-hidden rounded-2xl bg-surface">
        <Link href="/privacy" asChild>
          <Pressable className="p-4">
            <Text className="text-fg">Privacy policy</Text>
          </Pressable>
        </Link>
        <Pressable className="p-4" onPress={() => Linking.openURL(SUPPORT_URL)} accessibilityRole="link">
          <Text className="text-fg">Support page</Text>
        </Pressable>
        <Pressable className="p-4" onPress={() => Linking.openURL(`mailto:${SUPPORT_EMAIL}`)} accessibilityRole="link">
          <Text className="text-fg">E-mail · {SUPPORT_EMAIL}</Text>
        </Pressable>
        <Link href="/credits" asChild>
          <Pressable className="p-4">
            <Text className="text-fg">Credits & licenses</Text>
          </Pressable>
        </Link>
      </View>
    </ScrollView>
  );
}
