import assert from "node:assert/strict";
import { before, mock, test, type TestContext } from "node:test";
import type { AuthSession } from "@/lib/auth-guard";
import { d1DrizzleFor } from "@/db/d1-drizzle";
import { profiles, surveyAnswers, surveyQuestions, surveyResponses } from "@/db/schema";
import type { PushMessage } from "@/lib/push/messages";
import type { PushAudience } from "@/lib/push/notify";
import { createIsolatedPortalD1, type IsolatedPortalD1 } from "@/test/isolated-d1";

/**
 * 커뮤니티 설문의 권한·응답 하나·질문 잠금과 제출 당시의 이름 공개 범위를 격리 D1에서 확인한다.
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

async function setup(context: TestContext, questions: unknown = QUESTIONS) {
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
  const created = await actions.createSurvey({ survey: { title: "12월 레슨 설문", questions }, closesAt: "", operationId: crypto.randomUUID() });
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
  assert.equal((await actions.submitSurveyResponse({ surveyId, answers })).success, true);
  // 학생은 자기 응답만 읽는다: 다른 학생은 학생 1의 답을 받지 못한다.
  as("student-2");
  assert.equal((await actions.getSurveyForStudent(surveyId))?.answers, null);
  // 필수 질문을 빼면 거부한다.
  assert.equal((await actions.submitSurveyResponse({ surveyId, answers: { [questions[2]!.id]: 3 } })).success, false);

  as("admin-1", "admin");
  await assert.rejects(actions.submitSurveyResponse({ surveyId, answers }), /Forbidden/u);
  await assert.rejects(actions.getSurveyForStudent(surveyId), /Forbidden/u);
  const quiet = await actions.createSurvey({ survey: { title: "두 번째 설문", questions: QUESTIONS }, closesAt: "", operationId: crypto.randomUUID() });
  assert.ok(quiet.success);
  for (const [index, status] of ["OPEN", "CLOSED", "OPEN"].entries()) {
    assert.ok((await actions.setSurveyStatus({ surveyId: quiet.surveyId, version: index + 1, status, pushMode: index === 0 ? "silent" : "send" })).success);
  }
  assert.equal(sent.length, 1, "처음 열 때 끈 푸시를 다시 열 때 보내지 않는다");
  const edit = await actions.getSurveyForEdit(surveyId);
  assert.equal((await actions.setSurveyStatus({ surveyId, version: edit!.version, status: "CLOSED" })).success, true);

  as("student-2");
  const closed = await actions.submitSurveyResponse({ surveyId, answers });
  assert.deepEqual(closed, { success: false, error: "마감된 설문입니다." });
  as("student-1");
  assert.equal((await actions.submitSurveyResponse({ surveyId, answers: { ...answers, [questions[2]!.id]: 1 } })).success, false, "마감 뒤에는 고칠 수도 없다");
  assert.deepEqual((await db.select({ studentId: surveyResponses.studentId }).from(surveyResponses)).map((row) => row.studentId), ["student-1"]);
});

test("한 학생 한 응답: 다시 내면 답을 바꾸고, 결과에는 학생 id·이름·응답 id·시각이 없으며, 응답 뒤 질문 구조는 잠긴다", { concurrency: false }, async (context) => {
  const { db, surveyId, questions } = await setup(context);
  const [single, multi, scale, text] = questions;

  as("student-1");
  assert.deepEqual(await actions.submitSurveyResponse({ surveyId, answers: { [single!.id]: 0, [scale!.id]: 2, [text!.id]: "첫 답" } }), { success: true, updated: false });
  assert.deepEqual(await actions.submitSurveyResponse({ surveyId, answers: { [single!.id]: 1, [multi!.id]: [2, 0], [scale!.id]: 5, [text!.id]: "고친 답" } }), { success: true, updated: true });
  as("student-2");
  assert.equal((await actions.submitSurveyResponse({ surveyId, answers: { [single!.id]: 1, [scale!.id]: 4, [text!.id]: "장비 얘기도 해 주세요" } })).success, true);
  assert.equal((await db.select().from(surveyResponses)).length, 2, "학생마다 응답 한 줄");
  assert.equal((await db.select().from(surveyAnswers)).length, 7, "고친 응답의 이전 답은 남지 않는다");
  as("student-1");
  assert.deepEqual((await actions.getSurveyForStudent(surveyId))?.answers, {
    [single!.id]: 1, [multi!.id]: [0, 2], [scale!.id]: 5, [text!.id]: "고친 답",
  });

  as("admin-1", "admin");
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

  // 응답이 생긴 뒤: 질문 구조를 바꾸면 거부하고, 제목·마감만 고치는 것은 허용한다.
  const edit = await actions.getSurveyForEdit(surveyId);
  const same = edit!.questions.map((question) => ({ ...question, id: undefined }));
  const changed = await actions.updateSurvey({ surveyId, version: edit!.version, closesAt: "", survey: { title: "12월 레슨 설문", questions: [...same, { kind: "TEXT", prompt: "추가 질문" }] } });
  assert.equal(changed.success, false);
  assert.match(changed.success ? "" : changed.error, /질문과 선택지는 바꿀 수 없습니다/u);
  const renamed = await actions.updateSurvey({ surveyId, version: edit!.version, closesAt: "", survey: { title: "12월 레슨 설문(수정)", questions: same } });
  assert.equal(renamed.success, true);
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
  const result = await actions.submitSurveyResponse({ surveyId, answers: { [questions[0]!.id]: 0, [questions[2]!.id]: 5 } });
  as("admin-1", "admin");
  assert.equal((await actions.getSurveyForEdit(surveyId))?.questions[0]?.prompt, "새 질문");
  assert.deepEqual([result.success, await db.select().from(surveyResponses), await db.select().from(surveyAnswers)], [false, [], []]);
});

test("저장된 설문과 내용이 다른 같은 요청은 새 초안을 성공 처리하지 않는다", async (context) => {
  await setup(context);
  const input = { survey: { title: "새 설문", questions: QUESTIONS }, closesAt: "", operationId: crypto.randomUUID() };
  const created = await actions.createSurvey(input);
  assert.ok(created.success);
  assert.deepEqual(await actions.createSurvey({ ...input, survey: { ...input.survey, title: "  새  설문 " } }), created);
  const changed = { ...input.survey, questions: [{ kind: "TEXT", prompt: "바꾼 질문" }] };
  assert.equal((await actions.createSurvey({ ...input, survey: changed })).success, false);
  assert.equal((await actions.createSurvey({ ...input, closesAt: "2099-12-01T12:00" })).success, false);
  assert.equal((await actions.getSurveyForEdit(created.surveyId))?.questions[0]?.prompt, QUESTIONS[0]!.prompt);
});

test("다른 의견: 고른 답에 덧붙이거나 의견만으로 필수 질문에 답하고, 결과에는 선택 수와 의견이 따로 모인다", { concurrency: false }, async (context) => {
  const { surveyId, questions } = await setup(context);
  const [single, , scale] = questions;
  as("student-1");
  const noted = { [single!.id]: { choice: 1, note: "가끔은 더 길게" }, [scale!.id]: { choice: null, note: "아직 모르겠어요" } };
  assert.equal((await actions.submitSurveyResponse({ surveyId, answers: noted })).success, true);
  assert.deepEqual((await actions.getSurveyForStudent(surveyId))?.answers, noted);
  as("student-2");
  assert.equal((await actions.submitSurveyResponse({ surveyId, answers: { [single!.id]: { choice: null, note: "  " }, [scale!.id]: 3 } })).success, false, "빈 의견은 답이 아니다");
  as("admin-1", "admin");
  const [first, , third] = (await actions.getSurveyResults(surveyId))!.questions;
  assert.ok(first?.kind === "SINGLE" && third?.kind === "SCALE");
  assert.deepEqual([first.options.map((option) => option.count), first.notes, third.counts, third.notes], [[0, 1, 0], ["가끔은 더 길게"], [0, 0, 0, 0, 0], ["아직 모르겠어요"]]);
});

test("예시와 직접 입력 선택지는 응답이 생긴 뒤에도 더할 수 있고, 받은 답을 지우지 않으며 직접 쓴 답을 따로 센다", { concurrency: false }, async (context) => {
  const { surveyId, questions } = await setup(context);
  const [single, multi, scale] = questions;
  as("student-1");
  assert.equal((await actions.submitSurveyResponse({ surveyId, answers: { [single!.id]: 1, [scale!.id]: 4 } })).success, true);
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
  assert.equal((await actions.submitSurveyResponse({ surveyId, answers: {
    [single!.id]: { choice: null, note: "그때그때 다름" }, [multi!.id]: { choice: [0], note: "녹음" }, [scale!.id]: 5 } })).success, true);
  as("admin-1", "admin");
  const [first, second] = (await actions.getSurveyResults(surveyId))!.questions;
  assert.ok(first?.kind === "SINGLE" && second?.kind === "MULTI");
  assert.deepEqual([first.options.map((option) => option.count), first.notes], [[0, 1, 0, 1], ["그때그때 다름"]]);
  assert.deepEqual([second.options.map((option) => option.count), second.notes], [[1, 0, 0, 1], ["녹음"]]);
});

async function changeVisibility(surveyId: string, showNames: boolean) {
  as("admin-1", "admin");
  const survey = await actions.getSurveyForEdit(surveyId);
  assert.ok(survey);
  const result = await actions.updateSurvey({ surveyId, version: survey.version, closesAt: "", survey: { ...survey, showNames } });
  assert.ok(result.success);
}

test("먼저 받은 익명 답은 설정을 바꿔도 익명이고, 다시 낼 때만 그때의 안내를 따른다", async (context) => {
  const { db, surveyId, questions } = await setup(context);
  const answers = { [questions[0]!.id]: 1, [questions[2]!.id]: 4, [questions[3]!.id]: "이전 답" };
  as("student-1");
  assert.ok((await actions.submitSurveyResponse({ surveyId, answers })).success);
  const [response] = await db.select().from(surveyResponses);
  assert.equal(response!.named, false);
  await changeVisibility(surveyId, true);
  const before = await actions.getSurveyResults(surveyId);
  assert.ok(before);
  assert.deepEqual(before.people, []);
  assert.equal(before.anonymousCount, 1);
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
  assert.deepEqual([seen?.showNames, seen?.previouslyNamed], [true, false]);
  const edited = { ...answers, [questions[3]!.id]: "새 답" };
  assert.deepEqual(await actions.submitSurveyResponse({ surveyId, answers: edited, named: true }), { success: true, updated: true });
  as("admin-1", "admin");
  const after = await actions.getSurveyResults(surveyId);
  assert.equal(after?.people[0]?.name, "김학생");
  assert.deepEqual(after?.people[0]?.answers, edited);
  assert.deepEqual(after?.unanswered, ["박학생"]);
  await changeVisibility(surveyId, false);
  const switched = await actions.getSurveyResults(surveyId);
  assert.equal(switched?.people[0]?.name, "김학생");
  assert.equal(switched?.unanswered, null);
  as("student-1");
  assert.ok((await actions.submitSurveyResponse({ surveyId, answers, named: false })).success);
  as("admin-1", "admin");
  assert.doesNotMatch(JSON.stringify(await actions.getSurveyResults(surveyId)), /김학생|student-1|새 답/u);
});

test("화면 안내와 다른 설정은 저장 직전 바뀌어도 거부하고 이전 답을 보존한다", async (context) => {
  const { db, surveyId, questions } = await setup(context);
  const answers = { [questions[0]!.id]: 1, [questions[2]!.id]: 4 };
  const refused = { success: false, error: "설문의 이름 공개 설정이 바뀌었습니다. 쓴 답은 남아 있으니 새로 고쳐 안내를 확인한 뒤 다시 보내 주세요." };
  as("student-1");
  assert.deepEqual(await actions.submitSurveyResponse({ surveyId, answers, named: true }), refused);
  assert.deepEqual(await db.select().from(surveyResponses), []);
  assert.ok((await actions.submitSurveyResponse({ surveyId, answers })).success);
  activeDb = d1DrizzleFor(new Proxy(db.$client, {
    get(target, property) {
      if (property === "batch") return async (queries: Parameters<typeof target.batch>[0]) => {
        activeDb = db;
        await changeVisibility(surveyId, true);
        return target.batch(queries);
      };
      const value = Reflect.get(target, property);
      return typeof value === "function" ? value.bind(target) : value;
    },
  }));
  const edited = { ...answers, [questions[0]!.id]: 0 };
  assert.deepEqual(await actions.submitSurveyResponse({ surveyId, answers: edited, named: false }), refused);
  as("student-1");
  assert.deepEqual(await actions.submitSurveyResponse({ surveyId, answers: edited }), refused);
  assert.deepEqual((await actions.getSurveyForStudent(surveyId))?.answers, answers);
  assert.equal((await db.select().from(surveyResponses))[0]?.named, false);
});

test("이름 없는 응답이 섞이면 미응답자도 감추고 이름 있는 응답만 사람별로 보낸다", async (context) => {
  const { db, surveyId, questions } = await setup(context);
  await db.insert(profiles).values({ id: "student-3", email: "student-3@example.com", displayName: "최학생", nickname: "디제이" });
  const answers = { [questions[0]!.id]: 1, [questions[2]!.id]: 4, [questions[3]!.id]: "익명 글" };
  as("student-1");
  assert.ok((await actions.submitSurveyResponse({ surveyId, answers })).success);
  await changeVisibility(surveyId, true);
  as("student-3");
  assert.ok((await actions.submitSurveyResponse({ surveyId, named: true, answers: {
    ...answers, [questions[0]!.id]: { choice: 1, note: "의견" }, [questions[3]!.id]: "공개 글",
  } })).success);
  as("admin-1", "admin");
  const result = await actions.getSurveyResults(surveyId);
  assert.ok(result);
  assert.equal(result.unanswered, null);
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
  const send = (answers: unknown) => actions.submitSurveyResponse({ surveyId, answers });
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
  await changeVisibility(surveyId, true);
  as("student-1");
  const send = (answers: unknown) => actions.submitSurveyResponse({ surveyId, answers, named: true });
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
  assert.ok((await actions.submitSurveyResponse({ surveyId, answers: { [questions[0]!.id]: 1 } })).success);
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
