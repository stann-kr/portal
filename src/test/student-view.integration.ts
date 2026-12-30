/**
 * "학생 시선으로 보기"의 권한과 쓰기 불변식. proxy·Auth.js session·Next 요청 저장소·`createDbContext()`·격리 D1을 모두 실제로 지난다.
 */
import assert from "node:assert/strict";
// Next의 요청 저장소를 쓰는 module보다 먼저 불러온다.
import { archive, ORIGIN, portalRequest, seedLogin, setWorkerEnv, throughProxy, type PortalRequest } from "@/test/portal-request";
import { after, before, mock, test, type TestContext } from "node:test";
import { sql } from "drizzle-orm";
import { assignmentRecurrences, assignmentTasks, posts, privateNotes, pushNotices, pushNoticeRecipients, surveys } from "@/db/schema";
import { CREATION_OPERATION_FIELD } from "@/lib/creation-operation";
import { PRIVATE_NOTE_BASE_REVISION_FIELD } from "@/lib/private-note-continuity";
import { STUDENT_VIEW_HEADER, STUDENT_VIEW_URL_HEADER, STUDENT_VIEW_WRITE_MESSAGE } from "@/lib/student-view";
import { createIsolatedPortalD1, type IsolatedPortalD1 } from "@/test/isolated-d1";

type Actions = {
  guard: typeof import("@/lib/auth-guard");
  client: typeof import("@/db/client");
  atomic: typeof import("@/lib/document-lifecycle-atomic");
  notes: typeof import("@/lib/actions/privateNotes");
  noteViews: typeof import("@/lib/actions/noteViews");
  tasks: typeof import("@/lib/actions/assignmentTasks");
  assignments: typeof import("@/lib/actions/assignments");
  digging: typeof import("@/lib/actions/digging");
  names: typeof import("@/lib/actions/digging-names");
  playlists: typeof import("@/lib/actions/digging-playlists");
  posts: typeof import("@/lib/actions/posts");
  postReads: typeof import("@/lib/actions/postReads");
  comments: typeof import("@/lib/actions/comments");
  qna: typeof import("@/lib/actions/qna");
  notices: typeof import("@/lib/actions/pushNotices");
  home: typeof import("@/lib/actions/studentHome");
  items: typeof import("@/lib/actions/unifiedItems");
  calendar: typeof import("@/lib/actions/calendarSync");
  memos: typeof import("@/lib/actions/instructorMemos");
  briefs: typeof import("@/lib/actions/today-lesson-briefs");
  choice: typeof import("@/lib/actions/studentView");
  r2: typeof import("@/lib/r2");
  token: typeof import("@/app/api/collab/token/route");
};
let app: Actions;

before(async () => {
  app = {
    guard: await import("@/lib/auth-guard"),
    client: await import("@/db/client"),
    atomic: await import("@/lib/document-lifecycle-atomic"),
    notes: await import("@/lib/actions/privateNotes"),
    noteViews: await import("@/lib/actions/noteViews"),
    tasks: await import("@/lib/actions/assignmentTasks"),
    assignments: await import("@/lib/actions/assignments"),
    digging: await import("@/lib/actions/digging"),
    names: await import("@/lib/actions/digging-names"),
    playlists: await import("@/lib/actions/digging-playlists"),
    posts: await import("@/lib/actions/posts"),
    postReads: await import("@/lib/actions/postReads"),
    comments: await import("@/lib/actions/comments"),
    qna: await import("@/lib/actions/qna"),
    notices: await import("@/lib/actions/pushNotices"),
    home: await import("@/lib/actions/studentHome"),
    items: await import("@/lib/actions/unifiedItems"),
    calendar: await import("@/lib/actions/calendarSync"),
    memos: await import("@/lib/actions/instructorMemos"),
    briefs: await import("@/lib/actions/today-lesson-briefs"),
    choice: await import("@/lib/actions/studentView"),
    r2: await import("@/lib/r2"),
    token: await import("@/app/api/collab/token/route"),
  };
});
after(() => mock.restoreAll());

type Db = IsolatedPortalD1["db"];
type World = { db: Db; admin: string; one: string; two: string; outside: string[]; thread: string };

const NOTE = "11111111-1111-4111-8111-111111111111";
const OTHER_NOTE = "22222222-2222-4222-8222-222222222222";

