import { OPEN_TAB_LIMIT, type TabId, type Tabs, type WorkPair, type WorkTab } from "./tab-state";
import { restorableWorkRoute, type RestorableRoute } from "./work-route-registry";
import type { WorkFlags as Flags } from "./tab-state";
import type { AppRole } from "../navigation";
import { loadMemoPaneSession, writeMemoPaneSession } from "../panes/pane-session";
import { workDayMemoHref } from "@/lib/work-note-links";

export const WORK_SESSION_KEY = "portal:work-tabs:window";
export const WORK_RESUME_KEY = "portal:work-tabs:recent";
export const WORK_RESUME_OPT_IN = "portal:work-tabs:resume-owner";
export const WORK_OWNER_KEY = "portal:work-tabs:owner";
export const WORK_ACCOUNT_EVENT = "portal:work-account-changed";
export const WORK_WINDOW_AGE = 8 * 60 * 60 * 1000;
export const WORK_RESUME_AGE = 7 * 24 * 60 * 60 * 1000;

export type WorkSession = {
  version: 1;
  actorId: string;
  role: AppRole;
  touchedAt: number;
  tabs: { href: string; pinned: boolean }[];
  active: number;
  pair: [number, number] | null;
  ratio: number;
};

const hasOnly = (record: object, keys: readonly string[]) => Object.keys(record).length === keys.length && keys.every((key) => Object.hasOwn(record, key));
const isIndex = (value: unknown, length: number): value is number => Number.isInteger(value) && (value as number) >= 0 && (value as number) < length;

export function decodeWorkSession(raw: string | null, actorId: string, flags: Flags, age = WORK_WINDOW_AGE, now = Date.now()): WorkSession | null {
  if (!raw || raw.length > 18_000) return null;
  try {
    const record = JSON.parse(raw) as Partial<WorkSession> | null;
    if (!record || !hasOnly(record, ["version", "actorId", "role", "touchedAt", "tabs", "active", "pair", "ratio"]) ||
        record.version !== 1 || record.actorId !== actorId || record.role !== (flags.role ?? "admin") || !Number.isInteger(record.touchedAt) ||
        record.touchedAt! > now || now - record.touchedAt! > age || !Array.isArray(record.tabs) ||
        !record.tabs.length || record.tabs.length > OPEN_TAB_LIMIT || !isIndex(record.active, record.tabs.length) ||
        typeof record.ratio !== "number" || !Number.isFinite(record.ratio) || record.ratio < 0 || record.ratio > 100) return null;
    if (record.pair !== null && (!Array.isArray(record.pair) || record.pair.length !== 2 ||
        !record.pair.every((index) => isIndex(index, record.tabs!.length)) || record.pair[0] === record.pair[1] || !record.pair.includes(record.active))) return null;
    const keys = new Set<string>();
    let pastPinned = false;
    const retained: number[] = [];
    for (const [index, item] of record.tabs.entries()) {
      if (!item || !hasOnly(item, ["href", "pinned"]) || typeof item.href !== "string" || typeof item.pinned !== "boolean") return null;
      const allowed = restorableWorkRoute(item.href, flags);
      // 수강 중에 저장한 경로만 걸러낸다. 형식이 변조된 배치는 여전히 통째로 거절한다.
      const route = allowed ?? (flags.member ? restorableWorkRoute(item.href, { ...flags, member: false }) : null);
      if (allowed) retained.push(index);
      if (!route || route.href !== item.href || keys.has(route.resource) || (pastPinned && item.pinned)) return null;
      keys.add(route.resource);
      pastPinned ||= !item.pinned;
    }
    if (!retained.length) return null;
    const pair = record.pair?.map(index => retained.indexOf(index));
    return { ...record as WorkSession, tabs: retained.map(index => record.tabs![index]!),
      active: Math.max(0, retained.indexOf(record.active)),
      pair: pair && !pair.includes(-1) ? [pair[0]!, pair[1]!] : null };
  } catch { return null; }
}

export function describeWorkSession<T>(actorId: string, state: Tabs<T>, pair: WorkPair | null, ratio: number, flags: Flags, now = Date.now()): WorkSession | null {
  const descriptors = state.tabs.flatMap((tab) => {
    const route = !tab.unavailable && restorableWorkRoute(tab.href, flags);
    return route ? [{ id: tab.id, href: route.href, pinned: Boolean(tab.pinned) }] : [];
  }).slice(0, OPEN_TAB_LIMIT);
  if (!descriptors.length) return null;
  const index = (id: TabId | null) => descriptors.findIndex((item) => item.id === id);
  const active = Math.max(0, index(state.active));
  const positions = pair?.map(index);
  return { version: 1, actorId, role: flags.role ?? "admin", touchedAt: now,
    tabs: descriptors.map(({ href, pinned }) => ({ href, pinned })), active,
    pair: positions?.length === 2 && positions.every((position) => position >= 0) && positions.includes(active) ? positions as [number, number] : null,
    ratio: Number.isFinite(ratio) ? Math.min(100, Math.max(0, ratio)) : 50,
  };
}

