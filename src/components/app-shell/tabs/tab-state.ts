import { noteIdFromPath } from "../panes/resource-owners";

export const RETAINED_TAB_LIMIT = 6;
export const OPEN_TAB_LIMIT = 8;
export const GUIDE_ROOT = "/dashboard/guide";
export type TabId = `work-${number}`;
export type TabKey = "guide" | "community" | "qna" | `note:${string}` | `post:${string}` | `thread:${string}`;

export function workResource(pathname: string): TabKey | null {
  const noteId = noteIdFromPath(pathname);
  if (noteId) return `note:${noteId}`;
  const path = pathname.replace(/\/$/u, "");
  if (path === GUIDE_ROOT || /^\/dashboard\/guide\/(?!trash$)[^/]+$/u.test(path)) return "guide";
  if (path === "/community") return "community";
  if (path === "/dashboard/qna") return "qna";
  const detail = /^(\/community|\/dashboard\/qna)\/([^/]+)$/u.exec(path);
  if (detail) {
    try {
      const id = decodeURIComponent(detail[2]!);
      if (!/^(new|trash|edit)$/u.test(id) && !id.includes("/")) return `${detail[1] === "/community" ? "post" : "thread"}:${id}`;
    } catch { return null; }
  }
  return null;
}

export function sameWorkPath(first: string, second: string): boolean {
  const normalize = (path: string) => path.replace(/\/$/u, "").split("/").map((part) => {
    try { return encodeURIComponent(decodeURIComponent(part)); }
    catch { return part; }
  }).join("/");
  return normalize(first) === normalize(second);
}

export type WorkTab<T> = {
  id: TabId;
  resource: TabKey;
  href: string;
  title: string;
  visited: number;
  entry: T | null;
  pinned?: boolean;
  parked?: boolean;
  history?: { hrefs: string[]; index: number };
};
export type Tabs<T> = { tabs: WorkTab<T>[]; active: TabId | null; visit: number };
export type WorkPair = readonly [TabId, TabId];

export function registerTab<T>(state: Tabs<T>, route: Omit<WorkTab<T>, "visited">, historyIndex?: number): Tabs<T> {
  const existing = state.tabs.find((tab) => tab.resource === route.resource);
  if (!existing && state.tabs.length >= OPEN_TAB_LIMIT) return state;
  const visit = state.active === existing?.id ? state.visit : state.visit + 1;
  const tab = { ...existing, ...route, id: existing?.id ?? route.id, visited: visit, parked: false,
    history: tabHistory(existing, route.href, historyIndex) };
  const afterActive = state.tabs.findIndex(({ id, pinned }) => id === state.active && !pinned) + 1;
  const insert = afterActive || state.tabs.length;
  return {
    active: tab.id, visit,
    tabs: existing ? state.tabs.map((item) => item === existing ? tab : item) : [...state.tabs.slice(0, insert), tab, ...state.tabs.slice(insert)],
  };
}

export function tabHistory(tab: Pick<WorkTab<unknown>, "history" | "href"> | undefined, href: string, index?: number, replace = false) {
  const previous = tab?.history;
  if (!previous) return { hrefs: [href], index: 0 };
  if (index !== undefined && previous.hrefs[index] === href) return { ...previous, index };
  if (tab?.href === href) return previous;
  const hrefs = replace ? [...previous.hrefs] : previous.hrefs.slice(0, previous.index + 1);
  if (replace) hrefs[previous.index] = href;
  else hrefs.push(href);
  return { hrefs: hrefs.slice(-32), index: replace ? previous.index : Math.min(hrefs.length - 1, 31) };
}

export function pinTab<T>(state: Tabs<T>, id: string): Tabs<T> {
  return { ...state, tabs: state.tabs.map((tab) => tab.id === id ? { ...tab, pinned: !tab.pinned } : tab)
    .sort((a, b) => Number(Boolean(b.pinned)) - Number(Boolean(a.pinned))) };
}

export function moveTab<T>(state: Tabs<T>, id: string, target: string): Tabs<T> {
  const from = state.tabs.findIndex((tab) => tab.id === id);
  const to = state.tabs.findIndex((tab) => tab.id === target);
  const tab = state.tabs[from];
  if (!tab || to < 0 || from === to || Boolean(tab.pinned) !== Boolean(state.tabs[to]?.pinned)) return state;
  const tabs = state.tabs.filter((item) => item !== tab);
  tabs.splice(to, 0, tab);
  return { ...state, tabs };
}

export function replaceWorkPane(pair: WorkPair, source: TabId, destination: TabId): WorkPair {
  if (pair.includes(destination)) return pair;
  return pair[0] === source ? [destination, pair[1]] : [pair[0], destination];
}

export function removeTab<T>(state: Tabs<T>, id: string): Tabs<T> {
  return { ...state, active: state.active === id ? null : state.active, tabs: state.tabs.filter((tab) => tab.id !== id) };
}

export function mostRecentTab<T>(tabs: readonly WorkTab<T>[], except: string) {
  return tabs.filter((tab) => tab.id !== except).reduce<WorkTab<T> | undefined>(
    (latest, tab) => !latest || tab.visited > latest.visited ? tab : latest, undefined,
  );
}
