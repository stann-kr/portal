import assert from "node:assert/strict";
import { test } from "node:test";
import React, { act, useEffect } from "react";
import { resolvePortalLocation } from "@/lib/portal-location";
import {
  renderToString, browser, AdminPortalClient, navigationProgress, AppSidebar, routerReplacements,
  routerPushes, settle, render, press, bindPortalMocks, portalMocks, noteViewCalls,
} from "./portal-interaction-fixture";
import { installWorkspaceViewport, restoredWorkspaceFixture, preserveWorkspaceLocation } from "./portal-workspace-fixture";
import { installWorkDragGeometry, workPointer } from "./work-tab-drag-fixture";

let { lastWorkQueueProps } = portalMocks;
bindPortalMocks({
  lastWorkQueueProps: { get: () => lastWorkQueueProps, set: (value) => { lastWorkQueueProps = value; } },
});

async function linkedWork(context: import("node:test").TestContext) {
  const { PaneHost } = await import("@/components/app-shell/panes/PaneHost");
  const { RouteEntry } = await import("@/components/app-shell/tabs/RouteEntry");
  preserveWorkspaceLocation(context);
  const actorId = "linked-work-admin";
  return function screen(href: string, body: React.ReactNode = null) {
    browser.history.replaceState(null, "", href);
    const { pathname, search } = browser.location;
    return <><navigationProgress.NavigationProgress /><PaneHost className="app-content" enabled workTabsEnabled workDocumentsEnabled
      workMemosEnabled adminWorkspaceEnabled actorId={actorId} pathname={pathname} search={search.slice(1)}>
      <RouteEntry route={{ kind: "page", actorId, pathname, title: pathname, readAt: 1, skeleton: "post", body }} />
    </PaneHost></>;
  };
}

test("열린 메모판과 하루 메모는 새 링크의 학생·날짜와 출발 노트를 따른다", async (context) => {
  const { buildAdminMemoHref } = await import("@/components/app-shell/navigation");
  const { NoteDateMemoButton } = await import("@/components/notes/NoteDateMemoButton");
  const screen = await linkedWork(context);
  const root = await render(context, screen(buildAdminMemoHref({ studentId: "a", date: "2026-12-18" })));
  const target = buildAdminMemoHref({ studentId: "b", date: "2026-12-19" });
  await act(async () => root.render(screen("/dashboard/admin", <a href={target}>레슨 메모</a>)));
  const link = browser.document.querySelector(".work-tab-screen[data-work-active] a");
  assert.ok(link instanceof browser.HTMLAnchorElement);
  await act(async () => link.click());
  const board = routerReplacements.at(-1);
  await act(async () => root.render(screen("/dashboard/admin/memos/day/2026-12-18/b?fromNote=old")));
  await act(async () => root.render(screen("/dashboard/notes/next", <NoteDateMemoButton studentId="b" noteId="next"
    config={{ groupId: null, members: [{ studentId: "b", name: "학생" }], defaultDate: "2026-12-19", legacyMemo: null }} />)));
  await press("날짜 메모 옆에 열기");
  assert.deepEqual([board, routerReplacements.at(-1)], [target, "/dashboard/admin/memos/day/2026-12-19/b?fromNote=next"]);
});

test("질문에 달린 가이드 문단은 이미 열린 가이드 탭의 장과 위치를 바꾼다", async (context) => {
  const { GuideAnchorNote } = await import("@/components/qna/GuideAnchorNote");
  const screen = await linkedWork(context);
  const root = await render(context, screen("/dashboard/guide/first"));
  await act(async () => root.render(screen("/dashboard/qna/question", <GuideAnchorNote
    anchor={{ guidePageId: "next", pageTitle: "다음 장", blockId: "block-2", quote: "인용" }} />)));
  const link = browser.document.querySelector(".work-tab-screen[data-work-active] a");
  assert.ok(link instanceof browser.HTMLAnchorElement);
  await act(async () => link.click());
  assert.equal(routerReplacements.at(-1), "/dashboard/guide/next#block-2");
});

