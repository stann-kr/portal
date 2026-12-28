import assert from "node:assert/strict";
import { test } from "node:test";
import { Window } from "happy-dom";
import React, { act } from "react";

test("업무함 피드백 대기 행의 확인: 행이 바로 빠지고 되돌리기는 확인을 취소해 다시 보이며, 실패하면 행을 되돌린다", async (context) => {
  const browserWindow = new Window({ url: "https://portal.test/dashboard/admin?section=work" });
  const names = [
    "window", "self", "document", "navigator", "Event", "CustomEvent", "KeyboardEvent", "PointerEvent", "Node", "Element", "HTMLElement",
    "HTMLInputElement", "MutationObserver", "ResizeObserver", "getComputedStyle", "requestAnimationFrame", "cancelAnimationFrame",
    "IS_REACT_ACT_ENVIRONMENT", "React",
  ] as const;
  const previous = new Map<string, PropertyDescriptor | undefined>();
  const values: Record<string, unknown> = {
    window: browserWindow,
    self: browserWindow,
    document: browserWindow.document,
    navigator: browserWindow.navigator,
    Event: browserWindow.Event,
    CustomEvent: browserWindow.CustomEvent,
    KeyboardEvent: browserWindow.KeyboardEvent,
    PointerEvent: browserWindow.PointerEvent,
    Node: browserWindow.Node,
    Element: browserWindow.Element,
    HTMLElement: browserWindow.HTMLElement,
    HTMLInputElement: browserWindow.HTMLInputElement,
    MutationObserver: browserWindow.MutationObserver,
    ResizeObserver: browserWindow.ResizeObserver,
    getComputedStyle: browserWindow.getComputedStyle.bind(browserWindow),
    requestAnimationFrame: browserWindow.requestAnimationFrame.bind(browserWindow),
    cancelAnimationFrame: browserWindow.cancelAnimationFrame.bind(browserWindow),
    IS_REACT_ACT_ENVIRONMENT: true,
    React,
  };
  for (const name of names) {
    previous.set(name, Object.getOwnPropertyDescriptor(globalThis, name));
    Object.defineProperty(globalThis, name, { configurable: true, writable: true, value: values[name] });
  }


  const { createRoot } = await import("react-dom/client");
  const { AdminWorkQueueSection } = await import("./AdminWorkQueueSection");
  const container = browserWindow.document.createElement("div");
  browserWindow.document.body.append(container);
  const root = createRoot(container as unknown as HTMLElement);
  context.after(async () => {
    await act(async () => root.unmount());
    browserWindow.close();
    for (const name of [...names].reverse()) {
      const descriptor = previous.get(name);
      if (descriptor) Object.defineProperty(globalThis, name, descriptor);
      else Reflect.deleteProperty(globalThis, name);
    }
  });

  const calls: [string, boolean][] = [];
  let failNext = false;
  const setReviewed = async (assignmentId: string, reviewed: boolean) => {
    calls.push([assignmentId, reviewed]);
    if (failNext) {
      failNext = false;
      return { success: false as const, error: "피드백이 달린 제출은 확인함으로 표시하지 않습니다." };
    }
    return { success: true as const, reviewedAt: reviewed ? new Date() : null };
  };
  const referenceTime = new Date("2026-11-09T00:00:00.000Z");
  const pending = [
    { id: "a1", mediaUrl: null, taskTitle: "테크노 셋 #2", submittedAt: new Date("2026-10-23T12:40:00.000Z"), studentId: "s1", studentName: "김학생", studentEmail: "kim@example.test" },
    { id: "a2", mediaUrl: null, taskTitle: "하우스 롱셋", submittedAt: new Date("2026-10-24T12:40:00.000Z"), studentId: "s2", studentName: "이학생", studentEmail: "lee@example.test" },
  ];
  const students = [{
    id: "s1", email: "kim@example.test", displayName: "김학생", createdAt: null, currentModule: null,
    nextLessonDate: new Date("2026-11-12T10:00:00.000Z"), pendingFeedbackCount: 1, openQnaCount: 0,
  }];
  const render = (rows = pending) => act(async () => {
    root.render(React.createElement(AdminWorkQueueSection, {
      students,
      threads: [],
      pendingAssignments: rows,
      referenceTime,
      onOpenSchedule: () => undefined,
      pushOwnerId: "admin-1",
      queueLessons: [{ id: "l-today", studentId: "s1", at: new Date("2026-11-09T05:00:00.000Z") }],
      dayNotes: [{ id: "note-1", title: "4회차", studentId: "s1", groupId: null }],
      setReviewed,
    }));
  });
  await render();
  const flush = () => act(async () => { await new Promise((resolve) => setTimeout(resolve, 20)); });
  const ackButton = (title: string) => {
    const name = pending.find((row) => row.taskTitle === title)?.studentName;
    return container.querySelector(`button[aria-label="${name} ${title} 확인함으로 표시"]`) as HTMLButtonElement | null;
  };
  const rowLinks = () => [...container.querySelectorAll('a[href*="/dashboard/student/assignments/"]')].map((link) => link.getAttribute("href"));

  assert.deepEqual(rowLinks(), [
    "/dashboard/student/assignments/a1?from=work&returnTo=%2Fdashboard%2Fadmin%3Fsection%3Dwork",
    "/dashboard/student/assignments/a2?from=work&returnTo=%2Fdashboard%2Fadmin%3Fsection%3Dwork",
  ], "업무함에서 연 과제는 다음 항목으로 이어지게 from=work를 붙인다");
  // 오늘 레슨 줄: 그 날 노트가 하나면 "수업 열기"가 그 노트를 연다.
  const openLesson = container.querySelector('a[aria-label="김학생 14:00 수업 열기"]');
  assert.equal(openLesson?.getAttribute("href"), "/dashboard/notes/note-1?returnTo=%2Fdashboard%2Fadmin%3Fsection%3Dwork");
  // 종류 칩은 button과 aria-pressed를 쓰고 휴대폰에서도 숨기지 않는다.
  const chips = [...container.querySelectorAll('[role="group"][aria-label="처리할 일 종류"] button')];
  assert.deepEqual(chips.map((chip) => chip.textContent), ["전체2", "피드백2", "질문0", "디깅0", "멘션0"]);
  assert.equal(chips[0]?.getAttribute("aria-pressed"), "true");

  // 확인: 행이 바로 빠지고 되돌리기 안내가 보인다.
  await act(async () => { ackButton("테크노 셋 #2")?.click(); });
  assert.equal(ackButton("테크노 셋 #2"), null, "확인한 행은 목록에서 빠진다");
  await flush();
  assert.deepEqual(calls, [["a1", true]]);
  const status = container.querySelector('[role="status"]');
  assert.match(status?.textContent ?? "", /'테크노 셋 #2'를 확인함으로 표시했습니다/u);
  const undo = [...container.querySelectorAll("button")].find((button) => button.textContent === "되돌리기");
  assert.ok(undo);

  // 되돌리기: 확인을 취소하고 행이 돌아온다.
  await act(async () => { undo.click(); });
  await flush();
  assert.deepEqual(calls, [["a1", true], ["a1", false]]);
  assert.ok(ackButton("테크노 셋 #2"), "되돌리면 행이 다시 보인다");
  assert.equal(container.querySelector('[role="status"]')?.textContent ?? "", "");

  // 서버가 거절하면 행을 되돌리고 이유를 알린다.
  const alertRegion = container.querySelector('[role="alert"]');
  assert.ok(alertRegion, "alert 영역은 안내가 없을 때도 붙어 있다");
  assert.equal(alertRegion.textContent, "");
  assert.equal(container.querySelector('[role="status"]'), status, "status 영역도 그대로 붙어 있다");
  failNext = true;
  await act(async () => { ackButton("하우스 롱셋")?.click(); });
  await flush();
  assert.ok(ackButton("하우스 롱셋"), "실패하면 행이 돌아온다");
  assert.match(container.querySelector('[role="alert"]')?.textContent ?? "", /피드백이 달린 제출/u);
  assert.equal(container.querySelector('[role="alert"]'), alertRegion, "role을 바꾸지 않고 같은 alert 영역의 글만 바꾼다");
  assert.equal(status?.textContent ?? "", "", "오류는 status 영역에서 읽지 않는다");

  // 되돌리기 저장이 실패하면 서버는 여전히 확인함이므로 행을 다시 빼고 이유를 알린다.
  await act(async () => { ackButton("테크노 셋 #2")?.click(); });
  await flush();
  failNext = true;
  const undoAgain = [...container.querySelectorAll("button")].find((button) => button.textContent === "되돌리기");
  assert.ok(undoAgain);
  await act(async () => { undoAgain.click(); });
  await flush();
  assert.deepEqual(calls.slice(-2), [["a1", true], ["a1", false]]);
  assert.equal(ackButton("테크노 셋 #2"), null, "취소를 저장하지 못하면 행을 다시 뺀다");
  assert.match(container.querySelector('[role="alert"]')?.textContent ?? "", /피드백이 달린 제출/u);

  // 안내가 보이는 사이 다른 행을 확인하면 되돌리기는 마지막 행을 가리키고 앞 행은 확인함으로 남는다.
  await act(async () => { ackButton("하우스 롱셋")?.click(); });
  await flush();
  assert.match(container.querySelector('[role="status"]')?.textContent ?? "", /'하우스 롱셋'를 확인함으로 표시했습니다/u);
  const undoLatest = [...container.querySelectorAll("button")].find((button) => button.textContent === "되돌리기");
  await act(async () => { undoLatest?.click(); });
  await flush();
  assert.deepEqual(calls.at(-1), ["a2", false]);
  assert.ok(ackButton("하우스 롱셋"), "마지막 행이 돌아온다");
  assert.equal(ackButton("테크노 셋 #2"), null, "앞 행은 확인함으로 남는다");

  await render(pending.slice(1));
  await render(pending);
  assert.ok(ackButton("테크노 셋 #2"), "학생이 고쳐 다시 낸 같은 제출은 새 대기 목록에 보인다");
  assert.equal(chips[1]?.textContent, "피드백2");
});

