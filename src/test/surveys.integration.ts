import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { eq, sql } from "drizzle-orm";
import { before, mock, test, type TestContext } from "node:test";
import type { AuthSession } from "@/lib/auth-guard";
import { d1DrizzleFor } from "@/db/d1-drizzle";
import { profiles, surveyAnswers, surveyQuestions, surveyResponses, surveys, surveyViews } from "@/db/schema";
import { queryCommunityUnread } from "@/lib/community-unread";
import type { PushMessage } from "@/lib/push/messages";
import type { PushAudience } from "@/lib/push/notify";
import { createIsolatedPortalD1, type IsolatedPortalD1 } from "@/test/isolated-d1";

/**
 * 커뮤니티 설문의 권한·응답 횟수·질문 편집과 결과 공개 범위를 격리 D1에서 확인한다.
 */
type PortalTestDb = IsolatedPortalD1["db"];

let activeDb: PortalTestDb | null = null;
let activeSession: AuthSession = createSession("admin-1", "admin");
let sent: { audience: PushAudience; message: PushMessage }[] = [];
let actions: typeof import("@/lib/actions/surveys");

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
mock.module("@/lib/push/notify", {
  namedExports: {
    notifyPush: async (audience: PushAudience, message: PushMessage) => {
      sent.push({ audience, message });
    },
  },
});

before(async () => {
  actions = await import("@/lib/actions/surveys");
});

const as = (id: string, role: "admin" | "student" = "student") => {
  activeSession = createSession(id, role);
};

const QUESTIONS = [
  { kind: "SINGLE", prompt: "레슨 시간은 어떤가요?", required: true, options: ["짧다", "알맞다", "길다"] },
  { kind: "MULTI", prompt: "더 다루고 싶은 것", required: false, options: ["믹싱", "선곡", "장비"] },
  { kind: "SCALE", prompt: "만족도", required: true, scaleMinLabel: "별로", scaleMaxLabel: "아주 좋음" },
  { kind: "TEXT", prompt: "하고 싶은 말", required: false },
];

async function setup(context: TestContext, questions: unknown = QUESTIONS, repeatable = false) {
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
    { id: "student-2", email: "student-2@example.com", displayName: "박학생", role: "student" },
  ]);
  as("admin-1", "admin");
  const created = await actions.createSurvey({ survey: { title: "12월 레슨 설문", questions, repeatable }, closesAt: "", operationId: crypto.randomUUID() });
  if (!created.success) throw new Error(created.error);
  const edit = await actions.getSurveyForEdit(created.surveyId);
  assert.ok(edit);
  const opened = await actions.setSurveyStatus({ surveyId: created.surveyId, version: edit.version, status: "OPEN" });
  assert.equal(opened.success, true);
  return { db: isolated.db, surveyId: created.surveyId, questions: edit.questions };
}

test("설문 권한: 학생은 만들기·결과·남의 응답을 못 하고, 관리자는 응답할 수 없으며, 닫힌 설문에는 쓸 수 없다", { concurrency: false }, async (context) => {
  const { db, surveyId, questions } = await setup(context);
  assert.equal(sent.length, 1, "처음 열 때 수강 중 학생에게 한 번 알린다");
  assert.deepEqual(sent[0]!.audience, { kind: "profiles", profileIds: ["student-1", "student-2"] });
  const answers = { [questions[0]!.id]: 1, [questions[2]!.id]: 4 };

  as("student-1");
  await assert.rejects(actions.createSurvey({ survey: { title: "x", questions: QUESTIONS }, closesAt: "", operationId: crypto.randomUUID() }), /Admin only/u);
  await assert.rejects(actions.getSurveyResults(surveyId), /Admin only/u);
  await assert.rejects(actions.setSurveyStatus({ surveyId, version: 2, status: "CLOSED" }), /Admin only/u);
  assert.equal((await actions.submitSurveyResponse({ surveyId, publicResults: false, answers })).success, true);
  // 학생은 자기 응답만 읽는다: 다른 학생은 학생 1의 답을 받지 못한다.
  as("student-2");
  assert.equal((await actions.getSurveyForStudent(surveyId))?.answers, null);
  // 필수 질문을 빼면 거부한다.
  assert.equal((await actions.submitSurveyResponse({ surveyId, publicResults: false, answers: { [questions[2]!.id]: 3 } })).success, false);

  as("admin-1", "admin");
  await assert.rejects(actions.submitSurveyResponse({ surveyId, publicResults: false, answers }), /Forbidden/u);
  await assert.rejects(actions.getSurveyForStudent(surveyId), /Forbidden/u);
  const quiet = await actions.createSurvey({ survey: { title: "두 번째 설문", questions: QUESTIONS }, closesAt: "", operationId: crypto.randomUUID() });
  assert.ok(quiet.success);
  for (const [index, status] of ["OPEN", "CLOSED", "OPEN"].entries()) {
    assert.ok((await actions.setSurveyStatus({ surveyId: quiet.surveyId, version: index + 1, status, pushMode: index === 0 ? "silent" : "send" })).success);
  }
  assert.equal(sent.length, 2, "첫 답 알림 외에 처음 열 때 끈 푸시를 다시 열 때 보내지 않는다");
  const edit = await actions.getSurveyForEdit(surveyId);
  assert.equal((await actions.setSurveyStatus({ surveyId, version: edit!.version, status: "CLOSED" })).success, true);

  as("student-2");
  const closed = await actions.submitSurveyResponse({ surveyId, publicResults: false, answers });
  assert.deepEqual(closed, { success: false, error: "마감된 설문입니다." });
  as("student-1");
  assert.equal((await actions.submitSurveyResponse({ surveyId, publicResults: false, answers: { ...answers, [questions[2]!.id]: 1 } })).success, false, "마감 뒤에는 고칠 수도 없다");
  assert.deepEqual((await db.select({ studentId: surveyResponses.studentId }).from(surveyResponses)).map((row) => row.studentId), ["student-1"]);
});

test("한 학생 한 응답: 다시 내면 답을 바꾸고, 결과에는 학생 id·이름·응답 id·시각이 없으며, 응답 뒤에도 질문을 추가할 수 있다", { concurrency: false }, async (context) => {
  const { db, surveyId, questions } = await setup(context);
  const [single, multi, scale, text] = questions;

  as("student-1");
  assert.deepEqual(await actions.submitSurveyResponse({ surveyId, publicResults: false, answers: { [single!.id]: 0, [scale!.id]: 2, [text!.id]: "첫 답" } }), { success: true, updated: false });
  assert.deepEqual(await actions.submitSurveyResponse({ surveyId, publicResults: false, answers: { [single!.id]: 1, [multi!.id]: [2, 0], [scale!.id]: 5, [text!.id]: "고친 답" } }), { success: true, updated: true });
  as("student-2");
  assert.equal((await actions.submitSurveyResponse({ surveyId, publicResults: false, answers: { [single!.id]: 1, [scale!.id]: 4, [text!.id]: "장비 얘기도 해 주세요" } })).success, true);
  assert.equal((await db.select().from(surveyResponses)).length, 2, "학생마다 응답 한 줄");
  assert.equal((await db.select().from(surveyAnswers)).length, 7, "고친 응답의 이전 답은 남지 않는다");
  as("student-1");
  assert.deepEqual((await actions.getSurveyForStudent(surveyId))?.answers, {
    [single!.id]: 1, [multi!.id]: [0, 2], [scale!.id]: 5, [text!.id]: "고친 답",
  });

  as("admin-1", "admin");
  await markLegacyResponses();
  const results = await actions.getSurveyResults(surveyId);
  assert.ok(results);
  assert.equal(results.responseCount, 2);
  assert.equal(results.targetCount, 2);
  const serialized = JSON.stringify(results);
  for (const hidden of ["student-1", "student-2", "김학생", "박학생", "submitted", "updatedAt", ...(await db.select({ id: surveyResponses.id }).from(surveyResponses)).map((row) => row.id)]) {
    assert.equal(serialized.includes(hidden), false, `결과에 ${hidden}이 없다`);
  }
  assert.deepEqual(results.questions.map((question) => question.kind === "TEXT" ? [...question.texts].sort() : question.kind === "SCALE" ? [question.counts, question.average] : question.options.map((option) => option.count)), [
    [0, 2, 0],
    [1, 0, 1],
    [[0, 0, 0, 1, 1], 4.5],
    ["고친 답", "장비 얘기도 해 주세요"],
  ]);
  assert.equal(JSON.stringify(await actions.listSurveys()).includes("student-"), false);

  const edit = (await actions.getSurveyForEdit(surveyId))!;
  const changed = await actions.updateSurvey({ surveyId, version: edit.version, closesAt: "",
    survey: { title: "12월 레슨 설문(수정)", questions: [...edit.questions, { kind: "TEXT", prompt: "추가 질문" }] } });
  assert.ok(changed.success);
  assert.equal((await actions.getSurveyForEdit(surveyId))?.questions[0]?.id, single!.id, "질문은 그대로");
});