test("일반 작업 클릭은 현재 탭을 이동하고 수정키와 +는 명시적으로 새 작업을 연다", async (context) => {
  const { PaneHost } = await import("@/components/app-shell/panes/PaneHost");
  const { RouteEntry } = await import("@/components/app-shell/tabs/RouteEntry");
  const { deferPaneNavigation } = await import("@/components/app-shell/panes/pane-navigation");
  const { PaneGuards } = await import("@/components/app-shell/panes/pane-guards");
  const { useTabLocation } = await import("@/components/app-shell/tabs/tab-location");
  preserveWorkspaceLocation(context);
  const guide = "/dashboard/guide/p1", post = "/community/p1", thread = "/dashboard/qna/q1", next = "/community/p2";
  const actorId = "navigation-policy-admin";
  const note = "/dashboard/notes/previous", snapshot = note + "/snapshot?fromNote=current";
  let dirty = false, maySave = false;
  const saves: string[] = [];
  const mounts: string[] = [];
  const names: Record<string, string> = { [guide]: "가이드", [post]: "게시물", [thread]: "질문", [next]: "둘째 글" };
  function Body({ pathname }: { pathname: string }) {
    const tabId = useTabLocation()?.tabId;
    const guards = React.useContext(PaneGuards);
    useEffect(() => { mounts.push(pathname); }, [pathname]);
    useEffect(() => tabId ? guards?.register({ side: tabId, kind: "note", label: "현재 작업 입력", blocked: () => (pathname === post || pathname === note) && dirty,
      save: async () => { saves.push(pathname); if (maySave) dirty = false; return maySave; }, mayPreserveDraft: () => true, preserveDraft: async () => { dirty = false; return true; } }) : undefined, [guards, tabId, pathname]);
    return <><h1>{names[pathname]}</h1><input aria-label="작업 내용" /><a href={guide} onClick={(event) => event.preventDefault()}>가이드 링크</a>
      <a href={post} onClick={(event) => event.preventDefault()}>글 링크</a><a href={thread} onClick={(event) => event.preventDefault()}>질문 링크</a><a href={next} onClick={(event) => event.preventDefault()}>둘째 글 링크</a></>;
  }
  const screen = (href: string, readAt: number) => {
    browser.history.replaceState(null, "", href);
    const pathname = browser.location.pathname;
    return <><navigationProgress.NavigationProgress /><PaneHost className="app-content" enabled workTabsEnabled workSplitEnabled workDocumentsEnabled workMemosEnabled adminWorkspaceEnabled actorId={actorId} pathname={pathname}>
      <RouteEntry route={{ kind: "page", actorId, pathname, title: names[pathname] ?? "목록", skeleton: "post", readAt, body: <Body pathname={pathname} /> }} />
    </PaneHost></>;
  };
  const root = await render(context, screen(guide, 1));
  const count = () => browser.document.querySelectorAll(".work-tab-screen").length;
  const active = () => browser.document.querySelector(".work-tab-screen[data-work-active]")?.getAttribute("data-work-surface");
  const click = async (href: string, options: ConstructorParameters<typeof browser.MouseEvent>[1] = {}) => {
    const link = browser.document.querySelector(`.work-tab-screen:not([hidden]) a[href="${href}"]`);
    assert.ok(link instanceof browser.HTMLAnchorElement);
    await act(async () => { link.dispatchEvent(new browser.MouseEvent("click", { bubbles: true, cancelable: true, button: 0, ...options })); });
    await settle();
  };
  const commit = async (href: string, readAt: number) => { await act(async () => root.render(screen(href, readAt))); await settle(); };
  const id = active();
  await click(post);
  await commit(post, 2);
  assert.equal(count(), 1); assert.equal(active(), id);
  assert.deepEqual(mounts, [guide, post]);
  assert.equal(browser.document.querySelector(".work-bar, [data-work-tabs], [data-work-mobile-trigger]"), null);
  await act(async () => { assert.equal(deferPaneNavigation("traverse", () => {}, undefined, guide), false); });
  await commit(guide, 3);
  assert.equal(count(), 1); assert.equal(active(), id);
  await act(async () => { assert.equal(deferPaneNavigation("traverse", () => {}, undefined, post), false); });
  await commit(post, 4);
  assert.equal(count(), 1); assert.equal(active(), id);
  // Safari without the Navigation API reports the actual destination after traversal.
  for (const [href, readAt] of [[guide, 5], [post, 6]] as const) {
    browser.history.replaceState(null, "", href);
    await act(async () => { deferPaneNavigation("popstate", () => {}); });
    await commit(href, readAt);
    assert.equal(count(), 1); assert.equal(active(), id);
    assert.equal(browser.document.querySelector(".work-bar, [data-work-tabs]"), null);
  }
  const input = browser.document.querySelector('.work-tab-screen:not([hidden]) input');
  assert.ok(input instanceof browser.HTMLInputElement); input.value = "보존할 입력";
  dirty = true;
  let traversed = false;
  await act(async () => { assert.equal(deferPaneNavigation("traverse", () => { traversed = true; }, undefined, guide), true); });
  assert.match(browser.document.querySelector('[role="dialog"]')?.textContent ?? "", /현재 작업 입력/u);
  await press("취소");
  assert.equal(traversed, false);
  assert.equal(input.value, "보존할 입력"); assert.equal(active(), id); assert.equal(count(), 1);
  await click(thread); // ordinary departure is blocked by this tab's unsaved input
  assert.match(browser.document.querySelector('[role="dialog"]')?.textContent ?? "", /현재 작업 입력/u);
  assert.match(browser.document.querySelector('[role="dialog"]')?.textContent ?? "", /보관할 수 있으면 이동하고/u);
  assert.ok(Array.from(browser.document.querySelectorAll("button")).some((button) => button.textContent?.trim() === "이 기기에 남기고 이동"));
  await press("취소");
  assert.equal(input.value, "보존할 입력"); assert.equal(count(), 1);
  const before = routerReplacements.length;
  await click(thread, { metaKey: true });
  assert.ok(browser.document.querySelector(".work-bar"));
  assert.equal((browser.document.querySelector('button[aria-label="탭 안 뒤로"]') as unknown as HTMLButtonElement).disabled, false);
  assert.equal((browser.document.querySelector('button[aria-label="탭 안 앞으로"]') as unknown as HTMLButtonElement).disabled, true);
  assert.equal(count(), 2); assert.equal(active(), id); assert.equal(routerReplacements.length, before);
  assert.equal(browser.document.querySelector('.work-tab-screen[aria-label="질문"] h1'), null);
  assert.equal(input.value, "보존할 입력");
  await click(next, { ctrlKey: true, shiftKey: true });
  assert.equal(routerPushes.at(-1), next);
  await commit(next, 7);
  assert.equal(count(), 3); assert.notEqual(active(), id);
  await click(post); // an already open resource selects its original tab without losing input
  assert.equal(routerReplacements.at(-1), post);
  await commit(post, 8);
  assert.equal(active(), id); assert.equal(count(), 3);
  assert.equal(browser.document.querySelector('.work-tab-screen:not([hidden]) input'), input);
  assert.equal(input.value, "보존할 입력");
  await click(guide, { button: 1 });
  await click(guide, { shiftKey: true });
  assert.equal(count(), 3);
  maySave = true;
  await click(guide);
  await press("저장하고 이동");
  await commit(guide, 9);
  assert.equal(active(), id); assert.equal(count(), 3); assert.ok(saves.length >= 2);
  await press("새 작업 탭");
  await press("커뮤니티 열기");
  assert.equal(routerPushes.at(-1), "/community");
  await commit("/community", 10);
  assert.equal(count(), 4);

  await commit(snapshot, 11);
  await commit(note, 12);
  dirty = true;
  maySave = false;
  const replacements = routerReplacements.length;
  await press("탭 안 뒤로");
  assert.match(browser.document.querySelector('[role="dialog"]')?.textContent ?? "", /현재 작업 입력/u);
  await press("취소");
  await act(async () => { assert.equal(deferPaneNavigation("traverse", () => {}, undefined, snapshot), true); });
  await press("취소");
  await act(async () => {
    browser.history.replaceState(null, "", snapshot);
    const back = new browser.PopStateEvent("popstate");
    Object.defineProperty(back, "isTrusted", { value: true });
    browser.dispatchEvent(back);
  });
  assert.equal(browser.location.pathname, note);
  await press("취소");
  assert.equal(routerReplacements.length, replacements);
});

test("분할 비활성 칸의 일반 링크는 그 탭만 교체하고 미지원 수정키는 가로채지 않는다", async (context) => {
  const guide = "/dashboard/guide/p1", post = "/community/p1", thread = "/dashboard/qna/q1";
  const fixture = await restoredWorkspaceFixture(context, [guide, post], 1, [0, 1], 1200);
  const root = await render(context, fixture.screen(post, "게시물"));
  await act(async () => root.render(fixture.screen(guide, "가이드", 2))); await settle();
  await act(async () => root.render(fixture.screen(post, "게시물", 3))); await settle();
  const source = browser.document.querySelector('.work-tab-screen[aria-label="가이드"]');
  const destination = browser.document.querySelector('.work-tab-screen[aria-label="게시물"]');
  assert.ok(source instanceof browser.HTMLElement && destination instanceof browser.HTMLElement);
  const sourceId = source.dataset.workSurface;
  const targetId = destination.dataset.workSurface;
  const input = destination.querySelector("input");
  assert.ok(input instanceof browser.HTMLInputElement); input.value = "다른 칸 보존";
  const unsupported = browser.document.createElement("a"); unsupported.href = "/account/password"; unsupported.textContent = "비밀번호 변경";
  source.append(unsupported);
  const down = new browser.MouseEvent("mousedown", { bubbles: true, cancelable: true, ctrlKey: true });
  unsupported.dispatchEvent(down);
  assert.equal(down.defaultPrevented, false);
  const modifier = new browser.MouseEvent("click", { bubbles: true, cancelable: true, ctrlKey: true });
  await act(async () => unsupported.dispatchEvent(modifier));
  assert.equal(modifier.defaultPrevented, false);
  assert.equal(browser.document.querySelectorAll('.work-tabs-desktop [data-work-select]').length, 2);
  const link = browser.document.createElement("a"); link.href = thread; link.textContent = "질문 열기";
  link.addEventListener("click", (event) => event.preventDefault()); source.append(link);
  await act(async () => link.click());
  await act(async () => root.render(fixture.screen(thread, "질문", 4))); await settle();
  const replaced = browser.document.querySelector('.work-tab-screen[aria-label="질문"]');
  assert.ok(replaced instanceof browser.HTMLElement); assert.equal(replaced.dataset.workSurface, sourceId);
  assert.equal(destination.dataset.workSurface, targetId); assert.equal(input.value, "다른 칸 보존");
  assert.equal(browser.document.querySelectorAll('.work-tabs-desktop [data-work-select]').length, 2);
  assert.equal(browser.document.querySelectorAll('.work-tab-screen:not([hidden]) h1').length, 2);
});

