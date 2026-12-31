import assert from "node:assert/strict";
import { before, mock, test, type TestContext } from "node:test";
import { eq } from "drizzle-orm";
import type { AuthSession } from "@/lib/auth-guard";
import { categories, comments, communityMentions, posts, profiles, pushMutedCategories, pushSubscriptions } from "@/db/schema";
import type { PushMessage } from "@/lib/push/messages";
import type { PushAudience } from "@/lib/push/notify";
import { CREATION_OPERATION_FIELD } from "@/lib/creation-operation";
import { DOCUMENT_SNAPSHOT_FINGERPRINT_FIELD, createDocumentSnapshotFingerprint } from "@/lib/document-snapshot-fingerprint";
import { POST_BASE_REVISION_FIELD } from "@/lib/post-continuity";
import { COMMENT_MENTIONS_FIELD, mentionSpanHtml } from "@/lib/mentions";
import { COMMENT_PARENT_FIELD } from "@/lib/community-comment";
import { createIsolatedPortalD1, type IsolatedPortalD1 } from "@/test/isolated-d1";

/**
 * 커뮤니티 멘션(0045, 캔버스 Mentions1213)을 실제 D1 schema로 확인한다: 후보 범위, 서버 재검증(위조 id), 한 번만 알림,
 * 고칠 때 새로 불린 사람만, 내 글 댓글 알림 대체, 삭제·휴지통 뒤 카드에서 빠짐, 무음 종류, 수강 종료 정리.
 * 실제 발송은 src/lib/push 단위 테스트가 맡고, 여기서는 누구에게 무엇을 보내는지만 본다.
 */
type PortalTestDb = IsolatedPortalD1["db"];
type SentPush = { audience: PushAudience; message: PushMessage; exclude?: string; excludeMany?: readonly string[] };

let activeDb: PortalTestDb | null = null;
let activeSession: AuthSession = createSession("admin-1", "admin", "Stann");
let sent: SentPush[] = [];
let commentActions: typeof import("@/lib/actions/comments");
let postActions: typeof import("@/lib/actions/posts");
let mentionActions: typeof import("@/lib/actions/mentions");
let studentActions: typeof import("@/lib/actions/students");
let pushStore: typeof import("@/lib/push/store");

function createSession(id: string, role: "admin" | "student", name: string): AuthSession {
  return { expires: "2099-01-01T00:00:00.000Z", user: { id, role, name, email: `${id}@example.com`, image: null } };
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
  namedExports: { redirect: (path: string) => { throw new Error(`REDIRECT:${path}`); } },
});
mock.module("@/lib/calendar-sync/sync-runner", {
  namedExports: {
    schedulePushStudentCalendarChanges: async () => undefined,
    schedulePushStudentsCalendarChanges: async () => undefined,
    stopGroupCalendarChannels: async () => undefined,
    restoreGroupCalendarChannels: async () => undefined,
    scheduleGroupCalendarResync: async () => undefined,
    schedulePruneDeletedStudentCalendarCopies: async () => undefined,
    markLinksDeletedStatement: () => ({ query: "SELECT 1", params: [] }),
  },
});
mock.module("@/lib/push/notify", {
  namedExports: {
    notifyPush: async (
      audience: PushAudience,
      message: PushMessage,
      options: { excludeProfileId?: string; excludeProfileIds?: readonly string[] } = {},
    ) => {
      sent.push({ audience, message, exclude: options.excludeProfileId, ...(options.excludeProfileIds?.length ? { excludeMany: options.excludeProfileIds } : {}) });
    },
  },
});

before(async () => {
  [commentActions, postActions, mentionActions, studentActions, pushStore] = await Promise.all([
    import("@/lib/actions/comments"),
    import("@/lib/actions/posts"),
    import("@/lib/actions/mentions"),
    import("@/lib/actions/students"),
    import("@/lib/push/store"),
  ]);
});

