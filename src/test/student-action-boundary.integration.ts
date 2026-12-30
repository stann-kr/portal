import assert from "node:assert/strict";
import { FEEDBACK_CONTENT_MAX_LENGTH } from "@/lib/feedback-content";
import { after, before, mock, test, type TestContext } from "node:test";
import { count, eq, inArray } from "drizzle-orm";
import { drizzle, type AnyD1Database } from "drizzle-orm/d1";
import { queryCommunityUnread } from "@/lib/community-unread";
import * as portalSchema from "@/db/schema";
import * as bcrypt from "bcryptjs";
import { credentialFingerprint } from "@/lib/credential-fingerprint";
import type { AuthSession } from "@/lib/auth-guard";
import {
  assignmentRecurrences,
  assignmentTasks,
  assignments,
  calendarEvents,
  categories,
  comments,
  curriculums,
  diggingColumns,
  diggingTracks,
  feedbacks,
  instructorMemoRevisions,
  instructorMemos,
  lessons,
  posts,
  privateNotes,
  profiles,
  pushSubscriptions,
} from "@/db/schema";
import { submissionBasis, taskBasis } from "@/lib/submission-basis";
import {
  createIsolatedPortalD1,
  type IsolatedPortalD1,
} from "@/test/isolated-d1";
import { dayKeyFromNumber, dayNumberFromKey, kstTodayKey } from "@/lib/assignment-recurrence";

type PortalTestDb = IsolatedPortalD1["db"];

let activeDb: PortalTestDb | null = null;
let activeSession = createSession("student-1", "student");
let calendarActions: typeof import("@/lib/actions/calendarEvents");
let curriculumActions: typeof import("@/lib/actions/curriculum");
let diggingActions: typeof import("@/lib/actions/digging");
let lessonActions: typeof import("@/lib/actions/lessons");
let commentActions: typeof import("@/lib/actions/comments");
let feedbackActions: typeof import("@/lib/actions/feedbacks");
let assignmentActions: typeof import("@/lib/actions/assignments");
let assignmentTaskActions: typeof import("@/lib/actions/assignmentTasks");
let studentActions: typeof import("@/lib/actions/students");
let activeProfileModule: typeof import("@/lib/active-profile");
let postActions: typeof import("@/lib/actions/posts");
let postReadActions: typeof import("@/lib/actions/postReads");
let assignmentDraftActions: typeof import("@/lib/actions/assignmentDrafts");
let categoryActions: typeof import("@/lib/actions/categories");
let passwordActions: typeof import("@/lib/actions/password");
let memoActions: typeof import("@/lib/actions/instructorMemos");
let assignmentReviewActions: typeof import("@/lib/actions/assignment-review");
let noteViewActions: typeof import("@/lib/actions/noteViews");

function createSession(id: string, role: "admin" | "student"): AuthSession {
  return {
    expires: "2099-01-01T00:00:00.000Z",
    user: {
      id,
      role,
      name: role === "admin" ? "Admin" : "Student",
      email: `${id}@example.com`,
      image: null,
    },
  };
}

function requireActiveDb(): PortalTestDb {
  if (!activeDb) throw new Error("격리 D1 테스트 DB가 준비되지 않았습니다.");
  return activeDb;
}

let signInCalls: unknown[][] = [];
let signInImpl: (...args: unknown[]) => Promise<unknown> = async () => "/dashboard";
/** 실제 auth()의 JWT 갱신이 하는 일(확인한 profile 남기기)을 흉내 낼 때만 넣는다. */
let authRefresh: (() => void) | null = null;
mock.module("@/auth", {
  namedExports: {
    auth: async () => {
      authRefresh?.();
      return activeSession;
    },
    signIn: async (...args: unknown[]) => {
      signInCalls.push(args);
      return signInImpl(...args);
    },
  },
});
let sessionPersistenceCalls: boolean[] = [];
let rememberedSession = true;
mock.module("@/lib/session-persistence-server", {
  namedExports: {
    applySessionPersistence: async (remember: boolean) => { sessionPersistenceCalls.push(remember); },
    clearSessionPersistence: async () => undefined,
    isRememberedSession: async () => rememberedSession,
  },
});
let redirectCalls: string[] = [];
mock.module("next/navigation", {
  namedExports: { redirect: (url: string) => { redirectCalls.push(url); } },
});
mock.module("@/db/client", {
  namedExports: {
    createDb: () => requireActiveDb(),
    createDbContext: () => ({ kind: "d1", db: requireActiveDb() }),
  },
});
mock.module("next/cache", {
  namedExports: { revalidatePath: () => undefined },
});

before(async () => {
  [calendarActions, curriculumActions, diggingActions, lessonActions, commentActions, feedbackActions, assignmentActions, studentActions, activeProfileModule, postActions, categoryActions, passwordActions, assignmentTaskActions, memoActions, assignmentReviewActions, postReadActions, assignmentDraftActions, noteViewActions] =
    await Promise.all([
      import("@/lib/actions/calendarEvents"),
      import("@/lib/actions/curriculum"),
      import("@/lib/actions/digging"),
      import("@/lib/actions/lessons"),
      import("@/lib/actions/comments"),
      import("@/lib/actions/feedbacks"),
      import("@/lib/actions/assignments"),
      import("@/lib/actions/students"),
      import("@/lib/active-profile"),
      import("@/lib/actions/posts"),
      import("@/lib/actions/categories"),
      import("@/lib/actions/password"),
      import("@/lib/actions/assignmentTasks"),
      import("@/lib/actions/instructorMemos"),
      import("@/lib/actions/assignment-review"),
      import("@/lib/actions/postReads"),
      import("@/lib/actions/assignmentDrafts"),
      import("@/lib/actions/noteViews"),
    ]);
});

after(() => mock.restoreAll());

async function setupDatabase(
  context: TestContext,
  session: AuthSession,
): Promise<PortalTestDb> {
  const isolated = await createIsolatedPortalD1();
  activeDb = isolated.db;
  activeSession = session;
  context.after(async () => {
    activeDb = null;
    await isolated.dispose();
  });
  return isolated.db;
}

async function seedProfile(
  db: PortalTestDb,
  id: string,
  role: "admin" | "student" = "student",
): Promise<void> {
  await db.insert(profiles).values({
    id,
    email: `${id}@example.com`,
    displayName: id,
    role,
  });
}

test("댓글 삭제는 게시물 대상과 작성자 권한을 함께 검증하고 휴지통 대화를 보존한다", { concurrency: false }, async (context) => {
  const db = await setupDatabase(context, createSession("student-1", "student"));
  await seedProfile(db, "student-1");
  await seedProfile(db, "student-2");
  await seedProfile(db, "admin-1", "admin");
  await db.insert(posts).values(["post-1", "post-2"].map((id) => ({
    id, authorId: "student-1", category: "general", boardType: "GENERAL" as const,
    title: "레슨 기록", contentHtml: "<p>본문</p>",
  })));
  await db.insert(comments).values({ id: "comment-1", postId: "post-1", authorId: "student-1", contentHtml: "<p>보존할 대화</p>" });
  const notDeleted = { error: "댓글을 찾을 수 없거나 삭제할 권한이 없습니다." };
  assert.deepEqual(await commentActions.deleteComment("comment-1", "post-2"), notDeleted);
  assert.equal((await db.select().from(comments)).length, 1);
  activeSession = createSession("student-2", "student");
  assert.deepEqual(await commentActions.deleteComment("comment-1", "post-1"), notDeleted);
  assert.equal((await db.select().from(comments)).length, 1);
  activeSession = createSession("admin-1", "admin");
  assert.deepEqual(await commentActions.deleteComment("comment-1", "post-2"), notDeleted);
  assert.equal((await db.select().from(comments)).length, 1);
  await db.update(posts).set({ deletedAt: new Date() }).where(eq(posts.id, "post-1"));
  // 화면을 열어 둔 사이 게시물이 휴지통으로 갔으면 조용히 끝내지 않고 이유를 돌려준다.
  assert.deepEqual(await commentActions.deleteComment("comment-1", "post-1"), { error: "휴지통으로 옮겨진 게시물의 댓글은 삭제할 수 없습니다." });
  assert.equal((await db.select().from(comments)).length, 1);
  await db.update(posts).set({ deletedAt: null }).where(eq(posts.id, "post-1"));
  assert.deepEqual(await commentActions.deleteComment("comment-1", "post-1"), { success: true });
  assert.equal((await db.select().from(comments)).length, 0);
});

test("피드백 삭제·조회는 과제 대상과 학생 ownership을 보존한다", { concurrency: false }, async (context) => {
  const db = await setupDatabase(context, createSession("admin-1", "admin"));
  await seedProfile(db, "admin-1", "admin");
  await seedProfile(db, "student-1");
  await seedProfile(db, "student-2");
  await db.insert(assignments).values([
    { id: "assignment-1", studentId: "student-1", mediaUrl: "https://example.test/1" },
    { id: "assignment-2", studentId: "student-2", mediaUrl: "https://example.test/2" },
  ]);
  await db.insert(feedbacks).values({ id: "feedback-1", assignmentId: "assignment-1", timeMarker: 90, content: "보존할 피드백" });
  await feedbackActions.deleteFeedback("feedback-1", "assignment-2");
  assert.equal((await db.select().from(feedbacks)).length, 1);
  activeSession = createSession("student-2", "student");
  await assert.rejects(feedbackActions.getFeedbacksByAssignment("assignment-1"), /Unauthorized/);
  await assert.rejects(feedbackActions.deleteFeedback("feedback-1", "assignment-1"), /Admin only/);
  activeSession = createSession("student-1", "student");
  assert.equal((await feedbackActions.getFeedbacksByAssignment("assignment-1"))[0]?.content, "보존할 피드백");
  activeSession = createSession("admin-1", "admin");
  await feedbackActions.deleteFeedback("feedback-1", "assignment-1");
  assert.equal((await db.select().from(feedbacks)).length, 0);
});

test("오늘 레슨 요약은 관리자만 읽고, 학생마다 오늘 전 가장 최근 메모 한 줄과 밀린 과제 수를 준다", { concurrency: false }, async (context) => {
  const { getTodayLessonBriefs } = await import("@/lib/actions/today-lesson-briefs");
  const db = await setupDatabase(context, createSession("admin-1", "admin"));
  await seedProfile(db, "admin-1", "admin");
  for (const id of ["student-1", "student-2", "student-3"]) await seedProfile(db, id);
  const memo = (studentId: string, memoDate: string | null, contentHtml: string) =>
    ({ id: `${studentId}:${memoDate}`, studentId, memoDate, contentHtml, updatedById: "admin-1" });
  await db.insert(instructorMemos).values([
    memo("student-1", null, "<p>학생 전체 메모</p>"),
    memo("student-1", "2026-12-16", "<p>더 오래된 메모</p>"),
    memo("student-1", "2026-12-23", `<p>EQ <b>습관</b></p><p>${"가".repeat(300)}</p>`),
    memo("student-1", "2026-12-29", ""),
    memo("student-1", "2026-12-30", "<p>오늘 메모</p>"),
    memo("student-2", "2026-11-02", "<p>둘째 학생</p>"),
    memo("student-3", "2026-12-28", "<p>묻지 않은 학생</p>"),
  ]);
  const now = new Date("2026-12-30T01:00:00Z");
  const past = new Date("2026-12-28T14:59:00Z");
  const task = (id: string, dueAt: Date | null, closedAt: Date | null = null) =>
    ({ id, studentId: "student-1", title: id, submissionFormat: "TEXT" as const, dueAt, closedAt });
  await db.insert(assignmentTasks).values([
    task("late", past), task("closed", past, now), task("submitted", past), task("later", new Date("2026-12-31T00:00:00Z")), task("no-due", null),
  ]);
  await db.insert(assignments).values({ id: "done", studentId: "student-1", taskId: "submitted", mediaUrl: "https://example.test/1" });

  const briefs = await getTodayLessonBriefs(["student-1", "student-2"], now);
  assert.deepEqual(Object.keys(briefs).sort(), ["student-1", "student-2"]);
  assert.equal(briefs["student-1"]?.memo?.date, "2026-12-23");
  assert.match(briefs["student-1"]?.memo?.text ?? "", /^EQ 습관 가+…$/u);
  assert.equal(briefs["student-1"]?.memo?.text.length, 100);
  assert.equal(briefs["student-1"]?.overdueCount, 1);
  assert.deepEqual(briefs["student-2"], { memo: { date: "2026-11-02", text: "둘째 학생" }, overdueCount: 0 });

  activeSession = createSession("student-1", "student");
  await assert.rejects(getTodayLessonBriefs(["student-1"], now), /Admin only|Unauthorized/);
});

test("개인 노트의 날짜 메모는 같은 행을 쓰고 이전 메모 합치기는 관리자만 한다", { concurrency: false }, async (context) => {
  const db = await setupDatabase(context, createSession("admin-1", "admin"));
  await seedProfile(db, "admin-1", "admin");
  await seedProfile(db, "student-1");
  await seedProfile(db, "student-2");
  const day = new Date("2026-12-17T00:00:00Z");
  await db.insert(privateNotes).values([
    { id: "note-1", studentId: "student-1", authorId: "admin-1", title: "1회차", noteDate: day, contentHtml: "<p>x</p>" },
    { id: "note-trash", studentId: "student-1", authorId: "admin-1", title: "지움", noteDate: day, contentHtml: "<p>x</p>", deletedAt: new Date(), deletedById: "admin-1" },
    { id: "other-note", studentId: "student-2", authorId: "admin-1", title: "다른 학생", noteDate: day, contentHtml: "<p>x</p>" },
  ]);
  await db.insert(instructorMemos).values({
    id: "legacy-memo", studentId: "student-1", noteId: "note-1", contentHtml: "<p>이전 기록</p>", updatedById: "admin-1",
  });
  const date = "2026-12-17";
  const legacy = { kind: "note", noteId: "note-1" } as const;
  const shared = { kind: "date", studentId: "student-1", date } as const;
  const noteContext = { noteId: "note-1", groupId: null };
  const scoped = { ...shared, noteContext };
  const save = (scope: Parameters<typeof memoActions.saveInstructorMemoAction>[0], baseVersion = 0) =>
    memoActions.saveInstructorMemoAction(scope, { contentHtml: "<p>손목 긴장</p>", baseVersion });
  const { getMemoDayNotes } = await import("@/lib/actions/lesson-notes");

  assert.equal((await save(legacy, 1)).ok, false);
  assert.equal((await save({ ...scoped, studentId: "student-2" })).ok, false);
  assert.equal((await save({ ...scoped, date: "2026-12-18" })).ok, false);
  assert.equal((await save({ ...scoped, noteContext: { ...noteContext, noteId: "note-trash" } })).ok, false);
  const saved = await save(scoped);
  assert.equal(saved.ok, true, JSON.stringify(saved));
  assert.deepEqual(await memoActions.getInstructorMemo(shared), saved.ok && saved.memo);
  const stale = await save(shared);
  assert.equal(!stale.ok && stale.conflict?.version, 1);
  assert.deepEqual((await getMemoDayNotes("student-1", date))?.notes.map((note) => note.id), ["note-1"]);

  const merge = { ...noteContext, studentId: "student-1", date, baseVersion: 1 };
  assert.equal((await memoActions.mergeLegacyNoteMemoAction({ ...merge, studentId: "student-2" })).ok, false);
  assert.equal((await memoActions.mergeLegacyNoteMemoAction({ ...merge, baseVersion: 0 })).ok, false);
  const merged = await memoActions.mergeLegacyNoteMemoAction(merge);
  assert.equal(merged.ok && merged.memo.version, 2);
  assert.equal(merged.ok && merged.memo.memoId, saved.ok && saved.memo.memoId);
  assert.match(merged.ok ? merged.memo.contentHtml : "", /손목 긴장.*이전 수업 메모 · 1회차.*이전 기록/u);
  const duplicate = await memoActions.mergeLegacyNoteMemoAction({ ...merge, baseVersion: 2 });
  assert.match(duplicate.ok ? "" : duplicate.error, /이미 합쳐진/u);
  assert.equal((await db.select().from(instructorMemoRevisions)).length, 2);
  assert.equal((await memoActions.getInstructorMemo(legacy))?.contentHtml, "<p>이전 기록</p>");

  assert.ok(merged.ok && merged.memo.memoId);
  // 본문에서 출처 링크를 지워도 보존된 합치기 revision이 중복을 잡는다.
  await db.update(instructorMemos).set({ contentHtml: "<p>링크 제거</p>", version: 3 }).where(eq(instructorMemos.id, merged.memo.memoId));
  const historyDuplicate = await memoActions.mergeLegacyNoteMemoAction({ ...merge, baseVersion: 3 });
  assert.match(historyDuplicate.ok ? "" : historyDuplicate.error, /이미 합쳐진/u);
  assert.equal((await memoActions.getInstructorMemo(shared))?.version, 3);
  const total = await db.select().from(instructorMemos);
  await db.update(instructorMemos).set({ contentHtml: "" }).where(eq(instructorMemos.id, "legacy-memo"));
  const emptySource = await memoActions.mergeLegacyNoteMemoAction({ ...merge, baseVersion: 3 });
  assert.match(emptySource.ok ? "" : emptySource.error, /합칠 이전 노트 메모가 없습니다/u);
  await db.update(instructorMemos).set({ contentHtml: `<p>${"가".repeat(199_993)}</p>` }).where(eq(instructorMemos.id, "legacy-memo"));
  await db.update(instructorMemoRevisions).set({ contentHtml: "<p>링크 없는 이력</p>" }).where(eq(instructorMemoRevisions.memoId, merged.memo.memoId));
  const oversized = await memoActions.mergeLegacyNoteMemoAction({ ...merge, baseVersion: 3 });
  assert.match(oversized.ok ? "" : oversized.error, /너무 깁니다/u);
  assert.equal((await db.select().from(instructorMemos)).length, total.length);
  await assert.rejects(memoActions.getInstructorMemo({ kind: "student", studentId: "admin-1" }), /Student not found/);

  activeSession = createSession("student-1", "student");
  await assert.rejects(memoActions.getNoteMemoHead("note-1"), /Admin only|Unauthorized/);
  await assert.rejects(memoActions.getInstructorMemo(legacy), /Admin only|Unauthorized/);
  await assert.rejects(memoActions.getInstructorMemoRevisions(legacy), /Admin only|Unauthorized/);
  await assert.rejects(save({ kind: "student", studentId: "student-1" }), /Admin only|Unauthorized/);
  await assert.rejects(save(scoped, 2), /Admin only|Unauthorized/);
  await assert.rejects(getMemoDayNotes("student-1", date), /Admin only|Unauthorized/);
  await assert.rejects(memoActions.mergeLegacyNoteMemoAction(merge), /Admin only|Unauthorized/);
  activeSession = createSession("admin-1", "admin");
  await db.update(privateNotes).set({ noteDate: new Date("2026-12-18T00:00:00Z"), version: 2 }).where(eq(privateNotes.id, "note-1"));
  assert.equal((await memoActions.getNoteMemoHead("note-1"))?.date, "2026-12-18");
  assert.equal((await save(scoped, 2)).ok, false);
  assert.equal((await memoActions.getInstructorMemo(shared))?.version, 3);
});


test("날짜별 메모는 노트 없이 학생·날짜마다 하나이고, 학생 메모·노트 메모와 섞이지 않으며 관리자만 읽고 쓴다", { concurrency: false }, async (context) => {
  const db = await setupDatabase(context, createSession("admin-1", "admin"));
  await seedProfile(db, "admin-1", "admin");
  await seedProfile(db, "student-1");
  await seedProfile(db, "student-2");
  const day = (date: string, studentId = "student-1") => ({ kind: "date" as const, studentId, date });

  assert.deepEqual(await memoActions.getInstructorMemo(day("2026-11-27")), { memoId: null, contentHtml: "", version: 0, updatedAt: null });
  assert.equal((await memoActions.saveInstructorMemoAction(day("2026-11-27"), { contentHtml: "<p>8마디 전환 연습</p>", baseVersion: 0 })).ok, true);
  assert.equal((await memoActions.saveInstructorMemoAction(day("2026-11-20"), { contentHtml: "<p>EQ 기초</p>", baseVersion: 0 })).ok, true);
  assert.equal((await memoActions.saveInstructorMemoAction({ kind: "student", studentId: "student-1" }, { contentHtml: "<p>장기</p>", baseVersion: 0 })).ok, true);
  assert.equal((await memoActions.saveInstructorMemoAction(day("2026-11-27", "student-2"), { contentHtml: "<p>다른 학생</p>", baseVersion: 0 })).ok, true);
  // 비워 저장한 날짜는 목록에서 뺀다.
  const emptied = await memoActions.saveInstructorMemoAction(day("2026-11-21"), { contentHtml: "<p>잠깐</p>", baseVersion: 0 });
  assert.equal(emptied.ok, true);
  assert.equal((await memoActions.saveInstructorMemoAction(day("2026-11-21"), { contentHtml: "", baseVersion: 1 })).ok, true);

  assert.equal((await memoActions.getInstructorMemo(day("2026-11-27")))?.contentHtml, "<p>8마디 전환 연습</p>");
  assert.equal((await memoActions.getInstructorMemo({ kind: "student", studentId: "student-1" }))?.contentHtml, "<p>장기</p>", "학생 메모는 날짜 메모와 따로다");
  assert.deepEqual(
    (await memoActions.getDatedInstructorMemos("student-1")).map((item) => [item.date, item.contentHtml]),
    [["2026-11-27", "<p>8마디 전환 연습</p>"], ["2026-11-20", "<p>EQ 기초</p>"]],
    "최근 날짜부터, 이 학생 것만, 비운 날짜는 빼고",
  );
  const stale = await memoActions.saveInstructorMemoAction(day("2026-11-27"), { contentHtml: "<p>다른 기기</p>", baseVersion: 0 });
  assert.equal(!stale.ok && stale.conflict?.version, 1, "날짜 메모도 낡은 기준으로는 덮어쓰지 않는다");
  assert.equal((await memoActions.getInstructorMemoRevisions(day("2026-11-27"))).length, 1);

  const resolved = await memoActions.saveInstructorMemoAction(day("2026-11-20"), {
    contentHtml: "<p>내가 남긴 내용</p>", baseVersion: 1, forceNewRevision: true,
  });
  assert.ok(resolved.ok);
  assert.deepEqual((await memoActions.getInstructorMemoRevisions(day("2026-11-20"))).map((item) => item.contentHtml),
    ["<p>내가 남긴 내용</p>", "<p>EQ 기초</p>"]);

  // 날짜가 아니면 붙이지 않고, 학생이 아닌 대상은 거절한다.
  assert.equal(await memoActions.getInstructorMemo(day("2026-02-30")), null);
  assert.equal((await memoActions.saveInstructorMemoAction(day("어제"), { contentHtml: "<p>x</p>", baseVersion: 0 })).ok, false);
  await assert.rejects(memoActions.getInstructorMemo(day("2026-11-27", "admin-1")), /Student not found/);
  await assert.rejects(memoActions.getDatedInstructorMemos("admin-1"), /Student not found/);

  // 학생은 자기 날짜 메모라도 읽거나 쓸 수 없다.
  activeSession = createSession("student-1", "student");
  await assert.rejects(memoActions.getInstructorMemo(day("2026-11-27")), /Admin only|Unauthorized/);
  await assert.rejects(memoActions.getDatedInstructorMemos("student-1"), /Admin only|Unauthorized/);
  await assert.rejects(memoActions.saveInstructorMemoAction(day("2026-11-27"), { contentHtml: "<p>x</p>", baseVersion: 1 }), /Admin only|Unauthorized/);
  const rows = await db.select().from(instructorMemos).where(eq(instructorMemos.studentId, "student-1"));
  assert.equal(rows.length, 4);
  assert.equal(rows.find((row) => row.memoDate === "2026-11-27")?.contentHtml, "<p>8마디 전환 연습</p>");
});

test("관리자 메모 화면은 그날 레슨 학생을 먼저, 그날 메모와 지난 메모(고른 학생만, 없으면 전체)를 모으고 관리자만 연다", { concurrency: false }, async (context) => {
  const db = await setupDatabase(context, createSession("admin-1", "admin"));
  await seedProfile(db, "admin-1", "admin");
  await seedProfile(db, "student-a");
  await seedProfile(db, "student-b");
  await seedProfile(db, "student-c");
  await db.insert(lessons).values([
    // 11.27 KST 하루 안: student-c 10:00, student-b 23:30. 전날 23:59(KST)는 빼야 한다.
    { id: "lesson-c", studentId: "student-c", scheduledAt: new Date("2026-11-27T01:00:00.000Z") },
    { id: "lesson-b", studentId: "student-b", scheduledAt: new Date("2026-11-27T14:30:00.000Z") },
    { id: "lesson-a-prev", studentId: "student-a", scheduledAt: new Date("2026-11-26T14:59:00.000Z") },
  ]);
  const day = (date: string, studentId: string) => ({ kind: "date" as const, studentId, date });
  assert.equal((await memoActions.saveInstructorMemoAction(day("2026-11-27", "student-b"), { contentHtml: "<p>오늘 진도</p>", baseVersion: 0 })).ok, true);
  assert.equal((await memoActions.saveInstructorMemoAction(day("2026-11-24", "student-a"), { contentHtml: "<p>지난주</p>", baseVersion: 0 })).ok, true);
  assert.equal((await memoActions.saveInstructorMemoAction({ kind: "student", studentId: "student-a" }, { contentHtml: "<p>장기</p>", baseVersion: 0 })).ok, true);
  const now = new Date("2026-11-27T03:00:00.000Z");

  const board = await memoActions.getAdminMemoBoard({ date: null, studentId: "student-b", now });
  assert.equal(board.date, "2026-11-27", "날짜가 없으면 오늘(KST)");
  assert.deepEqual(board.students.map((student) => [student.id, Boolean(student.lessonAt), student.hasMemo]), [
    ["student-c", true, false],
    ["student-b", true, true],
    ["student-a", false, false],
  ], "그날 레슨 학생이 시간 순으로 먼저, 나머지는 이름 순");
  assert.equal(board.selectedStudentId, "student-b");
  assert.equal(board.memo?.contentHtml, "<p>오늘 진도</p>");
  assert.deepEqual(board.dayEntries.map((entry) => entry.studentId), ["student-b"]);
  assert.deepEqual(board.recentEntries.map((entry) => [entry.date, entry.studentId]), [["2026-11-27", "student-b"]], "학생을 고르면 그 학생 메모만");
  assert.equal(board.recentTotal, 1);

  // 잘못된 날짜는 오늘로, 학생이 아닌 대상은 고르지 않는다.
  const fallback = await memoActions.getAdminMemoBoard({ date: "2026-02-30", studentId: "admin-1", now });
  assert.equal(fallback.date, "2026-11-27");
  assert.equal(fallback.selectedStudentId, null);
  assert.equal(fallback.memo, null);
  assert.deepEqual(fallback.recentEntries.map((entry) => [entry.date, entry.studentId]), [["2026-11-27", "student-b"], ["2026-11-24", "student-a"]], "학생을 안 고르면 전체, 날짜 없는 학생 메모는 섞지 않는다");
  const first = await memoActions.getAdminMemoBoard({ pastRows: 1, now });
  assert.deepEqual([first.recentEntries.length, first.recentTotal], [1, 2]);
  const other = await memoActions.getAdminMemoBoard({ date: "2026-11-24", studentId: "student-a", now });
  assert.equal(other.memo?.contentHtml, "<p>지난주</p>");
  assert.equal(other.students.every((student) => student.lessonAt === null), true);

  activeSession = createSession("student-a", "student");
  await assert.rejects(memoActions.getAdminMemoBoard({ date: null, studentId: "student-a", now }), /Admin only|Unauthorized/);
});

