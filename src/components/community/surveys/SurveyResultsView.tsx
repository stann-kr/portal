/**
 * @file src/components/community/surveys/SurveyResultsView.tsx
 * @description 관리자 설문 결과와 상태 조작(열기·닫기·다시 열기·고치기·지우기).
 * 이름 있는 답만 사람별로 보고, 익명 답은 질문별 집계와 섞인 글로만 받는다.
 */
"use client";

import { Check } from "lucide-react";
import { WORK_ACTION_CLASS } from "@/components/admin-portal/WorkQueueLayout";
import { NotifyStudentsOption, useNotifyStudents } from "@/components/push/NotifyStudentsOption";
import { useId, useState, useTransition, type ReactNode } from "react";
import Link from "@/components/ui/app-link";
import { ChoiceGroup } from "@/components/ui/choice-group";
import { useProgressRouter } from "@/components/app-shell/NavigationProgress";
import { useTabRefresh } from "@/components/app-shell/tabs/tab-location";
import { Button, buttonClassName } from "@/components/ui/button";
import { ConfirmPanel, useConfirmAction } from "@/components/ui/confirm-action";
import { MobileMoreMenu, type MobileMoreMenuItem } from "@/components/ui/mobile-more-menu";
import { absolutePortalUrl, shareOrCopyLink } from "@/components/ui/CopyLinkButton";
import { copySurvey, remindUnansweredStudents } from "@/lib/actions/surveyOutreach";
import { createCreationOperationId } from "@/lib/creation-operation";
import { EmptyState } from "@/components/ui/empty-state";
import { ErrorText } from "@/components/ui/error-text";
import { deleteSurvey, setSurveyResponseAck, setSurveyStatus, type PublicSurveyResults, type SurveyResults } from "@/lib/actions/surveys";
import { useBusyNavigationGuard } from "@/lib/hooks/useBusyNavigationGuard";
import { formatKstMonthDayTime } from "@/lib/kst-format";
import { activeSurveyQuestions, SURVEY_QUESTION_KIND_LABELS, isSurveyAccepting, splitSurveyAnswer, surveyStatusLabel, type SurveyQuestionResult } from "@/lib/survey";
import { COMMUNITY_SURVEYS_HREF } from "@/components/community/CommunityLayout";
import { ReadersPanel, ReadersToggle } from "@/components/community/PostReaders";
import { SurveyEntryAnswers } from "./SurveyEntryAnswers";
import { SurveyFrame } from "./SurveyFrame";

type Pending = "open" | "close" | "delete" | "copy" | "remind";

const percent = (count: number, total: number) => (total ? Math.round((count / total) * 100) : 0);

