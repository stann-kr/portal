import assert from "node:assert/strict";
import { before, mock, test, type TestContext } from "node:test";
import type { AuthSession } from "@/lib/auth-guard";
import { assignmentTasks, assignments, categories, lessons, profiles } from "@/db/schema";
import { CREATION_OPERATION_FIELD } from "@/lib/creation-operation";
import type { PushMessage } from "@/lib/push/messages";
import type { PushAudience } from "@/lib/push/notify";
import { createIsolatedPortalD1, type IsolatedPortalD1 } from "@/test/isolated-d1";

/**
 * 저장 action이 누구에게 어떤 알림을 보내는지(받는 사람·보낸 사람 제외·같은 작업 재전송 때 다시 보내지 않음)를 확인한다.
 * 실제 발송(암호화·푸시 서비스)은 src/lib/push 단위 테스트와 브라우저 확인이 맡는다.
 */
type PortalTestDb = IsolatedPortalD1["db"];
type SentPush = { audience: PushAudience; message: PushMessage; exclude?: string };

let activeDb: PortalTestDb | null = null;
let activeSession: AuthSession = createSession("student-1", "student");
let sent: SentPush[] = [];
let feedbackActions: typeof import("@/lib/actions/feedbacks");
let taskActions: typeof import("@/lib/actions/assignmentTasks");
let assignmentActions: typeof import("@/lib/actions/assignments");
let lessonActions: typeof import("@/lib/actions/lessons");
let qnaActions: typeof import("@/lib/actions/qna");
let postActions: typeof import("@/lib/actions/posts");
let reviewActions: typeof import("@/lib/actions/assignment-review");
let commentActions: typeof import("@/lib/actions/comments");

function createSession(id: string, role: "admin" | "student", name = id): AuthSession {
  return {
    expires: "2099-01-01T00:00:00.000Z",
    user: { id, role, name, email: `${id}@example.com`, image: null },
  };
}

function requireActiveDb(): PortalTestDb {
  if (!activeDb) throw new Error("격리 D1 테스트 DB가 준비되지 않았습니다.");
  return activeDb;
}

mock.module("@/auth", { namedExports: { auth: async () => activeSession } });
mock.module("@/db/client", {
  namedExports: {
    createDb: () => requireActiveDb(),
    createDbContext: () => ({ kind: "d1", db: requireActiveDb() }),
  },
});
mock.module("next/cache", { namedExports: { revalidatePath: () => undefined } });
mock.module("next/navigation", {
  namedExports: {
    redirect: (path: string) => {
      throw new Error(`예상하지 않은 redirect: ${path}`);
    },
  },
});
mock.module("@/lib/calendar-sync/sync-runner", {
  namedExports: {
    schedulePushStudentCalendarChanges: async () => undefined,
    schedulePushStudentsCalendarChanges: async () => undefined,
    stopGroupCalendarChannels: async () => undefined,
    restoreGroupCalendarChannels: async () => undefined,
    markLinksDeletedStatement: () => ({ query: "SELECT 1", params: [] }),
  },
});
mock.module("@/lib/push/notify", {
  namedExports: {
    notifyPush: async (audience: PushAudience, message: PushMessage, options: { excludeProfileId?: string } = {}) => {
      sent.push({ audience, message, exclude: options.excludeProfileId });
    },
  },
});

before(async () => {
  [feedbackActions, taskActions, assignmentActions, lessonActions, qnaActions, postActions, reviewActions, commentActions] = await Promise.all([
    import("@/lib/actions/feedbacks"),
    import("@/lib/actions/assignmentTasks"),
    import("@/lib/actions/assignments"),
    import("@/lib/actions/lessons"),
    import("@/lib/actions/qna"),
    import("@/lib/actions/posts"),
    import("@/lib/actions/assignment-review"),
    import("@/lib/actions/comments"),
  ]);
});

async function setup(context: TestContext): Promise<PortalTestDb> {
  const isolated = await createIsolatedPortalD1();
  activeDb = isolated.db;
  sent = [];
  context.after(async () => {
    activeDb = null;
    await isolated.dispose();
  });
  await isolated.db.insert(profiles).values([
    { id: "admin-1", email: "admin-1@example.com", displayName: "Stann", role: "admin" },
    { id: "student-1", email: "student-1@example.com", displayName: "김학생", role: "student" },
  ]);
  return isolated.db;
}

