/**
 * 커뮤니티 설문(0048 `surveys`·`survey_questions`·`survey_responses`·`survey_answers`, 2026-12-22 사용자 결정).
 * - 관리자(Stann)만 만들고·고치고·열고·닫고·지우고·결과를 본다. 관리자는 응답할 수 없다.
 * - 학생은 초안이 아닌 설문만 보고, 응답 받는 중인 설문에만 답한다. 여러 번 설문은 새 답만 받는다. 공개 결과는 응답 뒤 또는 마감 뒤에만 본다.
 * - 새 답은 이름과 함께 받는다. 예전에 이름 없이 받은 답은 관리자 질문별 집계에만 포함한다.
 * - 응답 뒤에는 질문 id와 선택지 저장 순번을 지킨다.
 */
"use server";

import { isReadOnlyRequest } from "@/lib/request-write-gate";
import { STUDENT_VIEW_WRITE_MESSAGE } from "@/lib/student-view";
import { and, asc, count, desc, eq, inArray, isNull, isNotNull, ne, sql } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { createDb, createDbContext } from "@/db/client";
import { profiles, surveyAnswers, surveyQuestions, surveyResponses, surveys, surveyViews } from "@/db/schema";
import { requireAdmin, requirePortalAuth, type AuthSession } from "@/lib/auth-guard";
import { parseCreationOperationId } from "@/lib/creation-operation";
import { parseKstDateTimeInput } from "@/lib/date-input";
import {
  DOCUMENT_CONDITIONAL_WRITE_SENTINEL,
  executeDocumentStatementsAtomically,
  type DocumentAtomicStatement,
} from "@/lib/document-lifecycle-atomic";
import { communityAuthorName, groupDisplayName } from "@/lib/public-author-name";
import { notifyPush } from "@/lib/push/notify";
import { isSilentPush } from "@/lib/push/silent";
import { audienceAccess, type CommunityAudience } from "@/lib/community-audience";
import { signedUpRecipients } from "@/lib/push-notice-audience";
import { createSecureUuid } from "@/lib/secure-uuid";
import { planSurveyEdit, surveyEditStatements } from "@/lib/survey-edit";
import {
  activeSurveyQuestions,
  surveyOptionOrder,
  surveyPicks,
  visibleSurveyQuestions,
  joinSurveyAnswer,
  splitSurveyAnswer,
  isSurveyAccepting,
  normalizeSurveyAnswers,
  normalizeSurveyInput,
  parseStoredSurveyAnswer,
  parseSurveyOptions,
  parseSurveyCondition,
  summarizeSurvey,
  surveyStructureSignature,
  SURVEY_QUESTIONS_CHANGED_ERROR,
  type SurveyAnswerValue,
  type SurveyInput,
  type SurveyQuestion,
  type SurveyQuestionResult,
  type SurveyStatus,
} from "@/lib/survey";

type ActionResult<T = object> = ({ success: true } & T) | { success: false; error: string; refreshQuestions?: boolean };

export type SurveyListItem = {
  audience: CommunityAudience;
  id: string;
  title: string;
  publicResults: boolean;
  repeatable: boolean;
  status: SurveyStatus;
  closesAt: Date | null;
  createdAt: Date;
  /** 관리자: 응답 수. 학생: 내가 보낸 횟수. */
  responseCount: number;
  responded: boolean;
  hasNewQuestions?: boolean;
  readCount?: number;
};

export type SurveyEditData = {
  audience: CommunityAudience;
  id: string;
  version: number;
  title: string;
  description: string;
  publicResults: boolean;
  repeatable: boolean;
  status: SurveyStatus;
  closesAt: Date | null;
  questions: SurveyQuestion[];
  responseCount: number;
};

export type SurveyResults = {
  audience: CommunityAudience;
  hasOpened: boolean;
  id: string;
  version: number;
  title: string;
  description: string;
  publicResults: boolean;
  repeatable: boolean;
  status: SurveyStatus;
  closesAt: Date | null;
  responseCount: number;
  /** 지금 설문을 받을 수 있는 인원. */
  targetCount: number;
  people: { responseId?: string; acked?: boolean; name: string; submittedAt: Date; answers: Record<string, SurveyAnswerValue> }[];
  anonymousCount: number;
  hasAnonymousAnswers: boolean;
  respondentCount: number | null;
  readSummary: {
    count: number;
    names: {
      readers: { id: string; name: string; at: Date; answered: boolean }[];
      unread: { id: string; name: string }[];
    } | null;
  } | null;
  questions: SurveyQuestionResult[];
};

export type PublicSurveyResults = Pick<SurveyResults, "repeatable" | "responseCount" | "people" | "questions">;

export type StudentSurvey = {
  id: string;
  version: number;
  title: string;
  description: string;
  publicResults: boolean;
  repeatable: boolean;
  status: SurveyStatus;
  closesAt: Date | null;
  accepting: boolean;
  questions: SurveyQuestion[];
  /** 내가 낸 답(질문 id → 값). 아직 내지 않았으면 null. */
  answers: Record<string, SurveyAnswerValue> | null;
  submittedAt: Date | null;
  previouslyNamed: boolean | null;
  history: { submittedAt: Date; named: boolean; answers: Record<string, SurveyAnswerValue> }[];
};

const SURVEY_ALREADY_CREATED_ERROR =
  "앞서 누른 저장으로 설문이 이미 만들어졌고, 지금 내용은 그때와 다릅니다. 쓴 내용은 이 화면에 남아 있습니다. 설문 목록에서 만들어진 설문을 열어 고쳐 주세요.";

const seconds = (value: number) => Math.floor(value / 1000);

function revalidateSurveys(surveyId?: string) {
  revalidatePath("/community/surveys");
  if (surveyId) revalidatePath(`/community/surveys/${surveyId}`);
}

function parseClosesAt(raw: unknown, now: number): { ok: true; value: Date | null } | { ok: false; error: string } {
  if (raw === null || raw === undefined || raw === "") return { ok: true, value: null };
  const value = typeof raw === "string" ? parseKstDateTimeInput(raw) : null;
  if (!value) return { ok: false, error: "마감 시각을 다시 골라 주세요." };
  if (value.getTime() <= now) return { ok: false, error: "마감 시각은 지금보다 뒤여야 합니다." };
  return { ok: true, value };
}

