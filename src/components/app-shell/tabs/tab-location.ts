"use client";

import { createContext, createElement, useCallback, useContext, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from "react";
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
  promoteNote?: (noteId: string, href: string, grouped: boolean) => void;
  finishDraft?: (href: string, title: string) => void;
  documentEditing?: boolean;
  additionalNote?: boolean;
  rename: (title: string) => void;
} | null>(null);

export function useTabLocation() {
  return useContext(TabLocationContext);
}

/** 한 탭 안에서 마운트한 채 감춘 구역. 감춰진 동안에는 숨은 탭과 똑같이 연결·기록·단축키를 쉰다. */
export function TabSection({ shown, children }: { shown: boolean; children: ReactNode }) {
  const tab = useTabLocation();
  const value = useMemo(() => tab && !shown ? { ...tab, active: false, visible: false } : tab, [shown, tab]);
  return createElement(TabLocationContext.Provider, { value }, children);
}

/** 이 화면이 지금 보이는 칸인지. 작업 탭 밖에서는 늘 보인다. */
export function useTabVisible() {
  const tab = useTabLocation();
  return tab ? tab.visible ?? tab.active : true;
}

/** Keep a one-time result for the same stretch of time that its pane stays visible. */
export function useTabTransientState<T>() {
  const tab = useTabLocation();
  const visible = tab ? tab.visible ?? tab.active : true;
  const [presentation, setPresentation] = useState({ visible, generation: 0, value: null as T | null });
  if (presentation.visible !== visible) {
    setPresentation({ visible, generation: presentation.generation + 1, value: null });
  }
  const generation = visible ? presentation.generation : null;
  const current = useRef<number | null>(null);
  useLayoutEffect(() => {
    current.current = generation;
    return () => { current.current = null; };
  }, [generation]);
  const set = useCallback((value: T | null) => {
    if (generation === null || generation !== current.current) return;
    setPresentation((previous) => previous.visible && previous.generation === generation ? { ...previous, value } : previous);
  }, [generation]);
  return [visible && presentation.visible ? presentation.value : null, set] as const;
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
