/**
 * 학생 홈 "오늘 할 것"의 도착한 것(캔버스 Simplify1216 ④)을 격리 D1(실제 D1 SQL)에서 확인한다.
 * - 과제 피드백·디깅 피드백·질문 답변을 실제 도착 시각(피드백·답글이 생긴 시각)으로 읽는다.
 * - 학생 본인 것만 읽고, Stann에게는 빈 목록이다. 학생이 단 답글·답변 완료가 아닌 질문·기간 밖 도착은 뺀다.
 */
import assert from "node:assert/strict";
import { after, before, mock, test, type TestContext } from "node:test";
import type { AuthSession } from "@/lib/auth-guard";
import { and, eq } from "drizzle-orm";
import { assignmentTasks, assignments, diggingFeedbacks, feedbacks, profiles, qnaReplies, studentHomeArrivalReads } from "@/db/schema";
import { CREATION_OPERATION_FIELD } from "@/lib/creation-operation";
import { createIsolatedPortalD1, type IsolatedPortalD1 } from "@/test/isolated-d1";

type PortalTestDb = IsolatedPortalD1["db"];

let activeDb: PortalTestDb | null = null;
let activeSession: AuthSession = createSession("student-1", "student");
let homeActions: typeof import("@/lib/actions/studentHome");
let qna: typeof import("@/lib/actions/qna");

function createSession(id: string, role: "admin" | "student"): AuthSession {
  return { expires: "2099-01-01T00:00:00.000Z", user: { id, role, name: id, email: `${id}@example.com`, image: null } };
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
    redirect: (path: string) => { throw new Error(`예상하지 않은 redirect: ${path}`); },
    notFound: () => { throw new Error("예상하지 않은 notFound"); },
  },
});
mock.module("@/lib/push/notify", { namedExports: { notifyPush: async () => undefined } });

const realFetch = globalThis.fetch;
before(async () => {
  globalThis.fetch = (async (input: unknown) => {
    throw new Error(`테스트 중 외부 요청 금지: ${String(input)}`);
  }) as typeof fetch;
  [homeActions, qna] = await Promise.all([import("@/lib/actions/studentHome"), import("@/lib/actions/qna")]);
});

after(() => {
  globalThis.fetch = realFetch;
  mock.restoreAll();
});

async function setup(context: TestContext): Promise<PortalTestDb> {
  const isolated = await createIsolatedPortalD1();
  activeDb = isolated.db;
  activeSession = createSession("student-1", "student");
  context.after(async () => {
    activeDb = null;
    await isolated.dispose();
  });
  await isolated.db.insert(profiles).values([
    { id: "admin-1", email: "admin-1@example.com", displayName: "Stann", role: "admin" },
    { id: "student-1", email: "student-1@example.com", displayName: "민지", role: "student" },
    { id: "student-2", email: "student-2@example.com", displayName: "준호", role: "student" },
  ]);
  return isolated.db;
}

function form(fields: Record<string, string>): FormData {
  const data = new FormData();
  for (const [key, value] of Object.entries(fields)) data.set(key, value);
  return data;
}

/** Q&A는 작업 기록 trigger가 있어 실제 action으로 만든다(만든 시각은 지금). */
async function ask(studentId: string, title: string): Promise<string> {
  activeSession = createSession(studentId, "student");
  const created = await qna.createQnaThread({}, form({ [CREATION_OPERATION_FIELD]: crypto.randomUUID(), title, contentHtml: "<p>질문</p>" }));
  assert.equal(created.success, true, JSON.stringify(created));
  return created.thread!.id;
}

async function reply(session: AuthSession, threadId: string) {
  activeSession = session;
  const result = await qna.createQnaReply(threadId, {}, form({ [CREATION_OPERATION_FIELD]: crypto.randomUUID(), contentHtml: "<p>답글</p>" }));
  assert.equal(result.success, true, JSON.stringify(result));
}

const HOUR = 60 * 60 * 1000;

