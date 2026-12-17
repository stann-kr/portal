/**
 * 노트 옆 보조 칸(5단계: 학생 요약·과제 제출 목록/상세·7일 일정) 서버 액션을 격리 D1에서 검증한다.
 * - 대상 혼동(다른 학생 ID·다른 학생 제출·그룹 외 학생) 차단
 * - 다른 학생 피드백 비혼입
 * - 학생 세션·비로그인·수강 종료·휴지통 노트·해제된 그룹 거절
 * - 정기 과제 회차 생성 0(assignment_tasks 증가 0) 및 레슨 생성 0
 * - 외부 캘린더 feed 호출 0(globalThis.fetch 호출 시 즉시 실패)
 * - 7일 KST 자정 일정 경계·기간 상한·잘림·페이지네이션
 */
import assert from "node:assert/strict";
import { after, before, mock, test, type TestContext } from "node:test";
import { eq } from "drizzle-orm";
import { drizzle } from "drizzle-orm/d1";
import * as schema from "@/db/schema";
import {
  assignmentRecurrences,
  assignmentTasks,
  assignments,
  calendarEvents,
  externalCalendarSubscriptions,
  feedbacks,
  instructorMemos,
  lessonGroupMembers,
  lessonGroups,
  lessons,
  privateNotes,
  profiles,
} from "@/db/schema";
import type { AuthSession } from "@/lib/auth-guard";
import { encryptExternalCalendarUrl } from "@/lib/external-calendar";
import { AGENDA_MAX_ITEMS, STUDENT_MEMO_PREVIEW_MAX_CHARS, SUBMISSION_LIST_LIMIT } from "@/lib/pane-views";
import { createIsolatedPortalD1, type IsolatedPortalD1 } from "@/test/isolated-d1";

let activeDb: IsolatedPortalD1["db"];
let session: AuthSession | null;
let actions: typeof import("@/lib/actions/paneViews");

mock.module("@/auth", { namedExports: { auth: async () => session } });
mock.module("@/db/client", {
  namedExports: {
    createDb: () => activeDb,
    createDbContext: () => ({ kind: "d1", db: activeDb }),
  },
});

const realFetch = globalThis.fetch;
let fetchCalls = 0;

before(async () => {
  globalThis.fetch = (async (input: unknown) => {
    fetchCalls += 1;
    throw new Error(`보조 보기 조회 중 외부 요청 금지: ${String(input)}`);
  }) as typeof fetch;
  actions = await import("@/lib/actions/paneViews");
});

after(() => {
  globalThis.fetch = realFetch;
  mock.restoreAll();
});

function signIn(id: string, role: "admin" | "student") {
  session = {
    expires: "2099-01-01T00:00:00.000Z",
    user: { id, role, email: `${id}@example.com`, name: id, image: null },
  };
}

