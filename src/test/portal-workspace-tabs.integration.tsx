import assert from "node:assert/strict";
import { test } from "node:test";
import React, { act, useEffect } from "react";
import { resolvePortalLocation } from "@/lib/portal-location";
import { createDocumentDraftKey, serializeFormDraft } from "@/lib/form-draft";
import {
  browser, SlidePanel, SlidePanelDock, AdminPortalClient, navigationProgress, playerStore,
  AssignmentDetailClient, AppSidebar, StudentPortalClient, routerReplacements, routerPushes, routerRefreshes, settle, render,
  button, press, fill, bindPortalMocks, portalMocks,
} from "./portal-interaction-fixture";
import { installWorkspaceViewport, preserveWorkspaceLocation } from "./portal-workspace-fixture";

let {
  issueFeedUrl, loadAllStudentsCalendar, saveTaskSubmission,
} = portalMocks;
bindPortalMocks({
  saveTaskSubmission: { get: () => saveTaskSubmission, set: (value) => { saveTaskSubmission = value; } },
  issueFeedUrl: { get: () => issueFeedUrl, set: (value) => { issueFeedUrl = value; } },
  loadAllStudentsCalendar: { get: () => loadAllStudentsCalendar, set: (value) => { loadAllStudentsCalendar = value; } },
});

test("숨은 작업 닫기는 해당 탭의 저장만 확인하고 로그아웃은 열려 있는 작업을 함께 확인한다", async (context) => {
  const { PaneHost } = await import("@/components/app-shell/panes/PaneHost");
  const { PaneGuards } = await import("@/components/app-shell/panes/pane-guards");
  const { deferPaneNavigation } = await import("@/components/app-shell/panes/pane-navigation");
  const saves: string[] = [];
  let closed = false;
  let notified = 0;
  function WorkChecks() {
    const guards = React.useContext(PaneGuards);
    useEffect(() => {
      if (!guards) return;
      const a = guards.register({
        side: "work-1", kind: "note", label: "숨은 수업 노트", blocked: () => true,
        save: async () => { saves.push("work-1"); return false; },
      });
      const b = guards.register({
        side: "work-2", kind: "note", label: "다른 수업 노트", blocked: () => true,
        save: async () => { saves.push("work-2"); return false; },
      });
      return () => { a(); b(); };
    }, [guards]);
    return <>
      <button onClick={() => {
        if (!deferPaneNavigation("tab", () => { closed = true; }, undefined, undefined, "work-1")) closed = true;
      }}>숨은 작업 닫기</button>
      <button onClick={() => deferPaneNavigation("logout", () => {})}>로그아웃 검사</button>
    </>;
  }
  await render(context,
    <PaneHost className="app-content" actorId="work-leave-admin" enabled workTabsEnabled pathname="/dashboard/admin">
      <WorkChecks />
    </PaneHost>,
  );
  await press("숨은 작업 닫기");
  const dialog = () => browser.document.querySelector('[role="dialog"]');
  assert.match(dialog()?.textContent ?? "", /숨은 수업 노트/u);
  assert.doesNotMatch(dialog()?.textContent ?? "", /다른 수업 노트/u);
  assert.deepEqual(saves, ["work-1"]);
  assert.equal(closed, false);
  await act(async () => {
    assert.equal(deferPaneNavigation("notification", () => { notified += 1; }, undefined, "/community/next#comment-1"), true);
  });
  assert.equal(notified, 0);
  await press("취소");
  await press("알림 화면 열기");
  assert.equal(notified, 1);
  await press("로그아웃 검사");
  assert.match(dialog()?.textContent ?? "", /숨은 수업 노트/u);
  assert.match(dialog()?.textContent ?? "", /다른 수업 노트/u);
  assert.deepEqual(saves, ["work-1", "work-1", "work-2"]);
});

test("가이드 장이 바뀌면 열람 인원과 삭제 확인은 새 장에서 시작하며 숨은 장의 포털은 닫힌다", async (context) => {
  const { GuideReadingScreen } = await import("@/components/guide/GuideReadingScreen");
  const { TabLocationContext } = await import("@/components/app-shell/tabs/tab-location");
  const viewers = (id: string, count: number) => ({
    pageId: id, totalPages: 2,
    students: Array.from({ length: count }, (_, index) => ({
      studentId: `student-${index}`, name: `학생 ${index}`, setting: "ALL" as const, canView: true, openCount: 2,
    })),
  });
  const view = (id: string, count: number, active = true, visible = active) => (
    <TabLocationContext.Provider value={{ tabId: "work-1", href: `/dashboard/guide/${id}`, active, visible, isCurrent: () => active, rename: () => {} }}>
      <GuideReadingScreen isAdmin article={{
        version: 1, updated: "오늘", viewers: viewers(id, count),
        reader: { page: { id, title: id, contentHtml: '<p data-block-id="part">가이드 본문</p>' }, blockIds: ["part"],
          questions: [{ threadId: "q", threadTitle: "질문", status: "OPEN", blockId: "part", quote: "본문", studentName: null }], canAsk: false,
          actorId: "admin-1", showStudentNames: true, isAdmin: true },
      }} />
    </TabLocationContext.Provider>
  );
  preserveWorkspaceLocation(context);
  const css = Object.getOwnPropertyDescriptor(globalThis, "CSS");
  Object.defineProperty(globalThis, "CSS", { configurable: true, value: browser.CSS });
  context.after(() => { if (css) Object.defineProperty(globalThis, "CSS", css); else Reflect.deleteProperty(globalThis, "CSS"); });
  const root = await render(context, view("guide-1", 2));
  const block = browser.document.querySelector('[data-block-id="part"]');
  assert.ok(block instanceof browser.HTMLElement);
  let visits = 0;
  block.scrollIntoView = () => { visits += 1; };
  browser.history.replaceState(null, "", "/dashboard/guide/guide-1#part");
  await press("위치 보기");
  await press("위치 보기");
  assert.equal(visits, 2);
  await act(async () => root.render(view("guide-1", 2, false)));
  await act(async () => root.render(view("guide-1", 2)));
  assert.equal(visits, 2, "단순 탭 복귀에서는 스크롤을 유지한다");
  await press("삭제");
  assert.ok(browser.document.body.textContent?.includes("‘guide-1’ 페이지를 휴지통으로 옮길까요?"));
  await act(async () => root.render(view("guide-2", 1)));
  assert.equal(browser.document.body.textContent?.includes("페이지를 휴지통으로 옮길까요?"), false);
  await press("열람 학생 1명");
  assert.ok(browser.document.querySelector('[role="dialog"]'));
  await act(async () => root.render(view("guide-2", 1, false)));
  assert.equal(browser.document.querySelector('[role="dialog"]'), null);
  await act(async () => root.render(view("guide-2", 1)));
  assert.equal(browser.document.querySelector('[role="dialog"]'), null);
  await act(async () => root.render(view("guide-2", 1, false, true)));
  await press("열람 학생 1명");
  assert.ok(browser.document.querySelector('[role="dialog"]'), "보이는 비활성 가이드에서도 첫 클릭에 열린다");
  await act(async () => root.render(view("guide-2", 1, false, false)));
  assert.equal(browser.document.querySelector('[role="dialog"]'), null);
});

test("초안 관리자 개별 삭제는 해당 작업만 확인하고 모두 삭제는 작업 탭과 보조 메모를 확인한다", async (context) => {
  const { PaneHost } = await import("@/components/app-shell/panes/PaneHost");
  const { PaneGuards } = await import("@/components/app-shell/panes/pane-guards");
  const { LocalDraftManager } = await import("@/components/auth/LocalDraftManager");
  const actorId = "draft-guard-admin";
  const note = createDocumentDraftKey("instructor-memo", actorId, "work-note");
  const reference = createDocumentDraftKey("instructor-memo", actorId, "reference-note");
  const storage = browser.localStorage;
  storage.setItem(note, serializeFormDraft({ contentHtml: "<p>작업 메모 초안</p>" }));
  storage.setItem(reference, serializeFormDraft({ contentHtml: "<p>보조 메모 초안</p>" }));
  context.after(() => { storage.removeItem(note); storage.removeItem(reference); });
  function Checks() {
    const guards = React.useContext(PaneGuards);
    useEffect(() => {
      if (!guards) return;
      const work = guards.register({ side: "work-1", label: "수업 도구 메모", draftKey: note, blocked: () => true, save: async () => false });
      const auxiliary = guards.register({ side: "reference", label: "옆 날짜 메모", draftKey: reference, blocked: () => true, save: async () => false });
      return () => { work(); auxiliary(); };
    }, [guards]);
    return <LocalDraftManager ownerId={actorId} />;
  }
  await render(context, <PaneHost className="app-content" actorId={actorId} enabled workTabsEnabled pathname="/dashboard/admin"><Checks /></PaneHost>);
  await press("초안 관리");
  await act(async () => {
    const row = [...browser.document.querySelectorAll("[aria-label='로컬 초안 목록'] li")].find((item) => item.textContent?.includes("작업 메모 초안"));
    row?.querySelector("button")?.click();
  });
  await press("삭제 확인");
  const guard = () => [...browser.document.querySelectorAll('[role="dialog"]')].find((node) => node.textContent?.includes("저장 중인 작업"));
  assert.match(guard()?.textContent ?? "", /수업 도구 메모/u);
  assert.doesNotMatch(guard()?.textContent ?? "", /옆 날짜 메모/u);
  assert.ok(storage.getItem(note));
  await act(async () => guard()?.querySelector("button")?.click());
  await press("모두 삭제");
  await press("모두 삭제 확인");
  assert.match(guard()?.textContent ?? "", /수업 도구 메모/u);
  assert.match(guard()?.textContent ?? "", /옆 날짜 메모/u);
  assert.ok(storage.getItem(note));
  assert.ok(storage.getItem(reference));
});