for (const terminal of ["404", "error", "return"] as const) {
  test(`일반 이동 ${terminal} 복귀 뒤 옆에 열기는 원래 작업의 새 입력과 분할을 보존한다`, async (context) => {
    const { PaneHost } = await import("@/components/app-shell/panes/PaneHost");
    const { RouteEntry, WorkRouteUnavailable, WorkRouteError } = await import("@/components/app-shell/tabs/RouteEntry");
    const { PaneGuards } = await import("@/components/app-shell/panes/pane-guards");
    const { usePaneControls } = await import("@/components/app-shell/panes/pane-controls");
    const { useTabLocation } = await import("@/components/app-shell/tabs/tab-location");
    const { guardAppNavigation } = await import("@/components/app-shell/panes/pane-navigation");
    const note = "/dashboard/notes/source", missing = "/dashboard/notes/missing", guide = "/dashboard/guide/p1";
    await restoredWorkspaceFixture(context, [note], 0);
    const actorId = "review-restore-admin";
    let dirty = false, saves = 0;
    function Body({ pathname }: { pathname: string }) {
      const tabId = useTabLocation()?.tabId;
      const guards = React.useContext(PaneGuards);
      const controls = usePaneControls();
      useEffect(() => tabId ? guards?.register({ side: tabId, kind: "note", label: "원본 입력", blocked: () => pathname === note && dirty,
        save: async () => { saves++; return false; } }) : undefined, [guards, pathname, tabId]);
      return <><h1>{pathname === note ? "원본 노트" : "가이드"}</h1><input aria-label="원본 입력" />
        {pathname === note ? <button onClick={() => controls?.openWorkBeside?.(guide, tabId)}>가이드 옆에 열기</button> : null}</>;
    }
    const screen = (pathname: string, readAt: number, revoked = false) => {
      browser.history.replaceState(null, "", pathname);
      return <><navigationProgress.NavigationProgress /><PaneHost className="app-content" enabled workTabsEnabled workSplitEnabled workDocumentsEnabled workMemosEnabled adminWorkspaceEnabled actorId={actorId} pathname={pathname}>
        {pathname === missing || revoked ? <>{terminal === "404" ? <WorkRouteUnavailable /> : <WorkRouteError />}<h1>화면 없음</h1></> :
          <RouteEntry route={{ kind: "page", actorId, pathname, title: pathname === note ? "원본 노트" : "가이드", skeleton: "post", readAt, body: <Body pathname={pathname} /> }} />}
      </PaneHost></>;
    };
    const root = await render(context, screen(note, 1));
    const input = browser.document.querySelector('.work-tab-screen:not([hidden]) input');
    assert.ok(input instanceof browser.HTMLInputElement);
    const sourceId = browser.document.querySelector('.work-tab-screen[data-work-active]')?.getAttribute('data-work-surface');
    await act(async () => guardAppNavigation(missing, () => {}));
    if (terminal !== "return") { await act(async () => root.render(screen(missing, 2))); await settle(); }
    await act(async () => root.render(screen(note, 3))); await settle();
    assert.equal(browser.document.querySelector('.work-tab-screen:not([hidden]) input'), input);
    dirty = true; input.value = "복귀 후 미전송 입력";
    await press("가이드 옆에 열기");
    assert.equal(routerPushes.at(-1), guide);
    await act(async () => root.render(screen(guide, 4))); await settle();
    assert.equal(browser.document.querySelectorAll('.work-tabs-desktop [data-work-select]').length, 2);
    assert.ok(browser.document.querySelector('[data-work-split]'));
    assert.equal(browser.document.querySelector(`.work-tab-screen[data-work-surface="${sourceId}"] input`), input);
    assert.equal(input.value, "복귀 후 미전송 입력");
    assert.equal(input.closest("[hidden]"), null);
    assert.equal(saves, 0);
    if (terminal !== "404") return;
    // 보던 가이드 장이 회수돼 그 주소가 404면, 노트로 돌아와도 옆 칸에 본문이 남지 않는다.
    await act(async () => root.render(screen(guide, 5, true))); await settle();
    await act(async () => root.render(screen(note, 6))); await settle();
    assert.equal([...browser.document.querySelectorAll(".work-tab-screen h1")].some((node) => node.textContent === "가이드"), false);
    assert.ok(browser.document.querySelector('.work-tab-screen:not([hidden])[aria-label="접근할 수 없는 작업"]'));
  });
}