async function setup(t: TestContext) {
  const isolated = await createIsolatedPortalD1();
  const executedSql: string[] = [];
  const spiedBinding = new Proxy(isolated.binding, {
    get(target, prop, receiver) {
      if (prop === "prepare") {
        return (query: string) => {
          executedSql.push(query);
          return target.prepare(query);
        };
      }
      const value = Reflect.get(target, prop, receiver);
      return typeof value === "function" ? value.bind(target) : value;
    },
  });
  activeDb = drizzle(spiedBinding, { schema });
  fetchCalls = 0;

  const testCalendarKeyBytes = new Uint8Array(32).fill(7);
  const previousCalendarKey = process.env.EXTERNAL_CALENDAR_ENCRYPTION_KEY;
  process.env.EXTERNAL_CALENDAR_ENCRYPTION_KEY = Buffer.from(testCalendarKeyBytes).toString("base64url");
  t.after(async () => {
    if (previousCalendarKey === undefined) delete process.env.EXTERNAL_CALENDAR_ENCRYPTION_KEY;
    else process.env.EXTERNAL_CALENDAR_ENCRYPTION_KEY = previousCalendarKey;
    await isolated.dispose();
  });

  const now = new Date();
  const futureLesson = new Date(now.getTime() + 2 * 24 * 60 * 60 * 1_000);
  const pastLesson = new Date(now.getTime() - 2 * 24 * 60 * 60 * 1_000);
  const farFutureLesson = new Date(now.getTime() + 60 * 24 * 60 * 60 * 1_000);

  await activeDb.insert(profiles).values([
    { id: "admin", role: "admin", email: "admin@example.com", displayName: "Stann" },
    { id: "a", role: "student", email: "a@example.com", displayName: "민지" },
    { id: "b", role: "student", email: "b@example.com", displayName: "준호" },
    { id: "c", role: "student", email: "c@example.com", displayName: "서연" },
    { id: "archived", role: "student", email: "old@example.com", displayName: "종료학생", accountStatus: "ARCHIVED", archivedAt: pastLesson },
  ]);

  await activeDb.insert(lessonGroups).values([
    { id: "group-ab", name: "화목반" },
    { id: "group-c", name: "금요반" },
  ]);
  await activeDb.insert(lessonGroupMembers).values([
    { groupId: "group-ab", studentId: "a" },
    { groupId: "group-ab", studentId: "b" },
    { groupId: "group-c", studentId: "c" },
  ]);

  await activeDb.insert(privateNotes).values([
    { id: "note-a", studentId: "a", authorId: "admin", title: "민지 노트", contentHtml: "<p>오늘 수업</p>", createdAt: now, updatedAt: now },
    { id: "note-group", studentId: "a", authorId: "admin", groupId: "group-ab", title: "그룹 노트", contentHtml: "<p>그룹</p>", createdAt: now, updatedAt: now },
    { id: "note-trashed", studentId: "a", authorId: "admin", title: "삭제됨", contentHtml: "<p>x</p>", deletedAt: now, createdAt: now, updatedAt: now },
  ]);

  // 활성 정기 과제 규칙이 있어도 보조 보기 조회는 회차를 생성하지 않아야 한다.
  await activeDb.insert(assignmentRecurrences).values({
    id: "rec-a",
    studentId: "a",
    title: "매주 믹스셋",
    descriptionHtml: "<p>주간 과제</p>",
    submissionFormat: "MIX",
    startDate: "2025-01-01",
    intervalWeeks: 1,
    weekdays: 0b1111111,
    dueTime: "23:59",
    hasDue: true,
    createdById: "admin",
  });

  // 실제로 복호화 가능한 외부 캘린더 구독 feed가 있어도 보조 보기 조회는 외부 fetch 호출이 0이어야 한다.
  const encryptedFeed = await encryptExternalCalendarUrl({
    url: "https://calendar.google.com/calendar/ical/test%40example.com/public/basic.ics",
    studentId: "a",
    provider: "GOOGLE",
    key: testCalendarKeyBytes,
  });
  await activeDb.insert(externalCalendarSubscriptions).values({
    id: "feed-a",
    studentId: "a",
    provider: "GOOGLE",
    label: "외부 일정",
    encryptedUrl: encryptedFeed.encryptedUrl,
    urlIv: encryptedFeed.urlIv,
  });

  await activeDb.insert(lessons).values([
    { id: "lesson-past", studentId: "a", scheduledAt: pastLesson },
    { id: "lesson-next", studentId: "a", scheduledAt: futureLesson },
    { id: "lesson-b", studentId: "b", scheduledAt: futureLesson },
    { id: "lesson-b-far", studentId: "b", scheduledAt: farFutureLesson },
  ]);

  await activeDb.insert(assignmentTasks).values([
    { id: "task-open-a", studentId: "a", title: "미제출 과제", submissionFormat: "TEXT", dueAt: futureLesson },
    { id: "task-closed-a", studentId: "a", title: "닫힌 과제", submissionFormat: "TEXT", dueAt: futureLesson, closedAt: pastLesson },
    { id: "task-done-a", studentId: "a", title: "완료 과제", submissionFormat: "MIX", dueAt: futureLesson },
    { id: "task-b", studentId: "b", title: "준호 과제", submissionFormat: "MIX", dueAt: futureLesson },
  ]);

  await activeDb.insert(assignments).values([
    {
      id: "sub-a-1",
      studentId: "a",
      taskId: "task-done-a",
      mediaUrl: "https://youtu.be/abc12345678",
      textHtml: "<p>민지 제출 내용입니다.</p>",
      submittedAt: now,
    },
    {
      id: "sub-b-1",
      studentId: "b",
      taskId: "task-b",
      mediaUrl: "https://youtu.be/xyz98765432",
      textHtml: "<p>준호 제출 내용입니다.</p>",
      submittedAt: now,
    },
  ]);

  await activeDb.insert(feedbacks).values([
    { id: "fb-a-1", assignmentId: "sub-a-1", timeMarker: 65, timeMarkerEnd: 95, content: "민지 구간 피드백" },
    { id: "fb-b-1", assignmentId: "sub-b-1", timeMarker: 30, content: "준호 비밀 피드백" },
  ]);

  const longMemo = "학생장기메모내용".repeat(40);
  await activeDb.insert(instructorMemos).values([
    { id: "memo-a-student", studentId: "a", noteId: null, memoDate: null, contentHtml: `<p>${longMemo}</p>`, createdAt: now, updatedAt: now },
    { id: "memo-a-date", studentId: "a", noteId: null, memoDate: "2026-12-17", contentHtml: "<p>날짜별 메모는 전체 메모 미리보기에 섞이지 않는다</p>", createdAt: now, updatedAt: now },
    { id: "memo-b-student", studentId: "b", noteId: null, memoDate: null, contentHtml: "<p>준호 장기 메모</p>", createdAt: now, updatedAt: now },
  ]);

  signIn("admin", "admin");
  return { now, futureLesson, executedSql };
}