test("로그인 이메일은 공백·대소문자 차이를 허용하되 모호한 계정은 고르지 않는다", { concurrency: false }, async (context) => {
  const db = await setupDatabase(context, createSession("admin-1", "admin"));
  await db.insert(profiles).values([
    { id: "mixed", email: "Mina@Example.com", displayName: "Mina", role: "student", passwordHash: "hash" },
    { id: "dup-1", email: "Dup@Example.com", displayName: "Dup 1", role: "student", passwordHash: "hash" },
    { id: "dup-2", email: "dup@example.com", displayName: "Dup 2", role: "student", passwordHash: "hash" },
  ]);
  const find = (email: string) => activeProfileModule.findActiveProfileByEmail(email, db);
  assert.equal((await find("mina@example.com"))?.id, "mixed");
  assert.equal((await find("  MINA@EXAMPLE.COM "))?.id, "mixed");
  assert.equal((await find("dup@example.com"))?.id, "dup-2", "정확히 일치하는 계정을 먼저 쓴다");
  assert.equal(await find("DUP@EXAMPLE.COM"), null, "대소문자만 다른 계정이 둘이면 고르지 않는다");
  assert.equal(await find("   "), null);
});

test("학생 생성은 이메일을 정규화하고 대소문자만 다른 중복을 거부한다", { concurrency: false }, async (context) => {
  const db = await setupDatabase(context, createSession("admin-1", "admin"));
  await seedProfile(db, "admin-1", "admin");
  await db.insert(profiles).values({ id: "legacy", email: "Legacy@Example.com", displayName: "Legacy", role: "student" });
  const form = (fields: Record<string, string>) => {
    const data = new FormData();
    for (const [key, value] of Object.entries(fields)) data.set(key, value);
    return data;
  };

  assert.deepEqual(
    await studentActions.createStudent({}, form({ displayName: "레거시", email: "legacy@example.com" })),
    { error: "이미 존재하는 이메일입니다." },
  );
  assert.deepEqual(
    await studentActions.createStudent({}, form({ displayName: "잘못", email: "not-an-email" })),
    { error: "올바른 이메일 주소를 입력해 주세요." },
  );
  const result = await studentActions.createStudent({}, form({ displayName: "  새 학생  ", email: "  New.Student@Example.COM " }));
  const [created] = await db.select().from(profiles).where(eq(profiles.email, "new.student@example.com"));
  assert.equal(created?.displayName, "새 학생");
  assert.equal(created?.role, "student");
  assert.equal(result.created?.studentId, created?.id);
  assert.equal(result.created?.email, "new.student@example.com");
  assert.equal(result.created?.emailStatus, "skipped", "메일 binding이 없는 환경은 보내지 않고 화면 링크로 전달한다");
  assert.match(result.created?.invitePath ?? "", new RegExp(`^/invite#${created?.id}\\.[A-Za-z0-9_-]{43}$`, "u"));
  assert.match(created?.passwordHash ?? "", /^invite:\d+:\$2[aby]\$/u, "가입 전에는 가입 링크 secret의 hash만 저장한다");
});

test("가입 링크는 학생이 한 번만 직접 비밀번호를 정하게 하고 만료·재발급·관리자 권한을 지킨다", { concurrency: false }, async (context) => {
  const db = await setupDatabase(context, createSession("admin-1", "admin"));
  await seedProfile(db, "admin-1", "admin");
  signInCalls = [];
  context.after(() => { signInCalls = []; signInImpl = async () => "/dashboard"; });
  const inviteActions = await import("@/lib/actions/invite");
  const { verifyStoredPassword } = await import("@/lib/password-storage");
  const form = (fields: Record<string, string>) => {
    const data = new FormData();
    for (const [key, value] of Object.entries(fields)) data.set(key, value);
    return data;
  };
  const storedHash = async (id: string) => (await db.select({ hash: profiles.passwordHash }).from(profiles).where(eq(profiles.id, id)))[0].hash;
  const tokenOf = (path: string | undefined) => (path ?? "").slice("/invite#".length);

  const minji = (await studentActions.createStudent({}, form({ displayName: "민지", email: "minji@example.com" }))).created!;
  const token = tokenOf(minji.invitePath);
  assert.equal(await verifyStoredPassword(token.split(".")[1], await storedHash(minji.studentId)), false, "가입 링크 secret으로는 로그인할 수 없다");
  assert.equal((await studentActions.getStudentAccountState(minji.studentId)).kind, "invite");
  assert.deepEqual(await inviteActions.getInviteStatus(token), { status: "valid", displayName: "민지", email: "minji@example.com" });
  assert.deepEqual(await inviteActions.getInviteStatus(`${token}x`), { status: "invalid" });
  assert.deepEqual(await inviteActions.getInviteStatus("not-a-token"), { status: "invalid" });

  assert.equal((await inviteActions.completeInvite({}, form({ token, newPassword: "short", confirmPassword: "short" }))).field, "newPassword");
  assert.equal((await inviteActions.completeInvite({}, form({ token, newPassword: "minji-pass-1", confirmPassword: "other-pass" }))).field, "confirmPassword");
  assert.deepEqual(await inviteActions.completeInvite({}, form({ token, newPassword: "minji-pass-1", confirmPassword: "minji-pass-1" })), { success: true });
  assert.ok(await verifyStoredPassword("minji-pass-1", await storedHash(minji.studentId)));
  assert.equal((await studentActions.getStudentAccountState(minji.studentId)).kind, "active");
  assert.deepEqual(signInCalls, [["credentials", { email: "minji@example.com", password: "minji-pass-1", redirect: false }]]);
  assert.equal((await inviteActions.completeInvite({}, form({ token, newPassword: "takeover-pass", confirmPassword: "takeover-pass" }))).linkUnusable, "invalid", "한 번 쓴 링크는 다시 쓸 수 없다");
  assert.ok(await verifyStoredPassword("minji-pass-1", await storedHash(minji.studentId)));
  await assert.rejects(studentActions.reissueStudentInvite(minji.studentId), /Invite unavailable/u, "가입한 학생은 임시 비밀번호 발급을 쓴다");

  const jun = (await studentActions.createStudent({}, form({ displayName: "준", email: "jun@example.com" }))).created!;
  const expired = (await storedHash(jun.studentId))!.replace(/^invite:\d+:/u, "invite:1:");
  await db.update(profiles).set({ passwordHash: expired }).where(eq(profiles.id, jun.studentId));
  assert.deepEqual(await inviteActions.getInviteStatus(tokenOf(jun.invitePath)), { status: "expired" });
  assert.equal((await inviteActions.completeInvite({}, form({ token: tokenOf(jun.invitePath), newPassword: "jun-pass-1", confirmPassword: "jun-pass-1" }))).linkUnusable, "expired");

  activeSession = createSession(minji.studentId, "student");
  await assert.rejects(studentActions.reissueStudentInvite(jun.studentId), /Admin only/u);
  activeSession = createSession("admin-1", "admin");
  const reissued = await studentActions.reissueStudentInvite(jun.studentId);
  assert.deepEqual(await inviteActions.getInviteStatus(tokenOf(jun.invitePath)), { status: "invalid" }, "다시 발급하면 이전 링크는 쓸 수 없다");
  assert.deepEqual(await inviteActions.getInviteStatus(tokenOf(reissued.invitePath)), { status: "valid", displayName: "준", email: "jun@example.com" });
  assert.deepEqual([reissued.email, reissued.emailStatus], ["jun@example.com", "skipped"]);
});

test("레슨 예약·시간 변경은 관리자와 대상 학생 레슨으로 제한하고 결과를 상태로 돌려준다", { concurrency: false }, async (context) => {
  const db = await setupDatabase(context, createSession("admin-1", "admin"));
  await seedProfile(db, "admin-1", "admin");
  await seedProfile(db, "student-1");
  await seedProfile(db, "student-2");
  const form = (scheduledAt: string) => {
    const data = new FormData();
    data.set("scheduledAt", scheduledAt);
    return data;
  };

  const created = await lessonActions.createLesson("student-1", {}, form("2026-10-09T19:30"));
  assert.equal(created.success, true);
  assert.equal(created.lesson?.scheduledAt, "2026-10-09T10:30:00.000Z");
  const lessonId = created.lesson!.id;
  await db.insert(lessons).values({ id: "other-lesson", studentId: "student-2", scheduledAt: new Date("2026-10-11T10:00:00.000Z") });

  assert.deepEqual(await lessonActions.rescheduleLesson(lessonId, "student-1", {}, form("not-a-date")), { error: "유효하지 않은 날짜입니다." });
  assert.match(
    (await lessonActions.rescheduleLesson("other-lesson", "student-1", {}, form("2026-10-12T19:00"))).error ?? "",
    /찾을 수 없습니다/u,
    "다른 학생의 레슨은 학생 ID를 바꿔 보내도 바뀌지 않는다",
  );
  const moved = await lessonActions.rescheduleLesson(lessonId, "student-1", {}, form("2026-10-12T20:00"));
  assert.equal(moved.lesson?.scheduledAt, "2026-10-12T11:00:00.000Z");

  const rows = await db.select().from(lessons).orderBy(lessons.id);
  assert.deepEqual(
    rows.map((row) => [row.id === lessonId ? "created" : row.id, row.scheduledAt.toISOString()]).sort(),
    [["created", "2026-10-12T11:00:00.000Z"], ["other-lesson", "2026-10-11T10:00:00.000Z"]],
  );

  activeSession = createSession("student-1", "student");
  await assert.rejects(lessonActions.rescheduleLesson(lessonId, "student-1", {}, form("2026-10-13T20:00")), /Admin only/u);
});

test("홈 공지 요약은 본문 없이 범위·정렬·개수를 제한한다", { concurrency: false }, async (context) => {
  const db = await setupDatabase(context, createSession("student-1", "student"));
  await seedProfile(db, "student-1");
  const base = { authorId: "student-1", category: "general", contentHtml: "<p>긴 본문</p>" };
  await db.insert(posts).values([
    { ...base, id: "general-old", boardType: "GENERAL", title: "자유 1", createdAt: new Date("2026-08-01T00:00:00.000Z") },
    { ...base, id: "feedback-new", boardType: "FEEDBACK", title: "믹스셋", createdAt: new Date("2026-08-03T00:00:00.000Z") },
    { ...base, id: "general-trashed", boardType: "GENERAL", title: "삭제됨", createdAt: new Date("2026-08-04T00:00:00.000Z"), deletedAt: new Date("2026-08-05T00:00:00.000Z") },
    { ...base, id: "notice-pinned", boardType: "ANNOUNCEMENT", title: "고정 공지", isPinned: true, createdAt: new Date("2026-07-01T00:00:00.000Z") },
    { ...base, id: "notice-new", boardType: "ANNOUNCEMENT", title: "새 공지", createdAt: new Date("2026-08-06T00:00:00.000Z") },
  ]);

  const announcements = await postActions.getAnnouncementSummaries(2);
  assert.equal("contentHtml" in announcements[0]!, false, "홈 공지 요약은 게시물 본문을 싣지 않는다");
  assert.deepEqual((await postActions.getAnnouncementSummaries(2)).map((post) => post.id), ["notice-pinned", "notice-new"]);
  assert.equal((await postActions.getAnnouncementSummaries(Number.NaN)).length, 1, "잘못된 limit은 최소 1개로 닫힌다");
});

test("커뮤니티 목록은 keyset으로 겹침 없이 이어 읽고 미리보기 본문만 보낸다", { concurrency: false }, async (context) => {
  const db = await setupDatabase(context, createSession("student-1", "student"));
  await seedProfile(db, "student-1");
  const base = Date.UTC(2026, 8, 1) / 1_000;
  const longBody = `<p>${"가".repeat(5_000)}</p>`;
  // 같은 초에 쓴 글(3개씩)이 page 경계를 걸치게 해 ID tie-break까지 확인한다. D1 bind 상한 때문에 나눠 넣는다.
  const generalRows = Array.from({ length: 35 }, (_, index) => ({
    id: `general-${String(index).padStart(2, "0")}`,
    authorId: "student-1",
    category: "general",
    boardType: "GENERAL" as const,
    title: `자유 ${index}`,
    contentHtml: index === 34 ? longBody : "<p>본문</p>",
    createdAt: new Date((base + Math.floor(index / 3)) * 1_000),
  }));
  for (let start = 0; start < generalRows.length; start += 5) {
    await db.insert(posts).values(generalRows.slice(start, start + 5));
  }
  await db.insert(posts).values([
    { id: "other-channel", authorId: "student-1", category: "gear", boardType: "GENERAL" as const, title: "다른 채널", contentHtml: "<p>x</p>", createdAt: new Date((base + 100) * 1_000) },
    { id: "trashed", authorId: "student-1", category: "general", boardType: "GENERAL" as const, title: "휴지통", contentHtml: "<p>x</p>", createdAt: new Date((base + 100) * 1_000), deletedAt: new Date() },
    { id: "mix-old-pinned", authorId: "student-1", category: "general", boardType: "FEEDBACK" as const, title: "고정 믹스셋", contentHtml: "<p>x</p>", isPinned: true, createdAt: new Date(base * 1_000) },
    { id: "mix-new", authorId: "student-1", category: "general", boardType: "FEEDBACK" as const, title: "새 믹스셋", contentHtml: "<p>x</p>", createdAt: new Date((base + 50) * 1_000) },
  ]);

  const first = await postActions.getCommunityPostPage({ boardType: "GENERAL", category: "general" });
  assert.equal(first.posts.length, 30);
  assert.ok(first.nextCursor);
  const second = await postActions.getCommunityPostPage({ boardType: "GENERAL", category: "general", cursor: first.nextCursor });
  assert.equal(second.nextCursor, null);
  const ids = [...first.posts, ...second.posts].map((post) => post.id);
  assert.equal(ids.length, 35);
  assert.equal(new Set(ids).size, 35, "page 경계에서 겹치거나 빠지지 않는다");
  // 작성 시각 내림차순, 같은 초는 ID 내림차순: 이 fixture에서는 색인 역순이다.
  assert.deepEqual(ids, Array.from({ length: 35 }, (_, index) => `general-${String(34 - index).padStart(2, "0")}`));
  assert.equal(ids.includes("other-channel") || ids.includes("trashed"), false);
  const longPreview = first.posts.find((post) => post.id === "general-34");
  assert.ok(longPreview && longPreview.contentHtml.length === 4_096, "목록은 본문 앞 4,096자만 받는다");

  const feedback = await postActions.getCommunityPostPage({ boardType: "FEEDBACK" });
  assert.deepEqual(feedback.posts.map((post) => post.id), ["mix-old-pinned", "mix-new"], "고정 게시물이 먼저 온다");
  await assert.rejects(postActions.getCommunityPostPage({ boardType: "GENERAL", category: "general", cursor: "invalid!" }), /Invalid community cursor/u);
  assert.deepEqual(await postActions.getCommunityPostPage({ boardType: "GENERAL", category: "" }), { posts: [], nextCursor: null });
});

test("커뮤니티 새 글과 참여한 대화의 새 댓글은 사람별·게시물별로 세고 받은 댓글까지만 지운다", { concurrency: false }, async (context) => {
  const me = "student-1";
  const other = "student-2";
  const admin = "admin-1";
  const db = await setupDatabase(context, createSession(me, "student"));
  await seedProfile(db, me);
  await seedProfile(db, other);
  await seedProfile(db, admin, "admin");
  const now = Math.floor(Date.now() / 1000);
  const ago = (seconds: number) => new Date((now - seconds) * 1000);
  await db.update(profiles).set({ createdAt: ago(86400) }).where(eq(profiles.id, me));
  await db.update(profiles).set({ createdAt: ago(100 * 86400) }).where(eq(profiles.id, admin));
  const post = (id: string, authorId = other) => ({ id, authorId, category: "general", title: id, contentHtml: id, createdAt: ago(100) });
  await db.insert(posts).values([
    { ...post("news", admin), boardType: "ANNOUNCEMENT" }, post("mine", me),
    { ...post("thread"), boardType: "FEEDBACK" }, post("strangers"), post("both"),
    post("seen"), post("self", me), post("trash", me),
    { ...post("before"), createdAt: ago(2 * 86400) }, { ...post("old"), createdAt: ago(91 * 86400) },
  ]);
  const comment = (id: string, postId: string, authorId = other, seconds = 10) =>
    ({ id, postId, authorId, contentHtml: id, createdAt: ago(seconds) });
  await db.insert(comments).values([
    comment("a", "mine"), comment("b", "mine", admin), comment("self", "self", me),
    comment("root", "thread", me, 50), { ...comment("reply", "thread", admin), parentId: "root" },
    comment("stranger", "strangers", admin), comment("old", "seen", admin, 40), comment("joined", "seen", me, 60),
    comment("trashed", "trash"), comment("join", "both", me, 50), comment("new", "both", admin),
  ]);
  await db.update(posts).set({ deletedAt: ago(1), deletedById: me, version: 2 }).where(eq(posts.id, "trash"));
  await db.insert(portalSchema.communityPostViews).values(["thread", "strangers", "seen"].map((postId) =>
    ({ postId, profileId: me, lastViewedAt: ago(20) })));
  const unread = () => queryCommunityUnread(db, me);
  assert.deepEqual((await unread()).map(({ postId, newPost, newComments }) => [postId, newPost, newComments]).sort(), [
    ["both", 1, 1], ["mine", 0, 2], ["news", 1, 0], ["thread", 0, 1],
  ]);
  const route = await import("@/app/api/community/unread/route");
  const response = await route.GET();
  assert.match(response.headers.get("Cache-Control") ?? "", /no-store/);
  const stable = (rows: Awaited<ReturnType<typeof unread>>) => rows.map((row) => ({ ...row, readAt: 0 }));
  assert.deepEqual(stable(await response.json()), stable(await unread()));
  const adminBefore = await queryCommunityUnread(db, admin);
  assert.ok(adminBefore.some((row) => row.postId === "before"));
  assert.ok(!adminBefore.some((row) => row.postId === "old"));
  for (const id of ["both", "mine", "news", "thread", "trash", "missing"]) {
    await postReadActions.recordCommunityPostView(id, now - 5, []);
  }
  await postReadActions.recordCommunityPostView("mine", now - 50, []);
  assert.deepEqual(await unread(), []);
  assert.deepEqual(stable(await queryCommunityUnread(db, admin)), stable(adminBefore));
  assert.equal((await db.select().from(portalSchema.communityPostViews)).length, 6);
  assert.deepEqual(await db.select().from(portalSchema.postReads), []);
  await db.insert(comments).values(comment("late", "mine", admin, 5));
  assert.equal((await unread())[0]?.newComments, 1, "같은 초에 목록을 받은 뒤 달린 댓글");
  await postReadActions.recordCommunityPostView("mine", now - 5, ["a"]);
  assert.equal((await unread())[0]?.newComments, 1, "화면에 없던 같은 초의 댓글은 지우지 않는다");
  await postReadActions.recordCommunityPostView("mine", now - 5, ["late"]);
  assert.deepEqual(await unread(), []);
  activeSession = createSession(admin, "admin");
  await postReadActions.recordCommunityPostView("before", now, []);
  assert.ok(!(await queryCommunityUnread(db, admin)).some((row) => row.postId === "before"));
});

test("모두 읽음은 본인의 믹스셋·채널만 지우고 공지·설문·뒤늦은 댓글과 실제 읽음 기록을 보존한다", async (context) => {
  const me = "student-1";
  const admin = "admin-1";
  const db = await setupDatabase(context, createSession(me, "student"));
  await seedProfile(db, me);
  await seedProfile(db, admin, "admin");
  const now = Math.floor(Date.now() / 1000);
  const at = (offset: number) => new Date((now + offset) * 1000);
  await db.update(profiles).set({ createdAt: at(-100) });
  const post = (id: string, boardType: "ANNOUNCEMENT" | "GENERAL" | "FEEDBACK") =>
    ({ id, boardType, authorId: admin, category: "general", title: id, contentHtml: id, createdAt: at(-30) });
  await db.insert(posts).values([post("news", "ANNOUNCEMENT"), post("mix", "FEEDBACK"), post("channel", "GENERAL")]);
  await db.insert(portalSchema.surveys).values({
    id: "poll", requestId: "poll", title: "설문", status: "OPEN", createdById: admin, openedAt: at(-20), createdAt: at(-30), updatedAt: at(-20),
  });
  const comment = (id: string, postId: string, authorId: string, createdAt = at(-10)) => ({ id, postId, authorId, contentHtml: id, createdAt });
  await db.insert(comments).values([comment("a", "news", me), comment("b", "news", admin), comment("c", "mix", me), comment("d", "mix", admin)]);
  const unread = () => queryCommunityUnread(db, me);
  const snapshot = await unread();
  assert.equal(snapshot.length, 4);
  const readAt = snapshot[0]!.readAt!;
  const targets = snapshot.map(({ postId, boundaryIds }) => ({ postId, boundaryIds: boundaryIds! }));
  await db.insert(posts).values({ ...post("later", "GENERAL"), createdAt: new Date(readAt * 1000) });
  await db.insert(comments).values(comment("late", "mix", admin, new Date((readAt + 1) * 1000)));
  assert.ok(await postReadActions.clearCommunityUnread(readAt, targets));
  assert.deepEqual((await unread()).map(({ postId, newPost, newComments }) => [postId, newPost, newComments]).sort(), [
    ["later", 1, 0], ["mix", 0, 1], ["news", 1, 1], ["survey:poll", 1, 0],
  ]);
  const views = await db.select().from(portalSchema.communityPostViews);
  assert.deepEqual(views.map((row) => [row.postId, row.profileId]).sort(), [["channel", me], ["mix", me]]);
  assert.deepEqual(await db.select().from(portalSchema.postReads), []);
  activeSession = createSession(admin, "admin");
  const adminRows = await queryCommunityUnread(db, admin);
  assert.ok(await postReadActions.clearCommunityUnread(adminRows[0]!.readAt!, adminRows.map(({ postId, boundaryIds }) => ({ postId, boundaryIds: boundaryIds! }))));
  assert.deepEqual((await queryCommunityUnread(db, admin)).map((row) => row.postId), ["news"]);
  assert.deepEqual(await db.select().from(portalSchema.postReads), []);
});

test("게시물 읽음은 학생이 남의 글을 처음 연 때만 남고, 읽은 학생과 수는 관리자에게만 보인다", { concurrency: false }, async (context) => {
  const db = await setupDatabase(context, createSession("student-1", "student"));
  await seedProfile(db, "admin-1", "admin");
  await seedProfile(db, "student-1");
  await seedProfile(db, "student-2");
  await seedProfile(db, "student-3");
  await seedProfile(db, "student-archived");
  await seedProfile(db, "student-invited");
  // 가입 전 학생(가입 링크만 있음)은 로그인할 수 없으므로 안 읽음에 세지 않는다.
  await db.update(profiles).set({ passwordHash: "invite:9999999999:$2a$10$abcdefghijklmnopqrstuv" }).where(eq(profiles.id, "student-invited"));
  await db.update(profiles).set({ accountStatus: "ARCHIVED", archivedAt: new Date() }).where(eq(profiles.id, "student-archived"));
  await db.insert(posts).values([
    { id: "post-by-2", authorId: "student-2", category: "general", boardType: "GENERAL" as const, title: "2의 글", contentHtml: "<p>x</p>", createdAt: new Date() },
    { id: "post-trashed", authorId: "student-2", category: "general", boardType: "GENERAL" as const, title: "휴지통", contentHtml: "<p>x</p>", createdAt: new Date(), deletedAt: new Date() },
  ]);
  const readRows = () => db.select().from(portalSchema.postReads);

  // 학생 1이 두 번 열어도 한 줄, 처음 시각 유지. 글쓴이·휴지통 글·없는 글은 남지 않는다.
  await postReadActions.recordPostRead("post-by-2");
  const [first] = await readRows();
  await postReadActions.recordPostRead("post-by-2");
  await postReadActions.recordPostRead("post-trashed");
  await postReadActions.recordPostRead("missing-post");
  assert.deepEqual(await readRows(), [first]);
  activeSession = createSession("student-2", "student");
  await postReadActions.recordPostRead("post-by-2");
  activeSession = createSession("admin-1", "admin");
  await postReadActions.recordPostRead("post-by-2");
  assert.equal((await readRows()).length, 1, "글쓴이와 관리자가 연 것은 남기지 않는다");
  // 수강 종료한 학생의 기록은 남아 있어도 세지 않는다.
  await db.insert(portalSchema.postReads).values({ postId: "post-by-2", studentId: "student-archived", firstReadAt: new Date() });

  activeSession = createSession("student-3", "student");
  await assert.rejects(postReadActions.getPostReadSummary("post-by-2"), /Unauthorized|Forbidden|admin/iu);
  const studentPage = await postActions.getCommunityPostPage({ boardType: "GENERAL", category: "general" });
  assert.equal(studentPage.posts.find((post) => post.id === "post-by-2")?.readCount, null, "학생 목록에는 읽음 수를 보내지 않는다");

  activeSession = createSession("admin-1", "admin");
  const summary = await postReadActions.getPostReadSummary("post-by-2");
  assert.deepEqual(summary?.readers.map((reader) => reader.id), ["student-1"]);
  assert.deepEqual(summary?.unread.map((student) => student.id), ["student-3"], "글쓴이·관리자·수강 종료·가입 전 학생은 안 읽음에도 없다");
  const adminPage = await postActions.getCommunityPostPage({ boardType: "GENERAL", category: "general" });
  assert.equal(adminPage.posts.find((post) => post.id === "post-by-2")?.readCount, 1);
  const adminSearch = await postActions.searchCommunityPosts({ boardType: "GENERAL", category: "general", query: "2의" });
  assert.equal(adminSearch.posts.find((post) => post.id === "post-by-2")?.readCount, 1);
});

