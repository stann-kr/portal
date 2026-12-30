/**
 * @file src/components/community/surveys/SurveyResponseForm.tsx
 * @description 학생의 설문 응답. 하나 고르기(라디오)·여러 개 고르기(체크)·척도 1~5(세그먼트)·주관식(여러 줄 글).
 * 한 번 설문은 마감 전까지 고치고 여러 번 설문은 새로 보낸다. 마감된 설문은 내 답만 읽기 전용으로 보인다. 공개 결과는 응답 뒤 또는 마감 뒤에 열 수 있다.
 * 주관식이 길 수 있어 쓰던 답을 이 기기에 보관하고(local draft) 보내는 중에는 이동을 막는다(AGENTS.md 불변식).
 */
"use client";

import { useEffect, useId, useRef, useState, useTransition } from "react";
import Link from "@/components/ui/app-link";
import { Check } from "lucide-react";
import { useRefreshCommunityUnread } from "@/components/community/CommunityUnread";
import { useTabRefresh, useTabVisible } from "@/components/app-shell/tabs/tab-location";
import { useStudentView } from "@/components/student-view/StudentViewContext";
import { DraftStatus } from "@/components/editor/DraftStatus";
import { Button, buttonClassName } from "@/components/ui/button";
import { ChoiceGroup } from "@/components/ui/choice-group";
import { ErrorText } from "@/components/ui/error-text";
import { Textarea } from "@/components/ui/textarea";
import { getPublicSurveyResults, recordSurveyView, submitSurveyResponse, type PublicSurveyResults, type StudentSurvey } from "@/lib/actions/surveys";
import { createCreationOperationId, parseCreationOperationId } from "@/lib/creation-operation";
import { createDocumentDraftKey } from "@/lib/form-draft";
import { useBusyNavigationGuard } from "@/lib/hooks/useBusyNavigationGuard";
import { useFormDraft } from "@/lib/hooks/useFormDraft";
import { formatKstMonthDayTime } from "@/lib/kst-format";
import { SCALE_VALUES, SURVEY_LIMITS, joinSurveyAnswer, splitSurveyAnswer, surveyOptionOrder, visibleSurveyQuestions, widenSurveyChoice, type SurveyAnswerValue, type SurveyQuestion } from "@/lib/survey";
import { SURVEY_ANSWERED_EVENT } from "@/lib/student-today";
import { cn } from "@/lib/utils";
import { COMMUNITY_SURVEYS_HREF } from "@/components/community/CommunityLayout";
import { SurveyBreakdown } from "./SurveyResultsView";
import { SurveyEntryAnswers } from "./SurveyEntryAnswers";

type Answers = Record<string, SurveyAnswerValue>;

/** 고르는 칸의 누름 면은 판 여백 쪽으로 넓히고, 표시는 질문 글 왼쪽에 맞춘다. */
const OPTION_ROW = "-mx-3 flex min-h-11 cursor-pointer items-center gap-3 px-3 py-2 text-body text-foreground hover:bg-plate-key has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-ring has-[:disabled]:cursor-not-allowed md:min-h-9 md:text-ui";

/** 보관본의 답 중 지금 질문에 맞는 값만 되살린다. */
function readAnswers(questions: readonly SurveyQuestion[], saved: unknown): Answers {
  const raw = (saved && typeof saved === "object" ? saved : {}) as Record<string, unknown>;
  const answers: Answers = {};
  for (const question of questions) {
    if (question.kind === "TEXT") {
      if (typeof raw[question.id] === "string") answers[question.id] = raw[question.id] as string;
      continue;
    }
    const { choice: savedChoice, note } = splitSurveyAnswer(raw[question.id]);
    const value = widenSurveyChoice(question.kind, savedChoice);
    let choice: number | number[] | null = null;
    if (question.kind === "MULTI" && Array.isArray(value)) {
      choice = value.filter((item): item is number => Number.isInteger(item) && surveyOptionOrder(question).includes(item));
    } else if (question.kind === "SINGLE" && Number.isInteger(value) && surveyOptionOrder(question).includes(value as number)) {
      choice = value as number;
    } else if (question.kind === "SCALE" && SCALE_VALUES.some((scale) => scale === value)) choice = value as number;
    if (question.otherLabel && isPendingOther(raw[question.id])) answers[question.id] = { choice, note };
    else if (choice !== null || note) answers[question.id] = joinSurveyAnswer(choice, note);
  }
  return answers;
}