const personal = { kind: "note", noteId: "note-a" } as const;
const group = { kind: "note", noteId: "note-group" } as const;
const denied = { status: "denied" } as const;

test("대상 후보 조회는 개인 노트는 자동 확정하고 그룹 노트는 첫 멤버를 임의로 고르지 않는다", async (t) => {
  await setup(t);

  const personalTarget = await actions.resolvePaneTarget(personal);
  assert.equal(personalTarget.status, "ok");
  if (personalTarget.status !== "ok") return;
  assert.equal(personalTarget.data.isGroup, false);
  assert.deepEqual(personalTarget.data.defaultStudent, { id: "a", name: "민지" });

  const groupTarget = await actions.resolvePaneTarget(group);
  assert.equal(groupTarget.status, "ok");
  if (groupTarget.status !== "ok") return;
  assert.equal(groupTarget.data.isGroup, true);
  assert.equal(groupTarget.data.defaultStudent, null, "그룹 노트는 멤버를 자동 선택하지 않는다");
  assert.deepEqual(groupTarget.data.members.map((m) => m.id).sort(), ["a", "b"]);

  // 수강 종료 멤버는 후보에서 제외된다.
  await activeDb.update(profiles).set({ accountStatus: "ARCHIVED", archivedAt: new Date() }).where(eq(profiles.id, "b"));
  const afterArchive = await actions.resolvePaneTarget(group);
  assert.equal(afterArchive.status, "ok");
  if (afterArchive.status === "ok") {
    assert.deepEqual(afterArchive.data.members.map((m) => m.id), ["a"]);
  }

  // 해제된 그룹은 거절된다.
  await activeDb.update(lessonGroups).set({ dissolvedAt: new Date() }).where(eq(lessonGroups.id, "group-ab"));
  assert.deepEqual(await actions.resolvePaneTarget(group), denied);
});

