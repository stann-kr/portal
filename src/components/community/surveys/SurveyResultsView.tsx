/**
 * @file src/components/community/surveys/SurveyResultsView.tsx
 * @description 관리자 설문 결과와 상태 조작(열기·닫기·다시 열기·고치기·지우기).
 * 결과는 서버가 집계한 값만 받는다: 누적 응답 수·지금 수강생 수, 선택지별 수·비율 막대, 척도 분포·평균, 주관식 원문(응답 시각과 무관한 순서).
 * 응답한 학생·응답하지 않은 학생의 이름은 보이지 않는다("화면에서만 숨김", 2026-12-22 사용자 결정).
 */
"use client";

import { NotifyStudentsOption, useNotifyStudents } from "@/components/push/NotifyStudentsOption";
import { useState, useTransition, type ReactNode } from "react";
import Link from "@/components/ui/app-link";
import { Lock } from "lucide-react";
import { useProgressRouter } from "@/components/app-shell/NavigationProgress";
import { useTabRefresh } from "@/components/app-shell/tabs/tab-location";
import { Button, buttonClassName } from "@/components/ui/button";
import { ConfirmPanel, useConfirmAction } from "@/components/ui/confirm-action";
import { EmptyState } from "@/components/ui/empty-state";
import { ErrorText } from "@/components/ui/error-text";
import { deleteSurvey, setSurveyStatus, type SurveyResults } from "@/lib/actions/surveys";
import { useBusyNavigationGuard } from "@/lib/hooks/useBusyNavigationGuard";
import { formatKstMonthDayTime } from "@/lib/kst-format";
import { SURVEY_QUESTION_KIND_LABELS, isSurveyAccepting, surveyStatusLabel, type SurveyQuestionResult } from "@/lib/survey";
import { COMMUNITY_SURVEYS_HREF } from "@/components/community/CommunityLayout";
import { SurveyFrame } from "./SurveyFrame";

type Pending = "open" | "close" | "delete";

const percent = (count: number, total: number) => (total ? Math.round((count / total) * 100) : 0);