// 빈 직접 입력을 고른 순간만 보관본에 빈 note 객체를 둔다. 선택을 풀면 일반 답으로 돌아간다.
function isPendingOther(value: unknown) {
  return value !== null && typeof value === "object" && "note" in value && typeof value.note === "string" && !value.note.trim();
}

function visibleFields(questions: SurveyQuestion[], answers: Answers) {
  const pending = new Set(questions.filter((item) => item.otherLabel && isPendingOther(answers[item.id])).map((item) => item.id));
  return visibleSurveyQuestions(questions, answers, pending);
}

const isEmpty = (value: SurveyAnswerValue | undefined) => {
  const { choice, note } = splitSurveyAnswer(value);
  return !note.trim() && (choice === null || choice === "" || (Array.isArray(choice) && choice.length === 0));
};

function ResponseNotice({ survey, statusId, previouslyNamed }: {
  survey: StudentSurvey;
  statusId: string;
  previouslyNamed: boolean | null;
}) {
  const editable = survey.accepting;
  return (
    <div id={statusId} className="flex flex-col gap-2 bg-panel px-3.5 py-3 text-ui md:px-4 text-secondary-foreground">
      {survey.description ? <p className="whitespace-pre-wrap text-body text-foreground">{survey.description}</p> : null}
      <p>
        {editable
          ? survey.closesAt ? `${formatKstMonthDayTime(survey.closesAt)}에 마감합니다. ` : "Stann이 닫을 때까지 응답을 받습니다. "
          : "마감된 설문입니다. "}
        {survey.publicResults
          ? "답과 이름(활동명)이 다른 레슨생에게도 보입니다."
          : "답은 Stann만 이름과 함께 봅니다. 다른 레슨생에게는 보이지 않습니다."}
        {editable && survey.publicResults ? " 답을 보내거나 설문이 마감되면 결과를 볼 수 있습니다." : ""}
        {editable ? survey.repeatable ? " 여러 번 보낼 수 있습니다. 보낸 답은 고칠 수 없습니다." : " 응답은 마감 전까지 고칠 수 있습니다." : ""}
      </p>
      {previouslyNamed === false ? (
        <p className="font-medium text-foreground">
          전에 낸 답은 이름 없이 저장돼 있습니다.{editable ? " 다시 보내면 이름과 함께 보입니다." : ""}
        </p>
      ) : null}
      {previouslyNamed !== null && !survey.questions.some((q) => q.isNew) ? (
        <p className="flex items-center gap-1.5 text-foreground">
          <Check className="size-3.5 shrink-0" strokeWidth={1.8} aria-hidden="true" />
          응답함
        </p>
      ) : null}
    </div>
  );
}

type ResponseProps = { actorId: string; survey: StudentSurvey };

export function SurveyResponseForm(props: ResponseProps) {
  const id = useId();
  const { survey } = props;
  // 학생 시선에서는 기기에 보관된 답을 읽거나 쓰는 hook도 열지 않는다.
  if (!useStudentView()) return <StudentResponse key={`${props.actorId}:${survey.id}:${survey.repeatable}`} {...props} />;
  return (
    <div className="flex flex-col gap-5">
      <ResponseNotice survey={survey} statusId={id} previouslyNamed={survey.previouslyNamed} />
      <p className="text-ui text-secondary-foreground">학생 시선에서는 응답 여부와 답을 숨깁니다.</p>
      <ol className="flex flex-col gap-3">
        {visibleSurveyQuestions(survey.questions, {}).map((question, index) => (
          <QuestionField
            key={question.id}
            fieldId={`${id}-${question.id}`}
            number={index + 1}
            question={question}
            value={survey.answers?.[question.id]}
            disabled
            invalid={false}
            errorText={null}
            onChange={() => undefined}
          />
        ))}
      </ol>
    </div>
  );
}

