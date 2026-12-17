import { noteIdFromPath } from "../panes/resource-owners";

export const RETAINED_TAB_LIMIT = 6;
export const GUIDE_ROOT = "/dashboard/guide";
export type TabId = `work-${number}`;
export type TabKey = "guide" | `note:${string}`;

export function workResource(pathname: string): TabKey | null {
  const noteId = noteIdFromPath(pathname);
  if (noteId) return `note:${noteId}`;
  const path = pathname.replace(/\/$/u, "");
  if (path === GUIDE_ROOT || /^\/dashboard\/guide\/(?!trash$)[^/]+$/u.test(path)) return "guide";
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
  entry: T;
};
export type Tabs<T> = { tabs: WorkTab<T>[]; active: TabId | null; visit: number };

export function registerTab<T>(state: Tabs<T>, route: Omit<WorkTab<T>, "visited">): Tabs<T> {
  const existing = state.tabs.find((tab) => tab.resource === route.resource);
  if (!existing && state.tabs.length >= RETAINED_TAB_LIMIT) return state;
  const visit = state.active === existing?.id ? state.visit : state.visit + 1;
  const tab = { ...route, id: existing?.id ?? route.id, visited: visit };
  return {
    active: tab.id, visit,
    tabs: existing ? state.tabs.map((item) => item === existing ? tab : item) : [...state.tabs, tab],
  };
}

export function removeTab<T>(state: Tabs<T>, id: string): Tabs<T> {
  return { ...state, active: state.active === id ? null : state.active, tabs: state.tabs.filter((tab) => tab.id !== id) };
}

export function mostRecentTab<T>(tabs: readonly WorkTab<T>[], except: string) {
  return tabs.filter((tab) => tab.id !== except).reduce<WorkTab<T> | undefined>(
    (latest, tab) => !latest || tab.visited > latest.visited ? tab : latest, undefined,
  );
}
