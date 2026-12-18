import assert from "node:assert/strict";
import { test } from "node:test";
import React, { act, useState } from "react";
import { resolvePortalLocation } from "@/lib/portal-location";
import {
  renderToString, browser, PortalShell, navigateWithinPage, SlidePanel, SlidePanelDock,
  CreateEntryDropdown, AdminPortalClient, StudentPortalClient, navigationProgress, settle, render,
  button, press, escape, bindPortalMocks, portalMocks,
} from "./portal-interaction-fixture";

let { loadStudentCalendar } = portalMocks;
bindPortalMocks({
  loadStudentCalendar: { get: () => loadStudentCalendar, set: (value) => { loadStudentCalendar = value; } },
});

test("앱 내부 이동에서 본문과 loading이 모두 없을 때만 같은 자리의 대기 화면을 한 번 표시한다", async (context) => {
  const { RouteContentSlot } = await import("@/components/ui/route-content-slot");
  const originalObserver = globalThis.MutationObserver;
  let observed: { target: Node; options?: MutationObserverInit } | undefined;
  let deliverMutation: (() => void) | undefined;
  // Happy DOM의 observer 내부 콜백은 약한 참조라 전체 묶음에서 GC 뒤 유실될 수 있다.
  globalThis.MutationObserver = class implements MutationObserver {
    constructor(private readonly callback: MutationCallback) {}
    observe(target: Node, options?: MutationObserverInit) {
      observed = { target, options };
      deliverMutation = () => this.callback([], this);
    }
    disconnect() { deliverMutation = undefined; }
    takeRecords(): MutationRecord[] { return []; }
  };
  context.after(() => { globalThis.MutationObserver = originalObserver; });
  const slot = (children: React.ReactNode) => (
    <RouteContentSlot className="check-route-slot" fallback={<span role="status">대기</span>}>
      {children}
    </RouteContentSlot>
  );
  let show: (phase: "previous" | "empty" | "pending" | "next") => void = () => {};
  function Route() {
    const [phase, setPhase] = useState("previous");
    show = setPhase;
    if (phase === "empty") return null;
    if (phase === "pending") return <span role="status">경로 대기</span>;
    return <input defaultValue={phase} />;
  }
  const root = await render(context, slot(<Route />));
  const element = browser.document.querySelector(".check-route-slot")!;
  assert.equal(observed?.target, element);
  assert.deepEqual(observed?.options, { childList: true });
  const move = async (phase: Parameters<typeof show>[0]) => {
    await act(async () => show(phase));
    // 라우터 자식의 DOM 반영 뒤 브라우저의 변경 알림을 전달한다.
    await act(async () => {
      assert.ok(deliverMutation);
      deliverMutation();
    });
  };
  assert.equal(element.querySelector("[role=status]"), null);
  await move("empty");
  assert.equal(element.textContent, "대기", element.outerHTML);
  assert.equal(element.querySelectorAll("[role=status]").length, 1);
  await move("pending");
  assert.equal(element.textContent, "경로 대기");
  assert.equal(element.querySelectorAll("[role=status]").length, 1);
  await move("empty");
  assert.equal(element.textContent, "대기", element.outerHTML);
  await move("next");
  const input = element.querySelector("input")!;
  input.value = "저장 전";
  await act(async () => root.render(slot(<Route />)));
  assert.equal(element.querySelector("input"), input);
  assert.equal(input.value, "저장 전");
  assert.equal(element.querySelector("[data-route-gap]"), null);
});