async function setup(context: TestContext): Promise<PortalTestDb> {
  const isolated = await createIsolatedPortalD1();
  activeDb = isolated.db;
  sent = [];
  activeSession = createSession("student-1", "student", "김학생");
  context.after(async () => {
    activeDb = null;
    await isolated.dispose();
  });
  const db = isolated.db;
  await db.insert(profiles).values([
    { id: "admin-1", email: "admin-1@example.com", displayName: "Stann", role: "admin" },
    { id: "student-1", email: "student-1@example.com", displayName: "김학생", role: "student" },
    { id: "student-2", email: "student-2@example.com", displayName: "박학생", role: "student" },
    { id: "student-3", email: "student-3@example.com", displayName: "이래경", role: "student" },
    // 수강 종료·가입 전 학생은 부를 수 없다.
    { id: "student-archived", email: "archived@example.com", displayName: "종료학생", role: "student", accountStatus: "ARCHIVED", archivedAt: new Date() },
    { id: "student-invited", email: "invited@example.com", displayName: "가입전", role: "student", passwordHash: "invite:9999999999:$2a$10$abcdefghijklmnopqrstuv" },
  ]);
  await db.insert(categories).values({ id: "cat-free", slug: "free", name: "자유" });
  await db.insert(posts).values({
    id: "post-1",
    authorId: "student-1",
    category: "free",
    title: "이번 주 연습실 같이 쓰실 분",
    contentHtml: "<p>토요일 B룸</p>",
    boardType: "GENERAL",
  });
  return db;
}

function form(fields: Record<string, string>): FormData {
  const data = new FormData();
  for (const [key, value] of Object.entries(fields)) data.set(key, value);
  return data;
}

function commentForm(content: string, mentionIds: readonly string[], extra: Record<string, string> = {}): FormData {
  return form({
    [CREATION_OPERATION_FIELD]: crypto.randomUUID(),
    content,
    ...(mentionIds.length > 0 ? { [COMMENT_MENTIONS_FIELD]: JSON.stringify(mentionIds) } : {}),
    ...extra,
  });
}

async function mentionRows(db: PortalTestDb) {
  return (await db.select({ mentionedId: communityMentions.mentionedId, authorId: communityMentions.authorId, commentId: communityMentions.commentId }).from(communityMentions))
    .sort((a, b) => `${a.commentId}:${a.mentionedId}`.localeCompare(`${b.commentId}:${b.mentionedId}`));
}

test("후보: 수강 중이고 가입한 학생과 Stann, 나 자신·수강 종료·가입 전 학생은 없다", { concurrency: false }, async (context) => {
  const db = await setup(context);
  activeSession = createSession("student-1", "student", "김학생");
  assert.deepEqual(
    (await mentionActions.getMentionCandidates()).map((candidate) => [candidate.id, candidate.name, candidate.role]),
    [["student-2", "박학생", "student"], ["admin-1", "Stann", "admin"], ["student-3", "이래경", "student"]].sort((a, b) => a[1]!.localeCompare(b[1]!, "ko")),
  );
  activeSession = createSession("admin-1", "admin", "Stann");
  assert.deepEqual(
    (await mentionActions.getMentionCandidates()).map((candidate) => candidate.id).sort(),
    ["student-1", "student-2", "student-3"],
  );
  await db.update(profiles).set({ accountStatus: "COMMUNITY" }).where(eq(profiles.id, "student-2"));
  assert.ok((await mentionActions.getMentionCandidates("ALL")).some((row) => row.id === "student-2"));
  assert.deepEqual((await mentionActions.getMentionCandidates("ENROLLED")).map((row) => row.id).sort(), ["student-1", "student-3"]);
  const posted = await postActions.createPost({}, form({
    operationId: crypto.randomUUID(), title: "공지", boardType: "ANNOUNCEMENT", audience: "ENROLLED",
    contentHtml: '<p><span data-mention-id="student-2">@박학생</span> 안녕하세요</p>', returnTo: "community-editor",
  }));
  assert.ok(posted.postId);
  assert.ok((await commentActions.createComment(posted.postId, {}, commentForm("@박학생 확인", ["student-2"]))).success);
  assert.deepEqual(await mentionRows(db), []);
  assert.equal(sent.some((row) => row.message.category === "mention"), false);
});

