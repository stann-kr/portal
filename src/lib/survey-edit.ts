import { activeSurveyQuestions, surveyOptionOrder, type SurveyInput, type SurveyQuestion, type SurveyOptionView } from "@/lib/survey";
import type { DocumentAtomicStatement } from "@/lib/document-lifecycle-atomic";
import { createSecureUuid } from "@/lib/secure-uuid";

const invalid = { ok: false, error: "질문이나 선택지의 원래 순번을 확인할 수 없습니다. 새로 고친 뒤 다시 시도해 주세요." } as const;
const conditionError = { ok: false, error: "받은 답이 숨을 수 있어 조건은 바꿀 수 없습니다. 조건이 있는 질문을 먼저 지워 주세요." } as const;

/** 입력은 화면 순서다. 원래 순번이 정확히 한 번씩 남거나 지워진 경우만 저장 순번으로 바꾼다. */
export function planSurveyEdit(current: SurveyQuestion[], input: SurveyInput, raw: unknown) {
  const original = activeSurveyQuestions(current);
  const remaining = new Map(original.map((question) => [question.id, question]));
  const data = raw as SurveyInput;
  const removed = data.removedQuestionIds ?? [];
  if (!Array.isArray(removed)) return invalid;
  for (const id of removed) if (!remaining.delete(id)) return invalid;

  const questions: SurveyQuestion[] = [];
  for (const [position, question] of input.questions.entries()) {
    const item = data.questions[position]!;
    const before = item.id === undefined ? undefined : remaining.get(item.id);
    if (item.id !== undefined && !before) return invalid;
    if (before) remaining.delete(before.id);
    if (before && before.kind !== question.kind && !(before.kind === "SINGLE" && question.kind === "MULTI")) {
      return { ok: false, error: "종류가 다르면 새 질문으로 추가해 주세요." } as const;
    }
    const options = [...(before?.options ?? [])];
    const available = new Set(before ? surveyOptionOrder(before) : []);
    const deleted = item.removedOptions ?? [];
    if (!Array.isArray(deleted)) return invalid;
    for (const index of deleted) if (!available.delete(index)) return invalid;
    const indices = item.optionIndices ?? (before ? [] : question.options.map(() => null));
    if (!Array.isArray(indices) || indices.length !== question.options.length) return invalid;
    const order: number[] = [];
    for (const [i, slot] of indices.entries()) {
      if (slot !== null && !available.delete(slot)) return invalid;
      const index = slot ?? options.length;
      options[index] = question.options[i]!;
      order.push(index);
    }
    if (available.size) return invalid;
    const optionView: SurveyOptionView = { order, removed: [...(before?.optionView?.removed ?? []), ...deleted] };
    const condition = question.showIf;
    const source = condition && questions[condition.question];
    const showIf = condition && source ? {
      ...condition,
      options: condition.options.map((index) => surveyOptionOrder(source)[index]!).sort((a, b) => a - b),
    } : null;
    if (before) {
      const old = before.showIf;
      if (old ? !showIf || current[old.question]?.id !== source?.id || old.other !== showIf.other
        || JSON.stringify(old.options) !== JSON.stringify(showIf.options) : showIf) return conditionError;
    }
    questions.push({ ...question, id: before?.id ?? createSecureUuid(), options, optionView, showIf });
  }
  if (remaining.size) return invalid;
  return { ok: true, questions, removed } as const;
}