export function SurveyResultsView({ results, now }: { results: SurveyResults; now: number }) {
  const router = useProgressRouter();
  const refresh = useTabRefresh();
  const push = useNotifyStudents();
  const confirm = useConfirmAction<"open" | "delete" | "remind">();
  const [copyId, setCopyId] = useState(createCreationOperationId);
  const [notice, setNotice] = useState<string | null>(null);
  const [pending, setPending] = useState<Pending | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [, startTransition] = useTransition();
  useBusyNavigationGuard(pending !== null);
  const accepting = isSurveyAccepting(results.status, results.closesAt, now);
  const statusLabel = surveyStatusLabel(results.status, results.closesAt, now);

  const names = results.readSummary?.names;
  const unanswered = accepting && !results.repeatable && names
    ? names.unread.length + names.readers.filter((reader) => !reader.answered).length : 0;

  const run = (kind: Pending) => {
    if (pending) return;
    setNotice(null);
    setError(null);
    setPending(kind);
    startTransition(async () => {
      try {
        if (kind === "copy") {
          const result = await copySurvey(results.id, copyId);
          if (!result.success) setError(result.error);
          else {
            setCopyId(createCreationOperationId());
            router.push(`${COMMUNITY_SURVEYS_HREF}/${result.surveyId}/edit`);
          }
          return;
        }
        if (kind === "remind") {
          const result = await remindUnansweredStudents(results.id);
          if (!result.success) setError(result.error);
          else setNotice(`답하지 않은 ${result.sentTo}명 중 알림을 켠 사람에게만 알림을 보냈습니다.`);
          refresh();
          return;
        }
        if (kind === "delete") {
          const result = await deleteSurvey({ surveyId: results.id, version: results.version });
          if (!result.success) setError(result.error);
          else router.push(COMMUNITY_SURVEYS_HREF);
          return;
        }
        const result = await setSurveyStatus({ surveyId: results.id, version: results.version, status: kind === "open" ? "OPEN" : "CLOSED", pushMode: push.mode });
        if (!result.success) setError(result.error);
        else {
          push.reset();
          refresh();
        }
      } catch {
        setError("결과를 확인하지 못했습니다. 화면을 새로 고쳐 확인해 주세요.");
      } finally {
        setPending(null);
      }
    });
  };

  const busy = pending !== null;
  const items: MobileMoreMenuItem[] = [];
  if (results.status !== "DRAFT") {
    items.push({
      key: "link", label: "링크 복사",
      onSelect: async () => {
        setError(null);
        setNotice(null);
        const url = absolutePortalUrl(window.location.origin, `${COMMUNITY_SURVEYS_HREF}/${encodeURIComponent(results.id)}`);
        const result = await shareOrCopyLink(url, {
          navigator, title: results.title, preferShare: window.matchMedia?.("(pointer: coarse)").matches ?? false,
        });
        if (result === "copied") setNotice("링크를 복사했습니다.");
        if (result === "failed") setError("링크를 복사하지 못했습니다. 다시 시도해 주세요.");
      },
    });
  }
  items.push({ key: "copy", label: "복사해서 새로 만들기", onSelect: () => run("copy") });
  if (unanswered > 0) {
    items.push({ key: "remind", label: "미응답자에게 알림", onSelect: (trigger) => confirm.request(trigger, "remind") });
  }
  items.push({ key: "delete", label: "지우기", destructive: true, onSelect: (trigger) => confirm.request(trigger, "delete") });
  const actions = (
    <>
      {accepting ? (
        <Button type="button" variant="outline" pending={pending === "close"} disabled={busy} onClick={() => run("close")}>닫기</Button>
      ) : (
        <Button type="button" pending={pending === "open"} disabled={busy} onClick={(event) => { push.reset(); confirm.request(event.currentTarget, "open"); }} aria-expanded={confirm.value === "open"}>
          {!results.hasOpened ? "열기" : "다시 열기"}
        </Button>
      )}
      <Link
        href={`${COMMUNITY_SURVEYS_HREF}/${results.id}/edit`}
        aria-disabled={busy}
        tabIndex={busy ? -1 : undefined}
        className={buttonClassName({ variant: "outline", className: busy ? "pointer-events-none opacity-50" : undefined })}
      >
        고치기
      </Link>
      <MobileMoreMenu label="더 보기" items={items} disabled={busy} />
    </>
  );

  return (
    <SurveyFrame detail title={results.title} busy={busy} actions={actions}>
      <div className="flex flex-col gap-3 empty:hidden">
        {confirm.isOpen && confirm.value === "open" ? (
          <ConfirmPanel
            confirm={confirm}
            tone="neutral"
            message={!results.hasOpened
              ? (results.audience === "ENROLLED" ? "설문을 열면 수강생만 응답할 수 있습니다." : "설문을 열면 커뮤니티 멤버도 응답할 수 있습니다.")
              : "설문을 다시 열어 응답을 받습니다. 알림은 다시 보내지 않습니다."}
            detail={!results.hasOpened && results.targetCount > 0 ? <NotifyStudentsOption label="알림 보내기" choice={push} disabled={busy} /> : null}
            confirmLabel={!results.hasOpened ? "열기" : "다시 열기"}
            pendingLabel="여는 중"
            pending={pending === "open"}
            onConfirm={() => run("open")}
          />
        ) : null}
        {confirm.value === "remind" && unanswered > 0 ? (
          <ConfirmPanel
            confirm={confirm}
            tone="neutral"
            message={`답하지 않은 ${unanswered}명에게 알림을 보냅니다.`}
            detail="알림을 켠 사람에게만 갑니다."
            confirmLabel="알림 보내기"
            pendingLabel="보내는 중"
            pending={pending === "remind"}
            onConfirm={() => run("remind")}
          />
        ) : null}
        {confirm.isOpen && confirm.value === "delete" ? (
          <ConfirmPanel
            confirm={confirm}
            message={`설문과 응답 ${results.responseCount}개를 휴지통으로 옮깁니다.`}
            confirmLabel="설문 지우기"
            pendingLabel="지우는 중"
            pending={pending === "delete"}
            onConfirm={() => run("delete")}
          />
        ) : null}
        {notice ? <p role="status" className="text-ui text-secondary-foreground">{notice}</p> : null}
        {error ? <ErrorText role="alert">{error}</ErrorText> : null}
      </div>

      <dl className="grid grid-cols-2 gap-px bg-background md:grid-cols-4">
        <Stat label="상태" value={results.audience === "ENROLLED" ? `${statusLabel} · 수강생만` : statusLabel} />
        {/* 응답에는 수강 종료한 학생 것도 남아 있어 지금 수강생 수와 비율처럼 붙이지 않는다. */}
        <Stat label="누적 응답" value={(
          <>
            <span className="font-mono">{results.responseCount}{results.repeatable ? "개" : ""}</span>
            <span className="text-muted-foreground">
              {results.repeatable
                ? results.respondentCount === null ? null : ` · 보낸 사람 ${results.respondentCount}명`
                : ` · 대상 ${results.targetCount}명`}
            </span>
          </>
        )} />
        <Stat label="마감" value={results.closesAt ? <span className="font-mono text-ui">{formatKstMonthDayTime(results.closesAt)}</span> : "직접 닫을 때까지"} />
        <Stat label="답을 보는 사람" value={results.publicResults ? "모두" : "Stann만"} />
      </dl>
      {!results.hasOpened ? <p className="text-ui text-secondary-foreground">설문을 열기 전까지는 나만 볼 수 있습니다.</p> : null}
      {results.description ? <p className="whitespace-pre-wrap break-words text-body text-foreground">{results.description}</p> : null}
      {results.readSummary ? <SurveyReaders summary={results.readSummary} total={results.targetCount} repeatable={results.repeatable} /> : null}
      <SurveyBreakdown key={String(results.repeatable)} results={results} />
    </SurveyFrame>
  );
}