async function createWorld(context: TestContext): Promise<World> {
  const isolated = await createIsolatedPortalD1();
  /** 앱 밖으로 나간 쓰기(R2·공동 편집 room). */
  const outside: string[] = [];
  setWorkerEnv({
    DB: isolated.binding,
    BUCKET: { head: async () => null, get: async () => null, put: async (key: string) => { outside.push(`put ${key}`); return { size: 1 }; }, delete: async () => { outside.push("delete"); } },
    DOC_ROOMS: {
      idFromName: (name: string) => name,
      get: (id: string) => ({ fetch: async (_url: string, init?: RequestInit) => {
        if (init?.method !== "GET") outside.push(`room ${id}`);
        return Response.json({ epoch: 0, state: null, contributors: [] });
      } }),
    },
  });
  context.after(async () => { setWorkerEnv(null); await isolated.dispose(); });
  const { db } = isolated;
  const admin = await seedLogin(db, "admin-1", "admin");
  const one = await seedLogin(db, "student-1", "student");
  const two = await seedLogin(db, "student-2", "student");
  await db.insert(privateNotes).values([
    { id: NOTE, studentId: "student-1", authorId: "admin-1", title: "하나의 노트", contentHtml: "<p>본문</p>" },
    { id: OTHER_NOTE, studentId: "student-2", authorId: "admin-1", title: "둘의 노트", contentHtml: "<p>본문</p>" },
  ]);
  await db.insert(assignmentRecurrences).values({ id: "weekly", studentId: "student-1", title: "매일 연습", submissionFormat: "TEXT", startDate: "2026-12-01", weekdays: 127, dueTime: "23:59", createdById: "admin-1" });
  await db.insert(assignmentTasks).values({ id: "task-1", studentId: "student-1", title: "과제", submissionFormat: "TEXT", createdById: "admin-1" });
  await db.insert(posts).values({ id: "post-1", authorId: "admin-1", category: "general", boardType: "GENERAL", title: "글", contentHtml: "<p>글</p>" });
  await db.insert(pushNotices).values({ id: "notice-1", requestId: "request-1", body: "내용", authorId: "admin-1", createdAt: new Date() });
  await db.insert(pushNoticeRecipients).values({ noticeId: "notice-1", studentId: "student-1" });
  // 질문은 학생이 실제로 등록한다(표시가 없는 보통 요청의 쓰기는 그대로 된다).
  const asked = await portalRequest({ cookie: one }, () => app.qna.createQnaThread({}, form({ title: "질문", contentHtml: "<p>질문</p>" })));
  assert.equal(asked.success, true, asked.error);
  outside.length = 0;
  return { db, admin, one, two, outside, thread: asked.thread!.id };
}

/** DB의 모든 표를 그대로 읽는다. 쓰기 0건은 이 값이 같다는 뜻이다. */
async function dump(db: Db, except: string[] = []): Promise<Record<string, unknown[]>> {
  const tables = await db.all<{ name: string }>(sql`SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE '\\_cf%' ESCAPE '\\' AND name NOT LIKE 'sqlite%' ORDER BY name`);
  const names = tables.map(({ name }) => name).filter((name) => !except.includes(name));
  const rows = await db.$client.batch(names.map((name) => db.$client.prepare(`SELECT * FROM "${name}"`)) as never);
  return Object.fromEntries(names.map((name, index) => [name, rows[index]!.results]));
}

const viewing = (cookie: string, studentId = "student-1"): PortalRequest => ({ cookie, path: `/dashboard/student?viewAs=${studentId}` });

function form(values: Record<string, string>): FormData {
  const data = new FormData();
  data.set(CREATION_OPERATION_FIELD, crypto.randomUUID());
  for (const [key, value] of Object.entries(values)) data.set(key, value);
  return data;
}
const noteForm = (contentHtml: string) => form({ title: "하나의 노트", contentHtml, noteDate: "2026-12-29", collabEpoch: "0", [PRIVATE_NOTE_BASE_REVISION_FIELD]: "1" });