function StudentResponse({ actorId, survey }: ResponseProps) {
  const formId = useId();
  const statusId = useId();
  const refresh = useTabRefresh();
  const refreshUnread = useRefreshCommunityUnread();
  const tabVisible = useTabVisible();
  const viewed = useRef(false);
  useEffect(() => {
    if (!tabVisible || viewed.current) return;
    const record = () => {
      if (document.hidden || viewed.current) return;
      viewed.current = true;
      void recordSurveyView(survey.id).then(refreshUnread).catch(() => { viewed.current = false; });
    };
    record();
    document.addEventListener("visibilitychange", record);
    return () => document.removeEventListener("visibilitychange", record);
  }, [tabVisible, survey.id, refreshUnread]);
  const [entryKey, setEntryKey] = useState(createCreationOperationId);
  const [sentCount, setSentCount] = useState(0);
  const initial = survey.answers ?? {};
  const [answers, setAnswers] = useState<Answers>(initial);
  const [version, setVersion] = useState(survey.version);
  if (version !== survey.version) {
    // 새 질문을 불러올 때도 쓰던 글과 여전히 유효한 선택을 유지한다.
    setVersion(survey.version);
    setAnswers(readAnswers(survey.questions, answers));
    setSentCount(0);
  }
  const visible = visibleFields(survey.questions, answers);
  const [announcement, setAnnouncement] = useState("");
  const [previouslyNamed, setPreviouslyNamed] = useState(survey.previouslyNamed);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<{ text: string; questionId?: string } | null>(null);
  const [pending, startTransition] = useTransition();
  useBusyNavigationGuard(pending);
  const editable = survey.accepting;

  const [restoreCount, setRestoreCount] = useState(0);
  const restoredRef = useRef(0);
  const draft = useFormDraft<{ answers: Answers; entryKey?: string }>(
    createDocumentDraftKey("community-post", actorId, `survey-response:${survey.id}`),
    (saved) => {
      // 마감된 설문의 보관본은 되살리지 않는다(낼 수 없다).
      if (!editable) return;
      if (survey.repeatable) setEntryKey(parseCreationOperationId(saved?.entryKey) ?? createCreationOperationId());
      setAnswers(readAnswers(survey.questions, saved?.answers));
      setRestoreCount((count) => count + 1);
    },
  );
  const { loaded, save, clear } = draft;
  const signature = JSON.stringify(answers);
  const initialSignature = useRef(JSON.stringify(initial));
  const lastSignature = useRef(signature);
  useEffect(() => {
    if (restoreCount !== restoredRef.current) {
      restoredRef.current = restoreCount;
      lastSignature.current = signature;
      return;
    }
    if (!loaded || !editable || signature === lastSignature.current) return;
    lastSignature.current = signature;
    if (signature === initialSignature.current) clear({ reason: "empty" });
    else save(survey.repeatable ? { answers, entryKey } : { answers });
  }, [answers, clear, editable, entryKey, loaded, restoreCount, save, signature, survey.repeatable]);

  const setAnswer = (questionId: string, value: SurveyAnswerValue) => {
    const next = { ...answers, [questionId]: value };
    const fields = visibleFields(survey.questions, next);
    if (fields.some((field, i) => visible[i] !== field) || fields.length !== visible.length) {
      const added = fields.flatMap((field, i) => visible.includes(field) ? [] : [`${i + 1}번`]);
      setAnnouncement(added.length ? `${added.join(", ")} 질문이 나타났습니다.` : "");
      setError(null);
    }
    // 같은 내용의 재시도는 보관한 키를 재사용하고, 수정한 답은 새 요청으로 보낸다.
    if (survey.repeatable) setEntryKey(createCreationOperationId());
    setAnswers(next);
    setMessage(null);
    if (error?.questionId === questionId) setError(null);
  };

  useEffect(() => {
    if (error?.questionId) document.getElementById(`${formId}-${error.questionId}`)?.focus();
  }, [error, formId]);

  const submit = () => {
    if (!editable || pending || !draft.loaded || !draft.canSubmit) return;
    // 필수 질문을 비웠으면 보내기 전에 그 질문으로 초점을 옮긴다.
    const needsOther = (question: SurveyQuestion) => isPendingOther(answers[question.id])
      && survey.questions.some((item) => item.showIf?.other && survey.questions[item.showIf.question] === question);
    const missing = visible.findIndex((question) => needsOther(question) || (question.required && isEmpty(answers[question.id])));
    if (missing >= 0) {
      const question = visible[missing]!;
      const text = needsOther(question) ? `${missing + 1}번 질문에서 직접 입력을 골랐습니다. 내용을 적어 주세요.` : `${missing + 1}번 질문은 꼭 답해야 합니다.`;
      setError({ text, questionId: question.id });
      return;
    }
    if (survey.repeatable) save({ answers, entryKey });
    draft.flush();
    setError(null);
    setMessage(null);
    const sending = Object.fromEntries(visible.filter(({ id }) => id in answers).map(({ id }) => [id, answers[id]]));
    startTransition(async () => {
      try {
        const result = await submitSurveyResponse({ surveyId: survey.id, version: survey.version, answers: sending, publicResults: survey.publicResults, entryKey: survey.repeatable ? entryKey : undefined });
        if (!result.success) {
          if (result.refreshQuestions) refresh();
          setError({ text: result.error });
          return;
        }
        refreshUnread();
        if (survey.repeatable) {
          clear({ reason: "submitted", submittedData: { answers, entryKey } });
          lastSignature.current = "{}";
          setAnswers({});
          setEntryKey(createCreationOperationId());
          setSentCount((count) => count + 1);
          setAnnouncement("");
          setMessage("보냈습니다.");
          refresh();
          return;
        }
        window.dispatchEvent(new CustomEvent(SURVEY_ANSWERED_EVENT, { detail: survey.id }));
        setSentCount((count) => count + 1);
        clear({ reason: "submitted", submittedData: { answers } });
        initialSignature.current = JSON.stringify(answers);
        setPreviouslyNamed(true);
        setMessage(result.updated ? "응답을 고쳤습니다." : "응답을 보냈습니다. 마감 전까지 고칠 수 있습니다.");
      } catch {
        setError({ text: "보낸 결과를 확인하지 못했습니다. 화면을 새로 고쳐 확인한 뒤 다시 시도해 주세요." });
      }
    });
  };

  const disabled = !editable || pending || !loaded;
  return (
    <form
      aria-label={`${survey.title} 응답`}
      aria-describedby={statusId}
      className="flex flex-col gap-5"
      onBlur={editable ? draft.flush : undefined}
      onSubmit={(event) => {
        event.preventDefault();
        submit();
      }}
    >
      {!sentCount && survey.questions.some((q) => q.isNew) ? (
        <p role="status" className="text-body font-medium text-foreground">새 질문이 생겼습니다. 답을 더해 주세요.</p>
      ) : null}
      <ResponseNotice survey={survey} statusId={statusId} previouslyNamed={previouslyNamed} />

      <p role="status" className="sr-only">
        <span key={visible.map((field) => field.id).join(",")}>{announcement}</span>
      </p>
      {editable || !survey.repeatable ? (
        <ol key={`questions-${sentCount}`} className="flex flex-col gap-3">
          {visible.map((question, index) => (
            <QuestionField
              key={question.id}
              fieldId={`${formId}-${question.id}`}
              number={index + 1}
              question={sentCount ? { ...question, isNew: false, needsReselection: false } : question}
              value={answers[question.id]}
              disabled={disabled}
              invalid={error?.questionId === question.id}
              errorText={error?.questionId === question.id ? error.text : null}
              onChange={(value) => setAnswer(question.id, value)}
            />
          ))}
        </ol>
      ) : null}

      {error && !error.questionId ? <ErrorText role="alert">{error.text}</ErrorText> : null}
      <p role="status" className={cn("text-ui text-foreground", !message && "sr-only")}>{message}</p>
      {editable ? <DraftStatus {...draft} onRestoreRecovery={draft.restoreRecovery} onDiscardRecovery={draft.discardRecovery} disabled={pending} quiet /> : null}

      <div className="sticky bottom-0 -mx-5 flex flex-wrap items-center gap-2 bg-panel px-5 pb-[calc(0.75rem+env(safe-area-inset-bottom))] pt-3 md:static md:mx-0 md:justify-end md:bg-transparent md:px-0 md:pb-0 md:pt-2">
        <Link
          href={COMMUNITY_SURVEYS_HREF}
          aria-disabled={pending}
          tabIndex={pending ? -1 : undefined}
          className={cn(buttonClassName({ variant: "outline", className: "h-12 flex-1 md:h-9 md:flex-none" }), pending && "pointer-events-none opacity-50")}
          onClick={(event) => {
            if (pending) event.preventDefault();
          }}
        >
          설문 목록
        </Link>
        {editable ? (
          <Button type="submit" size="touch" pending={pending} disabled={disabled || !draft.canSubmit} className="flex-[2] md:h-9 md:flex-none md:rounded-md md:px-4 md:text-ui">
            {previouslyNamed !== null ? "응답 고치기" : "응답 보내기"}
          </Button>
        ) : null}
      </div>
      {survey.publicResults && (!editable || previouslyNamed !== null || sentCount > 0 || survey.history.length > 0) ? (
        <StudentResults key={`results-${sentCount}`} surveyId={survey.id} />
      ) : null}
      {survey.repeatable && survey.history.length > 0 ? (
        <details className="min-w-0 bg-panel px-3.5 md:px-4">
          <summary className="cursor-pointer py-3.5 text-ui font-medium text-foreground">내가 보낸 답 {survey.history.length}개</summary>
          <ol className="flex flex-col gap-3">
            {survey.history.map((entry, index) => (
              <li key={index}>
                <SurveyEntryAnswers entry={entry} questions={survey.questions} />
              </li>
            ))}
          </ol>
        </details>
      ) : null}
    </form>
  );
}

