"use client";

import { createContext, useContext, useLayoutEffect, useRef } from "react";
import type { PaneLeaveCheck, PaneScope } from "./pane-navigation";

export const PaneGuards = createContext<{
  side: PaneScope;
  register: (check: PaneLeaveCheck) => () => void;
} | null>(null);

export function usePaneLeaveCheck(check?: Omit<PaneLeaveCheck, "side">): boolean {
  const context = useContext(PaneGuards);
  const current = useRef(check);
  useLayoutEffect(() => { current.current = check; });
  const enabled = Boolean(check);
  useLayoutEffect(() => {
    if (!enabled || !context) return;
    return context.register({
      side: context.side,
      get draftKey() { return current.current?.draftKey; },
      get kind() { return current.current?.kind; },
      get label() { return current.current?.label ?? ""; },
      blocked: () => current.current?.blocked() ?? false,
      flush: () => current.current?.flush?.(),
      save: () => current.current?.save?.() ?? Promise.resolve(),
      mayPreserveDraft: () => current.current?.mayPreserveDraft?.() ?? false,
      preserveDraft: () => current.current?.preserveDraft?.() ?? false,
    });
  }, [enabled, context]);
  return enabled && context !== null && context.side !== "primary";
}