test("첫 응답을 쓰기 직전 문항이 교체되면 응답과 답을 모두 취소한다", async (context) => {
  const { db, surveyId, questions } = await setup(context);
  // 검증을 마친 학생 요청과 실제 쓰기 사이에 관리자 저장을 먼저 끝낸다.
  activeDb = d1DrizzleFor(new Proxy(db.$client, {
    get(target, property) {
      if (property === "batch") return async (queries: Parameters<typeof target.batch>[0]) => {
        activeDb = db;
        as("admin-1", "admin");
        const changed = await actions.updateSurvey({
          surveyId, version: 2, closesAt: "",
          survey: { title: "수정", questions: [{ kind: "TEXT", prompt: "새 질문", required: true }] },
        });
        assert.equal(changed.success, true);
        return target.batch(queries);
      };
      const value = Reflect.get(target, property);
      return typeof value === "function" ? value.bind(target) : value;
    },
  }));
  as("student-1");
  const result = await actions.submitSurveyResponse({ surveyId, publicResults: false, answers: { [questions[0]!.id]: 0, [questions[2]!.id]: 5 } });
  as("admin-1", "admin");
  assert.equal((await actions.getSurveyForEdit(surveyId))?.questions[0]?.prompt, "새 질문");
  assert.deepEqual([result.success, await db.select().from(surveyResponses), await db.select().from(surveyAnswers)], [false, [], []]);
});

test("저장된 설문과 내용이 다른 같은 요청은 새 초안을 성공 처리하지 않는다", async (context) => {
  await setup(context);
  const input = { survey: { title: "새 설문", questions: QUESTIONS, showNames: false, publicResults: true }, closesAt: "", operationId: crypto.randomUUID() };
  const created = await actions.createSurvey(input);
  assert.ok(created.success);
  assert.deepEqual(await actions.createSurvey({ ...input, survey: { ...input.survey, title: "  새  설문 " } }), created);
  const changed = { ...input.survey, questions: [{ kind: "TEXT", prompt: "바꾼 질문" }] };
  assert.equal((await actions.createSurvey({ ...input, survey: changed })).success, false);
  assert.equal((await actions.createSurvey({ ...input, closesAt: "2099-12-01T12:00" })).success, false);
  assert.equal((await actions.getSurveyForEdit(created.surveyId))?.questions[0]?.prompt, QUESTIONS[0]!.prompt);
  const [draft] = await requireActiveDb().select().from(surveys).where(eq(surveys.id, created.surveyId));
  assert.deepEqual([draft?.showNames, draft?.publicResults, draft?.repeatable], [true, true, false]);
  as("student-1");
  assert.equal(await actions.getPublicSurveyResults(created.surveyId), null);
});

test("다른 의견: 고른 답에 덧붙이거나 의견만으로 필수 질문에 답하고, 결과에는 선택 수와 의견이 따로 모인다", { concurrency: false }, async (context) => {
  const { surveyId, questions } = await setup(context);
  const [single, , scale] = questions;
  as("student-1");
  const noted = { [single!.id]: { choice: 1, note: "가끔은 더 길게" }, [scale!.id]: { choice: null, note: "아직 모르겠어요" } };
  assert.equal((await actions.submitSurveyResponse({ surveyId, publicResults: false, answers: noted })).success, true);
  assert.deepEqual((await actions.getSurveyForStudent(surveyId))?.answers, noted);
  as("student-2");
  assert.equal((await actions.submitSurveyResponse({ surveyId, publicResults: false, answers: { [single!.id]: { choice: null, note: "  " }, [scale!.id]: 3 } })).success, false, "빈 의견은 답이 아니다");
  as("admin-1", "admin");
  await markLegacyResponses();
  const [first, , third] = (await actions.getSurveyResults(surveyId))!.questions;
  assert.ok(first?.kind === "SINGLE" && third?.kind === "SCALE");
  assert.deepEqual([first.options.map((option) => option.count), first.notes, third.counts, third.notes], [[0, 1, 0], ["가끔은 더 길게"], [0, 0, 0, 0, 0], ["아직 모르겠어요"]]);
});

test("예시와 직접 입력 선택지는 응답이 생긴 뒤에도 더할 수 있고, 받은 답을 지우지 않으며 직접 쓴 답을 따로 센다", { concurrency: false }, async (context) => {
  const { surveyId, questions } = await setup(context);
  const [single, multi, scale] = questions;
  as("student-1");
  assert.equal((await actions.submitSurveyResponse({ surveyId, publicResults: false, answers: { [single!.id]: 1, [scale!.id]: 4 } })).success, true);
  as("admin-1", "admin");
  const before = (await actions.getSurveyForEdit(surveyId))!;
  const next = before.questions.map((question, index) => (index < 2 ? { ...question, help: "예: 단톡방", otherLabel: "기타" } : question));
  const save = (list: unknown) => actions.updateSurvey({ surveyId, version: before.version, closesAt: "", survey: { title: before.title, questions: list } });
  assert.equal((await save([{ ...next[0]!, otherLabel: "짧다" }, ...next.slice(1)])).success, false, "선택지와 같은 이름은 거부한다");
  assert.equal((await save(next)).success, true);
  as("student-2");
  const seen = (await actions.getSurveyForStudent(surveyId))!;
  assert.deepEqual(seen.questions.map((question) => [question.id, question.help, question.otherLabel]).slice(0, 3),
    [[single!.id, "예: 단톡방", "기타"], [multi!.id, "예: 단톡방", "기타"], [scale!.id, "", ""]]);
  assert.equal((await actions.submitSurveyResponse({ surveyId, publicResults: false, answers: {
    [single!.id]: { choice: null, note: "그때그때 다름" }, [multi!.id]: { choice: [0], note: "녹음" }, [scale!.id]: 5 } })).success, true);
  as("admin-1", "admin");
  await markLegacyResponses();
  const [first, second] = (await actions.getSurveyResults(surveyId))!.questions;
  assert.ok(first?.kind === "SINGLE" && second?.kind === "MULTI");
  assert.deepEqual([first.options.map((option) => option.count), first.notes], [[0, 1, 0, 1], ["그때그때 다름"]]);
  assert.deepEqual([second.options.map((option) => option.count), second.notes], [[1, 0, 0, 1], ["녹음"]]);
  const edit = (await actions.getSurveyForEdit(surveyId))!;
  assert.ok((await actions.updateSurvey({ surveyId, version: edit.version, closesAt: "", survey: {
    ...edit, questions: edit.questions.map((item) => ({ ...item, otherLabel: "" })),
  } })).success);
  const removed = (await actions.getSurveyResults(surveyId))!.questions[0];
  assert.ok(removed?.kind === "SINGLE" && removed.options.at(-1)?.removed);
  as("student-2");
  const mine = (await actions.getSurveyForStudent(surveyId))!;
  assert.ok(mine.questions[0]?.needsReselection);
  assert.deepEqual(mine.answers, { [multi!.id]: [0], [scale!.id]: 5 });
});

