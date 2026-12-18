import assert from "node:assert/strict";
import { test } from "node:test";
import { act } from "react";
import type { Editor } from "@tiptap/core";
import { createDocumentDraftKey } from "@/lib/form-draft";
import {
  browser, FullEditor, AppSidebar, PanelPreferencesProvider, NoteLessonFrame, routerReplacements,
  routerPushes, settle, render, button, press, escape, bindPortalMocks, portalMocks,
} from "./portal-interaction-fixture";

let { saveInstructorMemoMock } = portalMocks;
bindPortalMocks({
  saveInstructorMemoMock: { get: () => saveInstructorMemoMock, set: (value) => { saveInstructorMemoMock = value; } },
});

test("좁은 화면의 상단 막대에서 주 노트로 돌아오고 다른 경로에는 지난 노트의 안내가 남지 않는다", async (context) => {
  const { NoteReferenceButton } = await import("@/components/notes/NoteReferencePicker");
  browser.happyDOM.setURL("https://portal.test/dashboard/admin/students/qa-student/notes/new");
  const shell = (groupId: string | null, notes = true) => (
    <AppSidebar role="admin" displayName="Stann" ownerId="admin-1" canDeleteAccount={false} pendingPage={null}>
      {notes ? <NoteReferenceButton
        source={{ kind: "new", studentId: "qa-student", groupId }}
        scopeKey={groupId ?? "personal"}
      /> : <div>업무함 본문</div>}
    </AppSidebar>
  );
  const root = await render(context, shell(null));
  const heading = () => browser.document.getElementById("note-reference-heading");
  const primary = () => browser.document.querySelector(".pane-primary");
  await press("옆에 열기");
  assert.ok(primary()?.hasAttribute("inert"));
  assert.equal(browser.document.activeElement, heading());
  const topBarReturn = browser.document.querySelector("header button");
  assert.ok(topBarReturn instanceof browser.HTMLButtonElement);
  assert.equal(topBarReturn.textContent?.trim(), "편집 노트 보기");
  await act(async () => topBarReturn.click());
  assert.equal(primary()?.hasAttribute("inert"), false);
  assert.equal(browser.document.activeElement?.textContent?.trim(), "옆 노트 보기");
  assert.equal(browser.document.activeElement?.getAttribute("aria-expanded"), "false");

  await press("옆 노트 보기");
  await act(async () => root.render(shell("qa-group")));
  assert.match(browser.document.body.textContent ?? "", /노트의 저장 위치가 바뀌어 지난 노트를 닫았습니다/u);
  browser.happyDOM.setURL("https://portal.test/dashboard/admin?section=work");
  await act(async () => root.render(shell(null, false)));
  assert.doesNotMatch(browser.document.body.textContent ?? "", /노트의 저장 위치가 바뀌어 지난 노트를 닫았습니다/u);
});

test("옆 날짜 메모의 저장을 먼저 시도하고 날짜·앱 이동은 취소할 수 있다", async (context) => {
  const { NoteDateMemoButton } = await import("@/components/notes/NoteDateMemoButton");
  const { useProgressRouter } = await import("@/components/app-shell/NavigationProgress");
  browser.happyDOM.setURL("https://portal.test/dashboard/notes/qa-side");
  const previousSave = saveInstructorMemoMock;
  let release: (() => void) | undefined;
  let called = 0;
  saveInstructorMemoMock = async (_scope, payload) => {
    called += 1;
    await new Promise<void>((resolve) => { release = resolve; });
    return { ok: true, memo: { memoId: "side", contentHtml: payload.contentHtml, version: 1, updatedAt: new Date() } };
  };
  context.after(() => { saveInstructorMemoMock = previousSave; release?.(); });
  function MoveButton() {
    const router = useProgressRouter();
    return <button type="button" onClick={() => router.replace("/dashboard/admin/notes")}>다른 화면으로</button>;
  }
  await render(context, <AppSidebar role="admin" displayName="Stann" ownerId="qa-side-admin" canDeleteAccount={false} pendingPage={null}>
    <input aria-label="주 노트 입력" defaultValue="유지할 입력" />
    <MoveButton />
    <NoteDateMemoButton studentId="side-student" noteId="qa-side" config={{
      groupId: null, defaultDate: "2026-12-17", legacyMemo: null, members: [{ studentId: "side-student", name: "메모 학생" }],
    }} />
  </AppSidebar>);
  const noteInput = browser.document.querySelector('input[aria-label="주 노트 입력"]');
  await press("날짜 메모 옆에 열기");
  const section = browser.document.getElementById("note-reference-pane");
  const editor = section?.querySelector(".ProseMirror") as (HTMLElement & { editor?: Editor }) | null;
  assert.ok(editor?.editor);
  await act(async () => {
    editor.editor!.commands.setContent("<p>보조 칸 저장 대기</p>", { emitUpdate: true });
  });
  await press("다음 날");
  assert.equal(called, 1, "날짜를 바꾸기 전에 현재 편집기의 저장을 먼저 시도한다");
  assert.match(browser.document.querySelector('[role="dialog"]')?.textContent ?? "", /저장 중인 작업/u);
  assert.equal(browser.document.activeElement?.textContent, "취소");
  await press("취소");
  assert.equal(section?.querySelector("time")?.getAttribute("datetime"), "2026-12-17");

  const before = routerReplacements.length;
  await press("편집 노트 보기");
  await press("다른 화면으로");
  assert.equal(routerReplacements.length, before);
  assert.equal(called, 1, "저장 중에는 동일 요청을 다시 보내지 않는다");
  assert.strictEqual(browser.document.querySelector('input[aria-label="주 노트 입력"]'), noteInput);
  await act(async () => { release?.(); });
  await press("저장하고 이동");
  assert.deepEqual(routerReplacements.slice(before), ["/dashboard/admin/notes"]);
  assert.equal(browser.document.querySelector('[role="dialog"]'), null);
});

test("같은 날짜를 옆에 열어도 수업 도구의 메모 묶음과 학생 전체 탭을 열 수 있다", async (context) => {
  const { NoteDateMemoButton } = await import("@/components/notes/NoteDateMemoButton");
  browser.happyDOM.setURL("https://portal.test/dashboard/notes/memo-bundle");
  const memo = {
    groupId: null,
    initialHead: { date: "2026-12-17", createdAt: new Date("2026-12-17T00:00:00Z"), version: 1, groupId: null },
    legacyMemo: null, members: [{ studentId: "bundle-student", name: "메모 학생" }],
  };
  await render(context, <AppSidebar role="admin" displayName="Stann" ownerId="bundle-admin" canDeleteAccount={false} pendingPage={null}>
    <NoteLessonFrame noteId="memo-bundle" actorId="bundle-admin" instructor={{ studentId: "bundle-student", memo }}>
      {(toolsButton) => <div>
        {toolsButton("sm")}
        <NoteDateMemoButton config={memo} noteId="memo-bundle" studentId="bundle-student" />
      </div>}
    </NoteLessonFrame>
  </AppSidebar>);
  await press("날짜 메모 옆에 열기");
  const side = browser.document.getElementById("note-reference-pane");
  const originalEditor = side?.querySelector(".ProseMirror");
  assert.ok(originalEditor);
  await press("편집 노트 보기");
  await press("수업 도구");
  const toolMemo = [...browser.document.querySelectorAll("aside button")].find((item) => item.textContent?.includes("비공개 메모"));
  assert.ok(toolMemo instanceof browser.HTMLButtonElement);
  const openBundle = async () => {
    await act(async () => toolMemo.click());
    await settle();
    assert.equal(toolMemo.getAttribute("aria-expanded"), "true");
  };
  await openBundle();
  const bundle = browser.document.getElementById(toolMemo.getAttribute("aria-controls")!);
  assert.equal(bundle?.querySelector(".ProseMirror"), null);
  assert.match(bundle?.textContent ?? "", /편집 중인 곳으로/u);
  await press("편집 중인 곳으로");
  assert.equal(side?.hasAttribute("hidden"), false);
  assert.strictEqual(side?.querySelector(".ProseMirror"), originalEditor);
  await press("편집 노트 보기");
  await press("수업 도구");
  await press("학생 전체");
  assert.ok(bundle?.querySelector(".ProseMirror"));
  await act(async () => toolMemo.click());
  await settle();
  await openBundle();
  assert.equal(bundle?.querySelector('button[aria-pressed="true"]')?.textContent, "학생 전체");
  assert.strictEqual(side?.querySelector(".ProseMirror"), originalEditor);
});

