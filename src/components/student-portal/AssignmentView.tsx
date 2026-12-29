/**
 * @file src/components/student-portal/AssignmentView.tsx
 * @description 과제 뷰(Assignments·MobileAssignments 보드).
 * 위: 관리자가 낸 받은 과제(상태·마감과 형식별 제출·수정 폼). 아래: 자유 제출 폼(링크·글·둘 다)과 자유 제출 목록.
 * 목록 행은 과제 상세(피드백) 화면으로 이동한다. 새 서버 목록이 오기 전까지만 제출 직후 다시 읽은 목록을 쓴다.
 */
"use client";

import { AssignmentLayout, ReceivedTasks, TaskBriefToggle, TaskItem } from "./AssignmentLayout";
import { StudentViewLock } from "@/components/student-view/StudentViewLock";

import { useState, useActionState, useCallback, useEffect, useRef } from "react";
import Link from "@/components/ui/app-link";
import { useTabRefresh } from "@/components/app-shell/tabs/tab-location";
import { ChevronUp, FileText, FilePlay, Play } from "lucide-react";
import { Button, buttonClassName } from "@/components/ui/button";
import { Input, FIELD_SURFACE_CLASS } from "@/components/ui/input";
import { getMyAssignments } from "@/lib/actions/assignments";
import {
  getMyAssignmentTasks,
  submitAssignmentTask,
  updateMyTaskSubmission,
  type AssignmentTaskActionState,
  type AssignmentTaskItem,
} from "@/lib/actions/assignmentTasks";
import { getMyFeedbacksMap } from "@/lib/actions/feedbacks";
import { EmptyState } from "@/components/ui/empty-state";
import { DraftStatus } from "@/components/editor/DraftStatus";
import { FreeSubmissionForm } from "@/components/student-portal/FreeSubmissionForm";
import { clearFreeSubmissionFocusRequest, onFreeSubmissionFocusRequest } from "@/lib/free-submission-focus";
import { describeAssignmentSubmission } from "@/lib/unified-item-normalization";
import { toStudentAssignmentSummaries, type StudentAssignmentSummary } from "@/lib/assignment-summary";
import { ASSIGNMENT_FORMAT_LABELS } from "@/lib/assignment-recurrence";
import {
  ASSIGNMENT_TASK_STATUS_LABELS,
  ASSIGNMENT_TEXT_MAX_LENGTH,
  ASSIGNMENT_TEXT_MAX_LENGTH_LABEL,
  getSubmissionReviewStatus,
  htmlToPlainText,
  isLateSubmission,
  isSubmissionEditLocked,
  isSubmissionSettled,
  type AssignmentTaskStatus,
} from "@/lib/assignment-submission";
import { formatAssignmentDue, formatKstDot, formatKstMonthDayTime } from "@/lib/kst-format";
import { getPortalStatus, STATUS_TONE_DOT_CLASS_NAMES, type PortalStatusTone } from "@/lib/portal-status";
import { STUDENT_LEGACY_REDIRECTS } from "@/lib/legacy-dashboard-routes";
import { analysisWriteHref, assignmentTaskHref } from "@/lib/student-space-routes";
import { CopyLinkButton } from "@/components/ui/CopyLinkButton";
import { RichTextContent } from "@/components/editor/RichTextContent";
import { createDocumentDraftKey } from "@/lib/form-draft";
import { useFormDraft } from "@/lib/hooks/useFormDraft";
import { useAccountDraftSync } from "@/lib/hooks/useAccountDraftSync";
import { AccountDraftNotice, draftPreviewText } from "@/components/student-portal/AccountDraftNotice";
import { useSeenBasis } from "@/lib/hooks/useSeenBasis";
import { SUBMISSION_BASIS_FIELD, submissionBasis, TASK_BASIS_FIELD, taskBasis } from "@/lib/submission-basis";
import { useStaleDraftDrop } from "@/lib/hooks/useStaleDraftDrop";
import { useBusyNavigationGuard } from "@/lib/hooks/useBusyNavigationGuard";
import { useHasPassed } from "@/lib/hooks/useHasPassed";
import { mediaSourceLabel } from "@/components/player/media-source";
import { SectionHeader } from "@/components/ui/section-header";
import { cn } from "@/lib/utils";
import { announce } from "@/components/ui/live-announcer";
import { normalizeAssignmentMediaUrl } from "@/lib/assignment-media-url";
import { keepEnterFromSubmitting } from "@/components/community/empty-title-enter";

