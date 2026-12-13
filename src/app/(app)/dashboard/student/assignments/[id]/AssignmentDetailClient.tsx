"use client";

import { useCallback, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useProgressRouter } from "@/components/app-shell/NavigationProgress";
import * as DropdownMenu from "@radix-ui/react-dropdown-menu";
import { Ellipsis, ExternalLink, Trash2 } from "lucide-react";
import { MobileTopBar } from "@/components/app-shell/AppSidebar";
import {
  VideoPlayer,
  type MediaSeekRequest,
  type PlaybackPositionReader,
} from "@/components/player/VideoPlayer";
import { parseLessonRecording } from "@/components/lesson/lesson-timestamps";
import { mediaSourceLabel } from "@/components/player/media-source";
import { TimelineFeedback, type FeedbackItem } from "@/components/feedback/TimelineFeedback";
import { AssignmentDeleteAction } from "@/components/student-portal/AssignmentDeleteAction";
import { FreeSubmissionForm } from "@/components/student-portal/FreeSubmissionForm";
import { Button, buttonClassName } from "@/components/ui/button";
import { useConfirmAction } from "@/components/ui/confirm-action";
import { RichTextContent } from "@/components/editor/RichTextContent";
import { MixAnalysisEntries, MixAnalysisRating } from "@/components/feedback/MixAnalysisReview";
import { getSubmissionReviewStatus, isSubmissionEditLocked, isSubmissionSettled } from "@/lib/assignment-submission";
import {
  AssignmentAcknowledgedNotice,
  AssignmentReviewStatusRow,
  QueueNextBar,
  type QueueNext,
} from "@/components/admin/assignments/AssignmentReviewControls";
import { STUDENT_LEGACY_REDIRECTS } from "@/lib/legacy-dashboard-routes";
import { mediaUrlAt, splitFeedbackByEntry, type MixAnalysis } from "@/lib/mix-analysis";
import { analysisWriteHref, assignmentTaskHref } from "@/lib/student-space-routes";
import { cn } from "@/lib/utils";

interface AssignmentDetailClientProps {
  assignmentId: string;
  actorId: string;
  /** 글만 제출하면 null. 링크가 있을 때만 플레이어를 보인다. */
  mediaUrl: string | null;
  textHtml: string | null;
  /** 제출을 마지막으로 저장한 시각. 자유 제출 수정 form이 이보다 오래된 이 기기 초안을 지운다. */
  savedAt?: Date | null;
  /** 믹스셋 분석 과제의 분석. 다른 형식이면 null. */
  analysis: MixAnalysis | null;
  /** 관리자가 낸 과제에 대한 제출이면 과제 정보 */
  task: {
    id: string;
    title: string;
    descriptionHtml: string;
    formatLabel: string;
    dueLabel: string | null;
    late: boolean;
  } | null;
  feedbackList: FeedbackItem[];
  /** Stann이 피드백 없이 확인함으로 표시한 시각. 표시되면 학생이 고치거나 지울 수 없다. */
  reviewedAt?: Date | null;
  isAdmin: boolean;
  /** 피드백 전 본인 제출을 삭제할 수 있을 때 삭제 뒤 돌아갈 경로. */
  deleteReturnTo?: string;
  /** 머리 제목(과제 제목, 자유 제출은 제공처 이름) */
  title: string;
  /** 넓은 화면 제출 시각(연도 포함)과 좁은 화면 제출 시각 */
  submittedLabel: string;
  submittedLabelShort: string;
  /** 넓은 화면 위치 표시의 상위 항목 */
  breadcrumb: { href: string; label: string };
  /** 좁은 화면 위쪽 막대의 뒤로 */
  returnTo: string;
  /** 관리자가 볼 때 학생 스페이스 링크 */
  spaceLink?: { href: string; label: string };
  /** 업무함에서 들어와 처리를 마쳤을 때 다음 피드백 대기(AssignmentAck 보드). */
  queueNext?: QueueNext;
}

const MENU_ITEM_CLASS =
  "flex h-11 w-full cursor-default select-none items-center gap-2.5 rounded-touch px-3 text-md text-foreground outline-none data-[highlighted]:bg-muted";

