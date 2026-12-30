/**
 * @file src/components/feedback/TimelineFeedback.tsx
 * @description 과제 피드백 UI 컴포넌트.
 * - 타임스탬프 클릭 시 VideoPlayer의 해당 시점으로 이동(구간 `01:20~01:45`은 시작 위치로)
 * - 재생 시점이 없는 피드백은 시점 피드백과 섞여 있을 때만 "전체 의견" 표시로 구분한다(글 제출·과제 전체에 대한 피드백)
 * - Admin: 피드백 작성 폼 노출(재생 시점은 비워 둘 수 있다), 남긴 피드백을 그 자리에서 고치기·삭제
 * - Student: 조회만 가능
 */
"use client";

import { NotifyStudentsOption, useNotifyStudents } from "@/components/push/NotifyStudentsOption";
import { cn } from "@/lib/utils";

import { useActionState, useEffect, useId, useRef, useState, useSyncExternalStore, useTransition } from "react";
import { Bookmark, Pencil, Trash2, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ConfirmPanel, useConfirmAction } from "@/components/ui/confirm-action";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { announce } from "@/components/ui/live-announcer";
import { formatTimestamp } from "@/lib/utils/format";
import { formatKstMonthDayTime } from "@/lib/kst-format";
import {
  createFeedback,
  deleteFeedback,
  type CreateFeedbackState,
} from "@/lib/actions/feedbacks";
import { DraftStatus } from "@/components/editor/DraftStatus";
import { createDocumentDraftKey } from "@/lib/form-draft";
import { useSeenBasis } from "@/lib/hooks/useSeenBasis";
import { SUBMISSION_BASIS_FIELD } from "@/lib/submission-basis";
import { useFormDraft } from "@/lib/hooks/useFormDraft";
import { useTabLocation, useTabSearchParams } from "@/components/app-shell/tabs/tab-location";
import { useBusyNavigationGuard } from "@/lib/hooks/useBusyNavigationGuard";
import { CREATION_OPERATION_FIELD, createCreationOperationId, parseCreationOperationId } from "@/lib/creation-operation";
import { useFeedbackMarks } from "./useFeedbackMarks";
import { FeedbackEditForm } from "./FeedbackEditForm";
import { FEEDBACK_CONTENT_MAX_LENGTH } from "@/lib/feedback-content";
import { describeTimeRange, formatTimeRange, splitTimeRange, TIME_RANGE_SEPARATOR } from "@/lib/time-range";

export interface FeedbackItem {
  id: string;
  /** 없으면 과제 전체에 대한 피드백 */
  timeMarker: number | null;
  /** 있으면 시작~끝 구간 피드백. 없으면(빈 값 포함) 시점 하나다. */
  timeMarkerEnd?: number | null;
  content: string;
  createdAt: Date | null;
  /** 관리자가 고친 시각. 없으면 처음 남긴 그대로다. */
  updatedAt?: Date | null;
}

interface TimelineFeedbackProps {
  assignmentId: string;
  /** 지금 화면에 보이는 제출의 기준값. 쓰는 사이 학생이 제출을 고치면 피드백이 새 제출에 붙지 않게 함께 보낸다. */
  submissionBasis?: string;
  actorId: string;
  feedbackList: FeedbackItem[];
  isAdmin: boolean;
  /** 원본 시점 링크를 지원하는 경우에만 제공처를 표시한다. */
  originalSource?: string;
  /** VideoPlayer의 특정 시점 이동 콜백 */
  onSeek?: (seconds: number) => void;
  onRefresh?: () => void | Promise<void>;
  /** 관리자 작성 폼이 현재 재생 위치로 시점을 채울 때 사용한다. */
  readPlaybackPosition?: () => Promise<number | null>;
  /** 재생할 링크가 없는 글 제출이면 false: 시점 입력을 숨기고 전체 피드백만 남긴다. */
  allowTimeMarker?: boolean;
  /**
   * overall: 믹스셋 분석 상세의 "전체 피드백". 시점 피드백은 시점 메모 줄에서 쓰므로
   * 여기서는 시점 없이 한 줄 입력과 추가 버튼만 둔다(AnalysisDetail 보드).
   */
  variant?: "timeline" | "overall";
}