// ── 타입 ──────────────────────────────────────────

interface AssignmentViewProps {
  /** 지금 학생(작성자) ID. 글 제출 초안을 계정별로 격리한다. */
  actorId: string;
  initialAssignments: StudentAssignmentSummary[];
  initialTasks?: AssignmentTaskItem[];
  /**
   * true면 이 화면이 캔버스 머리(h1·요약)와 본문 여백·최대 폭을 직접 그린다.
   * 워크스페이스가 자기 머리(h1)를 그리는 동안은 false로 두어 요약과 본문만 그린다.
   */
  pageHeader?: boolean;
  /**
   * 딥링크 `?task=`로 펼칠 과제(서버가 현재 학생 것인지 확인함). 그 행으로 스크롤해 1.5초 테두리로 표시하고,
   * 제출할 수 있는 과제면 제출 폼을 연다.
   */
  initialOpenTaskId?: string | null;
}

const HIGHLIGHT_MS = 1500;
const EMPTY_TASKS: AssignmentTaskItem[] = [];

// ── 헬퍼 ─────────────────────────────────────────

const ASSIGNMENT_LIST_HREF = STUDENT_LEGACY_REDIRECTS.assignments;
const TEXTAREA_CLASS = cn(FIELD_SURFACE_CLASS, "min-h-32 w-full resize-y rounded-touch px-3 py-2 text-base leading-6 md:rounded-md md:fine-hover:text-body");

const TASK_STATUS_TONE: Record<AssignmentTaskStatus, PortalStatusTone> = {
  open: "neutral",
  overdue: "destructive",
  closed: "neutral",
  submitted: "warning",
  acknowledged: "success",
  reviewed: "success",
};

function assignmentDetailHref(id: string): string {
  return `/dashboard/student/assignments/${encodeURIComponent(id)}?returnTo=${encodeURIComponent(ASSIGNMENT_LIST_HREF)}`;
}

/** 목록의 제출 시각(Mono): 월·일과 24시간 시각. */
function formatSubmittedAt(date: Date | null): string {
  // 캔버스 목록의 점 날짜 "10.23 21:40"(반년 넘게 떨어진 다른 해면 연도를 붙인다).
  return date ? formatKstDot(date, { time: true, referenceTime: new Date() }) || "제출일 미정" : "제출일 미정";
}


function StatusDot({ tone, label }: { tone: PortalStatusTone; label: string }) {
  return (
    <span className="inline-flex shrink-0 items-baseline gap-1.5 whitespace-nowrap text-secondary-foreground">
      <span aria-hidden="true" className={cn("size-1.5 shrink-0 self-center", STATUS_TONE_DOT_CLASS_NAMES[tone])} />
      {label}
    </span>
  );
}

// ── 받은 과제 제출·수정 폼 ───────────────────────

type TaskSubmissionDraft = { mediaUrl: string; text: string };