async function loadQuestions(surveyId: string): Promise<SurveyQuestion[]> {
  const rows = await createDb()
    .select()
    .from(surveyQuestions)
    .where(eq(surveyQuestions.surveyId, surveyId))
    .orderBy(asc(surveyQuestions.position));
  const questions: SurveyQuestion[] = [];
  for (const row of rows) {
    let condition: unknown = null;
    if (row.showIf) {
      try { condition = JSON.parse(row.showIf); } catch { /* 손상된 조건은 항상 보인다. */ }
    }
    questions.push({
      showIf: parseSurveyCondition(condition, questions),
      optionView: row.optionView ? JSON.parse(row.optionView) : null,
      addedAt: row.addedAt,
      removedAt: row.removedAt,
      id: row.id,
      kind: row.kind,
      prompt: row.prompt,
      required: row.required,
      options: parseSurveyOptions(row.options),
      scaleMinLabel: row.scaleMinLabel ?? "",
      scaleMaxLabel: row.scaleMaxLabel ?? "",
      help: row.help,
      otherLabel: row.otherLabel ?? "",
    });
  }
  return questions;
}

async function countResponses(surveyId: string): Promise<number> {
  const [row] = await createDb().select({ value: count() }).from(surveyResponses).where(eq(surveyResponses.surveyId, surveyId));
  return row?.value ?? 0;
}

async function findSurvey(surveyId: unknown, session: AuthSession) {
  if (typeof surveyId !== "string" || !surveyId) return null;
  const [row] = await createDb().select().from(surveys).where(and(
    eq(surveys.id, surveyId), isNull(surveys.deletedAt), audienceAccess(surveys.audience, session),
  )).limit(1);
  return row ?? null;
}