test("업무함 확인: 앞 행 저장이 늦게 실패해도 다른 행의 되돌리기를 가리지 않고, 같은 행의 늦은 결과는 최신 요청을 뒤집지 않는다", async (context) => {
  const browserWindow = new Window({ url: "https://portal.test/dashboard/admin?section=work" });
  const names = [
    "window", "self", "document", "navigator", "Event", "CustomEvent", "KeyboardEvent", "PointerEvent", "Node", "Element", "HTMLElement",
    "HTMLInputElement", "MutationObserver", "ResizeObserver", "getComputedStyle", "requestAnimationFrame", "cancelAnimationFrame",
    "IS_REACT_ACT_ENVIRONMENT", "React",
  ] as const;
  const previous = new Map<string, PropertyDescriptor | undefined>();
  const values: Record<string, unknown> = {
    window: browserWindow,
    self: browserWindow,
    document: browserWindow.document,
    navigator: browserWindow.navigator,
    Event: browserWindow.Event,
    CustomEvent: browserWindow.CustomEvent,
    KeyboardEvent: browserWindow.KeyboardEvent,
    PointerEvent: browserWindow.PointerEvent,
    Node: browserWindow.Node,
    Element: browserWindow.Element,
    HTMLElement: browserWindow.HTMLElement,
    HTMLInputElement: browserWindow.HTMLInputElement,
    MutationObserver: browserWindow.MutationObserver,
    ResizeObserver: browserWindow.ResizeObserver,
    getComputedStyle: browserWindow.getComputedStyle.bind(browserWindow),
    requestAnimationFrame: browserWindow.requestAnimationFrame.bind(browserWindow),
    cancelAnimationFrame: browserWindow.cancelAnimationFrame.bind(browserWindow),
    IS_REACT_ACT_ENVIRONMENT: true,
    React,
  };
  for (const name of names) {
    previous.set(name, Object.getOwnPropertyDescriptor(globalThis, name));
    Object.defineProperty(globalThis, name, { configurable: true, writable: true, value: values[name] });
  }
  const { createRoot } = await import("react-dom/client");
  const { AdminWorkQueueSection } = await import("./AdminWorkQueueSection");
  const container = browserWindow.document.createElement("div");
  browserWindow.document.body.append(container);
  const root = createRoot(container as unknown as HTMLElement);
  context.after(async () => {
    await act(async () => root.unmount());
    browserWindow.close();
    for (const name of [...names].reverse()) {
      const descriptor = previous.get(name);
      if (descriptor) Object.defineProperty(globalThis, name, descriptor);
      else Reflect.deleteProperty(globalThis, name);
    }
  });

  type Result = { success: true; reviewedAt: Date | null } | { success: false; error: string };
  const calls: [string, boolean][] = [];
  // 늦게 끝낼 요청을 이름으로 잡아 둔다. 나머지는 바로 성공한다.
  const held = new Map<string, (result: Result) => void>();
  let holdNext: string | null = null;
  const setReviewed = (assignmentId: string, reviewed: boolean) => new Promise<Result>((resolve) => {
    calls.push([assignmentId, reviewed]);
    if (holdNext) {
      held.set(holdNext, resolve);
      holdNext = null;
      return;
    }
    resolve({ success: true, reviewedAt: reviewed ? new Date() : null });
  });
  const pending = [
    { id: "a1", mediaUrl: null, taskTitle: "테크노 셋 #2", submittedAt: new Date("2026-10-23T12:40:00.000Z"), studentId: "s1", studentName: "김학생", studentEmail: "kim@example.test" },
    { id: "a2", mediaUrl: null, taskTitle: "하우스 롱셋", submittedAt: new Date("2026-10-24T12:40:00.000Z"), studentId: "s2", studentName: "이학생", studentEmail: "lee@example.test" },
    { id: "a3", mediaUrl: null, taskTitle: "딥하우스 믹스", submittedAt: new Date("2026-10-25T12:40:00.000Z"), studentId: "s3", studentName: "박학생", studentEmail: "park@example.test" },
  ];
  await act(async () => {
    root.render(React.createElement(AdminWorkQueueSection, {
      students: [],
      threads: [],
      pendingAssignments: pending,
      referenceTime: new Date("2026-11-09T00:00:00.000Z"),
      onOpenSchedule: () => undefined,
      pushOwnerId: "admin-1",
      setReviewed,
    }));
  });
  const flush = () => act(async () => { await new Promise((resolve) => setTimeout(resolve, 20)); });
  const ackButton = (title: string) => {
    const name = pending.find((row) => row.taskTitle === title)?.studentName;
    return container.querySelector(`button[aria-label="${name} ${title} 확인함으로 표시"]`) as HTMLButtonElement | null;
  };
  const undoButton = () => [...container.querySelectorAll("button")].find((button) => button.textContent === "되돌리기");
  const alertText = () => container.querySelector('[role="alert"]')?.textContent ?? "";

  // A 확인(늦게 실패) → B 확인 → A 실패 도착: A는 돌아오고 B의 되돌리기는 남는다.
  holdNext = "a1-ack";
  await act(async () => { ackButton("테크노 셋 #2")?.click(); });
  await act(async () => { ackButton("하우스 롱셋")?.click(); });
  await flush();
  assert.match(container.querySelector('[role="status"]')?.textContent ?? "", /'하우스 롱셋'/u);
  await act(async () => held.get("a1-ack")?.({ success: false, error: "피드백이 달린 제출은 확인함으로 표시하지 않습니다." }));
  await flush();
  assert.ok(ackButton("테크노 셋 #2"), "실패한 앞 행은 바로 돌아온다");
  assert.ok(undoButton(), "다른 행의 되돌리기는 남는다");
  assert.equal(alertText(), "", "오류는 되돌리기 안내를 덮지 않고 기다린다");
  await act(async () => { undoButton()?.click(); });
  await flush();
  assert.deepEqual(calls.at(-1), ["a2", false]);
  assert.ok(ackButton("하우스 롱셋"));
  assert.match(alertText(), /피드백이 달린 제출/u, "되돌리기 뒤 미뤄 둔 오류를 알린다");

  // 같은 행: 확인(늦게 네트워크 실패) → 되돌리기 → 다시 확인. 늦은 실패가 마지막 확인을 뒤집지 않는다.
  holdNext = "a1-first";
  await act(async () => { ackButton("테크노 셋 #2")?.click(); });
  await act(async () => { undoButton()?.click(); });
  await act(async () => { ackButton("테크노 셋 #2")?.click(); });
  await act(async () => held.get("a1-first")?.({ success: false, error: "네트워크 오류" }));
  await flush();
  assert.deepEqual(calls.slice(-3), [["a1", true], ["a1", false], ["a1", true]], "서버에는 보낸 순서대로 간다");
  assert.equal(ackButton("테크노 셋 #2"), null, "마지막 의도(확인함)대로 행은 빠져 있다");
  assert.match(container.querySelector('[role="status"]')?.textContent ?? "", /'테크노 셋 #2'/u, "마지막 확인의 되돌리기 안내가 남는다");
  assert.ok(undoButton());

  // 미뤄 둔 오류의 행을 다시 확인해 성공하면 그 옛 오류는 버린다: 안내가 닫혀도 방금 성공한 동작에 실패를 알리지 않는다.
  holdNext = "a2-late";
  await act(async () => { ackButton("하우스 롱셋")?.click(); });
  await act(async () => { ackButton("딥하우스 믹스")?.click(); });
  await flush();
  await act(async () => held.get("a2-late")?.({ success: false, error: "네트워크 오류로 확인함으로 표시하지 못했습니다." }));
  await flush();
  assert.ok(ackButton("하우스 롱셋"), "실패한 행은 돌아온다");
  assert.equal(alertText(), "", "오류는 다른 행의 안내 뒤로 미뤄진다");
  await act(async () => { ackButton("하우스 롱셋")?.click(); });
  await flush();
  assert.equal(ackButton("하우스 롱셋"), null, "다시 확인해 이번에는 성공했다");
  await act(async () => { undoButton()?.click(); });
  assert.equal(alertText(), "", "안내를 닫아도 버린 옛 실패를 알리지 않는다");
  await flush();
  assert.deepEqual(calls.slice(-4), [["a2", true], ["a3", true], ["a2", true], ["a2", false]]);
  assert.ok(ackButton("하우스 롱셋"), "되돌리기로 다시 보인다");
  assert.equal(alertText(), "");
});