function form(fields: Record<string, string>): FormData {
  const data = new FormData();
  for (const [key, value] of Object.entries(fields)) data.set(key, value);
  return data;
}

test("피드백: 관리자가 남기면 과제 주인 학생에게 과제 제목으로 보내고, 같은 작업 재전송은 다시 보내지 않는다", { concurrency: false }, async (context) => {
  const db = await setup(context);
  await db.insert(assignmentTasks).values({ id: "task-1", studentId: "student-1", title: "6주차 믹스 녹음", submissionFormat: "TEXT" });
  await db.insert(assignments).values({ id: "sub-1", studentId: "student-1", taskId: "task-1", textHtml: "<p>제출</p>" });
  activeSession = createSession("admin-1", "admin", "Stann");
  const fields = { [CREATION_OPERATION_FIELD]: crypto.randomUUID(), content: "좋아요", timeMarker: "" };

  assert.deepEqual(await feedbackActions.createFeedback("sub-1", {}, form(fields)), { success: true });
  assert.deepEqual(sent, [{
    audience: { kind: "profiles", profileIds: ["student-1"] },
    message: { category: "feedback", title: "새 피드백", body: "‘6주차 믹스 녹음’에 피드백이 달렸습니다.", url: "/dashboard/student/assignments/sub-1", tag: "feedback:sub-1" },
    exclude: "admin-1",
  }]);

  assert.deepEqual(await feedbackActions.createFeedback("sub-1", {}, form(fields)), { success: true });
  assert.equal(sent.length, 1, "같은 operationId 재전송");
});

test("확인함: 표시할 때만 과제 주인 학생에게 피드백 알림과 같은 tag로 한 번 보내고, 재전송·취소는 보내지 않는다", { concurrency: false }, async (context) => {
  const db = await setup(context);
  await db.insert(assignmentTasks).values({ id: "task-ack", studentId: "student-1", title: "7주차 믹스", submissionFormat: "TEXT" });
  await db.insert(assignments).values({ id: "sub-ack", studentId: "student-1", taskId: "task-ack", textHtml: "<p>제출</p>" });
  activeSession = createSession("admin-1", "admin", "Stann");

  assert.equal((await reviewActions.setAssignmentReviewed("sub-ack", true)).success, true);
  assert.deepEqual(sent, [{
    audience: { kind: "profiles", profileIds: ["student-1"] },
    message: { category: "feedback", title: "Stann이 과제를 확인했습니다", body: "‘7주차 믹스’", url: "/dashboard/student/assignments/sub-ack", tag: "feedback:sub-ack" },
    exclude: "admin-1",
  }]);
  assert.equal((await reviewActions.setAssignmentReviewed("sub-ack", true)).success, true);
  assert.equal(sent.length, 1, "같은 값 재전송");
  assert.equal((await reviewActions.setAssignmentReviewed("sub-ack", false)).success, true);
  assert.equal(sent.length, 1, "취소는 알리지 않는다");
  assert.equal((await reviewActions.setAssignmentReviewed("sub-ack", true)).success, true);
  assert.equal(sent.length, 2, "취소 뒤 다시 표시하면 다시 알린다");

  // 학생이 확인한 제출을 고치면 확인함이 풀리고 관리자에게 같은 제출 tag로 알린다. 확인 전 제출을 다시 고치면 알리지 않는다.
  activeSession = createSession("student-1", "student");
  const edit = new FormData();
  edit.set("text", "고친 제출");
  assert.equal((await taskActions.updateMyTaskSubmission("sub-ack", {}, edit)).success, true);
  assert.deepEqual(sent[2], {
    audience: { kind: "role", role: "admin" },
    message: { category: "assignment", title: "과제 제출 수정", body: "김학생님이 확인한 제출을 고쳤습니다: ‘7주차 믹스’", url: sent[2]!.message.url, tag: "submission:sub-ack" },
    exclude: "student-1",
  });
  assert.equal((await taskActions.updateMyTaskSubmission("sub-ack", {}, edit)).success, true);
  assert.equal(sent.length, 3, "확인 전 제출을 고치면 알리지 않는다");
});