function StudentResults({ surveyId }: { surveyId: string }) {
  const id = useId();
  const [results, setResults] = useState<PublicSurveyResults | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const toggle = () => {
    if (results) {
      setResults(null);
      return;
    }
    setError(null);
    startTransition(async () => {
      try {
        const current = await getPublicSurveyResults(surveyId);
        if (current) setResults(current);
        else setError("지금은 결과를 볼 수 없습니다. 화면을 새로 고쳐 주세요.");
      } catch {
        setError("결과를 불러오지 못했습니다. 다시 시도해 주세요.");
      }
    });
  };
  return (
    <section className="flex min-w-0 flex-col gap-3" aria-label="설문 결과">
      <Button type="button" variant="outline" size="touch" pending={pending} aria-expanded={Boolean(results)} aria-controls={id} onClick={toggle}>
        {results ? "결과 접기" : "결과 보기"}
      </Button>
      {error ? <ErrorText role="alert">{error}</ErrorText> : null}
      <div id={id} className="flex min-w-0 flex-col gap-3 empty:hidden">
        {results ? (
          <>
            <h2 className="text-md font-medium text-foreground">누적 응답 {results.responseCount}개</h2>
            <SurveyBreakdown results={results} />
          </>
        ) : null}
      </div>
    </section>
  );
}