test("충돌한 옆 메모는 닫기와 교체 전에 취소할 수 있고 초안을 보관한 뒤 이동한다", async (context) => {
  const { NoteDateMemoButton } = await import("@/components/notes/NoteDateMemoButton");
  const { NoteReferenceButton } = await import("@/components/notes/NoteReferencePicker");
  const draftKey = createDocumentDraftKey("instructor-memo", "conflict-admin", "date:conflict-student:2026-12-17");
  browser.happyDOM.setURL("https://portal.test/dashboard/notes/conflict-side");
  const previousSave = saveInstructorMemoMock;
  saveInstructorMemoMock = async () => ({
    ok: false, error: "충돌", conflict: { memoId: "side", contentHtml: "<p>다른 기기</p>", version: 1, updatedAt: null },
  });
  context.after(() => { saveInstructorMemoMock = previousSave; });
  await render(context, <AppSidebar role="admin" displayName="Stann" ownerId="conflict-admin" canDeleteAccount={false} pendingPage={null}>
    <NoteReferenceButton source={{ kind: "note", noteId: "conflict-side" }} scopeKey="conflict-side" />
    <NoteDateMemoButton studentId="conflict-student" noteId="conflict-side" config={{
      groupId: null, defaultDate: "2026-12-17", legacyMemo: null, members: [{ studentId: "conflict-student", name: "메모 학생" }],
    }} />
  </AppSidebar>);
  await press("날짜 메모 옆에 열기");
  const editor = browser.document.querySelector("#note-reference-pane .ProseMirror") as (HTMLElement & { editor?: Editor }) | null;
  assert.ok(editor?.editor);
  await act(async () => { editor.editor!.commands.setContent("<p>내 초안 그대로</p>", { emitUpdate: true }); });
  const beforeUnload = new browser.Event("beforeunload", { cancelable: true });
  await act(async () => browser.dispatchEvent(beforeUnload));
  assert.equal(beforeUnload.defaultPrevented, true);
  await press("날짜 메모 닫기");
  assert.equal(browser.document.activeElement?.textContent, "취소");
  await press("취소");
  assert.strictEqual(browser.document.querySelector("#note-reference-pane .ProseMirror"), editor);
  await press("편집 노트 보기");
  await press("옆에 열기");
  await press("저장하고 이동");
  assert.match(browser.document.querySelector('[role="dialog"]')?.textContent ?? "", /이 기기에 초안을 남기고/u);

  const storage = browser.localStorage;
  const raw = Object.getOwnPropertyDescriptor(browser, "localStorage");
  Object.defineProperty(browser, "localStorage", { configurable: true, get: () => { throw new Error("storage blocked"); } });
  try {
    await press("저장하지 않고 이동");
    assert.match(browser.document.querySelector('[role="dialog"]')?.textContent ?? "", /초안을 보관하지 못했습니다/u);
    assert.strictEqual(browser.document.querySelector("#note-reference-pane .ProseMirror"), editor);
  } finally {
    if (raw) Object.defineProperty(browser, "localStorage", raw);
    else Reflect.deleteProperty(browser, "localStorage");
  }
  await press("저장하지 않고 이동");
  assert.equal(browser.document.querySelector('[role="dialog"]'), null);
  assert.equal(browser.document.querySelector("#note-reference-pane .ProseMirror"), null);
  assert.match(storage.getItem(draftKey) ?? "", /내 초안 그대로/u);
  assert.equal(browser.document.querySelector("#note-reference-heading")?.textContent?.trim(), "지난 노트");
});

test("링크 확인 중 알림을 보관하고 Navigation API 없는 뒤로에서 실제 출발 노트로 돌려보낸다", async (context) => {
  const { NoteDateMemoButton } = await import("@/components/notes/NoteDateMemoButton");
  const { NavigationProgress } = await import("@/components/app-shell/NavigationProgress");
  const { ServiceWorkerNavigation } = await import("@/components/push/ServiceWorkerNavigation");
  const { useLogoutSubmit } = await import("@/components/auth/useLogoutSubmit");
  const worker = new browser.EventTarget();
  const priorWorker = Object.getOwnPropertyDescriptor(browser.navigator, "serviceWorker");
  Object.defineProperty(browser.navigator, "serviceWorker", { configurable: true, value: worker });
  const previousSave = saveInstructorMemoMock;
  let finishSave: (() => void) | undefined;
  saveInstructorMemoMock = async (_scope, input) => {
    await new Promise<void>((resolve) => { finishSave = resolve; });
    return { ok: true, memo: { memoId: "side-nav", contentHtml: input.contentHtml, version: 1, updatedAt: null } };
  };
  context.after(() => {
    finishSave?.();
    saveInstructorMemoMock = previousSave;
    if (priorWorker) Object.defineProperty(browser.navigator, "serviceWorker", priorWorker);
    else Reflect.deleteProperty(browser.navigator, "serviceWorker");
  });
  browser.happyDOM.setURL("https://portal.test/dashboard/admin");
  let linksFollowed = 0;
  function LogoutProbe() {
    const logout = useLogoutSubmit("navigation-admin");
    return <button type="button" onClick={logout.start}>이 계정 로그아웃</button>;
  }
  const view = (showNote: boolean) => <>
    <NavigationProgress />
    <ServiceWorkerNavigation />
    <AppSidebar role="admin" displayName="Stann" ownerId="navigation-admin" canDeleteAccount={false} pendingPage={null}>
      <a href="/dashboard/admin/notes" data-review-link onClick={(event) => { event.preventDefault(); linksFollowed += 1; }}>노트 목록 링크</a>
      <LogoutProbe />
      {showNote ? <NoteDateMemoButton studentId="navigation-student" noteId="review-navigation" config={{
        groupId: null, defaultDate: "2026-12-17", legacyMemo: null, members: [{ studentId: "navigation-student", name: "메모 학생" }],
      }} /> : null}
    </AppSidebar>
  </>;
  const root = await render(context, view(false));
  browser.happyDOM.setURL("https://portal.test/dashboard/notes/review-navigation");
  await act(async () => root.render(view(true)));
  await press("날짜 메모 옆에 열기");
  const menuEditor = browser.document.querySelector("#note-reference-pane .ProseMirror") as (HTMLElement & { editor?: Editor }) | null;
  assert.ok(menuEditor?.editor);
  await act(async () => { menuEditor.editor!.commands.setContent("<p>보존할 옆 메모</p>", { emitUpdate: true }); });
  await press("편집 노트 보기");
  const link = browser.document.querySelector("[data-review-link]");
  assert.ok(link instanceof browser.HTMLAnchorElement);
  await act(async () => link.click());
  assert.equal(linksFollowed, 0, "링크의 실제 클릭 핸들러보다 앞에서 보류한다");
  assert.ok(browser.document.querySelector('[role="dialog"]'));

  let acknowledgement: unknown;
  const message = new browser.MessageEvent("message", { data: { type: "portal:navigate", url: "/dashboard/admin/notes" } });
  Object.defineProperty(message, "ports", { value: [{ postMessage: (value: unknown) => { acknowledgement = value; } }] });
  await act(async () => worker.dispatchEvent(message));
  assert.equal(acknowledgement, "navigated");
  const before = routerPushes.length;
  await press("취소");
  assert.equal(routerPushes.length, before, "알림 이동은 확인하던 링크를 취소해도 몰래 실행하지 않는다");
  assert.ok(button("알림 화면 열기"));
  await press("알림 화면 열기");
  assert.ok(browser.document.querySelector('[role="dialog"]'));
  assert.equal(routerPushes.length, before);
  await press("취소");

  await press("이 계정 로그아웃");
  assert.ok(button("저장하고 로그아웃"));
  await press("취소");

  browser.happyDOM.setURL("https://portal.test/dashboard/admin");
  // The app can render the traversal destination before the browser emits popstate.
  await act(async () => root.render(view(false)));
  const back = new browser.PopStateEvent("popstate");
  Object.defineProperty(back, "isTrusted", { value: true });
  await act(async () => browser.dispatchEvent(back));
  assert.strictEqual(browser.document.querySelector("#note-reference-pane .ProseMirror"), menuEditor);
  await press("메모 작업으로 돌아가기");
  assert.deepEqual(routerPushes.slice(before), ["https://portal.test/dashboard/notes/review-navigation"]);

  browser.happyDOM.setURL("https://portal.test/dashboard/notes/review-navigation");
  await act(async () => root.render(view(true)));
  await act(async () => link.click());
  assert.equal(linksFollowed, 0);
  await act(async () => { finishSave?.(); });
  await press("저장하고 이동");
  assert.equal(linksFollowed, 1, "승인한 링크를 한 번만 재실행한다");
});