test("과제: 새 과제는 학생에게, 학생 제출은 관리자에게 보낸다(재전송은 한 번만)", { concurrency: false }, async (context) => {
  await setup(context);
  activeSession = createSession("admin-1", "admin", "Stann");
  const create = { [CREATION_OPERATION_FIELD]: crypto.randomUUID(), title: "드랍 연습", submissionFormat: "TEXT" };
  const created = await taskActions.createAssignmentTask("student-1", {}, form(create));
  assert.equal(created.success, true, JSON.stringify(created));
  await taskActions.createAssignmentTask("student-1", {}, form(create));
  assert.equal(sent.length, 1);
  assert.deepEqual(sent[0]!.audience, { kind: "profiles", profileIds: ["student-1"] });
  assert.equal(sent[0]!.message.title, "새 과제");
  assert.equal(sent[0]!.exclude, "admin-1");

  activeSession = createSession("student-1", "student", "김학생");
  const submitted = await taskActions.submitAssignmentTask(created.id!, {}, form({ text: "<p>연습했습니다</p>" }));
  assert.equal(submitted.success, true, JSON.stringify(submitted));
  await taskActions.submitAssignmentTask(created.id!, {}, form({ text: "<p>연습했습니다</p>" }));
  assert.equal(sent.length, 2, "같은 제출 재전송");
  assert.deepEqual(sent[1], {
    audience: { kind: "role", role: "admin" },
    // 업무함에서 연 것처럼 열려 처리 뒤 다음 피드백 대기로 이어지고 돌아가기는 업무함이다.
    message: { category: "assignment", title: "과제 제출", body: "김학생님 과제 제출: ‘드랍 연습’", url: `/dashboard/student/assignments/${submitted.id}?from=work&returnTo=${encodeURIComponent("/dashboard/admin?section=work")}`, tag: `submission:${submitted.id}` },
    exclude: "student-1",
  });

  const freeFields = { [CREATION_OPERATION_FIELD]: crypto.randomUUID(), text: "<p>자유 연습</p>" };
  const free = await assignmentActions.submitAssignment({}, form(freeFields));
  assert.equal(free.success, true, JSON.stringify(free));
  assert.equal(sent[2]!.message.body, "김학생님 과제 제출: 자유 과제");
  await assignmentActions.submitAssignment({}, form(freeFields));
  assert.equal(sent.length, 3, "같은 자유 제출 재전송은 다시 알리지 않는다");
});

test("레슨: 관리자가 잡거나 옮기면 학생에게, 학생이 옮기면 관리자에게 보낸다", { concurrency: false }, async (context) => {
  const db = await setup(context);
  activeSession = createSession("admin-1", "admin", "Stann");
  const created = await lessonActions.createLesson("student-1", {}, form({ scheduledAt: "2026-11-10T14:00" }));
  assert.equal(created.success, true, JSON.stringify(created));
  assert.deepEqual(sent[0]!.audience, { kind: "profiles", profileIds: ["student-1"] });
  assert.equal(sent[0]!.message.title, "새 레슨 일정");

  const lessonId = created.lesson!.id;
  await lessonActions.moveLesson(lessonId, "student-1", "2026-11-11T15:00");
  assert.deepEqual(sent[1]!.audience, { kind: "profiles", profileIds: ["student-1"] });
  assert.equal(sent[1]!.message.title, "레슨 일정 변경");

  activeSession = createSession("student-1", "student", "김학생");
  await lessonActions.moveLesson(lessonId, "student-1", "2026-11-12T16:00");
  assert.deepEqual(sent[2]!.audience, { kind: "role", role: "admin" });
  assert.match(sent[2]!.message.body, /^김학생님이 레슨을 옮겼습니다: /u);
  assert.equal(
    sent[2]!.message.url,
    `/dashboard/admin?section=schedule&view=calendar&student=student-1&date=2026-11-12&item=PORTAL%3ALESSON%3A${lessonId}`,
    "관리자는 알림에서 그 학생 일정의 옮긴 레슨을 바로 연다",
  );
  assert.equal(sent[2]!.exclude, "student-1");

  // 다른 학생의 레슨은 옮기지 못하고 알림도 없다.
  await db.insert(profiles).values({ id: "student-2", email: "s2@example.com", displayName: "이학생", role: "student" });
  await db.insert(lessons).values({ id: "other-lesson", studentId: "student-2", scheduledAt: new Date("2026-11-10T05:00:00Z") });
  const denied = await lessonActions.moveLesson("other-lesson", "student-2", "2026-11-13T10:00");
  assert.ok(denied.error);
  assert.equal(sent.length, 3);
});