test("portal sections follow the URL from sidebar navigation and keep each section's scroll", async (context) => {
  browser.history.replaceState({ marker: "keep" }, "", "?section=workspace");
  browser.localStorage.setItem("test:section", "community");
  const items = ["today", "workspace", "community"].map((id) => ({ id }));
  await render(context, (
    <PortalShell items={items} initialItem="today" storageKey="test:section" urlParamKey="section" ariaLabel="포탈">
      {(active) => <p data-testid="section">{active}</p>}
    </PortalShell>
  ));
  const section = () => browser.document.querySelector('[data-testid="section"]')?.textContent;
  assert.equal(section(), "workspace");
  const region = browser.document.querySelector('[role="region"]');
  assert.ok(region);
  await act(async () => {
    region.scrollTop = 180;
    region.dispatchEvent(new browser.Event("scroll"));
  });
  await act(async () => {
    assert.equal(navigateWithinPage(`${browser.location.pathname}?section=community`), true);
  });
  assert.equal(section(), "community");
  assert.equal(region.scrollTop, 0);
  assert.deepEqual(browser.history.state, { marker: "keep" });
  await act(async () => {
    browser.history.replaceState(browser.history.state, "", "?section=workspace");
    browser.dispatchEvent(new browser.PopStateEvent("popstate"));
  });
  assert.equal(section(), "workspace");
  assert.equal(region.scrollTop, 180);
  assert.equal(navigateWithinPage("/elsewhere-route?section=today"), false);
});

test("controlled panel restores its opener focus and preserves busy dismissal protection", async (context) => {
  function Panel() {
    const [open, setOpen] = useState(false);
    const [busy, setBusy] = useState(false);
    return <>
      <button onClick={() => setOpen(true)}>패널 열기</button>
      <SlidePanel open={open} onOpenChange={setOpen} title="상세" dismissible={!busy}>
        <button onClick={() => setBusy(!busy)}>{busy ? "저장 완료" : "저장 시작"}</button>
      </SlidePanel>
    </>;
  }
  await render(context, <Panel />);
  await press("패널 열기");
  assert.ok(browser.document.querySelector('[role="dialog"]')?.contains(browser.document.activeElement));
  await press("저장 시작");
  assert.equal(button("닫기").disabled, true);
  await escape();
  assert.ok(browser.document.querySelector('[role="dialog"]'));
  await press("저장 완료");
  await escape();
  assert.equal(browser.document.querySelector('[role="dialog"]'), null);
  assert.equal(browser.document.activeElement, button("패널 열기"));
});

test("docked panel keeps its presentation while busy when the dock is switched off, then follows the viewport", async (context) => {
  function Panel() {
    const [enabled, setEnabled] = useState(true);
    const [busy, setBusy] = useState(false);
    return (
      <SlidePanelDock enabled={enabled}>
        <button onClick={() => setEnabled(!enabled)}>폭 바꾸기</button>
        <SlidePanel open onOpenChange={() => {}} title="상세" dismissible={!busy} docked>
          <button onClick={() => setBusy(!busy)}>{busy ? "저장 완료" : "저장 시작"}</button>
        </SlidePanel>
      </SlidePanelDock>
    );
  }
  const docked = () => browser.document.querySelector('aside[aria-label="상세"]');
  await render(context, <Panel />);
  assert.ok(docked());
  await press("저장 시작");
  await press("폭 바꾸기");
  assert.ok(docked(), "저장 중에는 붙는 패널을 유지해 본문을 다시 마운트하지 않는다");
  assert.equal(browser.document.querySelector('[role="dialog"]'), null);
  await press("저장 완료");
  assert.equal(docked(), null, "작업이 끝나면 지금 폭에 맞는 모달로 옮긴다");
  assert.ok(browser.document.querySelector('[role="dialog"]'));
});