function TaskSubmitForm({
  task,
  actorId,
  duePassed,
  conflict,
  onDone,
  onCancel,
}: {
  task: AssignmentTaskItem;
  actorId: string;
  duePassed: boolean;
  conflict: string | null;
  onDone: () => Promise<void>;
  onCancel: () => void;
}) {
  const submission = task.submission;
  const editing = submission !== null;
  const needsLink = task.submissionFormat === "MIX" || task.submissionFormat === "BOTH";
  const needsText = task.submissionFormat === "TEXT" || task.submissionFormat === "BOTH";
  const initial: TaskSubmissionDraft = {
    mediaUrl: submission?.mediaUrl ?? "",
    text: htmlToPlainText(submission?.textHtml),
  };
  const [mediaUrl, setMediaUrl] = useState(initial.mediaUrl);
  const [text, setText] = useState(initial.text);
  const [showResult, setShowResult] = useState(false);
  // 링크 형식 오류는 보내기 전에 칸 아래에 보이고 칸에 초점을 둔다(서버도 같은 판정으로 다시 거절한다).
  const [linkError, setLinkError] = useState<string | null>(null);
  const linkRef = useRef<HTMLInputElement>(null);
  const applyDraft = (saved: TaskSubmissionDraft) => {
    setMediaUrl(typeof saved.mediaUrl === "string" ? saved.mediaUrl : initial.mediaUrl);
    setText(typeof saved.text === "string" ? saved.text : initial.text);
    setShowResult(false);
  };
  const resetForm = () => { setMediaUrl(initial.mediaUrl); setText(initial.text); setShowResult(false); };
  const draftKey = `task-submission:${task.id}`;
  const savedAt = submission ? submission.updatedAt ?? submission.submittedAt : null;
  // 글 제출은 쓰는 중 새로고침·이탈에도 남도록 이 기기에 초안을 둔다(링크만 내는 과제도 같은 초안을 쓴다).
  const draft = useFormDraft<TaskSubmissionDraft>(
    createDocumentDraftKey("assignment-feedback", actorId, draftKey),
    applyDraft,
    { onReset: resetForm },
  );
  // 다른 기기에서 제출·수정한 뒤에 남은 이 기기의 이전 초안은 열 때 지우고 저장된 제출을 보인다.
  const { staleDropped, dismissStaleNotice } = useStaleDraftDrop(draft, savedAt, resetForm);
  // 쓰는 글을 계정에도 임시 저장해 다른 기기에서 이어 쓴다(이 기기 초안은 그대로 둔다).
  const changed = mediaUrl !== initial.mediaUrl || text !== initial.text;
  const account = useAccountDraftSync<TaskSubmissionDraft>({
    ownerId: actorId,
    savedValue: initial,
    draftKey,
    draft,
    value: changed ? { mediaUrl, text } : null,
    apply: applyDraft,
    reset: resetForm,
    savedAt,
    preview: (data) => draftPreviewText(data.text, data.mediaUrl),
  });
  const seen = useSeenBasis(submission ? submissionBasis(submission) : taskBasis(task), changed);
  const [state, action, isPending] = useActionState<AssignmentTaskActionState, FormData>(async (previous, data) => {
    if (seen.basis) data.set(editing ? SUBMISSION_BASIS_FIELD : TASK_BASIS_FIELD, seen.basis);
    let result: AssignmentTaskActionState;
    try {
      account.attachVersion(data);
      result = editing
        ? await updateMyTaskSubmission(submission.id, previous, data)
        : await submitAssignmentTask(task.id, previous, data);
    } catch {
      account.pause(false);
      return { error: "제출 결과를 확인하지 못했습니다. 목록을 새로고침해 확인한 뒤 다시 시도해 주세요." };
    }
    if (result.success) {
      const submittedData = { mediaUrl: String(data.get("mediaUrl") ?? ""), text: String(data.get("text") ?? "") };
      account.markSubmitted();
      draft.clear({ reason: "submitted", submittedData, submittedAliases: [submittedData] });
      announce(editing ? "수정을 저장했습니다." : "제출했습니다. 피드백을 기다리는 중입니다.");
      await onDone();
    }
    if (result.changed) seen.followLatest();
    // 제출이 안 됐으면 다시 계정에 맞춘다.
    if (!result.success) account.pause(false);
    return result;
  }, {});
  useBusyNavigationGuard(isPending);

  const saveDraft = (next: TaskSubmissionDraft) => {
    dismissStaleNotice();
    setShowResult(false);
    setLinkError(null);
    if (next.mediaUrl !== initial.mediaUrl || next.text !== initial.text) draft.save(next);
    else draft.clear();
  };
  const formId = `task-${task.id}`;
  const disabled = !draft.loaded || isPending;

  return (
    <form
      action={action}
      className="flex flex-col gap-3 bg-panel p-3.5"
      aria-label={editing ? `${task.title} 제출 수정` : `${task.title} 제출`}
      onBlur={() => {
        draft.flush();
        account.flush();
      }}
      // 링크 칸의 Enter는 제출하지 않고 글 칸(있으면)으로 넘어간다.
      onKeyDown={keepEnterFromSubmitting}
      onSubmit={(event) => {
        if (conflict || !draft.loaded || !draft.canSubmit || isPending) {
          event.preventDefault();
          return;
        }
        if (needsLink) {
          const checked = normalizeAssignmentMediaUrl(mediaUrl);
          if (!checked.ok) {
            event.preventDefault();
            setLinkError(checked.error);
            linkRef.current?.focus();
            return;
          }
        }
        draft.flush();
        account.pause(true);
        setShowResult(true);
      }}
    >
      {conflict ? <p role="alert" className="text-ui text-destructive">{conflict} 쓰던 내용은 이 화면에 남아 있습니다. 닫기 전에 필요한 내용을 복사해 주세요.</p> : null}
      <AccountDraftNotice sync={account} disabled={isPending} />
      {needsLink ? (
        <div className="flex flex-col gap-1.5">
          <label htmlFor={`${formId}-media`} className="text-xs text-muted-foreground">믹스셋 링크</label>
          <Input
            ref={linkRef}
            id={`${formId}-media`}
            name="mediaUrl"
            type="url"
            enterKeyHint={needsText ? "next" : undefined}
            data-enter-focus={needsText ? `${formId}-text` : undefined}
            placeholder="YouTube 또는 SoundCloud 링크"
            value={mediaUrl}
            onChange={(event) => {
              setMediaUrl(event.target.value);
              saveDraft({ mediaUrl: event.target.value, text });
            }}
            required
            disabled={disabled}
            aria-invalid={linkError ? true : undefined}
            aria-describedby={linkError ? `${formId}-media-error ${formId}-media-help` : `${formId}-media-help`}
          />
          {linkError ? <p id={`${formId}-media-error`} className="text-xs text-destructive">{linkError}</p> : null}
          <p id={`${formId}-media-help`} className="text-xs text-muted-foreground">
            YouTube 영상·Shorts·라이브와 SoundCloud 트랙·세트 링크를 지원합니다.
          </p>
        </div>
      ) : null}
      {needsText ? (
        <div className="flex flex-col gap-1.5">
          <label htmlFor={`${formId}-text`} className="text-xs text-muted-foreground">글</label>
          <textarea
            id={`${formId}-text`}
            name="text"
            value={text}
            onChange={(event) => {
              setText(event.target.value);
              saveDraft({ mediaUrl, text: event.target.value });
            }}
            rows={6}
            maxLength={ASSIGNMENT_TEXT_MAX_LENGTH}
            placeholder="연습한 내용, 느낀 점, 질문을 적어 주세요."
            required
            disabled={disabled}
            aria-describedby={`${formId}-text-help`}
            className={TEXTAREA_CLASS}
          />
          <p id={`${formId}-text-help`} className="text-xs text-muted-foreground">
            빈 줄로 문단을 나눕니다. {ASSIGNMENT_TEXT_MAX_LENGTH_LABEL}자까지 쓸 수 있습니다.
          </p>
        </div>
      ) : null}
      {duePassed && !editing ? (
        <p className="text-xs text-muted-foreground">마감이 지났지만 제출할 수 있습니다. 늦은 제출로 표시됩니다.</p>
      ) : null}
      <div className="flex flex-wrap gap-2">
        <Button type="submit" disabled={Boolean(conflict) || disabled || !draft.canSubmit} pending={isPending} className="max-md:h-11">
          {isPending ? (editing ? "저장 중..." : "제출 중...") : editing ? "수정 저장" : "제출"}
        </Button>
        <Button type="button" variant="outline" onClick={onCancel} disabled={isPending} className="max-md:h-11">
          닫기
        </Button>
      </div>
      {showResult && state.error ? <p role="alert" className="text-ui text-destructive">{state.error}</p> : null}
      <DraftStatus
        {...draft}
        staleDropped={staleDropped || account.remoteCleared}
        account={{ state: account.state, at: account.stateAt }}
        onRestoreRecovery={draft.restoreRecovery}
        onDiscardRecovery={draft.discardRecovery}
        disabled={isPending}
      />
    </form>
  );
}

