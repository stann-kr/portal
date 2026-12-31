/**
 * 커뮤니티 설문의 입력 규칙·답 검증·집계. 익명 답은 질문 사이에 연결할 수 없도록 서버에서 섞는다.
 */

import { sha256 } from "@noble/hashes/sha256";
import { bytesToHex, utf8ToBytes } from "@noble/hashes/utils";
import type { CommunityAudience } from "@/lib/community-audience";
import { withObjectParticle } from "@/lib/korean-particle";

export const SURVEY_QUESTION_KINDS = ["SINGLE", "MULTI", "TEXT", "SCALE"] as const;
export type SurveyQuestionKind = (typeof SURVEY_QUESTION_KINDS)[number];
export type SurveyStatus = "DRAFT" | "OPEN" | "CLOSED";

export const SURVEY_QUESTION_KIND_LABELS: Record<SurveyQuestionKind, string> = {
  SINGLE: "하나 고르기",
  MULTI: "여러 개 고르기",
  TEXT: "주관식",
  SCALE: "척도 1~5",
};

export const SURVEY_LIMITS = {
  title: 120,
  description: 2000,
  questions: 30,
  prompt: 300,
  options: 20,
  option: 100,
  scaleLabel: 30,
  textAnswer: 2000,
  note: 1000,
  help: 500,
} as const;

export const SCALE_VALUES = [1, 2, 3, 4, 5] as const;

export type SurveyCondition = { question: number; options: number[]; other: boolean };

export type SurveyQuestionInput = {
  id?: string;
  /** 편집 중 화면 순서별 저장 순번. 새 선택지는 null. */
  optionIndices?: (number | null)[];
  removedOptions?: number[];
  showIf?: SurveyCondition | null;
  kind: SurveyQuestionKind;
  prompt: string;
  required: boolean;
  /** 고르기 질문의 선택지. 다른 종류에서는 비어 있다. */
  options: string[];
  scaleMinLabel: string;
  scaleMaxLabel: string;
  /** 질문 아래에 보이는 예시·설명. */
  help: string;
  /** 고르기 질문의 마지막 "직접 입력" 선택지 이름. 비었으면 두지 않는다. */
  otherLabel: string;
};

export type SurveyInput = {
  audience?: CommunityAudience;
  removedQuestionIds?: string[];
  publicResults?: boolean;
  repeatable?: boolean;
  title: string;
  description: string;
  questions: SurveyQuestionInput[];
};

/** 저장한 선택지의 표시 순서와 지운 순번. */
export type SurveyOptionView = {
  order: number[];
  removed: number[];
  /** 완전히 지운 질문도 옛 화면에서 온 답인지 확인할 수 있게 첫 질문에 ID만 둔다. */
  deletedIds?: string[];
};

export type SurveyQuestion = SurveyQuestionInput & {
  id: string;
  optionView?: SurveyOptionView | null;
  removedAt?: Date | null;
  addedAt?: Date | null;
  answerCount?: number;
  optionCounts?: number[];
  otherCount?: number;
  isNew?: boolean;
  needsReselection?: boolean;
};

/** 저장 순번은 답과 조건의 공통 키다. 보이는 순서로 나열할 때만 변환한다. */
export function surveyOptionOrder(question: SurveyQuestion): number[] {
  return question.optionView?.order ?? question.options.map((_, index) => index);
}

export function activeSurveyQuestions<T extends { removedAt?: Date | null }>(questions: readonly T[]): T[] {
  return questions.filter((question) => !question.removedAt);
}

export function surveyPicks(value: unknown): number[] {
  const { choice } = splitSurveyAnswer(value);
  return Array.isArray(choice) ? choice : typeof choice === "number" ? [choice] : [];
}

type Result<T> = { ok: true; value: T } | { ok: false; error: string };

const oneLine = (value: unknown) => (typeof value === "string" ? value.replace(/\s+/gu, " ").trim() : "");
const multiLine = (value: unknown) =>
  typeof value === "string" ? value.replace(/\r\n?/gu, "\n").replace(/\n{3,}/gu, "\n\n").trim() : "";
const length = (value: string) => [...value].length;