test("댓글: 서버가 id를 다시 확인해 위조·부를 수 없는 id는 버리고, 같은 사람을 두 번 불러도 한 줄·한 알림", { concurrency: false }, async (context) => {
  const db = await setup(context);
  activeSession = createSession("student-2", "student", "박학생");
  const result = await commentActions.createComment(
    "post-1",
    {},
    commentForm("좋아요 @이래경 @이래경 @종료학생 @가입전 @박학생 @없는사람 같이 해요", [
      "student-3", "student-3", "student-archived", "student-invited", "student-2", "forged-id", "bad id!",
    ]),
  );
  assert.equal(result.success, true, JSON.stringify(result));
  const [saved] = await db.select({ contentHtml: comments.contentHtml }).from(comments).where(eq(comments.id, result.commentId!));
  assert.equal(
    saved!.contentHtml,
    `<p>좋아요 ${mentionSpanHtml("student-3", "이래경")} ${mentionSpanHtml("student-3", "이래경")} @종료학생 @가입전 @박학생 @없는사람 같이 해요</p>`,
  );
  assert.deepEqual(await mentionRows(db), [{ mentionedId: "student-3", authorId: "student-2", commentId: result.commentId }]);
  const mentionPushes = sent.filter((push) => push.message.category === "mention");
  assert.deepEqual(mentionPushes, [{
    audience: { kind: "profiles", profileIds: ["student-3"] },
    message: {
      category: "mention",
      title: "박학생님이 회원님을 불렀어요",
      body: "좋아요 @이래경 @이래경 @종료학생 @가입전 @박학생 @없는사람 같이 해요",
      url: `/community/post-1#comment-${result.commentId}`,
      tag: `mention:${result.commentId}`,
    },
    exclude: "student-2",
  }]);

  // 이름이 다르게 들어와도(클라이언트 이름을 믿지 않는다) 서버 이름이 나오는 자리만 멘션이다.
  const renamed = await commentActions.createComment("post-1", {}, commentForm("@래경 안녕", ["student-3"]));
  const [plain] = await db.select({ contentHtml: comments.contentHtml }).from(comments).where(eq(comments.id, renamed.commentId!));
  assert.equal(plain!.contentHtml, "<p>@래경 안녕</p>");
});

test("내 글 댓글이 나를 부르면 '내 글에 새 댓글' 대신 멘션 알림 하나, 답글 알림도 같다", { concurrency: false }, async (context) => {
  await setup(context);
  // 이래경이 먼저 댓글(글쓴이 김학생에게 댓글 알림).
  activeSession = createSession("student-3", "student", "이래경");
  const root = await commentActions.createComment("post-1", {}, commentForm("저도요", []));
  assert.equal(root.success, true);
  sent = [];

  // 박학생이 이래경 댓글에 답글을 달며 김학생(글쓴이)과 이래경(원 댓글 작성자)을 부른다.
  activeSession = createSession("student-2", "student", "박학생");
  const reply = await commentActions.createComment(
    "post-1",
    {},
    commentForm("@김학생 @이래경 같이 가요", ["student-1", "student-3"], { [COMMENT_PARENT_FIELD]: root.commentId! }),
  );
  assert.equal(reply.success, true, JSON.stringify(reply));
  assert.deepEqual(
    sent.map((push) => [push.message.category, push.message.title, push.audience]),
    [["mention", "박학생님이 회원님을 불렀어요", { kind: "profiles", profileIds: ["student-1", "student-3"] }]],
    "글쓴이·원 댓글 작성자 모두 멘션 알림만",
  );

  // 부르지 않은 다음 댓글은 예전대로 글쓴이와 참여자에게 댓글 알림이 간다.
  sent = [];
  await commentActions.createComment("post-1", {}, commentForm("그럼 2시에", []));
  assert.deepEqual(
    sent.map((push) => [push.message.title, push.audience]),
    [
      ["내 글에 새 댓글", { kind: "profiles", profileIds: ["student-1"] }],
      ["새 댓글", { kind: "profiles", profileIds: ["student-3"] }],
    ],
  );
});