function SurveyReaders({ summary, total, repeatable }: {
  summary: NonNullable<SurveyResults["readSummary"]>;
  total: number;
  repeatable: boolean;
}) {
  const id = useId();
  const [open, setOpen] = useState(false);
  const { count, names } = summary;
  if (!names) return <p className="text-ui">읽음 <span className="font-mono">{count}/{total}</span></p>;
  return (
    <div className="flex flex-col items-start gap-2">
      <ReadersToggle id={id} count={count} total={total} open={open} onToggle={() => setOpen((value) => !value)} />
      {open ? (
        <ReadersPanel
          id={id}
          className="w-full break-words"
          readers={repeatable ? names.readers : names.readers.filter((reader) => reader.answered)}
          pending={repeatable ? undefined : names.readers.filter((reader) => !reader.answered)}
          unread={names.unread}
          footnote="설문을 처음 연 시각입니다. 이전 응답은 처음 답한 시각으로 표시합니다."
        />
      ) : null}
    </div>
  );
}

export function SurveyBreakdown({ results }: { results: PublicSurveyResults & { anonymousCount?: number } }) {
  const current = activeSurveyQuestions(results.questions);
  const archived = results.questions.filter((question) => question.removedAt);
  const renderQuestion = (question: SurveyQuestionResult, index: number) => (
    <QuestionResult key={question.id} number={index + 1} question={question} people={results.people} responseCount={results.repeatable ? results.responseCount : null} />
  );
  const [view, setView] = useState<"questions" | "people">(results.repeatable ? "people" : "questions");
  return (
    <>
      {results.people.length ? (
        <ChoiceGroup
          label="결과 보기"
          labelHidden
          variant="segment"
          options={results.repeatable
            ? [{ value: "people", label: "받은 순" }, { value: "questions", label: "질문별" }] as const
            : [{ value: "questions", label: "질문별" }, { value: "people", label: "사람별" }] as const}
          value={view}
          onChange={setView}
        />
      ) : null}
      {view === "people" && results.people.length ? (
        <PeopleResults results={results} />
      ) : (
        <>
          <ol className="flex flex-col gap-3">{current.map(renderQuestion)}</ol>
          {archived.length ? (
            <details>
              <summary className="cursor-pointer py-3 text-ui font-medium text-secondary-foreground">지운 질문 {archived.length}개</summary>
              <ol className="flex flex-col gap-3">{archived.map((item, index) => renderQuestion(item, current.length + index))}</ol>
            </details>
          ) : null}
        </>
      )}
      {results.questions.length === 0 ? <EmptyState title="질문이 없습니다" description="고치기에서 질문을 넣어 주세요." /> : null}
    </>
  );
}