test("문서 작업 스위치 0인 분할에서 일반 노트 링크는 두 문서 칸을 만들지 않는다", async (context) => {
  const { PaneHost } = await import("@/components/app-shell/panes/PaneHost");
  const { RouteEntry } = await import("@/components/app-shell/tabs/RouteEntry");
  const { usePaneControls } = await import("@/components/app-shell/panes/pane-controls");
  function GuideOpen() { const controls = usePaneControls(); return <button onClick={() => controls?.openWorkBeside?.(note)}>첫 노트 옆에 열기</button>; }
  const guide = "/dashboard/guide/p1", note = "/dashboard/notes/n1", next = "/dashboard/notes/n2";
  const old = browser.location.href;
  const size = Object.getOwnPropertyDescriptor(browser.HTMLElement.prototype, "clientWidth");
  const resize = Object.getOwnPropertyDescriptor(globalThis, "ResizeObserver");
  Object.defineProperty(browser.HTMLElement.prototype, "clientWidth", { configurable: true, get: () => 1200 });
  Object.defineProperty(globalThis, "ResizeObserver", { configurable: true, writable: true, value: class {
    constructor(private readonly notify: () => void) {}
    observe(target: HTMLElement) { if (target.matches(".app-content, .pane-breakpoint")) this.notify(); }
    disconnect() {}
  } });
  context.after(() => {
    browser.history.replaceState(null, "", old);
    if (size) Object.defineProperty(browser.HTMLElement.prototype, "clientWidth", size); else Reflect.deleteProperty(browser.HTMLElement.prototype, "clientWidth");
    if (resize) Object.defineProperty(globalThis, "ResizeObserver", resize); else Reflect.deleteProperty(globalThis, "ResizeObserver");
  });
  const actorId = "review-rollback-admin";
  const screen = (pathname: string, readAt: number) => {
    browser.history.replaceState(null, "", pathname);
    const title = pathname === guide ? "가이드" : pathname === note ? "첫 노트" : "둘째 노트";
    return <><navigationProgress.NavigationProgress /><PaneHost className="app-content" enabled workTabsEnabled workSplitEnabled noteEditingEnabled workDocumentsEnabled={false} actorId={actorId} pathname={pathname}>
      <RouteEntry route={{ kind: "page", actorId, pathname, title, skeleton: "post", readAt, body: <><h1>{title}</h1><input aria-label={title} />{pathname === guide ? <GuideOpen /> : null}</> }} />
    </PaneHost></>;
  };
  const root = await render(context, screen(guide, 1));
  await settle();
  await press("첫 노트 옆에 열기");
  assert.equal(routerPushes.at(-1), note);
  await act(async () => root.render(screen(note, 2))); await settle();
  assert.ok(browser.document.querySelector('[data-work-split]'));
  const source = browser.document.querySelector('.work-tab-screen[aria-label="가이드"]');
  assert.ok(source instanceof browser.HTMLElement);
  const before = source.dataset.workSurface;
  const link = browser.document.createElement("a"); link.href = next;
  link.addEventListener("click", (event) => event.preventDefault()); source.append(link);
  await act(async () => link.click());
  await act(async () => root.render(screen(next, 4))); await settle();
  assert.equal(Boolean(browser.document.querySelector('[data-work-split]')), false);
  assert.equal(browser.document.querySelectorAll('.work-tab-screen:not([hidden]) h1').length, 1);
  assert.equal(browser.document.querySelector('.work-tab-screen:not([hidden]) h1')?.textContent, "둘째 노트");
  assert.equal(browser.document.querySelector('.work-tab-screen[data-work-active]')?.getAttribute('data-work-surface'), before);
  assert.ok(browser.document.querySelector('.work-tab-screen[hidden][aria-label="첫 노트"]'));
});

test("탭 없는 업무함도 서버 작업 화면의 주소와 일정 이동을 유지한다", async (context) => {
  const { StandaloneWorkHomeContext } = await import("@/components/app-shell/tabs/RouteEntry");
  preserveWorkspaceLocation(context);
  browser.history.replaceState(null, "", "/dashboard/admin");
  await render(context, <><navigationProgress.NavigationProgress /><StandaloneWorkHomeContext.Provider value={true}>
    <AdminPortalClient
      initialLocation={resolvePortalLocation("admin", {})}
      adminId="admin" qnaThreads={[]} pendingAssignments={[]} referenceTime={new Date()}
      students={[{ id: "student", email: "student@example.test", displayName: "학생", createdAt: null, currentModule: null, nextLessonDate: null, pendingFeedbackCount: 0, openQnaCount: 0 }]}
    />
  </StandaloneWorkHomeContext.Provider></>);
  await settle();
  assert.equal(browser.location.pathname + browser.location.search, "/dashboard/admin");
  assert.equal(lastWorkQueueProps?.weekAside, undefined, "업무함 이번 주 레슨 머리에는 레슨 캘린더 다시 읽기 키를 두지 않는다(IA-02)");
  assert.ok(lastWorkQueueProps?.onOpenSchedule);
  await act(async () => lastWorkQueueProps?.onOpenSchedule?.());
  assert.equal(routerPushes.at(-1), "/dashboard/admin?section=schedule");
});

test("한 작업의 선택기·고정·닫기는 기존 계정 메뉴에서 접근하고 작업 막대는 숨긴다", async (context) => {
  const { RouteEntry } = await import("@/components/app-shell/tabs/RouteEntry");
  preserveWorkspaceLocation(context);
  const { SkipToContent } = await import("@/components/app-shell/SkipToContent");
  const channel = Object.getOwnPropertyDescriptor(globalThis, "BroadcastChannel");
  // Like the theme-menu harness, model a browser without cross-tab theme
  // broadcasting so Node does not retain the module's page-lifetime channel.
  Object.defineProperty(globalThis, "BroadcastChannel", { configurable: true, writable: true, value: undefined });
  context.after(() => {
    if (channel) Object.defineProperty(globalThis, "BroadcastChannel", channel);
    else Reflect.deleteProperty(globalThis, "BroadcastChannel");
  });
  const pathname = "/community/one-work", actorId = "single-menu-admin";
  browser.history.replaceState(null, "", pathname);
  const screen = (path: string, title: string) => <><SkipToContent /><navigationProgress.NavigationProgress />
    <AppSidebar role="admin" displayName="관리자" ownerId={actorId} canDeleteAccount={false} pendingPage={null}
      workTabsEnabled workDocumentsEnabled workMemosEnabled workSplitEnabled adminWorkspaceEnabled>
      <RouteEntry route={{ kind: "page", pathname: path, actorId, title, skeleton: "post", readAt: 1, body: <h1>{title}</h1> }} />
    </AppSidebar></>;
  const root = await render(context, screen(pathname, "게시물"));
  const skip = browser.document.querySelector('a[href="#main-content"]');
  assert.ok(skip instanceof browser.HTMLAnchorElement);
  await act(async () => skip.click());
  assert.equal(browser.document.activeElement, browser.document.querySelector(".work-tab-screen[data-work-active]"));
  const openAccount = async () => {
    const trigger = browser.document.querySelector('aside button[aria-label="계정 메뉴"]');
    assert.ok(trigger instanceof browser.HTMLElement);
    await act(async () => {
      trigger.focus();
      trigger.dispatchEvent(new browser.KeyboardEvent("keydown", { key: "ArrowDown", bubbles: true }));
    });
    await settle();
  };
  const choose = async (title: string) => {
    const item = [...browser.document.querySelectorAll('[role="menuitem"]')].find(node => node.textContent?.trim() === title);
    assert.ok(item instanceof browser.HTMLElement, title);
    await act(async () => item.click());
    await settle();
  };
  assert.equal(browser.document.querySelector(".work-bar, [data-work-tabs], [data-work-mobile-trigger]"), null);
  await openAccount();
  await choose("새 작업 탭");
  assert.ok(browser.document.querySelector(".work-picker"));
  await press("작업 선택 닫기");
  await openAccount();
  await choose("현재 작업 고정");
  await openAccount();
  assert.ok([...browser.document.querySelectorAll('[role="menuitem"]')].some(node => node.textContent?.trim() === "고정 해제 후 작업 닫기"));
  await choose("고정 해제 후 작업 닫기");
  assert.equal(routerReplacements.at(-1), "/dashboard/admin");
  browser.history.replaceState(null, "", "/dashboard/admin");
  await act(async () => root.render(screen("/dashboard/admin", "업무함"))); await settle();
  assert.equal(browser.document.querySelector(".work-tab-screen"), null);
  assert.equal(browser.document.querySelector(".work-bar, [data-work-tabs], [data-work-mobile-trigger]"), null);
});