test("댓글 고치기: 새로 불린 사람에게만 알리고, 뺀 사람의 줄은 지운다", { concurrency: false }, async (context) => {
  const db = await setup(context);
  activeSession = createSession("student-2", "student", "박학생");
  const created = await commentActions.createComment("post-1", {}, commentForm("@이래경 안녕", ["student-3"]));
  const [first] = await db.select({ contentHtml: comments.contentHtml }).from(comments).where(eq(comments.id, created.commentId!));
  sent = [];

  const edited = await commentActions.updateComment(created.commentId!, "post-1", {
    content: "@이래경 @Stann 안녕",
    expectedHtml: first!.contentHtml,
    mentionIds: ["student-3", "admin-1"],
  });
  assert.equal("success" in edited && edited.success, true, JSON.stringify(edited));
  assert.deepEqual(
    sent.map((push) => [push.message.category, push.audience]),
    [["mention", { kind: "profiles", profileIds: ["admin-1"] }]],
    "이미 불린 이래경에게는 다시 보내지 않는다",
  );
  assert.deepEqual((await mentionRows(db)).map((row) => row.mentionedId).sort(), ["admin-1", "student-3"]);

  sent = [];
  const removed = await commentActions.updateComment(created.commentId!, "post-1", {
    content: "@Stann 안녕",
    expectedHtml: "success" in edited ? edited.contentHtml : "",
    mentionIds: ["admin-1"],
  });
  assert.equal("success" in removed && removed.success, true);
  assert.equal(sent.length, 0);
  assert.deepEqual((await mentionRows(db)).map((row) => row.mentionedId), ["admin-1"]);
});

test("받은 멘션: 학생 홈 카드·업무함 줄은 확인·게시물 열기로 읽음, 댓글 삭제·글 휴지통 뒤에는 빠진다", { concurrency: false }, async (context) => {
  const db = await setup(context);
  activeSession = createSession("student-2", "student", "박학생");
  const a = await commentActions.createComment("post-1", {}, commentForm("좋아요 @김학생 테크노로 준비할게요.", ["student-1"]));
  const b = await commentActions.createComment("post-1", {}, commentForm("@김학생 @Stann 녹음 장비 빌려도 될까요?", ["student-1", "admin-1"]));
  assert.equal(a.success && b.success, true);

  activeSession = createSession("student-1", "student", "김학생");
  let inbox = await mentionActions.getMyUnreadMentions();
  assert.equal(await mentionActions.countMyUnreadMentions(), 2, "업무함 칩 수는 목록과 같은 조건으로 센다");
  assert.deepEqual(inbox.map((item) => [item.commentId, item.authorName, item.postTitle]), [
    [b.commentId, "박학생", "이번 주 연습실 같이 쓰실 분"],
    [a.commentId, "박학생", "이번 주 연습실 같이 쓰실 분"],
  ]);
  assert.equal(inbox[1]!.excerpt, "좋아요 @김학생 테크노로 준비할게요.");

  // 남의 멘션은 읽음으로 바꾸지 못한다.
  activeSession = createSession("admin-1", "admin", "Stann");
  await mentionActions.markMyMentionRead(inbox[0]!.id);
  activeSession = createSession("student-1", "student", "김학생");
  assert.equal((await mentionActions.getMyUnreadMentions()).length, 2);

  // 확인은 그 카드만 읽음.
  await mentionActions.markMyMentionRead(inbox[1]!.id);
  inbox = await mentionActions.getMyUnreadMentions();
  assert.deepEqual(inbox.map((item) => item.commentId), [b.commentId]);

  // 댓글을 지우면 Stann 업무함 줄에서도 빠진다(cascade).
  activeSession = createSession("admin-1", "admin", "Stann");
  assert.equal((await mentionActions.getMyUnreadMentions()).length, 1);
  activeSession = createSession("student-2", "student", "박학생");
  assert.deepEqual(await commentActions.deleteComment(b.commentId!, "post-1"), { success: true });
  activeSession = createSession("admin-1", "admin", "Stann");
  assert.deepEqual(await mentionActions.getMyUnreadMentions(), []);
  assert.equal(await mentionActions.countMyUnreadMentions(), 0, "지운 댓글의 멘션은 세지 않는다");
  activeSession = createSession("student-1", "student", "김학생");
  assert.deepEqual(await mentionActions.getMyUnreadMentions(), []);

  // 글이 휴지통에 가면 그 글의 멘션은 보이지 않고, 게시물을 열면 남은 멘션은 읽음이 된다.
  activeSession = createSession("student-2", "student", "박학생");
  const c = await commentActions.createComment("post-1", {}, commentForm("@김학생 하나 더", ["student-1"]));
  activeSession = createSession("student-1", "student", "김학생");
  assert.equal(await mentionActions.countMyUnreadPostMentions("post-1"), 1);
  await db.update(posts).set({ deletedAt: new Date() }).where(eq(posts.id, "post-1"));
  assert.deepEqual(await mentionActions.getMyUnreadMentions(), []);
  assert.equal(await mentionActions.countMyUnreadMentions(), 0, "휴지통 글의 멘션은 세지 않는다");
  await db.update(posts).set({ deletedAt: null }).where(eq(posts.id, "post-1"));
  assert.deepEqual((await mentionActions.getMyUnreadMentions()).map((item) => item.commentId), [c.commentId]);
  await mentionActions.markMyPostMentionsRead("post-1");
  assert.equal(await mentionActions.countMyUnreadPostMentions("post-1"), 0);
});

