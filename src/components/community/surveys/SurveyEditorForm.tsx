/**
 * @file src/components/community/surveys/SurveyEditorForm.tsx
 * @description 관리자 설문 만들기·고치기. 제목·설명·마감(선택)과 질문 목록(하나 고르기·여러 개 고르기·주관식·척도 1~5, 질문별 필수).
 * 글이 긴 form이라 쓰던 내용을 이 기기에 보관하고(local draft) 저장 중에는 이동을 막는다(AGENTS.md 불변식).
 * 만들기는 operationId로 재전송을 한 번만 저장한다. 고치기 보관본은 시작한 version을 함께 두고, 그 사이 바뀌었으면 저장을 막는다.
 * 응답 뒤에는 질문 id와 선택지 순번을 보존한다. 응답 횟수는 한 번에서 여러 번으로만 바꿀 수 있다.
 */
"use client";

import { useEffect, useId, useRef, useState, useTransition } from "react";
import Link from "@/components/ui/app-link";
import { ArrowDown, ArrowUp, Plus, X } from "lucide-react";
import { useProgressRouter } from "@/components/app-shell/NavigationProgress";
import { useTabLocation } from "@/components/app-shell/tabs/tab-location";
import { RowActions, RowIconAction } from "@/components/admin/RowActions";
import { DraftStatus } from "@/components/editor/DraftStatus";
import { Button, buttonClassName } from "@/components/ui/button";
import { ConfirmPanel, useConfirmAction } from "@/components/ui/confirm-action";
import { ChoiceGroup } from "@/components/ui/choice-group";
import { ErrorText } from "@/components/ui/error-text";
import { Input } from "@/components/ui/input";
import { NativeSelect } from "@/components/ui/native-select";
import { Textarea } from "@/components/ui/textarea";
import { createSurvey, updateSurvey } from "@/lib/actions/surveys";
import { createCreationOperationId, parseCreationOperationId } from "@/lib/creation-operation";
import { createDocumentDraftKey } from "@/lib/form-draft";
import { useBusyNavigationGuard } from "@/lib/hooks/useBusyNavigationGuard";
import { useFormDraft } from "@/lib/hooks/useFormDraft";
import {
  SURVEY_LIMITS,
  SURVEY_QUESTION_KIND_LABELS,
  SURVEY_QUESTION_KINDS,
  surveyConditionLabels,
  type SurveyCondition,
  type SurveyQuestion,
  type SurveyQuestionInput,
  type SurveyQuestionKind,
} from "@/lib/survey";
import { AudienceChoice } from "@/components/community/AudienceChoice";
import type { CommunityAudience } from "@/lib/community-audience";
import { cn } from "@/lib/utils";
import { COMMUNITY_SURVEYS_HREF } from "@/components/community/CommunityLayout";

type DraftCondition = { sourceKey: string; optionKeys: string[]; other: boolean };
type DraftQuestion = Omit<SurveyQuestionInput, "showIf"> & {
  key: string;
  optionKeys: string[];
  condition?: DraftCondition;
};
type Values = { audience: CommunityAudience; removedQuestionIds: string[]; repeatable: boolean; publicResults: boolean; title: string; description: string; closesAt: string; questions: DraftQuestion[] };

const LABEL = "flex flex-col gap-1.5 text-body font-medium text-secondary-foreground md:text-ui";
const STALE_EDIT_DRAFT =
  "이 기기에 남아 있던 고치던 내용을 되살렸습니다. 그 사이 다른 곳에서 설문이 바뀌어 이대로는 저장할 수 없습니다. 필요한 내용을 복사해 두고 '보관본 버리기'를 눌러 주세요.";

/** 직접 입력 선택지의 처음 이름. */
const OTHER_LABEL = "기타";

let keySerial = 0;
const newKey = () => `q${Date.now().toString(36)}${(keySerial += 1)}`;

function blankQuestion(kind: SurveyQuestionKind = "SINGLE"): DraftQuestion {
  const options = choiceKind(kind) ? ["", ""] : [];
  return { key: newKey(), optionKeys: options.map(newKey), kind, prompt: "", required: false, options, scaleMinLabel: "", scaleMaxLabel: "", help: "", otherLabel: "" };
}

