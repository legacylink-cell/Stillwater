import { useFocusEffect } from "expo-router";
import { useCallback, useRef } from "react";

/** Returns a ref for a tab's main ScrollView/FlatList; every time the tab is opened it starts at the top. */
export function useScrollTopOnFocus() {
  const ref = useRef<any>(null);
  useFocusEffect(
    useCallback(() => {
      const list = ref.current;
      if (!list) return;
      if (typeof list.scrollToOffset === "function") list.scrollToOffset({ offset: 0, animated: false });
      else list.scrollTo?.({ y: 0, animated: false });
    }, []),
  );
  return ref;
}