// ── 받은 과제 행 ─────────────────────────────────

function canSubmitTask(task: AssignmentTaskItem) {
  return task.submission ? !isSubmissionEditLocked(task.submission) : task.closedAt === null;
}

/** 열린 폼의 기준값·입력 칸은 고정하고, 행과 제출 가능 여부는 새 목록에서 읽는다. */
function editConflict(opened: AssignmentTaskItem, latest: AssignmentTaskItem, removed: boolean) {
  if (removed) return "목록에서 이 과제가 사라졌습니다.";
  if (!canSubmitTask(latest)) return latest.submission ? "피드백이 달려 제출을 고칠 수 없습니다." : "완료된 과제는 제출할 수 없습니다.";
  if (taskBasis(opened) !== taskBasis(latest)) return "과제가 바뀌었습니다. 닫았다가 다시 열어 주세요.";
  if (opened.submission?.id !== latest.submission?.id
    || (opened.submission && latest.submission && submissionBasis(opened.submission) !== submissionBasis(latest.submission))) {
    return "다른 곳에서 제출이 바뀌었습니다. 닫았다가 다시 열어 주세요.";
  }
  return null;
}

function TaskRow({
  task,
  actorId,
  opened,
  removed,
  highlighted,
  isPrimary,
  onToggle,
  onDone,
}: {
  task: AssignmentTaskItem;
  actorId: string;
  opened: AssignmentTaskItem | null;
  removed: boolean;
  /** 딥링크로 연 과제: 2px 먹색 테두리(움직임 줄이기에서는 전환 없이). */
  highlighted: boolean;
  /** 첫 번째 낼 과제만 주 버튼, 나머지 미제출 과제는 보조 키로 둔다. */
  isPrimary: boolean;
  onToggle: (task: AssignmentTaskItem | null) => void;
  onDone: () => Promise<void>;
}) {
  const submission = task.submission;
  const duePassed = useHasPassed(task.dueAt ? task.dueAt.getTime() : null);
  const closed = !submission && task.closedAt !== null;
  const status: AssignmentTaskStatus = submission
    ? getSubmissionReviewStatus(submission)
    : closed ? "closed" : duePassed ? "overdue" : "open";
  const late = submission ? isLateSubmission(task.dueAt, submission.submittedAt) : false;
  // Stann이 완료로 처리한 과제는 더 낼 수 없다(설명은 펼쳐 볼 수 있다).
  // 피드백이 달린 제출만 잠긴다(확인함은 고치면 다시 피드백 대기).
  const canEdit = !removed && canSubmitTask(task);
  const open = opened !== null;
  const formTask = opened && canSubmitTask(opened) && opened.submissionFormat !== "ANALYSIS" ? opened : null;
  // 과제 설명은 제출 폼을 열지 않았거나 피드백으로 잠겨도 펼쳐 볼 수 있다. 제출 폼을 열고 닫으면 함께 펼치고 접는다.
  const [brief, setBrief] = useState({ formOpen: open, open });
  if (brief.formOpen !== open) setBrief({ formOpen: open, open });
  const briefOpen = brief.open;
  const briefId = `task-brief-${task.id}`;
  const panelId = `task-panel-${task.id}`;
  const rowId = `task-row-${task.id}`;
  // 폼이 닫히면 초점이 body로 떨어지지 않게 그 줄의 다음 행동(제출 보기·제출 수정 등)으로 돌린다.
  const focusRowAction = () => {
    requestAnimationFrame(() => {
      document.getElementById(rowId)?.querySelector<HTMLElement>("[data-task-next]")?.focus();
    });
  };
  // 계정에 임시 저장한 글(제출 전 "작성 중", 제출 뒤 "고치는 중"). 고칠 수 없는 제출이면 보이지 않는다.
  const draftSavedAt = canEdit ? task.draftSavedAt ?? null : null;
  const meta = [
    formatAssignmentDue(task, new Date()),
    ASSIGNMENT_FORMAT_LABELS[task.submissionFormat],
    task.recurrenceId || task.occurrenceDate ? "정기" : null,
  ].filter(Boolean).join(" · ");

  const submissionLink = submission ? (
    <Link
      href={assignmentDetailHref(submission.id)}
      data-task-next=""
      className={cn("inline-flex h-11 items-center px-2 text-ui font-medium text-foreground hover:bg-plate-key focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring md:fine-hover:h-8", !canEdit && "-mr-2")}
    >
      {submission.feedbackCount > 0 ? "피드백 보기" : "제출 보기"} <span aria-hidden="true" className="ml-1">→</span>
    </Link>
  ) : null;

  return (
    <TaskItem
      id={rowId}
      highlighted={highlighted}
      title={(
        <>
          <span className={cn("line-clamp-2 break-words text-md font-medium md:text-body", closed && "text-muted-foreground")}>{task.title}</span>
          <span className="text-pretty text-xs text-muted-foreground">
            <StatusDot tone={TASK_STATUS_TONE[status]} label={ASSIGNMENT_TASK_STATUS_LABELS[status]} />
            {" · "}
            <span className="font-mono">{meta}</span>
            {late ? " · 늦은 제출" : ""}
            {draftSavedAt ? (
              <>
                {" · "}
                <span className="text-secondary-foreground">{submission ? "고치는 중" : "작성 중"}</span>{" "}
                <span className="font-mono">{formatKstMonthDayTime(draftSavedAt)}</span>
              </>
            ) : null}
          </span>
        </>
      )}
      secondary={task.descriptionHtml || (submission && canEdit) ? (
        <>
          {task.descriptionHtml ? (
            <TaskBriefToggle
              open={briefOpen}
              controls={briefId}
              title={task.title}
              onToggle={() => setBrief({ formOpen: open, open: !briefOpen })}
            />
          ) : null}
          {canEdit ? submissionLink : null}
        </>
      ) : null}
      primary={canEdit && task.submissionFormat === "ANALYSIS" ? (
        // 믹스셋 분석은 플레이어 옆에서 쓰는 전용 화면으로 간다(AnalysisWrite 보드).
        <Link
          href={analysisWriteHref(task.id)}
          className={buttonClassName({ variant: !isPrimary || submission ? "outline" : "default", className: "max-md:h-11" })}
        >
          {submission ? "분석 고치기" : draftSavedAt ? "이어 쓰기" : "분석 쓰기"}
        </Link>
      ) : canEdit ? (
        // 펼친 동안은 "접기"(outline)로 바꿔 폼 안의 주 버튼(제출·수정 저장)과 겹치지 않게 한다.
        <Button
          type="button"
          variant={!isPrimary || submission || open ? "outline" : "default"}
          className="max-md:h-11"
          aria-expanded={open}
          aria-controls={open ? panelId : undefined}
          data-task-next=""
          onClick={() => onToggle(open ? null : task)}
        >
          {open ? (
            <>
              <ChevronUp className="size-3.5" strokeWidth={1.8} aria-hidden="true" />
              접기
            </>
          ) : submission ? "제출 수정" : draftSavedAt ? "이어 쓰기" : "제출하기"}
        </Button>
      ) : submissionLink}
    >
      {task.descriptionHtml && briefOpen ? (
        <div id={briefId}>
          <RichTextContent html={task.descriptionHtml} className="max-w-[72ch] text-body text-secondary-foreground" />
        </div>
      ) : null}
      {formTask ? (
        <div id={panelId} className="flex flex-col gap-3">
          <div className="flex justify-end">
            <CopyLinkButton path={assignmentTaskHref(task.id)} title={task.title} />
          </div>
          <StudentViewLock>
            <TaskSubmitForm
              task={formTask}
              conflict={editConflict(formTask, task, removed)}
              actorId={actorId}
              duePassed={duePassed}
              onDone={async () => {
                onToggle(null);
                await onDone();
                focusRowAction();
              }}
              onCancel={() => {
                onToggle(null);
                focusRowAction();
              }}
            />
          </StudentViewLock>
        </div>
      ) : null}
    </TaskItem>
  );
}