/** 보관본의 질문을 읽는다. 모양이 다르면 그 칸은 비운다. */
function readQuestions(value: unknown): DraftQuestion[] | null {
  if (!Array.isArray(value)) return null;
  const questions: DraftQuestion[] = value.map((item) => {
    const raw = (item ?? {}) as Record<string, unknown>;
    const kind = SURVEY_QUESTION_KINDS.find((candidate) => candidate === raw.kind) ?? "SINGLE";
    const text = (field: unknown) => (typeof field === "string" ? field : "");
    const options = Array.isArray(raw.options) ? raw.options.map(text) : [];
    return {
      id: typeof raw.id === "string" ? raw.id : undefined,
      optionIndices: Array.isArray(raw.optionIndices) ? raw.optionIndices : options.map(() => null),
      removedOptions: Array.isArray(raw.removedOptions) ? raw.removedOptions : [],
      key: newKey(),
      optionKeys: options.map(newKey),
      kind,
      prompt: text(raw.prompt),
      required: raw.required === true,
      options,
      scaleMinLabel: text(raw.scaleMinLabel),
      scaleMaxLabel: text(raw.scaleMaxLabel),
      help: text(raw.help),
      otherLabel: text(raw.otherLabel),
    };
  });
  for (const [index, question] of questions.entries()) {
    const condition = value[index]?.showIf;
    if (condition == null) continue;
    // 순서가 뒤집힌 보관본도 복원한다. 사라진 기준은 빈 키로 남겨 오류를 표시한다.
    const source = Number.isInteger(condition.question) ? questions[condition.question] : undefined;
    question.condition = {
      sourceKey: source?.key ?? "",
      optionKeys: source?.optionKeys.filter((_, i) => Array.isArray(condition.options) && condition.options.includes(i)) ?? [],
      other: condition.other === true,
    };
  }
  return questions;
}

const choiceKind = (kind: SurveyQuestionKind) => kind === "SINGLE" || kind === "MULTI";
/** 화면 key를 뺀 저장·비교용 질문. */
function serializeQuestions(questions: DraftQuestion[], submitting = false): SurveyQuestionInput[] {
  return questions.map((question) => {
    const { condition } = question;
    let showIf: SurveyCondition | null = null;
    if (condition) {
      const position = questions.findIndex((item) => item.key === condition.sourceKey);
      const source = questions[position];
      // 서버는 빈 선택지를 빼므로 제출할 때만 같은 방식으로 순번을 맞춘다.
      const keys = source?.optionKeys.filter((_, i) => !submitting || source.options[i]?.trim()) ?? [];
      showIf = {
        question: position,
        options: keys.flatMap((key, i) => condition.optionKeys.includes(key) ? [i] : []),
        other: condition.other,
      };
    }
    return {
      id: question.id,
      optionIndices: !choiceKind(question.kind) && submitting ? [] : question.options.flatMap((label, i) =>
        submitting && !label.trim() ? [] : [question.optionIndices?.[i] ?? null]),
      removedOptions: question.removedOptions ?? [],
      showIf,
      kind: question.kind,
      prompt: question.prompt,
      required: question.required,
      options: question.options,
      scaleMinLabel: question.scaleMinLabel,
      scaleMaxLabel: question.scaleMaxLabel,
      help: question.help,
      otherLabel: question.otherLabel,
    };
  });
}

function conditionError(questions: SurveyQuestionInput[], index: number) {
  const condition = questions[index]?.showIf;
  if (!condition) return null;
  const source = questions[condition.question];
  if (!source || condition.question >= index || !choiceKind(source.kind)) return "앞에 있는 고르기 질문을 기준으로 골라 주세요.";
  if (condition.other && !source.otherLabel.trim()) return "조건에 쓰인 직접 입력을 다시 추가하거나 조건을 고쳐 주세요.";
  if (!condition.other && !condition.options.length) return "보이는 조건에 쓸 선택지를 하나 이상 골라 주세요.";
  if (condition.options.some((option) => !source.options[option]?.trim())) return "조건에 쓰인 선택지의 내용을 적어 주세요.";
  return null;
}