/** 시점 하나(분:초·초)를 초로 읽는다. 서버(createFeedback)와 같은 형식만 받는다. */
function parseSeconds(value: string): number | null {
  const trimmed = value.trim();
  const minutesAndSeconds = /^(\d+):([0-5]\d)$/u.exec(trimmed);
  if (minutesAndSeconds) return Number(minutesAndSeconds[1]) * 60 + Number(minutesAndSeconds[2]);
  return /^\d+$/u.test(trimmed) ? Number(trimmed) : null;
}

/** 폼의 시점 글자에서 시작(초)을 읽는다. 구간이면 끝도 읽고, 형식이 틀리면 null. */
function parseMarker(value: string): { start: number; end: number | null } | null {
  const parts = splitTimeRange(value.trim());
  if (!parts) return null;
  const start = parseSeconds(parts.start);
  if (start === null) return null;
  if (parts.end === null) return { start, end: null };
  const end = parseSeconds(parts.end);
  return end === null ? null : { start, end };
}

function feedbackLabel(fb: FeedbackItem): string {
  return fb.timeMarker === null ? "전체" : formatTimeRange(fb.timeMarker, fb.timeMarkerEnd ?? null, formatTimestamp);
}

// ─── 관리자 피드백 작성 폼 ────────────────────────

/** 시점 칸 옆 "현재 위치"·"여기까지" 키. 시점 칸과 같은 높이(좁은 화면 44px)로 한 줄에 놓는다. */
const POSITION_KEY_CLASS =
  "inline-flex h-11 shrink-0 items-center whitespace-nowrap bg-plate-key px-3 text-xs text-foreground hover:bg-plate-key-hi focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50 md:h-9 md:px-2.5 touch:min-h-11";

/** 찍어 두기 단축키(Alt/Option+M). 입력 칸에서도 듣던 위치를 바로 남긴다. */
const MARK_SHORTCUT_CODE = "KeyM";

/** 내용 칸의 추가 단축키 표시. 서버와 첫 렌더는 Ctrl, Apple 기기는 ⌘로 바꾼다. */
const subscribeNothing = () => () => {};
function useSubmitShortcutLabel(): string {
  return useSyncExternalStore(
    subscribeNothing,
    () => (/Mac|iPhone|iPad|iPod/u.test(navigator.platform || navigator.userAgent) ? "⌘Enter" : "Ctrl+Enter"),
    () => "Ctrl+Enter",
  );
}