test("도착한 과제·디깅 피드백과 답변을 실제 도착 시각순으로, 학생 본인 것만 읽는다", async (context) => {
  const db = await setup(context);
  const now = Date.now();
  const ago = (hours: number) => new Date(now - hours * HOUR);
  await db.insert(assignmentTasks).values({ id: "t-1", studentId: "student-1", title: "믹스셋 분석 1주차", submissionFormat: "TEXT" });
  await db.insert(assignments).values([
    { id: "a-task", studentId: "student-1", taskId: "t-1", textHtml: "<p>냄</p>", submittedAt: ago(24 * 10) },
    { id: "a-free", studentId: "student-1", mediaUrl: "https://youtu.be/abc", submittedAt: ago(24 * 6) },
    { id: "a-old", studentId: "student-1", textHtml: "<p>오래됨</p>", submittedAt: ago(24 * 40) },
    { id: "a-other", studentId: "student-2", textHtml: "<p>남의 것</p>", submittedAt: ago(24 * 6) },
  ]);
  await db.insert(feedbacks).values([
    // 제출은 먼저 했어도 피드백이 늦게 오면 늦게 온 시각으로 정렬한다. 여러 피드백은 가장 최근 것.
    { id: "f-1", assignmentId: "a-task", content: "좋아요", createdAt: ago(24 * 5) },
    { id: "f-2", assignmentId: "a-task", content: "추가", createdAt: ago(3) },
    { id: "f-3", assignmentId: "a-free", content: "들었어요", createdAt: ago(24 * 4) },
    // 홈 기간(14일) 밖에 온 피드백은 홈에 두지 않는다.
    { id: "f-old", assignmentId: "a-old", content: "오래된 피드백", createdAt: ago(24 * 20) },
    { id: "f-other", assignmentId: "a-other", content: "남의 피드백", createdAt: ago(1) },
  ]);
  await db.insert(diggingFeedbacks).values([
    { studentId: "student-1", dugOn: "2026-12-14", body: "좋은 트랙", createdAt: ago(2), updatedAt: ago(2) },
    { studentId: "student-2", dugOn: "2026-12-14", body: "남의 디깅", createdAt: ago(1), updatedAt: ago(1) },
  ]);
  const answered = await ask("student-1", "헤드폰 큐 볼륨은?");
  await reply(createSession("admin-1", "admin"), answered);
  await ask("student-1", "아직 답이 없는 질문");
  const otherThread = await ask("student-2", "남의 질문");
  await reply(createSession("admin-1", "admin"), otherThread);
  const [answer] = await db.select().from(qnaReplies).where(and(eq(qnaReplies.threadId, answered), eq(qnaReplies.authorId, "admin-1")));
  assert.ok(answer?.createdAt);

  activeSession = createSession("student-1", "student");
  const arrivals = await homeActions.getMyHomeArrivals(new Date(now + 1000));
  assert.deepEqual(arrivals.map((arrival) => [arrival.kind, arrival.id, arrival.arrivedAt.getTime()]), [
    // 답변 시각은 Stann의 답글 시각이다.
    ["qnaAnswer", answered, answer.createdAt.getTime()],
    ["diggingFeedback", "2026-12-14", Math.floor(ago(2).getTime() / 1000) * 1000],
    ["assignmentFeedback", "a-task", Math.floor(ago(3).getTime() / 1000) * 1000],
    ["assignmentFeedback", "a-free", Math.floor(ago(24 * 4).getTime() / 1000) * 1000],
  ]);
  assert.equal(arrivals.find((arrival) => arrival.id === "a-task")?.title, "믹스셋 분석 1주차");
  assert.equal(arrivals.find((arrival) => arrival.kind === "diggingFeedback")?.title, "12.14 디깅");

  activeSession = createSession("admin-1", "admin");
  assert.deepEqual(await homeActions.getMyHomeArrivals(new Date(now + 1000)), [], "Stann에게는 학생 홈 도착 목록이 없다");
  activeSession = createSession("student-2", "student");
  assert.deepEqual(
    (await homeActions.getMyHomeArrivals(new Date(now + 1000))).map((arrival) => arrival.id).sort(),
    ["2026-12-14", "a-other", otherThread].sort(),
    "다른 학생은 자기 것만 본다",
  );
});

