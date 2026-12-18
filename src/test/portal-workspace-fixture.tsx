import assert from "node:assert/strict";
import { type TestContext } from "node:test";
import { act } from "react";
import { browser, navigationProgress, settle } from "./portal-interaction-fixture";


export function preserveWorkspaceLocation(context: TestContext) {
  const old = browser.location.href;
  context.after(() => browser.history.replaceState(null, "", old));
  return old;
}

export async function preserveWorkspaceSession(context: TestContext, navigation: "reload" | "navigate") {
  const { WORK_SESSION_KEY, WORK_OWNER_KEY, WORK_RESUME_KEY, WORK_RESUME_OPT_IN } = await import("@/components/app-shell/tabs/tab-session");
  preserveWorkspaceLocation(context);
  const keys = [WORK_SESSION_KEY, WORK_OWNER_KEY, WORK_RESUME_KEY, WORK_RESUME_OPT_IN];
  const values = [browser.sessionStorage, browser.localStorage].map((storage) => [storage, keys.map((key) => storage.getItem(key))] as const);
  const timing = Object.getOwnPropertyDescriptor(browser.performance, "getEntriesByType");
  Object.defineProperty(browser.performance, "getEntriesByType", { configurable: true, value: () => [{ type: navigation }] });
  context.after(() => {
    for (const [storage, previous] of values) for (const [index, key] of keys.entries()) {
      if (previous[index] === null) storage.removeItem(key); else storage.setItem(key, previous[index]!);
    }
    if (timing) Object.defineProperty(browser.performance, "getEntriesByType", timing); else Reflect.deleteProperty(browser.performance, "getEntriesByType");
  });
}

export function installWorkspaceViewport(context: TestContext, width: number) {
  const size = Object.getOwnPropertyDescriptor(browser.HTMLElement.prototype, "clientWidth");
  const resize = Object.getOwnPropertyDescriptor(globalThis, "ResizeObserver");
  const observers = new Set<() => void>();
  Object.defineProperty(browser.HTMLElement.prototype, "clientWidth", { configurable: true, get: () => width });
  Object.defineProperty(globalThis, "ResizeObserver", { configurable: true, writable: true, value: class {
    constructor(private readonly notify: () => void) {}
    observe(target: HTMLElement) { if (target.matches(".app-content, .pane-breakpoint")) { observers.add(this.notify); this.notify(); } }
    disconnect() { observers.delete(this.notify); }
  } });
  context.after(() => {
    if (size) Object.defineProperty(browser.HTMLElement.prototype, "clientWidth", size); else Reflect.deleteProperty(browser.HTMLElement.prototype, "clientWidth");
    if (resize) Object.defineProperty(globalThis, "ResizeObserver", resize); else Reflect.deleteProperty(globalThis, "ResizeObserver");
  });
  return async (next: number) => { width = next; await act(async () => { for (const notify of observers) notify(); }); await settle(); };
}

export async function restoredWorkspaceFixture(context: TestContext, paths: string[], active: number, pair: [number, number] | null = null, width = 1200, recent = false) {
  const { PaneHost } = await import("@/components/app-shell/panes/PaneHost");
  const { RouteEntry } = await import("@/components/app-shell/tabs/RouteEntry");
  const { bindWorkSessionOwner, saveWorkSession, setResumeEnabled, WORK_RESUME_KEY } = await import("@/components/app-shell/tabs/tab-session");
  await preserveWorkspaceSession(context, recent ? "navigate" : "reload");
  const resize = installWorkspaceViewport(context, width);
  const actorId = "review-restore-admin";
  bindWorkSessionOwner(actorId, "admin");
  if (recent) setResumeEnabled(actorId, true);
  saveWorkSession({ version: 1, actorId, role: "admin", touchedAt: Date.now(), tabs: paths.map((href) => ({ href, pinned: false })), active, pair, ratio: 50 }, actorId, recent);
  let menu: import("@/components/app-shell/tabs/WorkTabBar").WorkMenuActions | null = null;
  const setMenu = (actions: typeof menu) => { menu = actions; };
  function screen(href: string, title: string, readAt = 1, activeStudentIds?: string[], standalone = false) {
    const communityHref = "/community";
    browser.history.replaceState(null, "", href);
    const url = new URL(browser.location.href);
    return <><navigationProgress.NavigationProgress /><PaneHost className="app-content" enabled workTabsEnabled workSplitEnabled workDocumentsEnabled workMemosEnabled adminWorkspaceEnabled actorId={actorId} onWorkMenu={setMenu} pathname={url.pathname} search={url.search.slice(1)}>
      {standalone ? <><h1>{title}</h1><a href="/dashboard/admin/memos">메모 열기</a><a data-work-launch="" href="/dashboard/admin">업무함 열기</a></> : <RouteEntry route={{ kind: "page", actorId, pathname: url.pathname, search: url.searchParams.toString(), title, skeleton: "post", readAt, activeStudentIds, body: <><h1>{title}</h1><input aria-label="작업 입력" /><a href="/dashboard/admin/memos">메모 열기</a><a href={communityHref}>커뮤니티 열기</a></> }} />}
    </PaneHost></>;
  }
  return {
    screen,
    menu: () => menu,
    recent: () => JSON.parse(browser.localStorage.getItem(WORK_RESUME_KEY) ?? "null"),
    resize,
  };
}

export async function chooseRestoredWork(title: string) {
  await act(async () => {
    const tab = browser.document.querySelector(`.work-tabs-desktop [data-work-select][title="${title}"]`);
    assert.ok(tab instanceof browser.HTMLElement); tab.click();
  });
  await settle();
}