test("일반 분할은 초점 칸만 교체하고 좁아져도 상대 작업과 입력을 유지한다", async (context) => {
  const { PaneHost } = await import("@/components/app-shell/panes/PaneHost");
  const { RouteEntry } = await import("@/components/app-shell/tabs/RouteEntry");
  const { WorkPage } = await import("@/components/app-shell/tabs/WorkPage");
  const { useTabRefresh } = await import("@/components/app-shell/tabs/tab-location");
  const previousHref = browser.location.href;
  const adminFlag = process.env.WORK_ADMIN_ENABLED;
  process.env.WORK_ADMIN_ENABLED = "1";
  const size = Object.getOwnPropertyDescriptor(browser.HTMLElement.prototype, "clientWidth");
  const resize = Object.getOwnPropertyDescriptor(globalThis, "ResizeObserver");
  let width = 1200;
  let measure = () => {};
  Object.defineProperty(browser.HTMLElement.prototype, "clientWidth", { configurable: true, get: () => width });
  Object.defineProperty(globalThis, "ResizeObserver", { configurable: true, writable: true, value: class {
    constructor(private readonly notify: () => void) {}
    observe(target: HTMLElement) {
      if (target.matches(".app-content, .pane-breakpoint")) { measure = this.notify; measure(); }
    }
    disconnect() {}
  } });
  context.after(() => {
    browser.history.replaceState(null, "", previousHref);
    if (adminFlag === undefined) delete process.env.WORK_ADMIN_ENABLED;
    else process.env.WORK_ADMIN_ENABLED = adminFlag;
    if (size) Object.defineProperty(browser.HTMLElement.prototype, "clientWidth", size);
    else Reflect.deleteProperty(browser.HTMLElement.prototype, "clientWidth");
    if (resize) Object.defineProperty(globalThis, "ResizeObserver", resize);
  });
  const readAt = Date.now();
  const post = "/community/article-one";
  function PageBody({ title, discussion }: { title: string; discussion: boolean }) {
    const refresh = useTabRefresh();
    return <article><h1>{title}</h1><input aria-label={`${title} 입력`} />
      {discussion ? <><a href={post}>열려 있는 글</a><button type="button" onClick={refresh}>변이 갱신 요청</button></> : null}
    </article>;
  }
  type Skeleton = "post" | "qna-thread" | "community" | "all-notes";
  function screen(pathname: string, title: string, skeleton: Skeleton, ready: boolean) {
    const route = { kind: "page", pathname, title, actorId: "work-split-admin", readAt, skeleton,
      body: <PageBody title={title} discussion={skeleton === "qna-thread"} /> } satisfies React.ComponentProps<typeof RouteEntry>["route"];
    return <><navigationProgress.NavigationProgress /><PaneHost className="app-content" enabled workTabsEnabled workSplitEnabled adminWorkspaceEnabled pathname={pathname} actorId="work-split-admin">
      {!ready ? <span role="status">작업을 읽는 중</span> : skeleton === "all-notes" ?
        <WorkPage {...route} feature="admin" role="admin">{route.body}</WorkPage> : <RouteEntry route={route} />}
    </PaneHost></>;
  }
  const thread = "/dashboard/qna/thread-one";
  browser.history.replaceState(null, "", post);
  const root = await render(context, screen(post, "첫 글", "post", true));
  const commit = async (pathname: string, title: string, skeleton: Skeleton, ready = true) => {
    browser.history.replaceState(null, "", pathname);
    await act(async () => root.render(screen(pathname, title, skeleton, ready)));
    await settle();
  };
  const position = (title: string) => (browser.document.querySelector(`.work-tab-screen[aria-label="${title}"]`) as unknown as HTMLElement | null)?.dataset.workPosition;
  await commit(thread, "첫 대화", "qna-thread");
  await act(async () => {
    const trigger = browser.document.querySelector('.work-tabs-desktop button[aria-label="첫 글 작업 메뉴"]')!;
    assert.ok(trigger instanceof browser.HTMLElement);
    trigger.focus();
    trigger.dispatchEvent(new browser.KeyboardEvent("keydown", { key: "ArrowDown", bubbles: true }));
  });
  await settle();
  await act(async () => {
    const command = [...browser.document.querySelectorAll('[role="menuitem"]')].find((node) => node.textContent === "옆에 열기");
    assert.ok(command instanceof browser.HTMLElement);
    command.click();
  });
  assert.equal(routerReplacements.at(-1), post);
  await commit(post, "첫 글", "post");
  assert.equal(position("첫 대화"), "left");
  assert.equal(position("첫 글"), "right");
  const input = browser.document.querySelector('input[aria-label="첫 대화 입력"]');
  assert.ok(input instanceof browser.HTMLInputElement);
  await act(async () => { input.value = "등록 전 답글"; });
  await commit(thread, "첫 대화", "qna-thread", false);
  assert.ok(browser.document.querySelector("[data-work-split]"));
  assert.equal(input.closest("[hidden]"), null, "이미 보이는 상대 칸을 다시 확인하는 중에도 작성 폼을 숨기지 않는다");
  await commit(thread, "첫 대화", "qna-thread");
  await commit(post, "첫 글", "post");
  await commit("/community", "목록", "community");
  assert.equal(position("목록"), "right");
  assert.equal(position("첫 대화"), "left");
  await act(async () => { width = 960; measure(); });
  assert.equal(browser.document.querySelector("[data-work-split]"), null);
  assert.ok(input.closest("[hidden]"));
  await act(async () => { width = 1200; measure(); });
  assert.equal(position("첫 대화"), "left");
  assert.equal(input.value, "등록 전 답글");
  const beforeRefresh = routerRefreshes;
  await press("변이 갱신 요청");
  assert.equal(routerRefreshes, beforeRefresh, "현재 URL이 목록일 때는 다른 칸의 변이를 목록에 재조회하지 않는다");
  await commit(thread, "첫 대화", "qna-thread");
  assert.equal(routerRefreshes, beforeRefresh + 1, "초점 전환 뒤 대기하던 해당 칸의 변이를 한 번 반영한다");
  await commit("/community", "목록", "community");
  await act(async () => {
    const link = browser.document.querySelector(`.work-tab-screen a[href="${post}"]`);
    assert.ok(link instanceof browser.HTMLAnchorElement);
    link.click();
  });
  assert.equal(routerReplacements.at(-1), post);
  await commit(post, "첫 글", "post");
  assert.equal(position("첫 글"), "left", "비활성 칸에서 이미 열린 글을 누르면 누른 칸만 바뀐다");
  assert.equal(position("목록"), "right");
  await commit("/dashboard/admin/notes", "전체 노트", "all-notes");
  assert.equal(position("전체 노트"), "left");
  assert.equal(position("목록"), "right");
});

test("빈 작업 막대를 그리지 않고 정원 초과 뒤 탭을 닫으면 대기 중 화면을 연다", async (context) => {
  const { PaneHost } = await import("@/components/app-shell/panes/PaneHost");
  const { RouteEntry } = await import("@/components/app-shell/tabs/RouteEntry");
  preserveWorkspaceLocation(context);
  function screen(pathname: string, index?: number) {
    return <><navigationProgress.NavigationProgress /><PaneHost className="app-content" enabled workTabsEnabled actorId="capacity-admin" pathname={pathname}>
      {index === undefined ? <h1>업무함</h1> : <RouteEntry route={{ kind: "page", pathname, title: `작업 ${index}`, actorId: "capacity-admin", readAt: 1, skeleton: "post", body: <h1>{`본문 ${index}`}</h1> }} />}
    </PaneHost></>;
  }
  browser.history.replaceState(null, "", "/dashboard/admin");
  const root = await render(context, screen("/dashboard/admin"));
  assert.equal(browser.document.querySelector(".work-bar, [data-work-mobile-trigger]"), null);
  for (let index = 1; index <= 7; index += 1) {
    const pathname = `/community/working-${index}`;
    browser.history.replaceState(null, "", pathname);
    await act(async () => root.render(screen(pathname, index)));
    await settle();
  }
  assert.match(browser.document.body.textContent ?? "", /작업을 하나 정리하면/u);
  const close = browser.document.querySelector('.work-tabs-desktop button[aria-label="작업 1 탭 닫기"]');
  assert.ok(close instanceof browser.HTMLButtonElement);
  await act(async () => close.click());
  await settle();
  assert.equal(browser.document.querySelector(".work-tab-screen:not([hidden]) h1")?.textContent, "본문 7");
  assert.doesNotMatch(browser.document.body.textContent ?? "", /작업을 하나 정리하면/u);
  assert.equal(browser.document.querySelector(".work-split-key"), null);
  await press("새 작업 탭");
  const dialog = browser.document.querySelector('[role="dialog"]');
  assert.ok(dialog);
  const launch = [...dialog.querySelectorAll("button")].find((button) => button.textContent === "1:1 질문 열기");
  assert.ok(launch instanceof browser.HTMLButtonElement);
  await act(async () => launch.click());
  assert.equal(browser.document.querySelector('[role="dialog"]'), null);
  assert.equal(routerPushes.at(-1), "/dashboard/qna");
});