// ── 자유 제출 목록 행 ────────────────────────────

function AssignmentRow({ assignment }: { assignment: StudentAssignmentSummary }) {
  const reviewStatus = getSubmissionReviewStatus(assignment);
  const waiting = reviewStatus === "submitted";
  const status = waiting
    ? getPortalStatus("feedbackWaiting").label
    : reviewStatus === "acknowledged" ? ASSIGNMENT_TASK_STATUS_LABELS.acknowledged : `피드백 ${assignment.feedbackCount}개`;
  const submittedAt = formatSubmittedAt(assignment.submittedAt);
  const source = [assignment.mediaUrl ? mediaSourceLabel(assignment.mediaUrl) : null, assignment.hasText ? "글" : null]
    .filter(Boolean).join(" · ") || "글";
  const Icon = assignment.mediaUrl ? Play : FileText;

  return (
    <li>
      <Link
        href={assignmentDetailHref(assignment.id)}
        className="flex min-h-16 items-center gap-3 px-3.5 py-2.5 text-foreground transition-colors duration-[var(--duration-fast)] [li:nth-child(even)>&]:bg-row press-row focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring motion-reduce:transition-none md:h-14 md:min-h-0 md:gap-3.5 md:py-0"
      >
        <span
          aria-hidden="true"
          className="flex size-10 shrink-0 items-center justify-center rounded-touch bg-muted text-secondary-foreground md:size-8 md:rounded-md"
        >
          <Icon className={cn("size-3.5", assignment.mediaUrl && "fill-current")} strokeWidth={1.6} />
        </span>
        <span className="flex min-w-0 flex-1 flex-col gap-0.5">
          <span className="truncate text-md font-medium md:text-body">{describeAssignmentSubmission(assignment)}</span>
          <span className="truncate text-xs text-muted-foreground">
            {source}
            <span className="md:hidden"> · <span className="font-mono">{submittedAt}</span></span>
          </span>
        </span>
        <span className="hidden w-[120px] shrink-0 font-mono text-xs text-muted-foreground md:block">{submittedAt}</span>
        <span className="inline-flex shrink-0 items-center gap-1.5 text-ui text-secondary-foreground md:w-[120px]">
          <span aria-hidden="true" className={cn("size-1.5 shrink-0", waiting ? "bg-item-qna" : "bg-foreground")} />
          {status}
        </span>
      </Link>
    </li>
  );
}