test("docked panel opens beside the page without a modal, keeps busy protection and returns focus only from inside", async (context) => {
  function Panel() {
    const [open, setOpen] = useState(false);
    const [busy, setBusy] = useState(false);
    return (
      <SlidePanelDock>
        <button onClick={() => setOpen(true)}>패널 열기</button>
        <button onClick={() => setOpen(false)}>바깥에서 닫기</button>
        <SlidePanel open={open} onOpenChange={setOpen} title="상세" dismissible={!busy} docked>
          <button onClick={() => setBusy(!busy)}>{busy ? "저장 완료" : "저장 시작"}</button>
        </SlidePanel>
      </SlidePanelDock>
    );
  }
  const panel = () => browser.document.querySelector('aside[aria-label="상세"]');
  const pressEscapeInside = async () => {
    await act(async () => {
      browser.document.activeElement?.dispatchEvent(new browser.KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true }));
    });
    await settle();
  };
  await render(context, <Panel />);
  await press("패널 열기");
  assert.ok(panel(), "넓은 화면 dock 안에서는 화면 옆 패널(complementary)로 연다");
  assert.equal(browser.document.querySelector('[role="dialog"]'), null, "모달 대화상자가 아니다");
  assert.equal(browser.document.querySelector(".portal-backdrop"), null, "뒤 화면을 어둡게 하지 않는다");
  assert.ok(panel()?.parentElement?.hasAttribute("data-slide-panel-dock"), "화면 내용 옆 패널 자리에 붙는다");
  assert.ok(panel()?.contains(browser.document.activeElement), "열면 초점이 패널로 옮겨진다");
  await press("저장 시작");
  assert.equal(button("닫기").disabled, true);
  await pressEscapeInside();
  assert.ok(panel(), "저장 중에는 Esc로 닫히지 않는다");
  await press("저장 완료");
  await pressEscapeInside();
  assert.equal(panel(), null, "초점이 패널 안에 있으면 Esc로 닫힌다");
  assert.equal(browser.document.activeElement, button("패널 열기"), "연 요소로 초점을 돌려준다");

  await press("패널 열기");
  assert.ok(panel()?.contains(browser.document.activeElement));
  await press("바깥에서 닫기");
  assert.equal(panel(), null);
  assert.equal(browser.document.activeElement, button("바깥에서 닫기"), "사용자가 패널 밖으로 옮긴 초점은 되돌리지 않는다");
});

test("creation menu hands keyboard focus to its dialog and returns it to the stable add button", async (context) => {
  await render(context, <CreateEntryDropdown studentId="student" diggingColumns={[]} spaceLabel="학생" noteCreateHref="/dashboard/student/notes/new" canCreateQna={false} canCreateDigging={false} />);
  await act(async () => {
    button("새로 만들기").focus();
    button("새로 만들기").dispatchEvent(new browser.KeyboardEvent("keydown", { key: "ArrowDown", bubbles: true }));
  });
  await settle();
  const item = browser.document.querySelector('[role="menuitem"]');
  assert.ok(item);
  assert.equal(browser.document.activeElement, item);
  assert.ok(item.hasAttribute("data-highlighted"));
  await act(async () => { item.dispatchEvent(new browser.KeyboardEvent("keydown", { key: "Enter", bubbles: true })); });
  await settle();
  assert.equal(browser.document.querySelector('[role="menu"]'), null);
  const content = browser.document.querySelector('[role="dialog"]');
  assert.ok(content);
  assert.ok(content.contains(browser.document.activeElement));
  await escape();
  assert.equal(browser.document.querySelector('[role="dialog"]'), null);
  assert.equal(browser.document.activeElement, button("새로 만들기"));
});