test("숨은 새 노트의 첫 저장은 그 탭만 정식 ID로 맞추고 같은 편집기를 유지한다", async (context) => {
  const { PaneHost } = await import("@/components/app-shell/panes/PaneHost");
  const { RouteEntry } = await import("@/components/app-shell/tabs/RouteEntry");
  const { useTabLocation } = await import("@/components/app-shell/tabs/tab-location");
  preserveWorkspaceLocation(context);
  const compose = "/dashboard/admin/students/student-a/notes/new";
  const guide = "/dashboard/guide";
  const note = "/dashboard/notes/derived-note";
  let acknowledge: (() => void) | undefined;
  function Draft() {
    const tab = useTabLocation();
    React.useLayoutEffect(() => {
      acknowledge = () => tab?.promoteNote?.("derived-note", note, false);
    }, [tab]);
    return <input aria-label="새 노트 입력" />;
  }
  function screen(pathname: string) {
    const creating = pathname === compose;
    return <><navigationProgress.NavigationProgress /><PaneHost className="app-content" enabled workTabsEnabled workDocumentsEnabled pathname={pathname} actorId="work-author">
      <RouteEntry route={{ kind: "page", pathname, title: creating ? "새 노트" : "가이드", actorId: "work-author",
        readAt: 1, skeleton: creating ? "new-note" : "guide-page", body: creating ? <Draft /> : <h1>가이드</h1> }} />
    </PaneHost></>;
  }
  browser.history.replaceState(null, "", compose);
  const root = await render(context, screen(compose));
  await settle();
  const input = browser.document.querySelector('[aria-label="새 노트 입력"]');
  assert.ok(input instanceof browser.HTMLInputElement);
  input.value = "첫 저장 이후에도 남는 입력";
  browser.history.replaceState(null, "", guide);
  await act(async () => root.render(screen(guide)));
  await settle();
  assert.ok(input.closest("[hidden]"));
  assert.ok(acknowledge);
  await act(async () => acknowledge?.());
  assert.equal(browser.location.pathname, guide);
  assert.equal(browser.document.querySelector('[aria-label="새 노트 입력"]'), input);
  assert.equal(input.value, "첫 저장 이후에도 남는 입력");
  await press("새 노트");
  assert.equal(routerReplacements.at(-1), note);
});

test("작업 본문의 모바일 머리줄 등록은 셸을 반복 갱신하지 않는다", async (context) => {
  const { MobileTopBar } = await import("@/components/app-shell/AppSidebar");
  const { RouteEntry } = await import("@/components/app-shell/tabs/RouteEntry");
  preserveWorkspaceLocation(context);
  const pathname = "/community/header-post";
  browser.history.replaceState(null, "", pathname);
  let renders = 0;
  function Body() {
    renders += 1;
    return <><MobileTopBar title="작업 머리줄" actions={<button type="button">본문 동작</button>} /><h1>작업 본문</h1></>;
  }
  await render(context, <AppSidebar role="admin" displayName="Stann" ownerId="header-admin" canDeleteAccount={false} pendingPage={null} workTabsEnabled workSplitEnabled>
    <RouteEntry route={{ kind: "page", pathname, readAt: 1, title: "작업", actorId: "header-admin", body: <Body />, skeleton: "post" }} />
  </AppSidebar>);
  assert.ok(browser.document.querySelector(".work-tab-screen h1"));
  assert.ok(renders > 0 && renders < 5, `본문 렌더 횟수 ${renders}`);
});

test("실제 새 노트 폼의 모바일 조작을 올려도 편집 본문을 다시 마운트하지 않는다", async (context) => {
  const { NoteFullForm } = await import("@/components/notes/NoteFullForm");
  const { RouteEntry } = await import("@/components/app-shell/tabs/RouteEntry");
  preserveWorkspaceLocation(context);
  const pathname = "/dashboard/admin/students/student-header/notes/new";
  browser.history.replaceState(null, "", pathname);
  const actorId = "admin-new-header";
  await render(context, (
    <AppSidebar role="admin" displayName="Stann" ownerId={actorId} canDeleteAccount={false} pendingPage={null} workTabsEnabled workDocumentsEnabled>
      <RouteEntry route={{ kind: "page", pathname, readAt: 1, actorId, title: "새 노트", skeleton: "new-note",
        body: <NoteFullForm actorId={actorId} studentId="student-header" returnTo="/dashboard/admin/notes"
          defaultDate="2026-12-18" action={async () => ({})} viewerIsAdmin
          instructor={{ studentId: "student-header", memo: { groupId: null, members: [{ studentId: "student-header", name: "학생" }],
            legacyMemo: null, defaultDate: "2026-12-18" } }} /> }} />
    </AppSidebar>
  ));
  await settle();
  const form = browser.document.querySelector(".work-tab-screen:not([hidden]) form");
  assert.ok(form);
  assert.match(browser.document.querySelector("header")?.textContent ?? "", /새 노트/u);
  await settle();
  assert.equal(browser.document.querySelector(".work-tab-screen:not([hidden]) form"), form);
});

test("작업 탭에서 주 노트를 닫아도 남은 노트를 선택하지 않고 다음 단독 노트를 주 노트로 연다", async (context) => {
  const { PaneHost } = await import("@/components/app-shell/panes/PaneHost");
  const { RouteEntry } = await import("@/components/app-shell/tabs/RouteEntry");
  const { useTabLocation } = await import("@/components/app-shell/tabs/tab-location");
  preserveWorkspaceLocation(context);
  function Lesson() {
    return <p>{useTabLocation()?.noteLesson?.selected ? "주 수업" : "별도 노트"}</p>;
  }
  const paths = ["first", "second", "third"].map((id) => `/dashboard/admin/students/${id}/notes/new`);
  let menu: import("@/components/app-shell/tabs/WorkTabBar").WorkMenuActions | null = null;
  const setMenu = (actions: typeof menu) => { menu = actions; };
  function screen(index: number) {
    const pathname = paths[index]!;
    return <><navigationProgress.NavigationProgress /><PaneHost className="app-content" enabled workTabsEnabled workDocumentsEnabled pathname={pathname} actorId="lesson-admin" onWorkMenu={setMenu}>
      <RouteEntry route={{ kind: "page", pathname, title: `수업 ${index + 1}`, actorId: "lesson-admin", readAt: 1,
        skeleton: "new-note", body: <Lesson /> }} />
    </PaneHost></>;
  }
  browser.history.replaceState(null, "", paths[0]!);
  const root = await render(context, screen(0));
  const commit = async (index: number) => {
    browser.history.replaceState(null, "", paths[index]!);
    await act(async () => root.render(screen(index)));
    await settle();
  };
  const lesson = () => browser.document.querySelector(".work-tab-screen:not([hidden]) p")?.textContent;
  assert.equal(lesson(), "주 수업");
  await commit(1);
  assert.equal(lesson(), "별도 노트");
  await press("수업 1 탭 닫기");
  assert.equal(lesson(), "별도 노트");
  assert.equal(browser.document.querySelector(".work-bar"), null);
  const getMenu = () => menu;
  assert.equal(getMenu()?.single?.title, "수업 2");
  await act(async () => getMenu()?.single?.close());
  await settle();
  await commit(2);
  assert.equal(lesson(), "주 수업");
});

test("같은 학생의 하루 메모에서 날짜를 바꾸면 작업 제목과 브라우저 제목도 바뀐다", async (context) => {
  const { PaneHost } = await import("@/components/app-shell/panes/PaneHost");
  const { RouteEntry } = await import("@/components/app-shell/tabs/RouteEntry");
  preserveWorkspaceLocation(context);
  function screen(date: string) {
    const pathname = `/dashboard/admin/memos/day/2026-12-${date}/student-a`;
    browser.history.replaceState(null, "", pathname);
    const title = `학생 · 12월 ${date}일`;
    return <PaneHost className="app-content" enabled workTabsEnabled workMemosEnabled pathname={pathname} actorId="memo-author">
      <RouteEntry route={{ kind: "page", pathname, title, actorId: "memo-author", readAt: 1, skeleton: "memos", body: <h1>{title}</h1> }} />
    </PaneHost>;
  }
  const root = await render(context, screen("18"));
  const original = browser.document.querySelector(".work-tab-screen");
  assert.match(browser.document.title, /18일/u);
  await act(async () => root.render(screen("17")));
  await settle();
  assert.equal(browser.document.querySelector(".work-tab-screen"), original);
  assert.equal(original?.getAttribute("aria-label"), "학생 · 12월 17일");
  assert.match(browser.document.title, /17일/u);
});

test("개인 또는 기본 날짜 요청은 그룹·다른 날짜 새 노트에 인용을 전달하지 않는다", async (context) => {
  const { PaneHost } = await import("@/components/app-shell/panes/PaneHost");
  const { RouteEntry } = await import("@/components/app-shell/tabs/RouteEntry");
  preserveWorkspaceLocation(context);
  const compose = "/dashboard/admin/students/student-a/notes/new";
  const guide = "/dashboard/guide";
  function screen(pathname: string, title: string, body: React.ReactNode) {
    return <><navigationProgress.NavigationProgress /><PaneHost className="app-content" enabled workTabsEnabled workDocumentsEnabled pathname={pathname} actorId="quote-admin">
      <RouteEntry route={{ kind: "page", pathname, title, actorId: "quote-admin", readAt: 1, skeleton: "new-note", body }} />
    </PaneHost></>;
  }
  const draft = `${compose}?space=group&date=2026-12-18`;
  browser.history.replaceState(null, "", draft);
  const root = await render(context, screen(compose, "그룹 작성본", <h1>그룹 입력</h1>));
  browser.history.replaceState(null, "", guide);
  const requests = [
    ["개인 인용", "?date=2026-12-18&guideQuote=personal", draft],
    ["날짜 없는 인용", "?space=group&guideQuote=default-date", draft],
    ["같은 그룹 날짜 인용", "?space=group&date=2026-12-18&guideQuote=same", draft + "&guideQuote=same"],
  ] as const;
  const guideBody = <>{requests.map(([title, query]) => <a key={title} href={compose + query}>{title}</a>)}</>;
  for (const [title, , expected] of requests) {
    browser.history.replaceState(null, "", guide);
    await act(async () => root.render(screen(guide, "가이드", guideBody)));
    await settle();
    const link = [...browser.document.querySelectorAll(".work-tab-screen a")].find((a) => a.textContent === title);
    assert.ok(link instanceof browser.HTMLAnchorElement);
    await act(async () => link.click());
    assert.equal(routerReplacements.at(-1), expected);
    browser.history.replaceState(null, "", expected);
    await act(async () => root.render(screen(compose, "그룹 작성본", <h1>그룹 입력</h1>)));
    await settle();
    assert.equal(browser.document.body.textContent?.includes("탭에서 날짜와 저장 위치를 확인해 주세요."), expected === draft);
  }
});