test("학생이 주소·header·Referer에 다른 학생을 적어도 본인 권한 그대로이고 저장도 된다", { concurrency: false }, async (context) => {
  const { db, one } = await createWorld(context);
  await portalRequest({
    cookie: one, path: "/dashboard/student?viewAs=student-2",
    headers: { [STUDENT_VIEW_HEADER]: "student-2", [STUDENT_VIEW_URL_HEADER]: "admin-1", referer: `${ORIGIN}/dashboard/student?viewAs=student-2` },
  }, async () => {
    const session = await app.guard.requireAuth();
    assert.equal(session.user.id, "student-1");
    assert.equal(session.studentView, undefined);
    assert.equal((await app.guard.resolveStudentView()).kind, "none");
    assert.deepEqual((await app.notes.getPrivateNotes("student-1", { fullContent: false })).map((note) => note.id), [NOTE]);
    await assert.rejects(app.notes.getPrivateNote(OTHER_NOTE), /Unauthorized/);
    await assert.rejects(app.choice.getStudentViewChoice("/dashboard/admin", ""), /Admin only/);
    assert.ok((await app.digging.getOrSeedColumns("student-1")).length > 0);
  });
  assert.ok((await dump(db)).digging_columns!.length > 0, "학생 본인의 쓰기는 막지 않는다");
});

test("관리자는 주소·header·Referer 가운데 하나만 있어도 그 학생의 보기 전용이고, 서로 다르면 거절한다", { concurrency: false }, async (context) => {
  const { admin } = await createWorld(context);
  const only: PortalRequest[] = [
    viewing(admin),
    { cookie: admin, path: "/api/media/x", headers: { [STUDENT_VIEW_HEADER]: "student-1" } },
    { cookie: admin, path: "/api/media/x", headers: { referer: `${ORIGIN}/community?viewAs=student-1` } },
  ];
  for (const request of only) {
    await portalRequest(request, async () => {
      const session = await app.guard.requireAuth();
      assert.deepEqual([session.user.id, session.user.role, session.studentView], ["student-1", "student", true]);
      await assert.rejects(app.guard.requireAdmin(), /Admin only/);
      await assert.rejects(app.memos.getNoteMemoHead(NOTE), /Admin only/);
      await assert.rejects(app.briefs.getTodayLessonBriefs(["student-1"], new Date()), /Admin only/);
      await assert.rejects(app.noteViews.getNoteViews([NOTE]), /Admin only/);
      await assert.rejects(app.notes.getPrivateNote(OTHER_NOTE), /Unauthorized/);
    });
  }
  const conflicting = { ...viewing(admin), headers: { [STUDENT_VIEW_HEADER]: "student-2" } };
  await portalRequest(conflicting, async () => {
    assert.equal((await app.guard.resolveStudentView()).kind, "ended");
    await assert.rejects(app.guard.requireAuth(), /Unauthorized/);
  });
  // 다른 사이트의 Referer는 표시가 아니다.
  await portalRequest({ cookie: admin, path: "/dashboard/admin", headers: { referer: "https://evil.test/?viewAs=student-1" } }, async () => {
    assert.equal((await app.guard.requireAdmin()).user.id, "admin-1");
  });
});