function Stat({ label, value }: { label: string; value: ReactNode }) {
  return (
    <div className="flex flex-col gap-1 bg-panel px-3.5 py-3 md:px-4">
      <dt className="text-xs text-muted-foreground">{label}</dt>
      <dd className="text-md font-medium text-foreground">{value}</dd>
    </div>
  );
}

function Bar({ label, count, total, names, unit }: { unit: string; label: ReactNode; count: number; total: number; names: string[] }) {
  const value = percent(count, total);
  return (
    <li className="flex flex-col gap-1.5">
      <div className="flex items-baseline justify-between gap-3 text-body md:text-ui">
        <span className="min-w-0 break-words text-foreground">{label}</span>
        <span className="shrink-0 font-mono text-xs text-secondary-foreground">{count}{unit} · {value}%</span>
      </div>
      <div aria-hidden="true" className="h-2 bg-muted">
        <div className="h-full bg-foreground" style={{ width: `${value}%` }} />
      </div>
      {names.length > 5 ? (
        <details className="break-words text-ui text-secondary-foreground">
          <summary className="cursor-pointer py-2">{unit === "명" ? `이름 ${names.length}명 보기` : "이름 보기"}</summary>
          {names.join(" · ")}
        </details>
      ) : names.length ? <p className="break-words text-ui text-secondary-foreground">{names.join(" · ")}</p> : null}
    </li>
  );
}

type Person = SurveyResults["people"][number];

function answerParts(question: SurveyQuestionResult, person: Person) {
  const value = person.answers[question.id];
  const { choice, note, removedOther } = splitSurveyAnswer(value);
  const picks: number[] = Array.isArray(choice) ? [...choice] : typeof choice === "number" ? [choice] : [];
  if (removedOther && "options" in question) {
    const option = question.options.find((item) => item.index < -1 && item.label === removedOther);
    if (option) picks.push(option.index);
  } else if ((question.kind === "SINGLE" || question.kind === "MULTI") && question.otherLabel && note
    && (question.kind === "MULTI" || choice === null)) {
    picks.push(-1);
  }
  return { name: person.name, picks, text: typeof value === "string" ? value : note };
}