test("승격된 지난 노트가 권한 확인용 출발값을 떼고 같은 탭에 정식 주소를 남긴다", async (context) => {
  const { PaneHost } = await import("@/components/app-shell/panes/PaneHost");
  const { RouteEntry } = await import("@/components/app-shell/tabs/RouteEntry");
  preserveWorkspaceLocation(context);
  const destination = "/dashboard/notes/validated-target";
  const snapshot = destination + "/snapshot";
  const source = "fromStudent=student-a&fromGroup=group-a";
  const remaining = "?returnTo=%2Fdashboard%2Fadmin%2Fnotes#mark";
  const actorId = "admin-reference";
  function screen(pathname: string) {
    return <PaneHost className="app-content" enabled workTabsEnabled workDocumentsEnabled pathname={pathname} actorId={actorId}>
      <RouteEntry route={pathname === snapshot
        ? { kind: "page", pathname, title: "지난 노트", actorId, readAt: 1, skeleton: "note", body: <p>저장본</p> }
        : { kind: "note", pathname, actorId, readAt: 2, referenceSearch: source, data: {
          note: { id: "validated-target", title: "지난 노트", contentHtml: "<p>본문</p>", noteDate: null, version: 1 },
          actorId, action: async () => ({}), updatedLabel: "", authorName: "관리자", historyHref: destination + "/history",
          parent: { href: "/dashboard/admin/notes", label: "노트", backLabel: "노트로" }, canTrash: true,
        } }} />
    </PaneHost>;
  }
  browser.history.replaceState(null, "", snapshot + "?" + source);
  const root = await render(context, screen(snapshot));
  const tabId = browser.document.querySelector(".work-tab-screen")?.id;
  browser.history.replaceState(null, "", destination + "?" + source + "&" + remaining.slice(1));
  await act(async () => root.render(screen(destination)));
  await settle();
  assert.equal(browser.location.pathname + browser.location.search + browser.location.hash, destination + remaining);
  assert.equal(browser.document.querySelector(".work-tab-screen")?.id, tabId);
});

test("다른 칸에서 완료한 새 게시물은 작성 폼을 내리고 그 작업에 실제 게시물 제목을 남긴다", async (context) => {
  const { PaneHost } = await import("@/components/app-shell/panes/PaneHost");
  const { RouteEntry } = await import("@/components/app-shell/tabs/RouteEntry");
  const { useTabLocation } = await import("@/components/app-shell/tabs/tab-location");
  preserveWorkspaceLocation(context);
  const compose = "/community/new", guide = "/dashboard/guide", post = "/community/published-post";
  let complete: (() => void) | undefined;
  function Composer() {
    const tab = useTabLocation();
    React.useLayoutEffect(() => { complete = () => tab?.finishDraft?.(post, "제출한 제목"); }, [tab]);
    return <form aria-label="작성 중인 게시물" />;
  }
  function screen(pathname: string) {
    browser.history.replaceState(null, "", pathname);
    const title = pathname === compose ? "새 게시물" : pathname === guide ? "가이드" : "서버에서 받은 제목";
    const body = pathname === compose ? <Composer /> : <h1>{title}</h1>;
    return <><navigationProgress.NavigationProgress /><PaneHost className="app-content" enabled workTabsEnabled workDocumentsEnabled pathname={pathname} actorId="post-admin">
      <RouteEntry route={{ kind: "page", pathname, title, actorId: "post-admin", readAt: 1, skeleton: "post", body }} />
    </PaneHost></>;
  }
  const root = await render(context, screen(compose));
  const form = browser.document.querySelector('form[aria-label="작성 중인 게시물"]');
  assert.ok(form);
  await act(async () => root.render(screen(guide)));
  await settle();
  assert.ok(complete);
  await act(async () => complete?.());
  assert.equal(browser.location.pathname, guide);
  assert.equal(form.isConnected, false);
  await press("제출한 제목 다시 불러오기");
  assert.equal(routerReplacements.at(-1), post);
  await act(async () => root.render(screen(post)));
  await settle();
  assert.match(browser.document.title, /서버에서 받은 제목/u);
  assert.ok(browser.document.querySelector('.work-tab-screen[aria-label="서버에서 받은 제목"] h1'));
});

test("이미 열린 작업도 링크가 고른 게시판·학생 칸으로 옮기고, 값이 없는 메뉴 링크는 보던 곳을 연다", async (context) => {
  const { PaneHost } = await import("@/components/app-shell/panes/PaneHost");
  const { RouteEntry } = await import("@/components/app-shell/tabs/RouteEntry");
  preserveWorkspaceLocation(context);
  const student = "/dashboard/admin/students/one";
  const links = { "믹스셋": "/community?boardType=FEEDBACK", "메뉴 커뮤니티": "/community", "학생 과제": `${student}?tab=assignments`, "학생 이름": `${student}?tab=overview` };
  function screen(href: string, title: string) {
    browser.history.replaceState(null, "", href);
    const [pathname = "", search] = href.split("?");
    return <><navigationProgress.NavigationProgress /><PaneHost className="app-content" enabled workTabsEnabled workDocumentsEnabled adminWorkspaceEnabled pathname={pathname} search={search ? `?${search}` : ""} actorId="link-admin">
      <RouteEntry route={{ kind: "page", pathname, search, title, actorId: "link-admin", readAt: 1, skeleton: "generic",
        body: <>{Object.entries(links).map(([label, to]) => <a key={label} href={to}>{`${title} ${label}`}</a>)}</> }} />
    </PaneHost></>;
  }
  const root = await render(context, screen("/community?boardType=ANNOUNCEMENT", "공지"));
  for (const [href, title] of [[`${student}?tab=digging`, "학생"], ["/community/surveys", "설문"]] as const) {
    await act(async () => root.render(screen(href, title)));
    await settle();
  }
  assert.ok(browser.document.querySelector('.work-tab-screen[aria-label="설문"][data-work-active]'), "설문도 작업 탭이다");
  const expected = { ...links, "메뉴 커뮤니티": "/community?boardType=ANNOUNCEMENT", "학생 이름": `${student}?tab=digging` };
  for (const [label, target] of Object.entries(expected)) {
    const link = [...browser.document.querySelectorAll("a")].find((item) => item.textContent === `설문 ${label}`);
    assert.ok(link);
    await act(async () => { link.click(); });
    await settle();
    assert.equal(routerReplacements.at(-1), target, label);
  }
});

test("공용 제출 화면은 원문 HTML을 정화하고 재생할 때에만 다른 플레이어를 멈춘다", async (context) => {
  const back = "/dashboard/admin/assignments";
  playerStore.resetPlayerForTests();
  context.after(() => playerStore.resetPlayerForTests());
  let stopped = 0;
  playerStore.claimLocalPlayback({ pause: () => { stopped += 1; } });
  const malicious = '<p>저장된 글</p><img src="javascript:alert(1)" onerror="alert(1)"><script>alert(2)</script>';
  await render(context, <AssignmentDetailClient assignmentId="stage4-submission" actorId="admin-1"
    mediaUrl="/api/media/stage4-audio" textHtml={malicious} analysis={null}
    task={{ id: "stage4-task", title: "과제", descriptionHtml: malicious, formatLabel: "글", dueLabel: null, late: false }}
    feedbackList={[{ id: "stage4-feedback", timeMarker: null, content: '<img src=x onerror="alert(3)">피드백', createdAt: null }]}
    isAdmin title="학생 제출" submittedLabel="제출" submittedLabelShort="제출" breadcrumb={{ href: back, label: "과제" }} returnTo={back} />);
  assert.equal(browser.document.querySelectorAll('script, [onerror], [src^="javascript:"]').length, 0);
  assert.match(browser.document.body.textContent ?? "", /<img src=x onerror="alert\(3\)">피드백/u);
  assert.equal(stopped, 0);
  const video = browser.document.querySelector("video");
  assert.ok(video);
  await act(async () => { video.dispatchEvent(new browser.Event("play")); });
  assert.equal(stopped, 1);
});

test("열린 일정 패널과 함께 자료를 분할하면 미리보기가 새 작업의 초점을 빼앗지 않는다", async (context) => {
  const { TabLocationContext } = await import("@/components/app-shell/tabs/tab-location");
  function screen(split: boolean) {
    return <>
      <TabLocationContext.Provider value={{ tabId: "work-40", href: "/dashboard/admin?section=schedule",
        active: !split, visible: true, split, isCurrent: () => !split, rename: () => {} }}>
        <SlidePanelDock data-work-calendar-dock="">
          <SlidePanel open docked contentKey="note-one" title="일정 미리보기" onOpenChange={() => {}}>저장본</SlidePanel>
        </SlidePanelDock>
      </TabLocationContext.Provider>
      <button type="button">옆에 연 노트</button>
    </>;
  }
  const root = await render(context, screen(false));
  assert.equal(browser.document.activeElement?.getAttribute("aria-label"), "일정 미리보기");
  const preview = browser.document.querySelector('[data-slide-panel="docked"]');
  await act(async () => {
    button("옆에 연 노트").focus();
    root.render(screen(true));
  });
  await settle();
  assert.equal(browser.document.activeElement?.textContent, "옆에 연 노트");
  assert.equal(browser.document.querySelector('[data-slide-panel="docked"]') === preview, true);
});