function FeedbackForm({
  assignmentId,
  submissionBasis,
  actorId,
  onSuccess,
  onSeek,
  readPlaybackPosition,
  allowTimeMarker,
  overall,
}: {
  assignmentId: string;
  submissionBasis?: string;
  actorId: string;
  onSuccess: () => Promise<void>;
  onSeek?: (seconds: number) => void;
  readPlaybackPosition?: () => Promise<number | null>;
  allowTimeMarker: boolean;
  overall: boolean;
}) {
  const formId = useId();
  const formRef = useRef<HTMLFormElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const timeRef = useRef<HTMLInputElement>(null);
  const currentWork = useTabLocation()?.isCurrent;
  const fromWork = useTabSearchParams()?.get("from") === "work";
  const submitShortcut = useSubmitShortcutLabel();
  const focusFeedback = (trigger: HTMLButtonElement) => {
    requestAnimationFrame(() => {
      const field = inputRef.current;
      if (!field || field.closest("[hidden], [inert]")) return;
      if (!currentWork || currentWork() || field.ownerDocument.activeElement === trigger) field.focus();
    });
  };
  const timeId = `${formId}-time`;
  const contentId = `${formId}-content`;
  const timeHelpId = `${formId}-time-help`;
  const errorId = `${formId}-error`;
  const [timeMarker, setTimeMarker] = useState("");
  const [positionError, setPositionError] = useState<string | null>(null);
  const [readingPosition, setReadingPosition] = useState(false);
  const [content, setContent] = useState("");
  // 재생 위치를 기다리는(await) 동안 쓴 글자를 옛 값으로 덮어 보관하지 않도록 마지막 값을 따로 본다.
  const latestRef = useRef({ timeMarker, content });
  useEffect(() => {
    latestRef.current = { timeMarker, content };
  });
  const [operationId, setOperationId] = useState("");
  const [showResult, setShowResult] = useState(false);
  const marks = useFeedbackMarks(actorId, assignmentId);
  const [markNotice, setMarkNotice] = useState<string | null>(null);
  const draft = useFormDraft<{ timeMarker: string; content: string; operationId?: string }>(
    createDocumentDraftKey("assignment-feedback", actorId, assignmentId),
    (saved) => {
      setTimeMarker(typeof saved.timeMarker === "string" ? saved.timeMarker : "");
      setContent(typeof saved.content === "string" ? saved.content : "");
      setOperationId(parseCreationOperationId(saved.operationId) ?? createCreationOperationId());
      setShowResult(false);
    },
    { onReset: () => { setTimeMarker(""); setContent(""); setOperationId(createCreationOperationId()); setShowResult(false); } },
  );
  const seen = useSeenBasis(submissionBasis, timeMarker !== "" || content !== "");
  const push = useNotifyStudents();
  const [state, action, isPending] = useActionState<
    CreateFeedbackState,
    FormData
  >(async (previous, data) => {
    if (seen.basis) data.set(SUBMISSION_BASIS_FIELD, seen.basis);
    let result: CreateFeedbackState;
    try {
      result = await createFeedback(assignmentId, previous, data);
    } catch {
      return { error: "저장 결과를 확인하지 못했습니다. 피드백 목록을 확인한 뒤 다시 시도해 주세요." };
    }
    if (result.success) {
      push.reset();
      const submittedData = { timeMarker: String(data.get("timeMarker") ?? ""), content: String(data.get("content") ?? "") };
      // 찍어 둔 시점으로 쓴 피드백이면 그 시점을 목록에서 뺀다.
      const submittedMarker = parseMarker(submittedData.timeMarker);
      if (submittedMarker !== null) marks.remove(submittedMarker.start);
      draft.clear({ reason: "submitted", submittedData: {
        ...submittedData,
        operationId: String(data.get(CREATION_OPERATION_FIELD) ?? ""),
      }, submittedAliases: [submittedData] });
      setTimeMarker("");
      setContent("");
      setOperationId(createCreationOperationId());
      announce("피드백을 추가했습니다.");
      await onSuccess();
    }
    if (result.changed) seen.followLatest();
    return result;
  }, {});
  useBusyNavigationGuard(isPending);

  // 업무함 "피드백 쓰기"로 들어오면 초안을 불러온 뒤 한 번 입력 칸(믹스셋은 재생 시점)에 초점을 둔다.
  // 다른 입력에 이미 초점이 있거나 이 작업 탭이 지금 화면이 아니면 건드리지 않는다.
  const workFocusDone = useRef(false);
  useEffect(() => {
    if (!fromWork || !draft.loaded || workFocusDone.current) return;
    workFocusDone.current = true;
    const frame = requestAnimationFrame(() => {
      const field = timeRef.current ?? inputRef.current;
      if (!field || field.closest("[hidden], [inert]") || (currentWork && !currentWork())) return;
      const active = field.ownerDocument.activeElement;
      if (active instanceof HTMLElement && active.matches("input, textarea, select, [contenteditable='true']")) return;
      field.focus();
    });
    return () => cancelAnimationFrame(frame);
  }, [currentWork, draft.loaded, fromWork]);

  const saveDraft = (next: { timeMarker: string; content: string }) => {
    const nextOperationId = createCreationOperationId();
    setOperationId(nextOperationId);
    setShowResult(false);
    if (next.timeMarker || next.content) draft.save({ ...next, operationId: nextOperationId });
    else draft.clear();
  };

  // 듣다가 멈춘 위치를 직접 옮겨 적지 않도록 현재 재생 위치로 시점을 채운다.
  const fillCurrentPosition = async (trigger: HTMLButtonElement) => {
    if (!readPlaybackPosition) return;
    setPositionError(null);
    setReadingPosition(true);
    try {
      const seconds = await readPlaybackPosition();
      if (seconds === null) {
        setPositionError("재생 위치를 읽지 못했습니다. 플레이어를 재생한 뒤 다시 시도해 주세요.");
        return;
      }
      // 기다리는 사이 시점을 직접 고쳤으면 그 값을 둔다.
      if (latestRef.current.timeMarker !== timeMarker) return;
      const marker = formatTimestamp(Math.floor(seconds));
      setTimeMarker(marker);
      saveDraft({ timeMarker: marker, content: latestRef.current.content });
      focusFeedback(trigger);
    } catch {
      setPositionError("재생 위치를 읽지 못했습니다. 시점을 직접 입력해 주세요.");
    } finally {
      setReadingPosition(false);
    }
  };

  // 시작을 채운 뒤 더 듣다가 누르면 지금 위치를 구간 끝으로 붙인다.
  const rangeStart = (() => {
    const marker = parseMarker(timeMarker);
    return marker && marker.end === null ? marker.start : null;
  })();
  const fillRangeEnd = async (trigger: HTMLButtonElement) => {
    if (!readPlaybackPosition || rangeStart === null) return;
    setPositionError(null);
    setReadingPosition(true);
    try {
      const seconds = await readPlaybackPosition();
      if (seconds === null) {
        setPositionError("재생 위치를 읽지 못했습니다. 플레이어를 재생한 뒤 다시 시도해 주세요.");
        return;
      }
      if (latestRef.current.timeMarker !== timeMarker) return;
      const end = Math.floor(seconds);
      if (end <= rangeStart) {
        setPositionError("끝 위치는 시작보다 뒤여야 합니다. 조금 더 들은 뒤 눌러 주세요.");
        return;
      }
      const marker = `${formatTimestamp(rangeStart)}${TIME_RANGE_SEPARATOR}${formatTimestamp(end)}`;
      setTimeMarker(marker);
      saveDraft({ timeMarker: marker, content: latestRef.current.content });
      focusFeedback(trigger);
    } catch {
      setPositionError("재생 위치를 읽지 못했습니다. 끝 시점을 직접 입력해 주세요.");
    } finally {
      setReadingPosition(false);
    }
  };

  // 들으면서 위치만 남겨 두고 내용은 나중에 쓴다.
  const markCurrentPosition = async () => {
    if (!readPlaybackPosition) return;
    setMarkNotice(null);
    try {
      const seconds = await readPlaybackPosition();
      if (seconds === null) {
        setMarkNotice("재생 위치를 읽지 못했습니다. 플레이어를 재생한 뒤 다시 시도해 주세요.");
        return;
      }
      const marked = Math.floor(seconds);
      marks.add(marked);
      setMarkNotice(`${formatTimestamp(marked)}을 찍어 두었습니다.`);
    } catch {
      setMarkNotice("재생 위치를 읽지 못했습니다.");
    }
  };
  const markRef = useRef(markCurrentPosition);
  useEffect(() => {
    markRef.current = markCurrentPosition;
  });
  const canMark = allowTimeMarker && Boolean(readPlaybackPosition);
  useEffect(() => {
    if (!canMark) return;
    const handle = (event: KeyboardEvent) => {
      if (!event.altKey || event.metaKey || event.ctrlKey || event.shiftKey || event.isComposing) return;
      if (event.code !== MARK_SHORTCUT_CODE) return;
      event.preventDefault();
      void markRef.current();
    };
    window.addEventListener("keydown", handle);
    return () => window.removeEventListener("keydown", handle);
  }, [canMark]);

  const pickMark = (seconds: number, trigger: HTMLButtonElement) => {
    const marker = formatTimestamp(seconds);
    setTimeMarker(marker);
    saveDraft({ timeMarker: marker, content });
    onSeek?.(seconds);
    focusFeedback(trigger);
  };

  return (
    <form
      ref={formRef}
      action={action}
      className={overall ? "@container flex flex-col gap-3" : "@container flex flex-col gap-3 bg-panel p-3.5"}
      onBlur={draft.flush}
      onSubmit={(event) => {
        if (!draft.loaded || !draft.canSubmit || isPending || !operationId) {
          event.preventDefault();
          return;
        }
        draft.save({ timeMarker, content, operationId });
        draft.flush();
        setShowResult(true);
      }}
    >
      <input type="hidden" name={CREATION_OPERATION_FIELD} value={operationId} />
      {overall ? null : (
        <p className="text-ui font-semibold tracking-[0.02em] text-foreground">
          새 피드백 추가
        </p>
      )}
      {/* 좁은 열(오른쪽 열·휴대폰)은 시점 칸과 "현재 위치"를 한 줄에, 내용은 그 아래 전체 폭에 둔다.
          열이 넓으면(42rem 이상) 시점을 왼쪽, 내용을 오른쪽에 나란히 둔다. 기준은 화면 폭이 아니라 이 폼의 폭이다. */}
      <div className={allowTimeMarker ? "grid gap-3 @2xl:grid-cols-[auto_minmax(0,1fr)] @2xl:items-start" : "grid gap-3"}>
        {allowTimeMarker ? <div className="flex flex-col gap-1.5">
          <label htmlFor={timeId} className="whitespace-nowrap text-xs text-muted-foreground">
            재생 시점 (선택)
          </label>
          <div className="flex items-center gap-2">
            <Input
              id={timeId}
              ref={timeRef}
              name="timeMarker"
              type="text"
              placeholder="MM:SS"
              autoComplete="off"
              spellCheck={false}
              value={timeMarker}
              onChange={(event) => {
                setTimeMarker(event.target.value);
                // 위치 읽기 안내는 직접 고친 값에는 더 이상 맞지 않는다.
                setPositionError(null);
                saveDraft({ timeMarker: event.target.value, content });
              }}
              className="w-36 font-mono"
              pattern="\s*[0-9]+(:[0-5][0-9])?(\s*(~|-)\s*[0-9]+(:[0-5][0-9])?)?\s*"
              title="예: 01:30 (분:초), 구간은 01:30~02:10. 비우면 전체 피드백"
              disabled={!draft.loaded || isPending}
              aria-describedby={showResult && state.error ? `${errorId} ${timeHelpId}` : timeHelpId}
            />
            {readPlaybackPosition ? (
              <>
                <button
                  type="button"
                  onClick={(event) => void fillCurrentPosition(event.currentTarget)}
                  disabled={!draft.loaded || isPending || readingPosition}
                  className={POSITION_KEY_CLASS}
                >
                  현재 위치
                </button>
                {rangeStart !== null ? (
                  <button
                    type="button"
                    onClick={(event) => void fillRangeEnd(event.currentTarget)}
                    disabled={!draft.loaded || isPending || readingPosition}
                    aria-label={`${formatTimestamp(rangeStart)}부터 지금 위치까지 구간으로`}
                    className={POSITION_KEY_CLASS}
                  >
                    여기까지
                  </button>
                ) : null}
              </>
            ) : null}
          </div>
        </div> : <input type="hidden" name="timeMarker" value="" />}
        <div className="flex min-w-0 flex-col gap-1.5">
          <label htmlFor={contentId} className={overall ? "sr-only" : "text-xs text-muted-foreground"}>
            {overall ? "과제 전체에 남길 피드백" : "피드백 내용"}
          </label>
          <Textarea
            id={contentId}
            ref={inputRef}
            name="content"
            autoResize={{ minRows: 2, maxRows: 6 }}
            maxLength={FEEDBACK_CONTENT_MAX_LENGTH}
            placeholder={overall ? "과제 전체에 남길 피드백" : "구체적인 수정 지점을 입력하세요"}
            value={content}
            onChange={(event) => {
              setContent(event.target.value);
              saveDraft({ timeMarker, content: event.target.value });
            }}
            // Enter는 줄바꿈, ⌘/Ctrl+Enter는 추가(글이 긴 다른 칸과 같은 관례).
            onKeyDown={(event) => {
              if (event.key !== "Enter" || !(event.metaKey || event.ctrlKey) || event.nativeEvent.isComposing) return;
              event.preventDefault();
              formRef.current?.requestSubmit();
            }}
            aria-keyshortcuts="Meta+Enter Control+Enter"
            required
            disabled={!draft.loaded || isPending}
            aria-describedby={showResult && state.error ? errorId : undefined}
          />
        </div>
      </div>
      <div className="flex flex-wrap items-center justify-end gap-3">
        <NotifyStudentsOption choice={push} disabled={isPending} />
        <span aria-hidden="true" className="hidden font-mono text-xs text-muted-foreground md:inline">
          <kbd className="font-mono">{submitShortcut}</kbd> 추가
        </span>
        <Button type="submit" size="touch" disabled={!draft.loaded || !draft.canSubmit || isPending || !operationId} className="md:h-9 md:rounded-md md:text-ui">
          {isPending ? "추가 중..." : "추가"}
        </Button>
      </div>
      {canMark ? (
        <div className="flex flex-col gap-2">
          <div className="flex flex-wrap items-center gap-2">
            <Button type="button" variant="outline" size="sm" onClick={markCurrentPosition} disabled={isPending} aria-keyshortcuts="Alt+M">
              <Bookmark className="size-3.5" strokeWidth={1.8} aria-hidden="true" />
              시점 찍어 두기
            </Button>
            <span className="text-xs text-muted-foreground">⌥M · 들으면서 위치만 남기고 내용은 나중에 씁니다</span>
          </div>
          {marks.marks.length > 0 ? (
            <ul aria-label="찍어 둔 시점" className="flex flex-wrap gap-1.5">
              {marks.marks.map((seconds) => (
                <li key={seconds} className="inline-flex items-center rounded-sm bg-accent text-accent-foreground">
                  <button
                    type="button"
                    onClick={(event) => pickMark(seconds, event.currentTarget)}
                    aria-label={`${formatTimestamp(seconds)} 시점으로 피드백 쓰기`}
                    className="inline-flex h-8 items-center px-2 font-mono touch:min-h-11 text-xs font-medium focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    {formatTimestamp(seconds)}
                  </button>
                  <button
                    type="button"
                    onClick={() => marks.remove(seconds)}
                    aria-label={`${formatTimestamp(seconds)} 찍어 둔 시점 지우기`}
                    className="inline-flex size-11 items-center justify-center rounded-sm hover:bg-plate-key fine-hover:size-8 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    <X className="size-3" strokeWidth={1.8} aria-hidden="true" />
                  </button>
                </li>
              ))}
            </ul>
          ) : null}
          {markNotice ? <p role="status" className="text-xs text-muted-foreground">{markNotice}</p> : null}
        </div>
      ) : null}
      {overall ? null : (
        <p id={timeHelpId} className="text-xs text-muted-foreground">
          {allowTimeMarker ? "재생 시점을 비우면 과제 전체에 대한 피드백으로 남습니다. 01:20~01:45처럼 구간도 적을 수 있습니다." : "글 제출에는 전체 피드백으로 남깁니다."}
        </p>
      )}
      {positionError ? <p role="alert" className="text-xs text-destructive">{positionError}</p> : null}
      {showResult && state.error && <p id={errorId} role="alert" className="text-xs text-destructive">{state.error}</p>}
      {showResult && state.success && <p role="status" className="text-xs text-success">피드백을 추가했습니다.</p>}
      <DraftStatus {...draft} onRestoreRecovery={draft.restoreRecovery} onDiscardRecovery={draft.discardRecovery} disabled={isPending} />
    </form>
  );
}

