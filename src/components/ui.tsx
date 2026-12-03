/** Small shared building blocks for the setup screens (dark UI, lime accent). */
import type { ReactNode } from "react";
import { Pressable, Text, TextInput, View, type TextInputProps } from "react-native";

import { colors } from "@/theme/colors";

export function SectionTitle({ children }: { children: ReactNode }) {
  return <Text className="text-xs font-bold tracking-widest text-muted">{children}</Text>;
}

export function Card({ children, className = "" }: { children: ReactNode; className?: string }) {
  return <View className={`gap-3 rounded-2xl bg-surface p-4 ${className}`}>{children}</View>;
}

type Variant = "primary" | "outline" | "danger" | "plain";

export function Button({
  label,
  onPress,
  variant = "primary",
  disabled,
  small,
}: {
  label: string;
  onPress: () => void;
  variant?: Variant;
  disabled?: boolean;
  small?: boolean;
}) {
  const box = disabled
    ? "bg-surface-2"
    : variant === "primary"
      ? "bg-accent"
      : variant === "danger"
        ? "border border-danger"
        : variant === "outline"
          ? "border border-accent"
          : "bg-surface-2";
  const text = disabled
    ? "text-muted"
    : variant === "primary"
      ? "text-on-accent"
      : variant === "danger"
        ? "text-danger"
        : variant === "outline"
          ? "text-accent"
          : "text-fg";
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityState={{ disabled: !!disabled }}
      className={`items-center justify-center rounded-xl ${small ? "px-3 py-2" : "px-4 py-3"} ${box}`}
    >
      <Text className={`font-bold ${text}`}>{label}</Text>
    </Pressable>
  );
}

export function Chip({
  label,
  selected,
  onPress,
  accessibilityLabel,
}: {
  label: string;
  selected?: boolean;
  onPress: () => void;
  accessibilityLabel?: string;
}) {
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      accessibilityState={{ selected: !!selected }}
      className={`rounded-full border px-3 py-2 ${selected ? "border-accent bg-accent" : "border-line"}`}
    >
      <Text className={selected ? "font-bold text-on-accent" : "text-fg"}>{label}</Text>
    </Pressable>
  );
}

export function Field({ label, hint, ...input }: TextInputProps & { label: string; hint?: string }) {
  return (
    <View className="gap-1">
      <Text className="text-sm text-muted">{label}</Text>
      <TextInput
        placeholderTextColor={colors.muted}
        selectionColor={colors.accent}
        keyboardAppearance="dark"
        className="rounded-xl border border-line bg-surface-2 px-3 py-3 text-base text-fg"
        {...input}
      />
      {hint ? <Text className="text-xs text-muted">{hint}</Text> : null}
    </View>
  );
}

export function Row({
  title,
  detail,
  right,
  onPress,
}: {
  title: string;
  detail?: string | null;
  right?: string;
  onPress?: () => void;
}) {
  return (
    <Pressable onPress={onPress} disabled={!onPress} accessibilityRole={onPress ? "button" : undefined} className="flex-row items-center gap-3 p-4">
      <View className="flex-1 gap-0.5">
        <Text className="text-base text-fg" numberOfLines={1}>
          {title}
        </Text>
        {detail ? (
          <Text className="text-sm text-muted" numberOfLines={2}>
            {detail}
          </Text>
        ) : null}
      </View>
      {right != null ? <Text className="text-muted">{right}</Text> : null}
    </Pressable>
  );
}

export function Divider() {
  return <View className="h-px bg-line" />;
}