test("관리자 작업은 같은 경로에서도 업무함·일정을 분리하고 수강 종료한 학생과 그 제출을 내린다", async (context) => {
  const { PaneHost } = await import("@/components/app-shell/panes/PaneHost");
  const { RouteEntry } = await import("@/components/app-shell/tabs/RouteEntry");
  const oldAddress = preserveWorkspaceLocation(context);
  const actorId = "roster-admin";
  const admin = "/dashboard/admin";
  const student = (id: string) => `${admin}/students/${id}`;
  const submission = "/dashboard/student/assignments/submission-one";
  const schedule = `${admin}?section=schedule&student=two&view=daily`;
  function screen(href: string, title: string, at: number, activeStudentIds?: string[], studentId?: string) {
    const url = new URL(href, oldAddress);
    browser.history.replaceState(null, "", url.href);
    url.searchParams.sort();
    return <PaneHost className="app-content" enabled workTabsEnabled workDocumentsEnabled workMemosEnabled adminWorkspaceEnabled pathname={url.pathname}
      search={url.searchParams.toString()} actorId={actorId}>
      <RouteEntry route={{ kind: "page", pathname: url.pathname, search: url.searchParams.toString(), title, actorId, readAt: at,
        activeStudentIds, studentId, skeleton: "students", body: <h1>{title}</h1> }} />
    </PaneHost>;
  }
  const root = await render(context, screen(admin, "업무함", 1, ["one", "two"]));
  const commit = async (...args: Parameters<typeof screen>) => {
    await act(async () => root.render(screen(...args)));
    await settle();
  };
  await commit(student("one"), "첫 학생의 비공개 기록", 2);
  await commit(submission, "첫 학생의 제출", 3, undefined, "one");
  await commit(student("two"), "둘째 학생의 비공개 기록", 4);
  const original = browser.document.querySelector('.work-tab-screen[aria-label="둘째 학생의 비공개 기록"]');
  assert.ok(original);

  await commit(schedule, "일정", 5, ["two"]);
  assert.equal(browser.document.querySelector(".work-tab-screen:not([hidden]) h1")?.textContent, "일정");
  assert.equal(browser.document.querySelector('.work-tab-screen[aria-label="둘째 학생의 비공개 기록"]'), original);
  assert.equal(browser.document.querySelectorAll('.work-tab-screen[aria-label^="첫 학생"]').length, 0);
  assert.equal(browser.document.querySelectorAll('.work-tab-screen[aria-label="접근할 수 없는 작업"]').length, 2);
  assert.ok(browser.document.querySelector('.work-tab-screen[aria-label="업무함"]'));

  await commit(admin, "업무함", 1, ["one"]);
  assert.equal(browser.document.querySelector(".work-tab-screen:not([hidden]) h1")?.textContent, "업무함");
  assert.equal(browser.document.querySelector('.work-tab-screen[aria-label="둘째 학생의 비공개 기록"]'), original);
  assert.equal(browser.document.querySelectorAll('.work-tab-screen[aria-label="일정"]').length, 1);
});


test("나란한 제출의 피드백 위치 버튼·레이블·입력이 각각 자기 폼을 가리킨다", async (context) => {
  const { TimelineFeedback } = await import("@/components/feedback/TimelineFeedback");
  const { TabLocationContext } = await import("@/components/app-shell/tabs/tab-location");
  await render(context, <>{[20, 55].map((position) =>
    <section key={position} aria-label={String(position)}>
      <TabLocationContext.Provider value={{ tabId: `work-${position}`, href: "/", active: position === 20,
        visible: true, isCurrent: () => position === 20, rename: () => {} }}>
        <TimelineFeedback assignmentId={`submission-${position}`} actorId="admin-1" feedbackList={[]} isAdmin
          readPlaybackPosition={async () => position} />
      </TabLocationContext.Provider>
    </section>,
  )}</>);
  const [first, second] = [...browser.document.querySelectorAll('section[aria-label="20"], section[aria-label="55"]')].map((section) => {
    const input = section.querySelector('textarea[name="content"]');
    const marker = section.querySelector('input[name="timeMarker"]');
    assert.ok(input instanceof browser.HTMLTextAreaElement && marker instanceof browser.HTMLInputElement);
    const button = [...section.querySelectorAll("button")].find((item) => item.textContent === "현재 위치")!;
    const label = section.querySelector(`label[for="${input.id}"]`);
    assert.ok(label instanceof browser.HTMLLabelElement);
    assert.equal(label.control, input);
    assert.ok(button);
    return { input, marker, button };
  });
  assert.ok(first && second);
  assert.notEqual(first.input.id, second.input.id);
  await fill(first.input.id, "첫째 학생 피드백");
  await act(async () => {
    second.button.focus();
    second.button.click();
  });
  await settle();
  assert.equal(second.marker.value, "00:55", `시점 버튼 사용 가능: ${!second.button.disabled}`);
  assert.ok(browser.document.activeElement === second.input, `두 번째 입력에 초점: ${browser.document.activeElement?.tagName}`);
  assert.equal(first.marker.value, "");
  assert.equal(second.input.value, "");
  assert.equal(first.input.value, "첫째 학생 피드백");
});

test("나란한 비활성 학생 칸에서 발급한 일회성 구독 주소는 화면에서 사라질 때까지만 표시한다", async (context) => {
  const { TabLocationContext } = await import("@/components/app-shell/tabs/tab-location");
  const { CalendarFeedControl } = await import("@/components/admin/CalendarFeedControl");
  const original = issueFeedUrl;
  context.after(() => { issueFeedUrl = original; });
  let answer: ((url: string) => void) | undefined;
  issueFeedUrl = () => new Promise((resolve) => { answer = resolve; });
  const screen = (active: boolean, visible: boolean, visit: number, studentId = "student") => (
    <TabLocationContext.Provider value={{ tabId: "work-1", href: "/", active, visible, visit, isCurrent: () => active, rename: () => {} }}>
      <CalendarFeedControl key={studentId} studentId={studentId} />
    </TabLocationContext.Provider>
  );
  const root = await render(context, screen(false, true, 1));
  await press("구독 URL 발급");
  await act(async () => root.render(screen(true, true, 2)));
  await act(async () => answer?.("/calendar/one-time-fixture"));
  await settle();
  const exists = () => Boolean(browser.document.querySelector('a[href="/calendar/one-time-fixture"]'));
  assert.equal(exists(), true);
  await act(async () => root.render(screen(false, true, 2)));
  assert.equal(exists(), true);
  await press("구독 URL 다시 발급");
  const confirming = () => [...browser.document.querySelectorAll("button")].some((button) => button.textContent === "구독 URL 다시 발급 확인");
  assert.equal(confirming(), true);
  await act(async () => root.render(screen(false, false, 2)));
  assert.equal(confirming(), false);
  await act(async () => root.render(screen(true, true, 3)));
  assert.equal(exists(), false);
  assert.equal(confirming(), false);

  await act(async () => root.render(screen(true, true, 3, "other")));
  await press("구독 URL 발급");
  await act(async () => root.render(screen(false, false, 3, "other")));
  await act(async () => root.render(screen(true, true, 4, "other")));
  await act(async () => answer?.("/calendar/one-time-fixture"));
  await settle();
  assert.equal(exists(), false, "숨었다 돌아온 뒤 도착한 원문은 복원하지 않는다");
});