test("응답 뒤 하나 고르기를 여러 개로 넓히면 받은 답이 남고, 옛 화면의 답도 받으며, 되돌릴 수는 없다", { concurrency: false }, async (context) => {
  const { surveyId, questions } = await setup(context);
  const [single, , scale] = questions;
  const submit = (choice: unknown) => actions.submitSurveyResponse({ surveyId, publicResults: false, answers: { [single!.id]: choice, [scale!.id]: 4 } });
  as("student-1");
  assert.equal((await submit(1)).success, true);
  as("student-2");
  assert.equal((await submit({ choice: 0, note: "가끔" })).success, true);
  as("admin-1", "admin");
  const kinds = async (kind: string) => {
    const edit = (await actions.getSurveyForEdit(surveyId))!;
    return actions.updateSurvey({ surveyId, version: edit.version, closesAt: "", survey: { title: edit.title, questions: edit.questions.map((question, index) => index ? question : { ...question, kind }) } });
  };
  assert.equal((await kinds("TEXT")).success, false);
  assert.equal((await kinds("MULTI")).success, true);
  assert.equal((await kinds("SINGLE")).success, false);
  as("student-2");
  const mine = (await actions.getSurveyForStudent(surveyId))!;
  assert.equal(mine.questions[0]?.id, single!.id);
  assert.deepEqual(mine.answers?.[single!.id], { choice: [0], note: "가끔" });
  assert.equal((await submit(0)).success, true, "넓히기 전 화면이 보낸 답");
  assert.equal((await submit([0, 1])).success, true);
  as("admin-1", "admin");
  const [first] = (await actions.getSurveyResults(surveyId))!.questions;
  assert.ok(first?.kind === "MULTI");
  assert.deepEqual(first.options.slice(0, 2).map((option) => option.count), [1, 2]);
});

// 새 응답은 항상 이름과 함께 받는다. 이전 버전에서 이름 없이 받은 행의 읽기 보호를 확인한다.
async function markLegacyResponses() {
  await requireActiveDb().update(surveyResponses).set({ named: false });
}

async function changeVisibility(surveyId: string, publicResults: boolean) {
  as("admin-1", "admin");
  const survey = await actions.getSurveyForEdit(surveyId);
  assert.ok(survey);
  const result = await actions.updateSurvey({ surveyId, version: survey.version, closesAt: "", survey: { ...survey, publicResults } });
  assert.ok(result.success);
}

test("먼저 받은 익명 답은 설정을 바꿔도 익명이고, 다시 낼 때만 그때의 안내를 따른다", async (context) => {
  const { db, surveyId, questions } = await setup(context);
  const answers = { [questions[0]!.id]: 1, [questions[2]!.id]: 4, [questions[3]!.id]: "이전 답" };
  as("student-1");
  assert.ok((await actions.submitSurveyResponse({ surveyId, publicResults: false, answers })).success);
  await markLegacyResponses();
  const [response] = await db.select().from(surveyResponses);
  assert.equal(response!.named, false);
  await changeVisibility(surveyId, false);
  const before = await actions.getSurveyResults(surveyId);
  assert.ok(before);
  assert.deepEqual(before.people, []);
  assert.equal(before.anonymousCount, 1);
  assert.ok(!(await actions.setSurveyResponseAck(response!.id, response!.updatedAt.getTime(), true)).success);
  for (const hidden of ["student-1", "김학생", response!.id, "submittedAt"]) {
    assert.ok(!JSON.stringify(before).includes(hidden));
  }
  as("student-1");
  activeSession.studentView = true;
  const preview = await actions.getSurveyForStudent(surveyId);
  assert.deepEqual([preview?.answers, preview?.previouslyNamed, preview?.submittedAt], [null, null, null]);
  const listing = (await actions.listSurveys()).surveys[0];
  assert.deepEqual([listing?.responded, listing?.responseCount], [false, 0]);
  as("student-1");
  const seen = await actions.getSurveyForStudent(surveyId);
  assert.deepEqual([seen?.publicResults, seen?.previouslyNamed], [false, false]);
  const edited = { ...answers, [questions[3]!.id]: "새 답" };
  assert.deepEqual(await actions.submitSurveyResponse({ surveyId, publicResults: false, answers: edited }), { success: true, updated: true });
  as("admin-1", "admin");
  const after = await actions.getSurveyResults(surveyId);
  assert.equal(after?.people[0]?.name, "김학생");
  assert.deepEqual(after?.people[0]?.answers, edited);
  assert.deepEqual(after?.readSummary?.names?.unread.map(({ name }) => name), ["박학생"]);
  assert.equal((await db.select().from(surveyResponses))[0]?.named, true);
  assert.equal((await db.select().from(surveys))[0]?.showNames, true);
  const person = after!.people[0]!;
  const ack = (on: boolean) => actions.setSurveyResponseAck(person.responseId!, person.submittedAt.getTime(), on);
  assert.ok((await ack(true)).success);
  assert.equal((await actions.getSurveyResults(surveyId))?.people[0]?.acked, true);
  assert.ok((await ack(false)).success);
  assert.equal((await actions.getSurveyResults(surveyId))?.people[0]?.acked, false);
  assert.ok((await ack(true)).success);
  as("student-1");
  assert.doesNotMatch(JSON.stringify(await actions.getSurveyForStudent(surveyId)), /acked|responseId/u);
  assert.ok((await actions.submitSurveyResponse({ surveyId, publicResults: false, answers })).success);
  as("admin-1", "admin");
  assert.ok(!(await ack(true)).success);
  assert.equal((await actions.getSurveyResults(surveyId))?.people[0]?.acked, false);
});

test("화면 안내와 다른 설정은 저장 직전 바뀌어도 거부하고 이전 답을 보존한다", async (context) => {
  const { db, surveyId, questions } = await setup(context);
  const answers = { [questions[0]!.id]: 1, [questions[2]!.id]: 4 };
  const refused = { success: false, error: "답을 보는 사람이 바뀌었습니다. 쓴 답은 남아 있으니 새로 고쳐 안내를 확인한 뒤 다시 보내 주세요." };
  await changeVisibility(surveyId, true);
  as("student-1");
  assert.deepEqual(await actions.submitSurveyResponse({ surveyId, publicResults: false, answers }), refused);
  assert.deepEqual(await db.select().from(surveyResponses), []);
  assert.ok((await actions.submitSurveyResponse({ surveyId, publicResults: true, answers })).success);
  const shared = await actions.getPublicSurveyResults(surveyId);
  assert.equal(shared?.people[0]?.name, "김학생");
  assert.doesNotMatch(JSON.stringify(shared), /박학생|student-|readSummary|unanswered|@/u);
  activeDb = d1DrizzleFor(new Proxy(db.$client, {
    get(target, property) {
      if (property === "batch") return async (queries: Parameters<typeof target.batch>[0]) => {
        activeDb = db;
        await changeVisibility(surveyId, false);
        return target.batch(queries);
      };
      const value = Reflect.get(target, property);
      return typeof value === "function" ? value.bind(target) : value;
    },
  }));
  const edited = { ...answers, [questions[0]!.id]: 0 };
  assert.deepEqual(await actions.submitSurveyResponse({ surveyId, publicResults: true, answers: edited }), refused);
  as("student-1");
  assert.deepEqual(await actions.submitSurveyResponse({ surveyId, publicResults: true, answers: edited }), refused);
  assert.deepEqual((await actions.getSurveyForStudent(surveyId))?.answers, answers);
  assert.equal((await db.select().from(surveyResponses))[0]?.named, true);
});