test("글 본문: 표식은 서버가 확인한 사람만 남고, 새 글 알림 대신 멘션 알림, 고치면 새로 불린 사람만", { concurrency: false }, async (context) => {
  const db = await setup(context);
  activeSession = createSession("student-1", "student", "김학생");
  const html = `<p>토요일 B룸 ${mentionSpanHtml("student-2", "박학생")} ${mentionSpanHtml("admin-1", "가짜이름")} `
    + `<span data-mention-id="student-archived">@종료학생</span> <span data-mention-id="student-1">@김학생</span> <span data-mention-id="forged">@누구</span></p>`;
  const created = await postActions.createPost({}, form({
    [CREATION_OPERATION_FIELD]: crypto.randomUUID(),
    title: "연습실",
    contentHtml: html,
    boardType: "GENERAL",
    category: "free",
    returnTo: "community-editor",
  }));
  assert.equal(created.success, true, JSON.stringify(created));
  const postId = created.postId!;
  const [stored] = await db.select({ contentHtml: posts.contentHtml, version: posts.version }).from(posts).where(eq(posts.id, postId));
  assert.equal(
    stored!.contentHtml,
    `<p>토요일 B룸 ${mentionSpanHtml("student-2", "박학생")} ${mentionSpanHtml("admin-1", "Stann")} @종료학생 @김학생 @누구</p>`,
    "위조·나 자신·수강 종료 표식은 글자만, 이름은 서버 이름",
  );
  assert.deepEqual(
    sent.map((push) => [push.message.category, push.audience, push.excludeMany ?? null]),
    [
      ["mention", { kind: "profiles", profileIds: ["student-2", "admin-1"] }, null],
      ["community_post", { kind: "everyone" }, ["student-2", "admin-1"]],
    ],
  );

  // 고치기: 박학생은 이미 불렸고, 이래경만 새로. Stann을 빼면 그 줄은 지운다.
  sent = [];
  const nextHtml = `<p>토요일 B룸 ${mentionSpanHtml("student-2", "박학생")} ${mentionSpanHtml("student-3", "이래경")}</p>`;
  const updateForm = form({
    [CREATION_OPERATION_FIELD]: crypto.randomUUID(),
    [POST_BASE_REVISION_FIELD]: String(stored!.version),
    title: "연습실",
    contentHtml: nextHtml,
    [DOCUMENT_SNAPSHOT_FINGERPRINT_FIELD]: createDocumentSnapshotFingerprint({
      kind: "community-post", id: postId, title: "연습실", contentHtml: stored!.contentHtml, noteDate: null,
    }),
  });
  const updated = await postActions.updatePostContent(postId, {}, updateForm);
  assert.equal(updated.success, true, JSON.stringify(updated));
  assert.deepEqual(sent.map((push) => [push.message.category, push.audience]), [["mention", { kind: "profiles", profileIds: ["student-3"] }]]);
  assert.deepEqual(
    (await db.select({ id: communityMentions.mentionedId }).from(communityMentions).where(eq(communityMentions.postId, postId))).map((row) => row.id).sort(),
    ["student-2", "student-3"],
  );
});