/** 순서를 정규화해 같은 선택지 조합은 같은 조건으로 본다. */
export function parseSurveyCondition(value: unknown, previous: readonly SurveyQuestionInput[]): SurveyCondition | null {
  if (!value || typeof value !== "object") return null;
  const { question, options, other } = value as Partial<SurveyCondition>;
  if (typeof question !== "number" || !Number.isInteger(question) || !Array.isArray(options) || typeof other !== "boolean") return null;
  const source = previous[question];
  if (!source || (source.kind !== "SINGLE" && source.kind !== "MULTI")) return null;
  if (other && !source.otherLabel) return null;
  if ((!other && !options.length) || options.length > source.options.length || new Set(options).size !== options.length) return null;
  if (options.some((option) => !Number.isInteger(option) || option < 0 || option >= source.options.length)) return null;
  return { question, options: [...options].sort((a, b) => a - b), other };
}

export function surveyConditionLabels(source: SurveyQuestionInput, condition: SurveyCondition): string {
  const labels = condition.options.map((option) => source.options[option]);
  if (condition.other) labels.push(source.otherLabel);
  const last = labels.at(-1) ?? "";
  return labels.map((label) => `‘${label}’`).join(" 또는 ") + withObjectParticle(last).slice(last.length);
}

/** 만들기·고치기 입력을 다듬고 검사한다. 빈 선택지 줄은 버린다. */
export function normalizeSurveyInput(raw: unknown): Result<SurveyInput> {
  const input = (raw ?? {}) as Record<string, unknown>;
  if (input.audience !== undefined && input.audience !== "ALL" && input.audience !== "ENROLLED") {
    return { ok: false, error: "받는 사람을 다시 골라 주세요." };
  }
  const title = oneLine(input.title);
  if (!title) return { ok: false, error: "설문 제목을 적어 주세요." };
  if (length(title) > SURVEY_LIMITS.title) return { ok: false, error: `제목은 ${SURVEY_LIMITS.title}자까지 쓸 수 있습니다.` };
  const description = multiLine(input.description);
  if (length(description) > SURVEY_LIMITS.description) {
    return { ok: false, error: `설명은 ${SURVEY_LIMITS.description}자까지 쓸 수 있습니다.` };
  }
  const rawQuestions = Array.isArray(input.questions) ? input.questions : [];
  if (rawQuestions.length === 0) return { ok: false, error: "질문을 하나 이상 넣어 주세요." };
  if (rawQuestions.length > SURVEY_LIMITS.questions) return { ok: false, error: `질문은 ${SURVEY_LIMITS.questions}개까지 넣을 수 있습니다.` };
  const questions: SurveyQuestionInput[] = [];
  for (const [index, item] of rawQuestions.entries()) {
    const question = (item ?? {}) as Record<string, unknown>;
    const at = `${index + 1}번 질문`;
    const kind = SURVEY_QUESTION_KINDS.find((value) => value === question.kind);
    if (!kind) return { ok: false, error: `${at}의 종류를 골라 주세요.` };
    const prompt = multiLine(question.prompt);
    if (!prompt) return { ok: false, error: `${at}을 적어 주세요.` };
    if (length(prompt) > SURVEY_LIMITS.prompt) return { ok: false, error: `${at}은 ${SURVEY_LIMITS.prompt}자까지 쓸 수 있습니다.` };
    const choice = kind === "SINGLE" || kind === "MULTI";
    const options = choice && Array.isArray(question.options) ? question.options.map(oneLine).filter(Boolean) : [];
    if (choice) {
      if (options.length < 2) return { ok: false, error: `${at}에 선택지를 두 개 이상 넣어 주세요.` };
      if (options.length > SURVEY_LIMITS.options) return { ok: false, error: `${at}의 선택지는 ${SURVEY_LIMITS.options}개까지입니다.` };
      if (options.some((option) => length(option) > SURVEY_LIMITS.option)) {
        return { ok: false, error: `${at}의 선택지는 ${SURVEY_LIMITS.option}자까지 쓸 수 있습니다.` };
      }
      if (new Set(options).size !== options.length) return { ok: false, error: `${at}에 같은 선택지가 두 번 있습니다.` };
    }
    const help = multiLine(question.help);
    if (length(help) > SURVEY_LIMITS.help) return { ok: false, error: `${at}의 예시는 ${SURVEY_LIMITS.help}자까지 쓸 수 있습니다.` };
    const otherLabel = choice ? oneLine(question.otherLabel) : "";
    if (length(otherLabel) > SURVEY_LIMITS.option) {
      return { ok: false, error: `${at}의 직접 입력 이름은 ${SURVEY_LIMITS.option}자까지 쓸 수 있습니다.` };
    }
    if (otherLabel && options.includes(otherLabel)) return { ok: false, error: `${at}에 같은 선택지가 두 번 있습니다.` };
    const scaleMinLabel = kind === "SCALE" ? oneLine(question.scaleMinLabel) : "";
    const scaleMaxLabel = kind === "SCALE" ? oneLine(question.scaleMaxLabel) : "";
    if (length(scaleMinLabel) > SURVEY_LIMITS.scaleLabel || length(scaleMaxLabel) > SURVEY_LIMITS.scaleLabel) {
      return { ok: false, error: `${at}의 척도 이름은 ${SURVEY_LIMITS.scaleLabel}자까지 쓸 수 있습니다.` };
    }
    const showIf = parseSurveyCondition(question.showIf, questions);
    if (question.showIf != null && !showIf) {
      const condition = question.showIf as Partial<SurveyCondition>;
      if (condition.other === true && typeof condition.question === "number" && !questions[condition.question]?.otherLabel) {
        return { ok: false, error: `${at}의 조건에 쓰인 직접 입력은 지울 수 없습니다.` };
      }
      return { ok: false, error: `${at}의 보이는 조건을 확인해 주세요. 앞의 고르기 질문과 선택지를 골라 주세요.` };
    }
    questions.push({ showIf, kind, prompt, required: question.required === true, options, scaleMinLabel, scaleMaxLabel, help, otherLabel });
  }
  return { ok: true, value: {
    title, description, questions,
    audience: input.audience,
    repeatable: typeof input.repeatable === "boolean" ? input.repeatable : undefined,
    publicResults: typeof input.publicResults === "boolean" ? input.publicResults : undefined,
  } };
}

