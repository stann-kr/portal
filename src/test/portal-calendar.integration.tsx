import assert from "node:assert/strict";
import { test } from "node:test";
import { act, useState } from "react";
import { resolvePortalLocation } from "@/lib/portal-location";
import { resolveAllStudentsItemsQuery } from "@/lib/unified-items-query";
import type { UnifiedItem } from "@/lib/utils/unifiedItemUtils";
import {
  renderToString, browser, navigateWithinPage, SlidePanelDock, CreateEntryDropdown, AdminPortalClient,
  StudentPortalClient, EventFormDialog, GroupCopyMoveDialog, UnifiedCalendar, CalendarQuickCreate,
  renderCalendarEventContent, CalendarEventActions, LessonActions, OverviewTab,
  ExternalCalendarConnection, ExternalCalendarNotice, settle, render, button, press, escape, fill, inputValue, bindPortalMocks,
  portalMocks,
} from "./portal-interaction-fixture";

let {
  saveEvent, editEvent, removeEvent, saveLesson, moveLesson, removeLesson, connectCalendar,
  loadStudentCalendar, loadStudentCalendarWindow, loadAllStudentsCalendar, lastDailyListProps,
  lastWorkQueueProps,
} = portalMocks;
bindPortalMocks({
  saveEvent: { get: () => saveEvent, set: (value) => { saveEvent = value; } },
  editEvent: { get: () => editEvent, set: (value) => { editEvent = value; } },
  removeEvent: { get: () => removeEvent, set: (value) => { removeEvent = value; } },
  saveLesson: { get: () => saveLesson, set: (value) => { saveLesson = value; } },
  moveLesson: { get: () => moveLesson, set: (value) => { moveLesson = value; } },
  removeLesson: { get: () => removeLesson, set: (value) => { removeLesson = value; } },
  connectCalendar: { get: () => connectCalendar, set: (value) => { connectCalendar = value; } },
  loadStudentCalendar: { get: () => loadStudentCalendar, set: (value) => { loadStudentCalendar = value; } },
  loadStudentCalendarWindow: { get: () => loadStudentCalendarWindow, set: (value) => { loadStudentCalendarWindow = value; } },
  loadAllStudentsCalendar: { get: () => loadAllStudentsCalendar, set: (value) => { loadAllStudentsCalendar = value; } },
  lastDailyListProps: { get: () => lastDailyListProps, set: (value) => { lastDailyListProps = value; } },
  lastWorkQueueProps: { get: () => lastWorkQueueProps, set: (value) => { lastWorkQueueProps = value; } },
});

test("admin lesson booking from the calendar keeps the chosen time on failure and adds the lesson", async (context) => {
  const created: UnifiedItem[] = [];
  const requests: { studentId: string; scheduledAt: unknown }[] = [];
  saveLesson = async (studentId, _previous, data) => {
    requests.push({ studentId, scheduledAt: data.get("scheduledAt") });
    return { error: "유효하지 않은 날짜입니다." };
  };
  context.after(() => { saveLesson = async () => ({}); });
  await render(context, <CreateEntryDropdown studentId="student-1" diggingColumns={[]} spaceLabel="민지" defaultDate="2026-10-09T09:00"
    canCreateQna={false} canCreateEvent={false} canCreateDigging={false} canCreateLesson onSuccess={(item) => created.push(item)} />);
  // 관리자 일정 머리는 만들 수 있는 항목이 레슨 하나라 메뉴 없이 "레슨 예약" 버튼으로 바로 연다(AdminSchedule).
  assert.equal(browser.document.querySelector('[aria-haspopup="menu"]'), null);
  await press("레슨 예약");
  assert.ok(browser.document.querySelector('[role="dialog"]')?.contains(browser.document.activeElement));
  assert.equal(inputValue("scheduledAt"), "2026-10-09T09:00", "선택한 날짜와 기본 시각으로 시작한다");
  await fill("scheduledAt", "2026-10-09T19:30");
  await press("레슨 저장");
  assert.equal(browser.document.querySelector('[role="alert"]')?.textContent, "유효하지 않은 날짜입니다.");
  assert.equal(inputValue("scheduledAt"), "2026-10-09T19:30");
  assert.deepEqual(requests[0], { studentId: "student-1", scheduledAt: "2026-10-09T19:30" });

  saveLesson = async () => ({ success: true, lesson: { id: "lesson-9", scheduledAt: "2026-10-09T10:30:00.000Z" } });
  await press("레슨 저장");
  assert.equal(browser.document.querySelector('[role="dialog"]'), null);
  assert.deepEqual(created.map((entry) => [entry.id, entry.subType, entry.source.entity, entry.space.studentId]), [["lesson-9", "LESSON", "LESSON", "student-1"]]);
});

test("admin lesson detail reschedules and deletes only after a cancel-first confirmation", async (context) => {
  const lesson: UnifiedItem = {
    id: "lesson-1", type: "EVENT", subType: "LESSON", title: "레슨", date: new Date("2026-10-09T10:00:00.000Z"), endDate: null, metadata: {},
    space: { studentId: "student-1", label: "민지" }, source: { kind: "PORTAL", entity: "LESSON", label: "포탈" },
  };
  const updates: UnifiedItem[] = [];
  const removals: string[] = [];
  moveLesson = async (lessonId, studentId, _previous, data) => {
    assert.deepEqual([lessonId, studentId], ["lesson-1", "student-1"]);
    return { success: true, lesson: { id: lessonId, scheduledAt: new Date(`${String(data.get("scheduledAt"))}:00+09:00`).toISOString() } };
  };
  removeLesson = async () => { throw new Error("offline"); };
  context.after(() => { moveLesson = async () => ({}); removeLesson = async () => {}; });
  await render(context, <LessonActions item={lesson} onUpdated={(next) => updates.push(next)} onDeleted={(removed) => removals.push(removed.id)} />);

  await press("레슨 시간 변경");
  assert.equal(inputValue("scheduledAt"), "2026-10-09T19:00");
  await fill("lesson-reschedule-lesson-1", "2026-10-10T20:00");
  await press("레슨 저장");
  assert.equal(updates[0]?.date.toISOString(), "2026-10-10T11:00:00.000Z");
  assert.equal(browser.document.querySelector('[role="status"]')?.textContent, "레슨 시간을 변경했습니다.");

  await press("레슨 삭제");
  assert.equal(browser.document.activeElement?.textContent, "취소");
  await press("삭제");
  assert.match(browser.document.querySelector('[role="alert"]')?.textContent ?? "", /삭제하지 못했습니다/u);
  removeLesson = async () => {};
  await press("삭제");
  assert.deepEqual(removals, ["lesson-1"]);
});

