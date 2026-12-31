"use client";

import { useSyncExternalStore } from "react";

function subscribe(change: () => void) {
  window.addEventListener("resize", change);
  return () => window.removeEventListener("resize", change);
}

export function usePhoneViewport() {
  return useSyncExternalStore(subscribe, () => window.innerWidth < 640, () => true);
}