test("이름 없는 응답이 섞이면 미응답자도 감추고 이름 있는 응답만 사람별로 보낸다", async (context) => {
  const { db, surveyId, questions } = await setup(context);
  await db.insert(profiles).values({ id: "student-3", email: "student-3@example.com", displayName: "최학생", nickname: "디제이" });
  const answers = { [questions[0]!.id]: 1, [questions[2]!.id]: 4, [questions[3]!.id]: "익명 글" };
  as("student-1");
  assert.ok((await actions.submitSurveyResponse({ surveyId, publicResults: false, answers })).success);
  await markLegacyResponses();
  as("student-3");
  assert.ok((await actions.submitSurveyResponse({ surveyId, publicResults: false, answers: {
    ...answers, [questions[0]!.id]: { choice: 1, note: "의견" }, [questions[3]!.id]: "공개 글",
  } })).success);
  as("admin-1", "admin");
  const result = await actions.getSurveyResults(surveyId);
  assert.ok(result);
  assert.deepEqual(result.readSummary, { count: 2, names: null });
  assert.doesNotMatch(JSON.stringify(result), /김학생|박학생|student-/u);
  assert.deepEqual(result.people.map((person) => person.name), ["디제이 (최학생)"]);
  assert.equal(result.people[0]?.answers[questions[3]!.id], "공개 글");
  const [first, , , last] = result.questions;
  assert.ok(first?.kind === "SINGLE" && last?.kind === "TEXT");
  assert.deepEqual([first.options[1]?.count, first.notes, last.texts], [2, [], ["익명 글"]]);
});

const CONDITIONAL = [
  { ...QUESTIONS[0], otherLabel: "기타" },
  { ...QUESTIONS[1], required: true, otherLabel: "직접 입력", showIf: { question: 0, options: [0, 2], other: true } },
  { ...QUESTIONS[2], showIf: { question: 1, options: [1], other: true } },
  { ...QUESTIONS[3], showIf: { question: 0, options: [0], other: false } },
];

test("이어진 조건에서 보이는 필수 질문만 검사하고 숨은 답은 저장·집계하지 않는다", async (context) => {
  const { db, surveyId, questions } = await setup(context, CONDITIONAL);
  const [single, multi, scale, text] = questions.map((question) => question.id);
  assert.ok(single && multi && scale && text);
  const send = (answers: unknown) => actions.submitSurveyResponse({ surveyId, publicResults: false, answers });
  as("student-1");
  assert.ok((await send({ [single]: 1, [multi]: [1], [scale]: 6, [text]: "숨은 답" })).success);
  assert.deepEqual((await actions.getSurveyForStudent(surveyId))?.answers, { [single]: 1 });
  as("student-2");
  assert.equal((await send({ [single]: 2 })).success, false);
  assert.equal((await send({ [single]: 0, [multi]: [0, 1] })).success, false);
  assert.equal((await send({ [single]: { choice: null, note: "기타 답" } })).success, false);
  assert.equal((await send({ [single]: 0, [multi]: { choice: [0], note: "추가 답" } })).success, false);
  assert.ok((await send({ [single]: 0, [multi]: [0, 1], [scale]: 5 })).success);
  as("admin-1", "admin");
  await markLegacyResponses();
  const results = await actions.getSurveyResults(surveyId);
  assert.ok(results);
  assert.deepEqual(results.questions.map((question) => [question.eligible, question.answered]), [[2, 2], [1, 1], [1, 1], [1, 0]]);
  assert.equal(results.questions[3]?.conditionLabels, "‘짧다’를");
  assert.deepEqual(results.people, []);
  const serialized = JSON.stringify(results);
  for (const hidden of ["숨은 답", "김학생", "박학생", "student-1", "student-2", ...(await db.select().from(surveyResponses)).map((row) => row.id)]) {
    assert.equal(serialized.includes(hidden), false);
  }
});

test("답을 바꿔 다시 내면 조건이 풀린 질문의 옛 답과 그 답에 딸린 답을 지운다", async (context) => {
  const { db, surveyId, questions } = await setup(context, CONDITIONAL);
  const [single, multi, scale, text] = questions.map((question) => question.id);
  assert.ok(single && multi && scale && text);
  as("student-1");
  const send = (answers: unknown) => actions.submitSurveyResponse({ surveyId, publicResults: false, answers });
  assert.ok((await send({ [single]: 0, [multi]: { choice: [0], note: "그 외" }, [scale]: 4, [text]: "이전 답" })).success);
  assert.equal((await db.select().from(surveyAnswers)).length, 4);
  assert.deepEqual(await send({ [single]: 2, [multi]: [0] }), { success: true, updated: true });
  assert.deepEqual((await actions.getSurveyForStudent(surveyId))?.answers, { [single]: 2, [multi]: [0] });
  assert.ok((await send({ [single]: 1 })).success);
  assert.equal((await db.select().from(surveyAnswers)).length, 1);
  as("admin-1", "admin");
  const results = await actions.getSurveyResults(surveyId);
  assert.deepEqual(results?.people[0]?.answers, { [single]: 1 });
  assert.deepEqual(results?.questions.map((question) => question.eligible), [1, 0, 0, 0]);
});

test("잘못된 기준·선택지를 거부하고 응답 뒤에는 조건과 기준 직접 입력을 잠근다", async (context) => {
  const { db, surveyId, questions } = await setup(context, CONDITIONAL);
  const edit = await actions.getSurveyForEdit(surveyId);
  assert.ok(edit);
  const save = (list: unknown) => actions.updateSurvey({
    surveyId, version: edit.version, closesAt: "", survey: { title: edit.title, questions: list },
  });
  const change = (index: number, showIf: unknown) => save(questions.map((item, i) => i === index ? { ...item, showIf } : item));
  for (const showIf of [
    { question: 1, options: [0], other: false },
    { question: 2, options: [0], other: false },
    { question: 0, options: [3], other: false },
    { question: 0, options: [], other: false },
    { question: 0, options: [0], other: "false" },
    "손상된 조건",
  ]) assert.equal((await change(1, showIf)).success, false);
  assert.equal((await change(0, { question: 1, options: [0], other: false })).success, false);
  assert.equal((await change(3, { question: 2, options: [0], other: false })).success, false);
  as("student-1");
  assert.ok((await actions.submitSurveyResponse({ surveyId, publicResults: false, answers: { [questions[0]!.id]: 1 } })).success);
  as("admin-1", "admin");
  assert.equal((await change(1, { question: 0, options: [2], other: true })).success, false);
  assert.equal((await change(1, null)).success, false);
  const removed = await save([{ ...questions[0], otherLabel: "" }, ...questions.slice(1)]);
  assert.ok(!removed.success);
  assert.match(removed.error, /직접 입력/u);
  assert.ok((await change(1, { question: 0, options: [2, 0], other: true })).success);
  for (const showIf of ["{", JSON.stringify({ question: 99, options: [0], other: false })]) {
    await db.update(surveyQuestions).set({ showIf });
    const corrupted = await actions.getSurveyForEdit(surveyId);
    assert.ok(corrupted);
    assert.ok(corrupted.questions.every((item) => item.showIf === null));
  }
});

async function changeRepeatable(surveyId: string, repeatable: boolean, publicResults = false) {
  as("admin-1", "admin");
  const survey = await actions.getSurveyForEdit(surveyId);
  assert.ok(survey);
  return actions.updateSurvey({ surveyId, version: survey.version, closesAt: "", survey: { ...survey, repeatable, publicResults } });
}