test("보기 전용 요청은 화면 열기·기록·저장·직접 쓰기 모두 0건이고, 동시에 처리한 관리자 저장은 성공한다", { concurrency: false }, async (context) => {
  const { db, admin, outside, thread } = await createWorld(context);
  await db.insert(surveys).values({
    id: "survey-1", requestId: "survey-1", title: "설문", status: "OPEN", createdById: "admin-1",
    openedAt: new Date(), createdAt: new Date(), updatedAt: new Date(),
  });
  const { recordSurveyView } = await import("@/lib/actions/surveys");
  const before = await dump(db);
  const view = portalRequest(viewing(admin), async () => {
    // 열기: 회차 만들기·기본 열 만들기·원격 동기화는 건너뛰고 있는 행만 읽는다.
    assert.deepEqual((await app.tasks.getMyAssignmentTasks()).map((task) => task.id), ["task-1"]);
    await app.items.getMyInitialCalendar(null);
    await app.calendar.syncAndGetExternalItems({});
    assert.deepEqual(await app.digging.getOrSeedColumns("student-1"), []);
    assert.equal((await app.notes.getPrivateNote(NOTE))?.title, "하나의 노트");
    assert.equal((await app.posts.getPostIncludingTrash("post-1"))?.title, "글");
    assert.equal((await app.qna.getQnaThreadIncludingTrash(thread))?.title, "질문");
    // 자동 기록은 조용히 아무것도 하지 않는다.
    await app.noteViews.recordNoteView(NOTE);
    await app.postReads.recordPostRead("post-1");
    await recordSurveyView("survey-1");
    assert.equal(await app.postReads.clearCommunityUnread(Math.floor(Date.now() / 1000), [{ postId: "post-1", boundaryIds: "[]" }]), false);
    await app.postReads.recordCommunityPostView("post-1", Math.floor(Date.now() / 1000), []);
    await app.notices.markPushNoticeRead("notice-1");
    assert.equal(await app.home.markMyHomeArrivalSeen("qna", thread, new Date()), false);
    // 누른 저장은 이유를 돌려준다.
    const refused = [
      await app.notes.updatePrivateNote(NOTE, {}, noteForm("<p>몰래</p>")),
      await app.notes.trashPrivateNote(NOTE, crypto.randomUUID(), 1),
      await app.comments.createComment("post-1", {}, form({ content: "댓글" })),
      await app.qna.createQnaThread({}, form({ title: "새 질문", contentHtml: "<p>질문</p>" })),
      await app.assignments.submitAssignment({}, form({ mediaUrl: "https://example.test/mix", text: "" })),
      await app.names.createDiggingName("student-1", { kind: "ARTIST", name: "이름" } as never),
    ];
    for (const result of refused) assert.equal((result as { error?: string }).error, STUDENT_VIEW_WRITE_MESSAGE);
    // 디깅: 트랙·칸·기본 열·가져오기·아티스트·레이블·플레이리스트의 추가·고치기·지우기·되돌리기가 모두 막힌다.
    const { digging, names, playlists } = app;
    const any = {} as never;
    const boardWrites: (() => Promise<unknown>)[] = [
      () => digging.addDiggingColumn(any), () => digging.updateDiggingColumn("c", { name: "x" }), () => digging.moveDiggingColumn("c", "up"),
      () => digging.deleteDiggingColumn("c"), () => digging.createDiggingTrack(any), () => digging.updateDiggingTrackValue("t", "c", any),
      () => digging.deleteDiggingTrack("t"), () => digging.restoreDiggingTrack(any), () => digging.importDiggingTracks([]),
      () => names.updateDiggingName("student-1", "n", any), () => names.deleteDiggingName("student-1", "n", 1), () => names.restoreDiggingName("student-1", any),
      () => playlists.createDiggingPlaylist("student-1", any), () => playlists.updateDiggingPlaylist("student-1", "p", any),
      () => playlists.deleteDiggingPlaylist("student-1", "p"), () => playlists.restoreDiggingPlaylist("student-1", any),
    ];
    for (const write of boardWrites) {
      const outcome = await write().then((result) => (result as { error?: string }).error, (error: Error) => error.name);
      assert.ok(outcome === STUDENT_VIEW_WRITE_MESSAGE || outcome === "StudentViewReadOnlyError", `${write}: ${outcome}`);
    }
    // action을 거치지 않은 쓰기도 실행 직전에 막힌다.
    const database = app.client.createDb();
    const context = app.client.createDbContext();
    const readOnly = { name: "StudentViewReadOnlyError" };
    const insert = sql`INSERT INTO digging_columns (id, user_id, name, column_type, sort_order) VALUES ('x', 'student-1', 'x', 'TEXT', 1) RETURNING id`;
    await assert.rejects(async () => database.all(insert), (error: Error) => (error.cause as Error | undefined ?? error).name === readOnly.name);
    await assert.rejects(app.atomic.executeDocumentStatementsAtomically(context, [
      { query: "SELECT 1", params: [] }, { query: "DELETE FROM private_notes WHERE id = ?", params: [NOTE] },
    ]), readOnly);
    assert.equal(context.kind, "d1");
    if (context.kind === "d1") {
      await assert.rejects(async () => context.db.$client.exec("DELETE FROM private_notes"), readOnly);
      await assert.rejects(async () => context.db.$client.prepare("WITH x AS (SELECT 1) UPDATE private_notes SET title = 'x'").run(), readOnly);
    }
    const storage = await app.r2.getAudioPeaksStorage();
    await assert.rejects(storage.putIfAbsent("media/final/11111111-1111-4111-8111-111111111111", "{}"));
  });
  const edit = portalRequest({ cookie: admin, path: `/dashboard/notes/${NOTE}` }, () => app.notes.updatePrivateNote(NOTE, {}, noteForm("<p>관리자가 고침</p>")));
  const [, saved] = await Promise.all([view, edit]);
  assert.equal(saved.success, true, saved.error);

  // 달라진 것은 관리자가 고친 노트 하나의 저장(본문·이력·접수 기록)뿐이다.
  const saves = ["private_notes", "private_note_revisions", "document_operation_ledger"];
  assert.deepEqual(await dump(db, saves), Object.fromEntries(Object.entries(before).filter(([name]) => !saves.includes(name))));
  const added = (await dump(db)).document_operation_ledger!.slice(before.document_operation_ledger!.length) as { actor_id: string; resource_id: string }[];
  assert.deepEqual(added.map((row) => [row.actor_id, row.resource_id]), [["admin-1", NOTE]]);
  const [note] = await db.select().from(privateNotes).where(sql`id = ${NOTE}`);
  assert.equal(note!.contentHtml, "<p>관리자가 고침</p>");
  assert.deepEqual(outside.filter((write) => write.startsWith("put")), []);
});

