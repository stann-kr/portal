"use client";

import { useCallback, useMemo, useSyncExternalStore } from "react";

/**
 * 가이드를 보는 방식과 해 본 과제·연습 체크. 이 기기의 이 사용자에게만 남긴다(서버에 보내지 않는다).
 */
export type GuideView = "lesson" | "document";
type Progress = { view: GuideView; missions: Record<string, string[]>; checks: Record<string, true>; lastSteps: Record<string, string> };

const EMPTY: Progress = { view: "lesson", missions: {}, checks: {}, lastSteps: {} };
const CHANGED = "portal:guide-progress";
const keyOf = (actorId: string) => `guide-progress:${actorId}`;
/** 저장소를 쓸 수 없는 브라우저에서도 이 화면에서는 이어지게 한다. */
const fallback = new Map<string, string>();

function readRaw(key: string): string {
  try {
    return window.localStorage.getItem(key) ?? fallback.get(key) ?? "";
  } catch {
    return fallback.get(key) ?? "";
  }
}

export function parseGuideProgress(raw: string): Progress {
  try {
    const value = JSON.parse(raw) as Partial<Progress> | null;
    return {
      view: value?.view === "document" ? "document" : "lesson",
      missions: value?.missions && typeof value.missions === "object" ? value.missions : {},
      lastSteps: Object.fromEntries(Object.entries(value?.lastSteps ?? {}).filter(([, title]) => typeof title === "string")),
      checks: value?.checks && typeof value.checks === "object" ? value.checks : {},
    };
  } catch {
    return EMPTY;
  }
}

function subscribe(notify: () => void) {
  window.addEventListener(CHANGED, notify);
  window.addEventListener("storage", notify);
  return () => {
    window.removeEventListener(CHANGED, notify);
    window.removeEventListener("storage", notify);
  };
}

export function useGuideProgress(actorId: string) {
  const key = keyOf(actorId);
  const raw = useSyncExternalStore(subscribe, () => readRaw(key), () => "");
  const progress = useMemo(() => parseGuideProgress(raw), [raw]);
  const update = useCallback((change: (current: Progress) => Progress) => {
    const next = JSON.stringify(change(parseGuideProgress(readRaw(key))));
    fallback.set(key, next);
    try {
      window.localStorage.setItem(key, next);
    } catch {
      // 저장할 수 없으면 이 화면에서만 이어 간다.
    }
    window.dispatchEvent(new Event(CHANGED));
  }, [key]);
  const setView = useCallback((view: GuideView) => update((current) => ({ ...current, view })), [update]);
  const rememberStep = useCallback((pageId: string, title: string) => update((current) => ({
    ...current, lastSteps: { ...current.lastSteps, [pageId]: title },
  })), [update]);
  const completeMission = useCallback((toolId: string, missionId: string) => update((current) => {
    const done = current.missions[toolId] ?? [];
    return done.includes(missionId) ? current : { ...current, missions: { ...current.missions, [toolId]: [...done, missionId] } };
  }), [update]);
  const toggleCheck = useCallback((blockId: string) => update((current) => {
    const { [blockId]: checked, ...rest } = current.checks;
    return { ...current, checks: checked ? rest : { ...rest, [blockId]: true } };
  }), [update]);
  return { ...progress, setView, rememberStep, completeMission, toggleCheck };
}