test("여러 번 설문은 같은 요청을 한 번만 저장하고 새 응답마다 관리자에게 알린다", async (context) => {
  const { db, surveyId, questions } = await setup(context, [QUESTIONS[3]]);
  assert.ok((await changeRepeatable(surveyId, true, true)).success);
  as("student-1");
  sent = [];
  const id = questions[0]!.id;
  assert.equal(await actions.getPublicSurveyResults(surveyId), null);
  const first = { surveyId, publicResults: true, answers: { [id]: "첫 글" }, entryKey: crypto.randomUUID() };
  assert.equal((await actions.submitSurveyResponse({ ...first, entryKey: "오류" })).success, false);
  const pair = await Promise.all([actions.submitSurveyResponse(first), actions.submitSurveyResponse(first)]);
  assert.ok(pair.every((result) => result.success));
  assert.equal(sent.length, 1);
  assert.deepEqual(sent[0]?.audience, { kind: "role", role: "admin" });
  const message = sent[0]!.message;
  assert.deepEqual([message.category, message.title, message.body], ["community_post", "12월 레슨 설문", "김학생님이 답을 보냈습니다"]);
  assert.ok((await actions.submitSurveyResponse({ ...first, entryKey: crypto.randomUUID(), answers: { [id]: "둘째 글" } })).success);
  assert.ok((await actions.submitSurveyResponse(first)).success);
  assert.equal((await actions.submitSurveyResponse({ ...first, answers: { [id]: "덮어쓰기" } })).success, false);
  assert.equal(sent.length, 2);
  assert.equal((await db.select().from(surveyResponses)).length, 2);
  await db.update(profiles).set({ nickname: "활동명" }).where(eq(profiles.id, "student-1"));
  const shared = await actions.getPublicSurveyResults(surveyId);
  assert.ok(shared);
  assert.deepEqual(shared.people.map((entry) => [entry.name, entry.answers[id]]), [["활동명", "둘째 글"], ["활동명", "첫 글"]]);
  assert.doesNotMatch(JSON.stringify(shared), /김학생|박학생|student-|@|readSummary|unanswered|studentId|email|targetCount/u);
  assert.equal(shared.questions[0]?.answered, 2);
  activeSession.studentView = true;
  assert.equal(await actions.getPublicSurveyResults(surveyId), null);
  as("student-1");
  const mine = await actions.getSurveyForStudent(surveyId);
  assert.equal(mine?.answers, null);
  assert.deepEqual(mine?.history.map((item) => item.answers[id]), ["둘째 글", "첫 글"]);
  const [item] = (await actions.listSurveys()).surveys;
  assert.deepEqual([item?.responded, item?.responseCount], [false, 2]);
  as("student-2");
  assert.deepEqual((await actions.getSurveyForStudent(surveyId))?.history, []);
  as("admin-1", "admin");
  const results = await actions.getSurveyResults(surveyId);
  assert.deepEqual([results?.responseCount, results?.respondentCount, results?.readSummary?.count], [2, 1, 1]);
  assert.deepEqual(results?.people.map((item) => item.answers[id]), ["둘째 글", "첫 글"]);
  const latest = results!.people[0]!;
  assert.ok((await actions.setSurveyResponseAck(latest.responseId!, latest.submittedAt.getTime(), true)).success);
  assert.deepEqual((await actions.getSurveyResults(surveyId))?.people.map((person) => person.acked), [true, false]);
  const closed = await actions.setSurveyStatus({ surveyId, version: results!.version, status: "CLOSED" });
  assert.ok(closed.success);
  as("student-2");
  assert.equal((await actions.getPublicSurveyResults(surveyId))?.responseCount, 2);
  const published = JSON.stringify(await actions.getPublicSurveyResults(surveyId));
  assert.doesNotMatch(published, /acked|responseId/u);
  assert.ok(!published.includes(latest.responseId!));
  await changeVisibility(surveyId, false);
  as("student-2");
  assert.equal(await actions.getPublicSurveyResults(surveyId), null);
  as("admin-1", "admin");
  assert.ok((await actions.deleteSurvey({ surveyId, version: closed.version + 1 })).success);
  const [trash] = await actions.getTrashedSurveys();
  assert.equal(trash?.responseCount, 2);
  assert.ok((await actions.changeTrashedSurvey(surveyId, trash!.version, "purge")).success);
  assert.deepEqual([await db.select().from(surveyResponses), await db.select().from(surveyAnswers)], [[], []]);
});

test("한 번 설문은 답을 고치고 여러 번으로 전환한 뒤에는 응답이 있으면 되돌릴 수 없다", async (context) => {
  const { db, surveyId, questions } = await setup(context, [QUESTIONS[3]]);
  const id = questions[0]!.id;
  const send = (text: string) => actions.submitSurveyResponse({ surveyId, publicResults: false, answers: { [id]: text } });
  assert.ok((await changeRepeatable(surveyId, true)).success);
  assert.ok((await changeRepeatable(surveyId, false)).success);
  as("student-1");
  sent = [];
  assert.ok((await send("처음")).success);
  assert.deepEqual(await send("수정"), { success: true, updated: true });
  assert.equal(sent.length, 1, "첫 답만 알린다");
  assert.equal(await actions.getPublicSurveyResults(surveyId), null);
  assert.equal((await changeRepeatable(surveyId, false, true)).success, false);
  assert.ok((await changeRepeatable(surveyId, true)).success);
  as("student-1");
  assert.equal((await send("이전 화면")).success, false);
  assert.ok((await actions.submitSurveyResponse({ surveyId, publicResults: false, answers: { [id]: "추가" }, entryKey: crypto.randomUUID() })).success);
  assert.deepEqual((await actions.getSurveyForStudent(surveyId))?.history.map((item) => item.answers[id]), ["추가", "수정"]);
  assert.equal((await changeRepeatable(surveyId, false)).success, false);
  assert.equal((await db.select().from(surveyResponses)).length, 2);
});

test("여러 번 설문은 첫 답과 설정 변경의 경합을 막고 이전 이름 없는 답을 보호한다", async (context) => {
  const { db, surveyId, questions } = await setup(context, [QUESTIONS[3]], true);
  sent = [];
  const send = (answer: string) => actions.submitSurveyResponse({
    surveyId, publicResults: false, answers: { [questions[0]!.id]: answer }, entryKey: crypto.randomUUID(),
  });
  // 비어 있는 설문을 한 번으로 바꾸는 사이에 첫 답이 들어온다.
  activeDb = d1DrizzleFor(new Proxy(db.$client, {
    get(target, property) {
      if (property === "batch") return async (queries: Parameters<typeof target.batch>[0]) => {
        activeDb = db;
        as("student-1");
        assert.ok((await send("하나")).success);
        as("admin-1", "admin");
        return target.batch(queries);
      };
      const value = Reflect.get(target, property);
      return typeof value === "function" ? value.bind(target) : value;
    },
  }));
  const changed = await changeRepeatable(surveyId, false);
  assert.ok(!changed.success);
  assert.match(changed.error, /응답이 있어/u);
  assert.equal((await actions.getSurveyForEdit(surveyId))?.repeatable, true);
  as("student-1");
  assert.ok((await send("둘")).success);
  await markLegacyResponses();
  assert.equal((await actions.getSurveyForStudent(surveyId))?.history.length, 2);
  activeSession.studentView = true;
  assert.equal((await send("학생 시선")).success, false);
  assert.equal(sent.length, 2);
  assert.deepEqual((await actions.getSurveyForStudent(surveyId))?.history, []);
  assert.equal((await actions.listSurveys()).surveys[0]?.responseCount, 0);
  as("admin-1", "admin");
  const results = await actions.getSurveyResults(surveyId);
  assert.ok(results);
  assert.deepEqual([results.people, results.readSummary?.names, results.respondentCount, results.anonymousCount], [[], null, null, 2]);
  const question = results.questions[0]!;
  assert.ok(question.kind === "TEXT");
  assert.deepEqual(question.texts.sort(), ["둘", "하나"]);
  const data = JSON.stringify(results);
  assert.doesNotMatch(data, /김학생|student-1|submitted|updatedAt|studentId|entryKey/iu);
  for (const row of await db.select().from(surveyResponses)) {
    assert.ok(!data.includes(row.id) && !data.includes(row.entryKey));
  }
  assert.equal((await changeRepeatable(surveyId, true, true)).success, false);
  as("student-2");
  assert.ok((await actions.submitSurveyResponse({ surveyId, publicResults: false, answers: { [question.id]: "공개" }, entryKey: crypto.randomUUID() })).success);
  as("admin-1", "admin");
  const mixed = await actions.getSurveyResults(surveyId);
  assert.deepEqual([mixed?.people.length, mixed?.respondentCount, mixed?.readSummary?.names], [1, null, null]);
});