test("빈 작업은 막대와 모바일 키 및 sticky 오프셋 없이 복원·새 열기·마지막 닫기를 처리한다", async (context) => {
  const home = "/dashboard/admin", memo = "/dashboard/admin/memos", unsupported = "/dashboard/settings";
  const fixture = await restoredWorkspaceFixture(context, [memo], 0, null, 1200, true);
  const assertHidden = () => {
    assert.equal(browser.document.querySelector(".work-bar, [data-work-mobile-trigger], [data-work-tabs]"), null);
    assert.equal(browser.document.querySelector('button[aria-label="새 작업 탭"], button[aria-label="전체 작업"]'), null);
    assert.equal(browser.document.querySelector("[data-work-split]"), null);
  };
  const first = renderToString(fixture.screen(unsupported, "설정", 1, undefined, true));
  assert.doesNotMatch(first, /data-work-tab-bar|data-work-mobile-trigger|data-work-tabs=/u);
  const root = await render(context, fixture.screen(unsupported, "설정", 1, undefined, true));
  await settle();
  assertHidden();
  assert.match(browser.document.body.textContent ?? "", /이전 작업 탭 1개 다시 열기/u);
  await press("지금은 열지 않기");
  assertHidden();
  await act(async () => {
    const link = browser.document.querySelector('a[href="/dashboard/admin/memos"]');
    assert.ok(link instanceof browser.HTMLAnchorElement);
    link.dispatchEvent(new browser.MouseEvent("click", { bubbles: true, cancelable: true, button: 0, metaKey: true }));
  });
  await settle();
  assert.equal(browser.document.querySelectorAll(".work-tab-screen").length, 1);
  assertHidden();
  await act(async () => fixture.menu()?.open());
  await press("메모판");
  await act(async () => root.render(fixture.screen(memo, "메모", 2))); await settle();
  assert.ok(browser.document.querySelector('.work-tab-screen:not([hidden])[aria-label="메모"]'));
  const input = browser.document.querySelector('.work-tab-screen:not([hidden]) input');
  assert.ok(input instanceof browser.HTMLInputElement);
  input.focus();
  input.value = "입력 보존";
  await act(async () => {
    const link = browser.document.querySelector('.work-tab-screen:not([hidden]) a[href="/community"]');
    assert.ok(link instanceof browser.HTMLAnchorElement);
    const down = new browser.MouseEvent("mousedown", { bubbles: true, cancelable: true, button: 0, metaKey: true });
    link.dispatchEvent(down);
    assert.equal(down.defaultPrevented, true);
    link.dispatchEvent(new browser.MouseEvent("click", { bubbles: true, cancelable: true, button: 0, metaKey: true }));
  });
  await settle();
  assert.equal(browser.document.querySelectorAll(".work-tabs-desktop [data-work-select]").length, 2);
  assert.ok(browser.document.querySelector("[data-work-tabs]"));
  assert.ok(browser.document.querySelector("[data-work-mobile-trigger]"));
  assert.equal(browser.document.activeElement, input);
  await act(async () => {
    const close = browser.document.querySelector('.work-bar button[aria-label="커뮤니티 탭 닫기"]');
    assert.ok(close instanceof browser.HTMLElement); close.focus(); close.click();
  });
  await settle();
  assertHidden();
  assert.equal(browser.document.querySelector('.work-tab-screen:not([hidden]) input'), input);
  assert.equal(input.value, "입력 보존");
  assert.equal(browser.document.activeElement, input.closest(".work-tab-screen"));
  assert.equal(fixture.menu()?.single?.title, "메모");
  await act(async () => fixture.menu()?.single?.close()); await settle();
  assertHidden();
  assert.equal(routerReplacements.at(-1), home);
  await act(async () => root.render(fixture.screen(home, "업무함", 3))); await settle();
  assertHidden();
  assert.equal(browser.document.querySelector(".work-tab-route:not([hidden]) h1")?.textContent, "업무함");
  await act(async () => {
    const link = browser.document.querySelector('.work-tab-route:not([hidden]) a[href="/dashboard/admin/memos"]');
    assert.ok(link instanceof browser.HTMLAnchorElement);
    link.dispatchEvent(new browser.MouseEvent("click", { bubbles: true, cancelable: true, button: 0, metaKey: true, shiftKey: true }));
  });
  await settle();
  await act(async () => root.render(fixture.screen(memo, "메모", 4))); await settle();
  assert.equal(browser.document.querySelectorAll(".work-tab-screen").length, 1);
  assertHidden();
  await act(async () => root.render(fixture.screen(home, "업무함", 5))); await settle();
  await press("메모 탭 닫기");
  assertHidden();
  await act(async () => fixture.menu()?.single?.close()); await settle();
  assertHidden();
  assert.equal(browser.document.querySelector(".work-tab-route:not([hidden]) h1")?.textContent, "업무함");

  // A background launch from the plain inbox also registers that current
  // screen again, even when the last closed tab was the inbox itself.
  await act(async () => {
    const link = browser.document.querySelector('.work-tab-route:not([hidden]) a[href="/dashboard/admin/memos"]');
    assert.ok(link instanceof browser.HTMLAnchorElement);
    link.dispatchEvent(new browser.MouseEvent("click", { bubbles: true, cancelable: true, button: 0, metaKey: true }));
  });
  await settle();
  assert.equal(browser.document.querySelectorAll(".work-tabs-desktop [data-work-select]").length, 2);
  assert.ok(browser.document.querySelector('.work-tab-screen:not([hidden])[aria-label="업무함"]'));
  await press("메모판 탭 닫기");
  assertHidden();
  await act(async () => fixture.menu()?.single?.close()); await settle();
  assertHidden();

  // A background launch outside tab-supported routes must retire the plain
  // inbox presentation even before the new descriptor has fetched its body.
  await act(async () => root.render(fixture.screen(unsupported, "설정", 6, undefined, true))); await settle();
  assertHidden();
  await act(async () => {
    const link = browser.document.querySelector('a[href="/dashboard/admin/memos"]');
    assert.ok(link instanceof browser.HTMLAnchorElement);
    link.dispatchEvent(new browser.MouseEvent("click", { bubbles: true, cancelable: true, button: 0, metaKey: true }));
  });
  await settle();
  assert.equal(browser.document.querySelectorAll(".work-tab-screen").length, 1);
  assertHidden();
  await act(async () => {
    const link = browser.document.querySelector('a[data-work-launch][href="/dashboard/admin"]');
    assert.ok(link instanceof browser.HTMLAnchorElement);
    link.dispatchEvent(new browser.MouseEvent("click", { bubbles: true, cancelable: true, button: 0 }));
  });
  await act(async () => root.render(fixture.screen(home, "업무함", 7))); await settle();
  assert.equal(browser.document.querySelectorAll(".work-tabs-desktop [data-work-select]").length, 2);
  assert.ok(browser.document.querySelector('.work-tab-screen:not([hidden])[aria-label="업무함"]'));
  assert.equal(browser.document.querySelector(".work-tab-route:not([hidden])"), null);
});