test("두 칸 구분기의 방향키와 Home·End는 실제 접근성 값을 바꾼다", async (context) => {
  const { NoteReferenceButton } = await import("@/components/notes/NoteReferencePicker");
  const previous = globalThis.ResizeObserver;
  globalThis.ResizeObserver = class {
    constructor(private readonly notify: () => void) {}
    observe(target: HTMLElement) {
      if (!target.matches(".pane-breakpoint")) return;
      target.style.display = "block";
      Object.defineProperty(target.closest(".app-content"), "clientWidth", { configurable: true, value: 1040 });
      this.notify();
    }
    disconnect() {}
    unobserve() {}
  } as unknown as typeof ResizeObserver;
  context.after(() => { globalThis.ResizeObserver = previous; });
  await render(context, <AppSidebar role="admin" displayName="Stann" ownerId="divider-admin" canDeleteAccount={false} pendingPage={null}>
    <NoteReferenceButton source={{ kind: "note", noteId: "separator-note" }} scopeKey="separator-note" />
  </AppSidebar>);
  await press("옆에 열기");
  const separator = browser.document.querySelector('[role="separator"]');
  assert.ok(separator instanceof browser.HTMLElement);
  const keyboard = (key: string) => act(async () => { separator.dispatchEvent(new browser.KeyboardEvent("keydown", { key, bubbles: true, cancelable: true })); });
  const ratio = () => Number(separator.getAttribute("aria-valuenow"));
  await keyboard("Home");
  const minimum = ratio();
  assert.equal(minimum, Number(separator.getAttribute("aria-valuemin")));
  await keyboard("ArrowRight");
  assert.ok(ratio() > minimum);
  await keyboard("ArrowLeft");
  assert.equal(ratio(), minimum);
  await keyboard("End");
  assert.equal(ratio(), Number(separator.getAttribute("aria-valuemax")));
});

test("왼쪽 아이콘 레일 접기: 같은 버튼으로 초점을 유지하며 전환하고, 툴팁(Esc)·업무 건수·가이드 숨김·모바일 서랍 분리를 지킨다", async (context) => {
  browser.happyDOM.setURL("https://portal.test/dashboard/admin?section=work");
  browser.document.cookie = "portal-nav-rail=; Max-Age=0; Path=/";
  const adminRoot = await render(context, (
    <PanelPreferencesProvider initial={{ navRail: false, toolsFolded: false }}>
      <AppSidebar
        role="admin"
        displayName="Stann"
        ownerId="admin-1"
        canDeleteAccount={false}
        workCount={3}
        pendingPage={<div>loading</div>}
      >
        <div>본문</div>
      </AppSidebar>
    </PanelPreferencesProvider>
  ));

  const aside = browser.document.querySelector('aside[aria-label="사이드바"]');
  assert.ok(aside instanceof browser.HTMLElement);
  assert.equal(aside.getAttribute("data-nav-rail"), "expanded");

  const toggle = aside.querySelector('[data-panel-toggle="left"]');
  assert.ok(toggle instanceof browser.HTMLButtonElement);
  assert.equal(toggle.getAttribute("aria-label"), "메뉴 접기");
  assert.equal(toggle.getAttribute("aria-expanded"), "true");
  const navId = toggle.getAttribute("aria-controls");
  assert.ok(navId && aside.querySelector("nav")?.id === navId, "aria-controls가 주요 메뉴 nav를 가리킨다");

  // 접기 전환 후 같은 버튼 DOM 요소와 초점이 유지된다.
  await act(async () => {
    toggle.focus();
    toggle.click();
  });
  await settle();
  assert.equal(aside.querySelector('[data-panel-toggle="left"]'), toggle, "전환 뒤에도 같은 button 요소");
  assert.equal(browser.document.activeElement, toggle, "전환 뒤에도 같은 초점 유지");
  assert.equal(aside.getAttribute("data-nav-rail"), "collapsed");
  assert.equal(toggle.getAttribute("aria-label"), "메뉴 펼치기");
  assert.equal(toggle.getAttribute("aria-expanded"), "false");
  assert.match(browser.document.cookie, /portal-nav-rail=1/u);

  // 레일 상태에서 로고·만들기 +·메뉴 링크(sr-only·활성·업무 건수)·계정이 모두 44×44로 유지된다.
  const createTrigger = aside.querySelector("[data-create-menu-trigger]");
  assert.ok(createTrigger?.className.includes("size-11"));
  const activeLink = aside.querySelector('a[aria-current="page"]');
  assert.ok(activeLink instanceof browser.HTMLAnchorElement);
  assert.ok(activeLink.className.includes("size-11"));
  assert.match(activeLink.querySelector("span.sr-only")?.textContent ?? "", /업무함/u);
  const badge = activeLink.querySelector('[role="img"]');
  assert.equal(badge?.textContent, "3");
  assert.match(badge?.getAttribute("aria-label") ?? "", /3/u);
  const accountBtn = aside.querySelector('button[aria-label="계정 메뉴"]');
  assert.ok(accountBtn?.className.includes("size-11"));

  // 레일 항목 focus 시 툴팁이 뜨고 Esc로 닫힌다.
  await act(async () => { activeLink.focus(); });
  await settle();
  assert.match(browser.document.querySelector('[role="tooltip"][data-rail-tooltip]')?.textContent ?? "", /업무함/u);
  await escape();
  assert.equal(browser.document.querySelector('[role="tooltip"][data-rail-tooltip]'), null, "Esc로 툴팁 닫힘");

  // 모바일 서랍 열기/닫기가 데스크톱 레일 선호를 바꾸지 않는다.
  const mobileMenuOpen = browser.document.querySelector('button[aria-label="메뉴 열기"]');
  assert.ok(mobileMenuOpen instanceof browser.HTMLButtonElement);
  await act(async () => { mobileMenuOpen.click(); });
  await settle();
  const mobileMenuClose = browser.document.querySelector('button[aria-label="메뉴 닫기"]');
  assert.ok(mobileMenuClose instanceof browser.HTMLButtonElement);
  await act(async () => { mobileMenuClose.click(); });
  await settle();
  assert.equal(aside.getAttribute("data-nav-rail"), "collapsed", "서랍 닫기가 데스크톱 선호를 바꾸지 않는다");
  assert.match(browser.document.cookie, /portal-nav-rail=1/u);

  // 학생 가이드 비공개는 레일에서도 유지된다.
  await act(async () => adminRoot.unmount());
  await settle();
  await render(context, (
    <PanelPreferencesProvider initial={{ navRail: true, toolsFolded: false }}>
      <AppSidebar
        role="student"
        displayName="민지"
        ownerId="student-1"
        canDeleteAccount={false}
        guideHidden
        pendingPage={<div>loading</div>}
      >
        <div>학생 본문</div>
      </AppSidebar>
    </PanelPreferencesProvider>
  ));
  assert.equal(browser.document.querySelector('aside a[href="/dashboard/guide"]'), null, "가이드 비공개 유지");
});