test("학생 한 명 화면의 그룹레슨: 상세와 개요는 멤버 모두의 일정 안내·삭제 확인을 보이고, 레슨 예약·추가는 기본 이 학생만에서 그룹 전체를 보낸다", async (context) => {
  const tuesday = { id: "group-1", label: "화요일반", members: [{ id: "student-1", label: "김학생" }, { id: "student-2", label: "이학생" }] };
  const lesson: UnifiedItem = {
    id: "lesson-1", type: "EVENT", subType: "LESSON", title: "레슨", date: new Date("2026-11-25T10:00:00.000Z"), endDate: null,
    metadata: { memberGroupLesson: { groupName: "화요일반", partnerNames: ["이학생"] } },
    space: { studentId: "student-1", label: "김학생" }, source: { kind: "PORTAL", entity: "LESSON", label: "포탈" },
  };
  const updates: UnifiedItem[] = [];
  const requests: { studentId: string; scheduledAt: unknown; withGroup: unknown }[] = [];
  moveLesson = async (lessonId, _studentId, _previous, data) =>
    ({ success: true, lesson: { id: lessonId, scheduledAt: new Date(`${String(data.get("scheduledAt"))}:00+09:00`).toISOString() } });
  saveLesson = async (studentId, _previous, data) => {
    requests.push({ studentId, scheduledAt: data.get("scheduledAt"), withGroup: data.get("withGroup") });
    return { success: true, lesson: { id: `lesson-${requests.length + 1}`, scheduledAt: "2026-11-25T10:00:00.000Z" } };
  };
  context.after(() => { moveLesson = async () => ({}); saveLesson = async () => ({}); });

  const previousDeletion = portalMocks.lessonDeletion;
  portalMocks.lessonDeletion = async (lessonId, studentId, scheduledAt) => ({
    targets: [{ lessonId, studentId }, { lessonId: "partner", studentId: "student-2" }], scheduledAt, names: ["김학생", "이학생"],
  });
  context.after(() => { portalMocks.lessonDeletion = previousDeletion; });

  // 일정 상세: 그룹 안내와 삭제 확인이 멤버 모두를 말하고, 시간을 바꿔도 그룹 표시가 남는다.
  const detail = await render(context, <LessonActions item={lesson} onUpdated={(next) => updates.push(next)} onDeleted={() => {}} />);
  assert.match(browser.document.body.textContent ?? "", /그룹레슨 · 화요일반: 김학생 · 이학생 모두의 일정과 구독 캘린더에 함께 반영됩니다\./u);
  await press("레슨 삭제");
  assert.equal(browser.document.querySelector('[role="group"] p')?.textContent, "이 그룹레슨을 삭제할까요? 김학생 · 이학생 모두의 일정과 구독 캘린더에서 사라집니다.");
  await press("취소");
  await press("레슨 시간 변경");
  await fill("lesson-reschedule-lesson-1", "2026-11-25T20:00");
  await press("레슨 저장");
  assert.deepEqual(updates[0]?.metadata.memberGroupLesson, { groupName: "화요일반", partnerNames: ["이학생"] });
  await act(async () => detail.unmount());

  // 레슨 예약 대화상자: 그룹 멤버면 "받는 학생"이 이 학생만으로 시작하고, 그룹 전체를 고르면 멤버를 알린 뒤 함께 보낸다.
  const created: UnifiedItem[] = [];
  const dropdown = (studentId: string, spaceLabel: string) => <CreateEntryDropdown studentId={studentId} diggingColumns={[]} spaceLabel={spaceLabel} defaultDate="2026-11-25T19:00"
    canCreateQna={false} canCreateEvent={false} canCreateDigging={false} canCreateLesson lessonGroupChoices={[tuesday]} onSuccess={(item) => created.push(item)} />;
  const booking = await render(context, dropdown("student-1", "김학생"));
  await press("레슨 예약");
  const radios = () => [...browser.document.querySelectorAll('[role="dialog"] [role="radiogroup"] [role="radio"]')]
    .map((radio) => [radio.textContent, radio.getAttribute("aria-checked")]);
  assert.equal(browser.document.getElementById(browser.document.querySelector('[role="dialog"] [role="radiogroup"]')?.getAttribute("aria-labelledby") ?? "")?.textContent, "받는 학생");
  assert.deepEqual(radios(), [["김학생만", "true"], ["화요일반 전체 (2명)", "false"]]);
  await press("화요일반 전체 (2명)");
  assert.deepEqual(radios(), [["김학생만", "false"], ["화요일반 전체 (2명)", "true"]]);
  assert.match(browser.document.querySelector('[role="dialog"]')?.textContent ?? "", /김학생 · 이학생에게 레슨이 하나씩 들어갑니다\./u);
  await press("레슨 저장");
  assert.deepEqual(requests.at(-1), { studentId: "student-1", scheduledAt: "2026-11-25T19:00", withGroup: "1" });
  assert.deepEqual(created.at(-1)?.metadata.memberGroupLesson, { groupName: "화요일반", partnerNames: ["이학생"] });
  // 다시 열면 이 학생만으로 돌아가고, 그대로 보내면 그룹 칸을 보내지 않는다.
  await press("레슨 예약");
  assert.deepEqual(radios(), [["김학생만", "true"], ["화요일반 전체 (2명)", "false"]]);
  await press("레슨 저장");
  assert.deepEqual(requests.at(-1), { studentId: "student-1", scheduledAt: "2026-11-25T19:00", withGroup: null });
  assert.equal(created.at(-1)?.metadata.memberGroupLesson, undefined);
  await act(async () => booking.unmount());
  // 그룹에 없는 학생에게는 "받는 학생"이 보이지 않는다.
  const solo = await render(context, dropdown("student-3", "박학생"));
  await press("레슨 예약");
  assert.equal(browser.document.querySelector('[role="dialog"] [role="radiogroup"]'), null);
  await escape();
  await act(async () => solo.unmount());

  // 캘린더 칸에서 바로 예약도 같은 선택을 쓴다.
  const quick = await render(context, <CalendarQuickCreate
    selection={{ startStr: "2026-11-25T19:00:00+09:00", endStr: "2026-11-25T20:00:00+09:00", allDay: false }}
    anchor={{ x: 200, y: 200 }}
    options={{ canCreateEvent: false, canCreateLesson: true, studentId: "student-1", spaceLabel: "김학생", groupChoices: [tuesday] }}
    onCreated={(item) => created.push(item)}
    onClose={() => {}}
  />);
  assert.deepEqual(radios(), [["김학생만", "true"], ["화요일반 전체 (2명)", "false"]]);
  await press("화요일반 전체 (2명)");
  await press("레슨 예약");
  assert.deepEqual(requests.at(-1), { studentId: "student-1", scheduledAt: "2026-11-25T19:00", withGroup: "1" });
  assert.deepEqual(created.at(-1)?.metadata.memberGroupLesson, { groupName: "화요일반", partnerNames: ["이학생"] });
  await act(async () => quick.unmount());

  // 학생 상세 개요: 그룹레슨 줄은 그룹을 표시하고 멤버 모두를 말하는 삭제 확인을, 레슨 추가는 기본 끈 체크를 둔다.
  await render(context, <OverviewTab
    studentId="student-1"
    studentName="김학생"
    referenceTime={new Date("2026-11-20T03:00:00.000Z")}
    modules={[]}
    lessons={[
      { id: "lesson-group", scheduledAt: new Date("2026-11-25T10:00:00.000Z") },
      { id: "lesson-solo", scheduledAt: new Date("2026-11-27T10:00:00.000Z") },
    ]}
    lessonGroup={{ id: "g-tue", name: "화요일반", partners: [{ id: "student-2", name: "이학생" }], sharedLessonStarts: [Date.parse("2026-11-25T10:00:00.000Z")] }}
    // 그룹레슨 날에 개인 노트만 있고 그룹 노트는 없다. 혼자 하는 레슨 날에는 개인 노트가 있다.
    lessonNoteIds={{ "student-1:2026-11-25": "personal-same-day", "student-1:2026-11-27": "solo-note" }}
  />);
  const rows = [...browser.document.querySelectorAll('[aria-labelledby$="-lessons-heading"] li')];
  assert.match(rows[0].textContent ?? "", /그룹레슨 · 화요일반/u);
  assert.doesNotMatch(rows[1].textContent ?? "", /그룹레슨/u);
  // 그룹레슨 줄은 그룹 노트를 기준으로 한다(캔버스 UxReview1120Policies ⑪): 개인 노트가 있어도 그룹 노트 새로 쓰기로 간다.
  const groupNoteLink = rows[0].querySelector('a[aria-label$="그룹레슨 수업 노트 쓰기"]');
  assert.ok(groupNoteLink instanceof browser.HTMLAnchorElement);
  assert.equal(groupNoteLink.textContent, "수업 노트");
  const groupHref = new URL(groupNoteLink.href);
  assert.equal(groupHref.pathname, "/dashboard/admin/students/student-1/notes/new");
  assert.equal(groupHref.searchParams.get("date"), "2026-11-25");
  assert.equal(groupHref.searchParams.get("space"), "group");
  const soloNoteLink = rows[1].querySelector('a[aria-label$=" 수업 노트 열기"]');
  assert.ok(soloNoteLink instanceof browser.HTMLAnchorElement);
  assert.equal(new URL(soloNoteLink.href).pathname, "/dashboard/notes/solo-note");
  const groupDelete = rows[0].querySelector('button[aria-label$="그룹레슨 삭제"]');
  assert.ok(groupDelete instanceof browser.HTMLButtonElement);
  await act(async () => groupDelete.click());
  await settle();
  assert.match(rows[0].textContent ?? "", /그룹레슨을 삭제할까요\? 김학생 · 이학생 모두의 일정과 구독 캘린더에서 사라집니다\./u);
  await press("레슨 예약");
  const withGroup = browser.document.querySelector('input[name="withGroup"]');
  assert.ok(withGroup instanceof browser.HTMLInputElement);
  assert.equal(withGroup.checked, false);
  assert.equal(withGroup.closest("label")?.textContent, "화요일반 이학생에게도 같은 시각 레슨 추가");
  await act(async () => withGroup.click());
  await fill("scheduledAt", "2026-12-02T19:00");
  await press("예약");
  assert.deepEqual(requests.at(-1), { studentId: "student-1", scheduledAt: "2026-12-02T19:00", withGroup: "1" });
  assert.equal(withGroup.checked, false, "추가한 뒤에는 기본(이 학생만)으로 돌아간다");
});

test("calendar preserves its date, view and filters across view tabs and admin sections", async (context) => {
  browser.history.replaceState({}, "", "/dashboard/admin?section=schedule&view=calendar&student=student");
  await render(context, <AdminPortalClient
    initialUnifiedItems={[]}
    adminId="admin" qnaThreads={[]} pendingAssignments={[]} referenceTime={new Date()}
    students={[{ id: "student", email: "student@example.test", displayName: "학생", createdAt: null, currentModule: null, nextLessonDate: null, pendingFeedbackCount: 0, openQnaCount: 0 }]}
  />);
  // 관리자 일정은 "월·주·일별·전체" 한 세그먼트에서 주 보기로 시작한다(AdminSchedule).
  const tabs = [...browser.document.querySelectorAll('[role="tablist"][aria-label="보기"] [role="tab"]')];
  assert.deepEqual(tabs.map((tab) => tab.textContent), ["월", "주", "일별", "전체"]);
  assert.equal(button("주").getAttribute("aria-selected"), "true");
  await press("월");
  assert.equal(button("월").getAttribute("aria-selected"), "true");
  const next = browser.document.querySelector('[data-calendar-title] ~ button[aria-label="다음 달"]');
  assert.ok(next instanceof browser.HTMLElement);
  const initialTitle = browser.document.querySelector("[data-calendar-title]")?.textContent;
  await act(async () => next.click());
  await settle();
  const nextTitle = browser.document.querySelector("[data-calendar-title]")?.textContent;
  assert.notEqual(nextTitle, initialTitle);
  assert.equal(browser.location.search.includes("view=calendar"), true);
  // 필터 칩의 이름은 보이는 글자 그대로이고 상태는 aria-pressed만 말한다.
  const noteChip = () => {
    const chip = [...browser.document.querySelectorAll('[role="group"][aria-label="캘린더 항목 필터"] button')].find((element) => element.textContent === "노트");
    assert.ok(chip instanceof browser.HTMLButtonElement);
    return chip;
  };
  assert.equal(noteChip().hasAttribute("aria-label"), false);
  await act(async () => noteChip().click());
  await settle();
  await press("일별");
  assert.equal(button("일별").getAttribute("aria-selected"), "true");
  assert.equal(new URLSearchParams(browser.location.search).get("view"), "daily", "일별 보기도 주소의 view 값을 지킨다");
  // Keyboard arrow navigation moves focus without replacing a heavy view until activation.
  await act(async () => {
    button("일별").dispatchEvent(new browser.KeyboardEvent("keydown", { key: "ArrowLeft", bubbles: true }));
  });
  await settle();
  assert.equal(button("일별").getAttribute("aria-selected"), "true");
  await press("월");
  assert.equal(button("월").getAttribute("aria-selected"), "true");
  assert.equal(new URLSearchParams(browser.location.search).get("view"), "calendar");
  assert.equal(browser.document.querySelector("[data-calendar-title]")?.textContent, nextTitle);
  assert.equal(noteChip().getAttribute("aria-pressed"), "false");
  await press("주");
  const weekTitle = browser.document.querySelector("[data-calendar-title]")?.textContent;
  assert.equal(button("주").getAttribute("aria-selected"), "true");
  assert.ok(browser.document.querySelector('[data-calendar-title] ~ button[aria-label="다음 주"]'));
  await act(async () => { navigateWithinPage("/dashboard/admin?section=work&student=student"); });
  await settle();
  await act(async () => { navigateWithinPage("/dashboard/admin?section=schedule&view=calendar&student=student"); });
  await settle();
  assert.equal(button("주").getAttribute("aria-selected"), "true");
  assert.equal(browser.document.querySelector("[data-calendar-title]")?.textContent, weekTitle);
  assert.equal(noteChip().getAttribute("aria-pressed"), "false");
});