export function SurveyEditorForm({ actorId, survey }: {
  actorId: string;
  /** 고치기: 지금 설문. 없으면 만들기. */
  survey?: {
    id: string;
    version: number;
    audience: CommunityAudience;
    repeatable: boolean;
    publicResults: boolean;
    title: string;
    description: string;
    closesAt: string;
    questions: SurveyQuestion[];
    responseCount: number;
  };
}) {
  const router = useProgressRouter();
  const finishDraft = useTabLocation()?.finishDraft;
  const formId = useId();
  const creating = !survey;
  const locked = Boolean(survey && survey.responseCount > 0);
  const privateLocked = locked && !survey?.publicResults;
  const repeatLocked = locked && survey?.repeatable;
  const initial: Values = {
    audience: survey?.audience ?? "ALL",
    removedQuestionIds: [],
    repeatable: survey?.repeatable ?? false,
    publicResults: survey?.publicResults ?? false,
    title: survey?.title ?? "",
    description: survey?.description ?? "",
    closesAt: survey?.closesAt ?? "",
    questions: survey ? readQuestions(survey.questions)! : [blankQuestion()],
  };
  const [values, setValues] = useState<Values>(initial);
  const [operationId, setOperationId] = useState(createCreationOperationId);
  const [baseVersion, setBaseVersion] = useState(survey?.version ?? 0);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  useBusyNavigationGuard(pending);
  const stale = Boolean(survey && baseVersion !== survey.version);

  // ─── local draft ───
  const restoredRef = useRef(0);
  const [restoreCount, setRestoreCount] = useState(0);
  const draft = useFormDraft<Omit<Values, "questions"> & { questions: SurveyQuestionInput[]; operationId?: string; baseVersion?: number }>(
    createDocumentDraftKey("community-post", actorId, survey ? `survey:${survey.id}` : "survey:new"),
    (saved) => {
      const questions = readQuestions(saved.questions);
      // 순번을 저장하지 않던 구 보관본은 당시 잠겨 있던 문항이 그대로일 때만 연결한다.
      if (locked && survey && !saved.removedQuestionIds && questions?.length === survey.questions.length) {
        for (const [index, question] of questions.entries()) {
          const original = survey.questions[index]!;
          if (!question.id && question.prompt === original.prompt && JSON.stringify(question.options) === JSON.stringify(original.options)) {
            question.id = original.id;
            question.optionIndices = original.optionIndices;
          }
        }
      }
      if (survey) {
        if (typeof saved.baseVersion !== "number") return;
        setBaseVersion(saved.baseVersion);
      } else {
        const savedOperation = parseCreationOperationId(saved.operationId);
        if (savedOperation) setOperationId(savedOperation);
      }
      setValues({
        audience: saved.audience === "ALL" || saved.audience === "ENROLLED" ? saved.audience : initial.audience,
        repeatable: repeatLocked || (typeof saved.repeatable === "boolean" ? saved.repeatable : initial.repeatable),
        publicResults: !privateLocked && (typeof saved.publicResults === "boolean" ? saved.publicResults : initial.publicResults),
        title: typeof saved.title === "string" ? saved.title : "",
        description: typeof saved.description === "string" ? saved.description : "",
        closesAt: typeof saved.closesAt === "string" ? saved.closesAt : "",
        removedQuestionIds: Array.isArray(saved.removedQuestionIds) ? saved.removedQuestionIds : [],
        questions: !questions?.length ? initial.questions : questions,
      });
      setRestoreCount((count) => count + 1);
    },
  );
  const { loaded, save, clear } = draft;
  const questions = serializeQuestions(values.questions);
  const errors = questions.map((question, i) => {
    if (locked && question.options.some((option, index) => question.optionIndices?.[index] != null && !option.trim())) {
      return "선택지의 내용을 적거나 지우기 버튼을 눌러 주세요.";
    }
    return conditionError(questions, i);
  });
  const snapshot = { ...values, questions, ...(survey ? { baseVersion } : { operationId }) };
  const signature = JSON.stringify(snapshot);
  const initialSignature = useRef(JSON.stringify({ ...initial, ...(survey ? { baseVersion: survey.version } : {}), questions: serializeQuestions(initial.questions) }));
  // 만들기: 작성 정보(operationId)를 뺀 내용이 처음 빈 양식 그대로인지 비교한다(선택지·필수·종류만 바꿔도 쓴 것으로 본다).
  const content = JSON.stringify({ ...values, questions });
  const initialContent = useRef(content);
  const lastSignature = useRef(signature);
  const snapshotRef = useRef(snapshot);
  useEffect(() => { snapshotRef.current = snapshot; });
  useEffect(() => {
    if (restoreCount !== restoredRef.current) {
      // 방금 되살린 값은 이미 보관돼 있다.
      restoredRef.current = restoreCount;
      lastSignature.current = signature;
      return;
    }
    if (!loaded || signature === lastSignature.current) return;
    lastSignature.current = signature;
    const untouched = survey
      ? signature === initialSignature.current
      : content === initialContent.current;
    if (untouched) clear({ reason: "empty" });
    else save(snapshotRef.current);
  }, [clear, content, loaded, restoreCount, save, signature, survey]);

  const update = (next: Partial<Values>) => setValues((current) => ({ ...current, ...next }));
  const updateQuestion = (key: string, next: Partial<DraftQuestion>) =>
    setValues((current) => ({ ...current, questions: current.questions.map((question) => (question.key === key ? { ...question, ...next } : question)) }));
  const moveQuestion = (index: number, delta: number) =>
    setValues((current) => {
      const questions = [...current.questions];
      const [item] = questions.splice(index, 1);
      questions.splice(index + delta, 0, item!);
      return { ...current, questions };
    });

  const submit = () => {
    if (!draft.loaded || !draft.canSubmit || stale || pending || errors.some(Boolean)) return;
    draft.flush();
    setError(null);
    const payload = {
      audience: values.audience,
      removedQuestionIds: values.removedQuestionIds,
      repeatable: values.repeatable,
      publicResults: values.publicResults,
      title: values.title,
      description: values.description,
      questions: serializeQuestions(values.questions, true),
    };
    startTransition(async () => {
      try {
        const result = survey
          ? await updateSurvey({ surveyId: survey.id, version: baseVersion, survey: payload, closesAt: values.closesAt })
          : await createSurvey({ survey: payload, closesAt: values.closesAt, operationId });
        if (!result.success) {
          setError(result.error);
          return;
        }
        clear({ reason: "submitted" });
        const href = `${COMMUNITY_SURVEYS_HREF}/${survey ? survey.id : (result as { surveyId: string }).surveyId}`;
        if (finishDraft) finishDraft(href, values.title.trim() || "설문");
        else router.push(href);
      } catch {
        setError("저장 결과를 확인하지 못했습니다. 설문 목록을 새로 고쳐 확인한 뒤 다시 시도해 주세요.");
      }
    });
  };

  const disabled = pending || !loaded;
  const cancelHref = survey ? `${COMMUNITY_SURVEYS_HREF}/${survey.id}` : COMMUNITY_SURVEYS_HREF;

  return (
    <form
      id={formId}
      aria-label={creating ? "설문 만들기" : "설문 고치기"}
      className="flex flex-col gap-5 md:gap-7"
      onBlur={draft.flush}
      onSubmit={(event) => {
        event.preventDefault();
        submit();
      }}
    >
      <div className="flex flex-col gap-4">
        <label className={LABEL}>
          제목
          <Input
            value={values.title}
            onChange={(event) => update({ title: event.target.value })}
            maxLength={SURVEY_LIMITS.title}
            required
            disabled={disabled}
            className="h-12 px-3.5 font-normal md:h-10 md:px-3 md:text-md"
          />
        </label>
        <label className={LABEL}>
          설명 (선택)
          <Textarea
            value={values.description}
            onChange={(event) => update({ description: event.target.value })}
            maxLength={SURVEY_LIMITS.description}
            autoResize={{ minRows: 2, maxRows: 8 }}
            disabled={disabled}
            placeholder="무엇을 왜 묻는지 적어 두면 답하기 쉽습니다."
          />
        </label>
        <AudienceChoice value={values.audience} onChange={(audience) => update({ audience })} disabled={disabled} />
        <div className="flex flex-col gap-2">
          <ChoiceGroup
            label="답을 보는 사람"
            variant="segment"
            options={[{ value: "private", label: "Stann만" }, { value: "public", label: "모두" }]}
            value={values.publicResults ? "public" : "private"}
            onChange={(value) => update({ publicResults: value === "public" })}
            disabled={disabled || privateLocked}
          />
          <p className="text-ui text-secondary-foreground">
            {privateLocked ? "이미 받은 답은 다른 레슨생에게 공개할 수 없습니다. 새 설문을 만들어 주세요."
              : values.publicResults ? "설문을 받은 사람은 응답하거나 마감된 뒤에 이름과 답을 볼 수 있습니다."
              : locked && survey?.publicResults ? "저장하면 다시 모두에게 공개할 수 없습니다." : "Stann만 이름과 답을 볼 수 있습니다."}
          </p>
        </div>
        <div className="flex flex-col gap-2">
          <ChoiceGroup
            label="응답 횟수"
            variant="segment"
            options={[{ value: "once", label: "한 번" }, { value: "repeat", label: "여러 번" }]}
            value={values.repeatable ? "repeat" : "once"}
            onChange={(value) => update({ repeatable: value === "repeat" })}
            disabled={disabled || repeatLocked}
          />
          <p className="text-ui text-secondary-foreground">
            {repeatLocked ? "이미 받은 응답이 있어 한 번으로 바꿀 수 없습니다."
              : values.repeatable ? "보낼 때마다 새 답이 쌓입니다. 보낸 답은 고칠 수 없습니다." : "마감 전까지 보낸 답을 고칠 수 있습니다."}
          </p>
        </div>
        <label className={cn(LABEL, "md:max-w-xs")}>
          마감 (선택, 비우면 직접 닫을 때까지)
          <Input
            type="datetime-local"
            value={values.closesAt}
            onChange={(event) => update({ closesAt: event.target.value })}
            disabled={disabled}
            className="font-mono font-normal"
          />
        </label>
      </div>

      <section aria-label="질문" className="flex flex-col gap-3">
        <h2 className="text-ui font-semibold text-secondary-foreground">질문 <span className="font-mono text-xs font-normal text-muted-foreground">{values.questions.length}</span></h2>
        {locked ? (
          <p className="bg-panel px-3.5 py-3 text-ui text-secondary-foreground">
            받은 답은 그대로 남습니다. 문구를 고칠 때 뜻이 달라지면 새 질문으로 만들어 주세요.
          </p>
        ) : null}
        <ol className="flex flex-col gap-3">
          {values.questions.map((question, index) => (
            <QuestionCard
              key={question.key}
              index={index}
              questions={values.questions}
              savedQuestions={questions}
              error={errors[index] ?? null}
              original={locked ? survey?.questions.find((item) => item.id === question.id) : undefined}
              onFollow={(optionKey) => {
                const next = [...values.questions];
                next.splice(index + 1, 0, {
                  ...blankQuestion("TEXT"),
                  condition: { sourceKey: question.key, optionKeys: optionKey ? [optionKey] : [], other: !optionKey },
                });
                update({ questions: next });
              }}
              question={question}
              disabled={disabled}
              onChange={(next) => updateQuestion(question.key, next)}
              onMove={(delta) => moveQuestion(index, delta)}
              onRemove={() => update({
                questions: values.questions.filter((item) => item.key !== question.key),
                removedQuestionIds: question.id ? [...values.removedQuestionIds, question.id] : values.removedQuestionIds,
              })}
            />
          ))}
        </ol>
        <Button
          type="button"
          variant="outline"
          className="gap-1.5 self-start"
          disabled={disabled || values.questions.length >= SURVEY_LIMITS.questions}
          onClick={() => update({ questions: [...values.questions, blankQuestion()] })}
        >
          <Plus className="size-3.5" strokeWidth={1.8} aria-hidden="true" />질문 추가
        </Button>
      </section>

      {stale ? (
        <div className="flex flex-col items-start gap-2">
          <ErrorText role="alert">{STALE_EDIT_DRAFT}</ErrorText>
          <Button
            type="button"
            variant="outline"
            onClick={() => {
              clear({ reason: "discard" });
              setValues(initial);
              setBaseVersion(survey!.version);
            }}
          >
            보관본 버리기
          </Button>
        </div>
      ) : error ? <ErrorText role="alert">{error}</ErrorText> : null}
      <DraftStatus {...draft} onRestoreRecovery={draft.restoreRecovery} onDiscardRecovery={draft.discardRecovery} disabled={pending} quiet />

      <div className="sticky bottom-0 -mx-5 flex gap-2 bg-panel px-5 pb-[calc(0.75rem+env(safe-area-inset-bottom))] pt-3 md:static md:mx-0 md:justify-end md:bg-transparent md:px-0 md:pb-0 md:pt-2">
        <Link
          href={cancelHref}
          aria-disabled={pending}
          tabIndex={pending ? -1 : undefined}
          className={cn(buttonClassName({ variant: "outline", className: "h-12 flex-1 md:h-9 md:flex-none" }), pending && "pointer-events-none opacity-50")}
          onClick={(event) => {
            if (pending) {
              event.preventDefault();
              return;
            }
            clear({ reason: "discard" });
          }}
        >
          취소
        </Link>
        <Button type="submit" size="touch" pending={pending} disabled={disabled || stale || !draft.canSubmit || errors.some(Boolean)} className="flex-[2] md:h-9 md:flex-none md:rounded-md md:px-4 md:text-ui">
          {creating ? "초안으로 저장" : "저장"}
        </Button>
      </div>
    </form>
  );
}