test("연 것·확인한 도착 항목은 빠지고, 확인 뒤 새로 도착하면 다시 보이며, 남의 항목·관리자는 확인을 남기지 못한다", async (context) => {
  const db = await setup(context);
  const now = Date.now();
  const ago = (hours: number) => new Date(now - hours * HOUR);
  await db.insert(assignments).values([
    { id: "a-1", studentId: "student-1", textHtml: "<p>냄</p>", submittedAt: ago(24 * 3) },
    { id: "a-other", studentId: "student-2", textHtml: "<p>남의 것</p>", submittedAt: ago(24 * 3) },
  ]);
  await db.insert(feedbacks).values([
    { id: "f-1", assignmentId: "a-1", content: "좋아요", createdAt: ago(5) },
    { id: "f-other", assignmentId: "a-other", content: "남의 피드백", createdAt: ago(5) },
  ]);
  await db.insert(diggingFeedbacks).values([
    { studentId: "student-1", dugOn: "2026-12-14", body: "좋은 트랙", createdAt: ago(4), updatedAt: ago(4) },
  ]);
  const answered = await ask("student-1", "헤드폰 큐 볼륨은?");
  await reply(createSession("admin-1", "admin"), answered);
  const otherThread = await ask("student-2", "남의 질문");
  await reply(createSession("admin-1", "admin"), otherThread);

  const ids = async (studentId: string, at = new Date(now + 60_000)) => {
    activeSession = createSession(studentId, "student");
    return (await homeActions.getMyHomeArrivals(at)).map((arrival) => `${arrival.kind}:${arrival.id}`).sort();
  };
  assert.deepEqual(await ids("student-1"), ["assignmentFeedback:a-1", "diggingFeedback:2026-12-14", `qnaAnswer:${answered}`].sort());

  const shown = await homeActions.getMyHomeArrivals();
  const arrived = (id: string) => shown.find((row) => row.id === id)!.arrivedAt;
  // 남의 항목·모르는 종류·관리자는 아무것도 남기지 않는다.
  activeSession = createSession("student-1", "student");
  assert.equal(await homeActions.markMyHomeArrivalSeen("assignmentFeedback", "a-other", arrived("a-1")), false);
  assert.equal(await homeActions.markMyHomeArrivalSeen("qnaAnswer", otherThread, arrived(answered)), false);
  assert.equal(await homeActions.markMyHomeArrivalSeen("diggingFeedback", "2026-12-15", arrived("2026-12-14")), false);
  assert.equal(await homeActions.markMyHomeArrivalSeen("post", "a-1", arrived("a-1")), false);
  activeSession = createSession("admin-1", "admin");
  assert.equal(await homeActions.markMyHomeArrivalSeen("assignmentFeedback", "a-1", arrived("a-1")), false);
  assert.deepEqual(await ids("student-2"), ["assignmentFeedback:a-other", `qnaAnswer:${otherThread}`].sort(), "남의 확인 시도는 그 학생 목록을 바꾸지 않는다");

  // 본인 것은 세 종류 모두 확인하면 빠진다. 같은 항목을 다시 확인해도 한 줄이다.
  activeSession = createSession("student-1", "student");
  assert.equal(await homeActions.markMyHomeArrivalSeen("assignmentFeedback", "a-1", arrived("a-1")), true);
  assert.equal(await homeActions.markMyHomeArrivalSeen("assignmentFeedback", "a-1", arrived("a-1")), true);
  assert.equal(await homeActions.markMyHomeArrivalSeen("diggingFeedback", "2026-12-14", arrived("2026-12-14")), true);
  assert.equal(await homeActions.markMyHomeArrivalSeen("qnaAnswer", answered, arrived(answered)), true);
  assert.deepEqual(await ids("student-1"), []);
  assert.equal((await db.select().from(studentHomeArrivalReads).where(eq(studentHomeArrivalReads.studentId, "student-1"))).length, 3);

  // "확인" 되돌리기는 본인 기록만 지운다. 다른 학생·관리자의 되돌리기는 student-1 목록을 바꾸지 않는다.
  activeSession = createSession("student-2", "student");
  await homeActions.unmarkMyHomeArrivalSeen("qnaAnswer", answered, arrived(answered));
  activeSession = createSession("admin-1", "admin");
  assert.equal(await homeActions.unmarkMyHomeArrivalSeen("qnaAnswer", answered, arrived(answered)), false);
  assert.deepEqual(await ids("student-1"), []);
  assert.equal(await homeActions.unmarkMyHomeArrivalSeen("qnaAnswer", answered, arrived(answered)), true);
  assert.deepEqual(await ids("student-1"), [`qnaAnswer:${answered}`]);
  assert.equal(await homeActions.markMyHomeArrivalSeen("qnaAnswer", answered, arrived(answered)), true);

  // 확인한 뒤 새 피드백이 오면 그 제출은 다시 보인다(디깅·답변은 그대로 빠진 채).
  await db.insert(feedbacks).values({ id: "f-2", assignmentId: "a-1", content: "추가 피드백", createdAt: new Date(now + 30_000) });
  assert.deepEqual(await ids("student-1"), ["assignmentFeedback:a-1"]);
  await db.insert(feedbacks).values({ id: "f-between", assignmentId: "a-1", content: "확인 직전", createdAt: ago(1) });
  await homeActions.markMyHomeArrivalSeen("assignmentFeedback", "a-1", arrived("a-1"));
  const [seen] = await db.select().from(studentHomeArrivalReads).where(eq(studentHomeArrivalReads.itemId, "a-1"));
  assert.equal(seen.seenAt.getTime(), arrived("a-1").getTime(), "보지 못한 피드백은 확인하지 않는다");
  const [latest] = await homeActions.getMyHomeArrivals();
  assert.ok(await homeActions.markMyHomeArrivalSeen("assignmentFeedback", "a-1", latest.arrivedAt));
  await homeActions.markMyHomeArrivalSeen("assignmentFeedback", "a-1", arrived("a-1"));
  assert.equal(await homeActions.unmarkMyHomeArrivalSeen("assignmentFeedback", "a-1", arrived("a-1")), false);
  assert.deepEqual(await ids("student-1"), []);
});