test("admin schedule deep link opens that student's lesson once and drops it for another student", async (context) => {
  browser.history.replaceState({}, "", "/dashboard/admin?section=schedule&view=calendar&student=student&date=2024-02-29&item=PORTAL%3ALESSON%3Alesson-1");
  const lesson: UnifiedItem = {
    id: "lesson-1", type: "EVENT", subType: "LESSON", title: "레슨", date: new Date("2024-02-29T10:00:00.000Z"), endDate: null, metadata: {},
    space: { studentId: "student", label: "학생" }, source: { kind: "PORTAL", entity: "LESSON", label: "포탈" },
  };
  loadStudentCalendar = async () => [lesson];
  context.after(() => { loadStudentCalendar = async () => []; });
  const roster = (id: string, displayName: string) => ({ id, email: `${id}@example.test`, displayName, createdAt: null, currentModule: null, nextLessonDate: null, pendingFeedbackCount: 0, openQnaCount: 0 });
  await render(context, <AdminPortalClient
    initialLocation={resolvePortalLocation("admin", { section: "schedule", view: "calendar" })}
    initialStudentId="student"
    initialCalendarDeepLink={{ date: "2024-02-29", itemKey: "PORTAL:LESSON:lesson-1" }}
    initialUnifiedItems={[lesson]}
    adminId="admin" qnaThreads={[]} pendingAssignments={[]} referenceTime={new Date("2024-02-01T00:00:00.000Z")}
    students={[roster("student", "학생"), roster("other", "다른학생")]}
  />);
  const calendarTitle = () => browser.document.querySelector("[data-calendar-title]")?.textContent ?? "";
  const deepLinkTitle = calendarTitle();
  assert.match(deepLinkTitle, /2월 25일/u, "알림의 레슨 날짜가 있는 주를 연다");
  // 이 파일은 상세 본문(UnifiedItemDetail)을 비워 두므로 열린 패널의 제목으로 확인한다.
  const openPanelTitle = () => browser.document.querySelector('[role="dialog"] h2')?.textContent ?? null;
  assert.equal(openPanelTitle(), "레슨", "옮긴 레슨 상세가 열려 있다");

  await act(async () => { navigateWithinPage("/dashboard/admin?section=schedule&view=calendar&student=other"); });
  await settle();
  await act(async () => { navigateWithinPage("/dashboard/admin?section=schedule&view=calendar&student=student"); });
  await settle();
  assert.equal(openPanelTitle(), null, "다른 학생을 거쳐 돌아오면 알림의 레슨을 다시 열지 않는다");
  assert.notEqual(calendarTitle(), deepLinkTitle, "알림의 날짜로 다시 가지 않는다");
});

test("예전 위쪽 막대 + 주소(create=)는 캘린더에서 만들기 창을 열지 않는다(서버가 create를 빼고 넘긴다)", async (context) => {
  browser.history.replaceState({}, "", "/dashboard/student?section=workspace&view=calendar&create=today");
  const student = await render(context, <StudentPortalClient
    initialLocation={resolvePortalLocation("student", { section: "workspace", view: "calendar" })}
    announcements={[]} unifiedItems={[]} curriculumModules={[]} assignments={[]}
    studentId="student" displayName="학생" spaceLabel="학생" externalCalendarConnection={{ connected: false }} referenceTime={new Date()}
  />);
  assert.equal(browser.document.querySelector('[role="dialog"]'), null);
  assert.ok(button("일정 추가"), "학생 캘린더 머리는 만드는 것을 적은 버튼 하나(일정 추가)이고 나머지는 셸의 + 만들기가 맡는다");
  await act(async () => student.unmount());
  await settle();

  browser.history.replaceState({}, "", "/dashboard/admin?section=work&student=student");
  await render(context, <AdminPortalClient
    initialUnifiedItems={[]}
    adminId="admin" qnaThreads={[]} pendingAssignments={[]} referenceTime={new Date()}
    students={[{ id: "student", email: "student@example.test", displayName: "학생", createdAt: null, currentModule: null, nextLessonDate: null, pendingFeedbackCount: 0, openQnaCount: 0 }]}
  />);
  await act(async () => { navigateWithinPage("/dashboard/admin?section=schedule&create=lesson&student=student"); });
  await settle();
  assert.equal(browser.document.querySelector('[role="dialog"]'), null);
});

test("student calendar docks item detail beside the calendar column instead of a modal", async (context) => {
  // 붙는 패널은 1280px(80rem) 이상에서만 쓴다. happy-dom 기본 폭(1024)에서는 넓은 화면을 흉내 낸다.
  const originalMatchMedia = browser.matchMedia.bind(browser);
  browser.matchMedia = ((query: string) => (query === "(min-width: 80rem)"
    ? { ...originalMatchMedia(query), matches: true, media: query, addEventListener() {}, removeEventListener() {} }
    : originalMatchMedia(query))) as typeof browser.matchMedia;
  context.after(() => { browser.matchMedia = originalMatchMedia; });
  browser.history.replaceState({}, "", "/dashboard/student?section=workspace&view=calendar");
  await render(context, <StudentPortalClient
    initialLocation={resolvePortalLocation("student", { section: "workspace", view: "calendar" })}
    announcements={[]} curriculumModules={[]} assignments={[]}
    unifiedItems={[{
      id: "practice", type: "EVENT", subType: "PRACTICE", title: "리듬 연습", date: new Date(), metadata: {},
      space: { studentId: "student", label: "학생" }, source: { kind: "PORTAL", entity: "CALENDAR_EVENT", label: "포탈" },
    }]}
    studentId="student" displayName="학생" spaceLabel="학생" externalCalendarConnection={{ connected: false }} referenceTime={new Date()}
  />);
  const chip = browser.document.querySelector(".fc-daygrid-event");
  assert.ok(chip instanceof browser.HTMLElement);
  await act(async () => { chip.click(); });
  await settle();
  const panel = browser.document.querySelector("aside[data-slide-panel]");
  assert.ok(panel, "넓은 화면 캘린더는 항목 상세를 옆 패널로 연다");
  assert.equal(browser.document.querySelector('[role="dialog"]'), null);
  assert.equal(browser.document.querySelector(".portal-backdrop"), null);
  const row = panel.parentElement?.parentElement;
  assert.ok(panel.parentElement?.hasAttribute("data-slide-panel-dock"));
  const segment = browser.document.querySelector('[role="tablist"][aria-label="보기"]');
  assert.ok(segment && row?.contains(segment), "캘린더 머리·달력과 같은 줄에 붙는다");
  assert.ok(panel.contains(browser.document.activeElement));
  await act(async () => {
    browser.document.activeElement?.dispatchEvent(new browser.KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true }));
  });
  await settle();
  assert.equal(browser.document.querySelector("aside[data-slide-panel]"), null);
  assert.equal(browser.document.activeElement, chip);
});

test("calendar menu without a view ignores a stale assignments tab while an explicit view still opens it", async (context) => {
  const props = {
    announcements: [], unifiedItems: [], curriculumModules: [], assignments: [],
    studentId: "student", displayName: "학생", spaceLabel: "학생", externalCalendarConnection: { connected: false }, referenceTime: new Date(),
  };
  const headings = () => [...browser.document.querySelectorAll("h1")].map((heading) => heading.textContent);
  context.after(() => browser.localStorage.removeItem("studentPortal:calendarTab"));
  browser.localStorage.setItem("studentPortal:calendarTab", "assignments");
  browser.history.replaceState({}, "", "/dashboard/student?section=workspace");
  const calendar = await render(context, <StudentPortalClient initialLocation={resolvePortalLocation("student", { section: "workspace" })} {...props} />);
  assert.equal(button("월").getAttribute("aria-selected"), "true", "사이드바 캘린더는 예전 기기 저장값(과제)이 있어도 캘린더를 연다");
  assert.equal(new URLSearchParams(browser.location.search).get("view"), "calendar");
  assert.ok(!headings().includes("과제"));
  await act(async () => calendar.unmount());
  await settle();

  browser.history.replaceState({}, "", "/dashboard/student?section=workspace&view=assignments");
  await render(context, <StudentPortalClient initialLocation={resolvePortalLocation("student", { section: "workspace", view: "assignments" })} {...props} />);
  assert.ok(headings().includes("과제"), "주소에 과제 보기가 있으면 그대로 연다");
  assert.equal(browser.document.querySelector('[role="tablist"][aria-label="보기"]'), null);
});

test("월·주 tabs control the always-mounted calendar panel without remounting the calendar", async (context) => {
  browser.history.replaceState({}, "", "/dashboard/student?section=workspace&view=calendar");
  await render(context, <StudentPortalClient
    initialLocation={resolvePortalLocation("student", { section: "workspace", view: "calendar" })}
    announcements={[]} unifiedItems={[]} curriculumModules={[]} assignments={[]}
    studentId="student" displayName="학생" spaceLabel="학생" externalCalendarConnection={{ connected: false }} referenceTime={new Date()}
  />);
  const controlled = (label: string) => browser.document.getElementById(button(label).getAttribute("aria-controls") ?? "");
  const panel = controlled("월");
  assert.ok(panel, "활성 월 탭이 실제 패널을 가리킨다");
  assert.equal(panel.getAttribute("role"), "tabpanel");
  assert.equal(panel.getAttribute("aria-labelledby"), button("월").id);
  const calendarRoot = panel.querySelector(".fc");
  assert.ok(calendarRoot, "월 패널 안에 달력이 있다");
  assert.equal(controlled("주"), panel, "월이 활성일 때도 주 탭이 같은 패널을 가리킨다");
  await press("주");
  assert.equal(controlled("주"), panel, "주 탭도 같은 자리의 패널을 가리킨다");
  assert.equal(controlled("월"), panel, "주가 활성일 때도 월 탭이 같은 패널을 가리킨다");
  assert.equal(panel.getAttribute("aria-labelledby"), button("주").id, "패널 이름은 활성 탭을 따른다");
  assert.equal(panel.querySelector(".fc"), calendarRoot, "보기를 바꿔도 달력을 다시 마운트하지 않는다");
  await press("일별");
  assert.ok(panel.hasAttribute("hidden"), "다른 보기에서는 달력 패널을 숨긴다");
  assert.equal(panel.querySelector(".fc"), calendarRoot);
});

test("전체 보기는 검색 → 유형 → 정렬 한 벌로 이동하고 마지막 유형 해제는 알린 뒤 선택과 주소를 유지한다", async (context) => {
  const { AllItemsView } = await import("@/components/student-portal/AllItemsView");
  let cleared = 0;
  await render(context, <AllItemsView items={[]} returnTo="/dashboard/student" showSpaceContext={false} initialType="NOTE" onInitialTypeCleared={() => { cleared++; }} />);
  const controls = [...browser.document.querySelectorAll('input[type="search"], [aria-label="유형"] button, select')];
  assert.equal(controls[0]?.tagName, "INPUT");
  assert.equal(controls.at(-1)?.tagName, "SELECT");
  assert.ok(controls.slice(1, -1).every((item) => item.tagName === "BUTTON"));
  const active = browser.document.querySelector('[aria-label="유형"] button[aria-pressed="true"]') as unknown as HTMLButtonElement;
  const description = active.getAttribute("aria-describedby");
  assert.match(browser.document.getElementById(description!)?.textContent ?? "", /최소 한 유형/u);
  await act(async () => { active.click(); });
  assert.equal(cleared, 0);
  assert.equal(active.getAttribute("aria-pressed"), "true");
  assert.match(browser.document.querySelector('[role="status"]')?.textContent ?? "", /최소 한 유형/u);
  const other = browser.document.querySelector('[aria-label="유형"] button[aria-pressed="false"]') as unknown as HTMLButtonElement;
  await act(async () => { other.click(); });
  assert.equal(cleared, 1);
  assert.equal(active.hasAttribute("aria-describedby"), false);
  assert.equal(other.getAttribute("aria-pressed"), "true");
  assert.equal(browser.document.querySelector('[role="status"]')?.textContent, "");
});