test("학생 요약은 DB 다음 레슨·과제 상태·전체 메모 미리보기만 읽고 회차 생성 0·외부 호출 0을 지킨다", async (t) => {
  await setup(t);
  const taskCountBefore = (await activeDb.select().from(assignmentTasks)).length;
  const lessonCountBefore = (await activeDb.select().from(lessons)).length;

  const summary = await actions.readStudentSummaryPane(personal, "a");
  assert.equal(summary.status, "ok");
  if (summary.status !== "ok") return;

  assert.equal(summary.data.studentId, "a");
  assert.equal(summary.data.studentName, "민지");
  assert.equal(summary.data.groupName, "화목반");
  assert.equal(summary.data.nextLesson?.id, "lesson-next");
  assert.equal(summary.data.upcomingLessonCount, 1);
  assert.equal(summary.data.assignments.pendingFeedbackCount, 0);
  assert.equal(summary.data.assignments.openTaskCount, 1, "닫힌(closedAt) 미제출 과제는 집계에서 제외한다");
  assert.equal(summary.data.assignments.totalSubmissionCount, 1);
  assert.equal(summary.data.assignments.recentSubmissions[0]?.id, "sub-a-1");
  assert.ok(summary.data.studentMemo);
  assert.equal(summary.data.studentMemo?.truncated, true);
  assert.equal(Array.from(summary.data.studentMemo?.preview ?? "").length, STUDENT_MEMO_PREVIEW_MAX_CHARS + 1);
  assert.equal(summary.data.studentMemo?.preview.includes("날짜별 메모"), false);

  // 회차 생성 0, 레슨 생성 0, 외부 fetch 호출 0
  assert.equal((await activeDb.select().from(assignmentTasks)).length, taskCountBefore);
  assert.equal((await activeDb.select().from(lessons)).length, lessonCountBefore);
  assert.equal(fetchCalls, 0);
});

test("대상 혼동·다른 학생 피드백·학생 세션·비활성 대상을 모두 거절한다", async (t) => {
  await setup(t);

  // 1) 개인 노트(민지) 범위에서 다른 학생(준호) 요청 거절
  assert.deepEqual(await actions.readStudentSummaryPane(personal, "b"), denied);
  assert.deepEqual(await actions.listStudentSubmissionsPane(personal, "b"), denied);
  assert.deepEqual(await actions.readSubmissionDetailPane(personal, "b", "sub-b-1"), denied);
  assert.deepEqual(await actions.readStudentAgendaPane(personal, "b"), denied);

  // 2) 개인 노트(민지) 범위에서 준호의 제출 ID를 민지 ID로 요청 → 거절(다른 학생 피드백 유출 0)
  assert.deepEqual(await actions.readSubmissionDetailPane(personal, "a", "sub-b-1"), denied);

  // 3) 민지 본인 제출 상세는 민지 피드백만 포함하고 준호 피드백이 섞이지 않는다
  const detailA = await actions.readSubmissionDetailPane(personal, "a", "sub-a-1");
  assert.equal(detailA.status, "ok");
  if (detailA.status === "ok") {
    assert.deepEqual(detailA.data.feedbacks.map((f) => f.id), ["fb-a-1"]);
    assert.equal(detailA.data.feedbacks.some((f) => f.content.includes("준호")), false);
  }

  // 4) 그룹 노트(화목반: a, b)에서는 멤버 b 허용, 그룹 외 학생 c·보관 학생 archived 거절
  assert.equal((await actions.readStudentSummaryPane(group, "b")).status, "ok");
  assert.equal((await actions.readSubmissionDetailPane(group, "b", "sub-b-1")).status, "ok");
  assert.deepEqual(await actions.readSubmissionDetailPane(group, "b", "sub-a-1"), denied, "그룹 내에서도 다른 멤버 제출 ID 혼동 거절");
  assert.deepEqual(await actions.readStudentSummaryPane(group, "c"), denied);
  assert.deepEqual(await actions.readStudentSummaryPane(group, "archived"), denied);

  // 5) 새 노트 초안의 서버 멤버십 검증
  assert.equal((await actions.readStudentSummaryPane({ kind: "new", studentId: "a", groupId: "group-ab" }, "b")).status, "ok");
  assert.deepEqual(await actions.readStudentSummaryPane({ kind: "new", studentId: "a", groupId: "group-c" }, "c"), denied);
  assert.deepEqual(await actions.readStudentSummaryPane({ kind: "new", studentId: "a", groupId: null }, "b"), denied);

  // 6) 휴지통 노트·없는 노트 거절
  assert.deepEqual(await actions.resolvePaneTarget({ kind: "note", noteId: "note-trashed" }), denied);
  assert.deepEqual(await actions.readStudentSummaryPane({ kind: "note", noteId: "missing" }, "a"), denied);

  // 7) 학생 세션·비로그인 거절
  signIn("a", "student");
  assert.deepEqual(await actions.resolvePaneTarget(personal), denied);
  assert.deepEqual(await actions.readStudentSummaryPane(personal, "a"), denied);
  assert.deepEqual(await actions.listStudentSubmissionsPane(personal, "a"), denied);
  assert.deepEqual(await actions.readSubmissionDetailPane(personal, "a", "sub-a-1"), denied);
  assert.deepEqual(await actions.readStudentAgendaPane(personal, "a"), denied);

  session = null;
  assert.deepEqual(await actions.resolvePaneTarget(personal), denied);
  assert.deepEqual(await actions.readStudentSummaryPane(personal, "a"), denied);
  assert.equal(fetchCalls, 0);
});