function questionInsertStatements(surveyId: string, questions: SurveyInput["questions"]): DocumentAtomicStatement[] {
  return questions.map((question, position) => ({
    query: `INSERT INTO survey_questions (id, survey_id, position, kind, prompt, required, options, scale_min_label, scale_max_label, help, other_label, show_if)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    params: [
      createSecureUuid(),
      surveyId,
      position,
      question.kind,
      question.prompt,
      question.required ? 1 : 0,
      question.kind === "SINGLE" || question.kind === "MULTI" ? JSON.stringify(question.options) : null,
      question.kind === "SCALE" ? question.scaleMinLabel || null : null,
      question.kind === "SCALE" ? question.scaleMaxLabel || null : null,
      question.help,
      question.otherLabel || null,
      question.showIf ? JSON.stringify(question.showIf) : null,
    ],
  }));
}

function requireStudent(session: AuthSession) {
  if (session.user.role !== "student") throw new Error("Forbidden");
  return session.user.id;
}

// ─── 관리자 ────────────────────────────────

/** 관리자: 설문을 초안으로 만든다. 같은 operationId(두 번 누름·재시도)는 설문 하나만 만든다. */
export async function createSurvey(input: {
  survey: unknown;
  closesAt: unknown;
  operationId: unknown;
}): Promise<ActionResult<{ surveyId: string }>> {
  const session = await requireAdmin();
  if (await isReadOnlyRequest()) return { success: false, error: STUDENT_VIEW_WRITE_MESSAGE };
  const requestId = parseCreationOperationId(input?.operationId);
  if (!requestId) return { success: false, error: "요청을 확인하지 못했습니다. 다시 시도해 주세요." };
  const parsed = normalizeSurveyInput(input?.survey);
  if (!parsed.ok) return { success: false, error: parsed.error };
  const now = Date.now();
  const closesAt = parseClosesAt(input?.closesAt, now);
  if (!closesAt.ok) return { success: false, error: closesAt.error };

  const db = createDb();
  // 같은 요청이 먼저 저장했으면 그 설문을 돌려준다. 그 뒤 화면에서 고쳐 다시 보낸 내용이면 성공으로 보지 않는다(초안을 지우지 않게).
  const savedByRequest = async (): Promise<ActionResult<{ surveyId: string }> | null> => {
    const [saved] = await db.select().from(surveys).where(eq(surveys.requestId, requestId)).limit(1);
    if (!saved) return null;
    if (saved.deletedAt) return { success: false, error: "앞서 저장한 설문이 휴지통에 있습니다." };
    const same = saved.audience === (parsed.value.audience ?? "ALL")
      && saved.title === parsed.value.title
      && saved.repeatable === (parsed.value.repeatable ?? false)
      && saved.publicResults === (parsed.value.publicResults ?? false)
      && saved.description === parsed.value.description
      && (saved.closesAt?.getTime() ?? null) === (closesAt.value?.getTime() ?? null)
      && surveyStructureSignature(await loadQuestions(saved.id)) === surveyStructureSignature(parsed.value.questions);
    return same ? { success: true, surveyId: saved.id } : { success: false, error: SURVEY_ALREADY_CREATED_ERROR };
  };
  const already = await savedByRequest();
  if (already) return already;
  const surveyId = createSecureUuid();
  try {
    await executeDocumentStatementsAtomically(createDbContext(), [
      {
        query: `INSERT INTO surveys (id, request_id, audience, title, description, show_names, public_results, repeatable, status, closes_at, created_by_id, created_at, updated_at, version)
          VALUES (?, ?, ?, ?, ?, 1, ?, ?, 'DRAFT', ?, ?, ?, ?, 1)`,
        params: [
          surveyId, requestId, parsed.value.audience ?? "ALL", parsed.value.title, parsed.value.description, parsed.value.publicResults ? 1 : 0, parsed.value.repeatable ? 1 : 0,
          closesAt.value ? seconds(closesAt.value.getTime()) : null, session.user.id, seconds(now), seconds(now),
        ],
      },
      ...questionInsertStatements(surveyId, parsed.value.questions),
    ]);
  } catch {
    const raced = await savedByRequest();
    if (raced) return raced;
    return { success: false, error: "설문을 저장하지 못했습니다. 다시 시도해 주세요." };
  }
  revalidateSurveys();
  return { success: true, surveyId };
}

/**
 * 관리자: 첫 응답 전에는 질문을 교체할 수 있고, 이후에는 저장된 답의 참조를 유지한다.
 * version이 다르면(다른 곳에서 고쳤으면) 덮지 않는다.
 */
export async function updateSurvey(input: {
  surveyId: unknown;
  version: unknown;
  survey: unknown;
  closesAt: unknown;
}): Promise<ActionResult<{ version: number }>> {
  const session = await requireAdmin();
  if (await isReadOnlyRequest()) return { success: false, error: STUDENT_VIEW_WRITE_MESSAGE };
  const survey = await findSurvey(input?.surveyId, session);
  if (!survey) return { success: false, error: "설문을 찾을 수 없습니다." };
  if (input.version !== survey.version) return { success: false, error: "다른 곳에서 설문을 고쳤습니다. 새로 고친 뒤 다시 저장해 주세요." };
  const parsed = normalizeSurveyInput(input.survey);
  if (!parsed.ok) return { success: false, error: parsed.error };
  const now = Date.now();
  const unchangedClose = typeof input.closesAt === "string" && survey.closesAt
    && parseKstDateTimeInput(input.closesAt)?.getTime() === survey.closesAt.getTime();
  // 이미 지난 마감 시각을 그대로 두는 것은 허용한다(닫힌 설문의 제목만 고칠 때).
  const closesAt = unchangedClose ? { ok: true as const, value: survey.closesAt } : parseClosesAt(input.closesAt, now);
  if (!closesAt.ok) return { success: false, error: closesAt.error };

  const current = await loadQuestions(survey.id);
  const hasResponses = (await countResponses(survey.id)) > 0;
  const plan = hasResponses ? planSurveyEdit(current, parsed.value, input.survey) : null;
  if (plan && !plan.ok) return { success: false, error: plan.error };
  const structureChanged = surveyStructureSignature(current) !== surveyStructureSignature(parsed.value.questions);
  const repeatable = parsed.value.repeatable ?? survey.repeatable;
  const switchingToOnce = survey.repeatable && !repeatable;
  const publicResults = parsed.value.publicResults ?? survey.publicResults;
  const publishing = publicResults && !survey.publicResults;
  const requiresEmpty = !hasResponses || switchingToOnce || publishing;
  const lockedError = publishing
    ? "이미 받은 답은 다른 레슨생에게 공개할 수 없습니다. 새 설문을 만들어 주세요."
    : switchingToOnce
      ? "이미 받은 응답이 있어 한 번으로 바꿀 수 없습니다."
      : "첫 응답이 들어왔습니다. 새로 고친 뒤 다시 저장해 주세요.";
  if (requiresEmpty && hasResponses) return { success: false, error: lockedError };
  const nextVersion = survey.version + 1;
  const statements: DocumentAtomicStatement[] = [
    {
      query: `UPDATE surveys SET audience = ?, title = ?, description = ?, show_names = 1, public_results = ?, repeatable = ?, closes_at = ?, updated_at = ?, version = ?
        WHERE id = ? AND deleted_at IS NULL AND version = ?${requiresEmpty ? " AND NOT EXISTS (SELECT 1 FROM survey_responses WHERE survey_id = ?)" : ""}`,
      params: [
        parsed.value.audience ?? survey.audience, parsed.value.title, parsed.value.description, publicResults ? 1 : 0, repeatable ? 1 : 0,
        closesAt.value ? seconds(closesAt.value.getTime()) : null,
        seconds(now), nextVersion, survey.id, survey.version, ...(requiresEmpty ? [survey.id] : []),
      ],
    },
    DOCUMENT_CONDITIONAL_WRITE_SENTINEL,
  ];
  if (plan) {
    statements.push(...surveyEditStatements(survey.id, current, plan, seconds(now)));
  } else if (structureChanged) {
    statements.push({ query: "DELETE FROM survey_questions WHERE survey_id = ?", params: [survey.id] });
    statements.push(...questionInsertStatements(survey.id, parsed.value.questions));
  } else {
    // 구조가 같으면 질문 id(받은 답이 가리킨다)를 두고 예시와 직접 입력 이름만 바꾼다.
    for (const [index, question] of parsed.value.questions.entries()) {
      const before = current[index]!;
      if (before.help === question.help && before.otherLabel === question.otherLabel) continue;
      statements.push({ query: "UPDATE survey_questions SET help = ?, other_label = ? WHERE id = ?", params: [question.help, question.otherLabel || null, before.id] });
    }
  }
  try {
    await executeDocumentStatementsAtomically(createDbContext(), statements);
  } catch {
    if (requiresEmpty && (await countResponses(survey.id)) > 0) return { success: false, error: lockedError };
    return { success: false, error: "다른 곳에서 설문을 고쳤습니다. 새로 고친 뒤 다시 저장해 주세요." };
  }
  revalidateSurveys(survey.id);
  return { success: true, version: nextVersion };
}

/** 관리자: 설문을 열거나 닫는다. 처음 열 때만 받는 사람에게 알린다. */
export async function setSurveyStatus(input: {
  surveyId: unknown;
  version: unknown;
  status: unknown;
  pushMode?: string;
}): Promise<ActionResult<{ version: number }>> {
  const session = await requireAdmin();
  if (await isReadOnlyRequest()) return { success: false, error: STUDENT_VIEW_WRITE_MESSAGE };
  const survey = await findSurvey(input?.surveyId, session);
  if (!survey) return { success: false, error: "설문을 찾을 수 없습니다." };
  const status = input.status === "OPEN" || input.status === "CLOSED" ? input.status : null;
  if (!status) return { success: false, error: "바꿀 상태를 확인하지 못했습니다." };
  if (input.version !== survey.version) return { success: false, error: "다른 곳에서 설문을 고쳤습니다. 새로 고친 뒤 다시 시도해 주세요." };
  const now = Date.now();
  if (status === "OPEN") {
    if (survey.closesAt && survey.closesAt.getTime() <= now) {
      return { success: false, error: "마감 시각이 지났습니다. 설문을 고쳐 마감 시각을 바꾼 뒤 여세요." };
    }
    if (!activeSurveyQuestions(await loadQuestions(survey.id)).length) return { success: false, error: "질문이 없는 설문은 열 수 없습니다." };
  }
  const nextVersion = survey.version + 1;
  const firstOpen = status === "OPEN" && !survey.openedAt;
  try {
    await executeDocumentStatementsAtomically(createDbContext(), [
      {
        query: `UPDATE surveys SET status = ?, version = ?, updated_at = ?, opened_at = COALESCE(opened_at, ?)
          WHERE id = ? AND deleted_at IS NULL AND version = ?`,
        params: [status, nextVersion, seconds(now), status === "OPEN" ? seconds(now) : null, survey.id, survey.version],
      },
      DOCUMENT_CONDITIONAL_WRITE_SENTINEL,
    ]);
  } catch {
    return { success: false, error: "다른 곳에서 설문을 고쳤습니다. 새로 고친 뒤 다시 시도해 주세요." };
  }
  if (firstOpen && !isSilentPush(session, input.pushMode)) {
    const students = await createDb().select({ id: profiles.id }).from(profiles).where(signedUpRecipients(survey.audience));
    if (students.length > 0) {
      await notifyPush(
        { kind: "profiles", profileIds: students.map((student) => student.id) },
        {
          category: "announcement",
          title: "새 설문",
          body: `‘${survey.title.length > 40 ? `${survey.title.slice(0, 39)}…` : survey.title}’ 설문에 답해 주세요.`,
          url: `/community/surveys/${encodeURIComponent(survey.id)}`,
          tag: `survey:${survey.id}`,
        },
        { excludeProfileId: session.user.id, community: { surveyId: survey.id } },
      );
    }
  }
  revalidateSurveys(survey.id);
  return { success: true, version: nextVersion };
}

/** 휴지통 이동·복구·영구 삭제는 확인한 버전에서만 가능하다. */
export async function deleteSurvey(input: { surveyId: unknown; version: unknown }): Promise<ActionResult> {
  const session = await requireAdmin();
  if (await isReadOnlyRequest()) return { success: false, error: STUDENT_VIEW_WRITE_MESSAGE };
  const survey = await findSurvey(input?.surveyId, session);
  if (!survey) return { success: true };
  if (input.version !== survey.version) return { success: false, error: "다른 곳에서 설문을 고쳤습니다. 새로 고친 뒤 다시 시도해 주세요." };
  const now = new Date();
  const rows = await createDb().update(surveys)
    .set({ deletedAt: now, updatedAt: now, version: survey.version + 1 })
    .where(and(eq(surveys.id, survey.id), eq(surveys.version, survey.version), isNull(surveys.deletedAt)))
    .returning({ id: surveys.id });
  if (!rows.length) return { success: false, error: "설문이 바뀌었습니다. 새로 고친 뒤 다시 시도해 주세요." };
  revalidateSurveys(survey.id);
  revalidatePath("/community/trash");
  return { success: true };
}

export async function getTrashedSurveys() {
  await requireAdmin();
  return createDb().select({
    id: surveys.id, audience: surveys.audience, title: surveys.title, status: surveys.status, deletedAt: surveys.deletedAt, version: surveys.version,
    responseCount: sql<number>`(SELECT count(*) FROM survey_responses r WHERE r.survey_id = "surveys"."id")`.mapWith(Number),
  }).from(surveys).where(isNotNull(surveys.deletedAt)).orderBy(desc(surveys.deletedAt));
}

export async function changeTrashedSurvey(id: string, version: number, action: "restore" | "purge"): Promise<ActionResult> {
  await requireAdmin();
  if (await isReadOnlyRequest()) return { success: false, error: STUDENT_VIEW_WRITE_MESSAGE };
  if (action !== "restore" && action !== "purge") return { success: false, error: "작업을 확인해 주세요." };
  const db = createDb();
  const where = and(eq(surveys.id, id), eq(surveys.version, version), isNotNull(surveys.deletedAt));
  const rows = action === "purge"
    ? await db.delete(surveys).where(where).returning({ id: surveys.id })
    : await db.update(surveys).set({
      deletedAt: null, updatedAt: new Date(), version: version + 1,
      status: sql`CASE WHEN status = 'DRAFT' THEN 'DRAFT' ELSE 'CLOSED' END`,
    }).where(where).returning({ id: surveys.id });
  if (!rows.length) return { success: false, error: "설문이 바뀌었습니다. 새로 고친 뒤 다시 시도해 주세요." };
  revalidateSurveys(id);
  revalidatePath("/community/trash");
  return { success: true };
}

/** 편집기는 화면 순번으로 조건을 편집하고, 저장할 때 원래 순번을 함께 보낸다. */
export async function getSurveyForEdit(surveyId: string): Promise<SurveyEditData | null> {
  const session = await requireAdmin();
  const survey = await findSurvey(surveyId, session);
  if (!survey) return null;
  const [stored, responseCount, answers] = await Promise.all([
    loadQuestions(survey.id), countResponses(survey.id),
    createDb().select({ questionId: surveyAnswers.questionId, value: surveyAnswers.value })
      .from(surveyAnswers).innerJoin(surveyQuestions, eq(surveyQuestions.id, surveyAnswers.questionId))
      .where(and(eq(surveyQuestions.surveyId, surveyId), isNull(surveyQuestions.removedAt))),
  ]);
  const questions = activeSurveyQuestions(stored).map((question) => {
    const order = surveyOptionOrder(question);
    const condition = question.showIf;
    const source = condition && stored[condition.question];
    const counts = question.options.map(() => 0);
    let answerCount = 0;
    let otherCount = 0;
    for (const row of answers) {
      if (row.questionId !== question.id) continue;
      answerCount++;
      const value = parseStoredSurveyAnswer(question.kind, row.value);
      for (const index of surveyPicks(value)) if (counts[index] !== undefined) counts[index]++;
      const { note, choice, removedOther } = splitSurveyAnswer(value);
      if (!removedOther && note && (question.kind === "MULTI" || choice === null)) otherCount++;
    }
    return {
      ...question, optionView: undefined, answerCount, optionCounts: counts, otherCount,
      options: order.map((index) => question.options[index]!), optionIndices: order,
      showIf: condition && source ? { ...condition, options: condition.options.map((index) => surveyOptionOrder(source).indexOf(index)) } : null,
    };
  });
  return {
    id: survey.id,
    audience: survey.audience,
    version: survey.version,
    title: survey.title,
    description: survey.description,
    publicResults: survey.publicResults,
    repeatable: survey.repeatable,
    status: survey.status,
    closesAt: survey.closesAt,
    questions,
    responseCount,
  };
}

function surveyName(profile: { displayName: string | null; nickname: string | null }) {
  const real = profile.displayName?.trim();
  const nick = profile.nickname?.trim();
  return nick && real ? `${nick} (${real})` : real || nick || "이름 미등록";
}

/** 관리자가 본 시점 이후 고친 답에는 확인 표시를 남기지 않는다. */
export async function setSurveyResponseAck(responseId: string, updatedAt: number, acked: boolean): Promise<ActionResult> {
  await requireAdmin();
  if (await isReadOnlyRequest()) return { success: false, error: STUDENT_VIEW_WRITE_MESSAGE };
  if (typeof responseId !== "string" || !Number.isSafeInteger(updatedAt) || typeof acked !== "boolean") {
    return { success: false, error: "응답을 확인해 주세요." };
  }
  const rows = await createDb().update(surveyResponses).set({ ackedAt: acked ? new Date() : null })
    .where(and(eq(surveyResponses.id, responseId), eq(surveyResponses.named, true),
      eq(surveyResponses.updatedAt, new Date(updatedAt)),
      sql`EXISTS (SELECT 1 FROM surveys s WHERE s.id = "survey_responses"."survey_id" AND s.deleted_at IS NULL)`))
    .returning({ surveyId: surveyResponses.surveyId });
  if (!rows[0]) return { success: false, error: "답이 바뀌었습니다. 새로 고친 뒤 다시 확인해 주세요." };
  revalidateSurveys(rows[0].surveyId);
  return { success: true };
}

/** 공개 여부와 답을 한 문장으로 읽어 다시 내는 중에도 익명 답이 이전 이름에 붙지 않게 한다. */
export async function getSurveyResults(surveyId: string): Promise<SurveyResults | null> {
  const session = await requireAdmin();
  const survey = await findSurvey(surveyId, session);
  if (!survey) return null;
  return readSurveyResults(survey, false);
}

/** 열려 있으면 먼저 답한 학생만, 마감 뒤에는 모든 학생이 공개 결과를 볼 수 있다. */
export async function getPublicSurveyResults(surveyId: string): Promise<PublicSurveyResults | null> {
  const session = await requirePortalAuth();
  const studentId = requireStudent(session);
  if (session.studentView) return null;
  const survey = await findSurvey(surveyId, session);
  if (!survey || survey.status === "DRAFT" || !survey.publicResults) return null;
  if (isSurveyAccepting(survey.status, survey.closesAt, Date.now())) {
    const [mine] = await createDb().select({ id: surveyResponses.id }).from(surveyResponses)
      .where(and(eq(surveyResponses.surveyId, survey.id), eq(surveyResponses.studentId, studentId))).limit(1);
    if (!mine) return null;
  }
  const { repeatable, responseCount, people, questions, hasAnonymousAnswers } = await readSurveyResults(survey, true);
  // 조회 중 비공개로 바뀌거나 다시 열린 설문의 결과도 보내지 않는다.
  const latest = await findSurvey(survey.id, session);
  if (!latest?.publicResults || latest.version !== survey.version || hasAnonymousAnswers) return null;
  return { repeatable, responseCount, people, questions };
}

async function readSurveyResults(survey: typeof surveys.$inferSelect, forStudents: boolean): Promise<SurveyResults> {
  const db = createDb();
  const [questions, students, rows] = await Promise.all([
    loadQuestions(survey.id),
    forStudents ? [] : db.select({ id: profiles.id, name: communityAuthorName(true), at: surveyViews.firstViewedAt })
      .from(profiles)
      .leftJoin(surveyViews, and(eq(surveyViews.profileId, profiles.id), eq(surveyViews.surveyId, survey.id)))
      .where(signedUpRecipients(survey.audience))
      .orderBy(asc(surveyViews.firstViewedAt), asc(profiles.id)),
    db.select({
      responseId: surveyResponses.id,
      named: surveyResponses.named,
      submittedAt: surveyResponses.updatedAt,
      ackedAt: surveyResponses.ackedAt,
      studentId: profiles.id,
      displayName: forStudents ? groupDisplayName(false) : profiles.displayName,
      nickname: forStudents ? sql<null>`NULL` : profiles.nickname,
      member: forStudents ? sql<number>`0` : sql<number>`${profiles.accountStatus} = 'COMMUNITY'`,
      questionId: surveyAnswers.questionId,
      value: surveyAnswers.value,
    }).from(surveyResponses)
      .leftJoin(profiles, and(eq(surveyResponses.named, true), eq(profiles.id, surveyResponses.studentId)))
      .leftJoin(surveyAnswers, eq(surveyAnswers.responseId, surveyResponses.id))
      .where(eq(surveyResponses.surveyId, survey.id))
      .orderBy(desc(surveyResponses.updatedAt), desc(sql`survey_responses.rowid`)),
  ]);
  const kinds = new Map(questions.map((question) => [question.id, question.kind]));
  const people = new Map<string, SurveyResults["people"][number]>();
  const respondents = new Set<string>();
  const anonymous = new Set<string>();
  const archivedAnonymous = new Set<string>();
  const answers: { responseId: string; questionId: string; value: string }[] = [];
  for (const row of rows) {
    const { responseId, questionId, value } = row;
    const wasAnonymous = value?.startsWith("\n");
    if (questionId && value !== null) {
      if (wasAnonymous) archivedAnonymous.add(`${responseId}:${questionId}`);
      answers.push({ responseId, questionId, value: wasAnonymous ? value.slice(1) : value });
    }
    if (!row.named || !row.studentId) {
      anonymous.add(responseId);
      continue;
    }
    respondents.add(row.studentId);
    let person = people.get(responseId);
    if (!person) {
      person = {
        name: row.member ? `${surveyName(row)} · 멤버` : surveyName(row), submittedAt: row.submittedAt, answers: {},
        ...(!forStudents ? { responseId, acked: Boolean(row.ackedAt) } : {}),
      };
      people.set(responseId, person);
    }
    const kind = questionId && kinds.get(questionId);
    if (kind && value !== null && !wasAnonymous) person.answers[questionId] = parseStoredSurveyAnswer(kind, value);
  }
  const hasAnonymousAnswers = anonymous.size > 0 || archivedAnonymous.size > 0;
  // 이름을 남기고 답한 학생은 열람 기록이 없어도(배포 사이의 이전 버전 등) 읽은 것으로 본다.
  const answeredAt = new Map(rows.flatMap((row) => row.named && row.studentId ? [[row.studentId, row.submittedAt] as const] : []));
  const readers = students.flatMap(({ id, name, at: viewedAt }) => {
    const at = viewedAt ?? answeredAt.get(id);
    return at ? [{ id, name: name ?? "이름 없음", at, answered: respondents.has(id) }] : [];
  });
  return {
    id: survey.id,
    audience: survey.audience,
    version: survey.version,
    title: survey.title,
    description: survey.description,
    publicResults: survey.publicResults,
    repeatable: survey.repeatable,
    status: survey.status,
    closesAt: survey.closesAt,
    responseCount: people.size + anonymous.size,
    targetCount: students.length,
    hasOpened: Boolean(survey.openedAt),
    anonymousCount: anonymous.size,
    hasAnonymousAnswers,
    respondentCount: hasAnonymousAnswers ? null : respondents.size,
    people: survey.repeatable ? [...people.values()] : [...people.values()].sort((a, b) => a.name.localeCompare(b.name, "ko")),
    // 익명 답이 하나라도 있으면 읽은 학생과 안 읽은 학생 모두 서버에서 감춘다.
    readSummary: forStudents || survey.status === "DRAFT" ? null : {
      count: readers.length,
      names: hasAnonymousAnswers ? null : {
        readers,
        unread: students.filter(({ id, at }) => !at && !answeredAt.has(id)).map(({ id, name }) => ({ id, name: name ?? "이름 없음" }))
          .sort((a, b) => a.name.localeCompare(b.name, "ko")),
      },
    },
    questions: summarizeSurvey(questions, answers, new Set(people.keys()), [...people.keys(), ...anonymous], archivedAnonymous),
  };
}

// ─── 목록(관리자·학생) ────────────────────────────────

const SURVEY_LIST_LIMIT = 100;

/** 설문 목록(최근 100개, 더 있으면 truncated). 관리자는 모든 설문과 응답 수, 학생은 초안이 아닌 설문과 내 응답 여부. */
export async function listSurveys(): Promise<{ surveys: SurveyListItem[]; truncated: boolean }> {
  const session = await requirePortalAuth();
  const db = createDb();
  const isAdmin = session.user.role === "admin";
  const found = await db
    .select({
      ...(isAdmin ? { readCount: sql<number>`(
        SELECT count(*) FROM profiles WHERE ${signedUpRecipients(sql`"surveys"."audience"`)} AND (
          EXISTS (SELECT 1 FROM survey_views AS v WHERE v.survey_id = "surveys"."id" AND v.profile_id = profiles.id)
          OR (EXISTS (SELECT 1 FROM survey_responses AS r WHERE r.survey_id = "surveys"."id" AND r.student_id = profiles.id AND r.named = 1)))
      )`.mapWith(Number) } : {}),
      id: surveys.id, audience: surveys.audience, title: surveys.title, publicResults: surveys.publicResults, repeatable: surveys.repeatable,
      status: surveys.status, closesAt: surveys.closesAt, createdAt: surveys.createdAt,
    })
    .from(surveys)
    .where(and(isNull(surveys.deletedAt), audienceAccess(surveys.audience, session), isAdmin ? undefined : ne(surveys.status, "DRAFT")))
    .orderBy(desc(surveys.createdAt), desc(surveys.id))
    .limit(SURVEY_LIST_LIMIT + 1);
  const rows = found.slice(0, SURVEY_LIST_LIMIT);
  if (rows.length === 0) return { surveys: [], truncated: false };
  // 학생 시선으로 한 명씩 열어 익명 응답 여부를 확인할 수 없도록 응답을 조회하지 않는다.
  const ids = session.studentView ? [] : rows.map((row) => row.id);
  const counts = new Map<string, number>();
  const newQuestions = new Set<string>();
  for (let start = 0; start < ids.length; start += 90) {
    const chunk = ids.slice(start, start + 90);
    const found = await db
      .select({ surveyId: surveyResponses.surveyId, value: count(),
        fresh: sql<number>`EXISTS (SELECT 1 FROM survey_questions q WHERE q.survey_id = "survey_responses"."survey_id"
          AND q.removed_at IS NULL AND q.added_at > "survey_responses"."updated_at")`,
      })
      .from(surveyResponses)
      .where(isAdmin
        ? inArray(surveyResponses.surveyId, chunk)
        : and(inArray(surveyResponses.surveyId, chunk), eq(surveyResponses.studentId, session.user.id)))
      .groupBy(surveyResponses.surveyId);
    for (const row of found) {
      counts.set(row.surveyId, row.value);
      if (row.fresh) newQuestions.add(row.surveyId);
    }
  }
  return {
    surveys: rows.map((row) => ({
      ...row,
      responseCount: counts.get(row.id) ?? 0,
      hasNewQuestions: !isAdmin && !row.repeatable && newQuestions.has(row.id),
      responded: !isAdmin && !row.repeatable && (counts.get(row.id) ?? 0) > 0,
    })),
    truncated: found.length > SURVEY_LIST_LIMIT,
  };
}

// ─── 학생 ────────────────────────────────

/** 미리 받기와 분리해 학생 화면이 실제로 보일 때만 호출한다. */
export async function recordSurveyView(surveyId: string): Promise<void> {
  if (await isReadOnlyRequest()) return;
  const { user, studentView, membership } = await requirePortalAuth();
  if (studentView || user.role !== "student" || !user.id || typeof surveyId !== "string" || !surveyId) return;
  await createDb().run(sql`
    INSERT OR IGNORE INTO survey_views (survey_id, profile_id, first_viewed_at)
    SELECT id, ${user.id}, ${seconds(Date.now())} FROM surveys WHERE id = ${surveyId} AND deleted_at IS NULL AND status <> 'DRAFT'
      AND ${audienceAccess(surveys.audience, { membership })}
  `);
}

/** 학생: 응답 화면. 초안은 없는 것으로 본다. 내 응답만 함께 읽는다. */
export async function getSurveyForStudent(surveyId: string): Promise<StudentSurvey | null> {
  const session = await requirePortalAuth();
  const studentId = requireStudent(session);
  const survey = await findSurvey(surveyId, session);
  if (!survey || survey.status === "DRAFT") return null;
  const db = createDb();
  const [stored, rows] = await Promise.all([
    loadQuestions(survey.id),
    session.studentView ? [] : db
      .select({
        id: surveyResponses.id, named: surveyResponses.named,
        updatedAt: surveyResponses.updatedAt,
        submittedAt: survey.repeatable ? surveyResponses.updatedAt : surveyResponses.submittedAt,
        questionId: surveyAnswers.questionId, value: surveyAnswers.value,
      })
      .from(surveyResponses)
      .leftJoin(surveyAnswers, eq(surveyAnswers.responseId, surveyResponses.id))
      .where(and(eq(surveyResponses.surveyId, survey.id), eq(surveyResponses.studentId, studentId)))
      .orderBy(desc(surveyResponses.updatedAt), desc(sql`survey_responses.rowid`)),
  ]);
  const questions = activeSurveyQuestions(stored).map((question) => {
    const order = surveyOptionOrder(question);
    const updated = !survey.repeatable && rows[0]?.updatedAt;
    return {
      ...question, isNew: Boolean(updated && question.addedAt && question.addedAt > updated),
      // 학생에게 지운 문구나 과거 질문 ID를 보내지 않는다.
      options: order.map((index) => question.options[index]!),
      optionView: { order, removed: [] },
      needsReselection: false,
    };
  });
  const byId = new Map(questions.map((question) => [question.id, question]));
  const entries = new Map<string, StudentSurvey["history"][number]>();
  for (const row of rows) {
    let entry = entries.get(row.id);
    if (!entry) {
      entry = { submittedAt: row.submittedAt, named: row.named, answers: {} };
      entries.set(row.id, entry);
    }
    if (!row.questionId || row.value === null) continue;
    const question = byId.get(row.questionId);
    if (!question) continue;
    const value = parseStoredSurveyAnswer(question.kind, row.value);
    const picks = surveyPicks(value);
    const { note, removedOther } = splitSurveyAnswer(value);
    if (removedOther || (question.kind === "SINGLE" || question.kind === "MULTI") && picks.some((slot) => !question.optionView.order.includes(slot))) {
      question.needsReselection = !survey.repeatable;
      const kept = picks.filter((slot) => question.optionView.order.includes(slot));
      if (kept.length || (note && !removedOther)) entry.answers[row.questionId] = joinSurveyAnswer(kept.length ? kept : null, removedOther ? "" : note);
    } else entry.answers[row.questionId] = value;
  }
  const response = survey.repeatable ? null : entries.values().next().value;
  return {
    version: survey.version,
    id: survey.id,
    title: survey.title,
    description: survey.description,
    publicResults: survey.publicResults,
    repeatable: survey.repeatable,
    status: survey.status,
    closesAt: survey.closesAt,
    accepting: isSurveyAccepting(survey.status, survey.closesAt, Date.now()),
    questions,
    answers: response?.answers ?? null,
    history: survey.repeatable ? [...entries.values()] : [],
    submittedAt: response?.submittedAt ?? null,
    previouslyNamed: response?.named ?? null,
  };
}

/**
 * 학생: 한 번 설문은 기존 답을 고치고 여러 번 설문은 요청별로 한 번만 저장한다.
 * 응답 받는 중(열림·마감 전)인 설문에만 쓰고, 학생 id는 session에서만 정한다.
 */
export async function submitSurveyResponse(input: { version?: number; surveyId: unknown; answers: unknown; publicResults: unknown; entryKey?: unknown }): Promise<ActionResult<{ updated: boolean }>> {
  if (await isReadOnlyRequest()) return { success: false, error: STUDENT_VIEW_WRITE_MESSAGE };
  const session = await requirePortalAuth();
  if (session.studentView) return { success: false, error: STUDENT_VIEW_WRITE_MESSAGE };
  const studentId = requireStudent(session);
  const survey = await findSurvey(input?.surveyId, session);
  if (!survey || survey.status === "DRAFT") return { success: false, error: "설문을 찾을 수 없습니다." };
  const now = Date.now();
  if (!isSurveyAccepting(survey.status, survey.closesAt, now)) return { success: false, error: "마감된 설문입니다." };
  const changed = "답을 보는 사람이 바뀌었습니다. 쓴 답은 남아 있으니 새로 고쳐 안내를 확인한 뒤 다시 보내 주세요.";
  if (input.publicResults !== survey.publicResults) return { success: false, error: changed };
  const modeChanged = "응답 횟수 설정을 확인해 주세요. 화면을 새로 고친 뒤 다시 보내 주세요.";
  const entryKey = input.entryKey === undefined ? "" : parseCreationOperationId(input.entryKey);
  if (entryKey === null || Boolean(entryKey) !== survey.repeatable) return { success: false, error: modeChanged };
  const questions = await loadQuestions(survey.id);
  const parsed = normalizeSurveyAnswers(questions, input.answers);
  if (!parsed.ok) return {
    success: false,
    error: parsed.error,
    ...(input.version !== undefined && input.version !== survey.version && parsed.error !== SURVEY_QUESTIONS_CHANGED_ERROR
      ? { refreshQuestions: true } : {}),
  };

  const db = createDb();
  const match = and(eq(surveyResponses.surveyId, survey.id), eq(surveyResponses.studentId, studentId), eq(surveyResponses.entryKey, entryKey));
  const [before] = survey.repeatable ? [] : await db.select({ id: surveyResponses.id, named: surveyResponses.named })
    .from(surveyResponses).where(match).limit(1);
  // 화면에서 고를 수 없는 옛 선택만 남은 선택 질문은 새로 답할 때 덮는다.
  // 숨은 질문과 명시적으로 비운 답은 기존처럼 지운다.
  const skipped = before?.named ? visibleSurveyQuestions(questions, Object.fromEntries(
    questions.flatMap((question) => {
      const value = parsed.value.get(question.id);
      return value === undefined ? [] : [[question.id, parseStoredSurveyAnswer(question.kind, value)]];
    }),
  )).filter((q) => (q.kind === "SINGLE" || q.kind === "MULTI") && !parsed.value.has(q.id)
    && !Object.hasOwn(input.answers ?? {}, q.id)).map((q) => q.id) : [];
  const updatedAt = Math.max(seconds(now), ...activeSurveyQuestions(questions).map((q) => seconds(q.addedAt?.getTime() ?? 0)));
  const responseId = createSecureUuid();
  const responseOf = "(SELECT id FROM survey_responses WHERE survey_id = ? AND student_id = ? AND entry_key = ?)";
  const keyParams = [survey.id, studentId, entryKey];
  const statements: DocumentAtomicStatement[] = [
    // 다시 낼 수 없는 지운 질문의 익명 답은 새 이름에 연결하지 않는다.
    // 입력은 좌우 공백이 제거되므로 맨 앞 줄바꿈은 이전 익명 답에만 붙는 표지다.
    ...(!survey.repeatable && questions.some((q) => q.removedAt) ? [{
      query: `UPDATE survey_answers SET value = char(10) || value
        WHERE response_id = (SELECT id FROM survey_responses WHERE survey_id = ? AND student_id = ? AND entry_key = ? AND named = 0)
        AND question_id IN (SELECT id FROM survey_questions WHERE survey_id = ? AND removed_at IS NOT NULL)`,
      params: [...keyParams, survey.id],
    }] : []),
    {
      // 같은 초의 수정도 구별한다. 여러 번으로 전환해도 새 답은 이전 수정 시각보다 앞서지 않는다.
      // 중복 요청은 changes()가 0이라 뒤의 답 쓰기도 함께 취소된다.
      query: `INSERT INTO survey_responses (id, survey_id, student_id, entry_key, submitted_at, updated_at, named)
        SELECT ?, ?, ?, request_key, ?,
          max(?, coalesce((SELECT max(updated_at) FROM survey_responses WHERE survey_id = ? AND entry_key = ''), 0)),
          1 FROM (SELECT ? AS request_key) WHERE EXISTS (
          SELECT 1 FROM surveys WHERE id = ? AND deleted_at IS NULL AND version = ? AND public_results = ? AND repeatable = ? AND audience = ?
            AND ((repeatable = 0 AND request_key = '') OR (repeatable = 1
              AND request_key GLOB '????????-????-4???-[89ab]???-????????????'
              AND length(replace(request_key, '-', '')) = 32
              AND request_key NOT GLOB '*[^0-9a-f-]*'))
            AND status = 'OPEN' AND (closes_at IS NULL OR closes_at > ?)
        )
        ON CONFLICT (survey_id, student_id, entry_key) DO UPDATE SET
          updated_at = max(survey_responses.updated_at + 1, excluded.updated_at), named = excluded.named, acked_at = NULL
          WHERE excluded.entry_key = ''`,
      params: [responseId, survey.id, studentId, seconds(now), updatedAt, survey.id, entryKey,
        survey.id, survey.version, survey.publicResults ? 1 : 0, survey.repeatable ? 1 : 0, survey.audience,
        seconds(now)],
    },
    DOCUMENT_CONDITIONAL_WRITE_SENTINEL,
    {
      query: "INSERT OR IGNORE INTO survey_views (survey_id, profile_id, first_viewed_at) VALUES (?, ?, ?)",
      params: [survey.id, studentId, seconds(now)],
    },
    ...(!survey.repeatable ? [{
      query: `DELETE FROM survey_answers WHERE response_id = ${responseOf}
        AND question_id IN (SELECT id FROM survey_questions WHERE survey_id = ? AND removed_at IS NULL)
        AND CASE WHEN question_id IN (SELECT value FROM json_each(?)) THEN
          json_extract(value, '$.removedOther') IS NULL AND NOT EXISTS (
            SELECT 1 FROM survey_questions q, json_each(q.option_view, '$.removed') removed,
              json_each(coalesce(json_extract(survey_answers.value, '$.choice'), survey_answers.value)) pick
            WHERE q.id = survey_answers.question_id AND removed.value = pick.value
          )
        ELSE 1 END`,
      params: [...keyParams, survey.id, JSON.stringify(skipped)],
    }] : []),
    ...[...parsed.value].map(([questionId, value]) => ({
      query: `INSERT INTO survey_answers (response_id, question_id, value)
        SELECT ${responseOf}, id, ? FROM survey_questions WHERE id = ? AND survey_id = ? AND removed_at IS NULL`,
      params: [...keyParams, value, questionId, survey.id],
    })),
  ];
  try {
    await executeDocumentStatementsAtomically(createDbContext(), statements);
  } catch {
    if (survey.repeatable && await findSurvey(survey.id, session)) {
      const [saved] = await db.select({ id: surveyResponses.id, named: surveyResponses.named }).from(surveyResponses).where(match);
      if (saved) {
        const rows = await db.select().from(surveyAnswers).where(eq(surveyAnswers.responseId, saved.id));
        const same = saved.named && rows.length === parsed.value.size
          && rows.every((row) => parsed.value.get(row.questionId) === row.value);
        return same ? { success: true, updated: false } : { success: false, error: "앞서 보낸 답과 내용이 다릅니다. 쓴 답을 확인한 뒤 새로 보내 주세요." };
      }
    }
    const latest = await findSurvey(survey.id, session);
    if (!latest || !isSurveyAccepting(latest.status, latest.closesAt, Date.now())) return { success: false, error: "마감된 설문입니다." };
    if (latest.repeatable !== survey.repeatable) return { success: false, error: modeChanged };
    if (latest.publicResults !== survey.publicResults) return { success: false, error: changed };
    const latestIds = new Set((await loadQuestions(survey.id)).map((question) => question.id));
    if (questions.some((question) => !latestIds.has(question.id))) return { success: false, error: SURVEY_QUESTIONS_CHANGED_ERROR };
    return { success: false, error: "응답을 저장하지 못했습니다. 다시 시도해 주세요." };
  }
  revalidateSurveys(survey.id);
  revalidatePath("/dashboard/student");
  // 한 번 설문은 충돌 시 기존 id를 유지한다. 동시에 첫 답을 내도 실제로 추가한 요청만 알린다.
  const [profile] = await db.select({ displayName: profiles.displayName, nickname: profiles.nickname })
    .from(surveyResponses)
    .innerJoin(profiles, eq(profiles.id, surveyResponses.studentId))
    .where(eq(surveyResponses.id, responseId));
  if (profile) {
    await notifyPush({ kind: "role", role: "admin" }, {
      category: "community_post",
      title: survey.title,
      body: `${surveyName(profile)}님이 답을 보냈습니다`,
      url: `/community/surveys/${encodeURIComponent(survey.id)}`,
      tag: `survey:${survey.id}:${createSecureUuid()}`,
    });
  }
  return { success: true, updated: !profile };
}