test("설문 읽음은 학생 본인이 열 때만 한 번 남고 새 설문은 닫거나 읽으면 빠진다", async (context) => {
  const { db, surveyId, questions } = await setup(context);
  const unread = (id = "student-1", preview = false) => queryCommunityUnread(db, id, preview);
  const views = () => db.select().from(surveyViews);
  assert.deepEqual(await unread("admin-1"), []);
  assert.deepEqual(await unread("student-1", true), []);
  await actions.recordSurveyView(surveyId);
  const draft = await actions.createSurvey({ survey: { title: "초안", questions: QUESTIONS }, closesAt: "", operationId: crypto.randomUUID() });
  assert.ok(draft.success);
  assert.equal((await actions.getSurveyResults(draft.surveyId))?.readSummary, null);
  as("student-1");
  activeSession.studentView = true;
  await actions.recordSurveyView(surveyId);
  as("student-1");
  await actions.recordSurveyView(draft.surveyId);
  await actions.getSurveyForStudent(surveyId);
  assert.deepEqual(await views(), []);
  assert.deepEqual((await unread()).map((row) => row.postId), [`survey:${surveyId}`]);
  await actions.recordSurveyView(surveyId);
  const first = await views();
  assert.deepEqual(first.map((row) => row.profileId), ["student-1"]);
  await actions.recordSurveyView(surveyId);
  assert.deepEqual(await views(), first);
  assert.deepEqual(await unread(), []);
  assert.equal((await unread("student-2")).length, 1);
  assert.ok((await actions.listSurveys()).surveys.every((row) => !("readCount" in row)));

  as("admin-1", "admin");
  await db.update(profiles).set({ nickname: "뮤직" }).where(eq(profiles.id, "student-1"));
  const summary = (await actions.getSurveyResults(surveyId))?.readSummary;
  assert.deepEqual(summary?.names?.readers.map(({ name, answered }) => [name, answered]), [["뮤직 (김학생)", false]]);
  assert.deepEqual(summary?.names?.unread.map(({ name }) => name), ["박학생"]);
  assert.equal((await actions.listSurveys()).surveys.find((row) => row.id === surveyId)?.readCount, 1);
  assert.ok((await actions.setSurveyStatus({ surveyId, version: 2, status: "CLOSED" })).success);
  assert.deepEqual(await unread("student-2"), []);
  assert.ok((await actions.setSurveyStatus({ surveyId, version: 3, status: "OPEN" })).success);
  assert.deepEqual(await unread(), []);
  assert.equal((await unread("student-2")).length, 1);
  as("student-2");
  const answers = { [questions[0]!.id]: 1, [questions[2]!.id]: 4 };
  assert.ok((await actions.submitSurveyResponse({ surveyId, publicResults: false, answers })).success);
  assert.deepEqual(await unread("student-2"), []);
  assert.equal((await views()).length, 2);
});

test("마감 시각이 지났거나 처음 연 지 90일이 지난 설문은 새 소식에서 제외한다", async (context) => {
  const { db, surveyId } = await setup(context);
  const set = (values: Partial<typeof surveys.$inferInsert>) => db.update(surveys).set(values).where(eq(surveys.id, surveyId));
  await set({ closesAt: new Date(Date.now() - 1000) });
  assert.deepEqual(await queryCommunityUnread(db, "student-1"), []);
  await set({ closesAt: null, openedAt: new Date(Date.now() - 91 * 86400000) });
  assert.deepEqual(await queryCommunityUnread(db, "student-1"), []);
  as("student-1");
  await actions.recordSurveyView(surveyId);
  assert.equal((await db.select().from(surveyViews)).length, 1);
});

test("0055는 이름 있는 첫 제출만 채우고 학생·설문 삭제에 연동한다", async (context) => {
  const { db, surveyId } = await setup(context, QUESTIONS, true);
  await db.insert(surveyResponses).values(([["student-1", true, 2000], ["student-1", true, 1000], ["student-2", false, 3000]] as const).map(
    ([studentId, named, at]) => ({
      id: crypto.randomUUID(), surveyId, studentId, named, entryKey: crypto.randomUUID(),
      submittedAt: new Date(at), updatedAt: new Date(5000),
    }),
  ));
  await db.run(sql`DROP TABLE survey_views`);
  const migration = await readFile("drizzle/0055_survey_views.sql", "utf8");
  for (const statement of migration.split("--> statement-breakpoint")) await db.run(sql.raw(statement.trim()));
  assert.deepEqual(await db.select().from(surveyViews), [{ surveyId, profileId: "student-1", firstViewedAt: new Date(1000) }]);
  as("student-2");
  await actions.recordSurveyView(surveyId);
  as("admin-1", "admin");
  const results = await actions.getSurveyResults(surveyId);
  assert.deepEqual(results?.readSummary, { count: 2, names: null });
  assert.doesNotMatch(JSON.stringify(results), /박학생|student-2/u);
  // 계정은 삭제 절차 밖에서 직접 지울 수 없어 프로필 외래키를 검사한다.
  const keys = await db.all<{ table: string; on_delete: string }>(sql`PRAGMA foreign_key_list(survey_views)`);
  assert.ok(keys.some((key) => key.table === "profiles" && key.on_delete === "CASCADE"));
  await db.delete(surveys).where(eq(surveys.id, surveyId));
  assert.deepEqual(await db.select().from(surveyViews), []);
});

test("선택지를 옮기고 고치고 더하고 지워도 답과 조건은 원래 선택지를 가리킨다", async (context) => {
  const { db, surveyId, questions } = await setup(context, [QUESTIONS[0], QUESTIONS[3]]);
  const id = questions[0]!.id;
  const send = (pick: number) => actions.submitSurveyResponse({ surveyId, publicResults: false, answers: { [id]: pick } });
  as("student-1");
  assert.ok((await send(1)).success);
  as("student-2");
  assert.ok((await send(0)).success);
  as("admin-1", "admin");
  const edit = (await actions.getSurveyForEdit(surveyId))!;
  assert.deepEqual(edit.questions[0]?.optionCounts, [1, 1, 0]);
  const moved = { ...edit.questions[0], required: false, options: ["길어요", "보통", "알맞아요"], optionIndices: [2, null, 1], removedOptions: [0] };
  const save = (optionIndices: unknown) => actions.updateSurvey({ surveyId, version: edit.version, closesAt: "", survey: {
    ...edit, questions: [questions[1], { ...moved, optionIndices }, { kind: "TEXT", prompt: "왜요?", showIf: { question: 1, options: [2], other: false } }],
  } });
  assert.ok(!(await save([2, 2, 1])).success);
  assert.ok(!(await save([2, null, null])).success);
  assert.ok((await save(moved.optionIndices)).success);
  const [row] = await db.select().from(surveyQuestions).where(eq(surveyQuestions.id, id));
  assert.deepEqual(JSON.parse(row!.options!), ["짧다", "알맞아요", "길어요", "보통"]);
  const result = (await actions.getSurveyResults(surveyId))!;
  const choice = result.questions[1];
  assert.ok(choice?.kind === "SINGLE");
  assert.deepEqual(choice.options.map((item) => [item.label, item.count, !!item.removed]),
    [["길어요", 0, false], ["보통", 0, false], ["알맞아요", 1, false], ["짧다", 1, true]]);
  assert.equal(result.questions[2]?.eligible, 1);
  const again = (await actions.getSurveyForEdit(surveyId))!;
  assert.deepEqual(again.questions[1]?.optionIndices, [2, 3, 1]);
  assert.ok((await actions.updateSurvey({ surveyId, survey: again, version: again.version, closesAt: "" })).success);
  as("student-2");
  const mine = (await actions.getSurveyForStudent(surveyId))!;
  assert.ok(mine.questions[1]?.needsReselection);
  assert.ok(!JSON.stringify(mine).includes("짧다"));
  assert.ok(!(await send(0)).success);
  assert.ok((await actions.submitSurveyResponse({ surveyId, publicResults: false, answers: { [questions[1]!.id]: "다른 답만 수정" } })).success);
  as("admin-1", "admin");
  assert.equal((await actions.getSurveyResults(surveyId))?.people.find((person) => person.name === "박학생")?.answers[id], 0);
  as("student-2");
  assert.ok((await send(3)).success);
  as("admin-1", "admin");
  const next = (await actions.getSurveyResults(surveyId))!.questions[1];
  assert.ok(next?.kind === "SINGLE" && next.options.length === 3);
});