test("노트는 제목 폭이 부족하면 같은 정렬·열람값을 가진 목록으로 접고 학생에게는 열람을 보내지 않는다", async (context) => {
  const { NotesDatabase } = await import("@/components/notes/NotesDatabase");
  const { AllNotesTable } = await import("@/components/notes/AllNotesTable");
  const { toNotesDatabaseRow } = await import("@/lib/notes-database");
  const rows = ["하우스", "가사"].map((title, index) => toNotesDatabaseRow({
    id: `note-${index}`, title, contentHtml: "<p>긴 미리보기</p>", authorName: "강사", noteDate: null,
    groupName: index ? "토요일" : null, createdAt: new Date(), updatedAt: new Date(),
  }));
  const adminRows = rows.map((row) => ({ ...row, viewedLabel: row.groupName ? "한 시간 전" : null }));
  const props = {
    returnTo: "/notes", searchAction: "/notes", returnFallback: "/notes", composerPath: "/notes/new",
    totalCount: 2, emptyMessage: "비어 있음", query: "",
  };
  const root = await render(context, <NotesDatabase {...props} studentLabel="김학생" ownerId="admin-notes" rows={adminRows} />);
  const tableFrame = () => browser.document.querySelector("table")?.parentElement;
  const compact = () => browser.document.querySelector('ul[aria-label="노트 목록"]');
  assert.ok(tableFrame()?.classList.contains("@min-[760px]:block"));
  assert.ok(compact()?.parentElement?.classList.contains("@min-[760px]:hidden"));
  const sort = browser.document.querySelector('select[id$="-sort-mobile"]');
  assert.ok(sort instanceof browser.HTMLSelectElement);
  await act(async () => {
    sort.value = "title:asc";
    sort.dispatchEvent(new browser.Event("change", { bubbles: true }));
  });
  const first = compact()?.querySelector("a");
  assert.match(first?.textContent ?? "", /가사.*그룹.*김학생.*한 시간 전 열람/u);
  assert.doesNotMatch(first?.textContent ?? "", /긴 미리보기/u);
  assert.equal(browser.document.querySelector("tbody a")?.getAttribute("href"), first?.getAttribute("href"));
  assert.equal(browser.document.querySelector('th[aria-sort="ascending"]')?.textContent, "제목");
  await press("목록");
  await press("표");
  assert.equal(browser.document.querySelector("tbody a")?.getAttribute("href"), first?.getAttribute("href"));
  await act(async () => root.render(<NotesDatabase key="student" {...props} ownerId="student-notes" rows={rows} />));
  assert.ok(tableFrame()?.classList.contains("@min-[640px]:block"));
  assert.doesNotMatch(browser.document.body.textContent ?? "", /열람|학생 안 봄/u);
  await press("새 노트");
  const title = browser.document.querySelector('input[aria-label="새 노트 제목"]')!;
  const open = button("작성");
  assert.ok(browser.document.activeElement === title, "제목에 첫 초점을 둔다");
  assert.equal(open.classList.contains("sr-only"), false);
  assert.equal(open.closest("form")?.querySelectorAll('button[type="submit"]').length, 1);
  const enter = new browser.KeyboardEvent("keydown", { key: "Enter", isComposing: true, cancelable: true, bubbles: true });
  await act(async () => { title.dispatchEvent(enter); });
  assert.equal(enter.defaultPrevented, true);
  await act(async () => { open.focus(); });
  assert.ok(browser.document.activeElement === open, "빈 제목으로도 작성 버튼에 Tab 이동할 수 있다");
  await act(async () => { open.dispatchEvent(new browser.KeyboardEvent("keydown", { key: "Escape", bubbles: true })); });
  assert.ok(browser.document.activeElement === button("새 노트"), "Esc로 접으면 연 버튼으로 돌아간다");
  await act(async () => root.render(<AllNotesTable rows={adminRows.map((row) => ({ ...row, studentLabel: "김학생", kindLabel: "레슨" }))} returnTo="/notes" />));
  assert.ok(tableFrame()?.classList.contains("@min-[750px]:block"));
  assert.ok(compact()?.classList.contains("@min-[750px]:hidden"));
  assert.match(compact()?.querySelectorAll("a")[1]?.getAttribute("aria-label") ?? "", /가사.*김학생.*학생 열람 한 시간 전/u);
});

test("calendar chips leave the week-view selection preview to FullCalendar and survive missing item metadata", () => {
  type ContentArg = Parameters<typeof renderCalendarEventContent>[0];
  const arg = (overrides: { view: string; isMirror?: boolean; extendedProps?: Record<string, unknown>; allDay?: boolean }) => ({
    view: { type: overrides.view },
    isMirror: overrides.isMirror ?? false,
    event: { title: "리듬 연습", allDay: overrides.allDay ?? false, extendedProps: overrides.extendedProps ?? {} },
  }) as unknown as ContentArg;
  assert.equal(renderCalendarEventContent(arg({ view: "timeGridWeek", isMirror: true })), true, "the slot selection preview has no item data");
  const dragged = renderCalendarEventContent(arg({ view: "timeGridWeek", isMirror: true, extendedProps: { itemType: "EVENT", timeLabel: "14:00", movable: true } }));
  assert.notEqual(dragged, true, "a dragged item keeps its chip");
  const markup = browser.document.createElement("div");
  markup.innerHTML = renderToString(<>{dragged}</>);
  assert.match(markup.textContent ?? "", /14:00리듬 연습/u);
  assert.ok(markup.querySelector(".calendar-chip-dot"), "a known item type keeps its type dot");
  markup.innerHTML = renderToString(<>{renderCalendarEventContent(arg({ view: "dayGridMonth", extendedProps: { itemType: "UNKNOWN" } }))}</>);
  assert.equal(markup.querySelector(".calendar-chip-dot"), null);
  assert.equal(markup.querySelector("svg"), null);
  assert.match(markup.textContent ?? "", /리듬 연습/u);
});

test("calendar views share one 월·주·일별·전체 segment on the server and leave no separate list view", () => {
  const markup = browser.document.createElement("div");
  markup.innerHTML = renderToString(<StudentPortalClient
    initialLocation={resolvePortalLocation("student", { section: "workspace", view: "calendar" })}
    deepLink={{ initialOpenTaskId: null, calendarDate: "2024-02-13", calendarItemKey: null }}
    announcements={[]} unifiedItems={[]} curriculumModules={[]} assignments={[]}
    studentId="student" displayName="학생" spaceLabel="학생" externalCalendarConnection={{ connected: false }} referenceTime={new Date()}
  />);
  const tabs = [...markup.querySelectorAll('[role="tablist"][aria-label="보기"] [role="tab"]')];
  assert.deepEqual(tabs.map((tab) => tab.textContent), ["월", "주", "일별", "전체"]);
  assert.equal(markup.querySelector('[role="tab"][aria-selected="true"]')?.textContent, "월", "학생 캘린더는 월 보기로 시작한다");
  assert.equal(markup.querySelector('[aria-label="달력 보기"]'), null, "달력 안의 월/주/목록 전환은 세그먼트로 합쳤다");
  assert.equal(markup.querySelector(".fc-list"), null);
  assert.equal(markup.querySelector("[data-calendar-title]")?.textContent, "2024년 2월", "달력이 준비되기 전에도 주소가 지정한 기간을 표시한다");
  assert.ok([...markup.querySelectorAll("button")].some((element) => element.textContent?.includes("일정 추가")));
});

test("월의 점 달력에서 고른 날짜와 항목은 주·일별을 거쳐도 유지된다", async (context) => {
  browser.history.replaceState({}, "", "/dashboard/student?section=workspace&view=calendar");
  const event: UnifiedItem = {
    id: "selected-day", type: "EVENT", subType: "PRACTICE", title: "두 번째 주 연습",
    date: new Date("2024-02-13T18:00:00+09:00"), metadata: {},
    space: { studentId: "student", label: "학생" },
    source: { kind: "PORTAL", entity: "CALENDAR_EVENT", label: "포탈" },
  };
  const previousPage = portalMocks.myCalendarPage;
  const pages: number[] = [];
  portalMocks.myCalendarPage = async (start, end, page) => {
    pages.push(page);
    return { items: page && new Date(start) <= event.date && event.date <= new Date(end) ? [event] : [], truncated: !page };
  };
  context.after(() => { portalMocks.myCalendarPage = previousPage; });
  await render(context, <StudentPortalClient
    initialLocation={resolvePortalLocation("student", { section: "workspace", view: "calendar" })}
    deepLink={{ initialOpenTaskId: null, calendarDate: "2024-02-01", calendarItemKey: null }}
    announcements={[]} unifiedItems={[event]} curriculumModules={[]} assignments={[]}
    studentId="student" displayName="학생" spaceLabel="학생" externalCalendarConnection={{ connected: false }} referenceTime={new Date()}
  />);
  assert.ok(pages.includes(1), "기본 기간 밖에 있는 달의 다음 쪽도 이어 읽는다");
  const chosen = "2월 13일, 항목 1개";
  await press(chosen);
  // 아래 일정 구역은 제목(h2)의 useId로 이름을 갖는다.
  const agenda = [...browser.document.querySelectorAll("section[aria-labelledby]")]
    .find((section) => section.querySelector("h2")?.id === section.getAttribute("aria-labelledby"));
  assert.match(agenda?.querySelector("li button")?.getAttribute("aria-label") ?? "", /두 번째 주 연습.*연습.*18:00/u);
  await press("2월 13일 (화)에 추가");
  assert.match(browser.document.querySelector(".calendar-quick-create h2")?.textContent ?? "", /2024년 2월 13일/u);
  await press("빠른 만들기 닫기");
  assert.equal(browser.document.activeElement, button("2월 13일 (화)에 추가"));
  await press("주");
  assert.match(browser.document.querySelector("[data-calendar-title]")?.textContent ?? "", /2월 11일/u);
  await press("일별");
  assert.equal(lastDailyListProps?.selectedDate, "2024-02-13");
  await press("월");
  assert.equal(button(chosen).getAttribute("aria-pressed"), "true");
  await press("일별");
  await act(async () => lastDailyListProps?.onSelectedDateChange?.("2024-03-02"));
  await press("월");
  assert.equal(button("3월 2일").getAttribute("aria-pressed"), "true");
  assert.equal(browser.document.querySelector("[data-calendar-title]")?.textContent, "2024년 3월");
});