function QuestionField({ fieldId, number, question, value, disabled, invalid, errorText, onChange }: {
  fieldId: string;
  number: number;
  question: SurveyQuestion;
  value: SurveyAnswerValue | undefined;
  disabled: boolean;
  invalid: boolean;
  errorText: string | null;
  onChange: (value: SurveyAnswerValue) => void;
}) {
  const id = useId();
  const promptId = `${id}-prompt`;
  const errorId = `${id}-error`;
  const helpId = `${id}-help`;
  const describedBy = [question.help ? helpId : "", errorText ? errorId : ""].filter(Boolean).join(" ") || undefined;
  // 직접 입력을 골랐지만 아직 쓰지 않은 상태와, 다른 답을 골라 잠시 뺀 글.
  const otherOpen = isPendingOther(value);
  const [keptOther, setKeptOther] = useState("");
  // 방금 직접 고른 때만 글칸으로 옮긴다. 보관본을 되살릴 때는 초점을 옮기지 않는다.
  const [focusOther, setFocusOther] = useState(false);
  const help = question.help ? <p id={helpId} className="whitespace-pre-wrap break-words text-ui text-secondary-foreground">{question.help}</p> : null;
  const heading = (
    <span id={promptId} className="flex flex-wrap items-baseline gap-x-2 text-md font-medium text-foreground">
      <span className="font-mono text-xs text-muted-foreground">{number}</span>
      {question.isNew ? <span className="text-ui font-semibold">새 질문</span> : null}
      <span className="min-w-0 whitespace-pre-wrap break-words">{question.prompt}</span>
      <span className="text-xs font-normal text-muted-foreground">{question.required ? "필수" : "선택"}</span>
    </span>
  );
  const error = errorText ? <ErrorText id={errorId}>{errorText}</ErrorText> : null;

  if (question.kind === "TEXT") {
    return (
      <li className="flex flex-col gap-3 bg-panel p-3.5 md:p-4">
        <label htmlFor={fieldId}>{heading}</label>
        {help}
        <Textarea
          id={fieldId}
          value={typeof value === "string" ? value : ""}
          onChange={(event) => onChange(event.target.value)}
          maxLength={SURVEY_LIMITS.textAnswer}
          autoResize={{ minRows: 3, maxRows: 12 }}
          disabled={disabled}
          aria-invalid={invalid || undefined}
          aria-describedby={describedBy}
        />
        {error}
      </li>
    );
  }

  const { choice, note } = splitSurveyAnswer(value) as { choice: number | number[] | null; note: string };
  const choose = (next: number | number[] | null) => onChange(otherOpen ? { choice: next, note } : joinSurveyAnswer(next, note));
  // 의견만으로도 답이 되므로, 의견을 적었으면 필수 질문도 고른 것을 지울 수 있다.
  const clearable = (!question.required || note.trim() !== "") && !disabled;
  const noteField = <NoteField note={note} disabled={disabled} questionLabelId={promptId} onChange={(next) => onChange(joinSurveyAnswer(choice, next))} />;

  if (question.kind === "SCALE") {
    const selected = typeof choice === "number" ? String(choice) : "";
    return (
      <li className="flex flex-col gap-3 bg-panel p-3.5 md:p-4">
        {heading}
        {help}
        {/* 양 끝 이름이 세그먼트 폭에 맞게 같은 상자에 둔다. */}
        <div className="flex w-fit max-w-full flex-col gap-1.5">
        <ChoiceGroup
          firstOptionId={fieldId}
          labelledBy={promptId}
          required={question.required}
          errorId={errorText ? errorId : undefined}
          label={`척도${question.scaleMinLabel ? `, 1 ${question.scaleMinLabel}` : ""}${question.scaleMaxLabel ? `, 5 ${question.scaleMaxLabel}` : ""}`}
          labelHidden
          variant="segment"
          options={SCALE_VALUES.map((scale) => ({ value: String(scale), label: String(scale) }))}
          value={selected}
          disabled={disabled}
          onChange={(next) => choose(Number(next))}
        />
        {question.scaleMinLabel || question.scaleMaxLabel ? (
          <p aria-hidden="true" className="flex justify-between gap-4 text-xs text-muted-foreground">
            <span>1 {question.scaleMinLabel}</span>
            <span>5 {question.scaleMaxLabel}</span>
          </p>
        ) : null}
        </div>
        {selected && clearable ? (
          <Button type="button" variant="ghost" className="self-start text-secondary-foreground" onClick={() => choose(null)}>선택 지우기</Button>
        ) : null}
        {noteField}
        {error}
      </li>
    );
  }

  const multi = question.kind === "MULTI";
  const { otherLabel } = question;
  const otherOn = Boolean(otherLabel) && (multi || choice === null) && (otherOpen || note !== "");
  /** 하나 고르기에서 다른 답을 고르면 직접 쓴 글은 빼 두었다가 다시 고르면 되살린다. */
  const pickOption = (next: number | number[] | null) => {
    if (!otherLabel || multi) { choose(next); return; }
    if (otherOn) setKeptOther(note);
    onChange(next);
  };
  const toggleOther = (on: boolean) => {
    if (!on) setKeptOther(note);
    setFocusOther(on);
    const next = multi ? choice : null;
    onChange(on ? { choice: next, note: note || keptOther } : next);
  };
  const chosen = new Set(Array.isArray(choice) ? choice : typeof choice === "number" ? [choice] : []);
  return (
    <li className="bg-panel p-3.5 md:p-4">
      <fieldset
        className="flex flex-col gap-1"
        disabled={disabled}
        aria-invalid={invalid || undefined}
        aria-describedby={describedBy}
      >
        <legend className="mb-2">{heading}{multi ? <span className="sr-only"> (여러 개 고를 수 있음)</span> : null}</legend>
        {help ? <div className="-mt-1 mb-1">{help}</div> : null}
        {multi ? <p aria-hidden="true" className="-mt-1 mb-1 text-xs text-muted-foreground">여러 개 고를 수 있습니다.</p> : null}
        {question.needsReselection && (multi || !chosen.size) ? <p className="text-ui text-secondary-foreground">전에 고른 선택지가 지워졌습니다. 다시 골라 주세요.</p> : null}
        {surveyOptionOrder(question).map((index, position) => (
          <label key={index} className={OPTION_ROW}>
            <input
              id={position === 0 ? fieldId : undefined}
              type={multi ? "checkbox" : "radio"}
              name={fieldId}
              checked={chosen.has(index)}
              className="size-4 shrink-0 accent-foreground"
              onChange={(event) => {
                if (!multi) {
                  pickOption(index);
                  return;
                }
                const next = new Set(chosen);
                if (event.target.checked) next.add(index);
                else next.delete(index);
                choose([...next].sort((first, second) => first - second));
              }}
            />
            <span className="min-w-0 break-words">{question.options[position]}</span>
          </label>
        ))}
        {otherLabel ? (
          <>
            <label className={OPTION_ROW}>
              <input
                type={multi ? "checkbox" : "radio"}
                name={fieldId}
                checked={otherOn}
                className="size-4 shrink-0 accent-foreground"
                onChange={(event) => toggleOther(event.target.checked)}
              />
              <span id={`${id}-other`} className="min-w-0 break-words">{otherLabel}</span>
            </label>
            {otherOn ? (
              <Textarea
                aria-labelledby={`${promptId} ${id}-other`}
                value={note}
                autoFocus={focusOther}
                onChange={(event) => onChange({ choice: multi ? choice : null, note: event.target.value })}
                maxLength={SURVEY_LIMITS.note}
                placeholder="직접 적어 주세요."
                autoResize={{ minRows: 1, maxRows: 8 }}
                disabled={disabled}
              />
            ) : null}
          </>
        ) : null}
        {!multi && (chosen.size > 0 || otherOn) && clearable ? (
          <Button type="button" variant="ghost" className="mt-1 self-start text-secondary-foreground" onClick={() => pickOption(null)}>선택 지우기</Button>
        ) : null}
        {otherLabel ? null : <div className="mt-2">{noteField}</div>}
        {error}
      </fieldset>
    </li>
  );
}

/** 고를 것이 마땅치 않거나 덧붙일 말이 있을 때 여는 칸. 적은 글이 있으면 늘 보인다. */
function NoteField({ note, disabled, questionLabelId, onChange }: { note: string; disabled: boolean; questionLabelId: string; onChange: (note: string) => void }) {
  const id = useId();
  const [open, setOpen] = useState(false);
  if (!open && !note) {
    return disabled ? null : (
      <Button type="button" variant="ghost" className="self-start text-secondary-foreground" aria-expanded={false} onClick={() => setOpen(true)}>다른 의견 쓰기</Button>
    );
  }
  return (
    <div className="flex flex-col gap-1.5">
      <label id={`${id}-label`} htmlFor={id} className="text-ui text-secondary-foreground">다른 의견</label>
      <Textarea
        id={id}
        aria-labelledby={`${questionLabelId} ${id}-label`}
        value={note}
        onChange={(event) => { setOpen(true); onChange(event.target.value); }}
        maxLength={SURVEY_LIMITS.note}
        placeholder="맞는 답이 없으면 의견만 적어도 됩니다."
        autoFocus={open && !note}
        autoResize={{ minRows: 2, maxRows: 10 }}
        disabled={disabled}
      />
    </div>
  );
}