/** 좁은 화면 위쪽 막대 오른쪽의 더 보기: (링크 제출이면) 원본 열기와 (피드백 전 본인 제출이면) 제출 삭제. */
function AssignmentMoreMenu({
  mediaUrl,
  onRequestDelete,
}: {
  mediaUrl: string | null;
  onRequestDelete?: (trigger: HTMLElement | null) => void;
}) {
  const [open, setOpen] = useState(false);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const deleteChosen = useRef(false);

  return (
    <DropdownMenu.Root open={open} onOpenChange={setOpen}>
      <DropdownMenu.Trigger asChild>
        <button
          ref={triggerRef}
          type="button"
          aria-label="더 보기"
          className="flex size-11 shrink-0 items-center justify-center rounded-touch text-secondary-foreground hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring data-[state=open]:bg-muted"
        >
          <Ellipsis className="size-[18px]" strokeWidth={1.6} aria-hidden="true" />
        </button>
      </DropdownMenu.Trigger>
      <DropdownMenu.Portal>
        <DropdownMenu.Content
          align="end"
          sideOffset={4}
          collisionPadding={12}
          // 삭제를 고르면 메뉴의 focus scope가 끝난 뒤 확인을 연다. 확인을 닫으면 이 버튼으로 돌아온다.
          onCloseAutoFocus={(event) => {
            if (!deleteChosen.current) return;
            deleteChosen.current = false;
            event.preventDefault();
            onRequestDelete?.(triggerRef.current);
          }}
          style={{ zIndex: "var(--z-dropdown)" }}
          className="portal-menu w-56 rounded-lg border border-border bg-background p-1 shadow-floating"
        >
          {mediaUrl ? (
            <DropdownMenu.Item asChild className={MENU_ITEM_CLASS}>
              <a href={mediaUrl} target="_blank" rel="noopener noreferrer">
                <ExternalLink className="size-4 text-secondary-foreground" strokeWidth={1.6} aria-hidden="true" />
                원본 열기
              </a>
            </DropdownMenu.Item>
          ) : null}
          {onRequestDelete ? (
            <DropdownMenu.Item
              className={cn(MENU_ITEM_CLASS, "text-destructive")}
              onSelect={() => { deleteChosen.current = true; }}
            >
              <Trash2 className="size-4" strokeWidth={1.6} aria-hidden="true" />
              제출 삭제
            </DropdownMenu.Item>
          ) : null}
        </DropdownMenu.Content>
      </DropdownMenu.Portal>
    </DropdownMenu.Root>
  );
}

/**
 * 과제 상세(AssignmentDetail·MobileAssignment 보드): 위치·머리·플레이어·타임라인 피드백.
 * 넓은 화면은 위치 → 머리 → [플레이어 | 피드백], 좁은 화면은 화면 폭 플레이어 → 머리 → 피드백 순서로 보인다.
 */