test("공동 편집은 보기 탭에서 연결 없는 읽기이고, 같은 때 관리자 탭은 쓰기 연결을 받는다", { concurrency: false }, async (context) => {
  const { db, admin, outside } = await createWorld(context);
  // room이 D1보다 뒤처진 상태: 보통 발급은 room을 고친다.
  const ask = (headers: Record<string, string>, body: object) => portalRequest({ cookie: admin, headers }, async (passed) =>
    app.token.POST(new Request(`${ORIGIN}/api/collab/token`, { method: "POST", headers: passed, body: JSON.stringify(body) })), { skipProxy: true });
  const [viewed, edited] = await Promise.all([
    ask({ [STUDENT_VIEW_HEADER]: "student-1" }, { key: `note:${NOTE}` }),
    ask({}, { key: `note:${NOTE}` }),
  ]);
  const read = await viewed.json() as Record<string, unknown>;
  assert.deepEqual([read.collab, read.mode, read.userId, "token" in read], [false, "read", "student-1", false]);
  const write = await edited.json() as Record<string, unknown>;
  assert.deepEqual([write.collab, write.mode, write.userId], [true, "write", "admin-1"]);
  assert.equal((await ask({ referer: `${ORIGIN}/dashboard/notes/${NOTE}?viewAs=student-1` }, { key: "draft:qna-thread:student-1:new" })).status, 403);
  assert.deepEqual(outside, []);
  assert.equal((await db.select().from(privateNotes)).length, 2);
});

test("수강이 끝났거나 없는 학생이면 관리자로 되돌아가지 않고 거절한다", { concurrency: false }, async (context) => {
  const { db, admin } = await createWorld(context);
  await archive(db, "student-1");
  const before = await dump(db);
  for (const studentId of ["student-1", "nobody", "admin-1", "%20"]) {
    await portalRequest(viewing(admin, studentId), async () => {
      assert.equal((await app.guard.resolveStudentView()).kind, "ended", studentId);
      assert.equal(await app.guard.getActiveAuthSession(), null);
      await assert.rejects(app.guard.requireAdmin(), /Unauthorized/);
      assert.equal((await app.notes.updatePrivateNote(NOTE, {}, noteForm("<p>x</p>"))).error, STUDENT_VIEW_WRITE_MESSAGE);
      await assert.rejects(async () => app.client.createDb().run(sql`DELETE FROM private_notes`));
      // 다른 학생으로 바꿀 목록은 실제 관리자에게 준다.
      assert.deepEqual((await app.choice.getStudentViewChoice("/dashboard/student", "")).students.map((student) => student.id), ["student-2"]);
    });
  }
  assert.deepEqual(await dump(db), before);
});

type Page = (props: never) => Promise<unknown>;

/** 서버 page·layout을 요청 안에서 그려 어디로 보내는지, 닫힌 안내로 끝나는지 본다. */
async function openPage(request: PortalRequest, page: Page, props: object = {}): Promise<string> {
  return portalRequest({ method: "GET", ...request }, async () => {
    try {
      const element = await page({ params: Promise.resolve({ pageId: NOTE, surveyId: "survey-1" }), searchParams: Promise.resolve({}), ...props } as never);
      return (element as { type?: { name?: string } } | null)?.type?.name ?? "화면";
    } catch (error) {
      const [kind, , url] = String((error as { digest?: string }).digest).split(";");
      if (kind !== "NEXT_REDIRECT") throw error;
      return url!;
    }
  });
}