test("노트 열람은 볼 수 있는 학생이 열 때만 마지막 시각으로 남고(1분 안 재열람은 그대로), 관리자만 읽는다", { concurrency: false }, async (context) => {
  const db = await setupDatabase(context, createSession("student-1", "student"));
  await seedProfile(db, "admin-1", "admin");
  await seedProfile(db, "student-1");
  await seedProfile(db, "student-2");
  await seedProfile(db, "student-3");
  await db.insert(portalSchema.lessonGroups).values({ id: "group-a", name: "A반" });
  await db.insert(portalSchema.lessonGroupMembers).values([
    { studentId: "student-1", groupId: "group-a" },
    { studentId: "student-2", groupId: "group-a" },
  ]);
  await db.insert(privateNotes).values([
    { id: "note-s1", studentId: "student-1", authorId: "admin-1", title: "1회차", contentHtml: "<p>x</p>" },
    { id: "note-s2", studentId: "student-2", authorId: "admin-1", title: "남의 노트", contentHtml: "<p>x</p>" },
    { id: "note-group", studentId: "student-1", authorId: "admin-1", groupId: "group-a", title: "그룹", contentHtml: "<p>x</p>" },
    { id: "note-trashed", studentId: "student-1", authorId: "admin-1", title: "휴지통", contentHtml: "<p>x</p>", deletedAt: new Date(), deletedById: "admin-1" },
  ]);
  const readRows = async () => (await db.select().from(portalSchema.noteViews))
    .map((row) => `${row.noteId}:${row.studentId}`)
    .sort();

  // 자기 노트·멤버인 그룹 노트만 남는다. 남의 노트·휴지통·없는 노트는 남지 않는다.
  await noteViewActions.recordNoteView("note-s1");
  await noteViewActions.recordNoteView("note-group");
  await noteViewActions.recordNoteView("note-s2");
  await noteViewActions.recordNoteView("note-trashed");
  await noteViewActions.recordNoteView("missing-note");
  activeSession = createSession("student-2", "student");
  await noteViewActions.recordNoteView("note-group");
  activeSession = createSession("student-3", "student");
  await noteViewActions.recordNoteView("note-group");
  activeSession = createSession("admin-1", "admin");
  await noteViewActions.recordNoteView("note-s1");
  assert.deepEqual(await readRows(), ["note-group:student-1", "note-group:student-2", "note-s1:student-1"], "멤버가 아닌 학생과 관리자가 연 것은 남기지 않는다");

  // 1분 안에 다시 열면 그대로, 그보다 지나면 마지막 시각으로 바뀐다.
  const readS1 = async () => (await db.select().from(portalSchema.noteViews).where(eq(portalSchema.noteViews.noteId, "note-s1")))[0]?.lastViewedAt.getTime();
  const old = new Date(Math.floor(Date.now() / 1000) * 1000 - 30_000);
  await db.update(portalSchema.noteViews).set({ lastViewedAt: old }).where(eq(portalSchema.noteViews.noteId, "note-s1"));
  activeSession = createSession("student-1", "student");
  await noteViewActions.recordNoteView("note-s1");
  assert.equal(await readS1(), old.getTime(), "1분 안 재열람은 시각을 바꾸지 않는다");
  const older = new Date(old.getTime() - 120_000);
  await db.update(portalSchema.noteViews).set({ lastViewedAt: older }).where(eq(portalSchema.noteViews.noteId, "note-s1"));
  await noteViewActions.recordNoteView("note-s1");
  assert.ok(((await readS1()) ?? 0) > older.getTime() + 60_000, "1분이 지나면 마지막 시각으로 바뀐다");

  // 학생은 열람 기록을 읽을 수 없다.
  await assert.rejects(noteViewActions.getNoteViews(["note-s1"]), /Unauthorized|Forbidden|admin/iu);

  activeSession = createSession("admin-1", "admin");
  await db.update(portalSchema.noteViews).set({ lastViewedAt: older })
    .where(inArray(portalSchema.noteViews.studentId, ["student-1"]));
  const views = await noteViewActions.getNoteViews(["note-s1", "note-group", "note-s2"]);
  assert.deepEqual(Object.keys(views).sort(), ["note-group", "note-s1"], "기록이 없는 노트는 빠진다");
  assert.deepEqual(views["note-group"].map((view) => view.studentId), ["student-2", "student-1"], "최근에 연 학생이 먼저 온다");
  const filtered = await noteViewActions.getNoteViews(["note-s1", "note-group"], "student-2");
  assert.deepEqual(filtered, { "note-group": [views["note-group"][0]] }, "학생별 목록은 고른 학생의 열람만 읽는다");
  assert.ok(views["note-s1"][0].lastViewedAt instanceof Date && views["note-s1"][0].lastViewedAt.getTime() === older.getTime());
  // 그룹에서 빠진 학생의 예전 기록은 보이지 않는다.
  await db.delete(portalSchema.lessonGroupMembers).where(eq(portalSchema.lessonGroupMembers.studentId, "student-2"));
  assert.deepEqual(await noteViewActions.getNoteViews(["note-group"], "student-2"), {});
  assert.deepEqual((await noteViewActions.getNoteViews(["note-group"]))["note-group"].map((view) => view.studentId), ["student-1"]);
});

test("이전 기기의 자유 제출은 다른 기기에서 이어 쓴 계정 사본을 지우지 않는다", { concurrency: false }, async (context) => {
  const db = await setupDatabase(context, createSession("student-1", "student"));
  await seedProfile(db, "student-1");
  const key = "free-submission:new";
  const original = { text: "먼저 쓴 글", mediaUrl: "", operationId: crypto.randomUUID() };
  const first = await assignmentDraftActions.saveMyAssignmentDraft(key, JSON.stringify(original), null);
  assert.equal(first.status, "saved");
  const newer = JSON.stringify({ ...original, text: "먼저 쓴 글과 새 문단", operationId: crypto.randomUUID() });
  const second = await assignmentDraftActions.saveMyAssignmentDraft(key, newer, first.version);
  assert.equal(second.status, "saved");
  const form = taskForm({ ...original, draftVersion: String(first.version) });
  assert.equal((await assignmentActions.submitAssignment({}, form)).success, true);
  const remaining = await assignmentDraftActions.getMyAssignmentDraft(key);
  assert.equal(remaining.ok && remaining.draft?.payloadJson, newer);
});

test("과제 글 계정 임시 저장은 본인 학생만 쓰고 version으로 덮어쓰기를 막으며, 제출하면 지워진다", { concurrency: false }, async (context) => {
  const db = await setupDatabase(context, createSession("student-1", "student"));
  await seedProfile(db, "admin-1", "admin");
  await seedProfile(db, "student-1");
  await seedProfile(db, "student-2");
  await db.insert(assignmentTasks).values([
    { id: "draft-task", studentId: "student-1", title: "글 과제", submissionFormat: "TEXT" },
    { id: "draft-task-other", studentId: "student-2", title: "남의 과제", submissionFormat: "TEXT" },
  ]);
  await db.insert(assignments).values({ id: "draft-free", studentId: "student-1", mediaUrl: null, textHtml: "<p>자유</p>" });
  const payload = (text: string) => JSON.stringify({ mediaUrl: "", text });
  const key = "task-submission:draft-task";
  const rows = () => db.select().from(portalSchema.assignmentDrafts);

  // 처음 저장 → 새 시작 version, 같은 기준으로 다시 저장하면 다른 기기가 먼저 쓴 사본을 돌려준다.
  const first = await assignmentDraftActions.saveMyAssignmentDraft(key, payload("기기 A"), null);
  assert.equal(first.status, "saved");
  assert.ok(Number.isSafeInteger(first.version) && first.version > 1);
  const second = await assignmentDraftActions.saveMyAssignmentDraft(key, payload("기기 A 이어서"), first.version);
  assert.equal(second.status === "saved" && second.version, first.version + 1);
  const stale = await assignmentDraftActions.saveMyAssignmentDraft(key, payload("기기 B 낡은 기준"), first.version);
  assert.equal(stale.status, "conflict");
  assert.equal(stale.status === "conflict" && stale.draft?.version, first.version + 1);
  assert.equal(stale.status === "conflict" && stale.draft?.payloadJson, payload("기기 A 이어서"));
  const duplicateCreate = await assignmentDraftActions.saveMyAssignmentDraft(key, payload("기기 B 새로"), null);
  assert.equal(duplicateCreate.status === "conflict" && duplicateCreate.draft?.version, first.version + 1, "이미 있으면 새로 만들지 않는다");
  const read = await assignmentDraftActions.getMyAssignmentDraft(key);
  assert.equal(read.ok && read.draft?.payloadJson, payload("기기 A 이어서"));

  // 잘못된 key·내용, 남의 과제·남의 자유 제출·없는 과제는 받지 않는다.
  for (const [badKey, badPayload] of [
    ["note:draft-task", payload("x")],
    ["task-submission:draft-task-other", payload("x")],
    ["analysis:missing-task", payload("x")],
    ["free-submission:draft-free/../x", payload("x")],
    [key + "x", "not json"],
    ["free-submission:new", "[1]"],
    ["free-submission:new", JSON.stringify({ text: "가".repeat(70_000) })],
  ] as const) {
    assert.equal((await assignmentDraftActions.saveMyAssignmentDraft(badKey, badPayload, null)).status, "denied", badKey);
  }
  const freeKey = "free-submission:draft-free";
  const free = await assignmentDraftActions.saveMyAssignmentDraft(freeKey, payload("고친 글\n둘째 줄\n"), null);
  assert.equal(free.status, "saved");
  const newDraft = await assignmentDraftActions.saveMyAssignmentDraft("free-submission:new", payload("새 글"), null);
  assert.equal(newDraft.status, "saved");

  // 학생 목록에는 과제별 "작성 중" 시각이 붙는다.
  const [mineBefore] = await assignmentTaskActions.getMyAssignmentTasks();
  assert.ok(mineBefore?.draftSavedAt instanceof Date);

  // 다른 학생은 이 계정의 사본을 읽지도 덮지도 지우지도 못하고 자기 사본만 본다. 남의 과제 목록 시각도 없다.
  activeSession = createSession("student-2", "student");
  assert.deepEqual(await assignmentDraftActions.getMyAssignmentDraft(key), { ok: true, draft: null });
  assert.equal((await assignmentDraftActions.saveMyAssignmentDraft(key, payload("남이 씀"), null)).status, "denied");
  assert.equal((await assignmentDraftActions.discardMyAssignmentDraft(key, first.version + 1)).status, "discarded", "남의 행은 지워지지 않는다(자기 행이 없을 뿐)");
  assert.equal((await assignmentTaskActions.getMyAssignmentTasks())[0]?.draftSavedAt ?? null, null);
  // 관리자는 읽지도 쓰지도 못하고, 관리자 과제 목록에는 임시 저장 시각이 없다.
  activeSession = createSession("admin-1", "admin");
  assert.deepEqual(await assignmentDraftActions.getMyAssignmentDraft(key), { ok: false });
  assert.equal((await assignmentDraftActions.saveMyAssignmentDraft("free-submission:new", payload("관리자"), null)).status, "denied");
  assert.equal((await assignmentDraftActions.discardMyAssignmentDraft(key, first.version + 1)).status, "denied");
  const adminView = await assignmentTaskActions.getAssignmentTasksForStudent("student-1");
  assert.equal(adminView.tasks.find((task) => task.id === "draft-task")?.draftSavedAt, undefined);
  assert.equal((await rows()).length, 3, "남·관리자 호출로 바뀐 행이 없다");
  assert.equal((await rows()).find((row) => row.draftKey === key)?.version, first.version + 1);

  // 수강 종료한 학생은 세션 자체가 막힌다.
  await db.update(profiles).set({ accountStatus: "ARCHIVED", archivedAt: new Date() }).where(eq(profiles.id, "student-2"));
  activeSession = createSession("student-2", "student");
  await assert.rejects(assignmentDraftActions.getMyAssignmentDraft("free-submission:new"), /Unauthorized/u);

  // 지울 때도 version이 맞아야 한다.
  activeSession = createSession("student-1", "student");
  assert.equal((await assignmentDraftActions.discardMyAssignmentDraft("free-submission:draft-free", 9)).status, "conflict");
  assert.equal((await assignmentDraftActions.discardMyAssignmentDraft(freeKey, free.version)).status, "discarded");
  const fresh = await assignmentDraftActions.saveMyAssignmentDraft(freeKey, payload("새 초안"), null);
  assert.equal(fresh.status, "saved");
  assert.notEqual(fresh.version, free.version);
  assert.equal((await assignmentDraftActions.discardMyAssignmentDraft(freeKey, free.version)).status, "conflict");
  assert.equal((await assignmentDraftActions.saveMyAssignmentDraft(freeKey, payload("이전 탭"), free.version)).status, "conflict");
  assert.equal((await assignmentDraftActions.discardMyAssignmentDraft(freeKey, fresh.version)).status, "discarded");

  // 제출하면 그 과제·새 자유 제출의 사본이 지워지고 목록의 "작성 중"도 사라진다.
  const submitted = await assignmentTaskActions.submitAssignmentTask("draft-task", {}, taskForm({ text: "낸 글", draftVersion: String(first.version + 1) }));
  assert.equal(submitted.success, true);
  assert.deepEqual(await assignmentDraftActions.getMyAssignmentDraft(key), { ok: true, draft: null });
  assert.equal((await assignmentTaskActions.getMyAssignmentTasks())[0]?.draftSavedAt, null);
  // 낸 뒤 고치는 중인 사본은 제출보다 새것이라 "고치는 중"으로 보이고, 제출 수정이 성공하면 다시 지워진다.
  await db.update(assignments).set({ submittedAt: new Date(Date.now() - 60_000), updatedAt: null }).where(eq(assignments.id, submitted.id!));
  const editing = await assignmentDraftActions.saveMyAssignmentDraft(key, payload("고친 글\n둘째 줄\n"), null);
  assert.equal(editing.status, "saved");
  assert.ok((await assignmentTaskActions.getMyAssignmentTasks())[0]?.draftSavedAt instanceof Date);
  // 초안 저장 응답 전에 제출해 version이 없고, 브라우저 전송이 줄바꿈을 CRLF로 바꾼 경우다.
  assert.equal((await assignmentTaskActions.updateMyTaskSubmission(submitted.id!, {}, taskForm({ text: "고친 글\r\n둘째 줄\r\n" }))).success, true);
  assert.deepEqual(await assignmentDraftActions.getMyAssignmentDraft(key), { ok: true, draft: null });
  const freeForm = taskForm({ text: "자유 글", draftVersion: String(newDraft.version), operationId: "4c1f0f3e-8d1a-4b6e-9a51-2f0c7f1d2e3a" });
  assert.equal((await assignmentActions.submitAssignment({}, freeForm)).success, true);
  assert.deepEqual(await assignmentDraftActions.getMyAssignmentDraft("free-submission:new"), { ok: true, draft: null });
  assert.equal((await rows()).length, 0);
});

test("학생별 과제 요약은 관리자에게만 최신 제출순과 피드백 수를 돌려준다", { concurrency: false }, async (context) => {
  const db = await setupDatabase(context, createSession("admin-1", "admin"));
  await seedProfile(db, "admin-1", "admin");
  await seedProfile(db, "student-1");
  await seedProfile(db, "student-2");
  await db.insert(assignments).values([
    { id: "older", studentId: "student-1", mediaUrl: "https://youtu.be/older", submittedAt: new Date("2026-08-01T00:00:00.000Z") },
    { id: "newer", studentId: "student-1", mediaUrl: "https://soundcloud.com/dj/newer", submittedAt: new Date("2026-08-05T00:00:00.000Z") },
    { id: "other", studentId: "student-2", mediaUrl: "https://youtu.be/other", submittedAt: new Date("2026-08-06T00:00:00.000Z") },
  ]);
  await db.insert(feedbacks).values([
    { id: "f-1", assignmentId: "older", timeMarker: 30, content: "첫 피드백" },
    { id: "f-2", assignmentId: "older", timeMarker: 90, content: "둘째 피드백" },
  ]);

  const summaries = await assignmentActions.getAssignmentSummariesByStudent("student-1");
  assert.deepEqual(summaries.map(({ id, feedbackCount }) => [id, feedbackCount]), [["newer", 0], ["older", 2]]);

  await assert.rejects(assignmentActions.getAssignmentSummariesByStudent("admin-1"), /Student not found/u);
  activeSession = createSession("student-1", "student");
  await assert.rejects(assignmentActions.getAssignmentSummariesByStudent("student-1"), /Admin only/u);
});

test("학생은 피드백 전 본인 제출만 삭제하고 관리자·다른 학생은 지우지 못한다", { concurrency: false }, async (context) => {
  const db = await setupDatabase(context, createSession("student-2", "student"));
  await seedProfile(db, "admin-1", "admin");
  await seedProfile(db, "student-1");
  await seedProfile(db, "student-2");
  await db.insert(assignments).values([
    { id: "pending", studentId: "student-1", mediaUrl: "https://youtu.be/aqz-KE-bpKQ" },
    { id: "reviewed", studentId: "student-1", mediaUrl: "https://soundcloud.com/dj/reviewed" },
  ]);
  await db.insert(feedbacks).values({ id: "f-reviewed", assignmentId: "reviewed", timeMarker: 30, content: "보존할 피드백" });
  const remainingIds = async () => (await db.select({ id: assignments.id }).from(assignments)).map((row) => row.id).sort();

  assert.equal((await assignmentActions.deleteMyAssignment("pending")).success, false, "다른 학생");
  activeSession = createSession("admin-1", "admin");
  assert.equal((await assignmentActions.deleteMyAssignment("pending")).success, false, "관리자");
  activeSession = createSession("student-1", "student");
  const reviewed = await assignmentActions.deleteMyAssignment("reviewed");
  assert.equal(reviewed.success, false);
  assert.match(reviewed.success ? "" : reviewed.error, /피드백이 등록된 제출/u);
  assert.deepEqual(await remainingIds(), ["pending", "reviewed"]);
  assert.equal((await db.select().from(feedbacks)).length, 1);

  assert.deepEqual(await assignmentActions.deleteMyAssignment("pending"), { success: true });
  assert.deepEqual(await remainingIds(), ["reviewed"]);
  const repeated = await assignmentActions.deleteMyAssignment("pending");
  assert.match(repeated.success ? "" : repeated.error, /찾을 수 없는 제출/u);
});

test("자유 제출은 링크·글·둘 다를 받고 피드백 전 본인 자유 제출만 한 문장 조건으로 고친다", { concurrency: false }, async (context) => {
  const db = await setupDatabase(context, createSession("student-1", "student"));
  await seedProfile(db, "admin-1", "admin");
  await seedProfile(db, "student-1");
  await seedProfile(db, "student-2");
  const link = "https://youtu.be/aqz-KE-bpKQ";
  // 제출마다 새 작업 ID를 보낸다(폼이 내용을 고칠 때마다 새로 만든다).
  const freeForm = (fields: Record<string, string>) => taskForm({ operationId: crypto.randomUUID(), ...fields });
  const rowOf = async (id: string) => (await db.select().from(assignments).where(eq(assignments.id, id)))[0];

  const textOnly = await assignmentActions.submitAssignment({}, freeForm({ mediaUrl: "", text: "<script>alert(1)</script>\n오늘 연습 & 질문" }));
  assert.equal(textOnly.success, true);
  const storedText = await rowOf(textOnly.id!);
  assert.equal(storedText?.mediaUrl, null);
  assert.equal(storedText?.taskId, null);
  assert.equal(storedText?.textHtml, "<p>&lt;script&gt;alert(1)&lt;/script&gt;<br>오늘 연습 &amp; 질문</p>", "글은 escape·sanitize해 저장한다");

  const linkOnly = await assignmentActions.submitAssignment({}, freeForm({ mediaUrl: link }));
  assert.equal(linkOnly.success, true);
  assert.deepEqual([(await rowOf(linkOnly.id!))?.mediaUrl, (await rowOf(linkOnly.id!))?.textHtml], [link, null]);

  const both = await assignmentActions.submitAssignment({}, freeForm({ mediaUrl: link, text: "세트 설명" }));
  assert.equal(both.success, true);
  assert.deepEqual([(await rowOf(both.id!))?.mediaUrl, (await rowOf(both.id!))?.textHtml], [link, "<p>세트 설명</p>"]);

  // 응답을 못 받고 같은 내용을 다시 보내면(같은 작업 ID) 제출은 한 건만 남고 같은 id를 돌려준다.
  const retryId = crypto.randomUUID();
  const firstTry = await assignmentActions.submitAssignment({}, freeForm({ operationId: retryId, text: "다시 보내는 제출" }));
  const countAfterFirstTry = (await db.select().from(assignments)).length;
  const secondTry = await assignmentActions.submitAssignment({}, freeForm({ operationId: retryId, text: "다시 보내는 제출" }));
  assert.equal(firstTry.success, true);
  assert.deepEqual(secondTry, { success: true, id: firstTry.id });
  assert.equal((await db.select().from(assignments)).length, countAfterFirstTry, "같은 제출을 두 번 저장하지 않는다");
  // 같은 작업 ID로 다른 내용이 오면 덮어쓰지 않고 알린다.
  const changed = await assignmentActions.submitAssignment({}, freeForm({ operationId: retryId, text: "그 사이 고친 내용" }));
  assert.match(changed.error ?? "", /이미 저장/u);
  assert.equal((await rowOf(firstTry.id!))?.textHtml, "<p>다시 보내는 제출</p>");
  // 작업 ID가 없으면 재전송을 구분할 수 없어 받지 않는다.
  assert.match((await assignmentActions.submitAssignment({}, taskForm({ text: "작업 ID 없음" }))).error ?? "", /작성 정보를 확인하지 못했습니다/u);
  assert.equal((await db.select().from(assignments)).length, countAfterFirstTry);

  const countBefore = (await db.select().from(assignments)).length;
  assert.match((await assignmentActions.submitAssignment({}, freeForm({ mediaUrl: " ", text: " " }))).error ?? "", /하나 이상/u);
  assert.ok((await assignmentActions.submitAssignment({}, freeForm({ mediaUrl: "https://example.test/mix", text: "글" }))).error, "잘못된 링크는 글이 있어도 거부");
  activeSession = createSession("admin-1", "admin");
  assert.ok((await assignmentActions.submitAssignment({}, freeForm({ text: "관리자" }))).error);
  assert.equal((await db.select().from(assignments)).length, countBefore, "거부된 제출은 저장하지 않는다");

  // 수정: 본인 자유 제출을 글만 → 링크와 글로 바꾼다.
  activeSession = createSession("student-1", "student");
  const updated = await assignmentActions.updateMyFreeSubmission(textOnly.id!, {}, freeForm({ mediaUrl: link, text: "고친 <b>글</b>" }));
  assert.deepEqual(updated, { success: true, id: textOnly.id });
  const afterUpdate = await rowOf(textOnly.id!);
  assert.equal(afterUpdate?.mediaUrl, link);
  assert.equal(afterUpdate?.textHtml, "<p>고친 &lt;b&gt;글&lt;/b&gt;</p>");
  assert.ok(afterUpdate?.updatedAt, "수정 시각을 남긴다");
  assert.match((await assignmentActions.updateMyFreeSubmission(textOnly.id!, {}, freeForm({ mediaUrl: "", text: "" }))).error ?? "", /하나 이상/u);
  assert.equal((await rowOf(textOnly.id!))?.textHtml, "<p>고친 &lt;b&gt;글&lt;/b&gt;</p>", "빈 수정은 내용을 바꾸지 않는다");

  // 다른 학생·관리자는 고치지 못하고 내용이 그대로다.
  activeSession = createSession("student-2", "student");
  assert.match((await assignmentActions.updateMyFreeSubmission(linkOnly.id!, {}, freeForm({ text: "남의 제출" }))).error ?? "", /찾을 수 없습니다/u);
  activeSession = createSession("admin-1", "admin");
  assert.ok((await assignmentActions.updateMyFreeSubmission(linkOnly.id!, {}, freeForm({ text: "관리자 수정" }))).error);
  assert.deepEqual([(await rowOf(linkOnly.id!))?.mediaUrl, (await rowOf(linkOnly.id!))?.textHtml], [link, null]);

  // 관리자 과제에 대한 제출(task_id 있음)은 자유 제출 수정으로 고치지 못한다.
  await db.insert(assignmentTasks).values({ id: "free-guard-task", studentId: "student-1", title: "글 과제", submissionFormat: "TEXT" });
  await db.insert(assignments).values({ id: "task-submission", studentId: "student-1", taskId: "free-guard-task", textHtml: "<p>과제 글</p>" });
  activeSession = createSession("student-1", "student");
  assert.match((await assignmentActions.updateMyFreeSubmission("task-submission", {}, freeForm({ mediaUrl: link }))).error ?? "", /찾을 수 없습니다/u);
  assert.deepEqual([(await rowOf("task-submission"))?.mediaUrl, (await rowOf("task-submission"))?.textHtml], [null, "<p>과제 글</p>"]);

  // 피드백이 달린 뒤에는 고치지 못한다.
  await db.insert(feedbacks).values({ id: "free-feedback", assignmentId: both.id!, timeMarker: null, content: "좋아요" });
  const reviewed = await assignmentActions.updateMyFreeSubmission(both.id!, {}, freeForm({ text: "피드백 뒤 수정" }));
  assert.match(reviewed.error ?? "", /피드백이 등록된 제출은 고칠 수 없습니다/u);
  assert.deepEqual([(await rowOf(both.id!))?.mediaUrl, (await rowOf(both.id!))?.textHtml], [link, "<p>세트 설명</p>"]);
});