export function SurveyResultsView({ results, now }: { results: SurveyResults; now: number }) {
  const router = useProgressRouter();
  const refresh = useTabRefresh();
  const push = useNotifyStudents();
  const confirm = useConfirmAction<"open" | "delete">();
  const [pending, setPending] = useState<Pending | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [, startTransition] = useTransition();
  useBusyNavigationGuard(pending !== null);
  const accepting = isSurveyAccepting(results.status, results.closesAt, now);
  const statusLabel = surveyStatusLabel(results.status, results.closesAt, now);

  const run = (kind: Pending) => {
    setError(null);
    setPending(kind);
    startTransition(async () => {
      try {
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
      <Button type="button" variant="ghost" className="text-secondary-foreground hover:bg-destructive-muted hover:text-destructive" disabled={busy} onClick={(event) => confirm.request(event.currentTarget, "delete")} aria-expanded={confirm.value === "delete"}>
        지우기
      </Button>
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
              ? "설문을 열면 수강 중 학생이 응답할 수 있습니다. 응답이 생기면 질문은 바꿀 수 없습니다."
              : "설문을 다시 열어 응답을 받습니다. 알림은 다시 보내지 않습니다."}
            detail={!results.hasOpened && results.targetCount > 0 ? <NotifyStudentsOption choice={push} disabled={busy} /> : null}
            confirmLabel={!results.hasOpened ? "열기" : "다시 열기"}
            pendingLabel="여는 중"
            pending={pending === "open"}
            onConfirm={() => run("open")}
          />
        ) : null}
        {confirm.isOpen && confirm.value === "delete" ? (
          <ConfirmPanel
            confirm={confirm}
            message={`설문과 응답 ${results.responseCount}개를 지웁니다. 되돌릴 수 없습니다.`}
            confirmLabel="설문 지우기"
            pendingLabel="지우는 중"
            pending={pending === "delete"}
            onConfirm={() => run("delete")}
          />
        ) : null}
        {error ? <ErrorText role="alert">{error}</ErrorText> : null}
      </div>

      <dl className="grid grid-cols-2 gap-px bg-background md:grid-cols-4">
        <Stat label="상태" value={statusLabel} />
        {/* 응답에는 수강 종료한 학생 것도 남아 있어 지금 수강생 수와 비율처럼 붙이지 않는다. */}
        <Stat label="누적 응답" value={<><span className="font-mono">{results.responseCount}</span><span className="text-muted-foreground"> · 지금 수강생 {results.targetCount}명</span></>} />
        <Stat label="마감" value={results.closesAt ? <span className="font-mono text-ui">{formatKstMonthDayTime(results.closesAt)}</span> : "직접 닫을 때까지"} />
        <Stat label="익명" value="이름 숨김" />
      </dl>
      <p className="flex items-start gap-2 text-ui text-secondary-foreground">
        <Lock className="mt-0.5 size-3.5 shrink-0" strokeWidth={1.6} aria-hidden="true" />
        누가 응답했는지는 이 화면에 나오지 않습니다. 주관식 답과 다른 의견은 응답 순서와 관계없이 섞여 보입니다.
        {!results.hasOpened ? " 초안은 열기 전까지 학생에게 보이지 않습니다." : ""}
      </p>
      {results.description ? <p className="whitespace-pre-wrap text-body text-foreground">{results.description}</p> : null}

      <ol className="flex flex-col gap-3">
        {results.questions.map((question, index) => (
          <QuestionResult key={question.id} number={index + 1} question={question} />
        ))}
      </ol>
      {results.questions.length === 0 ? <EmptyState title="질문이 없습니다" description="고치기에서 질문을 넣어 주세요." /> : null}
    </SurveyFrame>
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

function Bar({ label, count, total }: { label: ReactNode; count: number; total: number }) {
  const value = percent(count, total);
  return (
    <li className="flex flex-col gap-1.5">
      <div className="flex items-baseline justify-between gap-3 text-body md:text-ui">
        <span className="min-w-0 break-words text-foreground">{label}</span>
        <span className="shrink-0 font-mono text-xs text-secondary-foreground">{count}명 · {value}%</span>
      </div>
      <div aria-hidden="true" className="h-2 bg-muted">
        <div className="h-full bg-foreground" style={{ width: `${value}%` }} />
      </div>
    </li>
  );
}

function QuestionResult({ number, question }: { number: number; question: SurveyQuestionResult }) {
  return (
    <li className="flex flex-col gap-4 bg-panel p-3.5 md:p-4">
      <div className="flex flex-col gap-1">
        <h2 className="flex flex-wrap items-baseline gap-x-2 text-md font-medium text-foreground">
          <span className="font-mono text-xs text-muted-foreground">{number}</span>
          <span className="min-w-0 whitespace-pre-wrap break-words">{question.prompt}</span>
        </h2>
        <p className="text-xs text-muted-foreground">
          {question.kind === "SCALE" ? "척도 1~5" : SURVEY_QUESTION_KIND_LABELS[question.kind]} · {question.required ? "필수" : "선택"} · 답 {question.answered}
          {question.kind === "SCALE" && question.average !== null ? ` · 평균 ${question.average.toFixed(1)}` : ""}
        </p>
      </div>
      {question.kind === "TEXT" ? (
        question.texts.length ? <TextAnswers texts={question.texts} /> : <p className="text-ui text-muted-foreground">아직 답이 없습니다.</p>
      ) : question.kind === "SCALE" ? (
        <ul className="flex flex-col gap-3" aria-label={`${number}번 질문 척도 분포`}>
          {question.counts.map((count, index) => (
            <Bar
              key={index}
              label={<><span className="font-mono">{index + 1}</span>{index === 0 && question.minLabel ? ` ${question.minLabel}` : index === 4 && question.maxLabel ? ` ${question.maxLabel}` : ""}</>}
              count={count}
              total={question.answered}
            />
          ))}
        </ul>
      ) : (
        <ul className="flex flex-col gap-3" aria-label={`${number}번 질문 선택지별 답`}>
          {question.options.map((option, index) => (
            <Bar key={index} label={option.label} count={option.count} total={question.answered} />
          ))}
        </ul>
      )}
      {question.kind !== "TEXT" && question.notes.length ? (
        <div className="flex flex-col gap-2">
          <h3 className="text-ui font-medium text-foreground">{question.kind !== "SCALE" && question.otherLabel || "다른 의견"} <span className="font-mono text-xs font-normal text-muted-foreground">{question.notes.length}</span></h3>
          <TextAnswers texts={question.notes} />
        </div>
      ) : null}
    </li>
  );
}

function TextAnswers({ texts }: { texts: readonly string[] }) {
  return (
    <ul className="rows-alt flex flex-col bg-background">
      {texts.map((text, index) => (
        <li key={index} className="whitespace-pre-wrap break-words px-3.5 py-3 text-body text-foreground even:bg-row">{text}</li>
      ))}
    </ul>
  );
}