const dragPointer = (type: Parameters<typeof workPointer>[2], x: number, y: number) =>
  act(async () => workPointer(browser, browser, type, x, y));

test("작업 탭 포인터 끌기는 5px에서 시작하고 칸 배치·교체·해제·취소 중 입력과 탭을 보존한다", async (context) => {
  const guide = "/dashboard/guide/p1", post = "/community/p1", note = "/dashboard/notes/n1";
  const fixture = await restoredWorkspaceFixture(context, [guide, post, note], 2);
  context.after(installWorkDragGeometry(browser));
  const root = await render(context, fixture.screen(note, "노트"));
  await act(async () => root.render(fixture.screen(guide, "가이드", 2))); await settle();
  await act(async () => root.render(fixture.screen(post, "게시물", 3))); await settle();
  await act(async () => root.render(fixture.screen(note, "노트", 4))); await settle();
  const tab = (title: string) => {
    const el = browser.document.querySelector(`.work-tabs-desktop [data-work-select][title="${title}"]`);
    assert.ok(el instanceof browser.HTMLElement, title);
    return el;
  };
  const body = (title: string) => {
    const el = browser.document.querySelector(`.work-tab-screen[aria-label="${title}"]`);
    assert.ok(el instanceof browser.HTMLElement, title);
    return el;
  };
  const noteBody = body("노트"), guideBody = body("가이드"), postBody = body("게시물");
  const input = noteBody.querySelector("input");
  assert.ok(input instanceof browser.HTMLInputElement);
  input.value = "지키는 한글 입력";
  input.focus();
  const begin = async (element: InstanceType<typeof browser.HTMLElement>) => {
    const rect = element.getBoundingClientRect();
    const x = rect.left + 10, y = rect.top + 10;
    await act(async () => workPointer(browser, element, "pointerdown", x, y));
    await dragPointer("pointermove", x + 3, y);
    assert.equal(Boolean(browser.document.querySelector("[data-work-drag-ghost]")), false);
    await dragPointer("pointermove", x + 5, y);
    assert.ok(browser.document.querySelector("[data-work-drag-ghost]"));
  };
  const hover = async (x: number, y: number) => dragPointer("pointermove", x, y);
  const drop = async (x: number, y: number) => dragPointer("pointerup", x, y);
  const visiblePair = () => Array.from(browser.document.querySelectorAll(".work-tab-screen:not([hidden])")).map((el) => [el.getAttribute("aria-label"), el.getAttribute("data-work-position")] as const);
  const count = () => browser.document.querySelectorAll(".work-tabs-desktop [data-work-select]").length;
  const before = routerReplacements.length;

  await begin(tab("가이드"));
  await hover(240, 500);
  assert.equal(browser.document.querySelector("[data-work-drop-preview]")?.getAttribute("data-work-drop-preview"), "left");
  assert.equal(browser.document.activeElement, input);
  assert.equal(input.value, "지키는 한글 입력");
  assert.equal(Boolean(browser.document.querySelector("[data-work-split]")), false);
  const click = new browser.MouseEvent("click", { bubbles: true, cancelable: true, detail: 1 });
  await act(async () => {
    workPointer(browser, browser, "pointerup", 240, 500);
    // The browser dispatches its release click before the next animation frame.
    tab("가이드").dispatchEvent(click);
  });
  assert.equal(click.defaultPrevented, true, "끌기 뒤 생성된 클릭은 탭을 다시 선택하지 않는다");
  assert.equal(Boolean(browser.document.querySelector("[data-work-drag-ghost]")), false);
  assert.equal(body("가이드"), guideBody);
  assert.equal(body("노트"), noteBody);
  assert.deepEqual(new Map(visiblePair()), new Map([["가이드", "left"], ["노트", "right"]]));
  assert.equal(routerReplacements.length, before);

  await begin(tab("게시물"));
  await hover(240, 500); await drop(240, 500);
  assert.deepEqual(new Map(visiblePair()), new Map([["게시물", "left"], ["노트", "right"]]));
  assert.ok(guideBody.hidden);
  assert.equal(body("게시물"), postBody);
  assert.equal(count(), 3);
  const orderBefore = Array.from(browser.document.querySelectorAll(".work-tabs-desktop [data-work-select]")).map((el) => el.getAttribute("title"));
  await begin(tab("가이드"));
  const to = tab("노트").getBoundingClientRect();
  await hover(to.left + 10, 20);
  assert.equal(browser.document.querySelector("[data-work-drop-preview]")?.getAttribute("data-work-drop-preview"), "order");
  await drop(to.left + 10, 20);
  const orderAfter = Array.from(browser.document.querySelectorAll(".work-tabs-desktop [data-work-select]")).map((el) => el.getAttribute("title"));
  assert.notDeepEqual(orderAfter, orderBefore);
  assert.deepEqual(new Map(visiblePair()), new Map([["게시물", "left"], ["노트", "right"]]));

  assert.equal(browser.document.querySelector(".work-pane-heading, [data-work-drag-origin=pane]"), null);
  assert.equal(noteBody.getAttribute("data-work-active"), "");
  await begin(tab("가이드"));
  await hover(1000, 20);
  assert.equal(browser.document.querySelector("[data-work-drop-preview]"), null);
  await drop(1000, 20);
  assert.deepEqual(new Map(visiblePair()), new Map([["게시물", "left"], ["노트", "right"]]));
  assert.equal(routerReplacements.length, before);
  for (const x of [90, 1350, 40]) {
    await begin(tab("노트"));
    await hover(x, 20);
    assert.equal(browser.document.querySelector("[data-work-drop-preview]"), null);
    await drop(x, 20);
    assert.deepEqual(new Map(visiblePair()), new Map([["게시물", "left"], ["노트", "right"]]));
    assert.equal(routerReplacements.length, before);
  }
  await begin(tab("노트"));
  await hover(1000, 20);
  const preview = browser.document.querySelector('[data-work-drop-preview="bar"]');
  assert.equal(preview?.textContent, "한 화면으로");
  assert.ok(preview instanceof browser.HTMLElement);
  assert.equal(preview.style.left, "692px");
  assert.equal(preview.style.width, "616px");
  await drop(1000, 20);
  assert.equal(routerReplacements.at(-1), post);
  await act(async () => root.render(fixture.screen(post, "게시물", 5))); await settle();
  assert.equal(Boolean(browser.document.querySelector("[data-work-split]")), false);
  assert.ok(noteBody.hidden);
  assert.equal(noteBody.querySelector("input"), input);
  assert.equal(count(), 3);

  const afterDetach = routerReplacements.length;
  await begin(tab("노트")); await hover(1000, 20);
  assert.equal(browser.document.querySelector("[data-work-drop-preview]"), null);
  await drop(1000, 20);
  assert.equal(routerReplacements.length, afterDetach);
  assert.equal(Boolean(browser.document.querySelector("[data-work-split]")), false);
  assert.equal(count(), 3);
  assert.equal(body("노트"), noteBody);

  await begin(tab("노트")); await hover(740, 500);
  assert.equal(browser.document.querySelector("[data-work-drop-preview]")?.getAttribute("data-work-drop-preview"), "center");
  await drop(740, 500);
  assert.equal(routerReplacements.at(-1), note);
  await act(async () => root.render(fixture.screen(note, "노트", 6))); await settle();
  assert.equal(body("노트"), noteBody);
  assert.equal(input.value, "지키는 한글 입력");

  await begin(tab("가이드")); await hover(1100, 500);
  await act(async () => browser.dispatchEvent(new browser.KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true })));
  assert.equal(Boolean(browser.document.querySelector("[data-work-drag-ghost]")), false);
  await drop(1100, 500);
  assert.equal(Boolean(browser.document.querySelector("[data-work-split]")), false);
  await begin(tab("가이드")); await hover(-2, 500);
  assert.equal(Boolean(browser.document.querySelector("[data-work-drag-ghost]")), false);
  await drop(1100, 500);
  assert.equal(Boolean(browser.document.querySelector("[data-work-split]")), false);

  await fixture.resize(960);
  await begin(tab("가이드")); await hover(1000, 500);
  assert.equal(Boolean(browser.document.querySelector("[data-work-drop-preview]")), false);
  await drop(1000, 500);
  assert.equal(Boolean(browser.document.querySelector("[data-work-split]")), false);
  await act(async () => workPointer(browser, tab("가이드"), "pointerdown", 160, 20, "touch"));
  await act(async () => workPointer(browser, browser, "pointermove", 240, 400, "touch"));
  assert.equal(Boolean(browser.document.querySelector("[data-work-drag-ghost]")), false);
  assert.equal(input.value, "지키는 한글 입력");
});

