import assert from "node:assert/strict";
import { test } from "node:test";
import React, { act, useEffect } from "react";
import {
  browser, navigationProgress, routerReplacements, settle, render, press,
} from "./portal-interaction-fixture";
import { restoredWorkspaceFixture, chooseRestoredWork } from "./portal-workspace-fixture";


test("새로고침은 경로 descriptor만 복원하고 보이는 분할 상대를 정식 라우트로 확인한다", async (context) => {
  const { PaneHost } = await import("@/components/app-shell/panes/PaneHost");
  const { RouteEntry, WorkRouteUnavailable } = await import("@/components/app-shell/tabs/RouteEntry");
  const { bindWorkSessionOwner, saveWorkSession, WORK_SESSION_KEY, WORK_OWNER_KEY, WORK_RESUME_KEY, WORK_RESUME_OPT_IN } = await import("@/components/app-shell/tabs/tab-session");
  const previous = browser.location.href;
  const storageKeys = [WORK_SESSION_KEY, WORK_OWNER_KEY, WORK_RESUME_KEY, WORK_RESUME_OPT_IN];
  const storageValues = [browser.sessionStorage, browser.localStorage].map((storage) => [storage, storageKeys.map((key) => storage.getItem(key))] as const);
  const timing = Object.getOwnPropertyDescriptor(browser.performance, "getEntriesByType");
  Object.defineProperty(browser.performance, "getEntriesByType", { configurable: true, value: () => [{ type: "reload" }] });
  const size = Object.getOwnPropertyDescriptor(browser.HTMLElement.prototype, "clientWidth");
  const resize = Object.getOwnPropertyDescriptor(globalThis, "ResizeObserver");
  Object.defineProperty(browser.HTMLElement.prototype, "clientWidth", { configurable: true, get: () => 1200 });
  Object.defineProperty(globalThis, "ResizeObserver", { configurable: true, writable: true, value: class {
    constructor(private readonly notify: () => void) {}
    observe(target: HTMLElement) { if (target.matches(".app-content, .pane-breakpoint")) this.notify(); }
    disconnect() {}
  } });
  context.after(() => {
    browser.history.replaceState(null, "", previous);
    for (const [storage, values] of storageValues) for (const [index, key] of storageKeys.entries()) {
      if (values[index] === null) storage.removeItem(key); else storage.setItem(key, values[index]!);
    }
    if (timing) Object.defineProperty(browser.performance, "getEntriesByType", timing); else Reflect.deleteProperty(browser.performance, "getEntriesByType");
    if (size) Object.defineProperty(browser.HTMLElement.prototype, "clientWidth", size); else Reflect.deleteProperty(browser.HTMLElement.prototype, "clientWidth");
    if (resize) Object.defineProperty(globalThis, "ResizeObserver", resize); else Reflect.deleteProperty(globalThis, "ResizeObserver");
  });
  const actorId = "restore-admin";
  const post = "/community/active-post", student = "/dashboard/admin/students/active-student?tab=overview", denied = "/dashboard/notes/denied-note";
  bindWorkSessionOwner(actorId, "admin");
  saveWorkSession({ version: 1, actorId, role: "admin", touchedAt: Date.now(), tabs: [
    { href: student, pinned: true }, { href: post, pinned: false }, { href: denied, pinned: false },
  ], active: 1, pair: [0, 1], ratio: 56 }, actorId, false);
  const mounted: string[] = [];
  function Body({ title }: { title: string }) {
    useEffect(() => { mounted.push(title); }, [title]);
    return <h1>{title}</h1>;
  }
  function screen(href: string, title?: string) {
    browser.history.replaceState(null, "", href);
    const url = new URL(browser.location.href);
    return <><navigationProgress.NavigationProgress /><PaneHost className="app-content" enabled workTabsEnabled workSplitEnabled workDocumentsEnabled workMemosEnabled adminWorkspaceEnabled
      actorId={actorId} pathname={url.pathname} search={url.search.slice(1)}>
      {title ? <RouteEntry route={{ kind: "page", actorId, pathname: url.pathname, search: url.searchParams.toString(), skeleton: "post", readAt: 1, title, body: <Body title={title} /> }} /> : <WorkRouteUnavailable />}
    </PaneHost></>;
  }
  const root = await render(context, screen(post, "서버 게시물"));
  await settle();
  assert.deepEqual(mounted, ["서버 게시물"]);
  assert.equal(routerReplacements.at(-1), student);
  assert.ok(browser.document.querySelector('.work-tabs-desktop [title="학생 상세"]'));
  assert.ok(browser.document.querySelector('.work-tabs-desktop [title="노트"]'));
  const commit = async (href: string, title?: string) => { await act(async () => root.render(screen(href, title))); await settle(); };
  await commit(student, "서버 학생");
  assert.equal(routerReplacements.at(-1), post);
  await commit(post, "서버 게시물");
  assert.deepEqual(mounted, ["서버 게시물", "서버 학생"]);
  assert.ok(browser.document.querySelector('[data-work-split]'));
  assert.equal(browser.document.querySelectorAll('.work-tab-screen:not([hidden]) h1').length, 2);
  await act(async () => {
    const tab = browser.document.querySelector('.work-tabs-desktop [title="노트"]');
    assert.ok(tab instanceof browser.HTMLElement); tab.click();
  });
  assert.equal(routerReplacements.at(-1), denied);
  await commit(denied);
  assert.match(browser.document.querySelector('.work-tab-screen:not([hidden])[aria-label="접근할 수 없는 작업"]')?.textContent ?? "", /접근할 수 없는 작업/u);
  assert.deepEqual(mounted, ["서버 게시물", "서버 학생"]);
});