test("오른쪽 수업 도구 접기: 언마운트 없이 hidden/inert 전환·초점/스크롤/타이머/탭/메모 실패 상태 유지·닫힌 메모 시점 삽입 차단·서랍 분리", async (context) => {
  browser.document.cookie = "portal-tools-fold=; Max-Age=0; Path=/";
  browser.localStorage.clear();

  // matchMedia 제어(xl 이상 ↔ xl 미만)
  const originalMatchMedia = browser.matchMedia;
  let xlMatches = true;
  const mediaListeners = new Set<() => void>();
  browser.matchMedia = ((query: string) => ({
    matches: query.includes("80rem") ? xlMatches : false,
    media: query,
    onchange: null,
    addEventListener: (_type: string, listener: () => void) => { mediaListeners.add(listener); },
    removeEventListener: (_type: string, listener: () => void) => { mediaListeners.delete(listener); },
    addListener: () => {},
    removeListener: () => {},
    dispatchEvent: () => true,
  })) as unknown as typeof browser.matchMedia;
  const setXl = async (next: boolean) => {
    xlMatches = next;
    await act(async () => { for (const listener of mediaListeners) listener(); });
    await settle();
  };
  const previousSaveMemo = saveInstructorMemoMock;
  saveInstructorMemoMock = async () => ({ ok: false, error: "저장 실패 테스트" });
  context.after(() => {
    browser.matchMedia = originalMatchMedia;
    saveInstructorMemoMock = previousSaveMemo;
  });

  await render(context, (
    <PanelPreferencesProvider initial={{ navRail: false, toolsFolded: false }}>
      <NoteLessonFrame
        noteId="note-fold-1"
        actorId="admin-1"
        instructor={{
          studentId: "student-1",
          memo: {
            groupId: null,
            members: [{ studentId: "student-1", name: "김학생" }],
            initialHead: { date: "2026-12-17", createdAt: new Date("2026-12-17T00:00:00Z"), version: 1, groupId: null },
            legacyMemo: null,
          },
        }}
      >
        {(toolsButton) => (
          <div>
            <div>{toolsButton("sm")}</div>
            <div data-lesson-target="note">
              <FullEditor initialContent="<p>공유 본문</p>" onChange={() => {}} ariaLabel="노트 본문" toolbar="none" />
            </div>
          </div>
        )}
      </NoteLessonFrame>
    </PanelPreferencesProvider>
  ));

  const aside = browser.document.querySelector('aside[data-tools-fold]');
  assert.ok(aside instanceof browser.HTMLElement);
  const headerToggle = browser.document.querySelector('[data-lesson-tools-toggle]');
  assert.ok(headerToggle instanceof browser.HTMLButtonElement);
  assert.equal(headerToggle.getAttribute("aria-expanded"), "true");
  assert.equal(headerToggle.getAttribute("aria-controls"), aside.id);
  assert.equal(aside.hidden, false);

  const clickContaining = async (needle: string) => {
    const found = [...aside.querySelectorAll("button")].find((el) => el.textContent?.includes(needle));
    assert.ok(found instanceof browser.HTMLButtonElement, `button containing: ${needle}`);
    await act(async () => { found.click(); });
    await settle();
  };

  // 타이머 시작 + 구간 시작점 + 비공개 메모 열기·학생 전체 범위 선택·편집
  await clickContaining("믹스 타이머");
  await clickContaining("믹스 시작");
  await clickContaining("구간 찍기");
  await clickContaining("비공개 메모");
  await act(async () => { await new Promise((resolve) => setTimeout(resolve, 40)); });
  await settle();
  const studentScopeBtn = [...aside.querySelectorAll("button")].find((el) => el.textContent === "학생 전체");
  assert.ok(studentScopeBtn instanceof browser.HTMLButtonElement, "학생 전체 메모 버튼");
  await act(async () => { studentScopeBtn.click(); });
  await act(async () => { await new Promise((resolve) => setTimeout(resolve, 40)); });
  await settle();

  // 학생 메모에 비밀 내용 입력(200ms 편집기 반영 + 1.5s 자동 저장 뒤 저장 실패 예정)
  const memoPm = aside.querySelector('[data-lesson-target="memo"] .ProseMirror') as (HTMLElement & { editor?: Editor }) | null;
  assert.ok(memoPm?.editor, "메모 편집기 마운트");
  await act(async () => {
    memoPm.focus();
    memoPm.dispatchEvent(new browser.FocusEvent("focusin", { bubbles: true }) as unknown as Event);
    memoPm.editor!.commands.setContent("<p>비밀 메모 원문</p>", { emitUpdate: true });
  });
  await act(async () => { await new Promise((resolve) => setTimeout(resolve, 260)); });
  await settle();

  // 내부 입력에 초점 + 스크롤 위치 기록 후 패널 안 '수업 도구 접기' 클릭
  const nextTitleInput = aside.querySelector('input[placeholder="비워도 됩니다"]');
  assert.ok(nextTitleInput instanceof browser.HTMLInputElement);
  aside.scrollTop = 140;
  await act(async () => {
    aside.dispatchEvent(new browser.Event("scroll"));
    nextTitleInput.focus();
  });
  const foldBtn = aside.querySelector('button[aria-label="수업 도구 접기"]');
  assert.ok(foldBtn instanceof browser.HTMLButtonElement);
  await act(async () => { foldBtn.click(); });
  await settle();

  // 접힌 상태: 동일 aside DOM 유지, hidden/inert, xl:flex 없음, 쿠키 저장, 초점은 머리줄 키로 복귀
  assert.equal(browser.document.querySelector('aside[data-tools-fold]'), aside, "언마운트 금지: 같은 aside DOM");
  assert.equal(aside.hidden, true);
  assert.equal(aside.hasAttribute("inert"), true);
  assert.doesNotMatch(aside.className, /\bxl:flex\b/u, "xl:flex가 hidden을 덮지 않는다");
  assert.equal(headerToggle.getAttribute("aria-expanded"), "false");
  assert.equal(browser.document.activeElement, headerToggle, "접기 전 내부 초점은 열기 키로");
  assert.match(browser.document.cookie, /portal-tools-fold=1/u);
  assert.equal(browser.document.querySelector('[data-lesson-tools-status="timer"]')?.textContent, "타이머 실행 중");

  // 접힌 상태에서 메모 자동 저장이 실패하면 머리줄 키 옆에 '메모 저장 실패'만 표시(비밀 내용 비노출)
  await act(async () => { await new Promise((resolve) => setTimeout(resolve, 1800)); });
  await settle();
  const statusContainer = headerToggle.parentElement!;
  assert.match(statusContainer.textContent ?? "", /타이머 실행 중/u);
  assert.match(statusContainer.textContent ?? "", /메모 저장 실패/u);
  assert.doesNotMatch(statusContainer.textContent ?? "", /비밀 메모 원문/u, "비밀 내용은 머리줄에 노출하지 않는다");

  // 닫힌 메모가 마지막 대상일 때 Alt+T를 눌러도 닫힌 메모나 공유 노트에 시점을 넣지 않는다.
  const notePm = browser.document.querySelector('[data-lesson-target="note"] .ProseMirror') as (HTMLElement & { editor?: Editor }) | null;
  assert.ok(notePm?.editor);
  const memoBefore = memoPm.editor!.getText();
  const noteBefore = notePm.editor!.getText();
  await act(async () => {
    headerToggle.dispatchEvent(new browser.KeyboardEvent("keydown", { code: "KeyT", altKey: true, bubbles: true, cancelable: true }));
  });
  await settle();
  assert.equal(memoPm.editor!.getText(), memoBefore, "닫힌 메모로 시점 삽입 금지");
  assert.equal(notePm.editor!.getText(), noteBefore, "공유 노트로 잘못 fallback하지 않는다");

  // 다시 열기: 같은 aside·편집기·스크롤·타이머·구간·탭·마지막 초점 복원
  await act(async () => { headerToggle.click(); });
  await settle();
  assert.equal(browser.document.querySelector('aside[data-tools-fold]'), aside);
  assert.equal(aside.hidden, false);
  assert.equal(aside.hasAttribute("inert"), false);
  assert.equal(aside.scrollTop, 140, "스크롤 위치 복원");
  assert.equal(browser.document.activeElement, nextTitleInput, "다시 열 때 마지막 유효한 조작으로 초점 복귀");
  assert.equal([...aside.querySelectorAll("button")].find((el) => el.textContent === "학생 전체")?.getAttribute("aria-pressed"), "true", "메모 범위 선택 유지");
  assert.match(aside.textContent ?? "", /구간 끝/u, "구간 시작점 유지");
  assert.match(aside.textContent ?? "", /일시정지/u, "타이머 계속 실행");

  // 중간·좁은 화면(< xl) 서랍 열기/닫기(Esc)는 데스크톱 쿠키 선호를 바꾸지 않고 배경을 차단한다.
  await setXl(false);
  assert.equal(aside.hidden, true, "좁은 화면 진입 시 서랍은 닫힘");
  assert.match(browser.document.cookie, /portal-tools-fold=0/u);
  await act(async () => { headerToggle.click(); });
  await settle();
  assert.equal(aside.hidden, false);
  assert.ok(browser.document.querySelector('[data-lesson-drawer-backdrop]'), "서랍 배경 가림막");
  const noteColumn = browser.document.querySelector('[data-lesson-target="note"]')?.closest('[inert]');
  assert.ok(noteColumn, "서랍 열림 중 배경 입력 차단");
  await act(async () => {
    aside.dispatchEvent(new browser.KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true }));
  });
  await settle();
  assert.equal(aside.hidden, true, "Esc로 서랍 닫힘");
  assert.equal(browser.document.activeElement, headerToggle, "서랍 닫기 후 열기 키로 초점 복귀");
  assert.match(browser.document.cookie, /portal-tools-fold=0/u, "서랍 닫기가 데스크톱 쿠키를 바꾸지 않는다");

  // 하단 라이브 막대 '빠른 도구 접기' — 막대가 숨겨지고 초점은 머리줄 수업 도구 버튼으로 복귀한다.
  const foldBar = browser.document.querySelector('button[aria-label="빠른 도구 접기"]');
  assert.ok(foldBar instanceof browser.HTMLButtonElement);
  await act(async () => {
    foldBar.focus();
    foldBar.click();
  });
  await settle();
  assert.match(browser.document.querySelector(".lesson-live-bar")?.className ?? "", /\bhidden\b/u);
  assert.equal(browser.document.activeElement, headerToggle, "빠른 도구 접기 후 머리줄 수업 도구 버튼으로 초점 복귀");
});