test("끌기 미리보기는 가능 영역만 표시하고 취소·제거 후 다음 클릭을 가로채지 않는다", async (context) => {
  const { WorkTabDrag } = await import("@/components/app-shell/tabs/WorkTabDrag");
  const { registerTab, workDropLayout, workDropReason } = await import("@/components/app-shell/tabs/tab-state");
  type Tabs<T> = import("@/components/app-shell/tabs/tab-state").Tabs<T>;
  context.after(installWorkDragGeometry(browser));
  const single = registerTab<number>({ tabs: [], active: null, visit: 0 },
    { id: "work-1", resource: "note:a", href: "/dashboard/notes/a", title: "노트 A", entry: 1 });
  const two = registerTab(single, { id: "work-2", resource: "note:b", href: "/dashboard/notes/b", title: "노트 B", entry: 2 });
  const drops: string[] = [];
  let clicks = 0;
  const screen = (state: Tabs<number>, documents: boolean) => <div className="app-content">
    <div className="work-bar" data-work-tab-bar="drag-check">
      <nav className="work-tabs-desktop">{state.tabs.map((tab) => <div key={tab.id} data-work-tab-item={tab.id}>
        <button type="button" data-work-drag-owner="drag-check" data-work-drag-tab={tab.id} data-work-drag-origin="bar">{tab.title}</button>
      </div>)}</nav>
    </div>
    <div className="pane-primary"><div data-work-drop-body="drag-check"><button type="button" onClick={() => { clicks++; }}>다음 작업</button></div></div>
    <WorkTabDrag owner="drag-check" tabs={state.tabs} canSplit
      canDrop={(id, zone) => Boolean(workDropLayout(state, null, id, zone, documents))}
      dropReason={(id, zone) => workDropReason(state, null, id, zone, documents)}
      drop={(id, zone) => drops.push(`${id}:${zone}`)} move={() => {}} />
  </div>;
  const root = await render(context, screen(single, true));
  const begin = async (id = "work-1") => {
    const source = browser.document.querySelector(`[data-work-drag-tab="${id}"]`);
    assert.ok(source instanceof browser.HTMLElement);
    const rect = source.getBoundingClientRect();
    await act(async () => workPointer(browser, source, "pointerdown", rect.left + 8, rect.top + 8));
    await dragPointer("pointermove", 740, 500);
    assert.ok(browser.document.querySelector("[data-work-drag-ghost]"));
  };
  const syntheticClick = async () => {
    const button = Array.from(browser.document.querySelectorAll("button")).find((el) => el.textContent === "다음 작업");
    assert.ok(button);
    const event = new browser.MouseEvent("click", { bubbles: true, cancelable: true, detail: 1 });
    await act(async () => button.dispatchEvent(event));
    return event.defaultPrevented;
  };
  const zones = () => Array.from(browser.document.querySelectorAll("[data-work-drop-zone]")).map((zone) => zone.getAttribute("data-work-drop-zone"));
  await begin();
  assert.deepEqual(zones(), []);
  assert.equal(Boolean(browser.document.querySelector("[data-work-drop-preview]")), false);
  assert.match(browser.document.querySelector("[data-work-drop-reason]")?.textContent ?? "", /다른 작업 탭/u);
  await act(async () => browser.dispatchEvent(new browser.KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true })));
  assert.equal(Boolean(browser.document.querySelector("[data-work-drag-ghost]")), false);
  assert.equal(await syntheticClick(), false);
  assert.equal(clicks, 1);
  await dragPointer("pointerup", 740, 500);
  await act(async () => { await new Promise<void>((resolve) => browser.requestAnimationFrame(() => resolve())); });
  assert.equal(await syntheticClick(), false);
  assert.equal(clicks, 2);

  await act(async () => root.render(screen(two, false))); await settle();
  await begin();
  assert.deepEqual(zones(), ["center"]);
  assert.equal(browser.document.querySelector("[data-work-drop-preview]")?.getAttribute("data-work-drop-preview"), "center");
  await dragPointer("pointermove", 240, 500);
  assert.deepEqual(zones(), ["center"]);
  assert.equal(Boolean(browser.document.querySelector("[data-work-drop-preview]")), false);
  assert.match(browser.document.querySelector("[data-work-drop-reason]")?.textContent ?? "", /두 노트/u);
  await dragPointer("pointerup", 240, 500);
  assert.deepEqual(drops, []);

  await begin();
  await dragPointer("pointercancel", 740, 500);
  assert.equal(await syntheticClick(), false);
  assert.equal(clicks, 3);
  await begin();
  await act(async () => browser.dispatchEvent(new browser.Event("blur")));
  assert.equal(await syntheticClick(), false);
  assert.equal(clicks, 4);

  await begin();
  const remaining = { ...two, tabs: two.tabs.filter((tab) => tab.id !== "work-1") };
  await act(async () => root.render(screen(remaining, false)));
  assert.equal(Boolean(browser.document.querySelector("[data-work-drag-ghost]")), false);
  assert.deepEqual(zones(), []);
  assert.equal(await syntheticClick(), false);
  assert.equal(clicks, 5);
  await dragPointer("pointerup", 740, 500);
  assert.deepEqual(drops, []);
});