test("재방문은 체크한 계정에만 선택 제안하며 붙여 넣은 정식 링크를 우선한다", async (context) => {
  const { PaneHost } = await import("@/components/app-shell/panes/PaneHost");
  const { RouteEntry } = await import("@/components/app-shell/tabs/RouteEntry");
  const { bindWorkSessionOwner, saveWorkSession, setResumeEnabled, WORK_SESSION_KEY, WORK_OWNER_KEY, WORK_RESUME_KEY, WORK_RESUME_OPT_IN } = await import("@/components/app-shell/tabs/tab-session");
  const old = browser.location.href;
  const keys = [WORK_SESSION_KEY, WORK_OWNER_KEY, WORK_RESUME_KEY, WORK_RESUME_OPT_IN];
  const values = [browser.sessionStorage, browser.localStorage].map((storage) => [storage, keys.map((key) => storage.getItem(key))] as const);
  const timing = Object.getOwnPropertyDescriptor(browser.performance, "getEntriesByType");
  Object.defineProperty(browser.performance, "getEntriesByType", { configurable: true, value: () => [{ type: "navigate" }] });
  context.after(() => {
    browser.history.replaceState(null, "", old);
    for (const [storage, previous] of values) for (const [index, key] of keys.entries()) {
      if (previous[index] === null) storage.removeItem(key); else storage.setItem(key, previous[index]!);
    }
    if (timing) Object.defineProperty(browser.performance, "getEntriesByType", timing); else Reflect.deleteProperty(browser.performance, "getEntriesByType");
  });
  const actorId = "recent-admin";
  bindWorkSessionOwner(actorId, "admin");
  setResumeEnabled(actorId, true);
  saveWorkSession({ version: 1, actorId, role: "admin", touchedAt: Date.now(), tabs: [{ href: "/dashboard/guide/old", pinned: false }], active: 0, pair: null, ratio: 50 }, actorId, true);
  const pathname = "/community/direct-post";
  browser.history.replaceState(null, "", pathname);
  await render(context, <><navigationProgress.NavigationProgress /><PaneHost className="app-content" enabled workTabsEnabled workSplitEnabled workDocumentsEnabled workMemosEnabled adminWorkspaceEnabled pathname={pathname} actorId={actorId}>
    <RouteEntry route={{ kind: "page", actorId, pathname, title: "직접 링크", skeleton: "post", readAt: 1, body: <h1>직접 링크 본문</h1> }} />
  </PaneHost></>);
  assert.ok(browser.document.querySelector('.work-tab-screen[data-work-active][aria-label="직접 링크"]'));
  assert.equal(browser.document.querySelector(".work-bar, [data-work-tabs], [data-work-mobile-trigger]"), null);
  assert.equal(browser.document.querySelector('.work-tabs-desktop [title="가이드"]'), null);
  const before = routerReplacements.length;
  await press("이전 작업 탭 1개 다시 열기");
  await settle();
  assert.equal(routerReplacements.length, before);
  assert.equal(browser.location.pathname, pathname);
  assert.ok(browser.document.querySelector('.work-tabs-desktop [title="가이드"]'));
  assert.match(browser.document.querySelector('.work-tab-screen:not([hidden]) h1')?.textContent ?? "", /직접 링크 본문/u);
});