test("과제 제출 목록은 커서 페이지네이션을 지원하고 회차를 생성하지 않는다", async (t) => {
  await setup(t);
  const base = Date.now() - 100_000;
  for (let i = 0; i < SUBMISSION_LIST_LIMIT + 3; i += 1) {
    await activeDb.insert(assignments).values({
      id: `extra-sub-${String(i).padStart(2, "0")}`,
      studentId: "a",
      textHtml: `<p>제출 ${i}</p>`,
      submittedAt: new Date(base - i * 1_000),
    });
  }
  const tasksBefore = (await activeDb.select().from(assignmentTasks)).length;

  const first = await actions.listStudentSubmissionsPane(personal, "a", null);
  assert.equal(first.status, "ok");
  if (first.status !== "ok") return;
  assert.equal(first.data.rows.length, SUBMISSION_LIST_LIMIT);
  assert.ok(first.data.next);

  const second = await actions.listStudentSubmissionsPane(personal, "a", first.data.next);
  assert.equal(second.status, "ok");
  if (second.status !== "ok") return;
  assert.equal(second.data.rows.length, 4); // 초기 sub-a-1 + 추가 3건
  assert.equal(second.data.next, null);
  assert.equal((await activeDb.select().from(assignmentTasks)).length, tasksBefore);
  assert.equal(fetchCalls, 0);
});