test("portal deep links render their section, view and selected student before hydration", async (context) => {
  const document = browser.document;
  const markup = document.createElement("div");
  markup.innerHTML = renderToString(<StudentPortalClient
    initialLocation={resolvePortalLocation("student", { section: "workspace", view: "curriculum" })}
    announcements={[]} unifiedItems={[]} curriculumModules={[]} assignments={[]}
    studentId="student" displayName="학생" spaceLabel="학생" externalCalendarConnection={{ connected: false }} referenceTime={new Date()}
  />);
  // 구역 이동은 사이드바가 맡고, 화면은 주소의 보기를 제목으로 바로 그린다.
  // 커리큘럼은 숨겨져 있어(src/lib/curriculum-visibility.ts) 예전 커리큘럼 주소도 캘린더로 그린다.
  assert.equal(markup.querySelector("h1")?.textContent, "캘린더");
  assert.doesNotMatch(markup.textContent ?? "", /커리큘럼/u);

  const students = ["first", "requested"].map((id) => ({ id, email: `${id}@example.test`, displayName: id, createdAt: null, currentModule: null, nextLessonDate: null, pendingFeedbackCount: 0, openQnaCount: 0 }));
  const admin = <AdminPortalClient
    initialLocation={resolvePortalLocation("admin", { section: "schedule", view: "all", type: "NOTE" })}
    initialStudentId="requested" students={students} initialUnifiedItems={[]}
    adminId="admin" qnaThreads={[]} pendingAssignments={[]} referenceTime={new Date()}
  />;
  markup.innerHTML = renderToString(admin);
  assert.equal(markup.querySelector("h1")?.textContent, "일정");
  assert.equal(markup.querySelector('[role="tab"][aria-selected="true"]')?.textContent, "전체");
  // happy-dom은 파싱한 select의 value를 selected 속성과 다르게 고를 때가 있어 서버가 표시한 option을 직접 본다.
  assert.equal(markup.querySelector("select option[selected]")?.getAttribute("value"), "requested");
  assert.equal(markup.querySelector("select option")?.textContent, "전체 학생", "학생 선택 맨 위에 전체 학생을 둔다");
  const loads: string[] = [];
  loadStudentCalendar = async (id) => { loads.push(id); return []; };
  context.after(() => { loadStudentCalendar = async () => []; });
  browser.history.replaceState({}, "", "/dashboard/admin?section=schedule&view=all&type=NOTE&student=requested");
  await render(context, admin);
  assert.equal(document.querySelector("select")?.value, "requested");
  assert.deepEqual(loads, [], "the server-loaded student is not fetched a second time on mount");
  assert.deepEqual(resolvePortalLocation("admin", { section: "workspace", view: "curriculum", type: "invalid", preset: "invalid" }), {
    section: "work", view: "calendar", type: null, preset: null,
  });
});

test("위쪽 이동 막대는 주소가 먼저 바뀌어도 불러오는 중 스켈레톤이 사라질 때까지 남는다", async (context) => {
  const { NavigationProgress, startNavigationProgress } = navigationProgress;
  const originalUrl = browser.location.href;
  context.after(() => browser.history.replaceState(null, "", originalUrl));
  const screen = (skeleton: boolean) => (
    <>
      <NavigationProgress />
      {skeleton ? <div className="skeleton-region" role="status" aria-busy="true" /> : <p>내용</p>}
    </>
  );
  const root = await render(context, screen(false));
  const bar = () => browser.document.querySelector(".portal-nav-progress");
  await act(async () => { startNavigationProgress(); });
  // loading.tsx 화면: 클릭 직후 주소가 바뀌고 스켈레톤이 보인다.
  browser.history.pushState(null, "", "/dashboard/guide");
  await act(async () => root.render(screen(true)));
  await act(async () => { await new Promise((resolve) => setTimeout(resolve, 160)); });
  assert.ok(bar(), "주소가 바뀌었어도 스켈레톤이 있는 동안 막대가 보인다");
  await act(async () => root.render(screen(false)));
  await act(async () => { await new Promise((resolve) => setTimeout(resolve, 0)); });
  assert.equal(bar(), null, "내용이 그려지면 막대가 사라진다");

  // 이동 중 뒤로가기: 출발 주소로 돌아오면 막대를 바로 끈다(15초 포기까지 남지 않는다).
  await act(async () => { startNavigationProgress(); });
  await act(async () => { await new Promise((resolve) => setTimeout(resolve, 160)); });
  assert.ok(bar(), "이동을 기다리는 동안 막대가 보인다");
  await act(async () => { browser.dispatchEvent(new browser.Event("popstate")); });
  assert.equal(bar(), null, "뒤로·앞으로를 누르면 막대가 꺼진다");
});