test("지운 질문의 기제출 답은 남고 옛 화면의 답만 버린다. 새 질문 표시는 먼저 낸 사람이 다시 보낼 때 사라진다", async (context) => {
  const { db, surveyId, questions } = await setup(context);
  const [single, multi, scale, text] = questions;
  const send = (answers: object) => actions.submitSurveyResponse({ surveyId, publicResults: false, answers });
  as("student-1");
  assert.ok((await send({ [single!.id]: 0, [scale!.id]: 3, [text!.id]: "기존 글" })).success);
  as("admin-1", "admin");
  const edit = (await actions.getSurveyForEdit(surveyId))!;
  assert.equal(edit.questions[3]?.answerCount, 1);
  assert.ok((await actions.updateSurvey({ surveyId, version: edit.version, closesAt: "", survey: {
    ...edit, removedQuestionIds: [multi!.id, text!.id], questions: [single, scale, { kind: "TEXT", prompt: "추가", required: true }],
  } })).success);
  // 처음 연 알림과 첫 답 알림뿐이고, 질문을 고쳐도 알리지 않는다.
  assert.equal(sent.length, 2);
  assert.equal((await db.select().from(surveyQuestions)).length, 4);
  as("student-2");
  assert.ok(!(await actions.listSurveys()).surveys[0]?.hasNewQuestions);
  assert.ok(!(await actions.getSurveyForStudent(surveyId))?.questions.some((q) => q.isNew));
  as("student-1");
  const mine = (await actions.getSurveyForStudent(surveyId))!;
  assert.ok((await actions.listSurveys()).surveys[0]?.hasNewQuestions);
  assert.deepEqual(mine.questions.map((item) => item.isNew), [false, false, true]);
  assert.ok(!JSON.stringify(mine).includes(text!.id));
  const old = { [single!.id]: 2, [scale!.id]: 4, [text!.id]: "덮어쓰기", [multi!.id]: [1] };
  const missing = await send(old);
  assert.ok(!missing.success && missing.error.includes("3번"));
  const next = { ...old, [mine.questions[2]!.id]: "새 답" };
  assert.ok(!(await send({ ...next, unknown: "다른 설문" })).success);
  assert.ok((await send(next)).success);
  assert.ok(!(await actions.listSurveys()).surveys[0]?.hasNewQuestions);
  assert.ok(!(await actions.getSurveyForStudent(surveyId))?.questions.some((q) => q.isNew));
  as("admin-1", "admin");
  const result = (await actions.getSurveyResults(surveyId))!;
  assert.ok(result.questions.at(-1)?.removedAt);
  assert.equal(result.questions.at(-1)?.answered, 1);
  assert.equal(result.people[0]?.answers[text!.id], "기존 글");
  assert.equal(result.people[0]?.answers[single!.id], 2);
  await markLegacyResponses();
  as("student-1");
  assert.ok((await send(next)).success);
  as("admin-1", "admin");
  const anonymous = (await actions.getSurveyResults(surveyId))!;
  assert.ok(!JSON.stringify(anonymous.people).includes("기존 글"));
  const archived = anonymous.questions.at(-1);
  assert.ok(archived?.kind === "TEXT" && archived.texts.includes("기존 글"));
});

test("응답 뒤 종류·조건·기준 삭제와 남의 질문 ID를 거부하며 원본을 유지한다", async (context) => {
  const { surveyId, questions } = await setup(context, CONDITIONAL);
  as("student-1");
  assert.ok((await actions.submitSurveyResponse({ surveyId, publicResults: false, answers: { [questions[0]!.id]: 1 } })).success);
  as("admin-1", "admin");
  const edit = (await actions.getSurveyForEdit(surveyId))!;
  const foreign = await actions.createSurvey({ survey: { title: "별도", questions: QUESTIONS }, closesAt: "", operationId: crypto.randomUUID() });
  assert.ok(foreign.success);
  const other = (await actions.getSurveyForEdit(foreign.surveyId))!.questions[0]!;
  const save = async (list: unknown[], removedQuestionIds: string[] = []) => {
    const result = await actions.updateSurvey({ surveyId, version: edit.version, closesAt: "", survey: { title: "바뀜", questions: list, removedQuestionIds } });
    assert.ok(!result.success);
    assert.deepEqual(await actions.getSurveyForEdit(surveyId), edit);
  };
  const [first, second, ...rest] = edit.questions;
  await save([first, { ...second, kind: "SINGLE" }, ...rest]);
  await save([first, { ...second, showIf: null }, ...rest]);
  await save([second, ...rest], [first!.id]);
  await save([{ ...first, options: ["하나", "둘", "셋"], optionIndices: [null, 1, 2], removedOptions: [0] }, second, ...rest]);
  await save([other, second, ...rest], [first!.id]);
  await save([first, second, rest[0]]);
});

test("휴지통 설문은 목록·새 소식·직접 조회·제출에서 빠지고 되돌리면 마감 상태로 답이 남는다", async (context) => {
  const { db, surveyId, questions } = await setup(context);
  await changeVisibility(surveyId, true);
  as("student-1");
  const send = () => actions.submitSurveyResponse({ surveyId, publicResults: true, answers: { [questions[0]!.id]: 1, [questions[2]!.id]: 5 } });
  assert.ok((await send()).success);
  as("admin-1", "admin");
  const edit = (await actions.getSurveyForEdit(surveyId))!;
  assert.ok((await actions.deleteSurvey({ surveyId, version: edit.version })).success);
  assert.equal((await actions.listSurveys()).surveys.length, 0);
  assert.equal(await actions.getSurveyForEdit(surveyId), null);
  assert.equal(await actions.getSurveyResults(surveyId), null);
  as("student-1");
  assert.equal((await actions.listSurveys()).surveys.length, 0);
  assert.equal(await actions.getSurveyForStudent(surveyId), null);
  assert.equal(await actions.getPublicSurveyResults(surveyId), null);
  assert.ok(!(await send()).success);
  as("student-2");
  assert.deepEqual(await queryCommunityUnread(db, "student-2"), []);
  await actions.recordSurveyView(surveyId);
  assert.equal((await db.select().from(surveyViews)).length, 1);
  as("admin-1", "admin");
  const [trash] = await actions.getTrashedSurveys();
  assert.ok((await actions.changeTrashedSurvey(surveyId, trash!.version, "restore")).success);
  const result = (await actions.getSurveyResults(surveyId))!;
  assert.deepEqual([result.status, result.responseCount, result.people[0]?.answers[questions[2]!.id]], ["CLOSED", 1, 5]);
  assert.ok(!(await actions.changeTrashedSurvey(surveyId, trash!.version, "purge")).success);
});

test("한 번 설문은 첫 답만 알리고 미응답자만 다시 알리며 익명 답이 있으면 거부한다", async (context) => {
  const { remindUnansweredStudents } = await import("@/lib/actions/surveyOutreach");
  const { db, surveyId, questions } = await setup(context, [QUESTIONS[3]]);
  await db.insert(profiles).values([
    { id: "ended", email: "ended@example.com", accountStatus: "ARCHIVED", role: "student" },
    { id: "invite", email: "invite@example.com", passwordHash: "invite:pending", role: "student" },
  ]);
  as("student-1");
  sent = [];
  await assert.rejects(remindUnansweredStudents(surveyId), /Admin only/u);
  const send = (text: string) => actions.submitSurveyResponse({ surveyId, publicResults: false, answers: { [questions[0]!.id]: text } });
  const pair = await Promise.all([send("처음"), send("처음")]);
  assert.ok(pair.every((result) => result.success));
  assert.deepEqual(await send("수정"), { success: true, updated: true });
  assert.equal(sent.length, 1);
  assert.deepEqual(sent[0]?.audience, { kind: "role", role: "admin" });
  const { category, title, body, url } = sent[0]!.message;
  assert.deepEqual([category, title, body, url], ["community_post", "12월 레슨 설문", "김학생님이 답을 보냈습니다", `/community/surveys/${surveyId}`]);
  as("admin-1", "admin");
  assert.deepEqual(await remindUnansweredStudents(surveyId), { success: true, sentTo: 1 });
  assert.deepEqual(sent[1]?.audience, { kind: "profiles", profileIds: ["student-2"] });
  assert.equal(sent[1]?.message.category, "announcement");
  assert.equal(sent[1]?.message.tag, `survey:${surveyId}:reminder`);
  await markLegacyResponses();
  assert.equal((await remindUnansweredStudents(surveyId)).success, false);
  assert.equal(sent.length, 2);
});

