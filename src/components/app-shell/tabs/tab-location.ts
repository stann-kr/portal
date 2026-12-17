"use client";

import { createContext, useCallback, useContext, useEffect, useRef, useState } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import type { TabId } from "./tab-state";

export const TabLocationContext = createContext<{
  tabId: TabId;
  href: string;
  active: boolean;
  visit?: number;
  visible?: boolean;
  split?: boolean;
  updateHref?: (href: string, mode: "push" | "replace") => void;
  isCurrent: () => boolean;
  requestRefresh?: () => void;
  activate?: () => void;
  noteLesson?: { selected: boolean; select: () => void };
  promoteNote?: (noteId: string, href: string) => void;
  finishDraft?: (href: string, title: string) => void;
  documentEditing?: boolean;
  additionalNote?: boolean;
  rename: (title: string) => void;
} | null>(null);

export function useTabLocation() {
  return useContext(TabLocationContext);
}

/** A result attached to the visit that requested it, such as a one-time credential. */
export function useTabTransientState<T>() {
  const tab = useTabLocation();
  const visit = tab ? (tab.active ? tab.visit ?? 0 : null) : 0;
  const [entry, setEntry] = useState<{ visit: number; value: T } | null>(null);
  const current = entry?.visit === visit;
  if (entry && !current) setEntry(null);
  const set = useCallback((value: T | null) => {
    if (value === null) setEntry((previous) => previous?.visit === visit ? null : previous);
    else if (visit !== null) setEntry({ visit, value });
  }, [visit]);
  return [current ? entry?.value ?? null : null, set] as const;
}

export function useTabRefresh() {
  const router = useRouter();
  const tab = useTabLocation();
  return useCallback(() => {
    if (tab?.requestRefresh) tab.requestRefresh();
    else if (!tab || tab.isCurrent()) router.refresh();
  }, [router, tab]);
}

/** Keep mutation refreshes with their surface even when the action form closes. */
export function useWorkRefresh(active: boolean, isCurrent: () => boolean) {
  const router = useRouter();
  const pending = useRef(false);
  const run = useCallback(() => {
    if (!isCurrent()) return;
    pending.current = false;
    router.refresh();
  }, [isCurrent, router]);
  useEffect(() => { if (active && pending.current) run(); }, [active, run]);
  return useCallback(() => {
    pending.current = true;
    run();
  }, [run]);
}

export function useTabHref() {
  return useTabLocation()?.href;
}

export function useTabPathname() {
  const tab = useTabLocation();
  const pathname = usePathname();
  return tab ? tab.href.split(/[?#]/u)[0] : pathname;
}

/** Query for this screen, including the saved address of a visible inactive pane. */
export function useTabSearchParams() {
  const href = useTabHref();
  const search = useSearchParams();
  if (!href) return search;
  return new URLSearchParams(href.split("#", 1)[0]?.split("?")[1]);
}
