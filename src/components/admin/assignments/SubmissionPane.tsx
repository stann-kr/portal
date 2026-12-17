/**
 * @file src/components/admin/assignments/SubmissionPane.tsx
 * @description 노트 옆 보조 칸의 과제 제출 목록·제출 상세(읽기 전용).
 * - 편집·피드백 작성은 정식 화면(`/dashboard/student/assignments/[id]`) 링크로 보낸다.
 * - 재생은 명시적 클릭 후 기존 VideoPlayer 규칙과 공용 player-store(`claimLocalPlayback`)를 따르며
 *   보조 칸 안에 두 번째 공용 플레이어 호스트를 두지 않는다.
 */
"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { ArrowLeft, ExternalLink, FileText, Play } from "lucide-react";
import { RichTextContent } from "@/components/editor/RichTextContent";
import { MixAnalysisRating } from "@/components/feedback/MixAnalysisReview";
import { parseLessonRecording } from "@/components/lesson/lesson-timestamps";
import { mediaSourceLabel } from "@/components/player/media-source";
import {
  claimLocalPlayback,
  releaseLocalPlayback,
  type PlaybackStopHandle,
} from "@/components/player/player-store";
import {
  VideoPlayer,
  type MediaSeekRequest,
  type PlaybackController,
} from "@/components/player/VideoPlayer";
import { Button } from "@/components/ui/button";
import { PRESS_ROW_CLASS } from "@/components/ui/plate";
import { StatusBadge } from "@/components/ui/status-badge";
import { ASSIGNMENT_FORMAT_LABELS } from "@/lib/assignment-recurrence";
import { getSubmissionReviewStatus } from "@/lib/assignment-submission";
import { formatKst, formatKstMonthDayTime, formatKstShortDate } from "@/lib/kst-format";
import { formatAnalysisClock, mediaUrlAt, splitFeedbackByEntry } from "@/lib/mix-analysis";
import { PANE_EMPTY_MESSAGES } from "@/lib/pane-views";
import { SUBMISSION_REVIEW_PORTAL_STATUS } from "@/lib/portal-status";
import { buildAdminStudentDetailHref } from "@/lib/student-space-routes";
import { describeTimeRange, formatTimeRange } from "@/lib/time-range";
import { formatTimestamp } from "@/lib/utils/format";
import type {
  PaneSubmissionDetail,
  PaneSubmissionFeedback,
  PaneSubmissionPage,
} from "@/lib/actions/paneViews";
import { cn } from "@/lib/utils";

const DETAIL_TIME_FORMAT = {
  year: "numeric",
  month: "long",
  day: "numeric",
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
} as const;

const DUE_TIME_FORMAT = {
  month: "long",
  day: "numeric",
  weekday: "short",
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
} as const;

const TIMESTAMP_CHIP_CLASS =
  "relative inline-flex min-h-11 min-w-11 shrink-0 items-center justify-center bg-accent px-2 font-mono text-xs font-medium text-accent-foreground transition-colors duration-[var(--duration-fast)] hover:bg-plate-key-hi focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring motion-reduce:transition-none disabled:bg-muted disabled:text-muted-foreground md:fine-hover:h-6 md:fine-hover:min-h-0 md:fine-hover:min-w-0";

export function SubmissionListPane({
  page,
  pending,
  onChoose,
  onMore,
}: {
  page: PaneSubmissionPage | null;
  pending: boolean;
  onChoose: (assignmentId: string) => void;
  onMore: () => void;
}) {
  const [requestedMore, setRequestedMore] = useState(false);
  if (!page) return null;
  const studentAssignmentsHref = buildAdminStudentDetailHref(page.studentId, "assignments");

  if (page.rows.length === 0) {
    return (
      <div className="grid justify-items-start gap-2.5">
        <p className="text-ui text-muted-foreground" role="status">{PANE_EMPTY_MESSAGES.submissions}</p>
        <Button asChild variant="outline" size="sm" className="min-h-11 md:fine-hover:min-h-8">
          <Link prefetch={false} href={studentAssignmentsHref}>학생 과제 화면으로</Link>
        </Button>
      </div>
    );
  }

  return (
    <div className="grid min-w-0 gap-3">
      <ul className="rows-alt">
        {page.rows.map((row) => {
          const submitted = formatKstShortDate(row.submittedAt, "");
          const reviewStatus = SUBMISSION_REVIEW_PORTAL_STATUS[getSubmissionReviewStatus(row)];
          return (
            <li key={row.id}>
              <button
                type="button"
                onClick={() => onChoose(row.id)}
                className={cn(
                  PRESS_ROW_CLASS,
                  "flex min-h-11 w-full min-w-0 items-center gap-2.5 px-3 py-2.5 text-left focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring",
                )}
              >
                <span aria-hidden="true" className="flex size-7 shrink-0 items-center justify-center bg-muted text-secondary-foreground">
                  {row.mediaUrl
                    ? <Play className="size-3 fill-current" strokeWidth={1.6} />
                    : <FileText className="size-3" strokeWidth={1.6} />}
                </span>
                <span className="grid min-w-0 flex-1 gap-0.5">
                  <span className="break-words text-ui font-medium text-foreground">{row.title}</span>
                  <span className="text-xs text-muted-foreground">
                    {submitted ? `${submitted} 제출` : "제출일 미정"} · 피드백 {row.feedbackCount}건
                  </span>
                </span>
                <StatusBadge status={reviewStatus} />
              </button>
            </li>
          );
        })}
      </ul>
      <div className="flex flex-wrap items-center gap-2">
        {page.next || requestedMore ? (
          <Button
            type="button"
            variant="outline"
            size="sm"
            aria-disabled={pending || !page.next}
            onClick={() => {
              if (pending || !page.next) return;
              setRequestedMore(true);
              onMore();
            }}
            className="min-h-11 aria-disabled:opacity-50 md:fine-hover:min-h-8"
          >
            {page.next ? "더 보기" : "마지막 제출까지 표시됨"}
          </Button>
        ) : null}
        <Button asChild variant="outline" size="sm" className="min-h-11 md:fine-hover:min-h-8">
          <Link prefetch={false} href={studentAssignmentsHref}>정식 과제 화면에서 열기</Link>
        </Button>
      </div>
    </div>
  );
}