/** 만들기 재시도와 첫 응답 전 구조 비교에 쓴다. */
export function surveyStructureSignature(questions: readonly SurveyQuestionInput[]): string {
  return JSON.stringify(questions.map((question) => [
    question.kind,
    question.prompt,
    question.required,
    question.options,
    question.scaleMinLabel,
    question.scaleMaxLabel,
    question.showIf ?? null,
  ]));
}

/** 여러 개 고르기로 넓히기 전 화면이나 보관본이 보낸 하나 고른 답을 목록으로 읽는다. */
export const widenSurveyChoice = (kind: SurveyQuestionKind, choice: unknown): unknown =>
  kind === "MULTI" && Number.isInteger(choice) ? [choice] : choice;

/** 응답을 받는 중인지(열림이고 마감 시각 전). */
export function isSurveyAccepting(status: SurveyStatus, closesAt: Date | null, now: number): boolean {
  return status === "OPEN" && (!closesAt || closesAt.getTime() > now);
}

/** 학생이 보는 상태 이름. 초안은 학생에게 보이지 않는다. */
export function surveyStatusLabel(status: SurveyStatus, closesAt: Date | null, now: number): string {
  if (status === "DRAFT") return "초안";
  return isSurveyAccepting(status, closesAt, now) ? "응답 받는 중" : "마감됨";
}

type SurveyChoice = number | number[] | null;
/** 고르기·척도 답에 덧붙인 다른 의견. 고른 것 없이 의견만 적을 수도 있다. */
export type SurveyNotedAnswer = { choice: SurveyChoice; note: string; removedOther?: string };

/** 화면의 답 값: 하나 고르기는 선택지 순번, 여러 개는 순번 목록, 척도는 1~5, 주관식은 글. 비었으면 답하지 않은 것이다. */
export type SurveyAnswerValue = SurveyChoice | string | SurveyNotedAnswer;

/** 고르기·척도 답을 고른 것과 다른 의견으로 나눈다. */
export function splitSurveyAnswer(value: unknown): { choice: unknown; note: string; removedOther?: string } {
  if (value && typeof value === "object" && !Array.isArray(value)) {
    const { choice, note, removedOther } = value as Record<string, unknown>;
    return { choice: choice ?? null, note: typeof note === "string" ? note : "",
      ...(typeof removedOther === "string" ? { removedOther } : {}) };
  }
  return { choice: value ?? null, note: "" };
}