test("그룹으로 첫 저장한 노트는 대표 학생 종료 후에도 그룹 노트 작업을 유지한다", async (context) => {
  const { PaneHost } = await import("@/components/app-shell/panes/PaneHost");
  const { RouteEntry } = await import("@/components/app-shell/tabs/RouteEntry");
  const { useTabLocation } = await import("@/components/app-shell/tabs/tab-location");
  const old = browser.location.href;
  context.after(() => browser.history.replaceState(null, "", old));
  const actorId = "group-admin", compose = "/dashboard/admin/students/one/notes/new", note = "/dashboard/notes/group-saved", roster = "/dashboard/admin";
  let promote: (() => void) | undefined;
  function Draft() {
    const tab = useTabLocation();
    React.useLayoutEffect(() => { promote = () => tab?.promoteNote?.("group-saved", note, true); }, [tab]);
    return <input aria-label="그룹 노트 입력" />;
  }
  function screen(pathname: string) {
    browser.history.replaceState(null, "", pathname);
    const composing = pathname === compose;
    return <PaneHost className="app-content" enabled workTabsEnabled workDocumentsEnabled workMemosEnabled adminWorkspaceEnabled pathname={pathname} actorId={actorId}>
      <RouteEntry route={{ kind: "page", actorId, pathname, readAt: composing ? 1 : 2, skeleton: "new-note", title: composing ? "그룹 작성" : "업무함",
        activeStudentIds: composing ? undefined : ["two"], body: composing ? <Draft /> : <h1>업무함</h1> }} />
    </PaneHost>;
  }
  const root = await render(context, screen(compose));
  await act(async () => promote?.());
  await act(async () => root.render(screen(roster)));
  await settle();
  assert.ok(browser.document.querySelector('.work-tabs-desktop [title="그룹 작성"]'));
  assert.equal(browser.document.querySelectorAll('.work-tabs-desktop [data-work-select]').length, 2);
  assert.ok(browser.document.querySelector('.work-tab-screen[data-work-active][aria-label="업무함"]'));
  assert.ok(browser.document.querySelector('.work-tab-screen input[aria-label="그룹 노트 입력"]'));
});