test("업무함 오늘 레슨: KST 하루 전체를 보고 그룹은 한 줄로 묶으며, 수업 열기는 노트 수에 따라 작성·열기·고르기를 한다", async (context) => {
  const browserWindow = new Window({ url: "https://portal.test/dashboard/admin?section=work" });
  const values: Record<string, unknown> = {
    window: browserWindow,
    self: browserWindow,
    document: browserWindow.document,
    navigator: browserWindow.navigator,
    Event: browserWindow.Event,
    CustomEvent: browserWindow.CustomEvent,
    KeyboardEvent: browserWindow.KeyboardEvent,
    PointerEvent: browserWindow.PointerEvent,
    Node: browserWindow.Node,
    Element: browserWindow.Element,
    HTMLElement: browserWindow.HTMLElement,
    HTMLInputElement: browserWindow.HTMLInputElement,
    MutationObserver: browserWindow.MutationObserver,
    ResizeObserver: browserWindow.ResizeObserver,
    getComputedStyle: browserWindow.getComputedStyle.bind(browserWindow),
    requestAnimationFrame: browserWindow.requestAnimationFrame.bind(browserWindow),
    cancelAnimationFrame: browserWindow.cancelAnimationFrame.bind(browserWindow),
    IS_REACT_ACT_ENVIRONMENT: true,
    React,
  };
  const previous = new Map<string, PropertyDescriptor | undefined>();
  for (const name of Object.keys(values)) {
    previous.set(name, Object.getOwnPropertyDescriptor(globalThis, name));
    Object.defineProperty(globalThis, name, { configurable: true, writable: true, value: values[name] });
  }
  const { createRoot } = await import("react-dom/client");
  const { AdminWorkQueueSection } = await import("./AdminWorkQueueSection");
  const container = browserWindow.document.createElement("div");
  browserWindow.document.body.append(container);
  const root = createRoot(container as unknown as HTMLElement);
  context.after(async () => {
    await act(async () => root.unmount());
    browserWindow.close();
    for (const name of [...Object.keys(values)].reverse()) {
      const descriptor = previous.get(name);
      if (descriptor) Object.defineProperty(globalThis, name, descriptor);
      else Reflect.deleteProperty(globalThis, name);
    }
  });

  // 기준: 11.20 15:00 KST. 09:00 수업은 이미 시작했지만 오늘 레슨에 남는다.
  const referenceTime = new Date("2026-11-20T06:00:00.000Z");
  const student = (id: string, name: string, at: string | null) => ({
    id, email: `${id}@example.test`, displayName: name, createdAt: null, currentModule: null,
    nextLessonDate: at ? new Date(at) : null, pendingFeedbackCount: 0, openQnaCount: 0,
  });
  const students = [
    student("s-kim", "김학생", "2026-11-22T10:00:00.000Z"),
    student("s-lee", "이학생", null),
    student("s-park", "박학생", null),
    // 연결된 바깥 일정으로 정해진 다음 레슨이 오늘이면 오늘 레슨에 더한다.
    student("s-choi", "최학생", "2026-11-20T11:00:00.000Z"),
  ];
  const groups = [{ id: "g-tue", name: "화요일반", memberIds: ["s-kim", "s-lee"] }];
  const queueLessons = [
    { id: "l1", studentId: "s-park", at: new Date("2026-11-20T00:00:00.000Z") },
    { id: "l2", studentId: "s-kim", at: new Date("2026-11-20T10:00:00.000Z") },
    { id: "l3", studentId: "s-lee", at: new Date("2026-11-20T10:00:00.000Z") },
    { id: "connected:earlier", studentId: "s-choi", at: new Date("2026-11-20T01:00:00.000Z") },
    { id: "connected:next", studentId: "s-choi", at: new Date("2026-11-20T11:00:00.000Z") },
    { id: "second", studentId: "s-park", at: new Date("2026-11-22T05:00:00.000Z") },
    { id: "outside", studentId: "s-park", at: new Date("2026-11-28T05:00:00.000Z") },
    // 학생 목록에 없는 학생은 뺀다.
    { id: "l4", studentId: "s-gone", at: new Date("2026-11-20T03:00:00.000Z") },
  ];
  const render = (dayNotes: { id: string; title: string; studentId: string | null; groupId: string | null }[]) => act(async () => {
    root.render(React.createElement(AdminWorkQueueSection, {
      students,
      threads: [],
      pendingAssignments: [],
      referenceTime,
      onOpenSchedule: () => undefined,
      pushOwnerId: "admin-1",
      queueLessons,
      dayNotes,
      lessonGroups: groups,
    }));
  });
  await render([]);
  const rows = () => [...container.querySelectorAll('section[aria-labelledby="today-lesson-heading"] ul > li')];
  assert.deepEqual(rows().map((row) => row.querySelector(".font-mono")?.textContent), ["09:00", "10:00", "19:00", "20:00"]);
  assert.ok(container.querySelector('a[aria-label="최학생 10:00 수업 열기"]'));
  assert.match(rows()[2]!.textContent ?? "", /화요일반김학생 · 이학생/u);
  assert.equal(container.querySelector("#today-lesson-heading")?.parentElement?.textContent?.includes("4"), true);
  // 노트가 없으면 날짜를 채운 작성 화면을 연다(그룹은 저장 위치 그룹 노트).
  assert.equal(
    container.querySelector('a[aria-label="화요일반 19:00 수업 열기"]')?.getAttribute("href"),
    "/dashboard/admin/students/s-kim/notes/new?date=2026-11-20&space=group&returnTo=%2Fdashboard%2Fadmin%3Fsection%3Dwork",
  );
  assert.equal(
    container.querySelector('a[aria-label="박학생 09:00 수업 열기"]')?.getAttribute("href"),
    "/dashboard/admin/students/s-park/notes/new?date=2026-11-20&returnTo=%2Fdashboard%2Fadmin%3Fsection%3Dwork",
  );
  // 지금 할 수업(다음 수업)만 주 버튼이다.
  assert.match(container.querySelector('a[aria-label="화요일반 19:00 수업 열기"]')?.getAttribute("class") ?? "", /bg-foreground/u);
  assert.doesNotMatch(container.querySelector('a[aria-label="박학생 09:00 수업 열기"]')?.getAttribute("class") ?? "", /bg-foreground/u);
  // 메모는 메모 보드를 그 학생·날짜로 연다. 오늘이면 날짜를 주소에 남기지 않는 규칙은 메모 화면이 정한다.
  assert.equal(
    container.querySelector('a[aria-label="박학생 09:00 메모"]')?.getAttribute("href"),
    "/dashboard/admin/memos?date=2026-11-20&student=s-park",
  );
  // 이번 주 레슨: 오늘 수업이 있어도 모레 수업은 이번 주 줄에 보인다.
  const week = container.querySelector('section[aria-labelledby="week-lesson-heading"]')?.textContent ?? "";
  assert.match(week, /김학생 19:00/u);
  assert.equal(week.match(/박학생 14:00/gu)?.length, 1, "7일 밖 레슨은 뺀다");
  assert.doesNotMatch(week, /최학생/u, "오늘 레슨은 이번 주 줄에서 뺀다");

  // 노트가 하나면 그 노트를, 여럿이면 개인·그룹과 제목을 보이고 고르게 한다.
  await render([
    { id: "n-park", title: "4회차", studentId: "s-park", groupId: null },
    { id: "n-group", title: "그룹 3회차", studentId: null, groupId: "g-tue" },
    { id: "n-kim", title: "김학생 개인", studentId: "s-kim", groupId: null },
  ]);
  assert.equal(
    container.querySelector('a[aria-label="박학생 09:00 수업 열기"]')?.getAttribute("href"),
    "/dashboard/notes/n-park?returnTo=%2Fdashboard%2Fadmin%3Fsection%3Dwork",
  );
  assert.equal(
    container.querySelector('a[aria-label="화요일반 19:00 수업 열기"]')?.getAttribute("href"),
    "/dashboard/notes/n-group?returnTo=%2Fdashboard%2Fadmin%3Fsection%3Dwork",
    "그룹 줄은 그 그룹의 노트만 본다",
  );
  await render([
    { id: "n-park", title: "4회차", studentId: "s-park", groupId: null },
    { id: "n-park-2", title: "보충", studentId: "s-park", groupId: null },
  ]);
  const trigger = container.querySelector('button[aria-label="박학생 09:00 수업 열기, 노트 2개 중 고르기"]');
  assert.ok(trigger, "같은 날 노트가 여럿이면 고르는 메뉴를 연다");
  assert.equal(trigger.getAttribute("aria-haspopup"), "menu");
});