test("비밀 메모에서 시작한 구간은 접기·공유 노트 초점 이동·다른 메모 탭 전환 뒤에도 공유 본문이나 다른 메모로 넘어가지 않는다", async (context) => {
  browser.document.cookie = "portal-tools-fold=; Max-Age=0; Path=/";
  browser.localStorage.clear();

  const originalMatchMedia = browser.matchMedia;
  browser.matchMedia = ((query: string) => ({
    matches: query.includes("80rem"),
    media: query,
    onchange: null,
    addEventListener: () => {},
    removeEventListener: () => {},
    addListener: () => {},
    removeListener: () => {},
    dispatchEvent: () => true,
  })) as unknown as typeof browser.matchMedia;
  context.after(() => {
    browser.matchMedia = originalMatchMedia;
  });

  await render(context, (
    <PanelPreferencesProvider initial={{ navRail: false, toolsFolded: false }}>
      <NoteLessonFrame
        noteId="note-range-privacy-1"
        actorId="admin-1"
        instructor={{
          studentId: "student-1",
          memo: {
            groupId: null,
            members: [{ studentId: "student-1", name: "김학생" }],
            initialHead: { date: "2026-12-17", createdAt: new Date("2026-12-17T00:00:00Z"), version: 1, groupId: null },
            legacyMemo: null,
          },
        }}
      >
        {(toolsButton) => (
          <div>
            <div>{toolsButton("sm")}</div>
            <div data-lesson-target="note">
              <FullEditor initialContent="<p>공유 본문</p>" onChange={() => {}} ariaLabel="노트 본문" toolbar="none" />
            </div>
          </div>
        )}
      </NoteLessonFrame>
    </PanelPreferencesProvider>
  ));

  const aside = browser.document.querySelector("aside[data-tools-fold]");
  assert.ok(aside instanceof browser.HTMLElement);
  const headerToggle = browser.document.querySelector("[data-lesson-tools-toggle]");
  assert.ok(headerToggle instanceof browser.HTMLButtonElement);
  const notePm = browser.document.querySelector('[data-lesson-target="note"] .ProseMirror') as (HTMLElement & { editor?: Editor }) | null;
  assert.ok(notePm?.editor);

  const clickContaining = async (needle: string) => {
    const found = [...aside.querySelectorAll("button")].find((el) => el.textContent?.includes(needle));
    assert.ok(found instanceof browser.HTMLButtonElement, `button containing: ${needle}`);
    await act(async () => { found.click(); });
    await settle();
  };

  // 타이머·메모 열고 '학생 전체' 범위 편집기에 초점 둔 뒤 Alt+R로 구간 시작
  await clickContaining("믹스 타이머");
  await clickContaining("비공개 메모");
  await act(async () => { await new Promise((resolve) => setTimeout(resolve, 40)); });
  await settle();
  const studentScopeBtn = [...aside.querySelectorAll("button")].find((el) => el.textContent === "학생 전체");
  const dateScopeBtn = [...aside.querySelectorAll("button")].find((el) => el.textContent === "날짜별");
  assert.ok(studentScopeBtn instanceof browser.HTMLButtonElement);
  assert.ok(dateScopeBtn instanceof browser.HTMLButtonElement);
  await act(async () => { studentScopeBtn.click(); });
  await act(async () => { await new Promise((resolve) => setTimeout(resolve, 40)); });
  await settle();

  const studentMemoPm = aside.querySelector('[data-lesson-target="memo"] .ProseMirror') as (HTMLElement & { editor?: Editor }) | null;
  assert.ok(studentMemoPm?.editor);
  await act(async () => {
    studentMemoPm.focus();
    studentMemoPm.dispatchEvent(new browser.FocusEvent("focusin", { bubbles: true }) as unknown as Event);
  });
  await settle();
  await act(async () => {
    studentMemoPm.dispatchEvent(new browser.KeyboardEvent("keydown", { code: "KeyR", altKey: true, bubbles: true, cancelable: true }) as unknown as Event);
  });
  await settle();
  assert.match(aside.textContent ?? "", /구간 끝/u, "메모 대상 구간 시작");

  // 1.1초 경과시켜 구간 끝 > 시작 조건을 만든 뒤 패널 접기 → 공유 본문에 초점 → Alt+R
  await act(async () => { await new Promise((resolve) => setTimeout(resolve, 1100)); });
  const foldBtn = aside.querySelector('button[aria-label="수업 도구 접기"]');
  assert.ok(foldBtn instanceof browser.HTMLButtonElement);
  await act(async () => { foldBtn.click(); });
  await settle();
  assert.equal(aside.hidden, true);

  const noteBefore = notePm.editor!.getText();
  const studentMemoBefore = studentMemoPm.editor!.getText();
  await act(async () => {
    notePm.focus();
    notePm.dispatchEvent(new browser.FocusEvent("focusin", { bubbles: true }) as unknown as Event);
  });
  await act(async () => {
    notePm.dispatchEvent(new browser.KeyboardEvent("keydown", { code: "KeyR", altKey: true, bubbles: true, cancelable: true }) as unknown as Event);
  });
  await settle();
  assert.equal(notePm.editor!.getText(), noteBefore, "접힌 메모에서 시작한 구간이 공유 본문으로 넘어가지 않는다");
  assert.equal(studentMemoPm.editor!.getText(), studentMemoBefore, "닫힌 메모에도 기록하지 않는다");

  // 다시 열고 다른 메모 범위('날짜별')로 바꾼 뒤 Alt+R → 다른 메모 범위에도 들어가지 않는다
  await act(async () => { headerToggle.click(); });
  await settle();
  await act(async () => { dateScopeBtn.click(); });
  await act(async () => { await new Promise((resolve) => setTimeout(resolve, 40)); });
  await settle();
  const dateMemoPm = aside.querySelector('[data-lesson-target="memo"] .ProseMirror') as (HTMLElement & { editor?: Editor }) | null;
  assert.ok(dateMemoPm?.editor);
  const otherMemoBefore = dateMemoPm.editor!.getText();
  await act(async () => {
    dateMemoPm.focus();
    dateMemoPm.dispatchEvent(new browser.FocusEvent("focusin", { bubbles: true }) as unknown as Event);
    dateMemoPm.dispatchEvent(new browser.KeyboardEvent("keydown", { code: "KeyR", altKey: true, bubbles: true, cancelable: true }) as unknown as Event);
  });
  await settle();
  assert.equal(dateMemoPm.editor!.getText(), otherMemoBefore, "다른 메모 범위로 구간이 넘어가지 않는다");
  assert.equal(notePm.editor!.getText(), noteBefore, "공유 본문에도 들어가지 않는다");

  // 원래 메모 범위('학생 전체')로 돌아와 Alt+R → 원래 메모에만 구간 완료
  await act(async () => { studentScopeBtn.click(); });
  await act(async () => { await new Promise((resolve) => setTimeout(resolve, 40)); });
  await settle();
  const restoredStudentMemoPm = aside.querySelector('[data-lesson-target="memo"] .ProseMirror') as (HTMLElement & { editor?: Editor }) | null;
  assert.ok(restoredStudentMemoPm?.editor);
  await act(async () => {
    restoredStudentMemoPm.dispatchEvent(new browser.KeyboardEvent("keydown", { code: "KeyR", altKey: true, bubbles: true, cancelable: true }) as unknown as Event);
  });
  await settle();
  assert.match(restoredStudentMemoPm.editor!.getText(), /\[00:00~00:0\d\]/u, "원래 메모 범위에서만 구간이 완료된다");
  assert.equal(notePm.editor!.getText(), noteBefore, "공유 본문은 그대로 유지된다");

  // 기존 단일 시점(Alt+T) 회귀: 공유 본문에 초점이 있으면 공유 본문에 정상 삽입
  await act(async () => {
    notePm.focus();
    notePm.dispatchEvent(new browser.FocusEvent("focusin", { bubbles: true }) as unknown as Event);
  });
  await settle();
  await act(async () => {
    notePm.dispatchEvent(new browser.KeyboardEvent("keydown", { code: "KeyT", altKey: true, bubbles: true, cancelable: true }) as unknown as Event);
  });
  await settle();
  assert.match(notePm.editor!.getText(), /\[00:0\d\]/u, "공유 본문 단일 시점 정상 삽입");
});