test("무음 종류 'mention'은 그 계정의 기기를 받는 사람에서 뺀다(홈 카드는 그대로)", { concurrency: false }, async (context) => {
  const db = await setup(context);
  const now = new Date();
  await db.insert(pushSubscriptions).values([
    { id: "sub-1", profileId: "student-1", endpoint: "https://push.example/1", p256dh: "B".repeat(87), auth: "A".repeat(22), createdAt: now, updatedAt: now },
    { id: "sub-3", profileId: "student-3", endpoint: "https://push.example/3", p256dh: "B".repeat(87), auth: "A".repeat(22), createdAt: now, updatedAt: now },
  ]);
  await db.insert(pushMutedCategories).values({ profileId: "student-1", category: "mention" });
  const targets = await pushStore.listPushTargets(db, { kind: "profiles", profileIds: ["student-1", "student-3"] }, "student-2", "mention");
  assert.deepEqual(targets.map((target) => target.profileId), ["student-3"]);

  activeSession = createSession("student-2", "student", "박학생");
  await commentActions.createComment("post-1", {}, commentForm("@김학생 봐 주세요", ["student-1"]));
  activeSession = createSession("student-1", "student", "김학생");
  assert.equal((await mentionActions.getMyUnreadMentions()).length, 1, "푸시를 꺼도 홈 카드는 보인다");
});

test("수강 종료하면 그 학생을 부른 멘션 기록을 지우고, 글자(칩)는 남는다", { concurrency: false }, async (context) => {
  const db = await setup(context);
  activeSession = createSession("student-2", "student", "박학생");
  const created = await commentActions.createComment("post-1", {}, commentForm("@이래경 @김학생 안녕", ["student-3", "student-1"]));
  activeSession = createSession("admin-1", "admin", "Stann");
  await assert.rejects(studentActions.archiveStudent("student-3"), /REDIRECT:/u);
  assert.deepEqual((await mentionRows(db)).map((row) => row.mentionedId), ["student-1"]);
  const [kept] = await db.select({ contentHtml: comments.contentHtml }).from(comments).where(eq(comments.id, created.commentId!));
  assert.ok(kept!.contentHtml.includes(mentionSpanHtml("student-3", "이래경")));

  // 그 댓글을 고쳐도 이미 있던 수강 종료 학생의 칩은 이름 그대로 남고 다시 기록·알림하지 않는다.
  activeSession = createSession("student-2", "student", "박학생");
  sent = [];
  const edited = await commentActions.updateComment(created.commentId!, "post-1", {
    content: "@이래경 @김학생 안녕하세요",
    expectedHtml: kept!.contentHtml,
    mentionIds: ["student-3", "student-1"],
  });
  assert.equal("success" in edited && edited.success, true);
  if ("success" in edited) assert.ok(edited.contentHtml.includes(mentionSpanHtml("student-3", "이래경")));
  assert.equal(sent.length, 0);
  assert.deepEqual((await mentionRows(db)).map((row) => row.mentionedId), ["student-1"]);
});

test("관리자의 무음 발행은 글·댓글과 홈 멘션을 남기고, 재전송해도 푸시를 보내지 않는다", { concurrency: false }, async (context) => {
  const db = await setup(context);
  activeSession = createSession("admin-1", "admin", "Stann");
  const post = form({
    [CREATION_OPERATION_FIELD]: crypto.randomUUID(),
    title: "연습실",
    contentHtml: `<p>${mentionSpanHtml("student-2", "박학생")} 같이 연습해요.</p>`,
    boardType: "GENERAL",
    category: "free",
    returnTo: "community-editor",
    pushMode: "silent",
  });
  const created = await postActions.createPost({}, post);
  assert.ok(created.postId);
  assert.equal((await db.select().from(posts).where(eq(posts.id, created.postId)))[0]?.title, "연습실");
  post.delete("pushMode");
  assert.equal((await postActions.createPost({}, post)).postId, created.postId);

  const data = commentForm("@이래경 확인해 주세요", ["student-3"], { pushMode: "silent" });
  const comment = await commentActions.createComment("post-1", {}, data);
  assert.ok(comment.commentId);
  assert.equal((await db.select().from(comments).where(eq(comments.id, comment.commentId)))[0]?.postId, "post-1");
  data.delete("pushMode");
  assert.equal((await commentActions.createComment("post-1", {}, data)).commentId, comment.commentId);
  const rows = await mentionRows(db);
  assert.equal(rows.length, 2);
  assert.ok(rows.some((row) => row.commentId === null && row.mentionedId === "student-2"));
  assert.ok(rows.some((row) => row.commentId === comment.commentId && row.mentionedId === "student-3"));
  assert.equal(sent.length, 0);

  const next = await commentActions.createComment("post-1", {}, commentForm("다음 댓글", [], { pushMode: "off" }));
  assert.ok(next.success);
  assert.deepEqual(sent.map((push) => push.audience), [{ kind: "profiles", profileIds: ["student-1"] }]);
});