test("7일 일정은 DB 일정만 자정 KST 경계로 읽고 D1 조회 범위·기간 상한·잘림·회차 생성 0·외부 feed 호출 0을 지킨다", async (t) => {
  const { executedSql } = await setup(t);
  const taskCountBefore = (await activeDb.select().from(assignmentTasks)).length;
  const lessonCountBefore = (await activeDb.select().from(lessons)).length;
  const eventCountBefore = (await activeDb.select().from(calendarEvents)).length;

  executedSql.length = 0;
  const initial = await actions.readStudentAgendaPane(personal, "a", null);
  assert.equal(initial.status, "ok");
  if (initial.status !== "ok") return;

  // D1 조회 범위 보호: 7일 일정은 그룹 레슨 전체를 스캔하지 않고, 모든 lessons 조회가 기간 하한·상한을 가진다.
  const agendaSql = [...executedSql];
  assert.equal(
    agendaSql.some((sql) => /\blesson_group_members\b/iu.test(sql)),
    false,
    `7일 일정 조회 중 lesson_group_members 전체 조회가 없어야 한다: ${agendaSql.join(" | ")}`,
  );
  const lessonQueries = agendaSql.filter((sql) => /\bfrom\s+"?lessons"?/iu.test(sql));
  assert.ok(lessonQueries.length >= 1, "lessons 조회가 실행되어야 한다");
  for (const sql of lessonQueries) {
    assert.match(sql, />=/u, `lessons 조회는 기간 하한(>=)을 포함해야 한다: ${sql}`);
    assert.match(sql, /<=/u, `lessons 조회는 기간 상한(<=)을 포함해야 한다: ${sql}`);
  }
  assert.equal((await activeDb.select().from(assignmentTasks)).length, taskCountBefore, "회차 생성 0");
  assert.equal((await activeDb.select().from(lessons)).length, lessonCountBefore, "레슨 생성 0");
  assert.equal((await activeDb.select().from(calendarEvents)).length, eventCountBefore, "일정 생성 0");
  assert.equal(fetchCalls, 0);

  // 그룹 노트 맥락에서도 7일 일정은 선택한 한 학생의 7일 범위 lessons만 조회한다(기간 밖 그룹 레슨 스캔 금지).
  executedSql.length = 0;
  const groupAgenda = await actions.readStudentAgendaPane(group, "a", null);
  assert.equal(groupAgenda.status, "ok");
  const groupLessonQueries = executedSql.filter((sql) => /\bfrom\s+"?lessons"?/iu.test(sql));
  assert.ok(groupLessonQueries.length >= 1);
  for (const sql of groupLessonQueries) {
    assert.match(sql, />=/u, `그룹 노트 일정 lessons 조회도 기간 하한(>=)이 있어야 한다: ${sql}`);
    assert.match(sql, /<=/u, `그룹 노트 일정 lessons 조회도 기간 상한(<=)이 있어야 한다: ${sql}`);
  }
  if (groupAgenda.status === "ok") {
    assert.equal(groupAgenda.data.items.some((item) => item.id === "lesson-b" || item.id === "lesson-b-far"), false);
  }
  assert.equal(fetchCalls, 0);

  const { startKey, endKey, days } = initial.data;
  assert.equal(days.length, 7);

  // 주의 첫날 00:00 KST, 마지막날 23:59 KST, 다음 주 00:00 KST(제외) 일정 추가
  const startMidnightUtc = new Date(`${startKey}T00:00:00.000+09:00`);
  const endLateUtc = new Date(`${endKey}T23:59:00.000+09:00`);
  const nextWeekMidnightUtc = new Date(new Date(`${endKey}T23:59:59.999+09:00`).getTime() + 1_000);

  await activeDb.insert(calendarEvents).values([
    { id: "ev-start-midnight", userId: "a", eventType: "PRACTICE", title: "자정 시작 연습", startTime: startMidnightUtc },
    { id: "ev-end-late", userId: "a", eventType: "PRACTICE", title: "마지막날 심야 연습", startTime: endLateUtc },
    { id: "ev-outside-next", userId: "a", eventType: "PRACTICE", title: "다음 주 자정", startTime: nextWeekMidnightUtc },
    { id: "ev-other-student", userId: "b", eventType: "PRACTICE", title: "준호 일정", startTime: startMidnightUtc },
  ]);

  const week = await actions.readStudentAgendaPane(personal, "a", startKey);
  assert.equal(week.status, "ok");
  if (week.status !== "ok") return;
  const ids = week.data.items.map((item) => item.id);
  assert.ok(ids.includes("ev-start-midnight"));
  assert.ok(ids.includes("ev-end-late"));
  assert.equal(ids.includes("ev-outside-next"), false);
  assert.equal(ids.includes("ev-other-student"), false);
  assert.ok(week.data.items.every((item) => item.source.kind === "PORTAL"));
  assert.equal(fetchCalls, 0);

  // 기간 상한 초과 및 잘못된 날짜 거절
  assert.deepEqual(await actions.readStudentAgendaPane(personal, "a", "2020-01-01"), denied);
  assert.deepEqual(await actions.readStudentAgendaPane(personal, "a", "2035-01-01"), denied);
  assert.deepEqual(await actions.readStudentAgendaPane(personal, "a", "2026-02-31"), denied);

  // 상한 초과 시 truncated 표시 (D1 statement당 bind 100개 제한을 지켜 묶음으로 넣는다)
  const bulk = Array.from({ length: AGENDA_MAX_ITEMS + 5 }, (_, index) => ({
    id: `bulk-ev-${index}`,
    userId: "a",
    eventType: "PRACTICE" as const,
    title: `연습 ${index}`,
    startTime: new Date(startMidnightUtc.getTime() + index * 60_000),
  }));
  for (let offset = 0; offset < bulk.length; offset += 15) {
    await activeDb.insert(calendarEvents).values(bulk.slice(offset, offset + 15));
  }
  const fullWeek = await actions.readStudentAgendaPane(personal, "a", startKey);
  assert.equal(fullWeek.status, "ok");
  if (fullWeek.status === "ok") {
    assert.equal(fullWeek.data.truncated, true);
    assert.ok(fullWeek.data.items.length <= AGENDA_MAX_ITEMS);
  }
  assert.equal(fetchCalls, 0);
});
