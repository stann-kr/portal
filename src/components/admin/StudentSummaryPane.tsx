/**
 * @file src/components/admin/StudentSummaryPane.tsx
 * @description 노트 옆 보조 칸의 학생 요약(읽기 전용): 다음 레슨, 최근 과제 상태, 학생 전체 메모 미리보기, 학생 상세 이동.
 * 전체 페이지를 불러오거나 학생 레일·편집 폼·전역 refresh를 두지 않는다.
 */
"use client";

import Link from "next/link";
import { CalendarDays, FileText, Lock, Play } from "lucide-react";
import { Button } from "@/components/ui/button";
import { PRESS_ROW_CLASS } from "@/components/ui/plate";
import { StatusBadge } from "@/components/ui/status-badge";
import { getSubmissionReviewStatus } from "@/lib/assignment-submission";
import { formatKst, formatKstClock, formatKstDot, formatKstShortDate } from "@/lib/kst-format";
import { formatGroupLabel } from "@/lib/lesson-group-rules";
import { PANE_EMPTY_MESSAGES } from "@/lib/pane-views";
import { SUBMISSION_REVIEW_PORTAL_STATUS } from "@/lib/portal-status";
import { buildAdminStudentDetailHref } from "@/lib/student-space-routes";
import type { StudentSummaryPaneData } from "@/lib/actions/paneViews";
import { cn } from "@/lib/utils";

const LESSON_TIME_FORMAT = {
  month: "long",
  day: "numeric",
  weekday: "short",
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
} as const;