test("피드백은 잘못된 재생 시점을 저장하지 않고 긴 믹스셋의 시점을 정확히 보존한다", { concurrency: false }, async (context) => {
  const db = await setupDatabase(context, createSession("admin-1", "admin"));
  await seedProfile(db, "admin-1", "admin");
  await seedProfile(db, "student-1");
  await db.insert(assignments).values({ id: "assignment-1", studentId: "student-1", mediaUrl: "https://example.test/1" });
  const form = (timeMarker: string) => {
    const data = new FormData();
    data.set("operationId", crypto.randomUUID());
    data.set("timeMarker", timeMarker);
    data.set("content", "전환 지점에서 저음을 교환해 주세요.");
    return data;
  };
  for (const value of ["abc", "-1", "01:99", "01:30:00", "1.5", "9007199254740992", "02:00~01:00", "01:00~01:00", "~01:00", "01:00~", "01:00~02:00~03:00"]) {
    const result = await feedbackActions.createFeedback("assignment-1", {}, form(value));
    assert.ok(result.error, value);
  }
  assert.equal((await feedbackActions.createFeedback("assignment-1", {}, form("02:00~01:00"))).error, "끝 시점은 시작보다 뒤여야 합니다.");
  // 내용은 정해 둔 길이까지만 받는다(화면 maxLength를 우회한 요청도).
  const tooLong = form("01:30");
  tooLong.set("content", "가".repeat(FEEDBACK_CONTENT_MAX_LENGTH + 1));
  assert.match((await feedbackActions.createFeedback("assignment-1", {}, tooLong)).error ?? "", /자까지/u);
  assert.equal((await db.select().from(feedbacks)).length, 0);
  assert.ok((await feedbackActions.createFeedback("missing", {}, form("01:30"))).error);
  for (const value of ["100:30", "90", "00:00", " ", "01:20 - 01:45"]) {
    assert.equal((await feedbackActions.createFeedback("assignment-1", {}, form(value))).success, true);
  }
  // 시점을 비우면 전체 피드백(null)이고 시점 피드백보다 앞에 놓인다. 구간은 시작 자리에 놓이고 끝을 함께 남긴다.
  assert.deepEqual(
    (await feedbackActions.getFeedbacksByAssignment("assignment-1")).map((item) => [item.timeMarker, item.timeMarkerEnd]),
    [[null, null], [0, null], [80, 105], [90, null], [6030, null]],
  );
});

test("댓글·피드백은 응답 유실 후 같은 제출을 한 번만 저장하고 다른 원문 재사용을 거부한다", { concurrency: false }, async (context) => {
  const db = await setupDatabase(context, createSession("student-1", "student"));
  await seedProfile(db, "student-1");
  await seedProfile(db, "student-2");
  await seedProfile(db, "admin-1", "admin");
  await db.insert(posts).values({ id: "retry-post", authorId: "student-1", category: "general", boardType: "GENERAL", title: "질문", contentHtml: "<p>본문</p>" });
  await db.insert(assignments).values({ id: "retry-assignment", studentId: "student-1", mediaUrl: "https://example.test/mix" });
  const form = (operationId: string, content = "이 부분을 다시 연습할게요.", timeMarker = "01:30") => {
    const data = new FormData();
    data.set("operationId", operationId);
    data.set("content", content);
    data.set("timeMarker", timeMarker);
    return data;
  };
  // GENERAL 게시물 댓글에는 재생 시점을 남길 수 없으므로 댓글은 시점 칸을 비워 보낸다.
  const commentForm = (operationId: string, content?: string) => form(operationId, content, "");
  const commentId = crypto.randomUUID();
  assert.ok((await commentActions.createComment("retry-post", {}, commentForm("invalid"))).error);
  await assert.rejects(async () => {
    assert.equal((await commentActions.createComment("retry-post", {}, commentForm(commentId))).success, true);
    throw new Error("response lost after commit");
  }, /response lost/);
  const retries = await Promise.all([1, 2].map(() => commentActions.createComment("retry-post", {}, commentForm(commentId))));
  assert.ok(retries.every((result) => result.success));
  assert.equal(retries[0].commentId, retries[1].commentId);
  assert.equal((await db.select().from(comments)).length, 1);
  assert.ok((await commentActions.createComment("retry-post", {}, commentForm(commentId, "다른 본문"))).error);
  assert.match((await db.select().from(comments))[0].contentHtml, /다시 연습/u);
  activeSession = createSession("student-2", "student");
  const anotherActor = await commentActions.createComment("retry-post", {}, commentForm(commentId));
  assert.equal(anotherActor.success, true);
  assert.notEqual(anotherActor.commentId, retries[0].commentId);
  assert.equal((await commentActions.createComment("retry-post", {}, commentForm(crypto.randomUUID()))).success, true, "같은 내용의 의도적인 새 댓글은 허용한다");
  await db.update(posts).set({ deletedAt: new Date() }).where(eq(posts.id, "retry-post"));
  assert.ok((await commentActions.createComment("retry-post", {}, commentForm(commentId))).error);
  assert.equal((await db.select().from(comments)).length, 3);

  activeSession = createSession("admin-1", "admin");
  const feedbackId = crypto.randomUUID();
  assert.ok((await feedbackActions.createFeedback("retry-assignment", {}, form("invalid"))).error);
  assert.equal((await feedbackActions.createFeedback("retry-assignment", {}, form(feedbackId))).success, true);
  assert.equal((await feedbackActions.createFeedback("retry-assignment", {}, form(feedbackId, undefined, "90"))).success, true);
  assert.ok((await feedbackActions.createFeedback("retry-assignment", {}, form(feedbackId, "다른 본문"))).error);
  assert.ok((await feedbackActions.createFeedback("retry-assignment", {}, form(feedbackId, undefined, "02:30"))).error);
  assert.equal((await db.select().from(feedbacks)).length, 1);
  assert.equal((await feedbackActions.createFeedback("retry-assignment", {}, form(crypto.randomUUID()))).success, true);
  assert.equal((await db.select().from(feedbacks)).length, 2);
});

test("관리자 모듈 수정은 대상 학생의 모듈만 바꾸고 완료 상태와 잘못된 입력을 보존한다", { concurrency: false }, async (context) => {
  const db = await setupDatabase(context, createSession("admin-1", "admin"));
  await seedProfile(db, "admin-1", "admin");
  await seedProfile(db, "student-1");
  await seedProfile(db, "student-2");
  await db.insert(curriculums).values([
    { id: "module-1", studentId: "student-1", weekNum: 1, title: "비트 매칭", isCompleted: true },
    { id: "module-2", studentId: "student-2", weekNum: 1, title: "다른 학생 모듈" },
  ]);
  const form = (weekNum: string, title: string) => {
    const data = new FormData();
    data.set("weekNum", weekNum);
    data.set("title", title);
    return data;
  };
  const rows = async () => (await db.select().from(curriculums)).map(({ id, weekNum, title, isCompleted }) => [id, weekNum, title, isCompleted]).sort();

  for (const [weekNum, title] of [["0", "제목"], ["1.5", "제목"], ["2", " "], ["2", "x".repeat(121)]]) {
    assert.ok((await curriculumActions.updateModule("module-1", "student-1", {}, form(weekNum, title))).error, `${weekNum}/${title.length}`);
  }
  assert.ok((await curriculumActions.updateModule("module-2", "student-1", {}, form("3", "가로채기"))).error, "다른 학생의 모듈");
  assert.deepEqual(await curriculumActions.updateModule("module-1", "student-1", {}, form("2", "  EQ 전환  ")), { success: true });
  assert.deepEqual(await rows(), [["module-1", 2, "EQ 전환", true], ["module-2", 1, "다른 학생 모듈", false]]);

  activeSession = createSession("student-1", "student");
  await assert.rejects(curriculumActions.updateModule("module-1", "student-1", {}, form("4", "학생 변경")), /Admin only/u);
  assert.deepEqual((await rows())[0], ["module-1", 2, "EQ 전환", true]);
});

test("채널 수정은 관리자만 이름·설명·순서를 바꾸고 게시물이 참조하는 주소 식별자는 유지한다", { concurrency: false }, async (context) => {
  const db = await setupDatabase(context, createSession("admin-1", "admin"));
  await seedProfile(db, "admin-1", "admin");
  await seedProfile(db, "student-1");
  await db.insert(categories).values({ id: "channel-1", slug: "gear", name: "장비", description: "", sortOrder: 0 });
  const form = (name: string, sortOrder = "3", description = "셋업 이야기") => {
    const data = new FormData();
    data.set("name", name);
    data.set("description", description);
    data.set("sortOrder", sortOrder);
    data.set("slug", "changed-slug");
    return data;
  };
  assert.ok((await categoryActions.updateCategory("channel-1", {}, form(""))).error);
  assert.ok((await categoryActions.updateCategory("channel-1", {}, form("장비", "1.5"))).error);
  assert.ok((await categoryActions.updateCategory("missing", {}, form("장비"))).error);
  assert.deepEqual(await categoryActions.updateCategory("channel-1", {}, form(" 장비·셋업 ")), { success: true });
  const [channel] = await db.select().from(categories);
  assert.deepEqual([channel.slug, channel.name, channel.description, channel.sortOrder], ["gear", "장비·셋업", "셋업 이야기", 3]);

  activeSession = createSession("student-1", "student");
  await assert.rejects(categoryActions.updateCategory("channel-1", {}, form("학생 변경")), /Admin only/u);
});

async function seedPushDevices(db: PortalTestDb, profileId: string, names: string[]) {
  await db.insert(pushSubscriptions).values(names.map((name) => ({
    id: name, profileId, endpoint: `https://push.example/${name}`, p256dh: "p".repeat(87), auth: "a".repeat(22),
  })));
}

const pushDevices = async (db: PortalTestDb) =>
  (await db.select({ endpoint: pushSubscriptions.endpoint }).from(pushSubscriptions)).map((row) => row.endpoint);

test("비밀번호 변경은 현재 비밀번호를 확인하고 새 hash로 현재 기기만 다시 로그인시킨다", { concurrency: false }, async (context) => {
  const db = await setupDatabase(context, createSession("student-1", "student"));
  const originalHash = await bcrypt.hash("first-password", 4);
  await db.insert(profiles).values({ id: "student-1", email: "student-1@example.com", displayName: "학생", role: "student", passwordHash: originalHash });
  signInCalls = [];
  context.after(() => { signInCalls = []; signInImpl = async () => "/dashboard"; });
  const form = (currentPassword: string, newPassword: string, confirmPassword = newPassword) => {
    const data = new FormData();
    data.set("currentPassword", currentPassword);
    data.set("newPassword", newPassword);
    data.set("confirmPassword", confirmPassword);
    return data;
  };
  const storedHash = async () => (await db.select({ hash: profiles.passwordHash }).from(profiles))[0].hash;
  await seedPushDevices(db, "student-1", ["this", "lost"]);

  assert.equal((await passwordActions.changeOwnPassword({}, form("wrong-password", "second-password"))).field, "currentPassword");
  assert.equal((await passwordActions.changeOwnPassword({}, form("first-password", "short"))).field, "newPassword");
  assert.equal((await passwordActions.changeOwnPassword({}, form("first-password", "second-password", "different"))).field, "confirmPassword");
  assert.equal((await passwordActions.changeOwnPassword({}, form("first-password", "first-password"))).field, "newPassword");
  assert.equal(await storedHash(), originalHash, "거부한 요청은 hash를 바꾸지 않는다");
  assert.equal(signInCalls.length, 0);

  assert.equal((await pushDevices(db)).length, 2, "거부한 요청은 알림 구독을 끊지 않는다");
  const fromThisDevice = form("first-password", "second-password");
  fromThisDevice.set("pushEndpoint", "https://push.example/this");
  assert.deepEqual(await passwordActions.changeOwnPassword({}, fromThisDevice), { success: true });
  assert.deepEqual(await pushDevices(db), ["https://push.example/this"], "비밀번호를 바꾼 기기의 알림만 남는다");
  const nextHash = await storedHash();
  assert.ok(nextHash && await bcrypt.compare("second-password", nextHash));
  assert.notEqual(credentialFingerprint(nextHash), credentialFingerprint(originalHash), "다른 기기의 이전 session 지문이 맞지 않게 된다");
  assert.deepEqual(signInCalls, [["credentials", { email: "student-1@example.com", password: "second-password", redirect: false }]]);

  signInImpl = async () => { throw new Error("CredentialsSignin"); };
  assert.deepEqual(await passwordActions.changeOwnPassword({}, form("second-password", "third-password")), { success: true, signInRequired: true });
  assert.ok(await bcrypt.compare("third-password", (await storedHash())!));
});

test("관리자 임시 비밀번호 발급은 학생만 대상으로 기존 로그인을 만료시키고 학생이 새 비밀번호를 정해야 포탈을 쓴다", { concurrency: false }, async (context) => {
  const db = await setupDatabase(context, createSession("admin-1", "admin"));
  const originalHash = await bcrypt.hash("forgotten-password", 4);
  await db.insert(profiles).values([
    { id: "admin-1", email: "admin-1@example.com", displayName: "관리자", role: "admin", passwordHash: "admin-hash" },
    { id: "student-1", email: "student-1@example.com", displayName: "학생", role: "student", passwordHash: originalHash },
  ]);
  signInCalls = [];
  context.after(() => { signInCalls = []; signInImpl = async () => "/dashboard"; });
  const storedHash = async (id: string) => (await db.select({ hash: profiles.passwordHash }).from(profiles).where(eq(profiles.id, id)))[0].hash;
  const { isTemporaryPasswordHash, verifyStoredPassword } = await import("@/lib/password-storage");

  await assert.rejects(studentActions.resetStudentPassword("admin-1"), /Student not found/u);
  assert.equal(await storedHash("admin-1"), "admin-hash");
  activeSession = createSession("student-1", "student");
  await assert.rejects(studentActions.resetStudentPassword("student-1"), /Admin only/u);
  assert.equal(await storedHash("student-1"), originalHash);

  activeSession = createSession("admin-1", "admin");
  assert.equal((await studentActions.getStudentAccountState("student-1")).kind, "active");
  await seedPushDevices(db, "student-1", ["phone"]);
  await seedPushDevices(db, "admin-1", ["admin"]);
  const temporaryPassword = await studentActions.resetStudentPassword("student-1");
  assert.deepEqual(await pushDevices(db), ["https://push.example/admin"], "초기화한 학생의 모든 기기 알림만 끊는다");
  const temporaryHash = await storedHash("student-1");
  assert.ok(isTemporaryPasswordHash(temporaryHash));
  assert.equal(temporaryHash?.includes(temporaryPassword), false, "원문은 저장하지 않는다");
  assert.ok(await verifyStoredPassword(temporaryPassword, temporaryHash));
  assert.equal(await verifyStoredPassword("forgotten-password", temporaryHash), false);
  assert.notEqual(credentialFingerprint(temporaryHash), credentialFingerprint(originalHash), "학생의 기존 로그인 지문이 맞지 않게 된다");
  assert.equal((await studentActions.getStudentAccountState("student-1")).kind, "temporary");

  // 임시 비밀번호 계정의 로그인은 다른 주소를 거치지 않고 새 비밀번호 설정으로 이동한다.
  const { loginWithCredentials } = await import("@/lib/actions/session");
  const login = (email: string, remember: boolean) => {
    const data = new FormData();
    data.set("email", email);
    data.set("password", "entered-password");
    data.set("callbackUrl", "/dashboard/student?tab=notes");
    if (remember) data.set("remember", "on");
    return loginWithCredentials({}, data);
  };
  sessionPersistenceCalls = [];
  redirectCalls = [];
  signInImpl = async (...args) => `https://portal.test${(args[1] as { redirectTo: string }).redirectTo}`;
  await login("Student-1@Example.com", true);
  await login("admin-1@example.com", false);
  assert.deepEqual(signInCalls.map((call) => (call[1] as { redirectTo?: string }).redirectTo), ["/account/password", "/dashboard/student?tab=notes"]);
  assert.ok(signInCalls.every((call) => (call[1] as { redirect?: boolean }).redirect === false), "cookie를 고친 뒤 직접 이동한다");
  // '로그인 유지' 선택이 session cookie 수명에 반영되고, Auth.js가 확인한 주소로 이동한다.
  assert.deepEqual(sessionPersistenceCalls, [true, false]);
  assert.deepEqual(redirectCalls, ["https://portal.test/account/password", "https://portal.test/dashboard/student?tab=notes"]);
  signInImpl = async () => "/dashboard";
  signInCalls = [];
  sessionPersistenceCalls = [];

  // 임시 비밀번호 session은 포탈 기능에 쓸 수 없고 새 비밀번호 설정만 할 수 있다.
  activeSession = createSession("student-1", "student");
  activeSession.user.passwordChangeRequired = true;
  await assert.rejects(curriculumActions.getMyCurriculum(), /Unauthorized/u);
  const form = (currentPassword: string, newPassword: string) => {
    const data = new FormData();
    data.set("currentPassword", currentPassword);
    data.set("newPassword", newPassword);
    data.set("confirmPassword", newPassword);
    return data;
  };
  assert.deepEqual(await passwordActions.changeOwnPassword({}, form("wrong-temporary", "my-new-password")), { error: "임시 비밀번호가 올바르지 않습니다.", field: "currentPassword" });
  assert.equal((await passwordActions.changeOwnPassword({}, form(temporaryPassword, temporaryPassword))).field, "newPassword");
  rememberedSession = false;
  context.after(() => { rememberedSession = true; });
  assert.deepEqual(await passwordActions.changeOwnPassword({}, form(temporaryPassword, "my-new-password")), { success: true });
  const ownHash = await storedHash("student-1");
  assert.equal(isTemporaryPasswordHash(ownHash), false);
  assert.ok(await verifyStoredPassword("my-new-password", ownHash));
  assert.deepEqual(signInCalls, [["credentials", { email: "student-1@example.com", password: "my-new-password", redirect: false }]]);
  assert.deepEqual(sessionPersistenceCalls, [false], "새 session도 처음 고른 '로그인 유지' 선택을 잇는다");

  activeSession = createSession("admin-1", "admin");
  assert.equal((await studentActions.getStudentAccountState("student-1")).kind, "active");
});

test("로그인 시도 한도 초과는 입력한 이메일을 유지하고 다시 시도할 시점을 안내한다", { concurrency: false }, async (context) => {
  await setupDatabase(context, createSession("student-1", "student"));
  const { CredentialsSignin } = await import("next-auth");
  class Limited extends CredentialsSignin { code = "rate_limited"; }
  signInImpl = async () => { throw new Limited(); };
  context.after(() => { signInCalls = []; signInImpl = async () => "/dashboard"; });
  const { loginWithCredentials } = await import("@/lib/actions/session");
  const data = new FormData();
  data.set("email", "student-1@example.com");
  data.set("password", "entered-password");
  assert.deepEqual(await loginWithCredentials({}, data), {
    error: "시도가 너무 많습니다. 1분 뒤 다시 시도해 주세요.",
    email: "student-1@example.com",
    remember: false,
  });
});

test("관리자 child delete는 전달한 학생과 실제 owner가 다르면 행을 보존한다", { concurrency: false }, async (context) => {
  const db = await setupDatabase(context, createSession("admin-1", "admin"));
  await seedProfile(db, "admin-1", "admin");
  await seedProfile(db, "student-1");
  await seedProfile(db, "student-2");
  await db.insert(curriculums).values({
    id: "module-2",
    studentId: "student-2",
    weekNum: 1,
    title: "Student 2 module",
  });
  await db.insert(lessons).values({
    id: "lesson-2",
    studentId: "student-2",
    scheduledAt: new Date("2026-08-20T01:00:00.000Z"),
  });

  await curriculumActions.deleteModule("module-2", "student-1");
  const deletion = { scheduledAt: Date.parse("2026-08-20T01:00:00Z"), targets: [{ lessonId: "lesson-2", studentId: "student-2" }] };
  await lessonActions.deleteLesson("lesson-2", "student-1", deletion);
  assert.equal(
    (await db.select().from(curriculums).where(eq(curriculums.id, "module-2"))).length,
    1,
  );
  assert.equal(
    (await db.select().from(lessons).where(eq(lessons.id, "lesson-2"))).length,
    1,
  );

  await curriculumActions.deleteModule("module-2", "student-2");
  await lessonActions.deleteLesson("lesson-2", "student-2", deletion);
  assert.equal((await db.select().from(curriculums)).length, 0);
  assert.equal((await db.select().from(lessons)).length, 0);
});

test("일정 상세 수정은 rogue field, type, 시간 역전과 다른 owner 행을 변경하지 않는다", { concurrency: false }, async (context) => {
  const db = await setupDatabase(context, createSession("student-1", "student"));
  await seedProfile(db, "student-1");
  await seedProfile(db, "student-2");
  const original = {
    id: "event-1",
    userId: "student-1",
    eventType: "PRACTICE" as const,
    title: "Original",
    startTime: new Date("2026-08-13T01:00:00.000Z"),
    endTime: new Date("2026-08-13T02:00:00.000Z"),
  };
  await db.insert(calendarEvents).values([
    original,
    { ...original, id: "event-2", userId: "student-2" },
  ]);

  // 상세 패널 form: 허용하지 않는 type·시간 역전·다른 학생 일정은 상태로 거부하고, 모르는 칸(userId)은 저장하지 않는다.
  const edit = (eventId: string, fields: Record<string, string>) => {
    const data = new FormData();
    for (const [key, value] of Object.entries({ eventId, title: "Original", eventType: "PRACTICE", startTime: "2026-08-13T01:00:00.000Z", endTime: "2026-08-13T02:00:00.000Z", ...fields })) data.set(key, value);
    return calendarActions.updateCalendarEventDetails({}, data);
  };
  assert.ok((await edit("event-1", { eventType: "ADMIN" })).error);
  assert.ok((await edit("event-1", { startTime: "2026-08-13T03:00:00.000Z" })).error);
  assert.ok((await edit("event-2", { title: "Stolen" })).error);
  assert.equal((await edit("event-1", { userId: "student-2" })).error, undefined);

  const rows = await db.select().from(calendarEvents).orderBy(calendarEvents.id);
  assert.deepEqual(
    rows.map(({ id, userId, eventType, title, startTime, endTime }) => ({
      id,
      userId,
      eventType,
      title,
      startTime,
      endTime,
    })),
    [original, { ...original, id: "event-2", userId: "student-2" }],
  );
});

test("캘린더 끌어 옮기기는 학생 본인과 관리자만 그 학생의 일정·레슨을 바꾸고 실패를 상태로 돌려준다", { concurrency: false }, async (context) => {
  const db = await setupDatabase(context, createSession("student-1", "student"));
  await seedProfile(db, "student-1");
  await seedProfile(db, "student-2");
  await seedProfile(db, "admin-1", "admin");
  const original = {
    id: "event-1",
    userId: "student-1",
    eventType: "PRACTICE" as const,
    title: "연습",
    startTime: new Date("2026-10-27T01:00:00.000Z"),
    endTime: new Date("2026-10-27T02:00:00.000Z"),
  };
  await db.insert(calendarEvents).values([original, { ...original, id: "event-2", userId: "student-2" }]);
  await db.insert(lessons).values([
    { id: "lesson-1", studentId: "student-1", scheduledAt: new Date("2026-10-28T10:00:00.000Z") },
    { id: "lesson-2", studentId: "student-2", scheduledAt: new Date("2026-10-28T11:00:00.000Z") },
  ]);
  const eventRows = async () => (await db.select().from(calendarEvents).orderBy(calendarEvents.id))
    .map((row) => [row.id, row.startTime.toISOString(), row.endTime?.toISOString() ?? null]);
  const lessonRows = async () => (await db.select().from(lessons).orderBy(lessons.id))
    .map((row) => [row.id, row.scheduledAt.toISOString()]);

  // 학생: 본인 일정·레슨만.
  const moved = await calendarActions.moveCalendarEvent("event-1", "2026-10-29T03:00:00.000Z", "2026-10-29T04:30:00.000Z");
  assert.equal(moved.ok, true);
  assert.equal(moved.ok && moved.event.title, "연습");
  assert.equal((await calendarActions.moveCalendarEvent("event-2", "2026-10-29T03:00:00.000Z", null)).ok, false);
  assert.equal((await calendarActions.moveCalendarEvent("event-2", "2026-10-29T03:00:00.000Z", null, "student-2")).ok, false, "학생은 다른 학생 ID를 보내도 옮기지 못한다");
  const reversed = await calendarActions.moveCalendarEvent("event-1", "2026-10-29T05:00:00.000Z", "2026-10-29T04:00:00.000Z");
  assert.match(!reversed.ok ? reversed.error : "", /종료 시간/u);
  assert.equal((await lessonActions.moveLesson("lesson-1", "student-1", "2026-10-30T10:00:00.000Z")).lesson?.scheduledAt, "2026-10-30T10:00:00.000Z");
  assert.match((await lessonActions.moveLesson("lesson-2", "student-2", "2026-10-30T10:00:00.000Z")).error ?? "", /권한/u);
  assert.match((await lessonActions.moveLesson("lesson-2", "student-1", "2026-10-30T10:00:00.000Z")).error ?? "", /찾을 수 없습니다/u, "자기 학생 ID에 다른 학생 레슨을 섞어도 바뀌지 않는다");

  // 관리자: 대상 학생의 일정·레슨.
  activeSession = createSession("admin-1", "admin");
  const adminMoved = await calendarActions.moveCalendarEvent("event-2", "2026-10-31T03:00:00.000Z", null, "student-2");
  assert.equal(adminMoved.ok, true, "관리자는 학생 일정을 옮긴다");
  assert.equal((await calendarActions.moveCalendarEvent("event-2", "2026-10-31T05:00:00.000Z", null, "student-1")).ok, false, "학생 ID가 일정 주인과 다르면 바뀌지 않는다");
  assert.equal((await calendarActions.moveCalendarEvent("event-2", "2026-10-31T05:00:00.000Z", null)).ok, false, "학생 ID가 없으면 관리자 본인 일정으로만 본다");
  assert.equal((await lessonActions.moveLesson("lesson-2", "student-2", "2026-11-01T10:00:00.000Z")).lesson?.scheduledAt, "2026-11-01T10:00:00.000Z");

  assert.deepEqual(await eventRows(), [
    ["event-1", "2026-10-29T03:00:00.000Z", "2026-10-29T04:30:00.000Z"],
    ["event-2", "2026-10-31T03:00:00.000Z", null],
  ]);
  assert.deepEqual(await lessonRows(), [
    ["lesson-1", "2026-10-30T10:00:00.000Z"],
    ["lesson-2", "2026-11-01T10:00:00.000Z"],
  ]);
});