/** 의견이 없으면 고른 것만 남긴다(의견 칸이 생기기 전과 같은 값). */
export const joinSurveyAnswer = (choice: SurveyChoice, note: string): SurveyAnswerValue => (note ? { choice, note } : choice);

/** 앞에서부터 한 번만 판정한다. 숨은 질문의 보관된 답은 다음 조건을 열지 않는다. */
export function visibleSurveyQuestions<T extends Pick<SurveyQuestion, "id" | "kind" | "showIf" | "removedAt">>(
  questions: readonly T[],
  answers: Record<string, unknown>,
  // 학생이 직접 입력을 고르고 아직 글을 쓰지 않은 동안에도 이어지는 질문을 보여 준다.
  pendingOther?: ReadonlySet<string>,
  includeArchived = false,
): T[] {
  const visible = new Set<T>();
  for (const question of questions) {
    if (question.removedAt) {
      // 지운 뒤 기준 답을 바꿔도 이미 받은 답은 결과에서 사라지지 않는다.
      if (includeArchived && answers[question.id] !== undefined) visible.add(question);
      continue;
    }
    const condition = question.showIf;
    if (condition) {
      const source = questions[condition.question];
      if (!source || !visible.has(source)) continue;
      const { choice, note } = splitSurveyAnswer(answers[source.id]);
      const picked = source.kind === "MULTI" ? (Array.isArray(choice) ? choice : []) : [choice];
      const other = (source.kind === "MULTI" || choice === null || choice === "") && (note.trim() || pendingOther?.has(source.id));
      if (!(condition.other && other) && !condition.options.some((option) => picked.includes(option))) continue;
    }
    visible.add(question);
  }
  return [...visible];
}

export const SURVEY_QUESTIONS_CHANGED_ERROR =
  "설문의 질문이 그 사이 바뀌었습니다. 쓴 답은 이 화면에 남아 있으니 필요한 글을 복사해 두고, 화면을 새로 고친 뒤 다시 답해 주세요.";

/** 답 묶음을 검사해 저장할 값(질문 id → 저장 문자열)으로 바꾼다. 모르는 질문 id·범위 밖 값은 거부한다. */
export function normalizeSurveyAnswers(
  questions: readonly SurveyQuestion[],
  raw: unknown,
): Result<Map<string, string>> {
  const answers = { ...(raw && typeof raw === "object" ? raw : {}) } as Record<string, unknown>;
  const known = new Set(questions.map((question) => question.id));
  for (const id of questions[0]?.optionView?.deletedIds ?? []) known.add(id);
  if (Object.keys(answers).some((id) => !known.has(id))) {
    return { ok: false, error: SURVEY_QUESTIONS_CHANGED_ERROR };
  }
  for (const { id, kind } of questions) {
    if (kind !== "MULTI" || !(id in answers)) continue;
    const { choice, note } = splitSurveyAnswer(answers[id]);
    if (Number.isInteger(choice)) answers[id] = joinSurveyAnswer(widenSurveyChoice(kind, choice) as SurveyChoice, note);
  }
  const stored = new Map<string, string>();
  for (const [index, question] of visibleSurveyQuestions(questions, answers).entries()) {
    const answer = answers[question.id];
    const { choice: value, note: rawNote } = question.kind === "TEXT" ? { choice: answer, note: "" } : splitSurveyAnswer(answer);
    const at = `${index + 1}번 질문`;
    if (question.optionView && surveyPicks(answer).some((pick) => question.optionView!.removed.includes(pick))) {
      return { ok: false, error: `${at}에서 고른 선택지가 지워졌습니다. 다시 골라 주세요.` };
    }
    const note = multiLine(rawNote);
    if (length(note) > SURVEY_LIMITS.note) return { ok: false, error: `${at}의 다른 의견은 ${SURVEY_LIMITS.note}자까지 쓸 수 있습니다.` };
    let text: string | null = null;
    if (question.kind === "TEXT") {
      const body = multiLine(value);
      if (length(body) > SURVEY_LIMITS.textAnswer) return { ok: false, error: `${at}의 답은 ${SURVEY_LIMITS.textAnswer}자까지 쓸 수 있습니다.` };
      text = body || null;
    } else if (question.kind === "SCALE") {
      if (value !== null && value !== undefined && value !== "") {
        if (!SCALE_VALUES.some((scale) => scale === value)) return { ok: false, error: `${at}의 답을 다시 골라 주세요.` };
        text = String(value);
      }
    } else if (question.kind === "SINGLE") {
      if (value !== null && value !== undefined && value !== "") {
        if (!Number.isInteger(value) || (value as number) < 0 || (value as number) >= question.options.length) {
          return { ok: false, error: `${at}의 답을 다시 골라 주세요.` };
        }
        text = String(value);
      }
    } else {
      const list = Array.isArray(value) ? value : [];
      if (list.some((item) => !Number.isInteger(item) || item < 0 || item >= question.options.length)) {
        return { ok: false, error: `${at}의 답을 다시 골라 주세요.` };
      }
      const unique = [...new Set(list as number[])].sort((first, second) => first - second);
      text = unique.length ? JSON.stringify(unique) : null;
    }
    if (note) text = JSON.stringify({ choice: text === null ? null : JSON.parse(text), note });
    if (text === null) {
      if (question.required) return { ok: false, error: `${at}은 꼭 답해야 합니다.` };
      continue;
    }
    stored.set(question.id, text);
  }
  return { ok: true, value: stored };
}