test("홈에는 답할 수 있는 한 번 설문만 남고 학생 시선이나 제출 뒤에는 보이지 않는다", async (context) => {
  const { getMyHomeSurveys } = await import("@/lib/actions/surveyOutreach");
  const { db, surveyId, questions } = await setup(context, [QUESTIONS[3]]);
  const set = (values: Partial<typeof surveys.$inferInsert>) => db.update(surveys).set(values).where(eq(surveys.id, surveyId));
  as("student-1");
  await actions.recordSurveyView(surveyId);
  assert.deepEqual(await getMyHomeSurveys(), [{ id: surveyId, title: "12월 레슨 설문", closesAt: null }]);
  activeSession.studentView = true;
  assert.deepEqual(await getMyHomeSurveys(), []);
  as("student-1");
  for (const values of [
    { repeatable: true }, { repeatable: false, status: "CLOSED" },
    { status: "OPEN", closesAt: new Date(Date.now() - 1000) },
    { closesAt: null, openedAt: new Date(Date.now() - 91 * 86400_000) },
  ] as const) {
    await set(values);
    assert.deepEqual(await getMyHomeSurveys(), []);
  }
  await set({ closesAt: new Date(Date.now() + 86400_000) });
  assert.equal((await getMyHomeSurveys())[0]?.id, surveyId);
  assert.ok((await actions.submitSurveyResponse({ surveyId, publicResults: false, answers: { [questions[0]!.id]: "완료" } })).success);
  assert.deepEqual(await getMyHomeSurveys(), []);
  as("student-2");
  assert.equal((await getMyHomeSurveys())[0]?.id, surveyId);
});

test("복사한 초안은 질문·조건·공개 범위·응답 횟수만 이어받고 재전송해도 하나다", async (context) => {
  const { copySurvey } = await import("@/lib/actions/surveyOutreach");
  const { db, surveyId, questions } = await setup(context, CONDITIONAL, true);
  const title = "🎵".repeat(120);
  await db.update(surveys).set({ title, publicResults: true, closesAt: new Date(Date.now() + 86400_000) }).where(eq(surveys.id, surveyId));
  await db.update(surveyQuestions).set({ help: "예시" }).where(eq(surveyQuestions.id, questions[0]!.id));
  as("student-1");
  assert.ok((await actions.submitSurveyResponse({
    surveyId, publicResults: true, entryKey: crypto.randomUUID(), answers: { [questions[0]!.id]: 1 },
  })).success);
  as("admin-1", "admin");
  const original = await actions.getSurveyForEdit(surveyId);
  assert.ok(original);
  const operationId = crypto.randomUUID();
  const copy = await copySurvey(surveyId, operationId);
  assert.ok(copy.success);
  assert.deepEqual(await copySurvey(surveyId, operationId), copy);
  const draft = await actions.getSurveyForEdit(copy.surveyId);
  assert.ok(draft);
  assert.equal(draft.title, "🎵".repeat(116) + " 복사본");
  assert.deepEqual([draft.status, draft.publicResults, draft.repeatable, draft.closesAt, draft.responseCount], ["DRAFT", true, true, null, 0]);
  // 받은 답의 수는 원본에만 있다.
  const content = (questions: typeof draft.questions) => questions.map((question) => ({ ...question, id: "", answerCount: 0, optionCounts: [], otherCount: 0 }));
  assert.deepEqual(content(draft.questions), content(original.questions));
  assert.ok(draft.questions.every((question) => !question.answerCount));
  assert.notEqual(draft.questions[0]?.id, original.questions[0]?.id);
  assert.deepEqual(await db.select().from(surveyViews).where(eq(surveyViews.surveyId, draft.id)), []);
});

test("커뮤니티 멤버는 열린 설문을 읽고 본인 응답을 제출할 수 있다", async (context) => {
  const { db, surveyId, questions } = await setup(context);
  await db.update(profiles).set({ accountStatus: "COMMUNITY" }).where(eq(profiles.id, "student-1"));
  as("student-1");
  assert.ok(await actions.getSurveyForStudent(surveyId));
  await actions.recordSurveyView(surveyId);
  const answers = { [questions[0]!.id]: 1, [questions[2]!.id]: 4 };
  assert.ok((await actions.submitSurveyResponse({ surveyId, publicResults: false, answers })).success);
  assert.deepEqual((await db.select().from(surveyResponses)).map((row) => row.studentId), ["student-1"]);
});

test("수강생만 설문은 커뮤니티 멤버의 목록·홈·직접 조회·응답·읽음·알림에서 빠지고 복사해도 유지된다", async (context) => {
  const { db, surveyId } = await setup(context);
  const outreach = await import("@/lib/actions/surveyOutreach");
  const member = "student-2";
  await db.update(profiles).set({ accountStatus: "COMMUNITY" }).where(eq(profiles.id, member));
  assert.equal((await actions.getSurveyResults(surveyId))?.targetCount, 2);
  const survey = await actions.getSurveyForEdit(surveyId);
  assert.ok(survey);
  const edit = (audience: "ALL" | "ENROLLED", version: number) =>
    actions.updateSurvey({ surveyId, version, survey: { ...survey, audience }, closesAt: "" });
  assert.ok((await edit("ENROLLED", survey.version)).success);
  assert.equal((await actions.getSurveyResults(surveyId))?.targetCount, 1);
  assert.deepEqual(await outreach.remindUnansweredStudents(surveyId), { success: true, sentTo: 1 });
  assert.deepEqual(sent.at(-1)?.audience, { kind: "profiles", profileIds: ["student-1"] });
  const copy = await outreach.copySurvey(surveyId, crypto.randomUUID());
  assert.ok(copy.success);
  assert.equal((await actions.getSurveyForEdit(copy.surveyId))?.audience, "ENROLLED");
  activeSession = createSession(member, "student");
  assert.deepEqual((await actions.listSurveys()).surveys, []);
  assert.equal(await actions.getSurveyForStudent(surveyId), null);
  assert.equal(await actions.getPublicSurveyResults(surveyId), null);
  assert.deepEqual(await outreach.getMyHomeSurveys(), []);
  const submit = (id: string) => actions.submitSurveyResponse({ surveyId: id, answers: {}, publicResults: false });
  assert.deepEqual(await submit(surveyId), await submit("missing"));
  await actions.recordSurveyView(surveyId);
  assert.deepEqual(await db.select().from(surveyViews), []);
  assert.deepEqual(await queryCommunityUnread(db, member), []);
  as("admin-1", "admin");
  assert.ok((await edit("ALL", survey.version + 1)).success);
  activeSession = createSession(member, "student");
  assert.equal((await actions.getSurveyForStudent(surveyId))?.id, surveyId);
  assert.equal((await queryCommunityUnread(db, member)).length, 1);
  await actions.recordSurveyView(surveyId);
  as("admin-1", "admin");
  assert.equal((await actions.getSurveyResults(surveyId))?.readSummary?.count, 1);
  const listReadCount = async () => (await actions.listSurveys()).surveys.find((row) => row.id === surveyId)?.readCount;
  assert.equal(await listReadCount(), 1);
  assert.ok((await edit("ENROLLED", survey.version + 2)).success);
  assert.equal(await listReadCount(), 0);
});