test("서버 화면의 이동은 보기 표시를 이어 붙이고, 보는 중에 수강이 끝나면 어디로도 보내지 않고 닫는다", { concurrency: false }, async (context) => {
  const { db, admin, one } = await createWorld(context);
  const pages = {
    guideTrash: (await import("@/app/(app)/dashboard/guide/trash/page")).default as Page,
    guideHistory: (await import("@/app/(app)/dashboard/guide/[pageId]/history/page")).default as Page,
    surveyNew: (await import("@/app/(app)/community/surveys/new/page")).default as Page,
    surveyEdit: (await import("@/app/(app)/community/surveys/[surveyId]/edit/page")).default as Page,
    password: (await import("@/app/(auth)/account/password/page")).default as Page,
    login: (await import("@/app/(auth)/login/page")).default as Page,
    home: (await import("@/app/(app)/dashboard/student/page")).default as Page,
    digging: (await import("@/app/(app)/dashboard/student/digging/page")).default as Page,
    notes: (await import("@/app/(app)/dashboard/student/notes/page")).default as Page,
    guideLayout: (await import("@/app/(app)/dashboard/guide/layout")).default as Page,
  };
  // 관리자 전용 화면 → 학생의 자리.
  const moves: [keyof typeof pages, string, string][] = [
    ["guideTrash", "/dashboard/guide/trash", "/dashboard/guide"],
    ["guideHistory", `/dashboard/guide/${NOTE}/history`, `/dashboard/guide/${NOTE}`],
    ["surveyNew", "/community/surveys/new", "/community/surveys"],
    ["surveyEdit", "/community/surveys/survey-1/edit", "/community/surveys/survey-1"],
    ["password", "/account/password", "/dashboard/student"],
    ["login", "/login", "/dashboard/student"],
  ];
  for (const [name, path, target] of moves) {
    assert.equal(await openPage({ cookie: admin, path: `${path}?viewAs=student-1` }, pages[name]), `${target}?viewAs=student-1`, name);
    // 실제 학생은 표시를 적어도 보통 이동 그대로다.
    assert.equal(await openPage({ cookie: one, path: `${path}?viewAs=student-2` }, pages[name]), target, name);
  }
  assert.equal(await openPage({ cookie: admin, path: "/dashboard/guide" }, pages.home), "/dashboard/admin");
  assert.equal(await openPage({ cookie: admin, path: "/account/password" }, pages.password), "/dashboard/admin");

  // 보던 탭에서 메뉴를 누른 요청: 주소·header·Referer가 모두 방금 수강을 마친 학생을 가리킨다.
  await archive(db, "student-1");
  const headers = { [STUDENT_VIEW_HEADER]: "student-1", referer: `${ORIGIN}/dashboard/student?viewAs=student-1` };
  for (const [name, page] of Object.entries(pages)) {
    assert.equal(await openPage({ cookie: admin, path: "/dashboard/student/notes?viewAs=student-1", headers }, page), "StudentViewEnded", name);
  }
});

test("proxy: 보기 탭의 화면 이동은 표시를 유지하고 관리자 화면은 학생의 홈으로 보낸다", { concurrency: false }, async (context) => {
  const { admin, one } = await createWorld(context);
  const location = async (request: PortalRequest) => (await throughProxy({ method: "GET", ...request })).response.headers.get("location");
  const target = (path: string) => `${ORIGIN}${path}`;
  const referer = { referer: `${ORIGIN}/dashboard/student?viewAs=student-1` };
  assert.equal(await location({ cookie: admin, path: "/dashboard/admin/operations?viewAs=student-1" }), target("/dashboard/student?viewAs=student-1"));
  assert.equal(await location({ cookie: admin, path: "/dashboard/student/notes?q=a", headers: referer }), target("/dashboard/student/notes?q=a&viewAs=student-1"));
  assert.equal(await location({ cookie: admin, path: "/dashboard/student/assignments?task=t&viewAs=student-1" }), target("/dashboard/student?section=workspace&view=assignments&task=t&viewAs=student-1"));
  assert.equal(await location(viewing(admin)), null);
  // 돌아가기는 Referer 없이 여는 관리자 주소다.
  assert.equal(await location({ cookie: admin, path: "/dashboard/admin" }), null);
  // 밖에서 적어 보낸 주소 표시 header는 판정 전에 지운다.
  const forged = { cookie: admin, method: "GET", path: "/dashboard/admin", headers: { [STUDENT_VIEW_URL_HEADER]: "student-1" } };
  assert.equal(await location(forged), null);
  assert.equal((await throughProxy(forged)).headers.get(STUDENT_VIEW_URL_HEADER), null);
  // 학생에게는 표시가 아무 뜻도 없다.
  assert.equal(await location({ cookie: one, path: "/dashboard/student/notes", headers: referer }), null);
});