export function AssignmentDetailClient({
  assignmentId,
  actorId,
  mediaUrl,
  textHtml,
  savedAt = null,
  analysis,
  task,
  feedbackList,
  reviewedAt = null,
  isAdmin,
  deleteReturnTo,
  title,
  submittedLabel,
  submittedLabelShort,
  breadcrumb,
  returnTo,
  spaceLink,
  queueNext,
}: AssignmentDetailClientProps) {
  const router = useProgressRouter();
  const [seekRequest, setSeekRequest] = useState<MediaSeekRequest>();
  const positionReaderRef = useRef<PlaybackPositionReader | null>(null);
  const handlePositionReaderChange = useCallback((reader: PlaybackPositionReader | null) => {
    positionReaderRef.current = reader;
  }, []);
  const readPlaybackPosition = useCallback(
    async () => (positionReaderRef.current ? positionReaderRef.current() : null),
    [],
  );
  const deleteConfirm = useConfirmAction();
  const settled = isSubmissionSettled({ feedbackCount: feedbackList.length, reviewedAt });
  // deleteReturnTo는 본인 학생이 볼 때만 온다.
  const isOwner = Boolean(deleteReturnTo);
  const canDelete = isOwner && !settled;
  const requestDelete = deleteConfirm.request;
  // 피드백이 달리기 전에는 고칠 수 있다. Stann이 확인함으로만 표시했으면 고치는 순간 다시 피드백 대기가 된다.
  const canEdit = isOwner && !isSubmissionEditLocked({ feedbackCount: feedbackList.length });
  const reopensReview = canEdit && Boolean(reviewedAt);
  // 본인 자유 제출(관리자 과제가 아닌 제출)은 이 화면에서 바로 고친다.
  const canEditFree = canEdit && !task;
  const [editingFree, setEditingFree] = useState(false);
  const editTriggerRef = useRef<HTMLButtonElement>(null);
  const editInputRef = useRef<HTMLInputElement>(null);
  const openFreeEdit = () => {
    setEditingFree(true);
    // 버튼이 폼으로 바뀌므로 첫 칸으로 focus를 옮긴다(초안 확인 전 잠시 비활성이면 다음 frame에 한 번 더).
    requestAnimationFrame(() => {
      if (editInputRef.current && !editInputRef.current.disabled) editInputRef.current.focus();
      else requestAnimationFrame(() => editInputRef.current?.focus());
    });
  };
  const closeFreeEdit = () => {
    setEditingFree(false);
    requestAnimationFrame(() => editTriggerRef.current?.focus());
  };

  const topBarActions = useMemo(
    () => (mediaUrl || canDelete
      ? <AssignmentMoreMenu mediaUrl={mediaUrl} onRequestDelete={canDelete ? requestDelete : undefined} />
      : null),
    [canDelete, mediaUrl, requestDelete],
  );

  // 실패한 링크만 표시한다. 준비 신호가 오기 전에는 원본이 시점 이동을 지원할 때만 연다.
  const [blockedUrl, setBlockedUrl] = useState<string | null>(null);
  const playbackBlocked = mediaUrl !== null && blockedUrl === mediaUrl;
  const handlePlaybackError = useCallback(() => {
    setBlockedUrl(mediaUrl);
    setSeekRequest(undefined);
  }, [mediaUrl]);
  const handlePlaybackReady = useCallback(() => setBlockedUrl(null), []);
  const original = playbackBlocked ? parseLessonRecording(mediaUrl) : null;
  const originalSource = original ? mediaSourceLabel(original.url) : undefined;
  const handleSeek = !mediaUrl || (playbackBlocked && !original) ? undefined : (seconds: number) => {
    if (original) {
      window.open(mediaUrlAt(mediaUrl, seconds), "_blank", "noopener,noreferrer");
      return;
    }
    setSeekRequest({ seconds });
  };
  const analysisFeedback = analysis ? splitFeedbackByEntry(analysis.entries, feedbackList) : null;

  // 좁은 화면은 플레이어 → 머리 → 피드백, 넓은 화면은 머리가 두 열 위에 놓인다. 머리는 상태가 없어 폭마다 한 벌만
  // 보이게 두 번 둔다(숨은 벌은 display:none이라 읽기·Tab 순서에 들어가지 않는다).
  const renderHeader = (layout: "narrow" | "wide") => (
    <header className={cn("flex flex-col gap-0.5 px-5 pt-4 md:gap-1 md:px-0 md:pt-0", layout === "narrow" ? "md:hidden" : "max-md:hidden")}>
      <h1 className="text-xl font-semibold tracking-title md:text-display md:tracking-display">{title}</h1>
      <p className="flex flex-wrap items-center gap-x-2 text-ui text-muted-foreground md:gap-x-0">
        {spaceLink ? (
          <>
            <Link href={spaceLink.href} className="font-medium text-foreground underline-offset-4 hover:underline">
              {spaceLink.label}
            </Link>
            <span aria-hidden="true">&nbsp;·&nbsp;</span>
          </>
        ) : null}
        <span>
          <span className="md:hidden">{submittedLabelShort}</span>
          <span className="hidden md:inline">{submittedLabel}</span>
          {task?.late ? " · 늦은 제출" : ""}
          {analysis && task ? ` · ${task.formatLabel}` : ""}
          {mediaUrl ? ` · ${mediaSourceLabel(mediaUrl)}` : ""}
        </span>
        {mediaUrl ? (
          <>
            <span aria-hidden="true" className="hidden md:inline">&nbsp;·&nbsp;</span>
            <a
              href={mediaUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex h-11 items-center gap-1 rounded-sm text-secondary-foreground underline underline-offset-[3px] hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring md:fine-hover:h-auto"
            >
              원본 열기
              <ExternalLink className="size-3 md:hidden" strokeWidth={1.8} aria-hidden="true" />
            </a>
          </>
        ) : null}
      </p>
      {isAdmin ? (
        <div className="pt-2.5 md:pt-2">
          <AssignmentReviewStatusRow assignmentId={assignmentId} feedbackCount={feedbackList.length} reviewedAt={reviewedAt} />
        </div>
      ) : null}
    </header>
  );
  const acknowledgedNotice = !isAdmin && reviewedAt && getSubmissionReviewStatus({ feedbackCount: feedbackList.length, reviewedAt }) === "acknowledged"
    ? <AssignmentAcknowledgedNotice reviewedAt={reviewedAt} />
    : null;

  // 과제 설명(관리자가 낸 과제)과 학생이 쓴 글. 둘 다 없으면 그리지 않는다.
  const taskBrief = task ? (
    <section aria-label="과제 내용" className="flex flex-col gap-2 rounded-lg border border-border p-4">
      <p className="text-xs text-muted-foreground">
        {[`제출 형식: ${task.formatLabel}`, task.dueLabel].filter(Boolean).join(" · ")}
      </p>
      {task.descriptionHtml ? (
        <RichTextContent html={task.descriptionHtml} className="text-body leading-6 text-secondary-foreground" />
      ) : (
        <p className="text-body text-muted-foreground">과제 설명이 없습니다.</p>
      )}
    </section>
  ) : null;
  const submittedText = textHtml ? (
    <section aria-labelledby="assignment-text-heading" className="flex flex-col gap-2">
      <h2 id="assignment-text-heading" className="border-b border-border pb-2 text-ui font-semibold text-secondary-foreground">
        제출한 글
      </h2>
      <RichTextContent html={textHtml} className="text-md leading-7 md:text-body" />
    </section>
  ) : null;
  // 확인함이면 위 확인 카드가 "고치면 다시 피드백 대기로 돌아갑니다"를 이미 말한다.
  const editNote = reopensReview ? null : "피드백이 달리기 전에는 고칠 수 있습니다.";
  const editHint = canEdit && task ? (
    // 관리자 과제 제출: 분석은 분석 쓰기 화면, 나머지는 과제 목록에서 그 과제의 제출 폼을 펼쳐 연다.
    <div className="flex flex-col items-start gap-1">
      {editNote ? <p className="text-xs text-muted-foreground">{editNote}</p> : null}
      <Link
        href={analysis ? analysisWriteHref(task.id) : assignmentTaskHref(task.id)}
        className={buttonClassName({ variant: "outline", className: "max-md:h-11" })}
      >
        {analysis ? "분석 고치기" : "제출 수정"}
      </Link>
    </div>
  ) : canEditFree ? (
    editingFree ? (
      <FreeSubmissionForm
        actorId={actorId}
        submission={{ id: assignmentId, mediaUrl, textHtml, savedAt }}
        idPrefix={`free-submission-${assignmentId}`}
        inputRef={editInputRef}
        className="rounded-lg border border-border p-4"
        onDone={() => {
          closeFreeEdit();
          router.refresh();
        }}
        onCancel={closeFreeEdit}
      />
    ) : (
      <div className="flex flex-col items-start gap-1">
        {reopensReview ? null : <p className="text-xs text-muted-foreground">피드백이 달리기 전에는 링크와 글을 고칠 수 있습니다.</p>}
        <Button ref={editTriggerRef} type="button" variant="outline" className="max-md:h-11" onClick={openFreeEdit}>
          제출 수정
        </Button>
      </div>
    )
  ) : null;
  return (
    <div className="@container flex flex-col pb-8 md:gap-7 md:px-[clamp(20px,4.5vw,64px)] md:pb-20 md:pt-10">
      <MobileTopBar
        title="과제"
        back={{ href: returnTo, label: returnTo === STUDENT_LEGACY_REDIRECTS.assignments ? "과제 목록으로" : "이전 화면으로" }}
        actions={topBarActions}
      />

      <nav aria-label="위치" className="hidden min-w-0 items-center gap-1.5 text-ui md:flex">
        <Link
          href={breadcrumb.href}
          className="shrink-0 rounded-sm inline-flex items-center touch:min-h-11 touch:min-w-11 text-secondary-foreground hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          {breadcrumb.label}
        </Link>
        <span aria-hidden="true" className="text-faint">/</span>
        <span aria-current="page" className="truncate text-foreground">{title}</span>
      </nav>

      {renderHeader("wide")}

      {/* 두 열이 들어갈 때만 플레이어를 고정한다. 900px부터는 기존 520:340에 남는 폭을 3:2로 나눈다.
          한 열은 플레이어·모바일 머리·피드백 순서, 글만 낸 과제는 항상 한 열이다. */}
      <div className={mediaUrl
        ? "contents md:@min-[720px]:grid md:@min-[720px]:grid-cols-[minmax(0,1.3fr)_minmax(320px,1fr)] md:@min-[720px]:items-start md:@min-[720px]:gap-7 md:@min-[900px]:grid-cols-[minmax(0,1fr)_minmax(340px,calc(40%_-_20px))] md:@min-[900px]:gap-10"
        : "contents md:flex md:max-w-[720px] md:flex-col md:gap-7"}>
        {mediaUrl ? (
          <div className="flex min-w-0 flex-col gap-3 md:@min-[720px]:sticky md:@min-[720px]:top-6">
            <VideoPlayer
              url={mediaUrl}
              seekRequest={seekRequest}
              onPositionReaderChange={handlePositionReaderChange}
              onPlaybackError={handlePlaybackError}
              onPlaybackReady={handlePlaybackReady}
            />
          </div>
        ) : null}
        {renderHeader("narrow")}
        <div className="flex min-w-0 flex-col gap-6 px-5 pt-4 md:px-0 md:pt-0">
          {queueNext ? <QueueNextBar queueNext={queueNext} /> : null}
          {analysis && analysisFeedback ? (
            <>
              {acknowledgedNotice}
              {taskBrief}
              <MixAnalysisRating analysis={analysis} />
              <MixAnalysisEntries
                assignmentId={assignmentId}
                actorId={actorId}
                analysis={analysis}
                feedbackList={feedbackList}
                isAdmin={isAdmin}
                originalSource={originalSource}
                onSeek={handleSeek}
                onChanged={() => router.refresh()}
              />
              {editHint}
              <TimelineFeedback
                assignmentId={assignmentId}
                actorId={actorId}
                feedbackList={analysisFeedback.rest}
                isAdmin={isAdmin}
                originalSource={originalSource}
                onSeek={handleSeek}
                variant="overall"
              />
            </>
          ) : (
            <>
              {acknowledgedNotice}
              {taskBrief}
              {submittedText}
              {editHint}
              <TimelineFeedback
                assignmentId={assignmentId}
                actorId={actorId}
                feedbackList={feedbackList}
                isAdmin={isAdmin}
                originalSource={originalSource}
                onSeek={handleSeek}
                readPlaybackPosition={isAdmin && mediaUrl && !playbackBlocked ? readPlaybackPosition : undefined}
                allowTimeMarker={Boolean(mediaUrl)}
              />
            </>
          )}
          {canDelete && deleteReturnTo ? (
            <div className="flex flex-col gap-1">
              <p className="text-xs text-muted-foreground">잘못 제출했다면 피드백이 달리기 전에 삭제할 수 있습니다.</p>
              <AssignmentDeleteAction
                assignmentId={assignmentId}
                confirm={deleteConfirm}
                onDeleted={() => {
                  router.replace(deleteReturnTo);
                  router.refresh();
                }}
              />
            </div>
          ) : null}
        </div>
      </div>
    </div>
  );
}