test("업무함 처리할 일: 피드백·질문·디깅·멘션을 한 목록에 두고 칩은 종류별 전체 개수로 세며 고른 종류만 보인다", async (context) => {
  const browserWindow = new Window({ url: "https://portal.test/dashboard/admin?section=work" });
  const values: Record<string, unknown> = {
    window: browserWindow,
    self: browserWindow,
    document: browserWindow.document,
    navigator: browserWindow.navigator,
    Event: browserWindow.Event,
    CustomEvent: browserWindow.CustomEvent,
    KeyboardEvent: browserWindow.KeyboardEvent,
    PointerEvent: browserWindow.PointerEvent,
    Node: browserWindow.Node,
    Element: browserWindow.Element,
    HTMLElement: browserWindow.HTMLElement,
    HTMLInputElement: browserWindow.HTMLInputElement,
    MutationObserver: browserWindow.MutationObserver,
    ResizeObserver: browserWindow.ResizeObserver,
    getComputedStyle: browserWindow.getComputedStyle.bind(browserWindow),
    requestAnimationFrame: browserWindow.requestAnimationFrame.bind(browserWindow),
    cancelAnimationFrame: browserWindow.cancelAnimationFrame.bind(browserWindow),
    IS_REACT_ACT_ENVIRONMENT: true,
    React,
  };
  const previous = new Map<string, PropertyDescriptor | undefined>();
  for (const name of Object.keys(values)) {
    previous.set(name, Object.getOwnPropertyDescriptor(globalThis, name));
    Object.defineProperty(globalThis, name, { configurable: true, writable: true, value: values[name] });
  }
  const { createRoot } = await import("react-dom/client");
  const { AdminWorkQueueSection } = await import("./AdminWorkQueueSection");
  const container = browserWindow.document.createElement("div");
  browserWindow.document.body.append(container);
  const root = createRoot(container as unknown as HTMLElement);
  context.after(async () => {
    await act(async () => root.unmount());
    browserWindow.close();
    for (const name of [...Object.keys(values)].reverse()) {
      const descriptor = previous.get(name);
      if (descriptor) Object.defineProperty(globalThis, name, descriptor);
      else Reflect.deleteProperty(globalThis, name);
    }
  });

  const referenceTime = new Date("2026-11-20T06:00:00.000Z");
  const students = [{
    id: "s1", email: "kim@example.test", displayName: "김학생", createdAt: null, currentModule: null,
    nextLessonDate: null, pendingFeedbackCount: 1, openQnaCount: 1,
  }];
  const opened: string[] = [];
  await act(async () => {
    root.render(React.createElement(AdminWorkQueueSection, {
      students,
      threads: [
        { id: "t1", title: "BPM이 다른 곡", status: "OPEN", createdAt: new Date("2026-11-20T03:00:00.000Z"), updatedAt: new Date("2026-11-20T03:00:00.000Z"), studentId: "s1", studentName: "김학생", studentEmail: "kim@example.test" },
        { id: "t2", title: "답한 질문", status: "ANSWERED", createdAt: null, updatedAt: null, studentId: "s1", studentName: "김학생", studentEmail: "kim@example.test" },
      ],
      pendingAssignments: [
        { id: "a1", mediaUrl: null, taskTitle: "믹스셋 2주차", submittedAt: new Date("2026-11-19T03:00:00.000Z"), studentId: "s1", studentName: "김학생", studentEmail: "kim@example.test" },
      ],
      diggingDays: [{ studentId: "s1", dugOn: "2026-11-14", trackCount: 5, playlistCount: 0, nameCount: 0 }],
      diggingTotal: 3,
      mentions: [{ id: "m1", postId: "p1", commentId: null, postTitle: "이번 주 셋리스트", authorName: "박학생", excerpt: "", createdAt: new Date("2026-11-20T05:00:00.000Z") }],
      mentionTotal: 25,
      referenceTime,
      onOpenSchedule: () => undefined,
      pushOwnerId: "admin-1",
      setReviewed: async () => {
        opened.push("ack");
        return { success: true as const, reviewedAt: new Date() };
      },
    }));
  });
  const chips = () => [...container.querySelectorAll('[role="group"][aria-label="처리할 일 종류"] button')];
  // 디깅·멘션은 목록에 다 싣지 않아도 서버가 센 전체 수로 센다. 답한 질문은 넣지 않는다.
  assert.deepEqual(chips().map((chip) => chip.textContent), ["전체30", "피드백1", "질문1", "디깅3", "멘션25"]);
  const tags = () => [...container.querySelectorAll('section[aria-labelledby="work-items-heading"] li')].map((row) => row.firstElementChild?.textContent);
  assert.deepEqual(tags(), ["피드백", "질문", "디깅", "멘션"], "종류 순서로 한 목록");
  assert.equal(
    container.querySelector('a[aria-label="김학생 질문 “BPM이 다른 곡” 답하기"]')?.getAttribute("href"),
    "/dashboard/qna/t1?from=work&returnTo=%2Fdashboard%2Fadmin%3Fsection%3Dwork",
  );
  assert.equal(
    container.querySelector('a[aria-label$="디깅 보기"]')?.getAttribute("href"),
    "/dashboard/admin/students/s1?tab=digging#digging-day-2026-11-14",
  );

  await act(async () => (chips()[2] as unknown as HTMLButtonElement).click());
  assert.equal(chips()[2]?.getAttribute("aria-pressed"), "true");
  assert.equal(chips()[0]?.getAttribute("aria-pressed"), "false");
  assert.deepEqual(tags(), ["질문"]);

  // 멘션을 열면 목록과 숫자에서 빠진다.
  await act(async () => (chips()[4] as unknown as HTMLButtonElement).click());
  const mentionLink = container.querySelector('a[aria-label="박학생 ‘이번 주 셋리스트’ 멘션 열기"]') as HTMLAnchorElement | null;
  assert.equal(mentionLink?.getAttribute("href"), "/community/p1");
  await act(async () => {
    mentionLink?.addEventListener("click", (event) => event.preventDefault(), { once: true });
    mentionLink?.click();
  });
  assert.equal(chips()[4]?.textContent, "멘션24");
  assert.deepEqual(tags(), [], "읽은 멘션은 목록에서 빠진다");
  assert.match(container.querySelector('section[aria-labelledby="work-items-heading"]')?.textContent ?? "", /멘션 처리할 일이 없습니다/u);
});

