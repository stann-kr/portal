/**
 * "+ 만들기"와 학생 홈 정리(캔버스 Simplify1216 ④·⑤)를 실제 컴포넌트로 확인한다.
 * - 역할별 항목, 디깅 트랙 추가는 입력창을 바로 연다(디깅 탭을 거치지 않는다)
 * - 메뉴·창을 닫으면 초점이 "+ 만들기"로 돌아온다
 * - Stann: 같은 창에서 대상 고르기(오늘 레슨 위, 그룹 노트·그룹 과제 구분), 학생 화면 안에서는 그 학생으로 정해짐
 * - 그룹 과제로 연 과제 폼은 받는 학생이 그룹 전체로 골라져 있다
 * - 학생 홈: "오늘 할 것"이 먼저, 늦은·곧 마감 과제 → 도착 시각순 피드백(과제·디깅)·답변, 사이드바 중복 링크·빠른 기록 없음
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { after, before, mock, test, type TestContext } from "node:test";
import { Window } from "happy-dom";
import React, { act } from "react";
import type { CreateMenuTargets } from "@/lib/admin-create-targets";
import { SURVEY_ANSWERED_EVENT } from "@/lib/student-today";
import type { StudentHomeArrival } from "@/lib/student-home-arrivals";
import type { UnifiedItem } from "@/lib/utils/unifiedItemUtils";

let createRoot: typeof import("react-dom/client").createRoot;
let browser: Window;
let CreateMenu: typeof import("@/components/app-shell/CreateMenu").CreateMenu;
let TodaySection: typeof import("@/components/student-portal/TodaySection").TodaySection;
let AssignmentTaskForm: typeof import("@/components/admin/assignments/AssignmentTaskForms").AssignmentTaskForm;
let DiggingFeedbackList: typeof import("@/components/digging/DiggingFeedbackPanel").DiggingFeedbackList;
const previousGlobals = new Map<string, PropertyDescriptor | undefined>();

const pushed: string[] = [];
let refreshes = 0;
let targetLoads = 0;
let columnLoads = 0;
let targets: CreateMenuTargets = { students: [], groups: [] };
let columnsGate: Promise<void> | null = null;

const router = { push(href: string) { pushed.push(href); }, refresh() { refreshes += 1; }, replace() {}, prefetch() {}, back() {}, forward() {} };
mock.module("next/navigation", { namedExports: {
  useRouter: () => router,
  useSearchParams: () => new URLSearchParams(globalThis.location?.search ?? ""),
  usePathname: () => (globalThis.window as { location?: { pathname: string } } | undefined)?.location?.pathname ?? "/",
} });
mock.module("@/components/app-shell/NavigationProgress", { namedExports: { useProgressRouter: () => router } });
mock.module("@/lib/actions/createMenu", { namedExports: {
  getCreateMenuTargets: async () => { targetLoads += 1; return targets; },
} });
mock.module("@/lib/actions/digging", { namedExports: {
  getOrSeedColumns: async () => { columnLoads += 1; await columnsGate; return []; },
  createDiggingTrack: async () => { throw new Error("테스트에서는 저장하지 않습니다."); },
  fetchLinkMeta: async () => null,
} });
mock.module("@/lib/actions/calendarEvents", { namedExports: { createCalendarEvent: async () => ({}) } });
mock.module("@/lib/actions/lessons", { namedExports: { createLesson: async () => ({}), createGroupLesson: async () => ({}) } });
mock.module("@/lib/actions/assignmentTasks", { namedExports: {
  createAssignmentTask: async () => ({}),
  updateAssignmentTask: async () => ({ error: "테스트 미설정" }),
  createAssignmentRecurrence: async () => ({ error: "테스트 미설정" }),
  updateAssignmentRecurrence: async () => ({ error: "테스트 미설정" }),
} });
mock.module("@/lib/actions/pushNotices", { namedExports: { markPushNoticeRead: async () => undefined } });
mock.module("@/lib/actions/mentions", { namedExports: { markMyMentionRead: async () => undefined } });
mock.module("@/lib/actions/push", { namedExports: { getPushSetup: async () => ({ configured: false }) } });
mock.module("@/lib/actions/digging-feedback", { namedExports: {
  saveDiggingFeedback: async () => ({ ok: false, error: "테스트에서는 저장하지 않습니다." }),
  deleteDiggingFeedback: async () => ({ ok: false, error: "테스트에서는 지우지 않습니다." }),
} });

before(async () => {
  browser = new Window({ url: "https://portal.test/dashboard/student?section=today" });
  const bindings = {
    window: browser,
    self: browser,
    document: browser.document,
    navigator: browser.navigator,
    localStorage: browser.localStorage,
    location: browser.location,
    history: browser.history,
    HTMLElement: browser.HTMLElement,
    HTMLInputElement: browser.HTMLInputElement,
    HTMLFormElement: browser.HTMLFormElement,
    HTMLTextAreaElement: browser.HTMLTextAreaElement,
    FormData: browser.FormData,
    Node: browser.Node,
    NodeFilter: browser.NodeFilter,
    Element: browser.Element,
    Event: browser.Event,
    CustomEvent: browser.CustomEvent,
    PopStateEvent: browser.PopStateEvent,
    MutationObserver: browser.MutationObserver,
    ResizeObserver: browser.ResizeObserver,
    getComputedStyle: browser.getComputedStyle.bind(browser),
    requestAnimationFrame: browser.requestAnimationFrame.bind(browser),
    cancelAnimationFrame: browser.cancelAnimationFrame.bind(browser),
    IS_REACT_ACT_ENVIRONMENT: true,
    React,
  };
  for (const [name, value] of Object.entries(bindings)) {
    previousGlobals.set(name, Object.getOwnPropertyDescriptor(globalThis, name));
    Object.defineProperty(globalThis, name, { configurable: true, writable: true, value });
  }
  ({ createRoot } = await import("react-dom/client"));
  ({ CreateMenu } = await import("@/components/app-shell/CreateMenu"));
  ({ TodaySection } = await import("@/components/student-portal/TodaySection"));
  ({ AssignmentTaskForm } = await import("@/components/admin/assignments/AssignmentTaskForms"));
  ({ DiggingFeedbackList } = await import("@/components/digging/DiggingFeedbackPanel"));
});

after(() => {
  browser.close();
  for (const [name, descriptor] of previousGlobals) {
    if (descriptor) Object.defineProperty(globalThis, name, descriptor);
    else Reflect.deleteProperty(globalThis, name);
  }
});

async function settle() {
  await act(async () => { await new Promise((resolve) => setTimeout(resolve, 30)); });
}

async function render(context: TestContext, element: React.ReactElement) {
  const container = browser.document.createElement("div");
  browser.document.body.append(container);
  const root = createRoot(container as unknown as Element);
  context.after(async () => {
    await act(async () => root.unmount());
    await settle();
    container.remove();
    pushed.length = 0;
  });
  await act(async () => root.render(element));
  await settle();
  return container;
}

function at(url: string) {
  browser.happyDOM.setURL(`https://portal.test${url}`);
}

function trigger() {
  const found = browser.document.querySelector("[data-create-menu-trigger]");
  assert.ok(found instanceof browser.HTMLElement, "+ 만들기 버튼");
  return found;
}

async function openMenu() {
  await act(async () => {
    trigger().focus();
    trigger().dispatchEvent(new browser.KeyboardEvent("keydown", { key: "ArrowDown", bubbles: true }));
  });
  await settle();
  const menu = browser.document.querySelector('[role="menu"]');
  assert.ok(menu, "메뉴가 열린다");
  return menu;
}

function menuLabels(menu: Awaited<ReturnType<typeof openMenu>>) {
  return [...menu.querySelectorAll('[role="menuitem"]')].map((item) => item.querySelector("span span")?.textContent);
}

async function choose(id: string) {
  const item = browser.document.querySelector(`[data-create-item="${id}"]`);
  assert.ok(item, `항목 ${id}`);
  await act(async () => { item.dispatchEvent(new browser.KeyboardEvent("keydown", { key: "Enter", bubbles: true })); });
  await settle();
}

async function escape() {
  await act(async () => {
    (browser.document.activeElement ?? browser.document).dispatchEvent(new browser.KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
  });
  await settle();
}

const dialog = () => browser.document.querySelector('[role="dialog"]');

test("학생 + 만들기: 6개 항목, 디깅 트랙 추가는 입력창을 바로 열고 닫으면 초점이 + 만들기로 돌아온다", async (context) => {
  at("/dashboard/student?section=today");
  await render(context, <CreateMenu role="student" ownerId="student-1" displayName="민지" variant="sidebar" />);
  const menu = await openMenu();
  assert.deepEqual(menuLabels(menu), ["노트 쓰기", "질문하기", "디깅 트랙 추가", "자유 제출", "일정 추가", "글쓰기"]);
  assert.ok([...menu.querySelectorAll('[role="menuitem"]')].every((item) => item.className.includes("min-h-11")), "터치 영역 44px");
  assert.ok(menu.contains(browser.document.activeElement), "메뉴로 초점이 간다");

  await choose("digging");
  assert.equal(browser.document.querySelector('[role="menu"]'), null);
  assert.equal(pushed.length, 0, "디깅 탭으로 이동하지 않는다");
  assert.equal(browser.location.pathname, "/dashboard/student");
  assert.equal(dialog()?.querySelector("h2")?.textContent, "트랙 추가", "트랙 입력창이 바로 열린다");
  assert.ok(columnLoads > 0, "메뉴를 열 때 디깅 컬럼을 미리 읽는다");
  assert.ok(dialog()?.contains(browser.document.activeElement));

  await escape();
  assert.equal(dialog(), null);
  assert.equal(browser.document.activeElement, trigger(), "창을 닫으면 + 만들기로 초점이 돌아온다");

  const loaded = columnLoads;
  await openMenu();
  await choose("digging");
  assert.ok(columnLoads > loaded, "다시 여는 추가창은 변경된 컬럼을 읽는다");
  await escape();

  // 메뉴만 열었다 닫아도 초점은 + 만들기로 돌아온다.
  await openMenu();
  await escape();
  assert.equal(browser.document.querySelector('[role="menu"]'), null);
  assert.equal(browser.document.activeElement, trigger());
});

test("학생 + 만들기: 디깅 컬럼을 읽는 동안 연 창이 입력창으로 바뀐 뒤 닫아도 초점이 + 만들기로 돌아온다", async (context) => {
  at("/dashboard/student?section=today");
  const gate = Promise.withResolvers<void>();
  columnsGate = gate.promise;
  context.after(() => { columnsGate = null; });
  await render(context, <CreateMenu role="student" ownerId="student-1" displayName="민지" variant="sidebar" />);
  await openMenu();
  await choose("digging");
  assert.match(dialog()?.textContent ?? "", /불러오는 중입니다/u);
  await act(async () => gate.resolve());
  await settle();
  assert.equal(dialog()?.querySelector("h2")?.textContent, "트랙 추가");
  assert.doesNotMatch(dialog()?.textContent ?? "", /불러오는 중입니다/u, "읽기가 끝나면 입력창으로 바뀐다");
  await escape();
  await settle();
  assert.equal(dialog(), null);
  assert.equal(browser.document.activeElement, trigger());
});

test("학생 + 만들기: 주소 항목은 앱 안 이동으로 작성 화면을 열고, 같은 포탈 화면의 자유 제출은 주소만 바꾼다", async (context) => {
  at("/dashboard/student?section=today");
  const { useBusyNavigationGuard } = await import("@/lib/hooks/useBusyNavigationGuard");
  let setBusy: (busy: boolean) => void;
  function Form() {
    const [busy, set] = React.useState(true);
    setBusy = set;
    useBusyNavigationGuard(busy);
    return <CreateMenu role="student" ownerId="student-1" displayName="민지" variant="topbar" />;
  }
  await render(context, <Form />);
  const beforeRefresh = refreshes;
  await openMenu();
  await choose("note");
  assert.equal(pushed.length, 0, "업로드가 끝나기 전에 만들기로 이동하지 않는다");
  assert.equal(refreshes, beforeRefresh, "업로드 중인 화면을 다시 읽지 않는다");
  await act(async () => setBusy(false));
  assert.equal(trigger().getAttribute("aria-label"), "만들기");
  await openMenu();
  await choose("qna");
  assert.deepEqual(pushed, [`/dashboard/qna/new?returnTo=${encodeURIComponent("/dashboard/student?section=today")}`]);

  let popstates = 0;
  const onPop = () => { popstates += 1; };
  browser.addEventListener("popstate", onPop);
  context.after(() => browser.removeEventListener("popstate", onPop));
  await openMenu();
  await choose("free");
  assert.equal(pushed.length, 1, "같은 화면이라 서버 이동 없이");
  assert.equal(`${browser.location.pathname}${browser.location.search}`, "/dashboard/student?section=workspace&view=assignments");
  assert.equal(popstates, 1, "포탈 화면이 주소를 다시 읽는다");
  const focusRequest = await import("@/lib/free-submission-focus");
  assert.equal(focusRequest.hasFreeSubmissionFocusRequest(), true, "과제 보기가 열리면 자유 제출 칸에 초점을 두라는 요청이 남아 있다");
  focusRequest.clearFreeSubmissionFocusRequest();
  assert.equal(browser.document.activeElement, trigger());
});

const TARGETS: CreateMenuTargets = {
  students: [
    { id: "s-today", label: "김학생", meta: "오늘 14:00", todayAt: 1 },
    { id: "s-next", label: "박학생", meta: "다음 레슨 12.18", todayAt: null },
  ],
  groups: [{ id: "g-1", label: "화요 그룹", memberIds: ["s-today", "s-next"], meta: "오늘 19:00 · 김학생 · 박학생", todayAt: 2 }],
};

test("Stann + 만들기: 5개 항목, 대상은 같은 창에서 고르고 그룹 노트와 그룹 과제를 구분한다", async (context) => {
  at("/dashboard/admin?section=work");
  targets = TARGETS;
  await render(context, <CreateMenu role="admin" ownerId="admin-1" displayName="Stann" variant="sidebar" />);
  const menu = await openMenu();
  assert.deepEqual(menuLabels(menu), ["수업 노트", "레슨 예약", "과제 내기", "공지·글쓰기", "수강생 추가"]);
  assert.ok(targetLoads > 0, "메뉴를 열 때 대상을 미리 읽는다");

  await choose("lesson-note");
  const noteDialog = dialog();
  assert.ok(noteDialog);
  assert.match(noteDialog.textContent ?? "", /그룹 노트함께 보는 노트 하나/u);
  const noteRows = [...noteDialog.querySelectorAll("a")];
  assert.deepEqual(noteRows.map((row) => row.querySelector("span")?.textContent), ["화요 그룹", "김학생", "박학생"], "그룹, 그다음 오늘 레슨 학생이 위");
  const back = encodeURIComponent("/dashboard/admin?section=work");
  assert.equal(noteRows[0]?.getAttribute("href"), `/dashboard/admin/students/s-today/notes/new?space=group&returnTo=${back}`);
  assert.equal(noteRows[0]?.getAttribute("aria-label"), "화요 그룹 그룹 노트, 오늘 19:00");
  await escape();
  assert.equal(dialog(), null);
  assert.equal(browser.document.activeElement, trigger(), "대상 고르기를 닫으면 + 만들기로 초점이 돌아온다");

  await openMenu();
  await choose("assignment");
  const assignmentDialog = dialog();
  assert.ok(assignmentDialog);
  assert.match(assignmentDialog.textContent ?? "", /그룹 과제학생마다 따로 받음/u);
  const groupRow = assignmentDialog.querySelector("a");
  assert.equal(groupRow?.getAttribute("href"), `/dashboard/admin/students/s-today?tab=assignments&compose=task&returnTo=${back}&recipients=group`);
  await act(async () => { groupRow?.dispatchEvent(new browser.MouseEvent("click", { bubbles: true, cancelable: true, button: 0 })); });
  await settle();
  assert.deepEqual(pushed, [`/dashboard/admin/students/s-today?tab=assignments&compose=task&returnTo=${back}&recipients=group`]);
  assert.equal(dialog(), null, "고르면 창이 닫힌다");
});

test("Stann + 만들기: 학생 화면 안에서는 대상을 고르지 않고 그 학생의 작성 화면을 연다", async (context) => {
  at("/dashboard/admin/students/s-next?tab=notes");
  targets = TARGETS;
  await render(context, <CreateMenu role="admin" ownerId="admin-1" displayName="Stann" variant="topbar" />);
  await openMenu();
  await choose("lesson-note");
  assert.equal(dialog(), null, "대상 고르기 창 없이");
  const back = encodeURIComponent("/dashboard/admin/students/s-next?tab=notes");
  assert.deepEqual(pushed, [`/dashboard/admin/students/s-next/notes/new?returnTo=${back}`]);

  await openMenu();
  await choose("assignment");
  assert.equal(dialog(), null);
  assert.equal(pushed[1], `/dashboard/admin/students/s-next?tab=assignments&compose=task&returnTo=${back}`);

  // 레슨 예약은 그 학생으로 정해진 창을 연다(학생 고르기 칸 없음).
  await openMenu();
  await choose("lesson");
  const lessonDialog = dialog();
  assert.ok(lessonDialog);
  assert.equal(lessonDialog.querySelector('select[name="lessonStudentId"]'), null, "학생이 이미 정해져 있다");
  await escape();
  assert.equal(browser.document.activeElement, trigger());
});

test("그룹 과제로 연 과제 폼은 받는 학생이 그룹 전체로 골라져 있고, 손대지 않으면 보관하지 않는다", async (context) => {
  await render(context, (
    <AssignmentTaskForm
      actorId="admin-1"
      studentId="s-today"
      studentOptions={[{ id: "s-today", name: "김학생" }, { id: "s-next", name: "박학생" }, { id: "s-x", name: "최학생" }]}
      lessonGroup={{ name: "화요 그룹", memberIds: ["s-today", "s-next"] }}
      initialGroupAll
      onDone={() => {}}
      onCancel={() => {}}
    />
  ));
  const all = browser.document.querySelector('[data-group-all="true"]');
  assert.equal(all?.getAttribute("aria-checked"), "true");
  assert.ok([...browser.document.querySelectorAll("button")].some((button) => button.textContent?.includes("2명에게 과제 내기")));
  await settle();
  assert.equal(
    Object.keys(browser.localStorage).filter((key) => key.includes("assignment-task-new")).length,
    0,
    "처음 골라 둔 받는 학생만으로는 보관본을 만들지 않는다",
  );
});

function task(id: string, dueAt: string | null): UnifiedItem {
  return {
    id,
    type: "ASSIGNMENT",
    subType: "TASK",
    title: id,
    date: new Date(dueAt ?? "2026-12-01T00:00:00.000Z"),
    metadata: { taskId: id, dueAt },
    space: { studentId: "student-1", label: "민지" },
    source: { kind: "PORTAL", entity: "ASSIGNMENT_TASK", label: "포탈" },
  };
}

test("학생 홈: 오늘 할 것이 먼저이고 늦은·곧 마감 과제 → 도착 시각순 피드백(과제·디깅)·답변 순서다", async (context) => {
  at("/dashboard/student?section=today");
  const referenceTime = new Date("2026-12-17T03:00:00.000Z");
  const arrivals: StudentHomeArrival[] = [
    { kind: "assignmentFeedback", id: "a-1", title: "믹스셋 분석 1주차", arrivedAt: new Date("2026-12-16T00:00:00.000Z") },
    { kind: "diggingFeedback", id: "2026-12-14", title: "12.14 디깅", arrivedAt: new Date("2026-12-17T01:00:00.000Z") },
    { kind: "qnaAnswer", id: "q-1", title: "헤드폰 큐 볼륨은?", arrivedAt: new Date("2026-12-16T20:00:00.000Z") },
  ];
  const container = await render(context, (
    <TodaySection
      announcements={[]}
      unifiedItems={[task("늦은 과제", "2026-12-16T00:00:00.000Z"), task("곧 마감", "2026-12-18T00:00:00.000Z"), task("마감 없음", null)]}
      displayName="민지"
      referenceTime={referenceTime}
      pushOwnerId="student-1"
      arrivals={arrivals}
    />
  ));
  // 알림이 꺼진 기기의 안내 줄은 홈 내용 위에 따로 보인다.
  const sections = [...container.querySelectorAll("section:not([aria-labelledby='push-prompt-title']) h2")].map((heading) => heading.textContent ?? "");
  assert.match(sections[0] ?? "", /^오늘 할 것/u, "오늘 할 것이 맨 앞");
  const todo = [...container.querySelectorAll("section")].find((section) => /^오늘 할 것/u.test(section.querySelector("h2")?.textContent ?? ""));
  assert.ok(todo);
  const rows = [...todo.querySelectorAll("a")];
  assert.deepEqual(rows.map((row) => row.querySelector("span span")?.textContent), [
    "늦은 과제", "곧 마감", "12.14 디깅", "헤드폰 큐 볼륨은?", "믹스셋 분석 1주차", "마감 없음",
  ]);
  const digging = rows.find((row) => row.getAttribute("data-todo-kind") === "diggingFeedback");
  assert.match(digging?.getAttribute("href") ?? "", /^\/dashboard\/student\/digging\?returnTo=.+#digging-day-2026-12-14$/u, "디깅 피드백은 그 날짜로 연다");

  const links = [...container.querySelectorAll("a")].map((link) => link.textContent ?? "");
  for (const removed of ["캘린더 열기", "모든 노트", "전체 Q&A", "노트 쓰기", "질문하기", "디깅 추가", "새 노트"]) {
    assert.ok(!links.some((text) => text.trim() === removed), `${removed} 링크는 없다(사이드바·+ 만들기와 중복)`);
  }
  assert.equal(container.querySelector('nav[aria-label="빠른 기록"]'), null);
  const surveyOnly = await render(context, <TodaySection announcements={[]} unifiedItems={[]} displayName="민지"
    referenceTime={referenceTime} pushOwnerId="student-1"
    surveys={[{ id: "s1", title: "수업 설문", closesAt: new Date("2026-12-18T03:00:00Z") }]} />);
  const surveyLink = surveyOnly.querySelector('[data-todo-kind="survey"]');
  assert.equal(surveyLink?.getAttribute("href"), "/community/surveys/s1");
  assert.match(surveyLink?.textContent ?? "", /수업 설문.*12:00.*마감/u);
  assert.match(surveyOnly.textContent ?? "", /할 것 1개/u);
  await act(async () => { window.dispatchEvent(new CustomEvent(SURVEY_ANSWERED_EVENT, { detail: "s1" })); });
  assert.doesNotMatch(surveyOnly.textContent ?? "", /수업 설문|할 것 1개/u);
  assert.match(surveyOnly.textContent ?? "", /지금 낼 과제나 답할 설문/u);
  const failed = await render(context, <TodaySection announcements={[]} unifiedItems={[]} displayName="민지"
    referenceTime={referenceTime} pushOwnerId="student-1" arrivals={null} />);
  assert.match(failed.textContent ?? "", /피드백과 답변을 불러오지 못했습니다/u);
  assert.doesNotMatch(failed.textContent ?? "", /새로 도착한 피드백·답변이 없습니다/u);
  const before = refreshes;
  await act(async () => { [...failed.querySelectorAll("button")].find((button) => button.textContent === "다시 불러오기")!.click(); });
  assert.equal(refreshes, before + 1);
});

test("화면 안 중복 만들기 버튼: 일정 더 보기에 새 노트가 없다", () => {
  const source = readFileSync(join(process.cwd(), "src/components/student-portal/CalendarSection.tsx"), "utf8");
  const moreLinks = /const moreLinks = [\s\S]*? : \[\];/u.exec(source)?.[0] ?? "";
  assert.ok(moreLinks.length > 0);
  assert.doesNotMatch(moreLinks, /label: "새 노트"/u);
});

test("알림·홈의 디깅 피드백 주소(#digging-day-날짜)로 열면 학생 디깅 화면이 그 날짜 줄로 옮긴다", async (context) => {
  at("/dashboard/student/digging#digging-day-2026-11-20");
  const scrolled: string[] = [];
  const original = browser.Element.prototype.scrollIntoView;
  browser.Element.prototype.scrollIntoView = function (this: Element) { scrolled.push(this.id); };
  context.after(() => { browser.Element.prototype.scrollIntoView = original; });
  const feedback = (dugOn: string) => ({ dugOn, body: `${dugOn} 피드백`, createdAt: new Date("2026-12-01T00:00:00Z"), updatedAt: new Date("2026-12-01T00:00:00Z") });
  const { innerWidth: width, innerHeight: height } = browser;
  browser.happyDOM.setWindowSize({ width: 390, height: 664 });
  const recent = Array.from({ length: 12 }, (_, i) => feedback(`2026-12-${String(12 - i).padStart(2, "0")}`));
  const view = await render(context, <DiggingFeedbackList feedbacks={[...recent, feedback("2026-11-20")]} />);
  context.after(() => browser.happyDOM.setWindowSize({ width, height }));
  assert.ok(view.querySelector("#digging-day-2026-11-20"));
  assert.deepEqual(scrolled, ["digging-day-2026-11-20"]);
});

test("아이콘 레일 + 만들기: 44×44 버튼과 툴팁(Esc 해제)·메뉴 왕복 후 초점 복귀를 유지한다", async (context) => {
  at("/dashboard/admin?section=work");
  targets = TARGETS;
  await render(context, <CreateMenu role="admin" ownerId="admin-1" displayName="Stann" variant="sidebar" collapsed />);
  const button = trigger();
  assert.equal(button.getAttribute("aria-label"), "만들기");
  assert.match(button.className, /\bsize-11\b/u, "레일 만들기 버튼 44×44 누름 영역");

  await act(async () => {
    button.focus();
  });
  await settle();
  const tooltip = () => browser.document.querySelector('[role="tooltip"][data-rail-tooltip]');
  assert.equal(tooltip()?.textContent, "만들기");

  await escape();
  assert.equal(tooltip(), null, "Esc로 레일 툴팁을 닫는다");

  const menu = await openMenu();
  assert.deepEqual(menuLabels(menu), ["수업 노트", "레슨 예약", "과제 내기", "공지·글쓰기", "수강생 추가"]);
  assert.equal(tooltip(), null, "메뉴가 열리면 툴팁을 숨긴다");
  await escape();
  assert.equal(browser.document.querySelector('[role="menu"]'), null);
  assert.equal(browser.document.activeElement, button, "메뉴를 닫으면 레일 + 버튼으로 초점이 돌아온다");
});