test("주간 겹침 목록은 현재 학생·시각·유형·제목을 읽고 선택한 항목만 상세로 연다", async (context) => {
  const prototype = browser.HTMLElement.prototype;
  const rect = prototype.getBoundingClientRect;
  context.mock.method(prototype, "getBoundingClientRect", function (this: typeof prototype) {
    return this.classList.contains("fc-timegrid-col-events") ? new browser.DOMRect(0, 0, 60, 0) : rect.call(this);
  });
  const items: UnifiedItem[] = ["민지", "준호"].map((label, index) => ({
    id: `practice-${index}`, type: "EVENT", subType: "PRACTICE", title: `${label} 연습`,
    date: new Date("2024-02-13T18:00:00+09:00"), endDate: new Date("2024-02-13T19:00:00+09:00"), metadata: {},
    space: { studentId: `student-${index}`, label },
    source: { kind: "PORTAL", entity: "CALENDAR_EVENT", label: "포탈" },
  }));
  const calendar = (rows: UnifiedItem[]) => <UnifiedCalendar items={rows} selectedDate="2024-02-13" view="timeGridWeek"
    showSpaceContext showStudentChip returnTo="/dashboard/admin" />;
  const root = await render(context, calendar(items));
  const group = browser.document.querySelector(".calendar-overlap");
  assert.ok(group instanceof browser.HTMLElement);
  assert.equal(group.getAttribute("aria-haspopup"), "dialog");
  assert.equal(group.tabIndex, 0);
  assert.match(group.textContent ?? "", /겹친 일정 2개/u);
  assert.equal(group.classList.contains("fc-event-draggable"), false);
  await act(async () => group.click());
  await settle();
  const entries = [...browser.document.querySelectorAll('[role="dialog"] li button')];
  assert.equal(entries.length, 2);
  const choice = entries[1];
  assert.ok(choice instanceof browser.HTMLButtonElement);
  assert.match(choice.getAttribute("aria-label") ?? "", /준호 연습.*연습.*18:00–19:00.*준호 학생/u);
  await act(async () => choice.click());
  await settle();
  assert.equal(browser.document.querySelector('[role="dialog"] h2')?.textContent, "준호 연습");
  await escape();
  assert.equal(browser.document.activeElement, group);
  await act(async () => group.click());
  await settle();
  await act(async () => root.render(calendar([{ ...items[0], title: "바뀐 연습" }])));
  const updated = browser.document.querySelector('[role="dialog"]');
  assert.match(updated?.textContent ?? "", /바뀐 연습/u);
  assert.doesNotMatch(updated?.textContent ?? "", /준호 연습/u, "현재 목록에서 사라진 항목은 열린 묶음에도 남기지 않는다");
});

test("calendar detail returns focus to the month chip that opened it", async (context) => {
  const item: UnifiedItem = {
    id: "practice", type: "EVENT", subType: "PRACTICE", title: "리듬 연습", date: new Date(), metadata: {},
    space: { studentId: "student", label: "학생" }, source: { kind: "PORTAL", entity: "CALENDAR_EVENT", label: "포탈" },
  };
  const calendar = (items: UnifiedItem[]) => <UnifiedCalendar returnTo="/dashboard/student" showSpaceContext={false} items={items}
    canManageEvents onItemUpdated={() => {}} onItemRemoved={() => {}} />;
  const root = await render(context, calendar([item]));
  const chip = browser.document.querySelector(".fc-daygrid-event");
  assert.ok(chip instanceof browser.HTMLElement);
  assert.match(chip.textContent ?? "", /리듬 연습/u);
  await act(async () => { chip.click(); });
  await settle();
  const panel = browser.document.querySelector('[role="dialog"]');
  assert.ok(panel);
  assert.match(panel.textContent ?? "", /일정/u, "panel header shows the type");
  await escape();
  assert.equal(browser.document.querySelector('[role="dialog"]'), null);
  assert.equal(browser.document.activeElement, chip);
  await act(async () => { chip.click(); });
  await act(async () => root.render(calendar([{ ...item, title: "수정된 연습", date: new Date(+item.date + 60000) }])));
  assert.match(browser.document.querySelector('[role="dialog"]')?.textContent ?? "", /수정된 연습/u);
  await press("일정 수정");
  await fill("event-edit-practice-title", "입력한 제목");
  await act(async () => root.render(calendar([])));
  assert.equal(inputValue("title"), "입력한 제목");
  assert.match(browser.document.querySelector('[role="dialog"] [role="alert"]')?.textContent ?? "", /목록에서/u);
  await press("취소");
  await settle();
  assert.equal(browser.document.querySelector('[role="dialog"]'), null);
});

test("wide calendar opens item detail beside the grid, switches items in place and returns focus to the chip", async (context) => {
  const item = (id: string, title: string): UnifiedItem => ({
    id, type: "EVENT", subType: "PRACTICE", title, date: new Date(), metadata: {},
    space: { studentId: "student", label: "학생" }, source: { kind: "PORTAL", entity: "CALENDAR_EVENT", label: "포탈" },
  });
  await render(context, <SlidePanelDock className="flex">
    <div><UnifiedCalendar returnTo="/dashboard/student" showSpaceContext={false} items={[item("practice", "리듬 연습"), item("gig", "합주")]} /></div>
  </SlidePanelDock>);
  const chip = (title: string) => {
    const found = [...browser.document.querySelectorAll(".fc-daygrid-event")].find((element) => element.textContent?.includes(title));
    assert.ok(found instanceof browser.HTMLElement, `chip: ${title}`);
    return found;
  };
  const first = chip("리듬 연습");
  await act(async () => { first.click(); });
  await settle();
  let panel = browser.document.querySelector("aside[data-slide-panel]");
  assert.ok(panel, "항목 상세가 캘린더 옆 패널로 열린다");
  assert.equal(panel.getAttribute("aria-label"), "리듬 연습");
  assert.equal(browser.document.querySelector('[role="dialog"]'), null, "모달이 아니라 캘린더를 계속 조작할 수 있다");
  assert.match(panel.textContent ?? "", /일정/u, "panel header shows the type");
  assert.ok(panel.contains(browser.document.activeElement), "열면 초점이 패널로 옮겨진다");
  assert.ok(first.classList.contains("calendar-event-selected"), "연 항목을 캘린더에서 표시한다");

  const second = chip("합주");
  await act(async () => { second.click(); });
  await settle();
  panel = browser.document.querySelector("aside[data-slide-panel]");
  assert.equal(panel?.getAttribute("aria-label"), "합주", "패널을 닫지 않고 다른 항목으로 바꾼다");
  assert.ok(panel?.contains(browser.document.activeElement));
  await act(async () => {
    browser.document.activeElement?.dispatchEvent(new browser.KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true }));
  });
  await settle();
  assert.equal(browser.document.querySelector("aside[data-slide-panel]"), null);
  assert.equal(browser.document.activeElement, chip("합주"), "마지막으로 연 칩으로 초점을 돌려준다");
});

test("student portal reflects new server records and removals without a full reload", async (context) => {
  browser.history.replaceState({}, "", "/dashboard/student?section=today");
  // 홈 "오늘 할 것"은 기다리는 제출을 두지 않는다(캔버스 Simplify1216 ④). 서버 항목 반영은 최근 노트 줄로 본다.
  const item: UnifiedItem = { id: "before", type: "NOTE", title: "믹스셋", date: new Date(), metadata: {},
    space: { studentId: "student", label: "학생" }, source: { kind: "PORTAL", entity: "PRIVATE_NOTE", label: "포탈" } };
  const portal = (items: UnifiedItem[]) => <StudentPortalClient
    initialLocation={resolvePortalLocation("student", { section: "today" })}
    announcements={[]} unifiedItems={items} curriculumModules={[]} assignments={[]}
    studentId="student" displayName="학생" spaceLabel="학생" externalCalendarConnection={{ connected: false }} referenceTime={new Date()}
  />;
  const assignmentLink = (id: string) => browser.document.querySelector(`a[href="/dashboard/notes/${id}?returnTo=%2Fdashboard%2Fstudent%3Fsection%3Dtoday"]`);
  const root = await render(context, portal([item]));
  assert.ok(assignmentLink("before"));
  await act(async () => root.render(portal([{ ...item, id: "after" }])));
  assert.ok(assignmentLink("after"));
  assert.equal(assignmentLink("before"), null);
  await act(async () => root.render(portal([])));
  assert.equal(assignmentLink("after"), null);
});

test("event save protects every dismissal path while pending and keeps input after an error", async (context) => {
  const pending = Promise.withResolvers<Awaited<ReturnType<typeof saveEvent>>>();
  saveEvent = async () => pending.promise;
  context.after(() => { pending.resolve({ error: "정리" }); saveEvent = async () => ({}); });
  function EventHarness() {
    const [open, setOpen] = useState(true);
    return <EventFormDialog open={open} onOpenChange={setOpen} defaultStart="2026-10-02T15:00" />;
  }
  await render(context, <EventHarness />);
  await fill("event-title", "리듬 연습");
  await press("저장");
  assert.equal(button("닫기").disabled, true);
  assert.equal(button("취소").disabled, true);
  await escape();
  await act(async () => browser.document.body.dispatchEvent(new browser.PointerEvent("pointerdown", { bubbles: true, pointerType: "mouse" })));
  assert.ok(browser.document.querySelector('[role="dialog"]'));
  await act(async () => pending.resolve({ error: "종료 시간을 확인해 주세요." }));
  await settle();
  assert.equal(browser.document.querySelector('[role="alert"]')?.textContent, "종료 시간을 확인해 주세요.");
  assert.equal((browser.document.getElementById("event-title") as unknown as HTMLInputElement).value, "리듬 연습");
  assert.equal(button("닫기").disabled, false);
  await escape();
  assert.equal(browser.document.querySelector('[role="dialog"]'), null);
});