test("일정 상세 수정 form은 본인 일정만 바꾸고 검증 실패를 상태로 돌려준다", { concurrency: false }, async (context) => {
  const db = await setupDatabase(context, createSession("student-1", "student"));
  await seedProfile(db, "student-1");
  await seedProfile(db, "student-2");
  const original = {
    id: "event-1",
    userId: "student-1",
    eventType: "PRACTICE" as const,
    title: "Original",
    startTime: new Date("2026-08-13T01:00:00.000Z"),
    endTime: new Date("2026-08-13T02:00:00.000Z"),
  };
  await db.insert(calendarEvents).values([
    original,
    { ...original, id: "event-2", userId: "student-2" },
  ]);
  const form = (fields: Record<string, string>) => {
    const data = new FormData();
    for (const [key, value] of Object.entries(fields)) data.set(key, value);
    return data;
  };
  const valid = { title: "Moved", eventType: "GIG", startTime: "2026-08-14T19:00", endTime: "2026-08-14T21:00", description: "메모" };

  assert.deepEqual(
    await calendarActions.updateCalendarEventDetails({}, form({ ...valid, eventId: "event-1", endTime: "2026-08-14T18:00" })),
    { error: "종료 시간은 시작 시간 이후여야 합니다." },
  );
  assert.match(
    (await calendarActions.updateCalendarEventDetails({}, form({ ...valid, eventId: "event-2" }))).error ?? "",
    /권한/u,
  );
  const saved = await calendarActions.updateCalendarEventDetails({}, form({ ...valid, eventId: "event-1" }));
  assert.equal(saved.event?.title, "Moved");
  assert.equal(saved.event?.startTime, "2026-08-14T10:00:00.000Z");

  const rows = await db.select().from(calendarEvents).orderBy(calendarEvents.id);
  assert.equal(rows[0]?.title, "Moved");
  assert.equal(rows[0]?.eventType, "GIG");
  assert.equal(rows[0]?.description, "메모");
  assert.equal(rows[1]?.title, "Original", "다른 학생의 일정은 바뀌지 않는다");

  await calendarActions.deleteCalendarEvent("event-2");
  assert.equal((await db.select().from(calendarEvents)).length, 2, "다른 학생의 일정은 삭제되지 않는다");
  await calendarActions.deleteCalendarEvent("event-1");
  assert.deepEqual((await db.select().from(calendarEvents)).map((row) => row.id), ["event-2"]);
});

test("일정 삭제는 학생 본인과 관리자만 그 학생의 일정을 지운다", { concurrency: false }, async (context) => {
  const db = await setupDatabase(context, createSession("student-1", "student"));
  await seedProfile(db, "student-1");
  await seedProfile(db, "student-2");
  await seedProfile(db, "admin-1", "admin");
  const base = { eventType: "NOTE" as const, title: "일정", startTime: new Date("2026-11-20T01:00:00.000Z") };
  await db.insert(calendarEvents).values([
    { ...base, id: "event-1", userId: "student-1" },
    { ...base, id: "event-2", userId: "student-2" },
    { ...base, id: "event-3", userId: "student-2" },
  ]);
  const ids = async () => (await db.select().from(calendarEvents).orderBy(calendarEvents.id)).map((row) => row.id);

  // 학생은 다른 학생을 대상으로 지울 수 없다.
  await assert.rejects(calendarActions.deleteCalendarEvent("event-2", "student-2"));
  assert.deepEqual(await ids(), ["event-1", "event-2", "event-3"]);

  // 관리자는 대상 학생의 일정만 지운다(다른 학생 id로 남의 일정을 지울 수 없다).
  activeSession = createSession("admin-1", "admin");
  await calendarActions.deleteCalendarEvent("event-1", "student-2");
  assert.deepEqual(await ids(), ["event-1", "event-2", "event-3"], "일정 주인과 대상 학생이 다르면 지우지 않는다");
  await calendarActions.deleteCalendarEvent("event-2", "student-2");
  assert.deepEqual(await ids(), ["event-1", "event-3"]);
  await calendarActions.deleteCalendarEvent("event-3", "admin-1");
  assert.deepEqual(await ids(), ["event-1", "event-3"], "관리자 본인 id로는 학생 일정을 지우지 않는다");
});

test("일정 상세 수정 form은 고친 칸만 저장해 연 뒤에 옮긴 시간·바뀐 칸을 덮지 않는다", { concurrency: false }, async (context) => {
  const db = await setupDatabase(context, createSession("student-1", "student"));
  await seedProfile(db, "student-1");
  await db.insert(calendarEvents).values({
    id: "event-1",
    userId: "student-1",
    eventType: "PRACTICE",
    title: "Original",
    description: "메모",
    // 관리자가 옮긴 뒤의 시간(초 단위 포함). 학생 화면은 옮기기 전 값을 연 채로 남아 있다.
    startTime: new Date("2026-08-14T05:00:30.000Z"),
    endTime: new Date("2026-08-14T06:00:00.000Z"),
  });
  const opened = {
    "opened.title": "Original",
    "opened.eventType": "PRACTICE",
    "opened.startTime": "2026-08-13T10:00",
    "opened.endTime": "2026-08-13T11:00",
    "opened.description": "메모",
  };
  const form = (fields: Record<string, string>) => {
    const data = new FormData();
    for (const [key, value] of Object.entries(fields)) data.set(key, value);
    return data;
  };
  const row = async () => (await db.select().from(calendarEvents).where(eq(calendarEvents.id, "event-1")))[0];

  // 제목만 고쳤다: 옮긴 시간은 그대로 남고 돌려준 값도 저장된 값이다.
  const titled = await calendarActions.updateCalendarEventDetails({}, form({
    ...opened,
    eventId: "event-1",
    title: "Renamed",
    eventType: "PRACTICE",
    startTime: "2026-08-13T10:00",
    endTime: "2026-08-13T11:00",
    description: "메모",
  }));
  assert.equal(titled.error, undefined);
  assert.equal(titled.event?.startTime, "2026-08-14T05:00:30.000Z", "돌려준 일정은 옮긴 시간이다");
  assert.equal((await row())?.title, "Renamed");
  assert.equal((await row())?.startTime.toISOString(), "2026-08-14T05:00:30.000Z", "고치지 않은 시작 시간은 덮지 않는다");
  assert.equal((await row())?.endTime?.toISOString(), "2026-08-14T06:00:00.000Z");

  // 시작·종료는 한 묶음이다: 종료만 고쳐도 학생이 보던 시작과 함께 저장해, 옮긴 시작과 섞인 범위나 범위 오류가 생기지 않는다.
  const ended = await calendarActions.updateCalendarEventDetails({}, form({
    ...opened,
    "opened.title": "Renamed",
    eventId: "event-1",
    title: "Renamed",
    eventType: "PRACTICE",
    startTime: "2026-08-13T10:00",
    endTime: "2026-08-13T11:30",
    description: "메모",
  }));
  assert.equal(ended.error, undefined, "옮긴 시작(14일)과 합쳐 범위 오류를 내지 않는다");
  assert.equal((await row())?.startTime.toISOString(), "2026-08-13T01:00:00.000Z");
  assert.equal((await row())?.endTime?.toISOString(), "2026-08-13T02:30:00.000Z");

  // 다시 옮겨진 뒤 시작만 고쳤다: 학생이 보던 종료와 함께 저장해 누구도 고르지 않은 범위가 생기지 않는다.
  await db.update(calendarEvents).set({
    startTime: new Date("2026-08-14T05:00:00.000Z"),
    endTime: new Date("2026-08-14T07:00:00.000Z"),
  }).where(eq(calendarEvents.id, "event-1"));
  const started = await calendarActions.updateCalendarEventDetails({}, form({
    ...opened,
    "opened.title": "Renamed",
    "opened.endTime": "2026-08-13T11:30",
    eventId: "event-1",
    title: "Renamed",
    eventType: "PRACTICE",
    startTime: "2026-08-13T10:30",
    endTime: "2026-08-13T11:30",
    description: "메모",
  }));
  assert.equal(started.error, undefined);
  assert.equal((await row())?.startTime.toISOString(), "2026-08-13T01:30:00.000Z");
  assert.equal((await row())?.endTime?.toISOString(), "2026-08-13T02:30:00.000Z", "옮긴 종료(14일 16:00)와 섞지 않는다");
  await db.update(calendarEvents).set({
    startTime: new Date("2026-08-14T05:00:30.000Z"),
    endTime: new Date("2026-08-14T07:00:00.000Z"),
  }).where(eq(calendarEvents.id, "event-1"));

  // 아무 칸도 고치지 않았다: 쓰지 않고 저장된 값을 돌려준다.
  const unchanged = await calendarActions.updateCalendarEventDetails({}, form({
    ...opened,
    eventId: "event-1",
    title: "Original",
    eventType: "PRACTICE",
    startTime: "2026-08-13T10:00",
    endTime: "2026-08-13T11:00",
    description: "메모",
  }));
  assert.equal(unchanged.event?.title, "Renamed");
  assert.equal(unchanged.event?.endTime, "2026-08-14T07:00:00.000Z");
  assert.equal((await row())?.title, "Renamed");

  // 연 값을 보내지 않는 이전 화면은 보낸 값 전체를 저장한다.
  await calendarActions.updateCalendarEventDetails({}, form({
    eventId: "event-1",
    title: "Legacy",
    eventType: "GIG",
    startTime: "2026-08-15T19:00",
    endTime: "2026-08-15T21:00",
    description: "",
  }));
  const legacy = await row();
  assert.equal(legacy?.title, "Legacy");
  assert.equal(legacy?.startTime.toISOString(), "2026-08-15T10:00:00.000Z");
  assert.equal(legacy?.description, null);
});

test("일정을 읽은 뒤 저장 직전에 지워지면 저장했다고 하지 않는다", { concurrency: false }, async (context) => {
  const { db, setBeforeWrite } = await setupRacingDatabase(context, createSession("student-1", "student"), "calendar_events");
  await seedProfile(db, "student-1");
  await db.insert(calendarEvents).values({
    id: "event-1",
    userId: "student-1",
    eventType: "PRACTICE",
    title: "Original",
    startTime: new Date("2026-08-13T01:00:00.000Z"),
    endTime: new Date("2026-08-13T02:00:00.000Z"),
  });
  setBeforeWrite(async () => {
    await db.delete(calendarEvents).where(eq(calendarEvents.id, "event-1"));
  });
  const data = new FormData();
  for (const [key, value] of Object.entries({
    eventId: "event-1",
    title: "Renamed",
    eventType: "PRACTICE",
    startTime: "2026-08-13T10:00",
    endTime: "2026-08-13T11:00",
    description: "",
  })) data.set(key, value);

  assert.deepEqual(await calendarActions.updateCalendarEventDetails({}, data), { error: "일정을 찾을 수 없습니다." });
  assert.equal((await db.select().from(calendarEvents)).length, 0);
});

test("digging write는 student session과 소유 column/type을 요구하고 거부 시 DB가 불변이다", { concurrency: false }, async (context) => {
  const db = await setupDatabase(context, createSession("student-1", "student"));
  await seedProfile(db, "admin-1", "admin");
  await seedProfile(db, "student-1");
  await seedProfile(db, "student-2");
  await db.insert(diggingColumns).values([
    {
      id: "student-1-title",
      userId: "student-1",
      name: "트랙명",
      columnType: "text",
      sortOrder: 0,
    },
    {
      id: "student-2-rating",
      userId: "student-2",
      name: "별점",
      columnType: "rating",
      sortOrder: 0,
    },
  ]);
  await db.insert(diggingTracks).values({
    id: "track-1",
    userId: "student-1",
    values: JSON.stringify({ "student-1-title": "Original" }),
  });

  await assert.rejects(() =>
    diggingActions.createDiggingTrack({ values: { rogue: "value" } }),
  );
  await assert.rejects(() =>
    diggingActions.updateDiggingTrackValue(
      "track-1",
      "student-2-rating",
      5,
    ),
  );
  assert.equal(
    (await db.select({ value: count() }).from(diggingTracks))[0]?.value,
    1,
  );
  assert.equal(
    (await db.select().from(diggingTracks).where(eq(diggingTracks.id, "track-1")))[0]?.values,
    JSON.stringify({ "student-1-title": "Original" }),
  );

  activeSession = createSession("admin-1", "admin");
  await assert.rejects(() =>
    diggingActions.createDiggingTrack({ values: {} }),
    /학생만/u,
  );
  assert.equal(
    (await db.select({ value: count() }).from(diggingTracks))[0]?.value,
    1,
  );
});

test("디깅 컬럼을 지우면 내 트랙에 남은 그 컬럼 값만 함께 지우고, 기본 컬럼·남의 트랙·깨진 값은 그대로 둔다", { concurrency: false }, async (context) => {
  const db = await setupDatabase(context, createSession("student-1", "student"));
  await seedProfile(db, "student-1");
  await seedProfile(db, "student-2");
  await db.insert(diggingColumns).values([
    { id: "col-title", userId: "student-1", name: "트랙명", columnType: "text", sortOrder: 0, isDefault: true },
    { id: "col-memo", userId: "student-1", name: "메모", columnType: "textarea", sortOrder: 1 },
    { id: "col-other", userId: "student-2", name: "메모", columnType: "textarea", sortOrder: 0 },
  ]);
  await db.insert(diggingTracks).values([
    { id: "track-both", userId: "student-1", values: JSON.stringify({ "col-title": "A", "col-memo": "긴 메모" }) },
    { id: "track-title", userId: "student-1", values: JSON.stringify({ "col-title": "B" }) },
    { id: "track-broken", userId: "student-1", values: "{broken" },
    { id: "track-other", userId: "student-2", values: JSON.stringify({ "col-memo": "남의 값", "col-other": "C" }) },
  ]);
  const valuesOf = async (id: string) => (await db.select().from(diggingTracks).where(eq(diggingTracks.id, id)))[0]?.values;
  const columnIds = async () => (await db.select({ id: diggingColumns.id }).from(diggingColumns)).map((row) => row.id).sort();

  // 남의 컬럼과 기본 컬럼은 지워지지 않고, 그 값도 남는다.
  await diggingActions.deleteDiggingColumn("col-other");
  await diggingActions.deleteDiggingColumn("col-title");
  assert.deepEqual(await columnIds(), ["col-memo", "col-other", "col-title"]);
  assert.equal(await valuesOf("track-both"), JSON.stringify({ "col-title": "A", "col-memo": "긴 메모" }));
  assert.equal(await valuesOf("track-other"), JSON.stringify({ "col-memo": "남의 값", "col-other": "C" }));

  await diggingActions.deleteDiggingColumn("col-memo");
  assert.deepEqual(await columnIds(), ["col-other", "col-title"]);
  assert.deepEqual(JSON.parse((await valuesOf("track-both"))!), { "col-title": "A" }, "지운 컬럼의 값만 빠진다");
  assert.equal(await valuesOf("track-title"), JSON.stringify({ "col-title": "B" }));
  assert.equal(await valuesOf("track-broken"), "{broken", "깨진 값은 건드리지 않는다");
  assert.equal(await valuesOf("track-other"), JSON.stringify({ "col-memo": "남의 값", "col-other": "C" }), "같은 key라도 남의 트랙은 그대로다");

  // 없는 id와 따옴표가 든 id는 아무것도 바꾸지 않는다.
  await diggingActions.deleteDiggingColumn("missing");
  await diggingActions.deleteDiggingColumn('x"y');
  assert.deepEqual(await columnIds(), ["col-other", "col-title"]);
  assert.deepEqual(JSON.parse((await valuesOf("track-both"))!), { "col-title": "A" });
});

function taskForm(fields: Record<string, string | string[]>): FormData {
  const data = new FormData();
  for (const [key, value] of Object.entries(fields)) {
    for (const item of Array.isArray(value) ? value : [value]) data.append(key, item);
  }
  return data;
}

function shiftDayKey(key: string, days: number): string {
  return dayKeyFromNumber(dayNumberFromKey(key)! + days);
}

test("디깅 보드를 처음 여는 요청이 겹쳐도 기본 열은 한 벌만 생기고, 관리자가 먼저 열면 만들지 않는다", { concurrency: false }, async (context) => {
  const db = await setupDatabase(context, createSession("admin-1", "admin"));
  await seedProfile(db, "admin-1", "admin");
  await seedProfile(db, "student-1");
  await seedProfile(db, "student-2");

  assert.deepEqual(await diggingActions.getOrSeedColumns("student-1"), [], "관리자 조회는 학생 보드의 열을 대신 만들지 않는다");

  activeSession = createSession("student-1", "student");
  // 두 탭·RSC 요청이 동시에 "열이 없다"를 본 경우.
  const [first, second] = await Promise.all([
    diggingActions.getOrSeedColumns("student-1"),
    diggingActions.getOrSeedColumns("student-1"),
  ]);
  const expected = ["트랙명", "아티스트", "감상평", "선호도", "별점", "링크"];
  assert.deepEqual(first.map((column) => column.name), expected);
  assert.deepEqual(second.map((column) => column.name), expected);
  const stored = await db.select().from(diggingColumns).where(eq(diggingColumns.userId, "student-1")).orderBy(diggingColumns.sortOrder);
  assert.deepEqual(stored.map((column) => [column.name, column.columnType, column.isDefault]), [
    ["트랙명", "text", true],
    ["아티스트", "text", true],
    ["감상평", "textarea", true],
    ["선호도", "select", true],
    ["별점", "rating", true],
    ["링크", "link", true],
  ]);
  assert.equal(stored[3]?.options, JSON.stringify(["좋음", "보통", "별로"]));
  assert.ok(stored.every((column) => column.createdAt instanceof Date), "생성 시각이 남는다");
  assert.equal((await db.select().from(diggingColumns).where(eq(diggingColumns.userId, "student-2"))).length, 0);
});

test("관리자 과제는 대상 학생에게만 쓰이고 학생은 자기 과제에만 형식대로 제출·수정한다", { concurrency: false }, async (context) => {
  const db = await setupDatabase(context, createSession("admin-1", "admin"));
  await seedProfile(db, "admin-1", "admin");
  await seedProfile(db, "student-1");
  await seedProfile(db, "student-2");
  const link = "https://youtu.be/aqz-KE-bpKQ";

  await assert.rejects(
    assignmentTaskActions.createAssignmentTask("admin-1", {}, taskForm({ title: "x", submissionFormat: "MIX", operationId: crypto.randomUUID() })),
    /Student not found/u,
  );
  const operationId = crypto.randomUUID();
  const mixForm = () => taskForm({ title: "이번 주 믹스셋", description: "30분 <세트>", submissionFormat: "MIX", dueDate: "2026-11-02", dueTime: "21:00", operationId });
  const created = await assignmentTaskActions.createAssignmentTask("student-1", {}, mixForm());
  assert.equal(created.success, true);
  assert.equal((await assignmentTaskActions.createAssignmentTask("student-1", {}, mixForm())).id, created.id, "재전송은 같은 과제");
  const [stored] = await db.select().from(assignmentTasks);
  assert.equal(stored?.studentId, "student-1");
  assert.equal(stored?.descriptionHtml, "<p>30분 &lt;세트&gt;</p>");
  assert.equal(stored?.dueAt?.toISOString(), "2026-11-02T12:00:00.000Z");
  const taskId = created.id!;

  // 다른 학생 id로 고치거나 지우면 아무것도 바뀌지 않는다.
  const wrongUpdate = await assignmentTaskActions.updateAssignmentTask("student-2", taskId, {}, taskForm({ title: "바뀐 제목", submissionFormat: "MIX", version: "1" }));
  assert.ok(wrongUpdate.error);
  assert.equal((await assignmentTaskActions.deleteAssignmentTask("student-2", taskId)).success, false);
  assert.equal((await db.select().from(assignmentTasks).where(eq(assignmentTasks.id, taskId)))[0]?.title, "이번 주 믹스셋");

  activeSession = createSession("student-2", "student");
  assert.deepEqual(await assignmentTaskActions.getMyAssignmentTasks(), []);
  assert.ok((await assignmentTaskActions.submitAssignmentTask(taskId, {}, taskForm({ mediaUrl: link }))).error);
  assert.equal((await db.select().from(assignments)).length, 0);

  activeSession = createSession("student-1", "student");
  assert.equal((await assignmentTaskActions.getMyAssignmentTasks()).length, 1);
  assert.ok((await assignmentTaskActions.submitAssignmentTask(taskId, {}, taskForm({ text: "링크 없이 글만" }))).error, "MIX는 링크가 필요하다");
  const submitted = await assignmentTaskActions.submitAssignmentTask(taskId, {}, taskForm({ mediaUrl: link, text: "무시" }));
  assert.equal(submitted.success, true);
  assert.equal((await assignmentTaskActions.submitAssignmentTask(taskId, {}, taskForm({ mediaUrl: link }))).id, submitted.id, "같은 내용 재전송");
  assert.match((await assignmentTaskActions.submitAssignmentTask(taskId, {}, taskForm({ mediaUrl: "https://soundcloud.com/dj/other" }))).error ?? "", /이미 제출/u);
  const [submission] = await db.select().from(assignments);
  assert.equal(submission?.taskId, taskId);
  assert.equal(submission?.textHtml, null);
  // 늦게 냈으므로(마감 2026-11-02 이후) 상세에 늦은 제출이 보인다. 상태는 피드백 대기.
  const [mine] = await assignmentTaskActions.getMyAssignmentTasks();
  assert.equal(mine?.submission?.id, submitted.id);

  activeSession = createSession("student-2", "student");
  assert.ok((await assignmentTaskActions.updateMyTaskSubmission(submitted.id!, {}, taskForm({ mediaUrl: "https://soundcloud.com/dj/x" }))).error);
  activeSession = createSession("student-1", "student");
  assert.equal((await assignmentTaskActions.updateMyTaskSubmission(submitted.id!, {}, taskForm({ mediaUrl: "https://soundcloud.com/dj/fixed" }))).success, true);
  assert.equal((await db.select().from(assignments))[0]?.mediaUrl, "https://soundcloud.com/dj/fixed");

  // 제출이 있으면 형식은 바꿀 수 없고 제목·마감은 고칠 수 있다.
  activeSession = createSession("admin-1", "admin");
  assert.match((await assignmentTaskActions.updateAssignmentTask("student-1", taskId, {}, taskForm({ title: "고친 제목", submissionFormat: "TEXT", version: "1" }))).error ?? "", /형식/u);
  assert.equal((await assignmentTaskActions.updateAssignmentTask("student-1", taskId, {}, taskForm({ title: "고친 제목", submissionFormat: "MIX", version: "1" }))).success, true);
  assert.match((await assignmentTaskActions.updateAssignmentTask("student-1", taskId, {}, taskForm({ title: "옛 버전", submissionFormat: "MIX", version: "1" }))).error ?? "", /먼저 고쳤/u);
  // 두 화면이 같은 version으로 동시에 저장하면 진 쪽은 형식 문구가 아니라 "먼저 고쳤습니다"를 받는다.
  const raced = await Promise.all(["동시 A", "동시 B"].map((title) => (
    assignmentTaskActions.updateAssignmentTask("student-1", taskId, {}, taskForm({ title, submissionFormat: "MIX", version: "2" }))
  )));
  assert.equal(raced.filter((result) => result.success).length, 1);
  assert.match(raced.find((result) => !result.success)?.error ?? "", /먼저 고쳤/u);

  // 피드백이 달리면 학생은 제출을 고칠 수 없다.
  assert.equal((await feedbackActions.createFeedback(submitted.id!, {}, taskForm({ operationId: crypto.randomUUID(), timeMarker: "00:30", content: "좋아요" }))).success, true);
  activeSession = createSession("student-1", "student");
  assert.match((await assignmentTaskActions.updateMyTaskSubmission(submitted.id!, {}, taskForm({ mediaUrl: link }))).error ?? "", /피드백이 등록된/u);
  assert.equal((await db.select().from(assignments))[0]?.mediaUrl, "https://soundcloud.com/dj/fixed");

  // 글 과제: 글만 받고, 시점 없는 전체 피드백을 남긴다.
  activeSession = createSession("admin-1", "admin");
  const textTask = await assignmentTaskActions.createAssignmentTask("student-1", {}, taskForm({ title: "연습 일지", submissionFormat: "TEXT", operationId: crypto.randomUUID() }));
  activeSession = createSession("student-1", "student");
  assert.ok((await assignmentTaskActions.submitAssignmentTask(textTask.id!, {}, taskForm({ mediaUrl: link, text: " " }))).error);
  const textSubmission = await assignmentTaskActions.submitAssignmentTask(textTask.id!, {}, taskForm({ mediaUrl: link, text: "BPM 맞추기\n\n다음 주 질문" }));
  assert.equal(textSubmission.success, true);
  const [textRow] = await db.select().from(assignments).where(eq(assignments.id, textSubmission.id!));
  assert.equal(textRow?.mediaUrl, null);
  assert.equal(textRow?.textHtml, "<p>BPM 맞추기</p><p>다음 주 질문</p>");
  activeSession = createSession("admin-1", "admin");
  assert.ok((await feedbackActions.createFeedback(textSubmission.id!, {}, taskForm({ operationId: crypto.randomUUID(), timeMarker: "01:30", content: "시점" }))).error, "글 제출에는 시점 피드백을 받지 않는다");
  assert.equal((await feedbackActions.createFeedback(textSubmission.id!, {}, taskForm({ operationId: crypto.randomUUID(), timeMarker: "", content: "잘 정리했어요" }))).success, true);
  const [textFeedback] = await db.select().from(feedbacks).where(eq(feedbacks.assignmentId, textSubmission.id!));
  assert.equal(textFeedback?.timeMarker, null);
  const pending = await assignmentActions.getPendingFeedbackAssignments();
  assert.deepEqual(pending.map((row) => row.id), [], "피드백이 달린 제출은 업무함에서 빠진다");

  // 과제를 지워도 제출과 피드백은 자유 제출로 남는다.
  assert.equal((await assignmentTaskActions.deleteAssignmentTask("student-1", taskId)).success, true);
  const [orphan] = await db.select().from(assignments).where(eq(assignments.id, submitted.id!));
  assert.equal(orphan?.taskId, null);
  assert.equal((await db.select().from(feedbacks).where(eq(feedbacks.assignmentId, submitted.id!))).length, 1);
});