function QuestionResult({ number, question, people, responseCount }: { responseCount: number | null; number: number; question: SurveyQuestionResult; people: Person[] }) {
  const named = people.map((person) => answerParts(question, person));
  const unit = responseCount === null ? "명" : "개";
  const namesFor = (pick: number) => {
    const names = named.filter(({ picks }) => picks.includes(pick)).map(({ name }) => name);
    if (responseCount === null) return names;
    const counts = new Map<string, number>();
    for (const name of names) counts.set(name, (counts.get(name) ?? 0) + 1);
    return [...counts].map(([name, count]) => count > 1 ? `${name} ×${count}` : name);
  };
  const anonymous = question.kind === "TEXT" ? question.texts : question.notes;
  const texts = [
    ...named.filter(({ text }) => text),
    ...anonymous.map((text) => ({ name: "이름 없음", text })),
  ];
  return (
    <li className="flex flex-col gap-4 bg-panel p-3.5 md:p-4">
      <div className="flex flex-col gap-1">
        <h2 className="flex flex-wrap items-baseline gap-x-2 text-md font-medium text-foreground">
          <span className="font-mono text-xs text-muted-foreground">{number}</span>
          <span className="min-w-0 whitespace-pre-wrap break-words">{question.prompt}</span>
        </h2>
        <p className="text-xs text-muted-foreground">
          {question.kind === "SCALE" ? "척도 1~5" : SURVEY_QUESTION_KIND_LABELS[question.kind]} · {question.required ? "필수" : "선택"}{question.showIf ? ` · 대상 ${question.eligible}${unit}` : ""} · 답 {question.answered}{responseCount === null ? "" : "개"}
          {question.kind === "SCALE" && question.average !== null ? ` · 평균 ${question.average.toFixed(1)}` : ""}
        </p>
        {question.showIf ? (
          <p className="break-words text-ui text-secondary-foreground">
            {question.showIf.question + 1}번에서 {question.conditionLabels} 고른 사람에게만
          </p>
        ) : null}
      </div>
      {question.kind === "TEXT" ? (
        texts.length ? <TextAnswers texts={texts} /> : <p className="text-ui text-muted-foreground">아직 답이 없습니다.</p>
      ) : question.kind === "SCALE" ? (
        <ul className="flex flex-col gap-3" aria-label={`${number}번 질문 척도 분포`}>
          {question.counts.map((count, index) => (
            <Bar
              key={index}
              label={<><span className="font-mono">{index + 1}</span>{index === 0 && question.minLabel ? ` ${question.minLabel}` : index === 4 && question.maxLabel ? ` ${question.maxLabel}` : ""}</>}
              names={namesFor(index + 1)}
              count={count}
              unit={unit} total={responseCount ?? question.answered}
            />
          ))}
        </ul>
      ) : (
        <ul className="flex flex-col gap-3" aria-label={`${number}번 질문 선택지별 답`}>
          {question.options.map((option) => (
            <Bar key={option.index} label={option.removed ? `${option.label} · 지운 선택지` : option.label} names={namesFor(option.index)} count={option.count} unit={unit} total={responseCount ?? question.answered} />
          ))}
        </ul>
      )}
      {question.kind !== "TEXT" && texts.length ? (
        <div className="flex flex-col gap-2">
          <h3 className="text-ui font-medium text-foreground">{question.kind !== "SCALE" && question.otherLabel || "다른 의견"} <span className="font-mono text-xs font-normal text-muted-foreground">{texts.length}</span></h3>
          <TextAnswers texts={texts} />
        </div>
      ) : null}
    </li>
  );
}

function TextAnswers({ texts }: { texts: readonly { name: string; text: string }[] }) {
  return (
    <ul className="rows-alt flex flex-col bg-background">
      {texts.map(({ name, text }, index) => (
        <li key={index} className="whitespace-pre-wrap break-words px-3.5 py-3 text-body text-foreground even:bg-row">
          <p className="mb-1 text-ui font-medium text-secondary-foreground">{name}</p>
          {text}
        </li>
      ))}
    </ul>
  );
}

function ResponseAck({ person }: { person: Person }) {
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const refresh = useTabRefresh();
  const { responseId, acked, submittedAt } = person;
  if (!responseId) return null;
  return (
    <div className="flex flex-wrap items-center gap-2">
      <button type="button" aria-pressed={acked} className={WORK_ACTION_CLASS} disabled={pending}
        aria-label={`${person.name} ${formatKstMonthDayTime(submittedAt)} 응답 ${acked ? "확인 취소" : "확인함으로 표시"}`}
        onClick={() => {
          setError(null);
          startTransition(async () => {
            try {
              const result = await setSurveyResponseAck(responseId, submittedAt.getTime(), !acked);
              if (result.success) refresh();
              else setError(result.error);
            } catch {
              setError("확인 표시를 저장하지 못했습니다. 다시 시도해 주세요.");
            }
          });
        }}>
        <Check className="size-[13px]" strokeWidth={1.8} aria-hidden="true" />
        {acked ? "확인함" : "확인"}
      </button>
      {error ? <ErrorText role="alert">{error}</ErrorText> : null}
    </div>
  );
}

