import { ScrollView, Text } from "react-native";

import { DSEG_LICENSE_TEXT } from "@/legal/dsegLicense";

export default function CreditsScreen() {
  return (
    <ScrollView className="flex-1 bg-base" contentContainerClassName="p-5 gap-4 pb-12">
      <Text className="text-lg font-bold text-fg">Credits</Text>
      <Text className="text-fg">
        Timer digits: DSEG7 Classic Bold from the DSEG font family by keshikan (github.com/keshikan/DSEG), version
        0.46, bundled unmodified under the SIL Open Font License 1.1.
      </Text>
      <Text className="text-fg">SetVX by SoulVX. Built with Expo and React Native.</Text>
      <Text className="text-fg">SetVX is open source under the MIT license (github.com/xcharlyw/setvx). Copyright 2026 Charly Wimmer.</Text>
      <Text className="mt-2 text-xs font-bold tracking-widest text-muted">DSEG LICENSE</Text>
      <Text className="font-mono text-xs text-muted">{DSEG_LICENSE_TEXT}</Text>
    </ScrollView>
  );
}