test("학생도 메뉴 옆 키와 ‘나란히 보기’로 탭 없는 홈에서 두 칸을 열고 관리자 이름은 보이지 않는다", async (context) => {
  const { WorkPage } = await import("@/components/app-shell/tabs/WorkPage");
  const { NoteViewRecorder } = await import("@/components/notes/NoteViewRecorder");
  preserveWorkspaceLocation(context);
  installWorkspaceViewport(context, 1200);
  const channel = Object.getOwnPropertyDescriptor(globalThis, "BroadcastChannel");
  Object.defineProperty(globalThis, "BroadcastChannel", { configurable: true, writable: true, value: undefined });
  context.after(() => { if (channel) Object.defineProperty(globalThis, "BroadcastChannel", channel); else Reflect.deleteProperty(globalThis, "BroadcastChannel"); });
  const flag = process.env.STUDENT_WORK_TABS_ENABLED;
  context.after(() => { if (flag === undefined) delete process.env.STUDENT_WORK_TABS_ENABLED; else process.env.STUDENT_WORK_TABS_ENABLED = flag; });
  delete process.env.STUDENT_WORK_TABS_ENABLED;
  const actorId = "student-two-panes", home = "/dashboard/student", community = "/community", note = "/dashboard/notes/read-only";
  const screen = (path: string, title: string, enabled = true, guideHidden = false) => {
    browser.history.replaceState(null, "", path);
    const page = WorkPage({ role: "student", actorId, pathname: path, title, skeleton: "post", readAt: Date.now(),
      children: <><h1>{title}</h1><input aria-label={`${title} 입력`} />{path === note ? <NoteViewRecorder noteId="read-only" /> : null}</> });
    return <><navigationProgress.NavigationProgress /><AppSidebar role="student" displayName="학생" ownerId={actorId} canDeleteAccount={false} pendingPage={null}
      guideHidden={guideHidden} workTabsEnabled={enabled} workDocumentsEnabled={enabled} workSplitEnabled={enabled}>{page}</AppSidebar></>;
  };
  const visible = (title: string) => browser.document.querySelector(`.work-tab-screen:not([hidden])[aria-label="${title}"]`);
  const root = await render(context, screen(home, "홈"));
  await settle();
  const menu = browser.document.querySelector('nav[aria-label="주요 메뉴"]');
  assert.equal(menu?.querySelector("a button"), null, "메뉴 링크 안에 버튼을 넣지 않는다");
  assert.equal(menu?.querySelector('[aria-label^="홈 "]'), null, "지금 보는 메뉴에는 키를 두지 않는다");
  // 마지막 탭을 닫아 탭 없는 홈으로 만든다.
  const account = browser.document.querySelector('aside button[aria-label="계정 메뉴"]');
  assert.ok(account instanceof browser.HTMLElement);
  await act(async () => { account.focus(); account.dispatchEvent(new browser.KeyboardEvent("keydown", { key: "ArrowDown", bubbles: true })); });
  await settle();
  const closeWork = [...browser.document.querySelectorAll('[role="menuitem"]')].find((node) => node.textContent?.trim() === "현재 작업 닫기");
  assert.ok(closeWork instanceof browser.HTMLElement);
  await act(async () => closeWork.click()); await settle();
  assert.equal(browser.document.querySelector(".work-tab-screen"), null);
  assert.equal(browser.document.querySelector(".work-tab-route:not([hidden]) h1")?.textContent, "홈");
  const launchRow = browser.document.querySelector("[data-work-launch-row]");
  assert.ok(launchRow instanceof browser.HTMLElement);
  await act(async () => launchRow.click());
  await settle();
  const picker = browser.document.querySelector(".work-picker");
  assert.match(picker?.textContent ?? "", /옆에 열 작업/u);
  const names = [...picker?.querySelectorAll('[role="group"] button') ?? []].map((node) => node.textContent);
  assert.deepEqual(names, ["캘린더 열기", "과제 열기", "디깅 열기", "노트 열기", "1:1 질문 열기", "커뮤니티 열기", "가이드 열기", "설문 열기", "새 노트 열기", "새 질문 열기", "새 게시물 열기"]);
  assert.doesNotMatch(browser.document.body.innerHTML, /dashboard\/admin|업무함|운영 도구|메모/u);
  await press("작업 선택 닫기");
  await press("커뮤니티 옆에 열기"); await settle();
  assert.equal(routerPushes.at(-1), community);
  await act(async () => root.render(screen(community, "커뮤니티"))); await settle();
  assert.ok(visible("홈") && visible("커뮤니티"), "홈과 새 작업이 함께 보인다");
  assert.ok(browser.document.querySelector("[data-work-split]"));
  assert.equal(browser.document.activeElement, visible("커뮤니티"));

  // 열람은 보이는 칸에서 한 번만 남긴다.
  const views = () => noteViewCalls.filter((id) => id === "read-only").length;
  const before = views();
  await act(async () => root.render(screen(note, "읽기 노트"))); await settle();
  assert.equal(views(), before + 1);
  await act(async () => root.render(screen("/dashboard/guide", "가이드"))); await settle();
  await act(async () => root.render(screen(note, "읽기 노트"))); await settle();
  assert.equal(views(), before + 1);
  await act(async () => root.render(screen(note, "읽기 노트", true, true))); await settle();
  assert.equal(browser.document.querySelector('.work-tab-screen input[aria-label="가이드 입력"]'), null, "가이드를 닫으면 열린 본문도 내린다");
  assert.equal(browser.document.querySelector('[aria-label="가이드 옆에 열기"]'), null);

  process.env.STUDENT_WORK_TABS_ENABLED = "0";
  await act(async () => root.unmount());
  const off = await render(context, screen(home, "홈", false));
  await settle();
  assert.equal(browser.document.querySelector("[data-work-surface], [data-work-launch-row], [data-work-home-navigation], .work-bar"), null);
  assert.equal(browser.document.querySelector("h1")?.textContent, "홈");
  await act(async () => off.unmount());

  // 관리자 화면 작업을 끄면 작업으로 열 수 없는 메뉴에는 키를 두지 않는다.
  browser.history.replaceState(null, "", "/dashboard/guide");
  await render(context, <AppSidebar role="admin" displayName="Stann" ownerId="partial-admin" canDeleteAccount={false} pendingPage={null}
    workTabsEnabled workDocumentsEnabled workSplitEnabled workMemosEnabled={false} adminWorkspaceEnabled={false}><h1>가이드</h1></AppSidebar>);
  const keys = [...browser.document.querySelectorAll('aside nav [aria-label$="열기"]')].map((node) => node.getAttribute("aria-label")?.split(" 옆에")[0]);
  assert.deepEqual(keys, ["1:1 질문", "커뮤니티"]);
});