test("Q&A: 학생 질문은 관리자에게, 관리자 답변은 질문한 학생에게, 학생 답글은 관리자에게 보낸다", { concurrency: false }, async (context) => {
  await setup(context);
  activeSession = createSession("student-1", "student", "김학생");
  const questionForm = form({ [CREATION_OPERATION_FIELD]: crypto.randomUUID(), title: "헤드폰 큐 볼륨", contentHtml: "<p>질문</p>" });
  const thread = await qnaActions.createQnaThread({}, questionForm);
  assert.equal(thread.success, true, JSON.stringify(thread));
  await qnaActions.createQnaThread({}, questionForm);
  assert.equal(sent.length, 1, "같은 질문 재전송");
  assert.deepEqual(sent[0]!.audience, { kind: "role", role: "admin" });
  assert.equal(sent[0]!.message.body, "김학생님: ‘헤드폰 큐 볼륨’");
  const threadId = thread.thread!.id;

  activeSession = createSession("admin-1", "admin", "Stann");
  const reply = await qnaActions.createQnaReply(threadId, {}, form({ [CREATION_OPERATION_FIELD]: crypto.randomUUID(), contentHtml: "<p>답변</p>" }));
  assert.equal(reply.success, true, JSON.stringify(reply));
  assert.deepEqual(sent[1], {
    audience: { kind: "profiles", profileIds: ["student-1"] },
    message: { category: "qna", title: "1:1 질문 답변", body: "‘헤드폰 큐 볼륨’에 답이 달렸습니다.", url: `/dashboard/qna/${threadId}`, tag: `qna:${threadId}` },
    exclude: "admin-1",
  });

  activeSession = createSession("student-1", "student", "김학생");
  await qnaActions.createQnaReply(threadId, {}, form({ [CREATION_OPERATION_FIELD]: crypto.randomUUID(), contentHtml: "<p>감사합니다</p>" }));
  assert.deepEqual(sent[2]!.audience, { kind: "role", role: "admin" });
  assert.equal(sent[2]!.message.body, "김학생님 답글: ‘헤드폰 큐 볼륨’");
});

test("공지: 관리자가 올린 공지는 학생에게 보내고, 같은 공지 재전송은 다시 보내지 않는다", { concurrency: false }, async (context) => {
  await setup(context);
  activeSession = createSession("admin-1", "admin", "Stann");
  const announcement = form({
    [CREATION_OPERATION_FIELD]: crypto.randomUUID(),
    title: "11월 레슨 안내",
    contentHtml: "<p>안내</p>",
    boardType: "ANNOUNCEMENT",
    returnTo: "community-editor",
  });
  const created = await postActions.createPost({}, announcement);
  assert.equal(created.success, true, JSON.stringify(created));
  await postActions.createPost({}, announcement);
  assert.equal(sent.length, 1, "같은 공지 재전송");
  assert.deepEqual(sent[0], {
    audience: { kind: "role", role: "student" },
    message: { category: "announcement", title: "새 공지", body: "‘11월 레슨 안내’", url: `/community/${created.postId}`, tag: `announcement:${created.postId}` },
    exclude: "admin-1",
  });
});