test("bfcache 복귀는 서버 계정 확인이 끝날 때까지 이전 작업 화면을 즉시 가린다", async (context) => {
  const { LocalDraftAccountBoundary } = await import("@/components/auth/LocalDraftAccountBoundary");
  const { WORK_SESSION_KEY, WORK_OWNER_KEY, WORK_RESUME_KEY, WORK_RESUME_OPT_IN } = await import("@/components/app-shell/tabs/tab-session");
  const oldFetch = globalThis.fetch;
  const keys = [WORK_SESSION_KEY, WORK_OWNER_KEY, WORK_RESUME_KEY, WORK_RESUME_OPT_IN];
  const values = [browser.sessionStorage, browser.localStorage].map((storage) => [storage, keys.map((key) => storage.getItem(key))] as const);
  let rejectAccount: ((reason: Error) => void) | undefined;
  let requests = 0;
  globalThis.fetch = ((input: RequestInfo | URL, options?: RequestInit) => {
    assert.equal(String(input), "/api/auth/session");
    assert.equal(options?.cache, "no-store");
    requests += 1;
    return new Promise<Response>((_, reject) => { rejectAccount = reject; });
  }) as typeof fetch;
  context.after(() => {
    globalThis.fetch = oldFetch;
    for (const [storage, previous] of values) for (const [index, key] of keys.entries()) {
      if (previous[index] === null) storage.removeItem(key); else storage.setItem(key, previous[index]!);
    }
  });
  await render(context, <><LocalDraftAccountBoundary ownerId="frozen-admin" role="admin" /><p>이전 작업 원문</p></>);
  const dispatch = (type: "pagehide" | "pageshow") => {
    const event = new browser.Event(type);
    Object.defineProperty(event, "persisted", { value: true });
    browser.dispatchEvent(event);
  };
  await act(async () => dispatch("pagehide"));
  assert.equal(browser.document.documentElement.getAttribute("data-work-account-check"), "checking");
  await act(async () => dispatch("pageshow"));
  assert.equal(requests, 1);
  assert.equal(browser.document.documentElement.getAttribute("data-work-account-check"), "checking");
  await act(async () => rejectAccount?.(new Error("offline")));
  assert.equal(browser.document.documentElement.getAttribute("data-work-account-check"), "retry");
});

test("복원 대상에서 삭제된 게시물과 질문은 관리자 직접 접근 권한이 있어도 본문을 열지 않는다", async (context) => {
  const { PaneHost } = await import("@/components/app-shell/panes/PaneHost");
  const { RouteEntry } = await import("@/components/app-shell/tabs/RouteEntry");
  const { bindWorkSessionOwner, saveWorkSession, WORK_SESSION_KEY, WORK_OWNER_KEY, WORK_RESUME_KEY, WORK_RESUME_OPT_IN } = await import("@/components/app-shell/tabs/tab-session");
  const old = browser.location.href;
  const keys = [WORK_SESSION_KEY, WORK_OWNER_KEY, WORK_RESUME_KEY, WORK_RESUME_OPT_IN];
  const values = [browser.sessionStorage, browser.localStorage].map((storage) => [storage, keys.map((key) => storage.getItem(key))] as const);
  const timing = Object.getOwnPropertyDescriptor(browser.performance, "getEntriesByType");
  Object.defineProperty(browser.performance, "getEntriesByType", { configurable: true, value: () => [{ type: "reload" }] });
  context.after(() => {
    browser.history.replaceState(null, "", old);
    for (const [storage, previous] of values) for (const [index, key] of keys.entries()) {
      if (previous[index] === null) storage.removeItem(key); else storage.setItem(key, previous[index]!);
    }
    if (timing) Object.defineProperty(browser.performance, "getEntriesByType", timing); else Reflect.deleteProperty(browser.performance, "getEntriesByType");
  });
  const actorId = "deleted-restore-admin", post = "/community/deleted-post", question = "/dashboard/qna/deleted-thread";
  bindWorkSessionOwner(actorId, "admin");
  saveWorkSession({ version: 1, actorId, role: "admin", touchedAt: Date.now(), tabs: [{ href: post, pinned: false }, { href: question, pinned: false }], active: 0, pair: null, ratio: 50 }, actorId, false);
  const mounted: string[] = [];
  function Deleted({ title }: { title: string }) {
    useEffect(() => { mounted.push(title); }, [title]);
    return <h1>{title}</h1>;
  }
  function screen(pathname: string, readAt = 1) {
    browser.history.replaceState(null, "", pathname);
    const title = pathname === post ? "삭제 게시물 원문" : "삭제 질문 원문";
    return <><navigationProgress.NavigationProgress /><PaneHost className="app-content" enabled workTabsEnabled workDocumentsEnabled workMemosEnabled adminWorkspaceEnabled actorId={actorId} pathname={pathname}>
      <RouteEntry route={{ kind: "page", actorId, pathname, title, skeleton: "post", readAt, restoreUnavailable: true, body: <Deleted title={title} /> }} />
    </PaneHost></>;
  }
  const root = await render(context, screen(post));
  await settle();
  assert.deepEqual(mounted, []);
  assert.match(browser.document.querySelector('.work-tab-screen:not([hidden])')?.textContent ?? "", /접근할 수 없는 작업/u);
  await act(async () => {
    const tab = browser.document.querySelector('.work-tabs-desktop [title="질문 대화"]');
    assert.ok(tab instanceof browser.HTMLElement); tab.click();
  });
  assert.equal(routerReplacements.at(-1), question);
  await act(async () => root.render(screen(question)));
  await settle();
  assert.match(browser.document.querySelector('.work-tab-screen:not([hidden])')?.textContent ?? "", /접근할 수 없는 작업/u);
  await act(async () => root.render(screen(question, 2)));
  await settle();
  assert.deepEqual(mounted, []);
  assert.equal(browser.document.querySelector('.work-tabs-desktop [title="삭제 질문 원문"]'), null);
});