// ── 메인 컴포넌트 ─────────────────────────────────

export function AssignmentView({
  actorId,
  initialAssignments,
  initialTasks = EMPTY_TASKS,
  pageHeader = false,
  initialOpenTaskId = null,
}: AssignmentViewProps) {
  const refreshTab = useTabRefresh();
  const inputRef = useRef<HTMLInputElement>(null);
  // 늦게 도착한 제출 후 조회가 그 사이 받은 새 서버 목록을 덮지 않도록 조회를 시작한 목록과 연결한다.
  const [refreshed, setRefreshed] = useState<{
    initialAssignments: StudentAssignmentSummary[];
    initialTasks: AssignmentTaskItem[];
    assignments: StudentAssignmentSummary[];
    tasks: AssignmentTaskItem[];
  } | null>(null);
  const current = refreshed?.initialAssignments === initialAssignments && refreshed.initialTasks === initialTasks ? refreshed : null;
  const assignments = current?.assignments ?? initialAssignments;
  const tasks = current?.tasks ?? initialTasks;
  const [opened, setOpened] = useState(() => initialTasks.find((task) => task.id === initialOpenTaskId) ?? null);
  // 삭제된 과제도 사용자가 작성 중인 폼을 닫을 때까지 같은 key로 둔다. 요약 수에는 넣지 않는다.
  const missing = opened && canSubmitTask(opened) && opened.submissionFormat !== "ANALYSIS" && !tasks.some((task) => task.id === opened.id) ? opened : null;
  const rows = missing ? [...tasks, missing] : tasks;
  const [highlightTaskId, setHighlightTaskId] = useState<string | null>(initialOpenTaskId);
  // 감춰 둔 과제 보기에 새 링크가 오면 그 과제를 편다. 목록이 늦게 오면 과제를 찾았을 때 한 번만 소비한다.
  const [openedLink, setOpenedLink] = useState(initialOpenTaskId);
  const linkedTask = initialOpenTaskId ? tasks.find((task) => task.id === initialOpenTaskId) : null;
  if (openedLink !== initialOpenTaskId && (linkedTask || !initialOpenTaskId)) {
    setOpenedLink(initialOpenTaskId);
    if (linkedTask) {
      setOpened(linkedTask);
      setHighlightTaskId(linkedTask.id);
    }
  }

  // 딥링크 과제: 처음 한 번 그 행으로 스크롤하고 1.5초 뒤 테두리를 지운다.
  useEffect(() => {
    if (!initialOpenTaskId) return;
    const row = document.getElementById(`task-row-${initialOpenTaskId}`);
    const reduceMotion = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false;
    row?.scrollIntoView({ block: "center", behavior: reduceMotion ? "auto" : "smooth" });
    const timer = window.setTimeout(() => setHighlightTaskId(null), HIGHLIGHT_MS);
    return () => window.clearTimeout(timer);
  }, [initialOpenTaskId]);
  const [refreshError, setRefreshError] = useState(false);
  const [isRefreshing, setIsRefreshing] = useState(false);

  // "+ 만들기"의 자유 제출(캔버스 Simplify1216 ⑤): 제출 칸에 초점을 둔다. 과제 보기가 막 보이기 시작한 때라
  // 칸이 보일 때까지 잠시(최대 3초) 프레임마다 다시 본다.
  useEffect(() => {
    let frame = 0;
    const focusFreeSubmission = () => {
      const deadline = performance.now() + 3000;
      const attempt = () => {
        const input = inputRef.current;
        if (input && input.getClientRects().length > 0) {
          clearFreeSubmissionFocusRequest();
          input.focus({ preventScroll: true });
          const reduceMotion = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false;
          input.scrollIntoView({ block: "center", behavior: reduceMotion ? "auto" : "smooth" });
          return;
        }
        if (performance.now() < deadline) frame = requestAnimationFrame(attempt);
      };
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(attempt);
    };
    const unsubscribe = onFreeSubmissionFocusRequest(focusFreeSubmission);
    return () => {
      cancelAnimationFrame(frame);
      unsubscribe();
    };
  }, []);

  const refresh = useCallback(async () => {
    setIsRefreshing(true);
    try {
      const [data, fbMap, nextTasks] = await Promise.all([getMyAssignments(), getMyFeedbacksMap(), getMyAssignmentTasks()]);
      setRefreshed({ initialAssignments, initialTasks, assignments: toStudentAssignmentSummaries(data, fbMap), tasks: nextTasks });
      setRefreshError(false);
      refreshTab();
    } catch {
      setRefreshError(true);
    } finally {
      setIsRefreshing(false);
    }
  }, [initialAssignments, initialTasks, refreshTab]);

  const freeAssignments = assignments.filter((assignment) => assignment.taskId === null);
  const waitingCount = freeAssignments.filter((assignment) => !isSubmissionSettled(assignment)).length;
  const unsubmittedTaskCount = tasks.filter((task) => task.submission === null && task.closedAt === null).length;
  const primaryTaskId = tasks.find((task) => task.submission === null && task.closedAt === null)?.id ?? null;
  const summary = [
    tasks.length > 0 ? `받은 과제 ${tasks.length}개 · 미제출 ${unsubmittedTaskCount}개` : null,
    freeAssignments.length > 0 ? `자유 제출 ${freeAssignments.length}개 · ${getPortalStatus("feedbackWaiting").label} ${waitingCount}개` : null,
  ].filter(Boolean).join(" · ") || null;

  return (
    <AssignmentLayout pageHeader={pageHeader} summary={summary}>
      {refreshError && <div role="alert" className="flex flex-wrap items-center gap-3 bg-destructive-muted p-3 text-ui">
        <p>제출은 완료됐지만 목록을 새로 불러오지 못했습니다.</p>
        <Button type="button" variant="outline" onClick={refresh} pending={isRefreshing}>목록 다시 불러오기</Button>
      </div>}

      {rows.length > 0 ? (
        <ReceivedTasks>
          {rows.map((task) => (
              <TaskRow
                key={task.id}
                task={task}
                actorId={actorId}
                opened={opened?.id === task.id ? opened : null}
                removed={task === missing}
                highlighted={highlightTaskId === task.id}
                isPrimary={task.id === primaryTaskId}
                onToggle={setOpened}
                onDone={refresh}
              />
            ))}
        </ReceivedTasks>
      ) : (
        <ReceivedTasks empty="아직 배정된 과제가 없습니다." />
      )}

      <StudentViewLock>
        <FreeSubmissionForm actorId={actorId} idPrefix="assignment" inputRef={inputRef} onDone={refresh} />
      </StudentViewLock>

      {freeAssignments.length === 0 ? (
        tasks.length === 0 ? (
          <EmptyState
            title="자유 제출이 없습니다"
            description="위 칸에 YouTube·SoundCloud 링크나 연습 기록 글을 넣어 첫 제출을 해 보세요."
            icon={<FilePlay className="size-4.5" strokeWidth={1.6} aria-hidden="true" />}
            action={(
              <Button type="button" variant="outline" onClick={() => inputRef.current?.focus()}>
                제출 칸으로 이동
              </Button>
            )}
          />
        ) : null
      ) : (
        <section aria-labelledby="assignment-list-heading" className="flex flex-col">
          <SectionHeader title="자유 제출 내역" titleId="assignment-list-heading" action={<span className="text-muted-foreground">최신순</span>} />
          <ul className="rows-alt">
            {freeAssignments.map((assignment) => <AssignmentRow key={assignment.id} assignment={assignment} />)}
          </ul>
        </section>
      )}
    </AssignmentLayout>
  );
}