test("학생 상세에서 열린 일정 탭으로 돌아오면 옮긴 레슨과 새 레슨을 함께 반영한다", async (context) => {
  const { PaneHost } = await import("@/components/app-shell/panes/PaneHost");
  const { RouteEntry } = await import("@/components/app-shell/tabs/RouteEntry");
  preserveWorkspaceLocation(context);
  const href = "/dashboard/admin?section=schedule&student=all&view=daily";
  const lesson = (id: string, day: number): import("@/lib/utils/unifiedItemUtils").UnifiedItem => ({
    id, type: "EVENT", subType: "LESSON", title: id, date: new Date(Date.UTC(2026, 11, day, 1)), metadata: {},
    space: { studentId: "one", label: "학생" }, source: { kind: "PORTAL", entity: "LESSON", label: "포탈" },
  });
  let items = [lesson("old", 29)];
  const range = { start: "2026-10-31T15:00:00.000Z", end: "2027-02-28T14:59:59.999Z", truncated: false };
  const original = loadAllStudentsCalendar;
  const originalStudent = portalMocks.loadStudentCalendarWindow;
  loadAllStudentsCalendar = async () => ({ items, ...range });
  portalMocks.loadStudentCalendarWindow = async (id) => ({ items: items.filter((item) => item.space.studentId === id), ...range });
  context.after(() => { loadAllStudentsCalendar = original; portalMocks.loadStudentCalendarWindow = originalStudent; });
  const screen = (url: string, readAt: number) => {
    browser.history.replaceState(null, "", url);
    const { pathname, search } = browser.location;
    const query = new URLSearchParams(search);
    query.sort();
    const params = Object.fromEntries(query);
    const body = params.section === "schedule" ? <AdminPortalClient initialLocation={resolvePortalLocation("admin", params)}
      referenceTime={new Date(Date.UTC(2026, 11, 28, readAt))} initialUnifiedItems={items} initialStudentId={params.student} initialAllStudentsWindow={range}
      adminId="admin" qnaThreads={[]} pendingAssignments={[]}
      students={[{ id: "one", email: "one@example.test", displayName: "학생", createdAt: null, currentModule: null, nextLessonDate: null, pendingFeedbackCount: 0, openQnaCount: 0 }]} /> : <h1>학생 상세</h1>;
    return <PaneHost enabled className="app-content" actorId="admin" pathname={pathname} search={query.toString()}
      workTabsEnabled workDocumentsEnabled workMemosEnabled adminWorkspaceEnabled>
      <RouteEntry route={{ kind: "page", pathname, search: query.toString(), actorId: "admin", readAt, title: "일정", skeleton: "students", body }} />
    </PaneHost>;
  };
  const lessons = () => portalMocks.lastDailyListProps?.items?.map((item) => [item.id, item.date.getUTCDate()]).sort();
  const root = await render(context, screen(href, 1));
  assert.deepEqual(lessons(), [["old", 29]]);
  await act(async () => root.render(screen("/dashboard/admin/students/one", 2)));
  items = [lesson("old", 30), lesson("new", 31)];
  await act(async () => root.render(screen(href, 3)));
  await settle();
  assert.deepEqual(lessons(), [["new", 31], ["old", 30]]);
  const cached = screen(href, 3);
  await act(async () => root.render(screen("/dashboard/admin/students/one", 4)));
  items = [...items, lesson("late", 30)];
  browser.history.replaceState(null, "", href);
  await act(async () => root.render(cached));
  await settle();
  assert.deepEqual(lessons(), [["late", 30], ["new", 31], ["old", 30]], "캐시한 화면으로 돌아와도 새 레슨을 읽는다");

  const { adminCalendarItemHref } = await import("@/lib/portal-location");
  await act(async () => root.render(screen(adminCalendarItemHref("one", "2026-12-30", "PORTAL:LESSON:old"), 5)));
  await settle();
  const panel = () => browser.document.querySelector('[data-slide-panel="docked"]')?.getAttribute("aria-label") ?? browser.document.querySelector('[role="dialog"] h2')?.textContent;
  assert.equal(panel(), "old", "전체 학생에서 알림의 학생으로 바뀌어도 상세를 연다");
  await act(async () => root.render(screen(adminCalendarItemHref("one", "2026-12-31", "PORTAL:LESSON:new"), 6)));
  await settle();
  assert.equal(panel(), "new", "같은 학생의 다음 알림으로 상세를 바꾼다");
  const close = browser.document.querySelector('[data-slide-panel="docked"] button[aria-label="닫기"], [role="dialog"] button[aria-label="닫기"]');
  assert.ok(close instanceof browser.HTMLButtonElement);
  await act(async () => close.click());
  await act(async () => root.render(screen(adminCalendarItemHref("one", "2026-12-31", "PORTAL:LESSON:new"), 7)));
  assert.equal(panel() == null, true, "목록만 다시 읽을 때는 닫은 패널을 열지 않는다");
  items = [{ ...lesson("new", 29), title: "다시 옮긴 레슨" }];
  await act(async () => root.render(screen(adminCalendarItemHref("one", "2026-12-29", "PORTAL:LESSON:new"), 8)));
  assert.equal(panel(), "다시 옮긴 레슨");
});

test("보이는 비활성 일정 칸은 초점을 옮기기 전에도 새 기간을 읽고 숨은 칸의 기간 요청은 미룬다", async (context) => {
  const { TabLocationContext } = await import("@/components/app-shell/tabs/tab-location");
  const original = loadAllStudentsCalendar;
  const previousAddress = browser.location.href;
  const href = "/dashboard/admin?section=schedule&view=calendar&student=all";
  browser.history.replaceState({}, "", href);
  const ranges: string[] = [];
  loadAllStudentsCalendar = async (range) => {
    if (range?.start) ranges.push(range.start);
    return { items: [], start: range?.start ?? "2026-01-01T00:00:00Z", end: range?.end ?? "2026-04-30T23:59:59Z", truncated: false };
  };
  context.after(() => { loadAllStudentsCalendar = original; browser.history.replaceState({}, "", previousAddress); });
  const screen = (visible: boolean) => (
    <TabLocationContext.Provider value={{ tabId: "work-1", href, visible, active: false, split: true, isCurrent: () => false, rename: () => {} }}>
      <AdminPortalClient initialLocation={resolvePortalLocation("admin", { section: "schedule", view: "calendar" })}
        referenceTime={new Date("2026-03-10T00:00:00Z")} initialCalendarDeepLink={{ date: "2026-03-10", itemKey: null }}
        initialStudentId="all" initialUnifiedItems={[]} initialAllStudentsWindow={{ start: "2026-01-01T00:00:00Z", end: "2026-04-30T23:59:59Z", truncated: false }}
        adminId="admin" qnaThreads={[]} pendingAssignments={[]} students={[{ id: "one", email: "one@example.test", displayName: "학생", createdAt: null, currentModule: null, nextLessonDate: null, pendingFeedbackCount: 0, openQnaCount: 0 }]} />
    </TabLocationContext.Provider>
  );
  const root = await render(context, screen(true));
  for (let step = 0; step < 12; step += 1) await press("다음 주");
  assert.ok(ranges.length > 0);
  await act(async () => root.render(screen(false)));
  const visibleRequests = ranges.length;
  for (let step = 0; step < 24; step += 1) await press("다음 주");
  assert.equal(ranges.length, visibleRequests);
  await act(async () => root.render(screen(true)));
  await settle();
  assert.ok(ranges.length > visibleRequests);
});

test("권한이 회수되면 하루 메모와 개인 노트와 새 노트의 원문 대신 접근 불가 상태를 남기고 미저장 입력은 기기에 보관한다", async (context) => {
  const { PaneHost } = await import("@/components/app-shell/panes/PaneHost");
  const { RouteEntry } = await import("@/components/app-shell/tabs/RouteEntry");
  const { usePaneLeaveCheck } = await import("@/components/app-shell/panes/pane-guards");
  preserveWorkspaceLocation(context);
  const preserved: string[] = [];
  const saved: string[] = [];
  const routes = [
    "/dashboard/admin/students/one/notes/new",
    "/dashboard/admin/memos/day/2026-12-18/one",
    "/dashboard/notes/private-one",
  ];
  function Draft({ title }: { title: string }) {
    usePaneLeaveCheck({ label: title, blocked: () => true, save: async () => { saved.push(title); },
      mayPreserveDraft: () => true, preserveDraft: () => { preserved.push(title); return true; } });
    return <textarea value={`비공개 입력 ${title}`} readOnly />;
  }
  function screen(pathname: string, readAt: number, title: string, activeStudentIds?: string[], studentId?: string) {
    browser.history.replaceState(null, "", pathname);
    return <PaneHost enabled className="app-content" actorId="admin" pathname={pathname}
      workTabsEnabled workDocumentsEnabled workMemosEnabled adminWorkspaceEnabled>
      <RouteEntry route={{ kind: "page", pathname, actorId: "admin", readAt, title,
        activeStudentIds, studentId, skeleton: "students", body: title.startsWith("초안 ") ? <Draft title={title} /> : <h1>{title}</h1> }} />
    </PaneHost>;
  }
  const root = await render(context, screen("/dashboard/admin", 1, "업무함", ["one", "two"]));
  const commit = async (...args: Parameters<typeof screen>) => {
    await act(async () => root.render(screen(...args)));
    await settle();
  };
  for (const [index, route] of routes.entries()) await commit(route, index + 2, `초안 ${index}`, undefined, index === 2 ? "one" : undefined);
  await commit("/dashboard/admin/memos/day/2026-12-18/two", 5, "초안 다른 학생");
  assert.equal(browser.document.querySelectorAll(".work-tab-screen textarea").length, 4);
  await commit("/dashboard/admin/students/archived/one", 6, "수강 종료 기록");
  assert.deepEqual(preserved.sort(), ["초안 0", "초안 1", "초안 2"]);
  assert.deepEqual(saved, []);
  assert.equal(browser.document.querySelectorAll('.work-tab-screen[aria-label="접근할 수 없는 작업"]').length, 3);
  assert.equal(browser.document.querySelector(".work-tab-screen textarea")?.textContent, "비공개 입력 초안 다른 학생");
  await commit(routes[2]!, 4, "초안 2", undefined, "one");
  assert.match(browser.document.querySelector(".work-tab-screen:not([hidden])")?.textContent ?? "", /접근할 수 없는 작업/u);
  assert.equal(browser.document.querySelectorAll(".work-tab-screen textarea").length, 1);
});