test("1280px 미만 수업 도구 서랍: 공유 노트 시점 삽입·초점 유지, 양방향 Tab 순환, 바깥 셸 inert, Esc·배경 클릭 복귀", async (context) => {
  browser.document.cookie = "portal-tools-fold=; Max-Age=0; Path=/";
  browser.document.cookie = "portal-nav-rail=; Max-Age=0; Path=/";
  browser.localStorage.clear();

  const originalMatchMedia = browser.matchMedia;
  browser.matchMedia = ((query: string) => ({
    matches: false,
    media: query,
    onchange: null,
    addEventListener: () => {},
    removeEventListener: () => {},
    addListener: () => {},
    removeListener: () => {},
    dispatchEvent: () => true,
  })) as unknown as typeof browser.matchMedia;
  context.after(() => {
    browser.matchMedia = originalMatchMedia;
  });

  await render(context, (
    <PanelPreferencesProvider initial={{ navRail: false, toolsFolded: false }}>
      <AppSidebar
        role="admin"
        displayName="Stann"
        ownerId="admin-1"
        canDeleteAccount={false}
        pendingPage={<div>loading</div>}
      >
        <NoteLessonFrame
          noteId="note-drawer-1"
          actorId="admin-1"
          instructor={{
            studentId: "student-1",
            memo: {
              groupId: null,
              members: [{ studentId: "student-1", name: "김학생" }],
              initialHead: { date: "2026-12-17", createdAt: new Date("2026-12-17T00:00:00Z"), version: 1, groupId: null },
              legacyMemo: null,
            },
          }}
        >
          {(toolsButton) => (
            <div>
              <div>{toolsButton("sm")}</div>
              <div data-lesson-target="note">
                <FullEditor initialContent="<p>공유 본문</p>" onChange={() => {}} ariaLabel="노트 본문" toolbar="none" />
              </div>
            </div>
          )}
        </NoteLessonFrame>
      </AppSidebar>
    </PanelPreferencesProvider>
  ));

  const sidebar = browser.document.querySelector('aside[aria-label="사이드바"]');
  const aside = browser.document.querySelector("aside[data-tools-fold]");
  const headerToggle = browser.document.querySelector("[data-lesson-tools-toggle]");
  const notePm = browser.document.querySelector('[data-lesson-target="note"] .ProseMirror') as (HTMLElement & { editor?: Editor }) | null;
  assert.ok(sidebar instanceof browser.HTMLElement);
  assert.ok(aside instanceof browser.HTMLElement);
  assert.ok(headerToggle instanceof browser.HTMLButtonElement);
  assert.ok(notePm?.editor);

  // 공유 본문에 커서를 둔 뒤 서랍 열기
  await act(async () => {
    notePm.focus();
    notePm.dispatchEvent(new browser.FocusEvent("focusin", { bubbles: true }) as unknown as Event);
    headerToggle.click();
  });
  await settle();

  // 모달 역할·바깥 셸(사이드바 포함) inert·데스크톱 접기 버튼 미노출 확인
  assert.equal(aside.getAttribute("role"), "dialog");
  assert.equal(aside.getAttribute("aria-modal"), "true");
  assert.equal(sidebar.inert, true, "서랍 열림 중 바깥 사이드바까지 inert로 차단");
  assert.equal(aside.querySelector('[data-panel-toggle="right"]'), null, "1280px 미만 서랍에 숨긴 데스크톱 접기 버튼이 없어야 한다");
  const closeBtn = aside.querySelector('button[aria-label="수업 도구 닫기"]');
  assert.ok(closeBtn instanceof browser.HTMLButtonElement);
  assert.equal(browser.document.activeElement, closeBtn, "서랍 첫 열기 시 표시된 첫 버튼(닫기)에 초점");

  // 첫 버튼에서 Shift+Tab → 서랍 안 마지막 버튼으로 역방향 순환
  await act(async () => {
    closeBtn.dispatchEvent(new browser.KeyboardEvent("keydown", { key: "Tab", shiftKey: true, bubbles: true, cancelable: true }));
  });
  const lastInside = browser.document.activeElement;
  assert.ok(lastInside instanceof browser.HTMLElement && aside.contains(lastInside) && lastInside !== closeBtn, "Shift+Tab이 서랍 밖으로 나가지 않고 마지막 항목으로 순환");

  // 마지막 항목에서 Tab → 첫 버튼('수업 도구 닫기')으로 순방향 순환
  await act(async () => {
    lastInside.dispatchEvent(new browser.KeyboardEvent("keydown", { key: "Tab", bubbles: true, cancelable: true }));
  });
  assert.equal(browser.document.activeElement, closeBtn, "Tab이 마지막 항목에서 첫 버튼으로 순환");

  // 서랍이 열린 상태(본문 열 inert)에서도 공유 노트로 시점 찍기·다음 곡으로가 성공하고 초점은 서랍 안에 머문다
  const timerToggle = [...aside.querySelectorAll("button")].find((el) => el.textContent?.includes("믹스 타이머"));
  assert.ok(timerToggle instanceof browser.HTMLButtonElement);
  await act(async () => { timerToggle.click(); });
  await settle();
  const stampBtn = [...aside.querySelectorAll("button")].find((el) => el.textContent?.trim() === "시점 찍기");
  assert.ok(stampBtn instanceof browser.HTMLButtonElement);
  await act(async () => {
    stampBtn.focus();
    stampBtn.click();
  });
  await settle();
  assert.match(notePm.editor!.getText(), /\[00:0\d\]/u, "서랍 열린 상태에서도 공유 노트에 시점 삽입 성공");
  assert.doesNotMatch(aside.textContent ?? "", /준비되지 않았습니다/u);
  assert.ok(aside.contains(browser.document.activeElement), "서랍 열린 동안 본문으로 초점을 빼앗기지 않는다");

  const nextTrackBtn = [...aside.querySelectorAll("button")].find((el) => el.textContent?.includes("첫 곡 시작"));
  assert.ok(nextTrackBtn instanceof browser.HTMLButtonElement);
  await act(async () => {
    nextTrackBtn.focus();
    nextTrackBtn.click();
  });
  await settle();
  assert.match(notePm.editor!.getText(), /트랙 01/u, "서랍 열린 상태에서 세트 도구(다음 곡으로)도 정상 삽입");
  assert.ok(aside.contains(browser.document.activeElement), "세트 도구 삽입 후에도 서랍 내부 초점 유지");

  // 배경 클릭으로 닫기 → 바깥 inert 해제 및 열기 버튼 초점 복귀
  const backdrop = browser.document.querySelector("[data-lesson-drawer-backdrop]");
  assert.ok(backdrop instanceof browser.HTMLElement);
  await act(async () => { backdrop.click(); });
  await settle();
  assert.equal(aside.hidden, true);
  assert.equal(sidebar.inert, false, "서랍 닫힘 뒤 바깥 사이드바 inert 해제");
  assert.equal(browser.document.activeElement, headerToggle, "배경 클릭 닫기 후 열기 버튼으로 초점 복귀");
});