test("own calendar event edit keeps input on failure and delete confirms before removing", async (context) => {
  const item: UnifiedItem = {
    id: "event-1", type: "EVENT", subType: "PRACTICE", title: "리듬 연습", description: "기존 메모",
    date: new Date("2026-10-09T01:00:00.000Z"), endDate: new Date("2026-10-09T02:00:00.000Z"), metadata: {},
    space: { studentId: "student", label: "학생" }, source: { kind: "PORTAL", entity: "CALENDAR_EVENT", label: "포탈" },
  };
  const updates: UnifiedItem[] = [];
  const removals: UnifiedItem[] = [];
  const busy: boolean[] = [];
  const submitted: FormData[] = [];
  editEvent = async (_previous, data) => { submitted.push(data); return { error: "종료 시간은 시작 시간 이후여야 합니다." }; };
  removeEvent = async () => { throw new Error("offline"); };
  context.after(() => { editEvent = async () => ({}); removeEvent = async () => {}; });
  await render(context, <CalendarEventActions item={item} onUpdated={(next) => updates.push(next)} onDeleted={(removed) => removals.push(removed)} onBusyChange={(value) => busy.push(value)} />);

  await press("일정 수정");
  assert.equal((browser.document.getElementById("event-edit-event-1-title") as unknown as HTMLInputElement).value, "리듬 연습");
  assert.equal((browser.document.getElementById("event-edit-event-1-start") as unknown as HTMLInputElement).value, "2026-10-09T10:00");
  await fill("event-edit-event-1-title", "리듬 연습 2");
  await press("저장");
  assert.equal(browser.document.querySelector('[role="alert"]')?.textContent, "종료 시간은 시작 시간 이후여야 합니다.");
  assert.equal((browser.document.getElementById("event-edit-event-1-title") as unknown as HTMLInputElement).value, "리듬 연습 2");
  assert.equal(submitted[0]?.get("eventId"), "event-1");
  assert.equal(submitted[0]?.get("title"), "리듬 연습 2");
  assert.deepEqual(
    ["title", "eventType", "startTime", "endTime", "description"].map((field) => submitted[0]?.get(`opened.${field}`)),
    ["리듬 연습", "PRACTICE", "2026-10-09T10:00", "2026-10-09T11:00", "기존 메모"],
    "the form sends the values it opened with so the server saves only edited fields",
  );
  assert.equal(updates.length, 0);
  assert.ok(busy.includes(true), "save locks the surrounding panel");
  // 취소하고 다시 열면 새로 연 폼에는 지난 저장 오류가 없다.
  await press("취소");
  await press("일정 수정");
  assert.equal(browser.document.querySelector('[role="alert"]'), null, "reopened edit form starts without the old error");
  await fill("event-edit-event-1-title", "리듬 연습 2");

  editEvent = async (_previous, data) => ({ id: "event-1", event: {
    id: "event-1", title: String(data.get("title")), eventType: "PRACTICE",
    startTime: "2026-10-09T01:00:00.000Z", endTime: "2026-10-09T02:00:00.000Z", description: "기존 메모",
  } });
  await press("저장");
  assert.equal(updates[0]?.title, "리듬 연습 2");
  assert.equal(browser.document.querySelector('[role="status"]')?.textContent, "일정을 저장했습니다.");
  assert.equal(busy.at(-1), false);

  await press("일정 삭제");
  assert.equal(browser.document.activeElement?.textContent, "취소", "irreversible delete starts on cancel");
  await press("삭제");
  assert.match(browser.document.querySelector('[role="alert"]')?.textContent ?? "", /삭제하지 못했습니다/u);
  assert.equal(removals.length, 0);
  await press("취소");
  await press("일정 삭제");
  assert.equal(browser.document.querySelector('[role="alert"]'), null, "reopened delete confirm starts without the old error");
  removeEvent = async () => {};
  await press("삭제");
  assert.deepEqual(removals.map((removed) => removed.id), ["event-1"]);
});

test("admin can change only the time on a student's calendar event and deletes it for that student", async (context) => {
  const item: UnifiedItem = {
    id: "event-9", type: "EVENT", subType: "NOTE", title: "합주", date: new Date("2026-11-18T05:00:00.000Z"), metadata: {},
    space: { studentId: "student-7", label: "김학생" }, source: { kind: "PORTAL", entity: "CALENDAR_EVENT", label: "포탈" },
  };
  const removals: UnifiedItem[] = [];
  const calls: unknown[][] = [];
  removeEvent = async (...args) => { calls.push(args); };
  context.after(() => { removeEvent = async () => {}; });
  await render(context, <CalendarEventActions item={item} onUpdated={() => undefined} onDeleted={(removed) => removals.push(removed)} studentOwner={{ id: "student-7", name: "김학생" }} />);
  assert.equal([...browser.document.querySelectorAll("button")].some((node) => node.textContent === "일정 수정"), false, "admin cannot edit a student's event");
  await press("일정 시간 변경");
  assert.equal(inputValue("startTime"), "2026-11-18T14:00");
  assert.equal(browser.document.querySelector('[name="title"], [name="description"], [name="eventType"]'), null);
  await press("취소");
  await press("일정 삭제");
  assert.equal(
    browser.document.querySelector('[role="group"] p')?.textContent?.trim(),
    "김학생의 이 일정을 삭제할까요? 연결된 캘린더에서도 지워지고 복구할 수 없습니다.",
  );
  assert.equal(browser.document.activeElement?.textContent, "취소");
  await press("삭제");
  assert.deepEqual(calls, [["event-9", "student-7"]]);
  assert.deepEqual(removals.map((removed) => removed.id), ["event-9"]);
});

test("public lesson calendar keeps a refused address for correction and sends only the address", async (context) => {
  const submitted: [string, string | null][] = [];
  connectCalendar = async (_previous, data) => {
    submitted.push([String(data.get("url")), data.get("provider") as string | null]);
    return submitted.length === 1
      ? { error: "Google 또는 iCloud의 전용 공개 레슨 캘린더 주소만 사용할 수 있습니다." }
      : { success: "공개 레슨 캘린더를 연결했습니다." };
  };
  context.after(() => { connectCalendar = async () => ({}); });
  await render(context, <ExternalCalendarConnection connection={{ connected: false }} />);
  assert.equal(browser.document.querySelector("select"), null, "the provider follows the pasted address");
  const privateUrl = "https://example.com/calendar.ics";
  await fill("url", privateUrl);
  await press("연결");
  const urlInput = browser.document.querySelector('input[name="url"]');
  const errorId = urlInput?.getAttribute("aria-describedby")?.split(" ").at(-1) ?? "";
  assert.match(browser.document.getElementById(errorId)?.textContent ?? "", /전용 공개 레슨 캘린더 주소/u);
  assert.equal(inputValue("url"), privateUrl, "the refused address stays for correction");
  const publicUrl = "https://calendar.google.com/calendar/ical/abc/public/basic.ics";
  await fill("url", publicUrl);
  await press("연결");
  assert.deepEqual(submitted, [[privateUrl, null], [publicUrl, null]]);
  assert.equal(inputValue("url"), "");
});

test("캘린더 아래 레슨 캘린더 안내는 연결 전 한 줄과 연결 키만 두고, 그 키가 계정 메뉴와 같은 연결 대화상자를 연다", async (context) => {
  await render(context, <ExternalCalendarNotice connection={{ connected: false }} />);
  assert.equal(browser.document.querySelector('input[name="url"]'), null, "연결 전에는 입력 상자 없이 한 줄 안내만 보인다");
  await press("레슨 캘린더 연결");
  const dialog = browser.document.querySelector('[role="dialog"]');
  assert.match(dialog?.textContent ?? "", /레슨 캘린더 가져오기/u);
  assert.ok(dialog?.contains(browser.document.activeElement), "대화상자로 초점을 옮긴다");
  assert.ok(dialog?.querySelector('input[name="url"]'), "주소 입력은 대화상자 안에 있다");
  await escape();
  assert.equal(browser.document.activeElement, button("레슨 캘린더 연결"), "닫으면 연 키로 초점을 돌려준다");
});

test("학생 상세 레슨 행은 그 날짜 노트가 있으면 노트 열기, 없으면 날짜를 채운 새 노트로 간다", async (context) => {
  await render(context, <OverviewTab
    studentId="student-1"
    referenceTime={new Date("2026-11-09T00:00:00.000Z")}
    modules={[]}
    lessons={[
      { id: "lesson-a", scheduledAt: new Date("2026-11-12T10:00:00.000Z") },
      { id: "lesson-b", scheduledAt: new Date("2026-11-19T10:00:00.000Z") },
    ]}
    lessonNoteIds={{ "student-1:2026-11-12": "note-1" }}
  />);
  const links = [...browser.document.querySelectorAll('[aria-labelledby$="-lessons-heading"] li a')]
    .map((link) => [link.textContent, link.getAttribute("href")]);
  assert.deepEqual(links, [
    ["노트 열기", "/dashboard/notes/note-1?returnTo=%2Fdashboard%2Fadmin%2Fstudents%2Fstudent-1%3Ftab%3Doverview"],
    ["수업 노트", "/dashboard/admin/students/student-1/notes/new?date=2026-11-19&returnTo=%2Fdashboard%2Fadmin%2Fstudents%2Fstudent-1%3Ftab%3Doverview"],
  ]);
});

