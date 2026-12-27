/**
 * @file src/components/student-portal/FreeSubmissionForm.tsx
 * @description 자유 제출(관리자 과제 없이 내는 제출) 생성·수정 공용 폼.
 * 링크(선택)와 글(선택) 두 칸이며 하나 이상이 필요하다. 쓰는 중인 값은 이 기기에 초안으로 남긴다.
 * 생성은 과제 화면, 수정은 피드백 전 본인 제출의 상세 화면에서 쓴다.
 */
"use client";

import { useActionState, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input, FIELD_SURFACE_CLASS } from "@/components/ui/input";
import { DraftStatus } from "@/components/editor/DraftStatus";
import {
  submitAssignment,
  updateMyFreeSubmission,
  type SubmitAssignmentState,
} from "@/lib/actions/assignments";
import {
  ASSIGNMENT_TEXT_MAX_LENGTH,
  ASSIGNMENT_TEXT_MAX_LENGTH_LABEL,
  FREE_SUBMISSION_EMPTY_ERROR,
  htmlToPlainText,
} from "@/lib/assignment-submission";
import { CREATION_OPERATION_FIELD, createCreationOperationId, parseCreationOperationId } from "@/lib/creation-operation";
import { createDocumentDraftKey } from "@/lib/form-draft";
import { useFormDraft } from "@/lib/hooks/useFormDraft";
import { useAccountDraftSync } from "@/lib/hooks/useAccountDraftSync";
import { freeSubmissionDraftKey } from "@/lib/assignment-drafts";
import { AccountDraftNotice, draftPreviewText } from "@/components/student-portal/AccountDraftNotice";
import { useBusyNavigationGuard } from "@/lib/hooks/useBusyNavigationGuard";
import { useSeenBasis } from "@/lib/hooks/useSeenBasis";
import { SUBMISSION_BASIS_FIELD } from "@/lib/submission-basis";
import { useStaleDraftDrop } from "@/lib/hooks/useStaleDraftDrop";
import { cn } from "@/lib/utils";
import { keepEnterFromSubmitting } from "@/components/community/empty-title-enter";

type FreeSubmissionDraft = { mediaUrl: string; text: string };
/** 초안에는 새 제출의 작업 ID도 함께 둔다(탭을 닫았다 열어 다시 내도 같은 제출로 처리된다). */
type StoredFreeSubmissionDraft = FreeSubmissionDraft & { operationId?: string };

const TEXTAREA_CLASS = cn(FIELD_SURFACE_CLASS, "min-h-32 w-full resize-y rounded-touch px-3 py-2 text-base leading-6 md:rounded-md md:fine-hover:text-body");

interface FreeSubmissionFormProps {
  /** 지금 학생(작성자) ID. 초안을 계정별로 격리한다. */
  actorId: string;
  /**
   * 고칠 제출. 없으면 새 제출을 만든다.
   * `savedAt`(마지막 저장 시각)을 주면 그보다 오래된 이 기기 초안은 열 때 지운다.
   * `basis`(서버가 읽은 제출 기준값)를 주면 그 사이 다른 곳에서 바뀐 제출을 덮지 않는다.
   */
  submission?: { id: string; mediaUrl: string | null; textHtml: string | null; savedAt?: Date | null; basis?: string } | null;
  /** 입력 id 접두어(라벨·도움말 연결용). */
  idPrefix: string;
  /** 새 제출 폼의 링크 칸(빈 상태에서 이 칸으로 이동한다). */
  inputRef?: React.RefObject<HTMLInputElement | null>;
  onDone: () => Promise<void> | void;
  /** 수정 폼의 닫기. */
  onCancel?: () => void;
  className?: string;
}