test("학생이 silent를 보내도 글쓴이와 멘션 대상에게 알린다", { concurrency: false }, async (context) => {
  await setup(context);
  activeSession = createSession("student-2", "student", "박학생");
  const result = await commentActions.createComment("post-1", {}, commentForm("@Stann 질문입니다", ["admin-1"], { pushMode: "silent" }));
  assert.ok(result.success);
  assert.deepEqual(sent.map((push) => push.audience), [
    { kind: "profiles", profileIds: ["admin-1"] },
    { kind: "profiles", profileIds: ["student-1"] },
  ]);
});

test("활동명은 학생 응답과 푸시에서 실명을 가리고 관리자 표시와 편집용 본문을 구분한다", async (context) => {
  const db = await setup(context);
  const html = `<p>안녕 ${mentionSpanHtml("student-2", "박학생")}</p>`;
  const created = await postActions.createPost({}, form({
    [CREATION_OPERATION_FIELD]: crypto.randomUUID(), title: "야간 연습", contentHtml: html,
    boardType: "GENERAL", category: "free", returnTo: "community-editor",
  }));
  const postId = created.postId!;
  const comment = await commentActions.createComment(postId, {}, commentForm("안녕 @박학생", ["student-2"]));
  await db.update(profiles).set({ nickname: "Ocean" }).where(eq(profiles.id, "student-1"));
  await db.update(profiles).set({ nickname: "Wave" }).where(eq(profiles.id, "student-2"));
  const board = { boardType: "GENERAL" as const, category: "free" };
  for (const admin of [false, true]) {
    activeSession = admin ? createSession("admin-1", "admin", "Stann") : createSession("student-3", "student", "이래경");
    const post = await postActions.getPostIncludingTrash(postId);
    const list = await postActions.getCommunityPostPage(board);
    const search = await postActions.searchCommunityPosts({ ...board, query: "Wave" });
    const replies = await commentActions.getCommentsByPost(postId);
    const candidates = await mentionActions.getMentionCandidates();
    const author = admin ? "Ocean (김학생)" : "Ocean";
    const target = admin ? "Wave (박학생)" : "Wave";
    assert.equal(candidates.find((person) => person.id === "student-1")?.name, author);
    for (const row of [post, list.posts.find((row) => row.id === postId), search.posts[0], replies[0]]) {
      assert.equal(row?.authorName, author);
      assert.ok(row?.contentHtml.includes(`@${target}`));
    }
    if (admin) {
      assert.ok(post?.editHtml?.includes("@Wave</span>"));
      assert.doesNotMatch(replies[0]!.editHtml!, /박학생/u);
    } else {
      assert.doesNotMatch(JSON.stringify({ post, list, search, replies, candidates }), /김학생|박학생/u);
      assert.equal((await postActions.searchCommunityPosts({ ...board, query: "박학생" })).posts.length, 0);
    }
  }
  activeSession = createSession("student-2", "student", "박학생");
  const inbox = await mentionActions.getMyUnreadMentions();
  assert.equal(inbox.length, 2);
  assert.doesNotMatch(JSON.stringify(inbox), /김학생|박학생/u);
  assert.ok(inbox.every((item) => item.authorName === "Ocean" && item.excerpt.includes("@Wave")));
  assert.equal((await db.select().from(posts).where(eq(posts.id, postId)))[0]!.contentHtml, html);
  activeSession = createSession("student-1", "student", "김학생");
  const seed = (await postActions.getPostCollabSeed(postId))!;
  assert.doesNotMatch(JSON.stringify([seed, await postActions.getPostRevisions(postId)]), /박학생/u);
  sent = [];
  const update = await postActions.updatePostContent(postId, {}, form({
    [CREATION_OPERATION_FIELD]: crypto.randomUUID(), [POST_BASE_REVISION_FIELD]: String(seed.version),
    title: "연습 변경", contentHtml: seed.contentHtml,
    [DOCUMENT_SNAPSHOT_FINGERPRINT_FIELD]: createDocumentSnapshotFingerprint({
      kind: "community-post", id: postId, title: seed.title, contentHtml: seed.contentHtml, noteDate: null,
    }),
  }));
  assert.equal(update.success, true, JSON.stringify(update));
  const edited = await commentActions.updateComment(comment.commentId!, postId, {
    content: "안녕 @Wave @이래경", mentionIds: ["student-2", "student-3"],
    expectedHtml: (await commentActions.getCommentsByPost(postId))[0]!.contentHtml,
  });
  assert.ok("success" in edited);
  assert.match(JSON.stringify(sent), /Ocean/u);
  assert.doesNotMatch(JSON.stringify(sent), /김학생|박학생/u);
});