function QuestionCard({ index, questions, savedQuestions, error, original, onFollow, question, disabled, onChange, onMove, onRemove }: {
  index: number;
  questions: DraftQuestion[];
  savedQuestions: SurveyQuestionInput[];
  error: string | null;
  original?: SurveyQuestion;
  onFollow: (optionKey: string | null) => void;
  question: DraftQuestion;
  disabled: boolean;
  onChange: (next: Partial<DraftQuestion>) => void;
  onMove: (delta: number) => void;
  onRemove: () => void;
}) {
  const id = useId();
  const number = index + 1;
  const count = questions.length;
  const condition = savedQuestions[index]!.showIf;
  const locked = Boolean(original);
  const widenable = original?.kind === "SINGLE";
  const dependent = questions.filter((item) => item.condition?.sourceKey === question.key);
  const otherLocked = dependent.some((item) => item.condition?.other);
  const used = (key: string) => dependent.some((item) => item.condition?.optionKeys.includes(key));
  const confirm = useConfirmAction<{ target: "question" | "option" | "other"; key?: string; count: number }>();
  const slots = question.options.map((_, i) => question.optionIndices?.[i] ?? null);
  const moveOption = (from: number, to: number) => {
    const move = <T,>(list: T[]) => {
      const next = [...list];
      next.splice(to, 0, ...next.splice(from, 1));
      return next;
    };
    onChange({ options: move(question.options), optionKeys: move(question.optionKeys), optionIndices: move(slots) });
  };
  const removeOption = (key: string) => {
    const i = question.optionKeys.indexOf(key);
    if (i < 0 || used(key) || question.options.length <= 2) return;
    const slot = slots[i];
    onChange({
      options: question.options.filter((_, index) => index !== i),
      optionKeys: question.optionKeys.filter((_, index) => index !== i),
      optionIndices: slots.filter((_, index) => index !== i),
      removedOptions: slot == null ? question.removedOptions : [...(question.removedOptions ?? []), slot],
    });
  };
  const follow = (key: string | null, label: string) => (
    <Button
      type="button"
      variant="ghost"
      className="shrink-0 px-1 text-xs text-secondary-foreground"
      aria-label={`질문 ${number} ${label} 이 답에 이어 묻기`}
      disabled={disabled || count >= SURVEY_LIMITS.questions}
      onClick={() => onFollow(key)}
    >
      이 답에 이어 묻기
    </Button>
  );
  // 이름을 지우고 다시 쓰는 동안에도 칸이 사라지지 않는다.
  const [otherOpen, setOther] = useState(false);
  const other = otherOpen || question.otherLabel !== "";
  return (
    <li className="flex flex-col gap-3 bg-panel p-3.5 md:p-4" aria-labelledby={`${id}-title`}>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
        <h3 id={`${id}-title`} className="text-ui font-semibold text-secondary-foreground">질문 {number}</h3>
        <label className="sr-only" htmlFor={`${id}-kind`}>질문 {number} 종류</label>
        <NativeSelect
          id={`${id}-kind`}
          value={question.kind}
          disabled={disabled || (locked && !widenable)}
          className="h-11 w-auto px-2.5 text-base md:h-8 md:text-ui"
          onChange={(event) => {
            const kind = event.target.value as SurveyQuestionKind;
            onChange({
              kind,
              ...(choiceKind(kind) && !question.options.length ? { options: ["", ""], optionKeys: [newKey(), newKey()] } : {}),
            });
          }}
        >
          {SURVEY_QUESTION_KINDS.filter((kind) => !widenable || choiceKind(kind)).map((kind) => <option key={kind} value={kind}>{SURVEY_QUESTION_KIND_LABELS[kind]}</option>)}
        </NativeSelect>
        <label className="flex min-h-11 items-center gap-2 text-ui text-foreground md:min-h-8">
          <input type="checkbox" checked={question.required} disabled={disabled} onChange={(event) => onChange({ required: event.target.checked })} className="size-4 accent-foreground" />
          필수
        </label>
        <RowActions className="ml-auto">
          <Button type="button" variant="ghost" size="icon" className="size-11 md:fine-hover:size-8" aria-label={`질문 ${number} 위로`} disabled={disabled || index === 0} onClick={() => onMove(-1)}>
            <ArrowUp className="size-4 md:fine-hover:size-3.5" strokeWidth={1.6} aria-hidden="true" />
          </Button>
          <Button type="button" variant="ghost" size="icon" className="size-11 md:fine-hover:size-8" aria-label={`질문 ${number} 아래로`} disabled={disabled || index === count - 1} onClick={() => onMove(1)}>
            <ArrowDown className="size-4 md:fine-hover:size-3.5" strokeWidth={1.6} aria-hidden="true" />
          </Button>
          <RowIconAction kind="delete" aria-label={`질문 ${number} 지우기`} disabled={disabled || count === 1 || dependent.length > 0}
            onClick={(event) => original?.answerCount ? confirm.request(event.currentTarget, { target: "question", count: original.answerCount }) : onRemove()} />
        </RowActions>
      </div>
      {locked && !(widenable && question.kind === "MULTI") ? <p className="text-ui text-secondary-foreground">
        {widenable ? "여러 개 고르기로만 바꿀 수 있습니다. " : ""}다른 종류는 새 질문으로 추가해 주세요.
      </p> : null}
      {dependent.length ? <p className="text-ui text-secondary-foreground">기준 질문이나 선택지를 지우려면 조건이 있는 질문을 먼저 지워 주세요.</p> : null}
      {confirm.value ? (
        <ConfirmPanel
          key={confirm.value.key ?? confirm.value.target}
          confirm={confirm}
          message={`받은 답 ${confirm.value.count}개는 결과에 '${confirm.value.target === "question" ? "지운 질문" : "지운 선택지"}'로 남습니다.`}
          confirmLabel="지우기"
          pending={disabled}
          onConfirm={() => {
            const target = confirm.value;
            if (target?.target === "question" && count > 1 && !dependent.length) onRemove();
            if (target?.target === "option" && target.key) removeOption(target.key);
            if (target?.target === "other" && !otherLocked) { setOther(false); onChange({ otherLabel: "" }); }
          }}
        />
      ) : null}
      {widenable && question.kind === "MULTI" ? (
        <p role="status" className="text-ui text-secondary-foreground">받은 답은 그대로 남습니다. 저장한 뒤에는 하나 고르기로 되돌릴 수 없습니다.</p>
      ) : null}
      {condition && !error ? (
        <p className="break-words text-ui text-secondary-foreground">
          {condition.question + 1}번에서 {surveyConditionLabels(savedQuestions[condition.question]!, condition)} 고르면 보임
        </p>
      ) : null}
      {error ? <ErrorText role="alert">{error}</ErrorText> : null}
      <label className="sr-only" htmlFor={`${id}-prompt`}>질문 {number}</label>
      <Textarea
        id={`${id}-prompt`}
        value={question.prompt}
        onChange={(event) => onChange({ prompt: event.target.value })}
        maxLength={SURVEY_LIMITS.prompt}
        autoResize={{ minRows: 1, maxRows: 5 }}
        disabled={disabled}
        placeholder="무엇을 물을까요?"
      />
      <label className={LABEL}>
        예시·설명 (선택)
        <Textarea
          value={question.help}
          onChange={(event) => onChange({ help: event.target.value })}
          maxLength={SURVEY_LIMITS.help}
          autoResize={{ minRows: 1, maxRows: 5 }}
          disabled={disabled}
          className="font-normal"
          placeholder="질문 아래에 작게 보입니다. 예: 단톡방, 같이 연습하기"
        />
      </label>
      {choiceKind(question.kind) ? (
        <fieldset className="flex min-w-0 flex-col gap-2">
          <legend className="mb-2 text-ui text-secondary-foreground">선택지 ({question.kind === "SINGLE" ? "하나만 고름" : "여러 개 고름"})</legend>
          {question.options.map((option, optionIndex) => (
            <div key={question.optionKeys[optionIndex]} className="flex flex-wrap items-center gap-x-2 md:flex-nowrap">
              <div className="flex w-full min-w-0 items-center gap-2 md:flex-1">
                <span aria-hidden="true" className={cn("size-3 shrink-0 border border-faint", question.kind === "SINGLE" && "rounded-full")} />
                <Input
                  aria-label={`질문 ${number} 선택지 ${optionIndex + 1}`}
                  className="min-w-0"
                  value={option}
                  required={locked && slots[optionIndex] != null}
                  maxLength={SURVEY_LIMITS.option}
                  disabled={disabled}
                  onChange={(event) => onChange({ options: question.options.map((item, itemIndex) => (itemIndex === optionIndex ? event.target.value : item)) })}
                />
              </div>
              {follow(question.optionKeys[optionIndex]!, `선택지 ${optionIndex + 1}`)}
              <RowActions className="ml-auto">
                {([-1, 1] as const).map((delta) => {
                  const Icon = delta === -1 ? ArrowUp : ArrowDown;
                  return (
                    <Button key={delta} type="button" variant="ghost" size="icon" className="size-11 md:fine-hover:size-8"
                      aria-label={`질문 ${number} 선택지 ${optionIndex + 1} ${delta === -1 ? "위로" : "아래로"}`}
                      disabled={disabled || optionIndex + delta < 0 || optionIndex + delta >= question.options.length}
                      onClick={() => moveOption(optionIndex, optionIndex + delta)}>
                      <Icon className="size-4 md:fine-hover:size-3.5" strokeWidth={1.6} aria-hidden="true" />
                    </Button>
                  );
                })}
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  className="size-11 shrink-0 md:fine-hover:size-8"
                  aria-label={`질문 ${number} 선택지 ${optionIndex + 1} 지우기`}
                  disabled={disabled || question.options.length <= 2 || used(question.optionKeys[optionIndex]!)}
                  onClick={(event) => {
                    const key = question.optionKeys[optionIndex]!;
                    const slot = slots[optionIndex];
                    const count = slot == null ? 0 : original?.optionCounts?.[slot];
                    if (count) confirm.request(event.currentTarget, { target: "option", key, count });
                    else removeOption(key);
                  }}
                >
                  <X className="size-4 md:fine-hover:size-3.5" strokeWidth={1.6} aria-hidden="true" />
                </Button>
              </RowActions>
            </div>
          ))}
          {other ? (
            <div className="flex items-center gap-2">
              <span aria-hidden="true" className={cn("size-3 shrink-0 border border-faint", question.kind === "SINGLE" && "rounded-full")} />
              <Input
                aria-label={`질문 ${number} 직접 입력 선택지 이름`}
                className="min-w-0"
                value={question.otherLabel}
                maxLength={SURVEY_LIMITS.option}
                disabled={disabled}
                placeholder="기타"
                onChange={(event) => onChange({ otherLabel: event.target.value })}
                onBlur={() => { if (!question.otherLabel.trim()) onChange({ otherLabel: OTHER_LABEL }); }}
              />
              {follow(null, "직접 입력")}
              <span className="sr-only md:not-sr-only md:shrink-0 md:text-xs md:text-muted-foreground">학생이 직접 씀</span>
              <Button
                type="button"
                variant="ghost"
                size="icon"
                className="size-11 shrink-0 md:fine-hover:size-8"
                aria-label={`질문 ${number} 직접 입력 선택지 지우기`}
                disabled={disabled || otherLocked}
                onClick={(event) => {
                  if (original?.otherCount) confirm.request(event.currentTarget, { target: "other", count: original.otherCount });
                  else { setOther(false); onChange({ otherLabel: "" }); }
                }}
              >
                <X className="size-4 md:fine-hover:size-3.5" strokeWidth={1.6} aria-hidden="true" />
              </Button>
            </div>
          ) : null}
          {otherLocked ? <p className="text-ui text-secondary-foreground">다른 질문의 조건에 쓰인 직접 입력은 지울 수 없습니다.</p> : null}
          <div className="flex flex-wrap gap-x-2">
            <Button
              type="button"
              variant="ghost"
              className="gap-1.5"
              disabled={disabled || question.options.length >= SURVEY_LIMITS.options}
              onClick={() => onChange({ options: [...question.options, ""], optionKeys: [...question.optionKeys, newKey()] })}
            >
              <Plus className="size-3.5" strokeWidth={1.8} aria-hidden="true" />선택지 추가
            </Button>
            {other ? null : (
              <Button type="button" variant="ghost" className="gap-1.5" disabled={disabled} onClick={() => { setOther(true); onChange({ otherLabel: OTHER_LABEL }); }}>
                <Plus className="size-3.5" strokeWidth={1.8} aria-hidden="true" />직접 입력 추가
              </Button>
            )}
          </div>
        </fieldset>
      ) : question.kind === "SCALE" ? (
        <div className="grid gap-3 sm:grid-cols-2">
          <label className={LABEL}>
            1 쪽 이름 (선택)
            <Input value={question.scaleMinLabel} maxLength={SURVEY_LIMITS.scaleLabel} disabled={disabled} placeholder="예: 전혀 아니다" onChange={(event) => onChange({ scaleMinLabel: event.target.value })} />
          </label>
          <label className={LABEL}>
            5 쪽 이름 (선택)
            <Input value={question.scaleMaxLabel} maxLength={SURVEY_LIMITS.scaleLabel} disabled={disabled} placeholder="예: 매우 그렇다" onChange={(event) => onChange({ scaleMaxLabel: event.target.value })} />
          </label>
        </div>
      ) : (
        <p className="text-ui text-muted-foreground">학생이 여러 줄 글로 답합니다.</p>
      )}
      {locked && (question.condition || questions.slice(0, index).some((item) => choiceKind(item.kind))) ? (
        <p className="text-ui text-secondary-foreground">받은 답이 숨을 수 있어 보이는 조건은 바꿀 수 없습니다.</p>
      ) : null}
      <ConditionEditor
        previous={questions.slice(0, index)}
        number={number}
        condition={question.condition}
        disabled={disabled || locked}
        onChange={(condition) => onChange({ condition })}
      />
    </li>
  );
}