test("비활성 학생 칸에서 같은 상세의 필터를 바꾸면 미저장 입력의 이탈 확인을 띄우지 않는다", async (context) => {
  const { PaneHost } = await import("@/components/app-shell/panes/PaneHost");
  const { RouteEntry } = await import("@/components/app-shell/tabs/RouteEntry");
  const { usePaneLeaveCheck } = await import("@/components/app-shell/panes/pane-guards");
  const { deferPaneNavigation } = await import("@/components/app-shell/panes/pane-navigation");
  const previousHref = browser.location.href;
  const size = Object.getOwnPropertyDescriptor(browser.HTMLElement.prototype, "clientWidth");
  const resize = Object.getOwnPropertyDescriptor(globalThis, "ResizeObserver");
  Object.defineProperty(browser.HTMLElement.prototype, "clientWidth", { configurable: true, get: () => 1200 });
  Object.defineProperty(globalThis, "ResizeObserver", { configurable: true, writable: true, value: class {
    constructor(private readonly notify: () => void) {}
    observe(target: HTMLElement) { if (target.matches(".app-content, .pane-breakpoint")) this.notify(); }
    disconnect() {}
  } });
  context.after(() => {
    browser.history.replaceState(null, "", previousHref);
    if (size) Object.defineProperty(browser.HTMLElement.prototype, "clientWidth", size);
    else Reflect.deleteProperty(browser.HTMLElement.prototype, "clientWidth");
    if (resize) Object.defineProperty(globalThis, "ResizeObserver", resize);
  });
  const first = "/dashboard/admin/students/first";
  const second = "/dashboard/admin/students/second";
  let saves = 0;
  function Draft({ name }: { name: string }) {
    usePaneLeaveCheck({ label: name, blocked: () => name === "첫째", save: async () => { saves += 1; } });
    return <><h1>{name}</h1>{name === "둘째" && <a href={`${first}?tab=overview&memoDate=2026-12-19#dated-instructor-memos`}>학생 상세</a>}</>;
  }
  function screen(pathname: string, title: string) {
    browser.history.replaceState(null, "", `${pathname}?tab=qna&status=open`);
    return <><navigationProgress.NavigationProgress /><PaneHost className="app-content" enabled workTabsEnabled workSplitEnabled adminWorkspaceEnabled
      pathname={pathname} actorId="work-split-admin" search="tab=qna&status=open">
      <RouteEntry route={{ kind: "page", pathname, title, actorId: "work-split-admin", readAt: 1, search: "status=open&tab=qna",
        skeleton: "student-detail", body: <Draft name={title} /> }} />
    </PaneHost></>;
  }
  const root = await render(context, screen(first, "첫째"));
  const commit = async (pathname: string, title: string) => {
    await act(async () => root.render(screen(pathname, title)));
    await settle();
  };
  await commit(second, "둘째");
  await act(async () => {
    const trigger = browser.document.querySelector('.work-tabs-desktop button[aria-label="첫째 작업 메뉴"]');
    assert.ok(trigger instanceof browser.HTMLElement);
    trigger.focus();
    trigger.dispatchEvent(new browser.KeyboardEvent("keydown", { key: "ArrowDown", bubbles: true }));
  });
  await settle();
  await act(async () => {
    const command = [...browser.document.querySelectorAll('[role="menuitem"]')].find((node) => node.textContent === "옆에 열기");
    assert.ok(command instanceof browser.HTMLElement);
    command.click();
  });
  await commit(first, "첫째");
  await commit(second, "둘째");
  const firstPane = browser.document.querySelector('.work-tab-screen:not([hidden])[aria-label="첫째"]') as unknown as HTMLElement | null;
  const scope = firstPane?.dataset.workSurface;
  assert.ok(scope?.startsWith("work-"));
  let intercepted = true;
  await act(async () => {
    intercepted = deferPaneNavigation("route", () => {}, undefined, `${first}?tab=qna&status=closed`, scope as `work-${number}`);
  });
  assert.equal(intercepted, false);
  assert.equal(saves, 0);
  const before = routerReplacements.length;
  const link = browser.document.querySelector(".work-tab-screen[data-work-active] a");
  assert.ok(link instanceof browser.HTMLAnchorElement);
  await act(async () => { link.focus(); link.click(); });
  assert.equal(saves, 1, "다른 칸에서 연 날짜 링크는 교체될 학생 탭을 확인한다");
  assert.match(browser.document.querySelector('[role="dialog"]')?.textContent ?? "", /첫째/u);
  await press("취소");
  assert.deepEqual(routerReplacements.slice(before), []);
});

test("두 학생의 디깅 날짜 앵커는 각 작업 칸에 속한다", async (context) => {
  const { TabLocationContext } = await import("@/components/app-shell/tabs/tab-location");
  const { DiggingFeedbackList } = await import("@/components/digging/DiggingFeedbackPanel");
  const feedbacks = [{ dugOn: "2026-12-18", body: "합성 피드백", createdAt: new Date(), updatedAt: new Date() }];
  const screen = (active: boolean, tabId: `work-${number}`) => (
    <TabLocationContext.Provider value={{ tabId, href: "/dashboard/admin/students/test?tab=digging#digging-day-2026-12-18",
      active, visible: true, visit: 1, isCurrent: () => active, rename: () => {} }}>
      <DiggingFeedbackList feedbacks={feedbacks} />
    </TabLocationContext.Provider>
  );
  await render(context, <div>{screen(false, "work-1")}{screen(true, "work-2")}</div>);
  assert.equal(browser.document.querySelectorAll('[id="digging-day-2026-12-18"]').length, 0);
  assert.equal(browser.document.querySelectorAll('[data-work-anchor="digging-day-2026-12-18"]').length, 2);
});

test("학생이 홈·캘린더·과제를 오가면 서버 이동 없이 보던 달과 열린 패널이 남고 다른 탭의 구역은 그 탭을 고른다", async (context) => {
  const { RouteEntry } = await import("@/components/app-shell/tabs/RouteEntry");
  preserveWorkspaceLocation(context);
  installWorkspaceViewport(context, 1200);
  const actorId = "home-student", path = "/dashboard/student", now = new Date();
  const event = { id: "practice", type: "EVENT" as const, subType: "PRACTICE", title: "리듬 연습", date: now, metadata: {},
    space: { studentId: actorId, label: "학생" }, source: { kind: "PORTAL" as const, entity: "CALENDAR_EVENT" as const, label: "포탈" } };
  const page = (search: string, readAt: number) => <RouteEntry key={search} route={{ kind: "page", actorId, pathname: path, search, title: "서버 제목", skeleton: "today", readAt,
    body: <StudentPortalClient initialLocation={resolvePortalLocation("student", Object.fromEntries(new URLSearchParams(search)))} announcements={[]} unifiedItems={[event]} curriculumModules={[]}
      assignments={[]} studentId={actorId} displayName="학생" spaceLabel="학생" externalCalendarConnection={{ connected: false }} referenceTime={now}
      pushNotices={[{ id: "home-notice", body: "레슨 시간 안내", createdAt: now }]} /> }} />;
  let served = page("section=workspace", 1);
  const shell = () => <><navigationProgress.NavigationProgress /><AppSidebar role="student" displayName="학생" ownerId={actorId} canDeleteAccount={false} pendingPage={null}
    workTabsEnabled workDocumentsEnabled workSplitEnabled>{served}</AppSidebar></>;
  browser.history.replaceState(null, "", `${path}?section=workspace`);
  const root = await render(context, shell());
  const surface = () => browser.document.querySelector(".work-tab-screen[data-work-active]");
  const follow = async () => { await act(async () => root.render(shell())); await settle(); };
  const menu = async (label: string) => {
    const link = [...browser.document.querySelectorAll('aside nav a')].find((node) => node.textContent === label);
    assert.ok(link instanceof browser.HTMLElement);
    await act(async () => link.click()); await follow();
  };
  const pushes = routerPushes.length, replacements = routerReplacements.length;
  const chip = surface()?.querySelector(".fc-daygrid-event");
  assert.ok(chip instanceof browser.HTMLElement);
  await act(async () => chip.click()); await settle();
  await press("다음 달"); await follow();
  const month = () => surface()?.querySelector("[data-calendar-title]")?.textContent;
  const [moved, panel, original] = [month(), browser.document.querySelector("aside[data-slide-panel]"), surface()];
  assert.ok(moved && panel);

  await menu("홈");
  assert.equal(surface(), original, "같은 본문을 그대로 쓴다");
  assert.equal(surface()?.getAttribute("aria-label"), "홈");
  assert.match(browser.document.title, /^홈/u);
  assert.ok(panel.closest("[hidden]"));
  const notice = () => surface()?.querySelector('section[aria-label="Stann의 알림"]');
  const confirm = notice()?.querySelector("button");
  assert.ok(confirm);
  await act(async () => confirm.click());
  await menu("과제");
  assert.equal(surface()?.getAttribute("aria-label"), "과제");
  assert.ok(panel.closest("[hidden]"), "과제에는 캘린더 패널이 보이지 않는다");
  await menu("캘린더");
  assert.equal(month(), moved);
  assert.ok(panel.isConnected && !panel.closest("[hidden]"), "열어 둔 패널이 남는다");
  await act(async () => { browser.history.replaceState(null, "", `${path}?section=today`); }); await follow();
  assert.equal(surface()?.getAttribute("aria-label"), "홈", "뒤로 가 주소가 바뀌어도 탭이 따라간다");
  assert.equal(notice(), null, "확인한 알림은 돌아와도 다시 나오지 않는다");
  assert.deepEqual([routerPushes.length, routerReplacements.length], [pushes, replacements]);

  // 옆에 연 과제는 별도 탭이고, 일반 클릭은 그 탭을 고른다.
  await press("과제 옆에 열기");
  const tasks = `${path}?section=workspace&view=assignments`;
  assert.equal(routerPushes.at(-1), tasks);
  browser.history.replaceState(null, "", tasks);
  served = page(new URLSearchParams(tasks.split("?")[1]).toString(), 2); await follow();
  const labels = () => [...browser.document.querySelectorAll(".work-tab-screen:not([hidden])")].map((node) => node.getAttribute("aria-label"));
  assert.deepEqual(labels(), ["홈", "과제"]);
  await menu("홈");
  assert.match(routerReplacements.at(-1) ?? "", /section=today/u);
  assert.equal(original?.isConnected, true);
});