/** 한 batch에서 삭제 여부를 판정하고, 살아 있는 질문 다음에 지운 질문을 이전 순서대로 둔다. */
export function surveyEditStatements(surveyId: string, current: SurveyQuestion[], plan: Extract<ReturnType<typeof planSurveyEdit>, { ok: true }>, now: number) {
  const { questions, removed } = plan;
  const before = new Map(current.map((question) => [question.id, question]));
  const statements: DocumentAtomicStatement[] = [
    // position 유일 제약을 피한다. 음수에서 이전 순번도 복구할 수 있다.
    { query: "UPDATE survey_questions SET position = -1 - position WHERE survey_id = ?", params: [surveyId] },
  ];
  for (const id of removed) {
    statements.push({
      query: "DELETE FROM survey_questions WHERE id = ? AND NOT EXISTS (SELECT 1 FROM survey_answers WHERE question_id = ?)",
      params: [id, id],
    });
  }
  for (const [position, question] of questions.entries()) {
    const original = before.get(question.id);
    const view = question.optionView!;
    const fields = [
      position, question.kind, question.prompt, question.required ? 1 : 0,
      question.options.length ? JSON.stringify(question.options) : null,
      question.scaleMinLabel || null, question.scaleMaxLabel || null, question.help, question.otherLabel || null,
      question.showIf ? JSON.stringify(question.showIf) : null,
      view.removed.length || view.order.some((slot, i) => i !== slot) ? JSON.stringify(view) : null,
    ];
    if (!original) {
      // 초 단위 시각이 겹쳐도 직전 응답보다 뒤에 추가된 질문으로 판정한다.
      statements.push({
        query: `INSERT INTO survey_questions (position, kind, prompt, required, options, scale_min_label, scale_max_label,
          help, other_label, show_if, option_view, id, survey_id, added_at)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, max(?, (SELECT coalesce(max(updated_at), 0) + 1 FROM survey_responses WHERE survey_id = ?)))`,
        params: [...fields, question.id, surveyId, now, surveyId],
      });
      continue;
    }
    statements.push({
      query: `UPDATE survey_questions SET position = ?, kind = ?, prompt = ?, required = ?, options = ?, scale_min_label = ?,
        scale_max_label = ?, help = ?, other_label = ?, show_if = ?, option_view = ? WHERE id = ?`,
      params: [...fields, question.id],
    });
    // 직접 입력에는 순번이 없다. 지우는 시점에 직접 고른 답만 표시해 이후의 일반 의견과 구별한다.
    if (original.otherLabel && !question.otherLabel) {
      statements.push({
        query: `UPDATE survey_answers SET value = json_set(value, '$.removedOther', ?)
          WHERE question_id = ? AND value LIKE '{%' AND json_extract(value, '$.removedOther') IS NULL
          AND (? = 'MULTI' OR json_extract(value, '$.choice') IS NULL)`,
        params: [original.otherLabel, question.id, original.kind],
      });
    }
    if (original.kind === "SINGLE" && question.kind === "MULTI") {
      statements.push(
        { query: "UPDATE survey_answers SET value = '[' || value || ']' WHERE question_id = ? AND value GLOB '[0-9]*'", params: [question.id] },
        {
          query: `UPDATE survey_answers SET value = json_set(value, '$.choice', json_array(json_extract(value, '$.choice')))
            WHERE question_id = ? AND value LIKE '{%' AND json_type(value, '$.choice') = 'integer'`,
          params: [question.id],
        },
      );
    }
  }
  if (removed.length || current.some((item) => item.removedAt)) {
    statements.push({
      query: `WITH ranks AS MATERIALIZED (
        SELECT id, row_number() OVER (ORDER BY position DESC) AS n FROM survey_questions WHERE survey_id = ? AND position < 0
      ) UPDATE survey_questions SET removed_at = coalesce(removed_at, ?),
        position = ? + (SELECT n FROM ranks WHERE ranks.id = survey_questions.id)
        WHERE survey_id = ? AND position < 0`,
      params: [surveyId, now, questions.length - 1, surveyId],
    }, {
      query: `WITH refs AS MATERIALIZED (
        SELECT q.id, source.position AS pos FROM survey_questions q
        LEFT JOIN survey_questions source ON source.id = json_extract(?, '$[' || json_extract(q.show_if, '$.question') || ']')
        WHERE q.survey_id = ? AND q.removed_at IS NOT NULL AND q.show_if IS NOT NULL AND json_valid(q.show_if)
      ) UPDATE survey_questions SET show_if = CASE WHEN refs.pos IS NOT NULL THEN json_set(show_if, '$.question', refs.pos) END
        FROM refs WHERE survey_questions.id = refs.id`,
      params: [JSON.stringify(current.map((question) => question.id)), surveyId],
    });
  }
  const deletedIds = [...(current[0]?.optionView?.deletedIds ?? []), ...removed];
  if (deletedIds.length) {
    // 답 없는 질문의 본문은 버린다. 옛 화면의 제출을 구별할 ID만 첫 질문에 옮긴다.
    statements.push({
      query: `UPDATE survey_questions SET option_view = json_set(?, '$.deletedIds',
        (SELECT json_group_array(value) FROM json_each(?) WHERE value NOT IN (SELECT id FROM survey_questions WHERE survey_id = ?)))
        WHERE id = ?`,
      params: [JSON.stringify(questions[0]!.optionView), JSON.stringify(deletedIds), surveyId, questions[0]!.id],
    });
  }
  return statements;
}