export function FreeSubmissionForm({
  actorId,
  submission = null,
  idPrefix,
  inputRef,
  onDone,
  onCancel,
  className,
}: FreeSubmissionFormProps) {
  const fallbackRef = useRef<HTMLInputElement>(null);
  const linkRef = inputRef ?? fallbackRef;
  const editing = submission !== null;
  const initial: FreeSubmissionDraft = {
    mediaUrl: submission?.mediaUrl ?? "",
    text: htmlToPlainText(submission?.textHtml),
  };
  const [mediaUrl, setMediaUrl] = useState(initial.mediaUrl);
  const [text, setText] = useState(initial.text);
  const [showResult, setShowResult] = useState(false);
  const [emptyError, setEmptyError] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  // 새 제출의 작업 ID. 내용을 고칠 때마다 새로 만들고, 같은 내용을 다시 보내면 그대로라 서버가 한 번만 저장한다.
  const [operationId, setOperationId] = useState("");
  const applyDraft = (saved: StoredFreeSubmissionDraft) => {
    setMediaUrl(typeof saved.mediaUrl === "string" ? saved.mediaUrl : initial.mediaUrl);
    setText(typeof saved.text === "string" ? saved.text : initial.text);
    setEmptyError(false);
    setOperationId(parseCreationOperationId(saved.operationId) ?? createCreationOperationId());
    setShowResult(false);
  };
  const resetForm = () => { setMediaUrl(initial.mediaUrl); setText(initial.text); setOperationId(createCreationOperationId()); setShowResult(false); };
  const draftKey = freeSubmissionDraftKey(submission?.id ?? null);
  const draft = useFormDraft<StoredFreeSubmissionDraft>(
    createDocumentDraftKey("assignment-feedback", actorId, draftKey),
    applyDraft,
    { onReset: resetForm },
  );
  const { staleDropped, dismissStaleNotice } = useStaleDraftDrop(draft, submission?.savedAt, () => {
    setMediaUrl(initial.mediaUrl);
    setText(initial.text);
    setShowResult(false);
  });
  // 쓰는 글을 계정에도 임시 저장해 다른 기기에서 이어 쓴다. 새 제출은 작업 ID도 함께 올려 두 기기에서 내도 한 건이 된다.
  const changed = mediaUrl !== initial.mediaUrl || text !== initial.text;
  const account = useAccountDraftSync<StoredFreeSubmissionDraft>({
    ownerId: actorId,
    savedValue: initial,
    draftKey,
    draft,
    value: changed ? (editing ? { mediaUrl, text } : { mediaUrl, text, operationId }) : null,
    apply: applyDraft,
    reset: resetForm,
    savedAt: submission?.savedAt ?? null,
    preview: (data) => draftPreviewText(data.text, data.mediaUrl),
  });
  const seen = useSeenBasis(submission?.basis, changed);
  const [state, action, isPending] = useActionState<SubmitAssignmentState, FormData>(async (previous, data) => {
    if (seen.basis) data.set(SUBMISSION_BASIS_FIELD, seen.basis);
    let result: SubmitAssignmentState;
    try {
      account.attachVersion(data);
      result = editing
        ? await updateMyFreeSubmission(submission.id, previous, data)
        : await submitAssignment(previous, data);
    } catch {
      account.pause(false);
      return { error: "제출 결과를 확인하지 못했습니다. 목록을 새로고침해 확인한 뒤 다시 시도해 주세요." };
    }
    if (result.success) {
      const submittedData = { mediaUrl: String(data.get("mediaUrl") ?? ""), text: String(data.get("text") ?? "") };
      // 새 제출 form은 비운 뒤 다음 글을 받으므로 계속 맞추고, 고치는 form은 여기서 멈춘다.
      account.markSubmitted({ keepSyncing: !editing });
      draft.clear({
        reason: "submitted",
        submittedData: editing ? submittedData : { ...submittedData, operationId: String(data.get(CREATION_OPERATION_FIELD) ?? "") },
        submittedAliases: [submittedData],
      });
      if (!editing) {
        setMediaUrl("");
        setText("");
        setOperationId(createCreationOperationId());
        setSubmitted(true);
      }
      await onDone();
    }
    if (result.changed) seen.followLatest();
    // 제출이 안 됐으면 다시 계정에 맞춘다.
    if (!result.success) account.pause(false);
    return result;
  }, {});
  useBusyNavigationGuard(isPending);

  const saveDraft = (next: FreeSubmissionDraft) => {
    dismissStaleNotice();
    setShowResult(false);
    if (next.mediaUrl.trim() || next.text.trim()) setEmptyError(false);
    setSubmitted(false);
    const nextOperationId = createCreationOperationId();
    setOperationId(nextOperationId);
    if (next.mediaUrl !== initial.mediaUrl || next.text !== initial.text) draft.save(editing ? next : { ...next, operationId: nextOperationId });
    else draft.clear();
  };
  const mediaId = `${idPrefix}-media-url`;
  const textId = `${idPrefix}-text`;
  const errorId = `${idPrefix}-empty-error`;
  const headingId = `${idPrefix}-heading`;
  const disabled = !draft.loaded || isPending;
  const error = emptyError ? FREE_SUBMISSION_EMPTY_ERROR : showResult ? state.error : undefined;

  return (
    <form
      action={action}
      noValidate
      aria-labelledby={headingId}
      className={cn("flex flex-col gap-3", className)}
      onBlur={() => {
        draft.flush();
        account.flush();
      }}
      // 링크 칸의 Enter는 제출하지 않고 글 칸으로 넘어간다.
      onKeyDown={keepEnterFromSubmitting}
      onSubmit={(event) => {
        if (!draft.loaded || !draft.canSubmit || isPending) {
          event.preventDefault();
          return;
        }
        if (!mediaUrl.trim() && !text.trim()) {
          event.preventDefault();
          setEmptyError(true);
          linkRef.current?.focus();
          return;
        }
        draft.flush();
        account.pause(true);
        setShowResult(true);
      }}
    >
      {editing ? null : <input type="hidden" name={CREATION_OPERATION_FIELD} value={operationId} />}
      <div className="flex flex-col gap-1.5">
        <h2 id={headingId} className="band text-ui font-semibold tracking-[0.02em] text-foreground">
          {editing ? "제출 수정" : "자유 제출"}
        </h2>
        <p className="px-3.5 text-xs text-muted-foreground">
          링크나 글 중 하나 이상을 넣어 주세요.{editing ? "" : " 받은 과제와 별도로 자유롭게 제출합니다."}
        </p>
      </div>
      {/* 띠 아래 라벨·입력·버튼은 안내 글과 같은 14px 기준선에 놓는다. */}
      <div className="flex flex-col gap-4 px-3.5">
      <AccountDraftNotice sync={account} disabled={isPending} />
      <div className="flex flex-col gap-1.5">
        <label htmlFor={mediaId} className="text-xs text-muted-foreground">링크 (선택)</label>
        <Input
          ref={linkRef}
          id={mediaId}
          name="mediaUrl"
          type="url"
          enterKeyHint="next"
          data-enter-focus={textId}
          placeholder="YouTube 또는 SoundCloud 링크 붙여넣기"
          value={mediaUrl}
          onChange={(event) => {
            setMediaUrl(event.target.value);
            saveDraft({ mediaUrl: event.target.value, text });
          }}
          disabled={disabled}
          aria-invalid={emptyError || undefined}
          aria-describedby={`${mediaId}-help${emptyError ? ` ${errorId}` : ""}`}
          className="h-12 px-3.5 md:h-10 md:px-3"
        />
        <p id={`${mediaId}-help`} className="text-xs text-muted-foreground">
          YouTube 영상·Shorts·라이브와 SoundCloud 트랙·세트 링크를 지원합니다.
        </p>
      </div>
      <div className="flex flex-col gap-1.5">
        <label htmlFor={textId} className="text-xs text-muted-foreground">글 (선택)</label>
        <textarea
          id={textId}
          name="text"
          value={text}
          onChange={(event) => {
            setText(event.target.value);
            saveDraft({ mediaUrl, text: event.target.value });
          }}
          rows={5}
          maxLength={ASSIGNMENT_TEXT_MAX_LENGTH}
          placeholder="연습한 내용, 느낀 점, 질문을 적어 주세요."
          disabled={disabled}
          aria-invalid={emptyError || undefined}
          aria-describedby={`${textId}-help${emptyError ? ` ${errorId}` : ""}`}
          className={TEXTAREA_CLASS}
        />
        <p id={`${textId}-help`} className="text-xs text-muted-foreground">
          빈 줄로 문단을 나눕니다. {ASSIGNMENT_TEXT_MAX_LENGTH_LABEL}자까지 쓸 수 있습니다.
        </p>
      </div>
      {error ? <p id={emptyError ? errorId : undefined} role="alert" className="text-ui text-destructive">{error}</p> : null}
      {submitted && !editing ? <p role="status" className="text-ui text-success">제출했습니다.</p> : null}
      <div className="flex flex-col gap-2 md:flex-row md:items-center md:gap-3">
      <div className="flex shrink-0 flex-wrap gap-2">
        <Button
          type="submit"
          size="touch"
          disabled={disabled || !draft.canSubmit}
          pending={isPending}
          className="max-md:flex-1 md:h-10 md:rounded-md md:px-[18px] md:text-body"
        >
          {isPending ? (editing ? "저장 중..." : "제출 중...") : editing ? "수정 저장" : "제출"}
        </Button>
        {onCancel ? (
          <Button type="button" variant="outline" size="touch" onClick={onCancel} disabled={isPending} className="md:h-10 md:rounded-md md:px-[18px] md:text-body">
            닫기
          </Button>
        ) : null}
      </div>
      <div className="min-w-0 empty:hidden md:flex-1">
        <DraftStatus
          {...draft}
          staleDropped={staleDropped || account.remoteCleared}
          account={{ state: account.state, at: account.stateAt }}
          onRestoreRecovery={draft.restoreRecovery}
          onDiscardRecovery={draft.discardRecovery}
          disabled={isPending}
        />
      </div>
      </div>
      </div>
    </form>
  );
}