// Rebuild descriptors only. The current route's actual server entry wins over
// saved paths and is never replaced by a placeholder or a saved title.
export function mergeWorkSession<T>(state: Tabs<T>, descriptors: readonly (RestorableRoute & { id: TabId; pinned: boolean })[]): Tabs<T> {
  const byResource = new Map(state.tabs.map((tab) => [tab.resource, tab]));
  const fresh: WorkTab<T>[] = descriptors.map(({ resource, href, label, id, pinned }) => {
    const live = byResource.get(resource);
    return live ? { ...live, pinned } : { id, resource, href, title: label, visited: 0, entry: null, parked: true, restored: true, pinned };
  });
  const combined = [...fresh, ...state.tabs.filter((tab) => !fresh.some((item) => item.resource === tab.resource))];
  const keep = combined.filter((tab, index) => index < OPEN_TAB_LIMIT || tab.id === state.active || tab.entry !== null);
  while (keep.length > OPEN_TAB_LIMIT) {
    const lastDormant = keep.findLastIndex((tab) => tab.entry === null && tab.id !== state.active);
    if (lastDormant < 0) break;
    keep.splice(lastDormant, 1);
  }
  return { ...state, tabs: keep.sort((a, b) => Number(Boolean(b.pinned)) - Number(Boolean(a.pinned))) };
}

function storage(kind: "localStorage" | "sessionStorage"): Storage | null {
  try { return window[kind]; } catch { return null; }
}
function get(kind: "localStorage" | "sessionStorage", key: string) {
  try { return storage(kind)?.getItem(key) ?? null; } catch { return null; }
}
function put(kind: "localStorage" | "sessionStorage", key: string, value: string | null) {
  try { if (value === null) storage(kind)?.removeItem(key); else storage(kind)?.setItem(key, value); } catch { /* Disabled device storage is optional. */ }
}

export function clearWorkSessions() {
  put("sessionStorage", WORK_SESSION_KEY, null);
  put("localStorage", WORK_RESUME_KEY, null);
  put("localStorage", WORK_RESUME_OPT_IN, null);
}
/** 같은 계정의 역할이 바뀐 배치인지. 읽지 못하는 값은 복원할 때 버린다. */
function hasOtherRole(raw: string | null, role: AppRole) {
  if (!raw) return false;
  try { return (JSON.parse(raw) as { role?: unknown } | null)?.role !== role; } catch { return true; }
}
export function bindWorkSessionOwner(actorId: string, role: AppRole, enabled = true) {
  const owner = get("localStorage", WORK_OWNER_KEY);
  const windowOwner = get("sessionStorage", WORK_OWNER_KEY);
  if ((owner && owner !== actorId) || (windowOwner && windowOwner !== actorId) || !enabled ||
      hasOtherRole(get("sessionStorage", WORK_SESSION_KEY), role) || hasOtherRole(get("localStorage", WORK_RESUME_KEY), role)) clearWorkSessions();
  if (role !== "admin") writeMemoPaneSession(null);
  put("localStorage", WORK_OWNER_KEY, actorId);
  put("sessionStorage", WORK_OWNER_KEY, actorId);
}
export function endWorkSessionOwner(actorId: string) {
  put("sessionStorage", WORK_SESSION_KEY, null);
  put("sessionStorage", WORK_OWNER_KEY, "signed-out");
  if (get("localStorage", WORK_OWNER_KEY) === actorId) {
    clearWorkSessions();
    put("localStorage", WORK_OWNER_KEY, "signed-out");
  }
  window.dispatchEvent(new Event(WORK_ACCOUNT_EVENT));
}
export function resumeEnabled(actorId: string) { return get("localStorage", WORK_RESUME_OPT_IN) === actorId; }
export function setResumeEnabled(actorId: string, enabled: boolean) {
  put("localStorage", WORK_RESUME_OPT_IN, enabled ? actorId : null);
  if (!enabled) put("localStorage", WORK_RESUME_KEY, null);
}
export function loadWorkSession(actorId: string, flags: Flags, recent = false) {
  const kind = recent ? "localStorage" : "sessionStorage";
  const key = recent ? WORK_RESUME_KEY : WORK_SESSION_KEY;
  if (recent && !resumeEnabled(actorId)) return null;
  const session = decodeWorkSession(get(kind, key), actorId, flags, recent ? WORK_RESUME_AGE : WORK_WINDOW_AGE);
  if (!session) put(kind, key, null);
  return session;
}
export function convertLegacyMemoSession(session: WorkSession | null, actorId: string, href: string, flags: Flags, now = Date.now()): WorkSession | null {
  if (!flags.memos) return session;
  const legacy = loadMemoPaneSession(actorId);
  const current = restorableWorkRoute(href, flags);
  if (!legacy || !current || legacy.anchor !== current.href.split("?")[0]) return session;
  const memo = restorableWorkRoute(workDayMemoHref(legacy.studentId, legacy.date), flags);
  if (!memo) return session;
  const base = session ?? { version: 1 as const, actorId, role: "admin" as const, touchedAt: now,
    tabs: [{ href: current.href, pinned: false }], active: 0, pair: null, ratio: 50 };
  if (base.tabs.some((item) => restorableWorkRoute(item.href, flags)?.resource === memo.resource)) {
    writeMemoPaneSession(null);
    return base;
  }
  if (base.tabs.length >= OPEN_TAB_LIMIT) return base;
  writeMemoPaneSession(null);
  return { ...base, tabs: [...base.tabs, { href: memo.href, pinned: false }] };
}
export function saveWorkSession(session: WorkSession | null, actorId: string, keepRecent: boolean) {
  const marker = get("localStorage", WORK_OWNER_KEY);
  const windowOwner = get("sessionStorage", WORK_OWNER_KEY);
  if ((marker && marker !== actorId) || (windowOwner && windowOwner !== actorId)) return;
  const raw = session ? JSON.stringify(session) : null;
  put("sessionStorage", WORK_SESSION_KEY, raw);
  if (keepRecent && resumeEnabled(actorId)) put("localStorage", WORK_RESUME_KEY, raw);
}
export function reloadNavigation() {
  return (window.performance?.getEntriesByType?.("navigation")[0] as PerformanceNavigationTiming | undefined)?.type === "reload";
}