test("커뮤니티: 새 글은 글쓴이를 뺀 모든 계정에, 댓글은 글쓴이와 앞서 댓글 단 사람에게 보낸다", { concurrency: false }, async (context) => {
  const db = await setup(context);
  await db.insert(profiles).values({ id: "student-2", email: "s2@example.com", displayName: "이학생", role: "student" });
  await db.insert(categories).values({ id: "cat-free", slug: "free", name: "자유" });
  activeSession = createSession("student-1", "student", "김학생");
  const postForm = form({
    [CREATION_OPERATION_FIELD]: crypto.randomUUID(),
    title: "이번 주 믹스 공유",
    contentHtml: "<p>들어 주세요</p>",
    boardType: "GENERAL",
    category: "free",
    returnTo: "community-editor",
  });
  const created = await postActions.createPost({}, postForm);
  assert.equal(created.success, true, JSON.stringify(created));
  await postActions.createPost({}, postForm);
  assert.equal(sent.length, 1, "같은 글 재전송");
  assert.deepEqual(sent[0], {
    audience: { kind: "everyone" },
    message: { category: "community_post", title: "커뮤니티 새 글", body: "김학생님: ‘이번 주 믹스 공유’", url: `/community/${created.postId}`, tag: `post:${created.postId}` },
    exclude: "student-1",
  });
  const postId = created.postId!;

  // 이학생이 첫 댓글: 글쓴이(김학생)에게만 간다.
  activeSession = createSession("student-2", "student", "이학생");
  const firstComment = form({ [CREATION_OPERATION_FIELD]: crypto.randomUUID(), content: "좋네요" });
  const firstResult = await commentActions.createComment(postId, {}, firstComment);
  assert.equal(firstResult.success, true);
  await commentActions.createComment(postId, {}, firstComment);
  assert.equal(sent.length, 2, "같은 댓글 재전송");
  assert.deepEqual(sent[1]!.audience, { kind: "profiles", profileIds: ["student-1"] });
  assert.equal(sent[1]!.message.title, "내 글에 새 댓글");
  assert.equal(sent[1]!.message.body, "이학생님 댓글: ‘이번 주 믹스 공유’");
  assert.equal(sent[1]!.message.url, `/community/${postId}#comment-${firstResult.commentId}`, "누르면 그 댓글 자리로 연다");
  assert.equal(sent[1]!.exclude, "student-2");

  // Stann 댓글: 글쓴이에게 "내 글에 새 댓글", 앞서 댓글 단 이학생에게 "새 댓글".
  activeSession = createSession("admin-1", "admin", "Stann");
  const adminComment = await commentActions.createComment(postId, {}, form({ [CREATION_OPERATION_FIELD]: crypto.randomUUID(), content: "피드백" }));
  assert.equal(adminComment.success, true);
  assert.equal(sent.length, 4);
  assert.deepEqual(sent[2]!.audience, { kind: "profiles", profileIds: ["student-1"] });
  assert.equal(sent[3]!.message.title, "새 댓글");
  assert.deepEqual(sent[3]!.audience, { kind: "profiles", profileIds: ["student-2"] }, "댓글 쓴 본인은 참여자에서 빠진다");
  assert.equal(sent[3]!.exclude, "admin-1");

  // Stann이 이학생 댓글에 답글: 이학생은 "내 댓글에 답글" 하나만, 글쓴이는 "내 글에 새 댓글"(한 사람에 한 알림).
  const replyForm = form({ [CREATION_OPERATION_FIELD]: crypto.randomUUID(), content: "고마워요", parentId: firstResult.commentId! });
  const replyResult = await commentActions.createComment(postId, {}, replyForm);
  assert.equal(replyResult.success, true);
  await commentActions.createComment(postId, {}, replyForm);
  assert.equal(sent.length, 6, "같은 답글 재전송은 다시 보내지 않고, 참여자 알림은 이미 받은 사람을 빼면 없다");
  assert.deepEqual(sent[4], {
    audience: { kind: "profiles", profileIds: ["student-2"] },
    message: { category: "community_comment", title: "내 댓글에 답글", body: "Stann님 답글: ‘이번 주 믹스 공유’", url: `/community/${postId}#comment-${replyResult.commentId}`, tag: `comment:${postId}` },
    exclude: "admin-1",
  });
  assert.deepEqual(sent[5]!.audience, { kind: "profiles", profileIds: ["student-1"] });
  assert.equal(sent[5]!.message.title, "내 글에 새 댓글");

  // 글쓴이 김학생이 Stann의 답글에 답글(@Stann): 원 댓글 작성자 이학생과 부른 Stann이 한 건씩 "내 댓글에 답글"을 받는다.
  activeSession = createSession("student-1", "student", "김학생");
  const mentionReply = await commentActions.createComment(postId, {}, form({
    [CREATION_OPERATION_FIELD]: crypto.randomUUID(),
    content: "@Stann 네 다음에 반영할게요",
    parentId: firstResult.commentId!,
    replyToId: replyResult.commentId!,
  }));
  assert.equal(mentionReply.success, true, JSON.stringify(mentionReply));
  assert.equal(sent.length, 7, "글쓴이는 본인이고, 다른 참여자는 이미 '내 댓글에 답글'을 받았다");
  assert.deepEqual(sent[6]!.audience, { kind: "profiles", profileIds: ["student-2", "admin-1"] });
  assert.equal(sent[6]!.message.title, "내 댓글에 답글");
  assert.equal(sent[6]!.message.url, `/community/${postId}#comment-${mentionReply.commentId}`);
  assert.equal(sent[6]!.exclude, "student-1");

  // 원 댓글 작성자 본인이 남의 답글에 답하면(@Stann) 부른 사람만 "내 댓글에 답글", 글쓴이는 "내 글에 새 댓글".
  // 다른 묶음의 댓글 ID를 replyToId로 보내면 그 작성자에게는 "내 댓글에 답글"이 가지 않는다.
  activeSession = createSession("student-2", "student", "이학생");
  assert.equal((await commentActions.createComment(postId, {}, form({
    [CREATION_OPERATION_FIELD]: crypto.randomUUID(),
    content: "@Stann 저도요",
    parentId: firstResult.commentId!,
    replyToId: replyResult.commentId!,
  }))).success, true);
  assert.deepEqual(sent.slice(7).map((entry) => [entry.message.title, entry.audience]), [
    ["내 댓글에 답글", { kind: "profiles", profileIds: ["admin-1"] }],
    ["내 글에 새 댓글", { kind: "profiles", profileIds: ["student-1"] }],
  ]);
  const before = sent.length;
  assert.equal((await commentActions.createComment(postId, {}, form({
    [CREATION_OPERATION_FIELD]: crypto.randomUUID(),
    content: "다른 묶음 ID",
    parentId: firstResult.commentId!,
    replyToId: adminComment.commentId!,
  }))).success, true);
  assert.deepEqual(sent.slice(before).map((entry) => [entry.message.title, entry.audience]), [
    ["내 글에 새 댓글", { kind: "profiles", profileIds: ["student-1"] }],
    ["새 댓글", { kind: "profiles", profileIds: ["admin-1"] }],
  ], "다른 묶음의 댓글을 가리켜도 그 작성자는 일반 '새 댓글'만 받는다");
});