test("믹스셋 분석 과제는 MIX와 분석 표시로 저장하고, 학생은 자기 과제에만 분석을 내며 정기 회차도 양식을 물려받는다", { concurrency: false }, async (context) => {
  const { db, setBeforeWrite } = await setupRacingDatabase(context, createSession("admin-1", "admin"));
  await seedProfile(db, "admin-1", "admin");
  await seedProfile(db, "student-1");
  await seedProfile(db, "student-2");
  const link = "https://youtu.be/aqz-KE-bpKQ";
  const analysis = (entries: { at: string; memo: string }[], extra: Record<string, unknown> = {}) =>
    JSON.stringify({ rating: 4, recommended: false, oneLiner: "좋은 셋", entries, ...extra });

  const created = await assignmentTaskActions.createAssignmentTask("student-1", {}, taskForm({ title: "주간 믹스셋 분석", submissionFormat: "ANALYSIS", operationId: crypto.randomUUID() }));
  assert.equal(created.success, true);
  const [stored] = await db.select().from(assignmentTasks).where(eq(assignmentTasks.id, created.id!));
  assert.equal(stored?.submissionFormat, "MIX");
  assert.equal(stored?.analysisForm, true);

  activeSession = createSession("student-2", "student");
  assert.equal(await assignmentTaskActions.getMyAssignmentTask(created.id!), null, "다른 학생의 분석 과제는 열리지 않는다");
  assert.ok((await assignmentTaskActions.submitAssignmentTask(created.id!, {}, taskForm({ mediaUrl: link, analysis: analysis([]) }))).error);

  activeSession = createSession("student-1", "student");
  assert.equal((await assignmentTaskActions.getMyAssignmentTask(created.id!))?.submissionFormat, "ANALYSIS");
  assert.match((await assignmentTaskActions.submitAssignmentTask(created.id!, {}, taskForm({ mediaUrl: link }))).error ?? "", /읽지 못했습니다/u);
  assert.ok((await assignmentTaskActions.submitAssignmentTask(created.id!, {}, taskForm({ analysis: analysis([]) }))).error, "링크가 필요하다");
  const form = taskForm({ mediaUrl: link, text: "무시", analysis: analysis([{ at: "14:30", memo: "필터" }, { at: "0:40", memo: "거친 느낌" }, { at: "", memo: "덧붙임" }]) });
  const submitted = await assignmentTaskActions.submitAssignmentTask(created.id!, {}, form);
  assert.equal(submitted.success, true);
  assert.equal((await assignmentTaskActions.submitAssignmentTask(created.id!, {}, form)).id, submitted.id, "같은 분석 재전송");
  assert.match((await assignmentTaskActions.submitAssignmentTask(created.id!, {}, taskForm({ mediaUrl: link, analysis: analysis([], { rating: 2 }) }))).error ?? "", /이미 제출/u);
  const [row] = await db.select().from(assignments).where(eq(assignments.id, submitted.id!));
  assert.equal(row?.textHtml, null);
  assert.deepEqual(JSON.parse(row?.analysisJson ?? "null").entries, [
    { at: 40, memo: "거친 느낌" },
    { at: null, memo: "덧붙임" },
    { at: 870, memo: "필터" },
  ], "시점 없는 줄은 바로 앞 줄(0:40)과 함께 움직인다");
  assert.equal((await assignmentActions.getAssignmentById(submitted.id!))?.task?.submissionFormat, "ANALYSIS");

  assert.equal((await assignmentTaskActions.updateMyTaskSubmission(submitted.id!, {}, taskForm({ mediaUrl: link, analysis: analysis([{ at: "3:30", memo: "킥" }]) }))).success, true);
  assert.equal(JSON.parse((await db.select().from(assignments).where(eq(assignments.id, submitted.id!)))[0]?.analysisJson ?? "null").entries[0].at, 210);

  // 줄 피드백은 그 줄의 시점 피드백이다. 피드백이 달리면 분석을 고칠 수 없다.
  activeSession = createSession("admin-1", "admin");
  assert.equal((await feedbackActions.createFeedback(submitted.id!, {}, taskForm({ operationId: crypto.randomUUID(), timeMarker: "03:30", content: "롱 믹스" }))).success, true);
  assert.equal((await db.select().from(feedbacks).where(eq(feedbacks.assignmentId, submitted.id!)))[0]?.timeMarker, 210);
  activeSession = createSession("student-1", "student");
  assert.match((await assignmentTaskActions.updateMyTaskSubmission(submitted.id!, {}, taskForm({ mediaUrl: link, analysis: analysis([]) }))).error ?? "", /피드백이 등록된/u);

  // 과제를 지워 자유 제출로 남은 분석은 분석 형식 그대로 고치고, 링크만 바꾸는 자유 제출 수정은 받지 않는다.
  await db.insert(assignments).values({ id: "unlinked-analysis", studentId: "student-1", mediaUrl: link, analysisJson: row!.analysisJson });
  assert.equal((await assignmentTaskActions.getMyUnlinkedAnalysis("unlinked-analysis"))?.submission?.analysisJson, row!.analysisJson);
  assert.equal(await assignmentTaskActions.getMyUnlinkedAnalysis(submitted.id!), null);
  assert.ok((await assignmentActions.updateMyFreeSubmission("unlinked-analysis", {}, taskForm({ mediaUrl: "https://soundcloud.com/dj/x" }))).error);
  assert.equal((await assignmentTaskActions.updateMyTaskSubmission("unlinked-analysis", {}, taskForm({ mediaUrl: link, analysis: analysis([{ at: "1:00", memo: "고침" }]) }))).success, true);
  assert.match((await db.select().from(assignments).where(eq(assignments.id, "unlinked-analysis")))[0]?.analysisJson ?? "", /고침/u);

  // 읽은 뒤 관리자가 분석 양식을 끄면(MIX 링크 과제) 분석 제출을 저장하지 않는다.
  await db.insert(assignmentTasks).values({ id: "race-analysis", studentId: "student-1", title: "분석", submissionFormat: "MIX", analysisForm: true });
  setBeforeWrite(async () => {
    await db.update(assignmentTasks).set({ analysisForm: false }).where(eq(assignmentTasks.id, "race-analysis"));
  });
  assert.match((await assignmentTaskActions.submitAssignmentTask("race-analysis", {}, taskForm({ mediaUrl: link, analysis: analysis([]) }))).error ?? "", /과제가 바뀌었습니다/u);
  assert.equal((await db.select().from(assignments).where(eq(assignments.taskId, "race-analysis"))).length, 0);

  // 정기 과제: 회차는 규칙의 분석 양식을 물려받고, 규칙을 MIX로 바꾸면 마감 전·미제출 회차가 새 형식으로 다시 생긴다.
  activeSession = createSession("admin-1", "admin");
  const today = kstTodayKey(new Date());
  const ruleFields = { title: "매주 분석", startDate: today, intervalWeeks: "1", weekdays: ["0", "1", "2", "3", "4", "5", "6"], dueTime: "23:59" };
  const rule = await assignmentTaskActions.createAssignmentRecurrence("student-1", {}, taskForm({ ...ruleFields, submissionFormat: "ANALYSIS", operationId: crypto.randomUUID() }));
  assert.equal(rule.success, true);
  const ruleTasks = () => db.select().from(assignmentTasks).where(eq(assignmentTasks.recurrenceId, rule.id!));
  assert.ok((await ruleTasks()).length > 0);
  assert.ok((await ruleTasks()).every((task) => task.submissionFormat === "MIX" && task.analysisForm));
  const listed = await assignmentTaskActions.getAssignmentTasksForStudent("student-1");
  assert.equal(listed.recurrences.find((item) => item.id === rule.id)?.submissionFormat, "ANALYSIS");
  assert.equal((await assignmentTaskActions.updateAssignmentRecurrence("student-1", rule.id!, {}, taskForm({ ...ruleFields, submissionFormat: "MIX", version: "1" }))).success, true);
  assert.ok((await ruleTasks()).every((task) => !task.analysisForm), "마감 전 회차는 새 형식으로 다시 생긴다");
});

test("마감 없음: 한 번 과제는 마감을 비우고, 정기 과제는 회차 마감을 비운 채 만들며 마감을 켜고 끄면 열린 미제출 회차를 다시 만든다", { concurrency: false }, async (context) => {
  const db = await setupDatabase(context, createSession("admin-1", "admin"));
  await seedProfile(db, "admin-1", "admin");
  await seedProfile(db, "student-1");
  const today = kstTodayKey(new Date());

  // 한 번 과제: "마감 없음"을 고르면 칸에 남은 날짜가 있어도 마감을 비운다.
  const once = await assignmentTaskActions.createAssignmentTask("student-1", {}, taskForm({ title: "자유 연습", submissionFormat: "TEXT", dueDate: "2026-12-01", dueTime: "21:00", noDue: "1", operationId: crypto.randomUUID() }));
  assert.equal(once.success, true);
  assert.equal((await db.select().from(assignmentTasks).where(eq(assignmentTasks.id, once.id!)))[0]?.dueAt, null);

  // 정기 과제: 시각 칸 없이 noDue만 보내도 만들어지고(경계 23:59), 회차 마감은 비어 있다.
  const fields = { title: "매일 기록", submissionFormat: "TEXT", startDate: shiftDayKey(today, -2), intervalWeeks: "1", weekdays: ["0", "1", "2", "3", "4", "5", "6"] };
  const rule = await assignmentTaskActions.createAssignmentRecurrence("student-1", {}, taskForm({ ...fields, noDue: "1", operationId: crypto.randomUUID() }));
  assert.equal(rule.success, true);
  const [stored] = await db.select().from(assignmentRecurrences).where(eq(assignmentRecurrences.id, rule.id!));
  assert.equal(stored?.hasDue, false);
  assert.equal(stored?.dueTime, "23:59");
  const ruleTasks = () => db.select().from(assignmentTasks).where(eq(assignmentTasks.recurrenceId, rule.id!));
  const first = await ruleTasks();
  assert.ok(first.length > 0);
  assert.ok(first.every((task) => task.dueAt === null), "마감 없는 회차");
  const listed = await assignmentTaskActions.getAssignmentTasksForStudent("student-1");
  assert.equal(listed.recurrences.find((item) => item.id === rule.id)?.hasDue, false);

  // 새 규칙은 지금 이후의 회차(오늘·다음 회차)만 만든다. 학생이 오늘 회차를 낸다.
  assert.deepEqual(first.map((task) => task.occurrenceDate).sort(), [today, shiftDayKey(today, 1)]);
  activeSession = createSession("student-1", "student");
  const todayTask = first.find((task) => task.occurrenceDate === today)!;
  assert.equal((await assignmentTaskActions.submitAssignmentTask(todayTask.id, {}, taskForm({ text: "오늘 기록" }))).success, true);

  // 마감을 켜면 열린 미제출 회차가 마감 있는 회차로 다시 생기고, 제출한 회차는 그대로다.
  activeSession = createSession("admin-1", "admin");
  assert.equal((await assignmentTaskActions.updateAssignmentRecurrence("student-1", rule.id!, {}, taskForm({ ...fields, dueTime: "21:00", version: "1" }))).success, true);
  const second = await ruleTasks();
  const byDate = (date: string) => second.find((task) => task.occurrenceDate === date);
  assert.equal(byDate(today)?.dueAt, null, "제출한 회차는 남긴다");
  assert.equal(byDate(shiftDayKey(today, 1))?.dueAt?.getTime(), Date.parse(`${shiftDayKey(today, 1)}T12:00:00.000Z`), "다음 회차는 새 마감으로 다시 생긴다");

  // 다시 끄면 마감 있는 열린 회차가 마감 없는 회차로 다시 생긴다(같은 경계로 지우고 만든다).
  assert.equal((await assignmentTaskActions.updateAssignmentRecurrence("student-1", rule.id!, {}, taskForm({ ...fields, noDue: "1", version: "2" }))).success, true);
  const third = await ruleTasks();
  assert.equal(third.find((task) => task.occurrenceDate === shiftDayKey(today, 1))?.dueAt, null);
  assert.equal(third.length, second.length, "지우고 다시 만든 회차 수가 같다");
});

test("정기 과제 회차는 동시 조회에도 한 번만 생기고 수정·멈춤·삭제는 제출된 회차와 지난 회차를 보존한다", { concurrency: false }, async (context) => {
  const db = await setupDatabase(context, createSession("student-1", "student"));
  await seedProfile(db, "admin-1", "admin");
  await seedProfile(db, "student-1");
  await seedProfile(db, "student-2");
  const today = kstTodayKey(new Date());
  const tenDaysAgo = new Date(Date.now() - 10 * 86_400_000);
  await db.insert(assignmentRecurrences).values({
    id: "rule-1",
    studentId: "student-1",
    title: "매일 연습 기록",
    submissionFormat: "TEXT",
    startDate: shiftDayKey(today, -7),
    intervalWeeks: 1,
    weekdays: 127,
    dueTime: "21:00",
    createdById: "admin-1",
    createdAt: tenDaysAgo,
    updatedAt: tenDaysAgo,
  });
  const ruleTasks = () => db.select().from(assignmentTasks).where(eq(assignmentTasks.recurrenceId, "rule-1"));
  const expectedDates = Array.from({ length: 9 }, (_, index) => shiftDayKey(today, index - 7));

  await Promise.all([assignmentTaskActions.getMyAssignmentTasks(), assignmentTaskActions.getMyAssignmentTasks()]);
  await assignmentTaskActions.getMyAssignmentTasks();
  activeSession = createSession("admin-1", "admin");
  await assignmentTaskActions.getAssignmentTasksForStudent("student-1");
  const generated = await ruleTasks();
  assert.deepEqual(generated.map((task) => task.occurrenceDate).sort(), expectedDates, "오늘까지 + 다음 회차 하나, 날짜마다 한 행");
  assert.equal((await db.select({ value: count() }).from(assignmentTasks))[0]?.value, 9);
  assert.equal(generated.find((task) => task.occurrenceDate === today)?.dueAt?.getTime(), Date.parse(`${today}T12:00:00.000Z`));

  activeSession = createSession("student-2", "student");
  assert.deepEqual(await assignmentTaskActions.getMyAssignmentTasks(), [], "다른 학생은 회차를 보지 않는다");

  // 지난 회차 하나와 다음 회차(내일)에 제출한다.
  activeSession = createSession("student-1", "student");
  const byDate = (date: string) => generated.find((task) => task.occurrenceDate === date)!.id;
  const tomorrow = shiftDayKey(today, 1);
  assert.equal((await assignmentTaskActions.submitAssignmentTask(byDate(shiftDayKey(today, -3)), {}, taskForm({ text: "지난 회차" }))).success, true);
  assert.equal((await assignmentTaskActions.submitAssignmentTask(byDate(tomorrow), {}, taskForm({ text: "미리 낸 회차" }))).success, true);

  const ruleForm = (version: string, overrides: Record<string, string | string[]> = {}) => taskForm({
    title: "바뀐 연습 기록",
    submissionFormat: "TEXT",
    startDate: shiftDayKey(today, -7),
    intervalWeeks: "1",
    weekdays: ["0", "1", "2", "3", "4", "5", "6"],
    dueTime: "21:00",
    version,
    ...overrides,
  });

  activeSession = createSession("admin-1", "admin");
  // 다른 학생 범위로는 규칙을 바꾸거나 멈추거나 지우지 못한다.
  assert.ok((await assignmentTaskActions.updateAssignmentRecurrence("student-2", "rule-1", {}, ruleForm("1"))).error);
  assert.equal((await assignmentTaskActions.setAssignmentRecurrencePaused("student-2", "rule-1", true, 1)).success, false);
  assert.equal((await assignmentTaskActions.deleteAssignmentRecurrence("student-2", "rule-1")).success, false);
  assert.equal((await db.select().from(assignmentRecurrences))[0]?.version, 1);

  const now = Date.now();
  const isOpenUnsubmitted = async (task: typeof generated[number]) =>
    (task.dueAt?.getTime() ?? 0) > now
    && (await db.select().from(assignments).where(eq(assignments.taskId, task.id))).length === 0;

  assert.equal((await assignmentTaskActions.updateAssignmentRecurrence("student-1", "rule-1", {}, ruleForm("1"))).success, true);
  assert.match((await assignmentTaskActions.updateAssignmentRecurrence("student-1", "rule-1", {}, ruleForm("1"))).error ?? "", /먼저 바꿨/u);
  const afterEdit = await ruleTasks();
  for (const task of afterEdit) {
    const expected = (await isOpenUnsubmitted(task)) ? "바뀐 연습 기록" : "매일 연습 기록";
    assert.equal(task.title, expected, `${task.occurrenceDate} 제목`);
  }
  assert.equal(afterEdit.length, 9, "지난 회차는 남고 마감 전 미제출 회차만 다시 만든다");

  // 멈추면 마감 전·미제출 회차만 지우고 다시 만들지 않는다.
  assert.equal((await assignmentTaskActions.setAssignmentRecurrencePaused("student-1", "rule-1", true, 2)).success, true);
  await assignmentTaskActions.getAssignmentTasksForStudent("student-1");
  const paused = await ruleTasks();
  assert.equal(paused.some((task) => task.occurrenceDate === tomorrow), true, "제출된 다음 회차는 남는다");
  for (const task of paused) assert.equal(await isOpenUnsubmitted(task), false);
  assert.equal(paused.filter((task) => task.occurrenceDate! < today).length, 7, "지난 회차는 그대로");

  // 다시 시작하면 지금부터의 회차를 만든다(멈춘 동안 지난 날짜는 만들지 않는다).
  assert.equal((await assignmentTaskActions.setAssignmentRecurrencePaused("student-1", "rule-1", false, 3)).success, true);
  const resumed = await ruleTasks();
  assert.ok(resumed.some((task) => task.occurrenceDate === shiftDayKey(today, 2)) || resumed.some((task) => task.occurrenceDate === tomorrow));

  // 삭제: 마감 전·미제출 회차는 지우고 나머지는 일반 과제로 남긴다.
  assert.equal((await assignmentTaskActions.deleteAssignmentRecurrence("student-1", "rule-1")).success, true);
  assert.equal((await db.select().from(assignmentRecurrences)).length, 0);
  const remaining = await db.select().from(assignmentTasks);
  assert.ok(remaining.every((task) => task.recurrenceId === null));
  assert.equal(remaining.some((task) => task.occurrenceDate === tomorrow), true);
  assert.equal(remaining.some((task) => task.occurrenceDate === shiftDayKey(today, -3)), true);
  for (const task of remaining) assert.equal(await isOpenUnsubmitted(task), false);
  assert.equal((await db.select().from(assignments)).length, 2);
});


/**
 * 학생 요청이 대상을 읽은 뒤 쓰기 직전에 다른 변경이 끼어드는 상황을 재현한다.
 * `table`(기본 assignments)의 INSERT·UPDATE statement가 실행되기 직전에 한 번 `beforeWrite`를 실행한다.
 */
async function setupRacingDatabase(context: TestContext, session: AuthSession, table = "assignments") {
  const isolated = await createIsolatedPortalD1();
  let beforeWrite: (() => Promise<void>) | null = null;
  let maxBind = { count: 0, query: "" };
  const binding = isolated.binding;
  type Prepared = ReturnType<typeof binding.prepare>;
  const originals = new WeakMap<object, Prepared>();
  const wrap = (prepared: Prepared, query: string): Prepared => {
    const racingWrite = new RegExp(`^\\s*(?:insert into|update) "?${table}"?\\s`, "iu").test(query);
    const wrapper = new Proxy(prepared, {
      get(inner, key) {
        const value = Reflect.get(inner, key);
        if (key === "bind") {
          return (...args: unknown[]) => {
            if (args.length > maxBind.count) maxBind = { count: args.length, query };
            return wrap(value.apply(inner, args), query);
          };
        }
        if (racingWrite && (key === "all" || key === "run" || key === "raw" || key === "first")) {
          return async (...args: unknown[]) => {
            const hook = beforeWrite;
            beforeWrite = null;
            if (hook) await hook();
            return value.apply(inner, args);
          };
        }
        return typeof value === "function" ? value.bind(inner) : value;
      },
    });
    originals.set(wrapper, prepared);
    return wrapper;
  };
  const racing = new Proxy(binding, {
    get(target, prop) {
      if (prop === "prepare") return (query: string) => wrap(target.prepare(query), query);
      if (prop === "batch") {
        return (statements: Prepared[]) => target.batch(statements.map((statement) => originals.get(statement) ?? statement));
      }
      const value = Reflect.get(target, prop);
      return typeof value === "function" ? value.bind(target) : value;
    },
  }) as AnyD1Database;
  activeDb = drizzle(racing, { schema: portalSchema }) as unknown as PortalTestDb;
  activeSession = session;
  context.after(async () => {
    activeDb = null;
    await isolated.dispose();
  });
  return {
    db: isolated.db,
    setBeforeWrite: (hook: () => Promise<void>) => { beforeWrite = hook; },
    /** action이 실행한 statement 중 가장 많은 bind 수(D1 제한은 100). */
    maxBind: () => maxBind,
  };
}

test("session gate는 같은 호출의 JWT 갱신이 확인한 profile을 다시 읽지 않고, 확인이 없거나 대상이 다르면 DB로 판정한다", { concurrency: false }, async (context) => {
  const db = await setupDatabase(context, createSession("student-1", "student"));
  context.after(() => { authRefresh = null; });
  const guard = await import("@/lib/auth-guard");
  const { rememberVerifiedSessionProfile } = await import("@/lib/verified-session-profile");
  const verified = { id: "student-1", email: "current@example.com", displayName: "현재 이름", nickname: "Orbit", role: "student" as const };

  // DB에 profile이 없으므로, 통과한다면 갱신이 넘긴 profile을 쓴 것이다(다시 읽지 않았다).
  authRefresh = () => rememberVerifiedSessionProfile(verified);
  // session(token)의 role·이름이 오래돼도 확인한 profile이 권한 원본이다.
  activeSession = { ...createSession("student-1", "admin"), user: { ...createSession("student-1", "admin").user, name: "옛 이름" } };
  const session = await guard.requireAuth();
  assert.equal(session.user.nickname, "Orbit");
  assert.deepEqual(
    { id: session.user.id, role: session.user.role, name: session.user.name, email: session.user.email },
    { id: "student-1", role: "student", name: "현재 이름", email: "current@example.com" },
  );
  await assert.rejects(guard.requireAdmin(), /Admin only/u);

  // 다른 계정의 profile이 남아 있어도 session의 대상과 다르면 쓰지 않고 DB로 판정한다.
  authRefresh = () => rememberVerifiedSessionProfile({ ...verified, id: "student-2" });
  await assert.rejects(guard.requireAuth(), /Unauthorized/u);

  // 앞선 호출이 남긴 값은 다음 호출로 넘어가지 않는다.
  authRefresh = null;
  await assert.rejects(guard.requireAuth(), /Unauthorized/u);

  // 갱신이 넘긴 값이 없으면 전처럼 DB의 profile로 판정한다.
  await seedProfile(db, "student-1");
  assert.equal((await guard.requireAuth()).user.email, "student-1@example.com");
});