for (const existingDestination of [true, false]) {
  test(`복원 redirect는 ${existingDestination ? "기존 목적지 탭" : "새 정식 목적지 탭"}을 연결하고 닫아도 화면이 남는다`, async (context) => {
    const guide = "/dashboard/guide/p1", home = "/dashboard/admin", draft = "/dashboard/admin/students/x/notes/new", student = "/dashboard/admin/students/x";
    const origin = existingDestination ? draft : student;
    const destination = existingDestination ? home : "/dashboard/admin/students/archived/x";
    const paths = existingDestination ? [home, origin, student, guide] : [origin, draft, guide];
    const fixture = await restoredWorkspaceFixture(context, paths, paths.length - 1);
    const root = await render(context, fixture.screen(guide, "가이드"));
    await chooseRestoredWork(existingDestination ? "새 노트" : "학생 상세");
    assert.equal(routerReplacements.at(-1), origin);
    // Next has already committed the redirect; a same-address replace cannot remount RouteEntry.
    const title = existingDestination ? "업무함" : "수강 종료 기록";
    await act(async () => root.render(fixture.screen(destination, title, 2, existingDestination ? [] : undefined)));
    await settle();
    assert.equal(browser.document.querySelector('.work-tab-screen:not([hidden]) h1')?.textContent, title);
    assert.equal(browser.document.querySelector(`.work-tabs-desktop [title="${existingDestination ? "새 노트" : "학생 상세"}"]`), null);
    assert.equal(browser.document.querySelectorAll(`.work-tabs-desktop [title="${title}"]`).length, 1);
    assert.ok(browser.document.querySelector('.work-tabs-desktop [title="접근할 수 없는 작업"]'), "목적지의 최신 학생 권한 정보도 적용한다");
    const before = routerReplacements.length;
    await chooseRestoredWork(title);
    assert.equal(routerReplacements.length, before, "현재 정식 목적지는 다시 조회할 필요가 없다");
    await act(async () => {
      const close = browser.document.querySelector(`.work-tabs-desktop button[aria-label="${title} 탭 닫기"]`);
      assert.ok(close instanceof browser.HTMLElement); close.click();
    });
    assert.equal(routerReplacements.at(-1), guide);
    await act(async () => root.render(fixture.screen(guide, "가이드", 3)));
    await settle();
    assert.equal(browser.document.querySelector('.work-tab-screen:not([hidden]) h1')?.textContent, "가이드");
  });
}