test("관리자 저장의 무음은 과제·제출 확인·피드백·레슨·답변을 저장하고 푸시만 생략한다", { concurrency: false }, async (context) => {
  const db = await setup(context);
  activeSession = createSession("admin-1", "admin");
  const fields = { title: "연습", submissionFormat: "TEXT", pushMode: "silent" };
  const task = await taskActions.createAssignmentTask("student-1", {}, form({ ...fields, [CREATION_OPERATION_FIELD]: crypto.randomUUID() }));
  assert.ok(task.id);
  const edit = (version: string, mode?: string) => taskActions.updateAssignmentTask("student-1", task.id!, {}, form({
    title: `연습 ${version}`, submissionFormat: "TEXT", version, ...(mode ? { pushMode: mode } : {}),
  }));
  assert.ok((await edit("1", "silent")).success);
  assert.ok((await edit("2")).success, "이전 수정 화면은 계속 알리지 않는다");
  await db.insert(assignments).values({ id: "sub", studentId: "student-1", taskId: task.id, textHtml: "<p>제출</p>" });
  assert.ok((await reviewActions.setAssignmentReviewed("sub", true, undefined, "silent")).success);
  assert.ok((await feedbackActions.createFeedback("sub", {}, form({
    [CREATION_OPERATION_FIELD]: crypto.randomUUID(), content: "좋습니다", pushMode: "silent",
  }))).success);
  const lesson = await lessonActions.createLesson("student-1", {}, form({ scheduledAt: "2026-11-10T14:00", pushMode: "silent" }));
  assert.ok(lesson.lesson);
  assert.ok((await lessonActions.rescheduleLesson(lesson.lesson.id, "student-1", {}, form({ scheduledAt: "2026-11-11T15:00", pushMode: "silent" }))).success);
  assert.equal(sent.length, 0);

  assert.ok((await edit("3", "send")).success);
  assert.equal(sent[0]?.message.title, "과제 변경");
  activeSession = createSession("student-1", "student");
  const question = await qnaActions.createQnaThread({}, form({
    [CREATION_OPERATION_FIELD]: crypto.randomUUID(), title: "연습 질문", contentHtml: "<p>질문</p>",
  }));
  assert.ok(question.thread);
  activeSession = createSession("admin-1", "admin");
  sent = [];
  assert.ok((await qnaActions.createQnaReply(question.thread.id, {}, form({
    [CREATION_OPERATION_FIELD]: crypto.randomUUID(), contentHtml: "<p>답변</p>", pushMode: "silent",
  }))).success);
  assert.equal(sent.length, 0);
});