// ── 코드 리뷰 2차 후속 화면(캔버스 "코드 리뷰 2차 후속" ①~⑤) ──

test("따로 내려받는 화면 조각은 내려받기에 실패하면 그 자리에 안내와 다시 시도를 보이고, 그리다 난 오류는 위로 넘긴다", async (context) => {
  const { retryableLazy, LazyLoadFailed } = await import("@/components/ui/retryable-lazy");
  context.mock.method(console, "error", () => {});
  let attempts = 0;
  const Piece = retryableLazy<{ label: string }>(
    async () => {
      attempts += 1;
      if (attempts === 1) throw new Error("Loading chunk failed");
      return function Loaded({ label }: { label: string }) { return <p>{label}</p>; };
    },
    {
      loading: <p>불러오는 중</p>,
      failed: (retry) => <LazyLoadFailed message="전체 내용을 불러오지 못했습니다." onRetry={retry} />,
    },
  );
  await render(context, <div><p>둘레 화면</p><Piece label="노트 본문" /></div>);
  const alert = browser.document.querySelector('[role="alert"]');
  assert.match(alert?.textContent ?? "", /전체 내용을 불러오지 못했습니다\./u);
  assert.match(browser.document.body.textContent ?? "", /둘레 화면/u, "둘레 화면은 그대로 남는다");
  await press("다시 시도");
  await settle();
  assert.equal(attempts, 2, "다시 시도는 그 조각만 다시 내려받는다");
  assert.equal(browser.document.querySelector('[role="alert"]'), null);
  assert.match(browser.document.body.textContent ?? "", /노트 본문/u);

  // 불러오는 중·실패 자리는 그 조각이 받을 props를 받아, 이미 아는 제목을 먼저 보일 수 있다.
  let titledAttempts = 0;
  const Titled = retryableLazy<{ title: string }>(
    async () => {
      titledAttempts += 1;
      if (titledAttempts === 1) throw new Error("Loading chunk failed");
      return function Loaded({ title }: { title: string }) { return <article>{title} 본문</article>; };
    },
    {
      loading: ({ title }) => <p>{title} 불러오는 중</p>,
      failed: (retry, { title }) => <div data-titled-failed><h2>{title}</h2><LazyLoadFailed message="전체 내용을 불러오지 못했습니다." onRetry={retry} /></div>,
    },
  );
  await render(context, <Titled title="11월 2주차 레슨 노트" />);
  assert.equal(browser.document.querySelector("[data-titled-failed] h2")?.textContent, "11월 2주차 레슨 노트", "실패 자리에 제목이 남는다");
  await press("다시 시도");
  await settle();
  assert.equal(browser.document.querySelector("article")?.textContent, "11월 2주차 레슨 노트 본문");

  // 내려받은 조각이 그려지다 던진 오류는 이 자리에서 삼키지 않는다(route 오류 화면이 맡는다).
  const Broken = retryableLazy<object>(
    async () => function Throws(): React.ReactElement { throw new Error("render failed"); },
    { loading: null, failed: () => <p>내려받기 실패 안내</p> },
  );
  class Outer extends React.Component<{ children: React.ReactNode }, { message: string | null }> {
    state: { message: string | null } = { message: null };
    static getDerivedStateFromError(error: unknown) { return { message: error instanceof Error ? error.message : "unknown" }; }
    render() { return this.state.message ? <p data-outer-error>{this.state.message}</p> : this.props.children; }
  }
  await render(context, <Outer><Broken /></Outer>);
  assert.equal(browser.document.querySelector("[data-outer-error]")?.textContent, "render failed");
  assert.doesNotMatch(browser.document.body.textContent ?? "", /내려받기 실패 안내/u);
});
