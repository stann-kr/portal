"use client";

import { useCallback, useEffect, useMemo, useState, useSyncExternalStore } from "react";
import { createSecureUuid } from "@/lib/secure-uuid";
import { isPracticeMission, isPracticeResult, RECENT_LIMIT, type GuidePractice, type PracticeEntry } from "@/lib/guide-practice";
import type { PracticeResult } from "./tools/types";

export type GuideView = "lesson" | "document";
type Progress = {
  view: GuideView;
  missions: Record<string, string[]>;
  checks: Record<string, true>;
  lastSteps: Record<string, string>;
  pending?: GuidePractice;
  notified?: boolean;
};

const EMPTY: Progress = { view: "lesson", missions: {}, checks: {}, lastSteps: {} };
const CHANGED = "portal:guide-progress";
const keyOf = (actorId: string) => `guide-progress:${actorId}`;
/** 저장소를 쓸 수 없는 브라우저에서도 이 화면에서는 이어지게 한다. */
const fallback = new Map<string, string>();

function readRaw(key: string): string {
  if (fallback.has(key)) return fallback.get(key)!;
  try {
    return window.localStorage.getItem(key) ?? "";
  } catch {
    return "";
  }
}

export function parseGuideProgress(raw: string): Progress {
  try {
    const value = JSON.parse(raw) as Partial<Progress> | null;
    return {
      view: value?.view === "document" ? "document" : "lesson",
      missions: Object.fromEntries(Object.entries(value?.missions ?? {}).filter(([, ids]) =>
        Array.isArray(ids) && ids.every((id) => typeof id === "string"))),
      lastSteps: Object.fromEntries(Object.entries(value?.lastSteps ?? {}).filter(([, title]) => typeof title === "string")),
      checks: value?.checks && typeof value.checks === "object" ? value.checks : {},
      ...(value?.pending && Array.isArray(value.pending.results) && Array.isArray(value.pending.missions)
        ? { pending: {
          results: value.pending.results.filter(isPracticeResult),
          missions: value.pending.missions.filter(isPracticeMission),
        } } : {}),
      ...(value?.notified ? { notified: true } : {}),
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

/** 서버와 같은 기준으로, 오래 오프라인이어도 대기열이 무한히 커지지 않게 한다. */
function recentResults(rows: PracticeEntry[]) {
  const sorted = [...new Map(rows.map((row) => [row.id, row])).values()]
    .sort((a, b) => b.at - a.at || b.id.localeCompare(a.id));
  const best = new Map<string, PracticeEntry>();
  const counts = new Map<string, number>();
  for (const row of sorted) {
    const key = row.toolId + "/" + row.level;
    if (row.passed && row.seconds < (best.get(key)?.seconds ?? Infinity)) best.set(key, row);
  }
  return sorted.filter((row) => {
    const key = row.toolId + "/" + row.level;
    const count = (counts.get(key) ?? 0) + 1;
    counts.set(key, count);
    return count <= RECENT_LIMIT || row === best.get(key);
  });
}

/** pending이 없는 예전 기기의 과제는 첫 전송 때만 대기열에 넣는다. */
function pendingOf(current: Progress): GuidePractice {
  if (current.pending) return current.pending;
  const missions = Object.entries(current.missions).flatMap(([toolId, ids]) =>
    ids.map((missionId) => ({ toolId, missionId, at: 0 })).filter(isPracticeMission));
  return { results: [], missions };
}

export function useGuideProgress(actorId: string, isAdmin: boolean, readOnly: boolean, initial?: GuidePractice) {
  const key = keyOf(actorId);
  const raw = useSyncExternalStore(subscribe, () => readOnly ? "" : readRaw(key), () => "");
  const [preview, setPreview] = useState(EMPTY);
  const [uploaded, setUploaded] = useState<PracticeEntry[]>([]);
  const progress = useMemo(() => readOnly ? preview : parseGuideProgress(raw), [raw, preview, readOnly]);
  const update = useCallback((change: (current: Progress) => Progress) => {
    if (readOnly) {
      setPreview(change);
      return;
    }
    const next = JSON.stringify(change(parseGuideProgress(readRaw(key))));
    try {
      window.localStorage.setItem(key, next);
      fallback.delete(key);
    } catch {
      fallback.set(key, next);
    }
    window.dispatchEvent(new Event(CHANGED));
  }, [key, readOnly]);

  const sync = useCallback(async () => {
    if (readOnly || isAdmin) return;
    const batch = pendingOf(parseGuideProgress(readRaw(key)));
    if (!batch.results.length && !batch.missions.length) return;
    try {
      const { saveGuidePractice } = await import("@/lib/actions/guidePractice");
      if (!await saveGuidePractice(actorId, batch)) return;
      if (batch.results.length) setUploaded((prev) => recentResults([...prev, ...batch.results]));
      // 전송 중 추가된 판과 과제는 건드리지 않는다.
      const sent = new Set(batch.results.map((row) => row.id));
      update((current) => {
        const pending = pendingOf(current);
        return { ...current, pending: {
          results: pending.results.filter((row) => !sent.has(row.id)),
          missions: pending.missions.filter((row) => !batch.missions.some((m) =>
            m.toolId === row.toolId && m.missionId === row.missionId)),
        } };
      });
    } catch {
      // 다음 연습·가이드 열기·연결 복구 때 같은 UUID로 다시 보낸다.
    }
  }, [actorId, isAdmin, key, readOnly, update]);

  useEffect(() => {
    if (readOnly || isAdmin) return;
    void sync();
    window.addEventListener("online", sync);
    return () => window.removeEventListener("online", sync);
  }, [isAdmin, readOnly, sync]);

  const setView = useCallback((view: GuideView) => update((current) => ({ ...current, view })), [update]);
  const rememberStep = useCallback((pageId: string, title: string) => update((current) => ({
    ...current, lastSteps: { ...current.lastSteps, [pageId]: title },
  })), [update]);
  const completeMission = useCallback((toolId: string, missionId: string) => {
    if (readOnly) return false;
    const notify = !isAdmin && !parseGuideProgress(readRaw(key)).notified;
    update((current) => {
      const done = current.missions[toolId] ?? [];
      if (done.includes(missionId)) return current;
      const pending = pendingOf(current);
      return { ...current, notified: current.notified || notify, missions: { ...current.missions, [toolId]: [...done, missionId] },
        pending: { ...pending, missions: [...pending.missions, { toolId, missionId, at: Date.now() }] } };
    });
    void sync();
    return notify;
  }, [isAdmin, key, readOnly, sync, update]);
  const recordResult = useCallback((toolId: string, result: PracticeResult) => {
    if (readOnly) return false;
    const row = { ...result, toolId, at: Date.now(), id: createSecureUuid() };
    const notify = !isAdmin && !parseGuideProgress(readRaw(key)).notified;
    update((current) => {
      const pending = pendingOf(current);
      return { ...current, notified: current.notified || notify,
        pending: { ...pending, results: recentResults([row, ...pending.results]) } };
    });
    void sync();
    return notify;
  }, [isAdmin, key, readOnly, sync, update]);
  const toggleCheck = useCallback((blockId: string) => update((current) => {
    const { [blockId]: checked, ...rest } = current.checks;
    return { ...current, checks: checked ? rest : { ...rest, [blockId]: true } };
  }), [update]);
  const missions = useMemo(() => {
    const merged = { ...progress.missions };
    for (const { toolId, missionId } of initial?.missions ?? []) {
      const ids = merged[toolId] ?? [];
      if (!ids.includes(missionId)) merged[toolId] = [...ids, missionId];
    }
    return merged;
  }, [progress.missions, initial]);
  const results = useMemo(() => recentResults([
    ...(initial?.results ?? []), ...uploaded, ...(progress.pending?.results ?? []),
  ]), [initial, uploaded, progress.pending]);
  return { ...progress, missions, results, setView, rememberStep, completeMission, recordResult, toggleCheck };
}