test("레일 툴팁 hover 이동·터치 후 키보드 복귀·Esc 후 hover 해제 유지 및 메모 저장 중 접힌 상태 이탈 보호", async (context) => {
  browser.document.cookie = "portal-nav-rail=1; Path=/";
  browser.document.cookie = "portal-tools-fold=0; Path=/";
  browser.localStorage.clear();

  const originalMatchMedia = browser.matchMedia;
  browser.matchMedia = ((query: string) => ({
    matches: query.includes("80rem"),
    media: query,
    onchange: null,
    addEventListener: () => {},
    removeEventListener: () => {},
    addListener: () => {},
    removeListener: () => {},
    dispatchEvent: () => true,
  })) as unknown as typeof browser.matchMedia;

  let resolveSave: ((value: { ok: true; memo: { memoId: string; contentHtml: string; version: number; updatedAt: Date } }) => void) | null = null;
  const previousSaveMemo = saveInstructorMemoMock;
  saveInstructorMemoMock = () => new Promise((resolve) => {
    resolveSave = resolve;
  });
  context.after(() => {
    browser.matchMedia = originalMatchMedia;
    saveInstructorMemoMock = previousSaveMemo;
  });

  await render(context, (
    <PanelPreferencesProvider initial={{ navRail: true, toolsFolded: false }}>
      <AppSidebar
        role="admin"
        displayName="Stann"
        ownerId="admin-1"
        canDeleteAccount={false}
        pendingPage={<div>loading</div>}
      >
        <NoteLessonFrame
          noteId="note-leave-guard-1"
          actorId="admin-1"
          instructor={{
            studentId: "student-1",
            memo: {
              groupId: null,
              members: [{ studentId: "student-1", name: "김학생" }],
              initialHead: { date: "2026-12-17", createdAt: new Date("2026-12-17T00:00:00Z"), version: 1, groupId: null },
              legacyMemo: null,
            },
          }}
        >
          {(toolsButton) => (
            <div>
              <a href="/dashboard/admin/notes" data-test-leave-link="">목록으로 이동</a>
              <div>{toolsButton("sm")}</div>
              <div data-lesson-target="note">
                <FullEditor initialContent="<p>공유 본문</p>" onChange={() => {}} ariaLabel="노트 본문" toolbar="none" />
              </div>
            </div>
          )}
        </NoteLessonFrame>
      </AppSidebar>
    </PanelPreferencesProvider>
  ));

  // 1) 레일 툴팁: 터치 후 키보드 복귀 시 열림, 트리거→툴팁 이동 시 유지, Esc 후 pointerleave에서 재열림 없음
  const railLink = browser.document.querySelector('aside[data-nav-rail="collapsed"] nav a');
  assert.ok(railLink instanceof browser.HTMLAnchorElement);
  const triggerSpan = railLink.parentElement!;

  // 터치 탭 직후는 물론 다음 이벤트 루프에 늦게 오는 focus도 키 입력 없이는 툴팁을 열지 않고,
  // 이후 포인터 이동 없이 키보드(Tab) 탐색으로 돌아오면 열린다.
  await act(async () => {
    triggerSpan.dispatchEvent(new browser.PointerEvent("pointerdown", { pointerType: "touch", bubbles: true }));
    railLink.focus();
  });
  await settle();
  assert.equal(browser.document.querySelector('[role="tooltip"][data-rail-tooltip]'), null, "터치 탭 직후 focus는 툴팁을 열지 않는다");
  await act(async () => { railLink.blur(); });
  await act(async () => { await new Promise((resolve) => setTimeout(resolve, 30)); });
  await act(async () => { railLink.focus(); });
  await settle();
  assert.equal(browser.document.querySelector('[role="tooltip"][data-rail-tooltip]'), null, "터치 뒤 키 입력 없이 늦게 온 focus도 툴팁을 열지 않는다");
  await act(async () => { railLink.blur(); });
  await act(async () => {
    browser.dispatchEvent(new browser.KeyboardEvent("keydown", { key: "Tab", bubbles: true }));
    railLink.focus();
  });
  await settle();
  assert.match(browser.document.querySelector('[role="tooltip"][data-rail-tooltip]')?.textContent ?? "", /업무함/u, "터치 후 키보드(Tab) 복귀 시 툴팁이 열린다");

  // hover + focus 상태에서 Esc로 닫은 뒤 pointerout이 와도 툴팁이 다시 뜨지 않는다.
  await act(async () => {
    triggerSpan.dispatchEvent(new browser.PointerEvent("pointerover", { pointerType: "mouse", bubbles: true }));
  });
  await settle();
  await escape();
  assert.equal(browser.document.querySelector('[role="tooltip"][data-rail-tooltip]'), null, "Esc로 닫힘");
  await act(async () => {
    triggerSpan.dispatchEvent(new browser.PointerEvent("pointerout", { pointerType: "mouse", bubbles: true }));
  });
  await act(async () => { await new Promise((resolve) => setTimeout(resolve, 160)); });
  assert.equal(browser.document.querySelector('[role="tooltip"][data-rail-tooltip]'), null, "Esc 후 hover 종료 시 다시 뜨지 않는다");
  await act(async () => { railLink.blur(); });
  await settle();

  // 트리거에서 툴팁으로 포인터를 옮기면 툴팁이 유지된다.
  await act(async () => {
    triggerSpan.dispatchEvent(new browser.PointerEvent("pointerover", { pointerType: "mouse", bubbles: true }));
  });
  await settle();
  const tooltip = browser.document.querySelector('[role="tooltip"][data-rail-tooltip]');
  assert.ok(tooltip instanceof browser.HTMLElement);
  await act(async () => {
    triggerSpan.dispatchEvent(new browser.PointerEvent("pointerout", { pointerType: "mouse", bubbles: true }));
    tooltip.dispatchEvent(new browser.PointerEvent("pointerover", { pointerType: "mouse", bubbles: true }));
  });
  await act(async () => { await new Promise((resolve) => setTimeout(resolve, 160)); });
  assert.ok(browser.document.querySelector('[role="tooltip"][data-rail-tooltip]'), "트리거→툴팁 포인터 이동 중 유지");

  // 2) 메모 저장 응답 보류 중 패널을 접은 상태에서 내부 링크 이탈 차단
  const aside = browser.document.querySelector("aside[data-tools-fold]");
  assert.ok(aside instanceof browser.HTMLElement);
  const memoToggle = [...aside.querySelectorAll("button")].find((el) => el.textContent?.includes("비공개 메모"));
  assert.ok(memoToggle instanceof browser.HTMLButtonElement);
  await act(async () => { memoToggle.click(); });
  await act(async () => { await new Promise((resolve) => setTimeout(resolve, 40)); });
  await settle();
  const memoPm = aside.querySelector('[data-lesson-target="memo"] .ProseMirror') as (HTMLElement & { editor?: Editor }) | null;
  assert.ok(memoPm?.editor);
  await act(async () => {
    memoPm.editor!.commands.setContent("<p>저장 대기 중 메모</p>", { emitUpdate: true });
  });
  // FullEditor 디바운스(200ms) 반영 후 자동 저장 타이머(1500ms)가 시작되도록 나눠 기다린다.
  await act(async () => { await new Promise((resolve) => setTimeout(resolve, 260)); });
  await settle();
  await act(async () => { await new Promise((resolve) => setTimeout(resolve, 1750)); });
  await settle();
  assert.ok(resolveSave, "메모 저장 요청이 진행 중이어야 한다");

  // 패널을 접은 채 내부 링크 클릭과 beforeunload가 차단되는지 확인
  const foldBtn = aside.querySelector('button[aria-label="수업 도구 접기"]');
  assert.ok(foldBtn instanceof browser.HTMLButtonElement);
  await act(async () => { foldBtn.click(); });
  await settle();
  assert.equal(aside.hidden, true);

  const leaveLink = browser.document.querySelector("[data-test-leave-link]");
  assert.ok(leaveLink instanceof browser.HTMLAnchorElement);
  const blockedClick = new browser.MouseEvent("click", { bubbles: true, cancelable: true });
  leaveLink.dispatchEvent(blockedClick);
  assert.equal(blockedClick.defaultPrevented, true, "접힌 채 메모 저장 중 내부 링크 이탈 차단");

  const unloadEvent = new browser.Event("beforeunload", { cancelable: true });
  browser.dispatchEvent(unloadEvent);
  assert.equal(unloadEvent.defaultPrevented, true, "접힌 채 메모 저장 중 beforeunload 차단");

  // 저장이 끝나면 내부 링크 이탈 차단이 풀린다
  await act(async () => {
    resolveSave?.({ ok: true, memo: { memoId: "memo-1", contentHtml: "<p>저장 대기 중 메모</p>", version: 1, updatedAt: new Date("2026-12-17T12:00:00Z") } });
  });
  await settle();
  const allowedClick = new browser.MouseEvent("click", { bubbles: true, cancelable: true });
  leaveLink.dispatchEvent(allowedClick);
  assert.equal(allowedClick.defaultPrevented, false, "저장 완료 후 내부 링크 이탈 허용");
});