// ─── 메인 컴포넌트 ────────────────────────────────

export function TimelineFeedback({
  assignmentId,
  submissionBasis,
  actorId,
  feedbackList,
  isAdmin,
  onSeek,
  originalSource,
  onRefresh,
  readPlaybackPosition,
  allowTimeMarker = true,
  variant = "timeline",
}: TimelineFeedbackProps) {
  const overall = variant === "overall";
  const [isPending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [refreshError, setRefreshError] = useState(false);
  const headingId = useId();
  // 시점 피드백이 하나도 없으면 "전체 의견" 표시는 구분할 것이 없어 숨긴다.
  const hasTimedFeedback = feedbackList.some((fb) => fb.timeMarker !== null);

  const refreshAfterChange = async () => {
    try {
      await onRefresh?.();
      setRefreshError(false);
    } catch {
      setRefreshError(true);
    }
  };

  const deleteConfirm = useConfirmAction<string>();
  const [editingId, setEditingId] = useState<string | null>(null);
  const editTriggers = useRef(new Map<string, HTMLButtonElement>());
  const closeEdit = (feedbackId: string) => {
    setEditingId(null);
    requestAnimationFrame(() => editTriggers.current.get(feedbackId)?.focus());
  };

  const handleDelete = (feedbackId: string) => {
    setError(null);
    startTransition(async () => {
      try {
        await deleteFeedback(feedbackId, assignmentId);
        await refreshAfterChange();
      } catch {
        setError("피드백을 삭제하지 못했습니다. 다시 시도해 주세요.");
      }
    });
  };

  return (
    <section aria-labelledby={headingId} className="flex flex-col">
      {error && <p role="alert" className="mb-3 text-ui text-destructive">{error}</p>}
      {refreshError && <div role="alert" className="mb-3 flex flex-col items-start gap-2 text-ui">
        <p>변경은 저장됐지만 피드백 목록을 새로 불러오지 못했습니다.</p>
        <Button type="button" variant="outline" onClick={() => startTransition(refreshAfterChange)} pending={isPending}>목록 다시 불러오기</Button>
      </div>}
      <div className="band flex-wrap justify-between gap-2">
        <h2 id={headingId} className="text-ui font-semibold tracking-[0.02em] text-foreground">
          {overall ? "전체 피드백" : "Stann의 피드백"}{" "}
          <span className="font-mono font-normal text-muted-foreground">{feedbackList.length}</span>
        </h2>
        {hasTimedFeedback ? (
          <span className={cn("label-ko text-muted-foreground", onSeek && !originalSource && "md:hidden")}>
            {originalSource ? `시점을 누르면 ${originalSource}에서 열립니다.` : onSeek ? "누르면 그 위치부터 재생" : "지금은 시점으로 이동할 수 없습니다."}
          </span>
        ) : null}
      </div>

      {/* 피드백 목록 */}
      {feedbackList.length === 0 ? (
        overall ? null : <p className="px-3.5 py-6 text-body text-muted-foreground">아직 피드백이 없습니다.</p>
      ) : (
        <ul className="rows-alt">
          {feedbackList.map((fb) => (
            <li key={fb.id} className="group flex flex-col gap-3 px-3.5 py-3.5">
              {isAdmin && editingId === fb.id ? (
                <FeedbackEditForm
                  actorId={actorId}
                  feedback={fb}
                  allowTimeMarker={allowTimeMarker && !overall}
                  onCancel={() => closeEdit(fb.id)}
                  onSaved={() => {
                    closeEdit(fb.id);
                    startTransition(refreshAfterChange);
                  }}
                />
              ) : (
              <div className="flex items-start gap-3">
                {/* 타임스탬프: 누르면 그 위치부터 재생. 좁은 화면은 위아래로 터치 영역을 넓힌다.
                    시점이 없는 전체 피드백은 시점 피드백과 섞여 있을 때만 누를 수 없는 "전체 의견" 표시로 둔다. */}
                {fb.timeMarker === null ? (
                  hasTimedFeedback ? (
                    <span className="inline-flex h-6 shrink-0 items-center rounded-sm bg-muted px-2 text-xs font-medium text-secondary-foreground">
                      전체 의견
                    </span>
                  ) : null
                ) : (
                  <button
                    type="button"
                    onClick={() => { if (fb.timeMarker !== null) onSeek?.(fb.timeMarker); }}
                    disabled={!onSeek}
                    aria-label={`${describeTimeRange(fb.timeMarker, fb.timeMarkerEnd ?? null, formatTimestamp)} ${originalSource ? `위치를 ${originalSource}에서 열기` : "위치로 이동"}`}
                    className="relative inline-flex h-6 shrink-0 items-center rounded-sm bg-accent px-2 font-mono text-xs font-medium text-accent-foreground transition-colors duration-[var(--duration-fast)] after:absolute after:inset-x-0 after:-inset-y-2.5 after:content-[''] hover:bg-plate-key-hi focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring motion-reduce:transition-none touch:min-h-11 touch:min-w-11 touch:after:hidden disabled:bg-muted disabled:text-muted-foreground md:after:hidden"
                  >
                    {formatTimeRange(fb.timeMarker, fb.timeMarkerEnd ?? null, formatTimestamp)}
                  </button>
                )}

                <p className="min-w-0 flex-1 break-words text-md leading-6 md:text-body">
                  {fb.content}
                  {fb.updatedAt ? (
                    <span className="ml-2 whitespace-nowrap text-xs text-muted-foreground">
                      수정됨<span className="sr-only"> {formatKstMonthDayTime(new Date(fb.updatedAt))}</span>
                    </span>
                  ) : null}
                </p>

                {/* 고치기·삭제 버튼 (Admin only) */}
                {isAdmin && (
                  <Button
                    ref={(node) => {
                      if (node) editTriggers.current.set(fb.id, node);
                      else editTriggers.current.delete(fb.id);
                    }}
                    variant="ghost"
                    size="icon"
                    onClick={() => {
                      if (deleteConfirm.isOpen) deleteConfirm.close();
                      setEditingId(fb.id);
                    }}
                    disabled={isPending}
                    aria-label={`${feedbackLabel(fb)} 피드백 고치기`}
                    className="-my-1 shrink-0 opacity-100 transition-opacity size-11 md:fine-hover:size-8 md:fine-hover:opacity-0 group-hover:opacity-100 group-focus-within:opacity-100 focus:opacity-100"
                  >
                    <Pencil className="size-3.5" strokeWidth={1.6} aria-hidden="true" />
                  </Button>
                )}
                {isAdmin && (
                  <Button
                    variant="ghost"
                    size="icon"
                    onClick={(event) => deleteConfirm.request(event.currentTarget, fb.id)}
                    disabled={isPending}
                    aria-expanded={deleteConfirm.value === fb.id}
                    aria-label={`${feedbackLabel(fb)} 피드백 삭제`}
                    className="-my-1 shrink-0 text-destructive opacity-100 transition-opacity hover:bg-destructive-muted hover:text-destructive size-11 md:fine-hover:size-8 md:fine-hover:opacity-0 group-hover:opacity-100 group-focus-within:opacity-100 focus:opacity-100 aria-expanded:opacity-100"
                  >
                    <Trash2 className="size-3.5" strokeWidth={1.6} aria-hidden="true" />
                  </Button>
                )}
              </div>
              )}
              {isAdmin && deleteConfirm.value === fb.id ? (
                <ConfirmPanel
                  confirm={deleteConfirm}
                  message={`${feedbackLabel(fb)} 피드백을 삭제할까요? 학생 화면에서도 사라지며 되돌릴 수 없습니다.`}
                  confirmLabel="피드백 삭제 확인"
                  pendingLabel="삭제 중..."
                  pending={isPending}
                  onConfirm={() => handleDelete(fb.id)}
                />
              ) : null}
            </li>
          ))}
        </ul>
      )}

      {/* 관리자 피드백 작성 폼 */}
      {isAdmin && (
        <div className={overall ? "mt-2.5" : "mt-6"}>
          <FeedbackForm
            key={`${actorId}:${assignmentId}`}
            assignmentId={assignmentId}
            submissionBasis={submissionBasis}
            actorId={actorId}
            onSuccess={refreshAfterChange}
            onSeek={originalSource ? undefined : onSeek}
            readPlaybackPosition={allowTimeMarker && !overall ? readPlaybackPosition : undefined}
            allowTimeMarker={allowTimeMarker && !overall}
            overall={overall}
          />
        </div>
      )}
    </section>
  );
}