test("보지 않는 칸에서 끝난 분석 제출은 초점과 주소를 두고 열린 제출 상세를 새로 받으며 다시 제출되지 않는다", async (context) => {
  const { RouteEntry } = await import("@/components/app-shell/tabs/RouteEntry");
  const { MixAnalysisWriteForm } = await import("@/components/student-portal/MixAnalysisWriteForm");
  preserveWorkspaceLocation(context);
  installWorkspaceViewport(context, 1200);
  const actorId = "analysis-student", analysis = "/dashboard/student/assignments/analysis/task", detail = "/dashboard/student/assignments/sent", guide = "/community";
  const task = { id: "task", title: "믹스셋 분석", descriptionHtml: "", submissionFormat: "ANALYSIS", dueAt: null, closedAt: null, version: 1, submission: null,
  } as unknown as React.ComponentProps<typeof MixAnalysisWriteForm>["task"];
  const previous = saveTaskSubmission;
  const pending = Promise.withResolvers<Awaited<ReturnType<typeof saveTaskSubmission>>>();
  let submissions = 0;
  saveTaskSubmission = async () => { submissions += 1; return pending.promise; };
  context.after(() => { saveTaskSubmission = previous; });
  let readAt = 0;
  const screen = (path: string) => {
    browser.history.replaceState(null, "", path);
    const title = path === analysis ? "분석 쓰기" : path === detail ? "제출 상세" : "커뮤니티";
    return <><navigationProgress.NavigationProgress /><AppSidebar role="student" displayName="학생" ownerId={actorId} canDeleteAccount={false} pendingPage={null} workTabsEnabled workDocumentsEnabled workSplitEnabled>
      <RouteEntry key={path} route={{ kind: "page", actorId, pathname: path, title, skeleton: "post", readAt: ++readAt,
        body: path === analysis ? <MixAnalysisWriteForm task={task} actorId={actorId} dueLabel="마감 없음" backHref="/dashboard/student" /> : <input aria-label={`${title} 입력`} /> }} />
    </AppSidebar></>;
  };
  const show = async (path: string) => { await act(async () => root.render(screen(path))); await settle(); };
  const root = await render(context, screen(guide));
  const { deferPaneNavigation } = await import("@/components/app-shell/panes/pane-navigation");
  for (const path of [detail, analysis]) {
    await act(async () => { deferPaneNavigation("route", () => {}, undefined, new URL(path, browser.location.href).href, undefined, undefined, undefined, "foreground"); });
    await show(path);
  }
  const form = browser.document.querySelector('form[aria-label="믹스셋 분석 분석 쓰기"]');
  assert.ok(form instanceof browser.HTMLFormElement);
  const link = form.querySelector('input[name="mediaUrl"]');
  assert.ok(link instanceof browser.HTMLInputElement);
  await act(async () => {
    Object.getOwnPropertyDescriptor(browser.HTMLInputElement.prototype, "value")?.set?.call(link, "https://youtu.be/dQw4w9WgXcQ");
    link.dispatchEvent(new browser.Event("input", { bubbles: true }));
  });
  await act(async () => form.requestSubmit()); await settle();
  assert.equal(submissions, 1);
  await show(detail);
  const input = browser.document.querySelector('input[aria-label="제출 상세 입력"]');
  assert.ok(input instanceof browser.HTMLElement);
  await act(async () => input.focus());
  const [refreshes, replacements] = [routerRefreshes, routerReplacements.length];
  await act(async () => pending.resolve({ success: true, id: "sent" })); await settle();
  assert.equal(browser.location.pathname, detail);
  assert.equal(browser.document.activeElement, input);
  assert.equal(routerReplacements.length, replacements);
  assert.equal(routerRefreshes, refreshes + 1, "열려 있던 상세를 새로 받는다");
  assert.equal(form.isConnected, false, "작성 탭은 닫혀 다시 제출할 수 없다");
  assert.equal(browser.document.querySelector('[data-work-select][title="분석 쓰기"]'), null);
});

test("사이드바 게시판 현재 위치는 한 줄에만 있고 접으면 커뮤니티 줄로 옮긴다", async (context) => {
  const { DesktopSidebar } = await import("@/components/app-shell/AppSidebar");
  const { PanelPreferencesProvider } = await import("@/components/app-shell/PanelPreferencesProvider");
  const { BOARDS_FOLD_COOKIE, readPanelPreferences } = await import("@/components/app-shell/panel-preferences");
  preserveWorkspaceLocation(context);
  context.after(() => { browser.document.cookie = `${BOARDS_FOLD_COOKIE}=; Max-Age=0; Path=/`; });
  const channels = Array.from({ length: 7 }, (_, i) => ({ slug: `dj-${i}`, name: `채널 ${i}` }));
  function menu(href: string, collapsed = false) {
    browser.history.replaceState(null, "", href);
    return <PanelPreferencesProvider><DesktopSidebar role="student" channels={channels} collapsed={collapsed}>{null}</DesktopSidebar></PanelPreferencesProvider>;
  }
  const current = () => [...browser.document.querySelectorAll('aside nav a[aria-current="page"]')].map((a) => a.textContent);
  const root = await render(context, menu("/community"));
  assert.deepEqual(current(), ["# 채널 0"]);
  assert.equal(browser.document.querySelector('aside a[href*="category=dj-5"]'), null);
  await press("채널 더 보기");
  assert.equal(browser.document.activeElement?.textContent, "# 채널 5");
  assert.ok(browser.document.querySelector('aside a[href*="category=dj-6"]'));
  await press("커뮤니티 게시판 접기");
  assert.deepEqual(current(), ["커뮤니티"]);
  const toggle = button("커뮤니티 게시판 펼치기");
  assert.equal(toggle.getAttribute("aria-expanded"), "false");
  assert.ok(browser.document.getElementById(toggle.getAttribute("aria-controls")!)?.hasAttribute("hidden"));
  assert.ok(browser.document.cookie.includes(`${BOARDS_FOLD_COOKIE}=1`));
  assert.equal(readPanelPreferences(new Map([[BOARDS_FOLD_COOKIE, { value: "1" }]])).boardsFolded, true);
  await press("커뮤니티 게시판 펼치기");
  for (const [href, label] of [
    ["/community?boardType=GENERAL&category=dj-6", "# 채널 6"],
    ["/community?boardType=ANNOUNCEMENT", "공지"],
    ["/community?boardType=FEEDBACK", "믹스셋"],
    ["/community/surveys", "설문"],
    ["/community/new?boardType=FEEDBACK", "커뮤니티"],
    ["/community/trash", "커뮤니티"],
    ["/community/post-id", "커뮤니티"],
  ] as const) {
    await act(async () => root.render(menu(href)));
    assert.deepEqual(current(), [label], href);
  }
  await act(async () => root.render(menu("/community/surveys?viewAs=student")));
  const before = browser.document.cookie;
  await press("커뮤니티 게시판 접기");
  assert.equal(browser.document.cookie, before);
  await press("커뮤니티 게시판 펼치기");
  await act(async () => root.render(menu("/community/surveys", true)));
  assert.deepEqual(current(), ["커뮤니티"]);
  assert.equal(browser.document.querySelector('aside a[href="/community/surveys"]'), null);
});

test("사이드바 게시판 링크는 열린 작업을 고른 주소로 옮기고 새 소식은 해당 채널에만 표시한다", async (context) => {
  const { CommunityUnreadProvider } = await import("@/components/community/CommunityUnread");
  const { RouteEntry } = await import("@/components/app-shell/tabs/RouteEntry");
  preserveWorkspaceLocation(context);
  const requests = context.mock.method(globalThis, "fetch", async () => Response.json([]));
  const { useTabLocation } = await import("@/components/app-shell/tabs/tab-location");
  function Board() {
    const tab = useTabLocation();
    return <button onClick={() => tab?.updateHref?.("/community?boardType=FEEDBACK", "push")}>본문에서 믹스셋 선택</button>;
  }
  const actorId = "sidebar-admin";
  const pathname = "/community";
  const search = "boardType=ANNOUNCEMENT";
  browser.history.replaceState(null, "", `${pathname}?${search}`);
  await render(context, <CommunityUnreadProvider initial={[
    { postId: "post", boardType: "GENERAL", category: "dj", newPost: 1, newComments: 0 },
  ]}>
    <navigationProgress.NavigationProgress />
    <AppSidebar role="admin" displayName="관리자" ownerId={actorId} canDeleteAccount={false} pendingPage={null}
      workTabsEnabled workDocumentsEnabled channels={[{ slug: "music", name: "음악" }, { slug: "dj", name: "디제잉" }]}>
      <RouteEntry route={{ kind: "page", pathname, search, title: "커뮤니티", actorId, readAt: 1, skeleton: "community", body: <Board /> }} />
    </AppSidebar>
  </CommunityUnreadProvider>);
  const nav = browser.document.querySelector("aside nav")!;
  assert.equal(nav.querySelector('a[aria-current="page"]')?.textContent, "공지");
  await press("본문에서 믹스셋 선택");
  assert.equal(nav.querySelector('a[aria-current="page"]')?.textContent, "믹스셋");
  assert.equal(requests.mock.callCount(), 0, "사이드바가 새 소식을 다시 요청하지 않는다");
  const dot = nav.querySelectorAll('[aria-label="새 소식 있음"]');
  assert.equal(dot.length, 1);
  const link = dot[0]!.closest("a");
  assert.ok(link instanceof browser.HTMLAnchorElement);
  assert.equal(link.textContent, "# 디제잉");
  const href = "/community?boardType=GENERAL&category=dj";
  assert.equal(link.getAttribute("href"), href);
  assert.ok(link.hasAttribute("data-work-launch"));
  assert.ok(nav.querySelector('a[href="/community/surveys"]'));
  assert.ok(nav.querySelector('a[href="/community"] [aria-label="새 글·댓글 1건"]'));
  await act(async () => { link.click(); });
  await settle();
  assert.equal(routerReplacements.at(-1), href);
});