function ReadOnlyFeedbackList({
  feedbacks,
  reviewedAt,
  originalSource,
  onSeek,
  heading,
  fullHref,
}: {
  feedbacks: PaneSubmissionFeedback[];
  reviewedAt: Date | null;
  originalSource?: string;
  onSeek?: (seconds: number) => void;
  heading: string;
  fullHref: string;
}) {
  return (
    <section aria-labelledby="pane-submission-feedback-heading" className="grid min-w-0 gap-2">
      <div className="flex flex-wrap items-center justify-between gap-2 bg-background px-3 py-2">
        <h4 id="pane-submission-feedback-heading" className="text-ui font-semibold text-foreground">
          {heading}{" "}
          <span className="font-mono font-normal tabular-nums text-muted-foreground">{feedbacks.length}</span>
        </h4>
        <Link
          prefetch={false}
          href={fullHref}
          className="inline-flex min-h-11 items-center px-1 text-xs font-medium text-secondary-foreground hover:bg-plate-key hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring md:fine-hover:min-h-0"
        >
          정식 화면에서 피드백 쓰기 →
        </Link>
      </div>

      {feedbacks.length === 0 ? (
        <p className="bg-background px-3 py-4 text-ui text-muted-foreground" role="status">
          {reviewedAt ? PANE_EMPTY_MESSAGES.submissionAcknowledged : PANE_EMPTY_MESSAGES.submissionFeedbacks}
        </p>
      ) : (
        <ul className="rows-alt">
          {feedbacks.map((fb) => (
            <li key={fb.id} className="flex items-start gap-2.5 px-3 py-3">
              {fb.timeMarker === null ? (
                <span className="inline-flex h-6 shrink-0 items-center bg-muted px-2 text-xs font-medium text-secondary-foreground">
                  전체
                </span>
              ) : (
                <button
                  type="button"
                  onClick={() => { if (fb.timeMarker !== null) onSeek?.(fb.timeMarker); }}
                  disabled={!onSeek}
                  aria-label={`${describeTimeRange(fb.timeMarker, fb.timeMarkerEnd ?? null, formatTimestamp)} ${originalSource ? `위치를 ${originalSource}에서 열기` : "위치로 이동"}`}
                  className={TIMESTAMP_CHIP_CLASS}
                >
                  {formatTimeRange(fb.timeMarker, fb.timeMarkerEnd ?? null, formatTimestamp)}
                </button>
              )}
              <p className="min-w-0 flex-1 whitespace-pre-wrap break-words text-ui leading-6 text-foreground">
                {fb.content}
                {fb.updatedAt ? (
                  <span className="ml-2 whitespace-nowrap text-xs text-muted-foreground">
                    수정됨<span className="sr-only"> {formatKstMonthDayTime(new Date(fb.updatedAt))}</span>
                  </span>
                ) : null}
              </p>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

export function SubmissionPane({
  detail,
  onBackToList,
}: {
  detail: PaneSubmissionDetail;
  onBackToList?: () => void;
}) {
  const [playerOpen, setPlayerOpen] = useState(false);
  const [seekRequest, setSeekRequest] = useState<MediaSeekRequest>();
  const [blockedUrl, setBlockedUrl] = useState<string | null>(null);
  const controllerRef = useRef<PlaybackController | null>(null);
  const [stopHandle] = useState<PlaybackStopHandle>(() => ({
    pause: () => controllerRef.current?.pause(),
  }));

  const handleController = useCallback((controller: PlaybackController | null) => {
    controllerRef.current = controller;
  }, []);

  const handlePlaying = useCallback((playing: boolean) => {
    if (playing) claimLocalPlayback(stopHandle);
    else releaseLocalPlayback(stopHandle);
  }, [stopHandle]);

  useEffect(() => () => releaseLocalPlayback(stopHandle), [stopHandle]);

  const mediaUrl = detail.mediaUrl;
  const playbackBlocked = mediaUrl !== null && blockedUrl === mediaUrl;
  const original = playbackBlocked ? parseLessonRecording(mediaUrl) : null;
  const originalSource = original ? mediaSourceLabel(original.url) : undefined;

  const handleSeek = !mediaUrl || (playbackBlocked && !original)
    ? undefined
    : (seconds: number) => {
        if (original) {
          window.open(mediaUrlAt(mediaUrl, seconds), "_blank", "noopener,noreferrer");
          return;
        }
        setPlayerOpen(true);
        setSeekRequest({ seconds });
      };

  const returnTo = buildAdminStudentDetailHref(detail.studentId, "assignments");
  const fullHref = `/dashboard/student/assignments/${encodeURIComponent(detail.id)}?returnTo=${encodeURIComponent(returnTo)}`;
  const reviewStatus = SUBMISSION_REVIEW_PORTAL_STATUS[getSubmissionReviewStatus({
    feedbackCount: detail.feedbacks.length,
    reviewedAt: detail.reviewedAt,
  })];
  const submittedLabel = detail.submittedAt
    ? `${formatKst(detail.submittedAt, DETAIL_TIME_FORMAT)} 제출`
    : "제출일 미정";
  const dueLabel = detail.task?.dueAt
    ? `${formatKst(detail.task.dueAt, DUE_TIME_FORMAT)} 마감`
    : null;
  const analysisFeedback = detail.analysis ? splitFeedbackByEntry(detail.analysis.entries, detail.feedbacks) : null;
  const hasAnySubmissionBody = Boolean(mediaUrl || detail.textHtml || detail.analysis);

  return (
    <article className="grid min-w-0 gap-4">
      <header className="grid min-w-0 gap-2">
        <div className="flex flex-wrap items-center gap-2">
          {onBackToList ? (
            <Button type="button" variant="outline" size="sm" onClick={onBackToList} className="min-h-11 md:fine-hover:min-h-8">
              <ArrowLeft className="size-3.5" strokeWidth={1.6} aria-hidden="true" />
              제출 목록
            </Button>
          ) : null}
          <Button asChild variant="outline" size="sm" className="min-h-11 md:fine-hover:min-h-8">
            <Link prefetch={false} href={fullHref}>정식 화면에서 열기</Link>
          </Button>
        </div>

        <div className="flex min-w-0 flex-wrap items-start justify-between gap-2 pt-1">
          <h3 className="min-w-0 flex-1 break-words text-xl font-semibold text-foreground">{detail.title}</h3>
          <StatusBadge status={reviewStatus} />
        </div>

        <p className="break-words text-xs text-muted-foreground">
          {detail.studentName} · {submittedLabel}
          {detail.task?.late ? " · 늦은 제출" : ""}
          {detail.task ? ` · ${ASSIGNMENT_FORMAT_LABELS[detail.task.submissionFormat]}` : ""}
          {mediaUrl ? ` · ${mediaSourceLabel(mediaUrl)}` : ""}
        </p>
        <p className="text-xs text-muted-foreground">
          읽기 전용입니다. 피드백 작성·확인 처리는 정식 화면에서 열 수 있습니다.
        </p>
      </header>

      {/* 과제 설명 */}
      {detail.task ? (
        <section aria-label="과제 내용" className="grid min-w-0 gap-2 bg-background p-3.5">
          <p className="label-ko text-muted-foreground">
            {[
              `제출 형식: ${ASSIGNMENT_FORMAT_LABELS[detail.task.submissionFormat]}`,
              dueLabel,
            ].filter(Boolean).join(" · ")}
          </p>
          {detail.task.descriptionHtml ? (
            <RichTextContent html={detail.task.descriptionHtml} className="pane-reference-body text-ui leading-6 text-secondary-foreground" />
          ) : (
            <p className="text-ui text-muted-foreground">과제 설명이 없습니다.</p>
          )}
        </section>
      ) : null}

      {/* 미디어 재생 (명시적 열기, 공용 player-store 규칙 준수) */}
      {mediaUrl ? (
        <section aria-label="제출 미디어" className="grid min-w-0 gap-2.5 bg-background p-3.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-ui font-medium text-foreground">{mediaSourceLabel(mediaUrl)}</span>
            <div className="flex flex-wrap items-center gap-2">
              <Button
                type="button"
                variant="outline"
                size="sm"
                aria-expanded={playerOpen}
                onClick={() => {
                  if (playerOpen) {
                    controllerRef.current?.pause();
                    releaseLocalPlayback(stopHandle);
                    setPlayerOpen(false);
                    setSeekRequest(undefined);
                  } else {
                    setPlayerOpen(true);
                  }
                }}
                className="min-h-11 md:fine-hover:min-h-8"
              >
                <Play className="size-3.5" strokeWidth={1.6} aria-hidden="true" />
                {playerOpen ? "플레이어 닫기" : "여기서 재생"}
              </Button>
              <a
                href={mediaUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex min-h-11 items-center gap-1 px-2 text-xs font-medium text-secondary-foreground hover:bg-plate-key hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring md:fine-hover:min-h-8"
              >
                원본 열기
                <ExternalLink className="size-3.5" strokeWidth={1.6} aria-hidden="true" />
              </a>
            </div>
          </div>
          {playerOpen ? (
            <VideoPlayer
              key={mediaUrl}
              url={mediaUrl}
              seekRequest={seekRequest}
              onControllerChange={handleController}
              onPlayingChange={handlePlaying}
              onPlaybackError={() => {
                setBlockedUrl(mediaUrl);
                setSeekRequest(undefined);
              }}
              onPlaybackReady={() => setBlockedUrl(null)}
            />
          ) : (
            <p className="text-xs text-muted-foreground">
              재생은 버튼을 누르거나 피드백 시점을 선택할 때 시작합니다.
            </p>
          )}
        </section>
      ) : null}

      {/* 제출한 글 */}
      {detail.textHtml ? (
        <section aria-labelledby="pane-submission-text-heading" className="grid min-w-0 gap-2 bg-background p-3.5">
          <h4 id="pane-submission-text-heading" className="text-ui font-semibold text-foreground">제출한 글</h4>
          <RichTextContent html={detail.textHtml} className="pane-reference-body text-ui leading-6 text-foreground" />
        </section>
      ) : null}

      {/* 믹스셋 분석 (읽기 전용) */}
      {detail.analysis && analysisFeedback ? (
        <section aria-labelledby="pane-submission-analysis-heading" className="grid min-w-0 gap-3 bg-background p-3.5">
          <h4 id="pane-submission-analysis-heading" className="text-ui font-semibold text-foreground">믹스셋 분석</h4>
          <MixAnalysisRating analysis={detail.analysis} />
          {detail.analysis.entries.length > 0 ? (
            <ul className="rows-alt">
              {detail.analysis.entries.map((entry, index) => {
                const lineFeedbacks = analysisFeedback.byEntry[index] ?? [];
                return (
                  <li key={`${entry.at ?? "none"}-${index}`} className="grid gap-2 px-3 py-2.5">
                    <div className="flex items-start gap-2.5">
                      {entry.at !== null ? (
                        <button
                          type="button"
                          onClick={() => handleSeek?.(entry.at!)}
                          disabled={!handleSeek}
                          aria-label={`${formatAnalysisClock(entry.at)} 위치로 이동`}
                          className={TIMESTAMP_CHIP_CLASS}
                        >
                          {formatAnalysisClock(entry.at)}
                        </button>
                      ) : (
                        <span className="inline-flex h-6 shrink-0 items-center bg-muted px-2 text-xs font-medium text-secondary-foreground">
                          메모
                        </span>
                      )}
                      <p className="min-w-0 flex-1 whitespace-pre-wrap break-words text-ui leading-6 text-foreground">
                        {entry.memo}
                      </p>
                    </div>
                    {lineFeedbacks.map((fb) => (
                      <div key={fb.id} className="bg-muted px-3 py-2">
                        <span className="label-caps text-secondary-foreground">Stann</span>
                        <p className="mt-0.5 whitespace-pre-wrap break-words text-ui leading-6 text-foreground">{fb.content}</p>
                      </div>
                    ))}
                  </li>
                );
              })}
            </ul>
          ) : null}
        </section>
      ) : null}

      {!hasAnySubmissionBody ? (
        <p className="bg-background px-3 py-4 text-ui text-muted-foreground" role="status">
          {PANE_EMPTY_MESSAGES.submissionEmptyBody}
        </p>
      ) : null}

      {/* 피드백 (읽기 전용) */}
      <ReadOnlyFeedbackList
        feedbacks={analysisFeedback ? analysisFeedback.rest : detail.feedbacks}
        reviewedAt={detail.reviewedAt}
        originalSource={originalSource}
        onSeek={handleSeek}
        heading={analysisFeedback ? "전체 피드백" : "Stann의 피드백"}
        fullHref={fullHref}
      />
    </article>
  );
}