function ConditionEditor({ previous, number, condition, disabled, onChange }: {
  previous: DraftQuestion[];
  number: number;
  condition?: DraftCondition;
  disabled: boolean;
  onChange: (condition?: DraftCondition) => void;
}) {
  const choices = previous.filter((item) => choiceKind(item.kind));
  const select = (sourceKey: string) => onChange({ sourceKey, optionKeys: [], other: false });
  if (!condition) {
    const last = choices.at(-1);
    return last ? (
      <Button type="button" variant="ghost" className="self-start" aria-label={`질문 ${number} 조건 추가`} disabled={disabled} onClick={() => select(last.key)}>
        조건 추가
      </Button>
    ) : null;
  }
  const source = choices.find((item) => item.key === condition.sourceKey);
  return (
    <fieldset disabled={disabled} className="flex min-w-0 flex-col gap-2 border-t border-faint pt-2 text-ui">
      <legend className="sr-only">질문 {number} 보이는 조건</legend>
      <div className="flex items-center justify-between">
        <span className="font-medium text-secondary-foreground">보이는 조건</span>
        <Button type="button" variant="ghost" aria-label={`질문 ${number} 조건 지우기`} onClick={() => onChange()}>조건 지우기</Button>
      </div>
      <label className="flex min-w-0 items-center gap-2">
        질문
        <NativeSelect
          className="h-11 min-w-0 flex-1 truncate px-2.5 text-base md:h-9 md:text-ui"
          value={source ? previous.indexOf(source) : ""}
          onChange={(event) => select(previous[Number(event.target.value)]!.key)}
          aria-label={`질문 ${number}의 기준 질문`}
        >
          {!source ? <option value="" disabled>질문을 골라 주세요</option> : null}
          {previous.map((item, i) => choiceKind(item.kind) ? (
            <option key={item.key} value={i}>{i + 1}. {item.prompt || "제목 없음"}</option>
          ) : null)}
        </NativeSelect>
        에서
      </label>
      {source ? (
        <div className="flex flex-wrap gap-x-4">
          {source.optionKeys.map((key, i) => (
            <label key={key} className="flex min-h-11 min-w-0 items-center gap-2 md:min-h-9">
              <input
                type="checkbox"
                className="size-4 shrink-0 accent-foreground"
                checked={condition.optionKeys.includes(key)}
                onChange={(event) => onChange({
                  ...condition,
                  optionKeys: event.target.checked ? [...condition.optionKeys, key] : condition.optionKeys.filter((item) => item !== key),
                })}
              />
              <span className="min-w-0 break-words">{source.options[i] || `선택지 ${i + 1}`}</span>
            </label>
          ))}
          {source.otherLabel || condition.other ? (
            <label className="flex min-h-11 min-w-0 items-center gap-2 md:min-h-9">
              <input type="checkbox" className="size-4 shrink-0 accent-foreground" checked={condition.other} onChange={(event) => onChange({ ...condition, other: event.target.checked })} />
              <span className="min-w-0 break-words">{source.otherLabel || "삭제된 직접 입력"}</span>
            </label>
          ) : null}
        </div>
      ) : null}
      <p className="text-secondary-foreground">체크한 답 중 하나라도 고르면 보입니다.</p>
    </fieldset>
  );
}