test("정기 과제 회차 생성은 계획한 날짜 범위의 회차만 읽고도 이미 있는 회차를 다시 만들지 않는다", { concurrency: false }, async (context) => {
  const isolated = await createIsolatedPortalD1();
  context.after(() => isolated.dispose());
  const queries: string[] = [];
  const spied = new Proxy(isolated.binding, {
    get(target, prop) {
      if (prop === "prepare") return (query: string) => { queries.push(query); return target.prepare(query); };
      const value = Reflect.get(target, prop);
      return typeof value === "function" ? value.bind(target) : value;
    },
  }) as AnyD1Database;
  const db = drizzle(spied, { schema: portalSchema }) as unknown as PortalTestDb;
  const { ensureRecurringAssignmentTasks } = await import("@/lib/assignment-task-generation");
  const { RECURRENCE_GENERATION_CAP } = await import("@/lib/assignment-recurrence");
  const dbContext = { kind: "d1", db } as unknown as Parameters<typeof ensureRecurringAssignmentTasks>[0];
  await seedProfile(db, "admin-1", "admin");
  await seedProfile(db, "student-1");
  const now = new Date();
  const today = kstTodayKey(now);
  const longAgo = new Date(now.getTime() - 200 * 86_400_000);
  // 200일 전부터 매일 이어진 규칙: 계획은 최근 RECURRENCE_GENERATION_CAP개(오늘 + 다음 회차 포함)뿐이다.
  await db.insert(assignmentRecurrences).values({
    id: "rule-long", studentId: "student-1", title: "매일 기록", submissionFormat: "TEXT",
    startDate: shiftDayKey(today, -200), intervalWeeks: 1, weekdays: 127, dueTime: "21:00",
    createdById: "admin-1", createdAt: longAgo, updatedAt: longAgo,
  });
  const earliestPlanned = shiftDayKey(today, 2 - RECURRENCE_GENERATION_CAP);
  const seeded = [shiftDayKey(today, -150), shiftDayKey(today, -100), earliestPlanned, shiftDayKey(today, -3)];
  await db.insert(assignmentTasks).values(seeded.map((occurrenceDate, index) => ({
    id: `seeded-${index}`, studentId: "student-1", recurrenceId: "rule-long", occurrenceDate, title: "매일 기록", submissionFormat: "TEXT" as const,
  })));

  queries.length = 0;
  assert.equal(await ensureRecurringAssignmentTasks(dbContext, "student-1", now), RECURRENCE_GENERATION_CAP - 2, "범위 안에 이미 있는 두 회차(경계 날짜 포함)는 건너뛴다");
  const taskRead = queries.find((query) => /^select\b/iu.test(query) && query.includes("assignment_tasks"));
  assert.match(taskRead ?? "", /"occurrence_date" >= \?/u, "지난 회차 전체가 아니라 계획한 가장 이른 날짜부터 읽는다");
  assert.equal(await ensureRecurringAssignmentTasks(dbContext, "student-1", now), 0, "다시 불러도 새로 만들 회차가 없다");
  const rows = await db.select({ occurrenceDate: assignmentTasks.occurrenceDate }).from(assignmentTasks).where(eq(assignmentTasks.recurrenceId, "rule-long"));
  assert.equal(rows.length, RECURRENCE_GENERATION_CAP + 2);
  assert.equal(new Set(rows.map((row) => row.occurrenceDate)).size, rows.length);

  // 계획이 없으면(모두 멈춤) 회차를 읽지도 않는다.
  await db.update(assignmentRecurrences).set({ pausedAt: now }).where(eq(assignmentRecurrences.id, "rule-long"));
  assert.equal(await ensureRecurringAssignmentTasks(dbContext, "student-1", now), 0);
});

test("새 학생 만들기는 같은 이메일을 동시에 만들어도 오류 대신 중복 안내를 돌려준다", { concurrency: false }, async (context) => {
  const { db, setBeforeWrite } = await setupRacingDatabase(context, createSession("admin-1", "admin"), "profiles");
  await seedProfile(db, "admin-1", "admin");
  // 이 요청이 중복 확인을 지난 뒤 쓰기 직전에, 다른 요청이 같은 이메일로 먼저 만든다.
  setBeforeWrite(async () => {
    await db.insert(profiles).values({ id: "raced-student", email: "race@example.com", displayName: "먼저 만든 학생", role: "student" });
  });
  const formData = new FormData();
  formData.set("displayName", "나중 요청");
  formData.set("email", "Race@Example.com");
  const result = await studentActions.createStudent({}, formData);
  assert.deepEqual(result, { error: "이미 존재하는 이메일입니다." });
  const stored = await db.select({ id: profiles.id }).from(profiles).where(eq(profiles.email, "race@example.com"));
  assert.deepEqual(stored, [{ id: "raced-student" }]);
});

test("디깅 열 추가는 동시에 추가해도 상한을 넘지 않고 순서를 맨 뒤로 매긴다", { concurrency: false }, async (context) => {
  const { db, setBeforeWrite } = await setupRacingDatabase(context, createSession("student-1", "student"), "digging_columns");
  await seedProfile(db, "student-1");
  await seedProfile(db, "student-2");
  const { DIGGING_COLUMNS_MAX_COUNT } = await import("@/lib/digging-contract");
  const columnsOf = (userId: string) => db.select().from(diggingColumns).where(eq(diggingColumns.userId, userId)).orderBy(diggingColumns.sortOrder);

  await db.insert(diggingColumns).values([
    { id: "mine-0", userId: "student-1", name: "트랙명", columnType: "text", sortOrder: 0 },
    { id: "mine-1", userId: "student-1", name: "BPM", columnType: "number", sortOrder: 7 },
    // 다른 학생의 열은 개수·순서 계산에 들지 않는다.
    { id: "other-0", userId: "student-2", name: "남의 열", columnType: "text", sortOrder: 40 },
  ]);
  await diggingActions.addDiggingColumn({ name: "장르", columnType: "select", options: ["House", "Techno"] });
  const added = (await columnsOf("student-1")).at(-1)!;
  assert.deepEqual(
    { name: added.name, columnType: added.columnType, options: added.options, sortOrder: added.sortOrder, isDefault: added.isDefault },
    { name: "장르", columnType: "select", options: JSON.stringify(["House", "Techno"]), sortOrder: 8, isDefault: false },
  );
  assert.ok(added.createdAt instanceof Date);

  // 상한 하나 전까지 채운 뒤, 이 요청이 쓰기 직전에 다른 탭이 마지막 자리를 채운다.
  const fill = DIGGING_COLUMNS_MAX_COUNT - 1 - (await columnsOf("student-1")).length;
  for (let index = 0; index < fill; index += 1) {
    await db.insert(diggingColumns).values({ id: `fill-${index}`, userId: "student-1", name: `열 ${index}`, columnType: "text", sortOrder: 100 + index });
  }
  setBeforeWrite(async () => {
    await db.insert(diggingColumns).values({ id: "raced-column", userId: "student-1", name: "다른 탭의 열", columnType: "text", sortOrder: 900 });
  });
  await assert.rejects(
    diggingActions.addDiggingColumn({ name: "넘치는 열", columnType: "text" }),
    new RegExp(`최대 ${DIGGING_COLUMNS_MAX_COUNT}개`, "u"),
  );
  assert.equal((await columnsOf("student-1")).length, DIGGING_COLUMNS_MAX_COUNT);
  assert.equal((await columnsOf("student-2")).length, 1);
});

test("디깅 칸 저장은 읽은 뒤 다른 탭이 같은 트랙의 다른 칸을 고쳐도 그 값을 지우지 않는다", { concurrency: false }, async (context) => {
  const { db, setBeforeWrite } = await setupRacingDatabase(context, createSession("student-1", "student"), "digging_tracks");
  await seedProfile(db, "student-1");
  await db.insert(diggingColumns).values([
    { id: "col-title", userId: "student-1", name: "트랙명", columnType: "text", sortOrder: 0 },
    { id: "col-memo", userId: "student-1", name: "감상평", columnType: "text", sortOrder: 1 },
  ]);
  await db.insert(diggingTracks).values({ id: "track-race", userId: "student-1", values: JSON.stringify({ "col-title": "Original" }) });
  const stored = async () => JSON.parse((await db.select().from(diggingTracks).where(eq(diggingTracks.id, "track-race")))[0]!.values) as Record<string, unknown>;

  // 이 요청이 트랙을 읽은 뒤 쓰기 직전에, 다른 탭이 감상평 칸을 저장한다.
  setBeforeWrite(async () => {
    await db.update(diggingTracks).set({ values: JSON.stringify({ "col-title": "Original", "col-memo": "다른 탭의 감상평" }) }).where(eq(diggingTracks.id, "track-race"));
  });
  await diggingActions.updateDiggingTrackValue("track-race", "col-title", "고친 제목");
  assert.deepEqual(await stored(), { "col-title": "고친 제목", "col-memo": "다른 탭의 감상평" });

  // 끼어든 변경이 없으면 한 번에 저장한다.
  await diggingActions.updateDiggingTrackValue("track-race", "col-memo", "이 탭의 감상평");
  assert.deepEqual(await stored(), { "col-title": "고친 제목", "col-memo": "이 탭의 감상평" });
});

test("디깅 칸 저장은 읽은 뒤 다른 탭이 그 컬럼을 지우면 지운 컬럼의 값을 되살리지 않는다", { concurrency: false }, async (context) => {
  const { db, setBeforeWrite } = await setupRacingDatabase(context, createSession("student-1", "student"), "digging_tracks");
  await seedProfile(db, "student-1");
  await db.insert(diggingColumns).values([
    { id: "col-title", userId: "student-1", name: "트랙명", columnType: "text", sortOrder: 0 },
    { id: "col-memo", userId: "student-1", name: "감상평", columnType: "text", sortOrder: 1 },
    { id: "col-mood", userId: "student-1", name: "분위기", columnType: "text", sortOrder: 2 },
  ]);
  await db.insert(diggingTracks).values({ id: "track-race", userId: "student-1", values: JSON.stringify({ "col-title": "Original", "col-memo": "지워질 감상평" }) });
  const stored = async () => JSON.parse((await db.select().from(diggingTracks).where(eq(diggingTracks.id, "track-race")))[0]!.values) as Record<string, unknown>;
  const columnIds = async () => (await db.select({ id: diggingColumns.id }).from(diggingColumns).orderBy(diggingColumns.sortOrder)).map((row) => row.id);

  // 이 요청이 트랙과 컬럼을 읽은 뒤 쓰기 직전에, 다른 탭이 그 컬럼을 지운다(값도 함께 지워져 읽은 값과 달라진다).
  setBeforeWrite(async () => { await diggingActions.deleteDiggingColumn("col-memo"); });
  await assert.rejects(diggingActions.updateDiggingTrackValue("track-race", "col-memo", "되살아나면 안 되는 값"), /트랙 또는 컬럼을 찾을 수 없습니다/u);
  assert.deepEqual(await stored(), { "col-title": "Original" });
  assert.deepEqual(await columnIds(), ["col-title", "col-mood"]);

  // 그 컬럼의 값이 아직 없던 트랙은 삭제가 값을 바꾸지 않아 읽은 값이 그대로다. 그래도 지운 컬럼의 값을 새로 쓰지 않는다.
  setBeforeWrite(async () => { await diggingActions.deleteDiggingColumn("col-mood"); });
  await assert.rejects(diggingActions.updateDiggingTrackValue("track-race", "col-mood", "새로 쓰면 안 되는 값"), /트랙 또는 컬럼을 찾을 수 없습니다/u);
  assert.deepEqual(await stored(), { "col-title": "Original" });
  assert.deepEqual(await columnIds(), ["col-title"]);

  // 남아 있는 컬럼은 그대로 저장된다.
  await diggingActions.updateDiggingTrackValue("track-race", "col-title", "고친 제목");
  assert.deepEqual(await stored(), { "col-title": "고친 제목" });
});

test("학생 제출·수정은 읽은 뒤 관리자가 형식을 바꾸면 저장하지 않고 과제가 바뀌었다고 알린다", { concurrency: false }, async (context) => {
  const { db, setBeforeWrite } = await setupRacingDatabase(context, createSession("student-1", "student"));
  await seedProfile(db, "admin-1", "admin");
  await seedProfile(db, "student-1");
  await db.insert(assignmentTasks).values([
    { id: "race-task", studentId: "student-1", title: "믹스셋", submissionFormat: "MIX" },
    { id: "edit-task", studentId: "student-1", title: "믹스셋 2", submissionFormat: "MIX" },
  ]);
  const link = "https://youtu.be/aqz-KE-bpKQ";
  const switchToText = (taskId: string) => async () => {
    await db.update(assignmentTasks).set({ submissionFormat: "TEXT" }).where(eq(assignmentTasks.id, taskId));
  };

  setBeforeWrite(switchToText("race-task"));
  const raced = await assignmentTaskActions.submitAssignmentTask("race-task", {}, taskForm({ mediaUrl: link }));
  assert.match(raced.error ?? "", /과제가 바뀌었습니다/u);
  assert.equal((await db.select().from(assignments)).length, 0, "잘못된 형식 제출을 저장하지 않는다");
  // 바뀐 형식으로는 정상 제출된다.
  assert.equal((await assignmentTaskActions.submitAssignmentTask("race-task", {}, taskForm({ text: "글로 냅니다" }))).success, true);

  const submitted = await assignmentTaskActions.submitAssignmentTask("edit-task", {}, taskForm({ mediaUrl: link }));
  assert.equal(submitted.success, true);
  setBeforeWrite(switchToText("edit-task"));
  const editRace = await assignmentTaskActions.updateMyTaskSubmission(submitted.id!, {}, taskForm({ mediaUrl: "https://soundcloud.com/dj/fixed" }));
  assert.match(editRace.error ?? "", /과제가 바뀌었습니다/u);
  assert.equal((await db.select().from(assignments).where(eq(assignments.id, submitted.id!)))[0]?.mediaUrl, link);
});

test("과제를 연 뒤 제출 형식이 바뀌면 옛 화면의 제출을 받지 않아 쓴 글이 빠진 채 저장되지 않는다", { concurrency: false }, async (context) => {
  const db = await setupDatabase(context, createSession("student-1", "student"));
  await seedProfile(db, "admin-1", "admin");
  await seedProfile(db, "student-1");
  await db.insert(assignmentTasks).values({ id: "opened-task", studentId: "student-1", title: "믹스셋과 글", submissionFormat: "BOTH" });
  const opened = taskBasis((await assignmentTaskActions.getMyAssignmentTask("opened-task"))!);
  activeSession = createSession("admin-1", "admin");
  assert.equal((await assignmentTaskActions.updateAssignmentTask("student-1", "opened-task", {}, taskForm({ title: "믹스셋", submissionFormat: "MIX", version: "1" }))).success, true);
  activeSession = createSession("student-1", "student");
  const written = { mediaUrl: "https://youtu.be/aqz-KE-bpKQ", text: "길게 쓴 글" };
  assert.equal((await assignmentTaskActions.submitAssignmentTask("opened-task", {}, taskForm({ ...written, taskBasis: opened }))).changed, true);
  assert.equal((await db.select().from(assignments)).length, 0);
  const reopened = taskBasis((await assignmentTaskActions.getMyAssignmentTask("opened-task"))!);
  assert.equal((await assignmentTaskActions.submitAssignmentTask("opened-task", {}, taskForm({ ...written, taskBasis: reopened }))).success, true);
});

test("제출을 연 뒤 내용이 바뀌면 학생의 다른 기기 수정과 관리자의 피드백·확인함을 받지 않는다", { concurrency: false }, async (context) => {
  const { db, setBeforeWrite } = await setupRacingDatabase(context, createSession("student-1", "student"), "feedbacks");
  await seedProfile(db, "admin-1", "admin");
  await seedProfile(db, "student-1");
  await db.insert(assignmentTasks).values({ id: "text-task", studentId: "student-1", title: "글", submissionFormat: "TEXT" });
  const link = "https://youtu.be/aqz-KE-bpKQ";
  const first = { mediaUrl: link, textHtml: "<p>처음 글</p>", analysisJson: null };
  await db.insert(assignments).values([
    { id: "free", studentId: "student-1", ...first },
    { id: "task-sub", studentId: "student-1", taskId: "text-task", textHtml: "<p>처음 글</p>" },
  ]);
  const read = async (id: string) => (await db.select().from(assignments).where(eq(assignments.id, id)))[0]!;
  const opened = { free: submissionBasis(await read("free")), "task-sub": submissionBasis(await read("task-sub")) };
  const save = (id: keyof typeof opened, text: string, mediaUrl = link) => {
    const data = taskForm({ mediaUrl, text, submissionBasis: opened[id] });
    return id === "free" ? assignmentActions.updateMyFreeSubmission(id, {}, data) : assignmentTaskActions.updateMyTaskSubmission(id, {}, data);
  };
  for (const id of ["free", "task-sub"] as const) {
    assert.equal((await save(id, "기기 A의 글")).success, true);
    assert.equal((await save(id, "기기 A의 글")).success, true, "응답을 못 받은 같은 저장은 성공이다");
    assert.equal((await save(id, "처음 글", "https://soundcloud.com/dj/b")).changed, true);
    assert.equal((await read(id)).textHtml, "<p>기기 A의 글</p>");
  }

  activeSession = createSession("admin-1", "admin");
  const feedback = (basis: string) => feedbackActions.createFeedback("free", {}, taskForm({ operationId: crypto.randomUUID(), timeMarker: "01:30", content: "처음 믹스의 1분 30초", submissionBasis: basis }));
  assert.equal((await feedback(opened.free)).changed, true);
  assert.equal((await assignmentReviewActions.setAssignmentReviewed("free", true, opened.free)).success, false);
  // 확인한 뒤 쓰기 직전에 학생이 고쳐도 새 제출에 붙지 않는다.
  setBeforeWrite(async () => { await db.update(assignments).set({ mediaUrl: "https://soundcloud.com/dj/c" }).where(eq(assignments.id, "free")); });
  assert.equal((await feedback(submissionBasis(await read("free")))).changed, true);
  assert.equal((await db.select().from(feedbacks)).length, 0);
  assert.equal((await read("free")).reviewedAt, null);

  const pending = (await assignmentActions.getPendingFeedbackAssignments()).find((row) => row.id === "free")!;
  assert.equal((await assignmentReviewActions.setAssignmentReviewed("free", true, pending.submissionBasis)).success, true);
  assert.equal((await feedback(submissionBasis(await read("free")))).success, true);
});

test("같은 operationId 재전송은 정규화한 생성 내용이 모두 같을 때만 성공한다", { concurrency: false }, async (context) => {
  const db = await setupDatabase(context, createSession("admin-1", "admin"));
  await seedProfile(db, "admin-1", "admin");
  await seedProfile(db, "student-1");
  const operationId = crypto.randomUUID();
  const base = { title: "믹스셋", description: "설명", submissionFormat: "MIX", dueDate: "2026-11-02", dueTime: "21:00", operationId };
  assert.equal((await assignmentTaskActions.createAssignmentTask("student-1", {}, taskForm(base))).success, true);
  assert.equal((await assignmentTaskActions.createAssignmentTask("student-1", {}, taskForm({ ...base, title: " 믹스셋 " }))).success, true, "공백만 다른 재전송은 같은 내용");
  const taskChanges: Record<string, string>[] = [{ description: "다른 설명" }, { submissionFormat: "TEXT" }, { dueTime: "22:00" }, { dueDate: "", dueTime: "" }];
  for (const change of taskChanges) {
    assert.ok((await assignmentTaskActions.createAssignmentTask("student-1", {}, taskForm({ ...base, ...change }))).error, JSON.stringify(change));
  }
  assert.equal((await db.select().from(assignmentTasks)).length, 1);
  assert.equal((await db.select().from(assignmentTasks))[0]?.descriptionHtml, "<p>설명</p>");

  const ruleOperation = crypto.randomUUID();
  const rule = {
    title: "정기", submissionFormat: "TEXT", startDate: "2026-11-02", intervalWeeks: "1",
    weekdays: ["1", "3"], dueTime: "21:00", operationId: ruleOperation,
  };
  assert.equal((await assignmentTaskActions.createAssignmentRecurrence("student-1", {}, taskForm(rule))).success, true);
  assert.equal((await assignmentTaskActions.createAssignmentRecurrence("student-1", {}, taskForm(rule))).success, true);
  const ruleChanges: Record<string, string | string[]>[] = [{ weekdays: ["1"] }, { intervalWeeks: "2" }, { startDate: "2026-11-03" }, { dueTime: "20:00" }, { endDate: "2026-12-31" }, { maxOccurrences: "4" }, { description: "추가" }];
  for (const change of ruleChanges) {
    assert.ok((await assignmentTaskActions.createAssignmentRecurrence("student-1", {}, taskForm({ ...rule, ...change }))).error, JSON.stringify(change));
  }
  assert.equal((await db.select().from(assignmentRecurrences)).length, 1);
  assert.equal((await db.select().from(assignmentRecurrences))[0]?.weekdays, 0b1010);
});

test("과제·제출·규칙이 100개를 넘어도 id 목록을 bind하지 않고 조회·생성한다", { concurrency: false }, async (context) => {
  const { db, maxBind } = await setupRacingDatabase(context, createSession("student-1", "student"));
  await seedProfile(db, "admin-1", "admin");
  await seedProfile(db, "student-1");
  const ids = Array.from({ length: 150 }, (_, index) => `bulk-${String(index).padStart(3, "0")}`);
  // 격리 D1이 실제 bind 제한을 재현하는지 먼저 확인한다(재현되지 않으면 아래 검사는 결과 정확성만 본다).
  const limitReproduced = await db.select({ id: assignmentTasks.id }).from(assignmentTasks).where(inArray(assignmentTasks.id, ids))
    .then(() => false, (error: unknown) => /too many SQL variables|variable/iu.test(String(error)));
  context.diagnostic(`isolated D1 bind limit reproduced: ${limitReproduced}`);
  for (let index = 0; index < ids.length; index += 10) {
    const chunk = ids.slice(index, index + 10);
    await db.insert(assignmentTasks).values(chunk.map((id) => ({ id, studentId: "student-1", title: id, submissionFormat: "TEXT" as const })));
    await db.insert(assignments).values(chunk.map((id) => ({ id: `sub-${id}`, studentId: "student-1", taskId: id, textHtml: "<p>글</p>" })));
    await db.insert(feedbacks).values(chunk.map((id) => ({ id: `fb-${id}`, assignmentId: `sub-${id}`, content: "좋아요" })));
  }
  const today = kstTodayKey(new Date());
  const old = new Date(Date.now() - 10 * 86_400_000);
  const ruleIds = Array.from({ length: 105 }, (_, index) => `rule-${index}`);
  for (let index = 0; index < ruleIds.length; index += 5) {
    await db.insert(assignmentRecurrences).values(ruleIds.slice(index, index + 5).map((id) => ({
      id, studentId: "student-1", title: id, submissionFormat: "TEXT" as const, startDate: today,
      intervalWeeks: 1, weekdays: 127, dueTime: "21:00", createdAt: old, updatedAt: old,
    })));
  }

  const tasks = await assignmentTaskActions.getMyAssignmentTasks();
  const bulk = tasks.filter((task) => task.id.startsWith("bulk-"));
  assert.equal(bulk.length, 150);
  assert.ok(bulk.every((task) => task.submission?.feedbackCount === 1));
  await assignmentTaskActions.getMyAssignmentTasks();
  await assignmentTaskActions.getMyAssignmentTasks();
  // 규칙 105개 × (오늘 + 다음 회차) = 210회차. 한 번에 120개씩 나눠 만들고 중복은 없다.
  const generated = await db.select({ value: count() }).from(assignmentTasks).where(inArray(assignmentTasks.recurrenceId, ruleIds.slice(0, 90)));
  assert.equal(generated[0]?.value, 180);
  assert.equal((await db.select({ value: count() }).from(assignmentTasks))[0]?.value, 150 + 210);
  const feedbackMap = await feedbackActions.getMyFeedbacksMap();
  assert.equal(Object.keys(feedbackMap).length, 150);
  // 격리 D1(miniflare)은 bind 100개 제한을 재현하지 않으므로, action이 보낸 statement의 bind 수를 직접 검사한다.
  const widest = maxBind();
  context.diagnostic(`max bind per statement: ${widest.count}`);
  assert.ok(widest.count <= 100, `bind ${widest.count}개: ${widest.query.slice(0, 120)}`);
});

test("노트 head 조회는 본인 학생·관리자만 읽고 본문 없이 version·수정 시각만 돌려주며 휴지통은 null이다", { concurrency: false }, async (context) => {
  const db = await setupDatabase(context, createSession("student-1", "student"));
  context.after(() => { activeSession = createSession("student-1", "student"); });
  await seedProfile(db, "admin-1", "admin");
  await seedProfile(db, "student-1");
  await seedProfile(db, "student-2");
  // D1 timestamp는 초 단위로 저장되므로 초 경계 시각을 쓴다.
  const updatedAt = new Date("2026-10-31T01:00:00.000Z");
  await db.insert(portalSchema.privateNotes).values([
    { id: "live-note", studentId: "student-1", authorId: "admin-1", title: "수업 노트", contentHtml: "<p>본문은 head에 실리지 않는다</p>", version: 3, updatedAt },
    { id: "trashed-note", studentId: "student-1", authorId: "admin-1", title: "지운 노트", contentHtml: "<p>지운 본문</p>", version: 2, updatedAt, deletedAt: updatedAt },
  ]);
  const { getPrivateNoteHead } = await import("@/lib/actions/privateNotes");

  // 본인 학생: 본문 없이 id·version·updatedAt만.
  const own = await getPrivateNoteHead("live-note");
  assert.deepEqual(own, { id: "live-note", version: 3, updatedAt });
  assert.deepEqual(Object.keys(own!).sort(), ["id", "updatedAt", "version"], "본문(contentHtml)·제목을 돌려주지 않는다");
  assert.equal(await getPrivateNoteHead("trashed-note"), null, "휴지통 노트는 null");
  assert.equal(await getPrivateNoteHead("missing-note"), null);

  // 관리자(Stann)도 같은 결과.
  activeSession = createSession("admin-1", "admin");
  assert.deepEqual(await getPrivateNoteHead("live-note"), { id: "live-note", version: 3, updatedAt });
  assert.equal((await getPrivateNoteHead("live-note", { studentAccess: true }))?.studentReadOnly, false);
  activeSession = createSession("student-1", "student");
  assert.equal((await getPrivateNoteHead("live-note", { studentAccess: true }))?.studentReadOnly, undefined);

  // 다른 학생·비로그인은 거부(getPrivateNote와 같은 경계).
  activeSession = createSession("student-2", "student");
  await assert.rejects(getPrivateNoteHead("live-note"), /Unauthorized/u);
  activeSession = null as unknown as AuthSession;
  await assert.rejects(getPrivateNoteHead("live-note"), /Unauthorized/u);
});