/** 저장된 답 문자열을 화면 값으로 되돌린다(학생 본인의 응답 고치기). */
export function parseStoredSurveyAnswer(kind: SurveyQuestionKind, value: string): SurveyAnswerValue {
  if (kind === "TEXT") return value;
  if (value.startsWith("{")) {
    try {
      const { choice, note, removedOther } = splitSurveyAnswer(JSON.parse(value));
      const pick = choice === null ? null : parseStoredSurveyAnswer(kind, JSON.stringify(choice)) as SurveyChoice;
      return removedOther ? { choice: pick, note, removedOther } : joinSurveyAnswer(pick, note);
    } catch {
      return null;
    }
  }
  if (kind === "MULTI") {
    try {
      const list: unknown = JSON.parse(value);
      return Array.isArray(list) ? list.filter((item): item is number => Number.isInteger(item)) : [];
    } catch {
      return [];
    }
  }
  const number = Number(value);
  return Number.isInteger(number) ? number : null;
}

export type SurveyQuestionResult = {
  removedAt?: Date | null;
  addedAt?: Date | null;
  showIf: SurveyCondition | null;
  conditionLabels: string;
  eligible: number;
} & (
  | { id: string; kind: "SINGLE" | "MULTI"; prompt: string; required: boolean; answered: number; options: { index: number; label: string; count: number; removed?: boolean }[]; otherLabel: string; notes: string[] }
  | { id: string; kind: "SCALE"; prompt: string; required: boolean; answered: number; minLabel: string; maxLabel: string; counts: number[]; average: number | null; notes: string[] }
  | { id: string; kind: "TEXT"; prompt: string; required: boolean; answered: number; texts: string[] });

/**
 * 질문별 집계. 들어오는 답에는 응답 id만 있고(학생 id 없음), 주관식 원문은 응답 시각과 무관하게 질문마다 다른 순서로 섞는다
 * (질문 id와 응답 id를 함께 hash한 순서). 줄 위치로 한 사람의 답을 질문 사이에 이어 볼 수 없고, 새로 고쳐도 순서는 같다.
 * 이름 있는 응답은 합계에는 포함하고 글은 사람별 데이터에서만 보낸다. 응답 id는 결과에 넣지 않는다.
 */