export function StudentSummaryPane({
  summary,
  onOpenSubmissions,
  onOpenSubmission,
  onOpenAgenda,
}: {
  summary: StudentSummaryPaneData;
  onOpenSubmissions?: () => void;
  onOpenSubmission?: (assignmentId: string) => void;
  onOpenAgenda?: () => void;
}) {
  const detailOverviewHref = buildAdminStudentDetailHref(summary.studentId, "overview");
  const detailAssignmentsHref = buildAdminStudentDetailHref(summary.studentId, "assignments");
  const { assignments } = summary;

  return (
    <article className="grid min-w-0 gap-4">
      <header className="grid min-w-0 gap-2">
        <div className="flex min-w-0 flex-wrap items-center gap-2">
          <h3 className="min-w-0 break-words text-xl font-semibold text-foreground">{summary.studentName}</h3>
          {summary.groupName ? (
            <span className="shrink-0 bg-muted px-2 py-0.5 text-xs text-secondary-foreground">
              {formatGroupLabel(summary.groupName)}
            </span>
          ) : null}
        </div>
        <p className="break-words text-xs text-muted-foreground">{summary.studentEmail}</p>
        <div className="flex flex-wrap gap-2 pt-1">
          <Button asChild variant="outline" size="sm" className="min-h-11 md:fine-hover:min-h-8">
            <Link prefetch={false} href={detailOverviewHref}>학생 상세로</Link>
          </Button>
          {onOpenSubmissions ? (
            <Button type="button" variant="outline" size="sm" onClick={onOpenSubmissions} className="min-h-11 md:fine-hover:min-h-8">
              과제 보기
            </Button>
          ) : null}
          {onOpenAgenda ? (
            <Button type="button" variant="outline" size="sm" onClick={onOpenAgenda} className="min-h-11 md:fine-hover:min-h-8">
              7일 일정
            </Button>
          ) : null}
        </div>
      </header>

      {/* 다음 레슨 (DB 일정만) */}
      <section aria-labelledby="pane-summary-lesson-heading" className="grid min-w-0 gap-2 bg-background p-3.5">
        <div className="flex items-center justify-between gap-2">
          <h4 id="pane-summary-lesson-heading" className="inline-flex items-center gap-1.5 text-ui font-semibold text-foreground">
            <CalendarDays className="size-3.5 shrink-0 text-secondary-foreground" strokeWidth={1.6} aria-hidden="true" />
            다음 레슨
          </h4>
          {summary.upcomingLessonCount > 0 ? (
            <span className="font-mono text-xs tabular-nums text-muted-foreground">
              예정 {summary.upcomingLessonCount}건
            </span>
          ) : null}
        </div>
        {summary.nextLesson ? (
          <p className="text-body font-medium text-foreground">
            <time dateTime={new Date(summary.nextLesson.scheduledAt).toISOString()}>
              {formatKst(summary.nextLesson.scheduledAt, LESSON_TIME_FORMAT)}
            </time>
          </p>
        ) : (
          <p className="text-ui text-muted-foreground">{PANE_EMPTY_MESSAGES.studentNextLesson}</p>
        )}
      </section>

      {/* 최근 과제 상태 */}
      <section aria-labelledby="pane-summary-assignments-heading" className="grid min-w-0 gap-2.5 bg-background p-3.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h4 id="pane-summary-assignments-heading" className="text-ui font-semibold text-foreground">
            최근 과제 상태
          </h4>
          <Link
            prefetch={false}
            href={detailAssignmentsHref}
            className="inline-flex min-h-11 items-center px-1 text-xs font-medium text-secondary-foreground hover:bg-plate-key hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring md:fine-hover:min-h-0"
          >
            전체 과제 →
          </Link>
        </div>

        <dl className="grid grid-cols-3 gap-1.5">
          <div className="bg-panel px-2.5 py-2">
            <dt className="text-xs text-muted-foreground">피드백 대기</dt>
            <dd className="mt-0.5 font-mono text-md font-semibold tabular-nums text-foreground">
              {assignments.pendingFeedbackCount}
            </dd>
          </div>
          <div className="bg-panel px-2.5 py-2">
            <dt className="text-xs text-muted-foreground">아직 안 냄</dt>
            <dd className="mt-0.5 font-mono text-md font-semibold tabular-nums text-foreground">
              {assignments.openTaskCount}
            </dd>
          </div>
          <div className="bg-panel px-2.5 py-2">
            <dt className="text-xs text-muted-foreground">총 제출</dt>
            <dd className="mt-0.5 font-mono text-md font-semibold tabular-nums text-foreground">
              {assignments.totalSubmissionCount}
            </dd>
          </div>
        </dl>

        {assignments.recentSubmissions.length === 0 ? (
          <p className="text-ui text-muted-foreground">{PANE_EMPTY_MESSAGES.studentSubmissions}</p>
        ) : (
          <ul className="rows-alt">
            {assignments.recentSubmissions.map((submission) => {
              const submittedLabel = formatKstShortDate(submission.submittedAt, "");
              const reviewStatus = SUBMISSION_REVIEW_PORTAL_STATUS[getSubmissionReviewStatus(submission)];
              const rowBody = (
                <>
                  <span aria-hidden="true" className="flex size-7 shrink-0 items-center justify-center bg-muted text-secondary-foreground">
                    {submission.mediaUrl
                      ? <Play className="size-3 fill-current" strokeWidth={1.6} />
                      : <FileText className="size-3" strokeWidth={1.6} />}
                  </span>
                  <span className="grid min-w-0 flex-1 gap-0.5">
                    <span className="break-words text-ui font-medium text-foreground">{submission.title}</span>
                    <span className="text-xs text-muted-foreground">
                      {submittedLabel ? `${submittedLabel} 제출` : "제출일 미정"} · 피드백 {submission.feedbackCount}건
                    </span>
                  </span>
                  <StatusBadge status={reviewStatus} />
                </>
              );
              return (
                <li key={submission.id}>
                  {onOpenSubmission ? (
                    <button
                      type="button"
                      onClick={() => onOpenSubmission(submission.id)}
                      className={cn(
                        PRESS_ROW_CLASS,
                        "flex min-h-11 w-full min-w-0 items-center gap-2.5 px-2.5 py-2 text-left focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring",
                      )}
                    >
                      {rowBody}
                    </button>
                  ) : (
                    <Link
                      prefetch={false}
                      href={`/dashboard/student/assignments/${encodeURIComponent(submission.id)}?returnTo=${encodeURIComponent(detailAssignmentsHref)}`}
                      className={cn(
                        PRESS_ROW_CLASS,
                        "flex min-h-11 w-full min-w-0 items-center gap-2.5 px-2.5 py-2 text-left focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring",
                      )}
                    >
                      {rowBody}
                    </Link>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </section>

      {/* 학생 전체 메모 미리보기 (읽기 전용) */}
      <section aria-labelledby="pane-summary-memo-heading" className="grid min-w-0 gap-2 bg-background p-3.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h4 id="pane-summary-memo-heading" className="inline-flex items-center gap-1.5 text-ui font-semibold text-foreground">
            <Lock className="size-3.5 shrink-0 text-secondary-foreground" strokeWidth={1.8} aria-hidden="true" />
            학생 전체 메모
            <span className="font-normal text-muted-foreground">· 나만 보기</span>
          </h4>
          {summary.studentMemo?.updatedAt ? (
            <time dateTime={new Date(summary.studentMemo.updatedAt).toISOString()} className="text-xs text-muted-foreground">
              {formatKstDot(summary.studentMemo.updatedAt)} {formatKstClock(summary.studentMemo.updatedAt)}
            </time>
          ) : null}
        </div>
        {summary.studentMemo ? (
          <>
            <p className="whitespace-pre-wrap break-words text-ui leading-6 text-foreground">
              {summary.studentMemo.preview}
            </p>
            {summary.studentMemo.truncated ? (
              <p className="text-xs text-muted-foreground">
                긴 메모의 앞부분만 표시 중입니다. 전체 보기·편집은 학생 상세에서 열 수 있습니다.
              </p>
            ) : null}
          </>
        ) : (
          <p className="text-ui text-muted-foreground">{PANE_EMPTY_MESSAGES.studentMemo}</p>
        )}
        <div className="pt-0.5">
          <Link
            prefetch={false}
            href={detailOverviewHref}
            className="inline-flex min-h-11 items-center px-1 text-xs font-medium text-secondary-foreground hover:bg-plate-key hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring md:fine-hover:min-h-0"
          >
            정식 화면에서 열기 →
          </Link>
        </div>
      </section>
    </article>
  );
}