test("Stann 확인함: 관리자만 표시·취소하고, 표시된 제출은 학생이 고치거나 지울 수 없으며 검토 대기열·대기 수에서 빠진다", { concurrency: false }, async (context) => {
  const db = await setupDatabase(context, createSession("admin-1", "admin"));
  await seedProfile(db, "admin-1", "admin");
  await seedProfile(db, "student-1");
  await seedProfile(db, "student-2");
  const link = "https://youtu.be/aqz-KE-bpKQ";
  await db.insert(assignmentTasks).values({ id: "ack-task", studentId: "student-1", title: "글 과제", submissionFormat: "TEXT" });
  await db.insert(assignments).values([
    { id: "ack-free", studentId: "student-1", mediaUrl: link, submittedAt: new Date("2026-08-01T00:00:00.000Z") },
    { id: "ack-task-sub", studentId: "student-1", taskId: "ack-task", textHtml: "<p>과제 글</p>", submittedAt: new Date("2026-08-02T00:00:00.000Z") },
    { id: "ack-delete", studentId: "student-1", mediaUrl: link, submittedAt: new Date("2026-08-03T00:00:00.000Z") },
    { id: "ack-feedback", studentId: "student-1", mediaUrl: link, submittedAt: new Date("2026-08-04T00:00:00.000Z") },
  ]);
  // 학생이 아닌 계정 소유 제출(대기열 확인 뒤 정리한다).
  await db.insert(assignments).values({ id: "ack-admin-owned", studentId: "admin-1", mediaUrl: link, submittedAt: new Date("2026-08-05T00:00:00.000Z") });
  assert.equal((await assignmentReviewActions.setAssignmentReviewed("ack-admin-owned", true)).success, false, "학생이 아닌 계정의 제출");
  assert.equal((await db.select().from(assignments).where(eq(assignments.id, "ack-admin-owned")))[0]?.reviewedAt, null);
  await db.delete(assignments).where(eq(assignments.id, "ack-admin-owned"));
  await db.insert(feedbacks).values({ id: "ack-f", assignmentId: "ack-feedback", timeMarker: 30, content: "피드백" });
  const rowOf = async (id: string) => (await db.select().from(assignments).where(eq(assignments.id, id)))[0];
  const pendingIds = async () => (await assignmentActions.getPendingFeedbackAssignments()).map((row) => row.id);

  assert.deepEqual(await pendingIds(), ["ack-free", "ack-task-sub", "ack-delete"]);

  // 학생은 표시할 수 없다.
  activeSession = createSession("student-1", "student");
  await assert.rejects(assignmentReviewActions.setAssignmentReviewed("ack-free", true), /Admin only/u);
  assert.equal((await rowOf("ack-free"))?.reviewedAt, null);

  // 관리자 표시: 같은 값을 다시 보내도 시각이 바뀌지 않는다.
  activeSession = createSession("admin-1", "admin");
  for (const id of ["ack-free", "ack-task-sub", "ack-delete"]) {
    const result = await assignmentReviewActions.setAssignmentReviewed(id, true);
    assert.equal(result.success, true, JSON.stringify(result));
  }
  const firstAt = (await rowOf("ack-free"))?.reviewedAt;
  assert.ok(firstAt instanceof Date);
  const again = await assignmentReviewActions.setAssignmentReviewed("ack-free", true);
  assert.equal(again.success, true);
  assert.equal((await rowOf("ack-free"))?.reviewedAt?.getTime(), firstAt.getTime(), "같은 값 재전송은 바꾸지 않는다");

  // 피드백이 달린 제출·없는 제출·학생이 아닌 계정의 제출은 표시하지 않는다.
  const withFeedback = await assignmentReviewActions.setAssignmentReviewed("ack-feedback", true);
  assert.equal(withFeedback.success, false);
  assert.match(withFeedback.success ? "" : withFeedback.error, /피드백이 달린 제출/u);
  assert.equal((await rowOf("ack-feedback"))?.reviewedAt, null);
  assert.equal((await assignmentReviewActions.setAssignmentReviewed("missing", true)).success, false);

  // 표시된 제출은 대기열·대기 수에서 빠지고 요약·과제 목록은 확인 시각을 돌려준다.
  assert.deepEqual(await pendingIds(), []);
  const summaries = await assignmentActions.getAssignmentSummariesByStudent("student-1");
  assert.ok(summaries.find((row) => row.id === "ack-free")?.reviewedAt instanceof Date);
  assert.equal(summaries.find((row) => row.id === "ack-feedback")?.reviewedAt, null);

  // 학생: 확인함만 있는 제출은 고칠 수 있고, 고치면 확인함이 풀려 다시 대기열에 돌아온다. 지우기는 여전히 거부된다.
  activeSession = createSession("student-1", "student");
  const [taskItem] = (await assignmentTaskActions.getMyAssignmentTasks()).filter((task) => task.id === "ack-task");
  assert.ok(taskItem?.submission?.reviewedAt instanceof Date, "과제 목록 제출에 확인 시각");
  assert.deepEqual(await assignmentActions.updateMyFreeSubmission("ack-free", {}, taskForm({ mediaUrl: link, text: "확인 뒤 수정" })), { success: true, id: "ack-free" });
  assert.equal((await rowOf("ack-free"))?.textHtml, "<p>확인 뒤 수정</p>");
  assert.equal((await rowOf("ack-free"))?.reviewedAt, null, "고치면 확인함이 풀린다");
  assert.equal((await assignmentTaskActions.updateMyTaskSubmission("ack-task-sub", {}, taskForm({ text: "확인 뒤 수정" }))).success, true);
  assert.equal((await rowOf("ack-task-sub"))?.textHtml, "<p>확인 뒤 수정</p>");
  assert.equal((await rowOf("ack-task-sub"))?.reviewedAt, null);
  assert.equal((await assignmentTaskActions.updateMyTaskSubmission("ack-task-sub", {}, taskForm({ text: "한 번 더" }))).success, true);
  const refusedDelete = await assignmentActions.deleteMyAssignment("ack-delete");
  assert.equal(refusedDelete.success, false);
  assert.match(refusedDelete.success ? "" : refusedDelete.error, /Stann이 확인한 제출은 삭제할 수 없습니다/u);
  assert.ok(await rowOf("ack-delete"));
  // 피드백이 있는 제출은 그대로 잠겨 있다.
  assert.match((await assignmentActions.updateMyFreeSubmission("ack-feedback", {}, taskForm({ mediaUrl: link }))).error ?? "", /피드백이 등록된 제출은 고칠 수 없습니다/u);

  // 고친 두 제출은 다시 대기열에 있다.
  activeSession = createSession("admin-1", "admin");
  assert.deepEqual(await pendingIds(), ["ack-free", "ack-task-sub"]);
  // 취소: 학생 삭제가 다시 열리고 대기열·대기 수에 돌아온다. 취소도 같은 값 재전송은 성공이다.
  assert.deepEqual(await assignmentReviewActions.setAssignmentReviewed("ack-delete", false), { success: true, reviewedAt: null });
  assert.deepEqual(await assignmentReviewActions.setAssignmentReviewed("ack-free", false), { success: true, reviewedAt: null });
  assert.equal((await rowOf("ack-free"))?.reviewedAt, null);
  assert.deepEqual(await pendingIds(), ["ack-free", "ack-task-sub", "ack-delete"]);

  activeSession = createSession("student-1", "student");
  assert.deepEqual(await assignmentActions.deleteMyAssignment("ack-delete"), { success: true });
  assert.equal(await rowOf("ack-delete"), undefined);
});

test("피드백 고치기는 관리자만, 읽은 값과 같을 때만 바꾸고 글 제출에는 시점을 두지 않는다", { concurrency: false }, async (context) => {
  const db = await setupDatabase(context, createSession("admin-1", "admin"));
  await seedProfile(db, "admin-1", "admin");
  await seedProfile(db, "student-1");
  await db.insert(assignments).values([
    { id: "edit-media", studentId: "student-1", mediaUrl: "https://example.test/1" },
    { id: "edit-text", studentId: "student-1", textHtml: "<p>글</p>" },
  ]);
  await db.insert(feedbacks).values([
    { id: "fb-media", assignmentId: "edit-media", timeMarker: 90, content: "처음 내용" },
    { id: "fb-text", assignmentId: "edit-text", timeMarker: null, content: "글 피드백" },
  ]);
  const rowOf = async (id: string) => (await db.select().from(feedbacks).where(eq(feedbacks.id, id)))[0];

  // 학생은 고칠 수 없다.
  activeSession = createSession("student-1", "student");
  await assert.rejects(feedbackActions.updateFeedback("fb-media", { content: "학생이 고침", timeMarker: "" }, { content: "처음 내용", timeMarker: 90 }), /Admin only/u);
  assert.equal((await rowOf("fb-media"))?.content, "처음 내용");

  activeSession = createSession("admin-1", "admin");
  // 형식이 틀린 시점·빈 내용·없는 피드백은 바꾸지 않는다.
  for (const timeMarker of ["abc", "01:99", "-1"]) {
    assert.equal((await feedbackActions.updateFeedback("fb-media", { content: "x", timeMarker }, { content: "처음 내용", timeMarker: 90 })).success, false, timeMarker);
  }
  assert.equal((await feedbackActions.updateFeedback("fb-media", { content: "  ", timeMarker: "01:30" }, { content: "처음 내용", timeMarker: 90 })).success, false);
  assert.equal((await feedbackActions.updateFeedback("fb-media", { content: "가".repeat(FEEDBACK_CONTENT_MAX_LENGTH + 1), timeMarker: "01:30" }, { content: "처음 내용", timeMarker: 90 })).success, false);
  assert.equal((await feedbackActions.updateFeedback("missing", { content: "x", timeMarker: "" }, { content: "x", timeMarker: null })).success, false);

  // 내용과 시점을 함께 고친다.
  const saved = await feedbackActions.updateFeedback("fb-media", { content: " 고친 내용 ", timeMarker: "03:12" }, { content: "처음 내용", timeMarker: 90 });
  assert.equal(saved.success, true, JSON.stringify(saved));
  assert.deepEqual(await rowOf("fb-media").then((row) => [row?.content, row?.timeMarker]), ["고친 내용", 192]);
  // 같은 값 재전송은 성공, 옛 값을 기준으로 다른 내용을 보내면 덮어쓰지 않는다.
  assert.equal((await feedbackActions.updateFeedback("fb-media", { content: "고친 내용", timeMarker: "03:12" }, { content: "처음 내용", timeMarker: 90 })).success, true);
  const stale = await feedbackActions.updateFeedback("fb-media", { content: "다른 탭 내용", timeMarker: "01:00" }, { content: "처음 내용", timeMarker: 90 });
  assert.equal(stale.success, false);
  assert.deepEqual(await rowOf("fb-media").then((row) => [row?.content, row?.timeMarker]), ["고친 내용", 192]);
  // 구간으로 고치고, 끝까지 같아야 바꾼다(끝을 모르는 옛 화면의 기준값은 끝 없음으로 본다).
  assert.equal((await feedbackActions.updateFeedback("fb-media", { content: "고친 내용", timeMarker: "03:12~03:40" }, { content: "고친 내용", timeMarker: 192 })).success, true);
  assert.deepEqual(await rowOf("fb-media").then((row) => [row?.timeMarker, row?.timeMarkerEnd]), [192, 220]);
  assert.equal((await feedbackActions.updateFeedback("fb-media", { content: "다른 탭", timeMarker: "03:12" }, { content: "고친 내용", timeMarker: 192 })).success, false);
  assert.equal((await feedbackActions.updateFeedback("fb-media", { content: "고친 내용", timeMarker: "03:40~03:12" }, { content: "고친 내용", timeMarker: 192, timeMarkerEnd: 220 })).success, false);
  assert.deepEqual(await rowOf("fb-media").then((row) => [row?.content, row?.timeMarker, row?.timeMarkerEnd]), ["고친 내용", 192, 220]);
  // 시점을 비우면 전체 피드백이 된다(끝도 함께 지운다).
  assert.equal((await feedbackActions.updateFeedback("fb-media", { content: "고친 내용", timeMarker: "" }, { content: "고친 내용", timeMarker: 192, timeMarkerEnd: 220 })).success, true);
  assert.deepEqual(await rowOf("fb-media").then((row) => [row?.timeMarker, row?.timeMarkerEnd]), [null, null]);

  // 글 제출 피드백에는 시점을 붙이지 않는다.
  assert.equal((await feedbackActions.updateFeedback("fb-text", { content: "글 피드백", timeMarker: "00:10" }, { content: "글 피드백", timeMarker: null })).success, false);
  assert.equal((await feedbackActions.updateFeedback("fb-text", { content: "고친 글 피드백", timeMarker: "" }, { content: "글 피드백", timeMarker: null })).success, true);
  assert.equal((await rowOf("fb-text"))?.content, "고친 글 피드백");
});

test("여러 학생에게 과제 내기: 학생마다 따로 만들고, 받을 수 없는 학생이 섞이면 아무것도 만들지 않으며 재전송은 학생별로 멱등이다", { concurrency: false }, async (context) => {
  const db = await setupDatabase(context, createSession("admin-1", "admin"));
  await seedProfile(db, "admin-1", "admin");
  await seedProfile(db, "student-1");
  await seedProfile(db, "student-2");
  await seedProfile(db, "student-3");
  const tasksOf = async () => (await db.select().from(assignmentTasks)).map((row) => row.studentId).sort();

  // 관리자 계정·없는 학생이 섞이면 지금 학생 몫도 만들지 않는다.
  for (const bad of ["admin-1", "missing-student"]) {
    const rejected = await assignmentTaskActions.createAssignmentTask("student-1", {}, taskForm({
      title: "함께 내는 과제", submissionFormat: "MIX", operationId: crypto.randomUUID(), alsoStudentId: ["student-2", bad],
    }));
    assert.ok(rejected.error, bad);
    assert.deepEqual(await tasksOf(), [], bad);
  }
  // 학생은 낼 수 없다.
  activeSession = createSession("student-1", "student");
  await assert.rejects(assignmentTaskActions.createAssignmentTask("student-1", {}, taskForm({
    title: "x", submissionFormat: "MIX", operationId: crypto.randomUUID(), alsoStudentId: ["student-2"],
  })), /Admin only/u);
  activeSession = createSession("admin-1", "admin");

  // 지금 학생·중복 id는 한 번만 센다.
  const operationId = crypto.randomUUID();
  const form = () => taskForm({
    title: "함께 내는 과제", submissionFormat: "MIX", operationId, alsoStudentId: ["student-2", "student-3", "student-2", "student-1"],
  });
  const created = await assignmentTaskActions.createAssignmentTask("student-1", {}, form());
  assert.equal(created.success, true, JSON.stringify(created));
  assert.equal(created.alsoCount, 2);
  assert.deepEqual(await tasksOf(), ["student-1", "student-2", "student-3"]);
  const rows = await db.select().from(assignmentTasks);
  assert.equal(new Set(rows.map((row) => row.id)).size, 3, "학생마다 다른 과제 id");
  assert.equal(rows.find((row) => row.studentId === "student-1")?.id, created.id, "돌려주는 id는 지금 학생 과제");
  // 재전송은 새로 만들지 않는다.
  assert.equal((await assignmentTaskActions.createAssignmentTask("student-1", {}, form())).success, true);
  assert.equal((await db.select().from(assignmentTasks)).length, 3);

  // 일부만 만들어진 뒤(예: student-3 몫 누락) 같은 작성 정보로 다시 내면 남은 학생 몫만 만든다.
  await db.delete(assignmentTasks).where(eq(assignmentTasks.studentId, "student-3"));
  assert.equal((await assignmentTaskActions.createAssignmentTask("student-1", {}, form())).success, true);
  assert.deepEqual(await tasksOf(), ["student-1", "student-2", "student-3"]);

  // 정기 과제도 학생마다 규칙을 만든다.
  const rule = await assignmentTaskActions.createAssignmentRecurrence("student-1", {}, taskForm({
    title: "정기", submissionFormat: "TEXT", startDate: "2026-11-02", intervalWeeks: "1",
    weekdays: ["1", "3"], dueTime: "21:00", operationId: crypto.randomUUID(), alsoStudentId: ["student-2"],
  }));
  assert.equal(rule.success, true, JSON.stringify(rule));
  assert.deepEqual((await db.select().from(assignmentRecurrences)).map((row) => row.studentId).sort(), ["student-1", "student-2"]);
  const badRule = await assignmentTaskActions.createAssignmentRecurrence("student-1", {}, taskForm({
    title: "정기 2", submissionFormat: "TEXT", startDate: "2026-11-02", intervalWeeks: "1",
    weekdays: ["1"], dueTime: "21:00", operationId: crypto.randomUUID(), alsoStudentId: ["admin-1"],
  }));
  assert.ok(badRule.error);
  assert.equal((await db.select().from(assignmentRecurrences)).length, 2);
});

test("학생 상세 탭 숫자와 레슨 노트 링크는 관리자만 읽고 휴지통 노트·다른 학생 노트를 섞지 않는다", { concurrency: false }, async (context) => {
  const db = await setupDatabase(context, createSession("admin-1", "admin"));
  await seedProfile(db, "admin-1", "admin");
  await seedProfile(db, "student-1");
  await seedProfile(db, "student-2");
  const lessonDay = new Date("2026-11-12T10:00:00.000Z"); // KST 11월 12일 19:00
  await db.insert(privateNotes).values([
    { id: "note-live", studentId: "student-1", authorId: "admin-1", title: "수업", contentHtml: "<p>a</p>", noteDate: new Date("2026-11-12T03:00:00.000Z") },
    { id: "note-trash", studentId: "student-1", authorId: "admin-1", title: "지움", contentHtml: "<p>b</p>", noteDate: new Date("2026-11-13T03:00:00.000Z"), deletedAt: new Date(), deletedById: "admin-1" },
    { id: "note-other", studentId: "student-2", authorId: "admin-1", title: "다른 학생", contentHtml: "<p>c</p>", noteDate: new Date("2026-11-12T03:00:00.000Z") },
  ]);
  const notesModule = await import("@/lib/actions/lesson-notes");
  const links = await import("@/lib/lesson-note-links");
  const own = await notesModule.getLessonNoteIdsForStudent("student-1");
  assert.equal(own[links.lessonNoteKey("student-1", lessonDay)], "note-live");
  assert.equal(Object.values(own).includes("note-trash"), false);
  assert.equal(Object.values(own).includes("note-other"), false);
  // 업무함 "수업 열기": KST 하루 동안의 노트(휴지통 제외, 다른 날 제외).
  const kstDay = { from: new Date("2026-11-11T15:00:00.000Z"), to: new Date("2026-11-12T15:00:00.000Z") };
  const dayNotes = await notesModule.getDayLessonNotes(kstDay);
  assert.deepEqual(dayNotes.map((note) => note.id).sort(), ["note-live", "note-other"]);
  assert.deepEqual(dayNotes.find((note) => note.id === "note-other"), { id: "note-other", title: "다른 학생", studentId: "student-2", groupId: null });
  assert.equal(links.buildLessonNoteLink({ studentId: "student-1", lessonAt: lessonDay, noteIds: own, returnTo: "/x" }).href, "/dashboard/notes/note-live?returnTo=%2Fx");
  assert.equal(
    links.buildLessonNoteLink({ studentId: "student-1", lessonAt: new Date("2026-11-19T10:00:00.000Z"), noteIds: own, returnTo: "/x" }).href,
    "/dashboard/admin/students/student-1/notes/new?date=2026-11-19&returnTo=%2Fx",
  );

  await db.insert(assignments).values([
    { id: "wc-pending", studentId: "student-1", mediaUrl: "https://example.test/1" },
    { id: "wc-ack", studentId: "student-1", mediaUrl: "https://example.test/2", reviewedAt: new Date() },
  ]);
  const counts = await studentActions.getStudentWorkCounts("student-1");
  assert.deepEqual(counts, { pendingFeedbackCount: 1, openQnaCount: 0 });
  await assert.rejects(studentActions.getStudentWorkCounts("admin-1"), /Student not found/u);
  activeSession = createSession("student-1", "student");
  await assert.rejects(notesModule.getLessonNoteIdsForStudent("student-1"), /Admin only/u);
  await assert.rejects(notesModule.getDayLessonNotes({ from: lessonDay, to: lessonDay }), /Admin only/u);
  await assert.rejects(studentActions.getStudentWorkCounts("student-1"), /Admin only/u);
});

test("메모 날짜에서 선택 학생과 현재 그룹 노트만 KST·UTC 경계에 맞춰 10건씩 읽는다", { concurrency: false }, async (context) => {
  const db = await setupDatabase(context, createSession("admin-1", "admin"));
  await seedProfile(db, "admin-1", "admin");
  for (const id of ["picked", "peer", "outside", "archived"]) await seedProfile(db, id);
  await db.update(profiles).set({ accountStatus: "ARCHIVED", archivedAt: new Date() }).where(eq(profiles.id, "archived"));
  await db.insert(portalSchema.lessonGroups).values([{ id: "current-group", name: "현재" }, { id: "outside-group", name: "다른" }]);
  await db.insert(portalSchema.lessonGroupMembers).values([{studentId: "picked", groupId: "current-group"}, {studentId: "peer", groupId: "current-group"}, {studentId: "outside", groupId: "outside-group"}]);
  const note = { studentId: "picked", authorId: "admin-1", title: "수업", contentHtml: "<p>본문</p>", noteDate: new Date("2026-12-17T23:59:00Z"), createdAt: new Date("2026-12-16T14:59:59Z") };
  const fixtures = [
    ...Array.from({ length: 9 }, (_, index) => ({ ...note, id: `picked-${index}` })),
    { ...note, id: "fallback-kst-start", noteDate: null, createdAt: new Date("2026-12-16T15:00:00Z") },
    { ...note, id: "current-group-note", groupId: "current-group", studentId: "peer" },
    { ...note, id: "fallback-kst-before", noteDate: null },
    { ...note, id: "fallback-kst-after", noteDate: null, createdAt: new Date("2026-12-17T15:00:00Z") },
    { ...note, id: "other-group", groupId: "outside-group", studentId: "outside" },
    { ...note, id: "other-personal", studentId: "peer" },
    { ...note, id: "trashed", deletedAt: new Date(), deletedById: "admin-1" },
  ];
  await db.insert(privateNotes).values(fixtures.slice(0, 8));
  await db.insert(privateNotes).values(fixtures.slice(8));
  const { getMemoDayNotes } = await import("@/lib/actions/lesson-notes");
  const date = "2026-12-17";
  const first = await getMemoDayNotes("picked", date);
  const second = await getMemoDayNotes("picked", date, 1);
  assert.equal(first?.hasMore, true);
  assert.equal(first.notes.length, 10);
  assert.equal(second?.hasMore, false);
  assert.equal(second.notes.length, 1);
  assert.deepEqual(new Set([...first.notes, ...second.notes].map((row) => row.id)),
    new Set([...Array.from({ length: 9 }, (_, index) => `picked-${index}`), "fallback-kst-start", "current-group-note"]));
  for (const [input, page] of [["2026-02-30", 0], [date, -1], [date, 100_001]] as const) {
    assert.equal(await getMemoDayNotes("picked", input, page), null);
  }
  await assert.rejects(getMemoDayNotes("archived", date), /Student not found/);
});

test("과제 목록은 낼 과제(마감 지남→마감 전→마감 없음)를 끝난 과제(제출·완료)보다 앞에 둔다", { concurrency: false }, async (context) => {
  const db = await setupDatabase(context, createSession("student-1", "student"));
  await seedProfile(db, "admin-1", "admin");
  await seedProfile(db, "student-1");
  const now = Date.now();
  const hour = 60 * 60 * 1000;
  const base = { studentId: "student-1", submissionFormat: "TEXT" as const, createdById: "admin-1" };
  await db.insert(assignmentTasks).values([
    { ...base, id: "submitted-future", title: "제출함", dueAt: new Date(now + 12 * hour), createdAt: new Date(now - 5 * hour) },
    { ...base, id: "closed-recent", title: "닫힘", dueAt: new Date(now + 24 * hour), closedAt: new Date(now - hour), createdAt: new Date(now - 4 * hour) },
    { ...base, id: "open-no-due", title: "마감없음", dueAt: null, createdAt: new Date(now - 3 * hour) },
    { ...base, id: "open-future-far", title: "앞으로-멀리", dueAt: new Date(now + 48 * hour), createdAt: new Date(now - 2 * hour) },
    { ...base, id: "open-future-near", title: "앞으로-가까이", dueAt: new Date(now + 6 * hour), createdAt: new Date(now - 2 * hour) },
    { ...base, id: "open-overdue-new", title: "지남-최근", dueAt: new Date(now - 2 * hour), createdAt: new Date(now - 6 * hour) },
    { ...base, id: "open-overdue-old", title: "지남-오래됨", dueAt: new Date(now - 48 * hour), createdAt: new Date(now - 72 * hour) },
  ]);
  await db.insert(assignments).values({ id: "sub-1", studentId: "student-1", taskId: "submitted-future", textHtml: "<p>완료</p>", submittedAt: new Date(now - hour) });

  const listed = await assignmentTaskActions.getMyAssignmentTasks();
  assert.deepEqual(listed.map((task) => task.id), [
    "open-overdue-old",
    "open-overdue-new",
    "open-future-near",
    "open-future-far",
    "open-no-due",
    "closed-recent",
    "submitted-future",
  ]);
});