test("업무함 디깅 줄의 확인: 줄이 바로 빠지고 칩 수가 줄며, 되돌리기는 확인을 취소하고, 디깅 칩의 모두 확인은 한꺼번에 표시·되돌린다", async (context) => {
  const browserWindow = new Window({ url: "https://portal.test/dashboard/admin?section=work" });
  const values: Record<string, unknown> = {
    window: browserWindow,
    self: browserWindow,
    document: browserWindow.document,
    navigator: browserWindow.navigator,
    Event: browserWindow.Event,
    CustomEvent: browserWindow.CustomEvent,
    KeyboardEvent: browserWindow.KeyboardEvent,
    PointerEvent: browserWindow.PointerEvent,
    Node: browserWindow.Node,
    Element: browserWindow.Element,
    HTMLElement: browserWindow.HTMLElement,
    HTMLInputElement: browserWindow.HTMLInputElement,
    MutationObserver: browserWindow.MutationObserver,
    ResizeObserver: browserWindow.ResizeObserver,
    getComputedStyle: browserWindow.getComputedStyle.bind(browserWindow),
    requestAnimationFrame: browserWindow.requestAnimationFrame.bind(browserWindow),
    cancelAnimationFrame: browserWindow.cancelAnimationFrame.bind(browserWindow),
    IS_REACT_ACT_ENVIRONMENT: true,
    React,
  };
  const previous = new Map<string, PropertyDescriptor | undefined>();
  for (const name of Object.keys(values)) {
    previous.set(name, Object.getOwnPropertyDescriptor(globalThis, name));
    Object.defineProperty(globalThis, name, { configurable: true, writable: true, value: values[name] });
  }
  const { createRoot } = await import("react-dom/client");
  const { AdminWorkQueueSection } = await import("./AdminWorkQueueSection");
  const container = browserWindow.document.createElement("div");
  browserWindow.document.body.append(container);
  const root = createRoot(container as unknown as HTMLElement);
  context.after(async () => {
    await act(async () => root.unmount());
    browserWindow.close();
    for (const name of [...Object.keys(values)].reverse()) {
      const descriptor = previous.get(name);
      if (descriptor) Object.defineProperty(globalThis, name, descriptor);
      else Reflect.deleteProperty(globalThis, name);
    }
  });

  const calls: string[] = [];
  let failNext = false;
  const respond = (call: string) => {
    calls.push(call);
    if (failNext) {
      failNext = false;
      return Promise.resolve({ success: false as const, error: "학생을 찾을 수 없습니다. 목록을 새로고침해 주세요." });
    }
    return Promise.resolve({ success: true as const });
  };
  const days = [
    { studentId: "s1", dugOn: "2026-11-14", trackCount: 5, playlistCount: 0, nameCount: 0 },
    { studentId: "s2", dugOn: "2026-11-15", trackCount: 0, playlistCount: 1, nameCount: 0 },
  ];
  let ackedAll: { studentId: string; dugOn: string }[] = [];
  const diggingAck = {
    ack: (studentId: string, dugOn: string) => respond(`ack ${studentId} ${dugOn}`),
    unack: (studentId: string, dugOn: string) => respond(`unack ${studentId} ${dugOn}`),
    ackAll: async () => {
      calls.push("ackAll");
      ackedAll = days.map(({ studentId, dugOn }) => ({ studentId, dugOn }));
      return { success: true as const, days: ackedAll };
    },
    unackMany: (list: { studentId: string; dugOn: string }[]) => respond(`unackMany ${list.map((day) => day.dugOn).join(",")}`),
  };
  const student = (id: string, name: string) => ({
    id, email: `${id}@example.test`, displayName: name, createdAt: null, currentModule: null,
    nextLessonDate: null, pendingFeedbackCount: 0, openQnaCount: 0,
  });
  const renderDays = (rows = days) => act(async () => {
    root.render(React.createElement(AdminWorkQueueSection, {
      students: [student("s1", "김학생"), student("s2", "이학생")],
      threads: [],
      pendingAssignments: [],
      diggingDays: rows,
      diggingTotal: rows.length,
      referenceTime: new Date("2026-11-20T06:00:00.000Z"),
      onOpenSchedule: () => undefined,
      pushOwnerId: "admin-1",
      diggingAck,
    }));
  });
  await renderDays();
  const flush = () => act(async () => { await new Promise((resolve) => setTimeout(resolve, 20)); });
  const chips = () => [...container.querySelectorAll('[role="group"][aria-label="처리할 일 종류"] button')];
  const ackButtons = () => [...container.querySelectorAll('button[aria-label$="디깅 확인함으로 표시"]')] as unknown as HTMLButtonElement[];
  const undoButton = () => [...container.querySelectorAll("button")].find((button) => button.textContent === "되돌리기");
  const statusText = () => container.querySelector('[role="status"]')?.textContent ?? "";
  const alertText = () => container.querySelector('[role="alert"]')?.textContent ?? "";
  const allButton = () => [...container.querySelectorAll("button")].find((button) => button.textContent === "모두 확인");

  assert.equal(ackButtons().length, 2, "디깅 줄마다 확인 버튼이 있다");
  assert.equal(allButton(), undefined, "모두 확인은 디깅 칩을 골랐을 때만 보인다");
  assert.deepEqual(chips().map((chip) => chip.textContent), ["전체2", "피드백0", "질문0", "디깅2", "멘션0"]);

  // 한 줄 확인: 바로 빠지고 수가 줄며 focus는 다음 줄의 확인 버튼으로 간다.
  const second = ackButtons()[1]!;
  await act(async () => { ackButtons()[0]!.click(); });
  await flush();
  assert.deepEqual(calls, ["ack s1 2026-11-14"]);
  assert.equal(ackButtons().length, 1);
  assert.deepEqual(chips().map((chip) => chip.textContent), ["전체1", "피드백0", "질문0", "디깅1", "멘션0"]);
  assert.match(statusText(), /김학생 .+ 디깅을 확인함으로 표시했습니다/u);
  assert.equal(browserWindow.document.activeElement, second, "다음 줄의 확인 버튼으로 focus를 옮긴다");

  // 되돌리기: 확인을 취소하고 줄과 수가 돌아온다.
  await act(async () => { undoButton()?.click(); });
  await flush();
  assert.deepEqual(calls.at(-1), "unack s1 2026-11-14");
  assert.equal(ackButtons().length, 2);
  assert.equal(chips()[3]?.textContent, "디깅2");

  // 서버가 거절하면 줄을 되돌리고 이유를 알린다.
  failNext = true;
  await act(async () => { ackButtons()[1]!.click(); });
  await flush();
  assert.equal(ackButtons().length, 2, "실패하면 줄이 돌아온다");
  assert.match(alertText(), /학생을 찾을 수 없습니다/u);

  // 디깅 칩: 모두 확인은 서버가 기다리는 날을 모두 표시하고, 되돌리기는 그 날들만 취소한다.
  await act(async () => (chips()[3] as unknown as HTMLButtonElement).click());
  assert.ok(allButton(), "디깅 칩을 고르면 모두 확인이 보인다");
  await act(async () => { allButton()?.click(); });
  await flush();
  assert.equal(calls.at(-1), "ackAll");
  assert.equal(ackButtons().length, 0);
  assert.equal(chips()[3]?.textContent, "디깅0");
  assert.match(statusText(), /디깅 2건을 모두 확인함으로 표시했습니다/u);
  assert.match(container.querySelector('section[aria-labelledby="work-items-heading"]')?.textContent ?? "", /디깅 처리할 일이 없습니다/u);
  await act(async () => { undoButton()?.click(); });
  await flush();
  assert.equal(calls.at(-1), "unackMany 2026-11-14,2026-11-15");
  assert.equal(ackButtons().length, 2, "되돌리면 모든 디깅 줄이 돌아온다");
  assert.equal(chips()[3]?.textContent, "디깅2");

  await act(async () => { allButton()?.click(); });
  await renderDays([{ ...days[0]!, trackCount: 6 }, { ...days[1]!, dugOn: "2026-11-16" }]);
  assert.equal(ackButtons().length, 2, "모두 확인한 뒤 같은 날에 새로 넣은 트랙과 새 날짜가 모두 보인다");
  assert.equal(chips()[3]?.textContent, "디깅2");
});