test("활성 학생 상세의 새로고침 redirect도 정식 보관 화면을 유지한다", async (context) => {
  const original = "/dashboard/admin/students/x", archive = "/dashboard/admin/students/archived/x", guide = "/dashboard/guide/p1";
  const fixture = await restoredWorkspaceFixture(context, [guide, original], 1);
  await render(context, fixture.screen(archive, "수강 종료 기록"));
  await settle();
  assert.equal(browser.document.querySelector('.work-tab-screen:not([hidden]) h1')?.textContent, "수강 종료 기록");
  assert.equal(browser.document.querySelector('.work-tabs-desktop [title="학생 상세"]'), null);
  assert.ok(browser.document.querySelector('.work-tabs-desktop [title="가이드"]'));
});

test("좁은 화면의 복원 작업을 편집한 뒤 폭을 넓혀도 활성 주소가 자동 왕복하지 않는다", async (context) => {
  const guide = "/dashboard/guide/p1", post = "/community/p1";
  const fixture = await restoredWorkspaceFixture(context, [guide, post], 1, [0, 1], 390);
  const root = await render(context, fixture.screen(post, "게시물"));
  await settle();
  const input = browser.document.querySelector('.work-tab-screen:not([hidden]) input');
  assert.ok(input instanceof browser.HTMLInputElement);
  await act(async () => { input.focus(); input.value = "보존할 입력"; input.dispatchEvent(new browser.Event("input", { bubbles: true })); });
  const before = routerReplacements.length;
  await fixture.resize(1200);
  assert.equal(routerReplacements.length, before);
  assert.equal(browser.document.querySelector('.work-tab-screen:not([hidden]) input'), input);
  assert.equal(input.value, "보존할 입력");
  assert.ok(browser.document.querySelector('[data-work-split]'));
  await press("다시 불러오기");
  assert.equal(routerReplacements.at(-1), guide);
  await act(async () => root.render(fixture.screen(guide, "가이드", 2)));
  await settle();
  assert.equal(browser.document.querySelectorAll('.work-tab-screen:not([hidden]) h1').length, 2);
  assert.equal(input.value, "보존할 입력");
});

test("재방문 제안을 거절하면 현재 작업을 최근 배치로 저장하고 포커스 표시를 제공한다", async (context) => {
  const fixture = await restoredWorkspaceFixture(context, ["/dashboard/guide/p1"], 0, null, 1200, true);
  await render(context, fixture.screen("/community/current", "현재 게시물"));
  await settle();
  const buttons = [...browser.document.querySelectorAll("button")].filter((button) => ["이전 작업 탭 1개 다시 열기", "지금은 열지 않기"].includes(button.textContent ?? ""));
  assert.equal(buttons.length, 2);
  assert.equal(browser.document.querySelector(".work-bar, [data-work-tabs], [data-work-mobile-trigger]"), null);
  const hasFocusStyle = buttons.every((button) => button.classList.contains("focus-visible:ring-2"));
  await press("지금은 열지 않기");
  await settle();
  assert.deepEqual(fixture.recent()?.tabs, [{ href: "/community/current", pinned: false }]);
  assert.ok(hasFocusStyle);
});

test("복원 요청이 출발 업무함으로 돌아와도 최신 명단으로 이전 작업을 정리한다", async (context) => {
  const home = "/dashboard/admin", draft = "/dashboard/admin/students/x/notes/new";
  const fixture = await restoredWorkspaceFixture(context, [draft, home], 1);
  const root = await render(context, fixture.screen(home, "업무함", 1, ["x"]));
  await chooseRestoredWork("새 노트");
  assert.equal(routerReplacements.at(-1), draft);
  await act(async () => root.render(fixture.screen(home, "업무함", 2, [])));
  await settle();
  assert.equal(browser.document.querySelector('.work-tab-screen:not([hidden]) h1')?.textContent, "업무함");
  assert.equal(browser.document.querySelector('.work-tabs-desktop [title="새 노트"]'), null);
  assert.equal(browser.document.querySelectorAll(".work-tab-screen").length, 1);
  assert.equal(browser.document.querySelector(".work-bar"), null);
});
