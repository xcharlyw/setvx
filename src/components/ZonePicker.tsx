import { useState } from "react";
import { FlatList, Modal, Pressable, Text, TextInput, View } from "react-native";

import { inZone } from "@/domain/time";
import { TIME_ZONES } from "@/domain/zones";
import { colors } from "@/theme/colors";

/** Full-screen searchable list of IANA zones; the device zone comes first. */
export function ZonePicker({
  visible,
  current,
  deviceZone,
  atMs,
  onPick,
  onClose,
}: {
  visible: boolean;
  current: string;
  deviceZone: string;
  /** Instant used to show each zone's offset (the gig start). */
  atMs: number;
  onPick: (zone: string) => void;
  onClose: () => void;
}) {
  const [query, setQuery] = useState("");
  const q = query.trim().toLowerCase().replace(/\s+/g, "_");
  const all = [deviceZone, ...TIME_ZONES.filter((z) => z !== deviceZone)];
  const zones = q ? all.filter((z) => z.toLowerCase().includes(q)) : all;

  return (
    <Modal visible={visible} animationType="slide" presentationStyle="pageSheet" onRequestClose={onClose}>
      <View className="flex-1 bg-base">
        <View className="flex-row items-center gap-3 border-b border-line p-4">
          <TextInput
            value={query}
            onChangeText={setQuery}
            placeholder="Search city or zone, e.g. Berlin"
            placeholderTextColor={colors.muted}
            autoCorrect={false}
            autoCapitalize="none"
            keyboardAppearance="dark"
            className="flex-1 rounded-xl bg-surface-2 px-3 py-3 text-base text-fg"
          />
          <Pressable onPress={onClose} accessibilityRole="button" className="p-2">
            <Text className="font-bold text-accent">Close</Text>
          </Pressable>
        </View>
        <FlatList
          data={zones}
          keyExtractor={(z) => z}
          keyboardShouldPersistTaps="handled"
          initialNumToRender={30}
          renderItem={({ item }) => (
            <Pressable
              onPress={() => {
                onPick(item);
                setQuery("");
              }}
              accessibilityRole="button"
              accessibilityState={{ selected: item === current }}
              className="flex-row items-center justify-between border-b border-line px-4 py-3"
            >
              <View className="flex-1">
                <Text className={item === current ? "font-bold text-accent" : "text-fg"}>{item.replace(/_/g, " ")}</Text>
                {item === deviceZone ? <Text className="text-xs text-muted">This iPhone</Text> : null}
              </View>
              <Text className="text-muted">UTC{inZone(atMs, item).offsetLabel}</Text>
            </Pressable>
          )}
          ListEmptyComponent={<Text className="p-4 text-muted">No zone matches “{query}”.</Text>}
        />
      </View>
    </Modal>
  );
}
