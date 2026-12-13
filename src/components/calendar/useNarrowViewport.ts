"use client";

import { useSyncExternalStore } from "react";

/** 좁은 화면(md 미만)은 주 보기를 두지 않는다. 서버 렌더는 넓은 화면으로 본다. */
export const NARROW_QUERY = "(max-width: 47.99rem)";
function subscribeNarrow(onChange: () => void) {
  const query = window.matchMedia(NARROW_QUERY);
  query.addEventListener("change", onChange);
  return () => query.removeEventListener("change", onChange);
}
export function useNarrowViewport(): boolean {
  return useSyncExternalStore(
    subscribeNarrow,
    () => window.matchMedia(NARROW_QUERY).matches,
    () => false,
  );
}