function PeopleResults({ results }: { results: PublicSurveyResults & { anonymousCount?: number } }) {
  const [selected, setSelected] = useState(0);
  const { people, questions, anonymousCount } = results;
  const [onlyUnacked, setOnlyUnacked] = useState(false);
  const unacked = people.filter((person) => !person.acked);
  const active = people[selected] ?? people[0]!;
  return (
    <div className="flex min-w-0 flex-col gap-3">
      {anonymousCount ? (
        <p className="text-ui text-secondary-foreground">이름 없이 받은 답 {anonymousCount}개는 질문별에서만 볼 수 있습니다.</p>
      ) : null}
      {results.repeatable ? (
        <>
          {people[0]?.responseId ? (
            <label className="flex min-h-11 items-center gap-2 self-start text-ui text-secondary-foreground">
              <input className="size-4 accent-foreground" type="checkbox" checked={onlyUnacked} onChange={(event) => setOnlyUnacked(event.target.checked)} />
              확인 안 한 답만 {unacked.length}
            </label>
          ) : null}
          {onlyUnacked && !unacked.length ? <p role="status" className="text-ui text-muted-foreground">모두 확인했습니다.</p> : null}
          <ol className="flex flex-col gap-3">
            {(onlyUnacked ? unacked : people).map((person, index) => (
              <li key={person.responseId ?? index} className="min-w-0 bg-panel px-3.5 pt-3.5 md:px-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h2 className={person.acked ? "break-words text-ui text-muted-foreground" : "break-words text-md font-medium text-foreground"}>{person.name}</h2>
                  <ResponseAck person={person} />
                </div>
                {person.acked ? (
                  <details>
                    <summary className="cursor-pointer py-3 text-ui text-secondary-foreground">{formatKstMonthDayTime(person.submittedAt)} 제출 · 답 보기</summary>
                    <SurveyEntryAnswers entry={person} questions={questions} />
                  </details>
                ) : <SurveyEntryAnswers entry={person} questions={questions} />}
              </li>
            ))}
          </ol>
        </>
      ) : (
        <>
          <div className="hidden gap-3 md:grid md:grid-cols-[minmax(0,1fr)_minmax(0,3fr)]">
            <div className="flex flex-col gap-px" role="group" aria-label="응답한 학생">
              {people.map((person, index) => (
                <Button
                  key={index}
                  type="button"
                  variant={person === active ? "default" : "outline"}
                  aria-pressed={person === active}
                  className="h-auto min-h-10 justify-start whitespace-normal break-all py-2 text-left"
                  onClick={() => setSelected(index)}
                >
                  {person.name}{person.acked ? " · 확인함" : ""}
                </Button>
              ))}
            </div>
            <section className="min-w-0 bg-panel p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="break-words text-md font-medium text-foreground">{active.name}</h2>
                <ResponseAck key={active.responseId} person={active} />
              </div>
              <SurveyEntryAnswers entry={active} questions={questions} />
            </section>
          </div>
          <div className="flex flex-col gap-px md:hidden">
            {people.map((person, index) => (
              <details key={index} className="min-w-0 bg-panel px-3.5">
                <summary className="cursor-pointer break-words py-3.5 text-md font-medium text-foreground">{person.name}{person.acked ? " · 확인함" : ""}</summary>
                <ResponseAck person={person} />
                <SurveyEntryAnswers entry={person} questions={questions} />
              </details>
            ))}
          </div>
        </>
      )}
    </div>
  );
}
