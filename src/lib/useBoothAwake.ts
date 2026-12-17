import { useFocusEffect } from "expo-router";
import { activateKeepAwakeAsync, deactivateKeepAwake } from "expo-keep-awake";
import { useCallback } from "react";

/** Keeps the iPhone screen awake while the calling screen is focused. */
export function useBoothAwake(tag: string): void {
  useFocusEffect(
    useCallback(() => {
      activateKeepAwakeAsync(tag);
      return () => {
        deactivateKeepAwake(tag);
      };
    }, [tag]),
  );
}