export function summarizeSurvey(
  questions: readonly SurveyQuestion[],
  answers: readonly { responseId: string; questionId: string; value: string }[],
  namedIds: ReadonlySet<string> = new Set(),
  responseIds: Iterable<string> = new Set(answers.map((answer) => answer.responseId)),
  archivedAnonymous: ReadonlySet<string> = new Set(),
): SurveyQuestionResult[] {
  // 빈 응답도 대상에 포함한다. 익명 응답의 묶음은 이 함수 안에서만 쓴다.
  const byResponse = new Map<string, Map<string, string>>();
  for (const id of responseIds) byResponse.set(id, new Map());
  for (const answer of answers) byResponse.get(answer.responseId)?.set(answer.questionId, answer.value);
  const byQuestion = new Map<string, { responseId: string; value: string }[]>();
  const eligible = new Map<string, number>();
  for (const [responseId, stored] of byResponse) {
    const parsed: Record<string, SurveyAnswerValue> = {};
    for (const question of questions) {
      const value = stored.get(question.id);
      if (value !== undefined) parsed[question.id] = parseStoredSurveyAnswer(question.kind, value);
    }
    for (const { id } of visibleSurveyQuestions(questions, parsed, undefined, true)) {
      eligible.set(id, (eligible.get(id) ?? 0) + 1);
      const value = stored.get(id);
      if (value === undefined) continue;
      const list = byQuestion.get(id) ?? [];
      list.push({ responseId, value });
      byQuestion.set(id, list);
    }
  }
  return questions.map((question) => {
    const rows = byQuestion.get(question.id) ?? [];
    const showIf = question.showIf ?? null;
    const base = {
      removedAt: question.removedAt, addedAt: question.addedAt,
      id: question.id, prompt: question.prompt, required: question.required, answered: rows.length,
      showIf, eligible: eligible.get(question.id) ?? 0,
      conditionLabels: showIf ? surveyConditionLabels(questions[showIf.question]!, showIf) : "",
    };
    const shuffled = (items: readonly { responseId: string; value: string }[]) => items
      .filter((row) => !namedIds.has(row.responseId) || archivedAnonymous.has(`${row.responseId}:${question.id}`))
      .map((row) => ({ order: bytesToHex(sha256(utf8ToBytes(`${question.id}\u0000${row.responseId}`))), value: row.value }))
      .sort((first, second) => (first.order < second.order ? -1 : first.order > second.order ? 1 : 0))
      .map((row) => row.value);
    if (question.kind === "TEXT") return { ...base, kind: "TEXT", texts: shuffled(rows) };
    const parsed = rows.map((row) => ({ responseId: row.responseId, ...splitSurveyAnswer(parseStoredSurveyAnswer(question.kind, row.value)) }));
    const notes = shuffled(parsed.filter((row) => row.note).map((row) => ({ responseId: row.responseId, value: row.note })));
    if (question.kind === "SCALE") {
      const counts = SCALE_VALUES.map(() => 0);
      let sum = 0;
      for (const { choice: value } of parsed) {
        if (typeof value === "number" && value >= 1 && value <= 5) {
          counts[value - 1]! += 1;
          sum += value;
        }
      }
      const total = counts.reduce((first, second) => first + second, 0);
      return {
        ...base,
        kind: "SCALE",
        minLabel: question.scaleMinLabel,
        maxLabel: question.scaleMaxLabel,
        counts,
        average: total ? Math.round((sum / total) * 10) / 10 : null,
        notes,
      };
    }
    const slots = question.options.map((label, index) => ({ index, label, count: 0 }));
    for (const { choice: value } of parsed) {
      for (const index of Array.isArray(value) ? value : typeof value === "number" ? [value] : []) {
        if (slots[index]) slots[index]!.count += 1;
      }
    }
    // 하나 고르기에서 고른 것에 덧붙인 의견은 직접 입력을 고른 것으로 세지 않는다.
    const { otherLabel } = question;
    const options: { index: number; label: string; count: number; removed?: boolean }[] =
      surveyOptionOrder(question).map((index) => slots[index]!);
    for (const index of question.optionView?.removed ?? []) {
      if (slots[index]?.count) options.push({ ...slots[index]!, removed: true });
    }
    const removedOther = new Map<string, number>();
    for (const { removedOther: label } of parsed) {
      if (label) removedOther.set(label, (removedOther.get(label) ?? 0) + 1);
    }
    // -1은 현재 직접 입력, 그 아래는 과거 직접 입력의 결과 막대다.
    let otherIndex = -2;
    for (const [label, count] of removedOther) options.push({ index: otherIndex--, label, count, removed: true });
    if (otherLabel) options.push({ index: -1, label: otherLabel, count: parsed.filter((row) => !row.removedOther && row.note && (question.kind === "MULTI" || row.choice === null)).length });
    return { ...base, kind: question.kind, options, otherLabel, notes };
  });
}

/** 저장된 선택지 JSON. 깨졌으면 빈 목록. */
export function parseSurveyOptions(value: string | null): string[] {
  if (!value) return [];
  try {
    const list: unknown = JSON.parse(value);
    return Array.isArray(list) ? list.filter((item): item is string => typeof item === "string") : [];
  } catch {
    return [];
  }
}