test("활동명 저장은 활성 학생 본인만, 관리자·다른 실명·활동명 중복과 숨은 문자 거절", async (context) => {
  const db = await setup(context);
  const { saveNickname } = await import("@/lib/actions/nickname");
  await db.update(profiles).set({ nickname: "DJ Night" }).where(eq(profiles.id, "student-2"));
  await db.update(profiles).set({ displayName: "관리자" }).where(eq(profiles.id, "admin-1"));
  for (const value of ["S taNN", "stann LUMO", "관 리자", "박학생", "DJnight"]) {
    assert.deepEqual(await saveNickname(value), { error: "이미 쓰는 이름입니다." });
  }
  for (const value of ["   ", "a\nb", "a\u200bb", "\u3164", "x".repeat(21)]) assert.ok("error" in await saveNickname(value));
  const names = async () => Object.fromEntries((await db.select().from(profiles)).map((person) => [person.id, person.nickname]));
  const before = await names();
  for (const name of ["김학생", "  Ocean  ", ""]) {
    assert.deepEqual(await saveNickname(name), { success: true });
    assert.deepEqual(await names(), { ...before, "student-1": name.trim() });
  }
  activeSession = createSession("admin-1", "admin", "Stann");
  assert.ok("error" in await saveNickname("Ocean"));
  assert.deepEqual(await names(), { ...before, "student-1": "" });
});

test("커뮤니티 멤버는 받은 멘션을 유지하고 글·댓글·활동명·읽음에 참여한다", async (context) => {
  await setup(context);
  activeSession = createSession("student-2", "student", "박학생");
  const called = await commentActions.createComment("post-1", {}, commentForm("@이래경 안녕", ["student-3"]));
  assert.ok(called.success);
  activeSession = createSession("admin-1", "admin", "Stann");
  assert.ok((await studentActions.changeMemberStatus("student-3", "finish")).ok);
  assert.ok((await mentionActions.getMentionCandidates()).some((candidate) => candidate.id === "student-3"));
  activeSession = createSession("student-3", "student", "이래경");
  assert.equal((await mentionActions.getMyUnreadMentions()).length, 1);
  const { saveNickname } = await import("@/lib/actions/nickname");
  assert.ok("success" in await saveNickname("이전학생"));
  const post = await postActions.createPost({}, form({
    [CREATION_OPERATION_FIELD]: crypto.randomUUID(), title: "연습실", contentHtml: "<p>주말</p>",
    boardType: "GENERAL", category: "free", returnTo: "community-editor",
  }));
  assert.ok(post.success);
  assert.ok((await commentActions.createComment(post.postId!, {}, commentForm("댓글", []))).success);
  const reads = await import("@/lib/actions/postReads");
  await reads.recordPostRead("post-1");
  activeSession = createSession("student-1", "student", "김학생");
  assert.ok("error" in await saveNickname("이전학생"));
  activeSession = createSession("admin-1", "admin", "Stann");
  assert.ok((await reads.getPostReadSummary("post-1"))?.readers.some((row) => row.id === "student-3"));
});