test("재검토 P2: 1280→1024 모달 전환 시 서랍 초기 초점 부여 및 그룹 노트 구간 대상·안내 문구 일치", async (context) => {
  browser.document.cookie = "portal-tools-fold=0; Path=/";
  browser.localStorage.clear();

  const originalMatchMedia = browser.matchMedia;
  let xlMatches = false;
  const mediaListeners = new Set<() => void>();
  browser.matchMedia = ((query: string) => ({
    matches: query.includes("80rem") ? xlMatches : false,
    media: query,
    onchange: null,
    addEventListener: (_type: string, listener: () => void) => { mediaListeners.add(listener); },
    removeEventListener: (_type: string, listener: () => void) => { mediaListeners.delete(listener); },
    addListener: () => {},
    removeListener: () => {},
    dispatchEvent: () => true,
  })) as unknown as typeof browser.matchMedia;
  const setXl = async (next: boolean) => {
    xlMatches = next;
    await act(async () => { for (const listener of mediaListeners) listener(); });
    await settle();
  };
  context.after(() => {
    browser.matchMedia = originalMatchMedia;
  });

  await render(context, (
    <PanelPreferencesProvider initial={{ navRail: false, toolsFolded: false }}>
      <AppSidebar
        role="admin"
        displayName="Stann"
        ownerId="admin-1"
        canDeleteAccount={false}
        pendingPage={<div>loading</div>}
      >
        <NoteLessonFrame
          noteId={null}
          actorId="admin-1"
          instructor={{
            studentId: "student-a",
            groupName: "주말 그룹",
            memo: {
              groupId: "group-1",
              defaultDate: "2026-12-17",
              members: [
                { studentId: "student-a", name: "학생A" },
                { studentId: "student-b", name: "학생B" },
              ],
              legacyMemo: null,
            },
          }}
        >
          {(toolsButton) => (
            <div>
              <div>{toolsButton("sm")}</div>
              <div data-lesson-target="note">
                <FullEditor initialContent="<p>그룹 공유 본문</p>" onChange={() => {}} ariaLabel="노트 본문" toolbar="none" />
              </div>
            </div>
          )}
        </NoteLessonFrame>
      </AppSidebar>
    </PanelPreferencesProvider>
  ));

  const sidebar = browser.document.querySelector('aside[aria-label="사이드바"]');
  const aside = browser.document.querySelector("aside[data-tools-fold]");
  const headerToggle = browser.document.querySelector("[data-lesson-tools-toggle]");
  assert.ok(sidebar instanceof browser.HTMLElement);
  assert.ok(aside instanceof browser.HTMLElement);
  assert.ok(headerToggle instanceof browser.HTMLButtonElement);

  // P2-1: 1024px에서 서랍 열기 → 1280px로 넓혀 데스크톱 '수업 도구 접기' 버튼에 초점 → 1024px로 줄여 모달 서랍 복귀
  await act(async () => { headerToggle.click(); });
  await settle();
  await setXl(true);
  const desktopFoldBtn = aside.querySelector('[data-panel-toggle="right"]');
  assert.ok(desktopFoldBtn instanceof browser.HTMLButtonElement, "1280px 이상에서 데스크톱 접기 버튼 표시");
  await act(async () => { desktopFoldBtn.focus(); });
  assert.equal(browser.document.activeElement, desktopFoldBtn);

  // 1024px로 줄이면 panelVisible은 계속 true지만 drawerActive가 false→true로 바뀌며 서랍에 초기 초점이 들어가야 한다.
  await setXl(false);
  assert.equal(aside.getAttribute("role"), "dialog");
  assert.equal(sidebar.inert, true, "모달 복귀 시 바깥 사이드바 inert");
  const closeBtn = aside.querySelector('button[aria-label="수업 도구 닫기"]');
  assert.ok(closeBtn instanceof browser.HTMLButtonElement);
  assert.equal(browser.document.activeElement, closeBtn, "1280→1024 모달 전환 시 서랍 첫 표시 버튼에 초점");

  // P2-2: 그룹 노트에서 학생A 메모 편집 후 학생B로 선택만 바꾸고 편집기에 들어가지 않은 채 Alt+R → 학생B에 쓰지 않는다
  await setXl(true);
  const clickContaining = async (needle: string) => {
    const found = [...aside.querySelectorAll("button")].find((el) => el.textContent?.includes(needle));
    assert.ok(found instanceof browser.HTMLButtonElement, `button containing: ${needle}`);
    await act(async () => { found.click(); });
    await settle();
  };
  await clickContaining("믹스 타이머");
  await clickContaining("비공개 메모");
  await act(async () => { await new Promise((resolve) => setTimeout(resolve, 40)); });
  await settle();
  const memberSelect = aside.querySelector("select");
  assert.ok(memberSelect instanceof browser.HTMLSelectElement);

  // 학생A 날짜별 메모 편집기에 실제 초점
  const memoPmA = aside.querySelector('[data-memo-scope="date:student-a:2026-12-17"] [data-lesson-target="memo"] .ProseMirror') as (HTMLElement & { editor?: Editor }) | null;
  assert.ok(memoPmA?.editor);
  await act(async () => {
    memoPmA.focus();
    memoPmA.dispatchEvent(new browser.FocusEvent("focusin", { bubbles: true }) as unknown as Event);
  });
  await settle();

  // 학생B 선택만 바꾸고(학생B 편집기에 초점 두지 않음) Alt+R 두 번 → 학생B 메모에 들어가지 않는다
  await act(async () => {
    memberSelect.value = "student-b";
    memberSelect.dispatchEvent(new browser.Event("change", { bubbles: true }));
  });
  await act(async () => { await new Promise((resolve) => setTimeout(resolve, 40)); });
  await settle();
  const memoPmB = aside.querySelector('[data-memo-scope="date:student-b:2026-12-17"] [data-lesson-target="memo"] .ProseMirror') as (HTMLElement & { editor?: Editor }) | null;
  assert.ok(memoPmB?.editor);
  const memoBBefore = memoPmB.editor!.getText();
  await act(async () => {
    memberSelect.dispatchEvent(new browser.KeyboardEvent("keydown", { code: "KeyR", altKey: true, bubbles: true, cancelable: true }));
  });
  await settle();
  await act(async () => { await new Promise((resolve) => setTimeout(resolve, 1100)); });
  await act(async () => {
    memberSelect.dispatchEvent(new browser.KeyboardEvent("keydown", { code: "KeyR", altKey: true, bubbles: true, cancelable: true }));
  });
  await settle();
  assert.equal(memoPmB.editor!.getText(), memoBBefore, "선택만 바꾼 학생B 메모로 구간이 시작·저장되지 않는다");
  assert.match(aside.textContent ?? "", /마지막으로 편집한 메모가 열려 있지 않아/u);

  // 학생A로 돌아와 구간 시작 후 공유 본문으로 초점을 옮기면, 하단 안내 문구가 실제 구간 끝 대상(학생A 날짜별 메모)을 정확히 표시한다
  await act(async () => {
    memberSelect.value = "student-a";
    memberSelect.dispatchEvent(new browser.Event("change", { bubbles: true }));
  });
  await act(async () => { await new Promise((resolve) => setTimeout(resolve, 40)); });
  await settle();
  const restoredMemoPmA = aside.querySelector('[data-memo-scope="date:student-a:2026-12-17"] [data-lesson-target="memo"] .ProseMirror') as (HTMLElement & { editor?: Editor }) | null;
  assert.ok(restoredMemoPmA?.editor);
  await act(async () => {
    restoredMemoPmA.focus();
    restoredMemoPmA.dispatchEvent(new browser.FocusEvent("focusin", { bubbles: true }) as unknown as Event);
  });
  await settle();
  await act(async () => {
    restoredMemoPmA.dispatchEvent(new browser.KeyboardEvent("keydown", { code: "KeyR", altKey: true, bubbles: true, cancelable: true }) as unknown as Event);
  });
  await settle();
  const notePm = browser.document.querySelector('[data-lesson-target="note"] .ProseMirror') as (HTMLElement & { editor?: Editor }) | null;
  assert.ok(notePm?.editor);
  await act(async () => {
    notePm.focus();
    notePm.dispatchEvent(new browser.FocusEvent("focusin", { bubbles: true }) as unknown as Event);
  });
  await settle();
  assert.match(aside.textContent ?? "", /학생A 2026-12-17 날짜별 메모 구간을 재는 중/u, "진행 중 배너가 실제 구간 대상 표시");
  assert.match(
    aside.textContent ?? "",
    /시점 찍기\(⌥T\)는 노트에, 진행 중인 구간 끝\(⌥R\)은 학생A 2026-12-17 날짜별 메모에 넣습니다/u,
    "하단 안내 문구가 시점(노트)과 진행 중인 구간 끝(학생A 날짜별 메모)을 구분해 정확히 표시",
  );
});