test("admin schedule opens 전체 학생 by default with student chips, an all-notes link and a required student for booking", async (context) => {
  const students = [
    { id: "student-1", email: "minji@example.test", displayName: "민지", createdAt: null, currentModule: null, nextLessonDate: null, pendingFeedbackCount: 0, openQnaCount: 0 },
    { id: "student-2", email: "junho@example.test", displayName: "준호", createdAt: null, currentModule: null, nextLessonDate: null, pendingFeedbackCount: 0, openQnaCount: 0 },
  ];
  // 자정 직전에 돌리면 1시간짜리 일정이 다음 날로 넘어가 달력 칸 두 곳에 그려진다. 낮 시각으로 고정한다.
  const today = new Date();
  today.setHours(12, 0, 0, 0);
  const items: UnifiedItem[] = [
    { id: "lesson-1", type: "EVENT", subType: "LESSON", title: "레슨", date: today, endDate: null, metadata: {},
      space: { studentId: "student-1", label: "민지" }, source: { kind: "PORTAL", entity: "LESSON", label: "포탈" } },
    { id: "practice-2", type: "EVENT", subType: "PRACTICE", title: "리듬 연습", date: today, endDate: null, metadata: {},
      space: { studentId: "student-2", label: "준호" }, source: { kind: "PORTAL", entity: "CALENDAR_EVENT", label: "포탈" } },
  ];
  const allLoads: unknown[] = [];
  const studentLoads: string[] = [];
  const lessonRequests: string[] = [];
  // 기간 없이 부르면 서버처럼 오늘을 덮는 기간을 돌려준다(보이는 기간이 덮이면 더 읽지 않는다).
  const dayMs = 24 * 60 * 60 * 1000;
  loadAllStudentsCalendar = async (input) => {
    allLoads.push(input);
    return {
      items,
      start: input?.start ?? new Date(today.getTime() - 120 * dayMs).toISOString(),
      end: input?.end ?? new Date(today.getTime() + 120 * dayMs).toISOString(),
      truncated: false,
    };
  };
  loadStudentCalendar = async (id) => { studentLoads.push(id); return []; };
  saveLesson = async (studentId) => {
    lessonRequests.push(studentId);
    return { success: true, lesson: { id: "lesson-new", scheduledAt: today.toISOString() } };
  };
  context.after(() => {
    loadAllStudentsCalendar = async () => ({ items: [], start: "2026-01-01T00:00:00.000Z", end: "2026-04-30T23:59:59.999Z", truncated: false });
    loadStudentCalendar = async () => [];
    saveLesson = async () => ({});
  });
  browser.history.replaceState({}, "", "/dashboard/admin?section=schedule&view=calendar");
  await render(context, <AdminPortalClient
    initialLocation={resolvePortalLocation("admin", { section: "schedule", view: "calendar" })}
    initialUnifiedItems={items} students={students}
    adminId="admin" qnaThreads={[]} pendingAssignments={[]} referenceTime={today}
  />);

  const studentSelect = browser.document.getElementById("calendar-student-filter");
  assert.ok(studentSelect instanceof browser.HTMLSelectElement);
  assert.equal(studentSelect.value, "all", "학생 선택의 기본은 전체 학생");
  assert.equal(studentSelect.options[0]?.textContent, "전체 학생", "전체 학생은 맨 위에 있다");
  assert.equal(new URLSearchParams(browser.location.search).get("student"), "all", "주소로 전체 선택을 유지·공유한다");
  assert.deepEqual(allLoads, [], "서버가 읽은 기간 안이면 다시 읽지 않는다");
  const chips = [...browser.document.querySelectorAll(".fc [data-student-chip]")].map((chip) => chip.textContent);
  assert.deepEqual(chips.sort(), ["민지", "준호"], "달력 항목마다 학생 이름 칩이 붙는다");
  // 전체 노트는 사이드바 "노트"와 … 메뉴가 맡는다. 일정 머리에 같은 링크를 또 두지 않는다(IA-08).
  assert.equal([...browser.document.querySelectorAll("a")].find((link) => link.textContent === "전체 노트 보기 →"), undefined);
  assert.match(browser.document.body.textContent ?? "", /외부 캘린더 제외/u);

  // 레슨 예약은 학생을 먼저 고른다. 고르지 않으면 저장하지 않는다.
  await press("레슨 예약");
  const lessonStudent = browser.document.querySelector('select[name="lessonStudentId"]');
  assert.ok(lessonStudent instanceof browser.HTMLSelectElement, "레슨 예약 대화상자에 학생 선택이 있다");
  assert.equal(lessonStudent.required, true);
  const dialogForm = lessonStudent.form;
  assert.ok(dialogForm);
  await act(async () => {
    dialogForm.dispatchEvent(new browser.Event("submit", { bubbles: true, cancelable: true }));
  });
  await settle();
  assert.deepEqual(lessonRequests, [], "학생 없이 저장하지 않는다");
  await act(async () => {
    lessonStudent.value = "student-2";
    lessonStudent.dispatchEvent(new browser.Event("change", { bubbles: true }));
  });
  await press("레슨 저장");
  assert.deepEqual(lessonRequests, ["student-2"], "고른 학생으로 예약한다");

  // 학생 한 명을 고르면 그 학생만 읽고, 다시 전체로 돌아오면 전체를 읽는다.
  await act(async () => {
    studentSelect.value = "student-1";
    studentSelect.dispatchEvent(new browser.Event("change", { bubbles: true }));
  });
  await settle();
  assert.deepEqual(studentLoads, ["student-1"]);
  assert.equal(new URLSearchParams(browser.location.search).get("student"), "student-1");
  assert.equal(browser.document.querySelectorAll(".fc [data-student-chip]").length, 0, "학생 한 명 보기에는 칩을 붙이지 않는다");
  const select = browser.document.getElementById("calendar-student-filter");
  assert.ok(select instanceof browser.HTMLSelectElement);
  await act(async () => {
    select.value = "all";
    select.dispatchEvent(new browser.Event("change", { bubbles: true }));
  });
  await settle();
  assert.equal(allLoads.length, 1);
  assert.equal(new URLSearchParams(browser.location.search).get("student"), "all");
  assert.equal(browser.document.querySelectorAll(".fc [data-student-chip]").length, 2);
});

test("관리자 홈을 업무함으로 열면 일정 데이터를 읽지 않다가 일정 구역을 처음 열 때 한 번 읽고, 늦게 온 iCal 다음 레슨과 수업 노트 링크를 업무함에 합친다", async (context) => {
  const referenceTime = new Date();
  const students = [
    { id: "student-1", email: "minji@example.test", displayName: "민지", createdAt: null, currentModule: null, nextLessonDate: null, pendingFeedbackCount: 0, openQnaCount: 0 },
  ];
  const loads: unknown[] = [];
  loadAllStudentsCalendar = async (input) => {
    loads.push(input);
    // 연말의 달력 격자에는 다음 해도 들어간다. 실제 action과 같은 KST 기준 기간을 돌려준다.
    const { start, end } = resolveAllStudentsItemsQuery(input, referenceTime);
    return { items: [], start: start.toISOString(), end: end.toISOString(), truncated: false };
  };
  context.after(() => {
    loadAllStudentsCalendar = async () => ({ items: [], start: "2026-01-01T00:00:00.000Z", end: "2026-04-30T23:59:59.999Z", truncated: false });
    lastWorkQueueProps = null;
  });
  const lessonAt = new Date(referenceTime.getTime() + 2 * 86_400_000);
  let resolveLate: (value: { nextLessonDates: Record<string, Date> }) => void = () => undefined;
  const lateRoster = new Promise<{ nextLessonDates: Record<string, Date> }>((resolve) => {
    resolveLate = resolve;
  });
  browser.history.replaceState({}, "", "/dashboard/admin?section=work");
  await render(context, <AdminPortalClient
    initialLocation={resolvePortalLocation("admin", { section: "work" })}
    students={students} lateRoster={lateRoster}
    adminId="admin" qnaThreads={[]} pendingAssignments={[]} referenceTime={referenceTime}
  />);
  await settle();
  assert.equal(loads.length, 0, "업무함으로 열면 일정 데이터를 읽지 않는다");
  assert.equal(browser.document.querySelector('[role="tablist"][aria-label="보기"]'), null, "일정 구역은 처음 열기 전에는 그리지 않는다");
  const recordedNextLesson = () => lastWorkQueueProps?.students?.[0]?.nextLessonDate ?? null;
  assert.equal(recordedNextLesson(), null);

  // 바깥 iCal 다음 레슨이 늦게 도착하면 업무함 학생 목록에 합친다(오늘이면 오늘 레슨, 아니면 이번 주 레슨).
  await act(async () => {
    resolveLate({ nextLessonDates: { "student-1": lessonAt } });
    await lateRoster;
  });
  await settle();
  assert.equal(recordedNextLesson()?.getTime(), lessonAt.getTime(), "늦게 온 다음 레슨을 합친다");

  // 일정 구역을 처음 열 때 한 번 읽고, 다시 오가도 더 읽지 않는다.
  await act(async () => { navigateWithinPage("/dashboard/admin?section=schedule&student=all"); });
  await settle();
  assert.equal(loads.length, 1, "일정 구역을 처음 열 때 전체 학생 일정을 한 번 읽는다");
  assert.ok(browser.document.querySelector('[role="tablist"][aria-label="보기"]'));
  await act(async () => { navigateWithinPage("/dashboard/admin?section=work&student=all"); });
  await settle();
  await act(async () => { navigateWithinPage("/dashboard/admin?section=schedule&student=all"); });
  await settle();
  assert.equal(loads.length, 1, "한 번 읽은 일정은 구역을 오가도 다시 읽지 않는다");
});

test("전체 학생 일별 보기도 읽지 않은 주로 옮기면 그 기간을 더 읽는다", async (context) => {
  const students = [
    { id: "student-1", email: "minji@example.test", displayName: "민지", createdAt: null, currentModule: null, nextLessonDate: null, pendingFeedbackCount: 0, openQnaCount: 0 },
  ];
  const loads: unknown[] = [];
  loadAllStudentsCalendar = async (input) => {
    loads.push(input);
    return { items: [], start: "2025-08-01T00:00:00.000Z", end: "2025-11-30T23:59:59.999Z", truncated: false };
  };
  context.after(() => {
    loadAllStudentsCalendar = async () => ({ items: [], start: "2026-01-01T00:00:00.000Z", end: "2026-04-30T23:59:59.999Z", truncated: false });
    lastDailyListProps = null;
  });
  browser.history.replaceState({}, "", "/dashboard/admin?section=schedule&view=daily&student=all");
  await render(context, <AdminPortalClient
    initialLocation={resolvePortalLocation("admin", { section: "schedule", view: "daily", student: "all" })}
    initialUnifiedItems={[]} students={students}
    adminId="admin" qnaThreads={[]} pendingAssignments={[]} referenceTime={new Date()}
  />);
  assert.equal(typeof lastDailyListProps?.onVisibleRangeChange, "function", "일별 보기에 기간 알림을 연결한다");
  await act(async () => {
    lastDailyListProps?.onVisibleRangeChange?.(new Date("2025-09-07T00:00:00+09:00"), new Date("2025-09-13T23:59:59.999+09:00"));
  });
  await settle();
  assert.ok(loads.length >= 1, "읽지 않은 주로 옮기면 전체 학생 일정을 더 읽는다");
});

test("전체 학생 기간 읽기 오류는 그 기간을 다시 읽어 성공하거나 읽은 기간으로 옮기면 사라지고, 다시 시도는 보던 기간을 읽는다", async (context) => {
  const students = [
    { id: "student-1", email: "minji@example.test", displayName: "민지", createdAt: null, currentModule: null, nextLessonDate: null, pendingFeedbackCount: 0, openQnaCount: 0 },
  ];
  const loads: ({ start?: string; end?: string } | undefined)[] = [];
  let failNext = false;
  loadAllStudentsCalendar = async (input) => {
    loads.push(input);
    if (failNext) {
      failNext = false;
      throw new Error("network");
    }
    return { items: [], start: input?.start ?? "2026-01-01T00:00:00.000Z", end: input?.end ?? "2026-12-31T23:59:59.999Z", truncated: false };
  };
  context.after(() => {
    loadAllStudentsCalendar = async () => ({ items: [], start: "2026-01-01T00:00:00.000Z", end: "2026-04-30T23:59:59.999Z", truncated: false });
    lastDailyListProps = null;
  });
  const referenceTime = new Date("2026-11-14T03:00:00.000Z");
  browser.history.replaceState({}, "", "/dashboard/admin?section=schedule&view=daily&student=all");
  await render(context, <AdminPortalClient
    initialLocation={resolvePortalLocation("admin", { section: "schedule", view: "daily", student: "all" })}
    initialUnifiedItems={[]} students={students}
    initialAllStudentsWindow={{ start: "2026-08-01T00:00:00.000Z", end: "2027-01-31T23:59:59.999Z", truncated: false }}
    adminId="admin" qnaThreads={[]} pendingAssignments={[]} referenceTime={referenceTime}
  />);
  const old = [new Date("2025-09-07T00:00:00+09:00"), new Date("2025-09-13T23:59:59.999+09:00")] as const;
  const current = [new Date("2026-11-08T00:00:00+09:00"), new Date("2026-11-14T23:59:59.999+09:00")] as const;
  const showRange = async (range: readonly [Date, Date]) => {
    await act(async () => lastDailyListProps?.onVisibleRangeChange?.(range[0], range[1]));
    await settle();
  };
  const errorShown = () => /이 기간의 전체 학생 일정을 불러오지 못했습니다/u.test(browser.document.body.textContent ?? "");

  failNext = true;
  await showRange(old);
  assert.equal(errorShown(), true, "읽지 못한 기간은 알린다");
  await showRange(current);
  assert.equal(errorShown(), false, "이미 읽은 기간으로 옮기면 오류 줄이 사라진다");
  await showRange(old);
  assert.equal(errorShown(), false, "실패한 기간으로 돌아와 다시 읽어 성공하면 오류 줄이 없다");

  const older = [new Date("2025-03-02T00:00:00+09:00"), new Date("2025-03-08T23:59:59.999+09:00")] as const;
  failNext = true;
  await showRange(older);
  assert.equal(errorShown(), true);
  const before = loads.length;
  await press("다시 시도");
  await settle();
  assert.equal(errorShown(), false, "다시 시도로 그 기간을 읽으면 오류 줄이 사라진다");
  const retried = loads.slice(before);
  assert.ok(retried.length >= 1 && retried.every((input) => input?.start !== undefined), "다시 시도는 전체를 처음부터 읽지 않고 보던 기간을 읽는다");
  assert.ok(retried.some((input) => new Date(input!.start!) <= older[0] && new Date(input!.end!) >= older[1]), "보던 기간을 덮는 범위를 읽는다");
});

test("전체 학생 기간을 다시 읽으면 그 기간에서 지워지거나 옮겨진 항목을 지우고 기간 밖 항목은 둔다", async (context) => {
  const students = [
    { id: "student-1", email: "minji@example.test", displayName: "민지", createdAt: null, currentModule: null, nextLessonDate: null, pendingFeedbackCount: 0, openQnaCount: 0 },
  ];
  const item = (id: string, iso: string, title = id): UnifiedItem => ({
    id, type: "EVENT", subType: "PRACTICE", title, date: new Date(iso), endDate: null, metadata: {},
    space: { studentId: "student-1", label: "민지" }, source: { kind: "PORTAL", entity: "CALENDAR_EVENT", label: "포탈" },
  });
  const firstWindow = { start: "2026-01-01T00:00:00.000Z", end: "2026-04-30T23:59:59.999Z" };
  const laterWindow = { start: "2025-07-31T15:00:00.000Z", end: "2025-11-30T14:59:59.999Z" };
  const deleted = item("deleted", "2026-02-10T01:00:00.000Z");
  const kept = item("kept", "2026-02-11T01:00:00.000Z");
  const staleLater = item("stale-later", "2025-09-10T01:00:00.000Z");
  const outside = item("outside", "2025-06-01T01:00:00.000Z");
  const freshLater = item("fresh-later", "2025-09-09T01:00:00.000Z");
  let firstWindowItems = [deleted, kept];
  let firstWindowTruncated = false;
  loadAllStudentsCalendar = async (input) => {
    if (input?.start && input.start < "2026") return { items: [freshLater], ...laterWindow, truncated: false };
    return { items: firstWindowItems, ...firstWindow, truncated: firstWindowTruncated };
  };
  context.after(() => {
    loadAllStudentsCalendar = async () => ({ items: [], start: "2026-01-01T00:00:00.000Z", end: "2026-04-30T23:59:59.999Z", truncated: false });
    lastDailyListProps = null;
  });
  browser.history.replaceState({}, "", "/dashboard/admin?section=schedule&view=daily&student=all");
  await render(context, <AdminPortalClient
    initialLocation={resolvePortalLocation("admin", { section: "schedule", view: "daily", student: "all" })}
    initialUnifiedItems={[deleted, kept, staleLater, outside]} students={students}
    initialAllStudentsWindow={{ ...firstWindow, truncated: false }}
    adminId="admin" qnaThreads={[]} pendingAssignments={[]} referenceTime={new Date("2026-02-01T00:00:00.000Z")}
  />);
  const shownIds = () => (lastDailyListProps?.items ?? []).map((shown) => shown.id).sort();

  // 읽지 않은 기간으로 옮기면 그 기간 응답으로 교체한다: 응답에 없는 stale-later는 지우고 다른 기간 항목은 둔다.
  await act(async () => {
    lastDailyListProps?.onVisibleRangeChange?.(new Date("2025-09-07T00:00:00+09:00"), new Date("2025-09-13T23:59:59.999+09:00"));
  });
  await settle();
  assert.deepEqual(shownIds(), ["deleted", "fresh-later", "kept", "outside"]);

  // 응답이 상한에 걸려 잘렸으면 빠진 항목을 지우지 않는다.
  firstWindowItems = [kept];
  firstWindowTruncated = true;
  const pageShow = new browser.Event("pageshow");
  Object.defineProperty(pageShow, "persisted", { value: true });
  await act(async () => {
    browser.dispatchEvent(pageShow);
  });
  await settle();
  assert.deepEqual(shownIds(), ["deleted", "fresh-later", "kept", "outside"], "잘린 응답은 병합만 한다");

  // 돌아와 읽은 기간을 다시 받으면 다른 곳에서 지운 항목이 사라지고, 옮겨진 항목은 새 시각으로 바뀐다.
  firstWindowItems = [item("kept", "2026-03-01T01:00:00.000Z", "옮긴 일정")];
  firstWindowTruncated = false;
  const again = new browser.Event("pageshow");
  Object.defineProperty(again, "persisted", { value: true });
  await act(async () => {
    browser.dispatchEvent(again);
  });
  await settle();
  assert.deepEqual(shownIds(), ["fresh-later", "kept", "outside"], "기간 안에서 응답에 없는 항목만 지운다");
  assert.equal(lastDailyListProps?.items?.find((shown) => shown.id === "kept")?.title, "옮긴 일정");
});

test("학생 한 명 일정도 돌아와 다시 읽으면 다른 곳에서 지운 항목을 지우고, 잘린 응답이면 병합만 한다", async (context) => {
  const students = [
    { id: "student-1", email: "minji@example.test", displayName: "민지", createdAt: null, currentModule: null, nextLessonDate: null, pendingFeedbackCount: 0, openQnaCount: 0 },
  ];
  const item = (id: string, iso: string): UnifiedItem => ({
    id, type: "EVENT", subType: "PRACTICE", title: id, date: new Date(iso), endDate: null, metadata: {},
    space: { studentId: "student-1", label: "민지" }, source: { kind: "PORTAL", entity: "CALENDAR_EVENT", label: "포탈" },
  });
  const deleted = item("deleted", "2026-02-10T01:00:00.000Z");
  const kept = item("kept", "2026-02-11T01:00:00.000Z");
  const window = { start: "2025-02-01T00:00:00.000Z", end: "2027-02-01T23:59:59.999Z" };
  let truncated = true;
  const requested: string[] = [];
  loadStudentCalendarWindow = async (studentId) => {
    requested.push(studentId);
    return { items: [kept], ...window, truncated };
  };
  context.after(() => {
    loadStudentCalendarWindow = async () => ({ items: [], start: "2025-11-14T00:00:00.000Z", end: "2027-11-14T23:59:59.999Z", truncated: true });
    lastDailyListProps = null;
  });
  browser.history.replaceState({}, "", "/dashboard/admin?section=schedule&view=daily&student=student-1");
  await render(context, <AdminPortalClient
    initialLocation={resolvePortalLocation("admin", { section: "schedule", view: "daily", student: "student-1" })}
    initialStudentId="student-1"
    initialUnifiedItems={[deleted, kept]} students={students}
    adminId="admin" qnaThreads={[]} pendingAssignments={[]} referenceTime={new Date("2026-02-01T00:00:00.000Z")}
  />);
  const shownIds = () => (lastDailyListProps?.items ?? []).map((shown) => shown.id).sort();
  const returnToPage = async () => {
    const pageShow = new browser.Event("pageshow");
    Object.defineProperty(pageShow, "persisted", { value: true });
    await act(async () => { browser.dispatchEvent(pageShow); });
    await settle();
  };
  assert.deepEqual(shownIds(), ["deleted", "kept"]);

  await returnToPage();
  assert.deepEqual(requested, ["student-1"], "보고 있는 학생만 다시 읽는다");
  assert.deepEqual(shownIds(), ["deleted", "kept"], "잘린 응답은 병합만 한다");

  truncated = false;
  await returnToPage();
  assert.deepEqual(shownIds(), ["kept"], "읽은 기간 안에서 응답에 없는 항목은 지운다");
});

test("관리자가 그룹 사본을 옮기기 전 확인 창은 취소·Esc면 제자리로, 확인이면 한 번만 옮긴다", { concurrency: false }, async (context) => {
  const calls: string[] = [];
  function Harness() {
    const [open, setOpen] = useState(true);
    return (
      <>
        <button type="button" onClick={() => setOpen(true)}>다시 끌기</button>
        <GroupCopyMoveDialog
          studentName="김학생"
          open={open}
          onCancel={() => { calls.push("cancel"); setOpen(false); }}
          onConfirm={() => { calls.push("confirm"); setOpen(false); }}
        />
      </>
    );
  }
  await render(context, <Harness />);
  const dialog = () => browser.document.querySelector('[role="dialog"]');
  assert.ok(dialog(), "끌어 놓으면 저장 전에 확인 창이 열린다");
  assert.match(dialog()!.textContent ?? "", /이 학생 일정만 옮길까요\?/u);
  assert.match(dialog()!.textContent ?? "", /김학생 일정만 그룹 일정에서 떼어지고, 다른 멤버 일정과 그룹 원본은 그대로입니다/u);
  assert.equal(browser.document.activeElement?.textContent, "취소", "취소에 먼저 초점이 간다");

  await press("취소");
  assert.deepEqual(calls, ["cancel"]);
  assert.equal(dialog(), null);

  await press("다시 끌기");
  await escape();
  assert.deepEqual(calls, ["cancel", "cancel"], "Esc도 취소(제자리)다");

  await press("다시 끌기");
  await press("이 학생 일정만 옮기기");
  assert.deepEqual(calls, ["cancel", "cancel", "confirm"], "확인은 취소를 함께 부르지 않는다");
  assert.equal(dialog(), null);
});
