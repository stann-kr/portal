/**
 * @file src/components/community/CommentEditForm.tsx
 * @description 내가 쓴 댓글·답글을 그 자리에서 고치는 칸(감사 보완, 2026-11-23). 작성자 본인만 연다.
 * 고치는 중인 내용은 이 기기에 남고(local draft) 저장 중에는 이탈을 막는다. "취소"는 보관본까지 버리고,
 * Esc는 칸만 닫고 보관본을 남긴다(다시 열면 되살아난다. 한글 조합 중 Esc는 무시).
 * 서버는 고치기 시작할 때 본 내용과 지금 내용이 같을 때만 바꾼다(updateComment).
 * 멘션은 "@이름"으로 되살아나고 @로 사람을 더 부를 수 있다(캔버스 Mentions1213 ①). 새로 부른 사람에게만 알림이 간다.
 */
"use client";

import { NotifyStudentsOption, useNotifyStudents } from "@/components/push/NotifyStudentsOption";
import { useEffect, useId, useRef, useState, useTransition } from "react";
import { Button } from "@/components/ui/button";
import { DraftStatus } from "@/components/editor/DraftStatus";
import { updateComment } from "@/lib/actions/comments";
import { COMMENT_MAX_LENGTH } from "@/lib/community-comment";
import { activeMentionIds, commentEditableText, prunePickedMentions, type PickedMention } from "@/lib/mentions";
import { useCommentMentionInput } from "@/components/community/useCommentMentionInput";
import { createDocumentDraftKey } from "@/lib/form-draft";
import { useBusyNavigationGuard } from "@/lib/hooks/useBusyNavigationGuard";
import { useFormDraft } from "@/lib/hooks/useFormDraft";
import { useUnsavedUnloadGuard } from "@/lib/hooks/useUnsavedUnloadGuard";
import { cn } from "@/lib/utils";
import { FIELD_SURFACE_CLASS } from "@/components/ui/input";

type EditDraft = { content: string; expectedHtml: string; mentions?: PickedMention[] };

function editDraft(content: string, expectedHtml: string, mentions: readonly PickedMention[]): EditDraft {
  const picked = prunePickedMentions(content, mentions);
  return { content, expectedHtml, ...(picked.length > 0 ? { mentions: picked } : {}) };
}

function readDraftMentions(value: unknown): PickedMention[] {
  if (!Array.isArray(value)) return [];
  return value.filter((item): item is PickedMention =>
    typeof item === "object" && item !== null && typeof item.id === "string" && typeof item.name === "string");
}

export function CommentEditForm({
  actorId,
  isAdmin,
  postId,
  comment,
  label,
  onSaved,
  onChanged,
  onCancel,
  className,
}: {
  actorId: string;
  isAdmin?: boolean;
  postId: string;
  comment: { id: string; contentHtml: string };
  /** 화면 읽기용 이름(예: "Stann 댓글"). */
  label: string;
  onSaved: () => void;
  onChanged?: () => void;
  onCancel: () => void;
  className?: string;
}) {
  const fieldId = useId();
  // 고치기 시작할 때 본 내용. 보관본을 되살리면 보관본이 본 내용을 써서, 그 사이 바뀐 댓글을 모르고 덮지 않는다.
  const [expectedHtml, setExpectedHtml] = useState(comment.contentHtml);
  const initial = commentEditableText(comment.contentHtml);
  const initialText = initial.text;
  const [content, setContent] = useState(initialText);
  const [mentions, setMentions] = useState<PickedMention[]>(initial.mentions);
  const [error, setError] = useState<string | null>(null);
  const push = useNotifyStudents();
  const hasNewMention = isAdmin && activeMentionIds(content, mentions).some((id) =>
    id !== actorId && !initial.mentions.some((mention) => mention.id === id));
  const [isPending, startTransition] = useTransition();
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const draft = useFormDraft<EditDraft>(
    createDocumentDraftKey("community-comment", actorId, `edit:${comment.id}`),
    (saved) => {
      if (typeof saved.content === "string") {
        setContent(saved.content);
        const savedMentions = readDraftMentions(saved.mentions);
        setMentions(prunePickedMentions(saved.content, [...savedMentions, ...initial.mentions]));
      }
      if (typeof saved.expectedHtml === "string") setExpectedHtml(saved.expectedHtml);
    },
  );
  const changed = expectedHtml !== comment.contentHtml;
  const dirty = content !== initialText;
  useBusyNavigationGuard(isPending);
  useUnsavedUnloadGuard(dirty && !isPending);
  // 칸은 보관본을 불러오기 전까지 비활성이라, 불러온 뒤 한 번 초점을 준다(커서는 글 끝).
  const focusedRef = useRef(false);
  useEffect(() => {
    const node = textareaRef.current;
    if (!draft.loaded || focusedRef.current || !node) return;
    focusedRef.current = true;
    node.focus();
    node.setSelectionRange(node.value.length, node.value.length);
  }, [draft.loaded]);

  const change = (next: string, nextMentions: readonly PickedMention[] = mentions) => {
    setContent(next);
    setError(null);
    if (next === initialText) draft.clear({ reason: "empty" });
    else draft.save(editDraft(next, expectedHtml, nextMentions));
  };
  const mentionInput = useCommentMentionInput({
    fieldRef: textareaRef,
    value: content,
    mentions,
    disabled: !draft.loaded || isPending,
    onChange: (text, nextMentions) => {
      setMentions(nextMentions);
      change(text, nextMentions);
    },
  });

  const cancel = () => {
    draft.clear({ reason: "discard" });
    onCancel();
  };

  const dismiss = () => {
    if (!dirty) {
      cancel();
      return;
    }
    draft.flush();
    onCancel();
  };

  const tooLong = [...content].length > COMMENT_MAX_LENGTH;

  return (
    <form
      aria-label={`${label} 고치기`}
      className={cn("flex flex-col gap-2", className)}
      onBlur={draft.flush}
      onKeyDown={(event) => {
        if (event.key !== "Escape" || isPending || event.nativeEvent.isComposing || event.keyCode === 229) return;
        event.preventDefault();
        dismiss();
      }}
      onSubmit={(event) => {
        event.preventDefault();
        if (isPending || !draft.loaded || !draft.canSubmit || changed || !content.trim() || tooLong) return;
        const submittedDraft = editDraft(content, expectedHtml, mentions);
        const submitted = { content, expectedHtml, mentionIds: activeMentionIds(content, mentions) };
        setError(null);
        startTransition(async () => {
          try {
            const result = await updateComment(comment.id, postId, isAdmin ? { ...submitted, pushMode: push.mode } : submitted);
            if ("error" in result) {
              setError(result.error);
              if (result.changed) {
                draft.flush();
                onChanged?.();
              }
              return;
            }
            draft.clear({ reason: "submitted", submittedData: submittedDraft });
            push.reset();
            onSaved();
          } catch {
            setError("댓글을 고치지 못했습니다. 다시 시도해 주세요.");
          }
        });
      }}
    >
      <label htmlFor={fieldId} className="sr-only">{label} 내용</label>
      <div className="relative">
      {mentionInput.list()}
      <textarea
        ref={textareaRef}
        id={fieldId}
        rows={3}
        value={content}
        disabled={!draft.loaded || isPending}
        onChange={(event) => {
          change(event.target.value);
          mentionInput.sync(event.target.value);
        }}
        onSelect={() => mentionInput.sync()}
        onKeyDown={(event) => { mentionInput.handleKeyDown(event); }}
        {...mentionInput.fieldProps}
        aria-invalid={error || tooLong ? true : undefined}
        className={cn(FIELD_SURFACE_CLASS, "w-full resize-y rounded-touch px-3 py-2.5 text-base md:rounded-md md:py-2 md:text-body")}
      />
      </div>
      {changed ? (
        <div role="alert" className="flex flex-col items-start gap-2 bg-warning-muted p-3 text-ui">
          <p>댓글이 바뀌었습니다. 지금 올라온 내용을 확인한 뒤 이어서 고쳐 주세요.</p>
          <p className="whitespace-pre-wrap break-words">{initialText}</p>
          <Button type="button" variant="outline" size="sm" disabled={isPending || !draft.canSubmit} onClick={() => {
            setExpectedHtml(comment.contentHtml);
            draft.save(editDraft(content, comment.contentHtml, mentions));
            draft.flush();
            setError(null);
            textareaRef.current?.focus();
          }}>지금 쓴 글로 이어서 고치기</Button>
        </div>
      ) : error ? <p role="alert" className="text-ui text-destructive">{error}</p> : null}
      {tooLong ? (
        <p role="alert" className="text-ui text-destructive">
          댓글은 {new Intl.NumberFormat("ko-KR").format(COMMENT_MAX_LENGTH)}자까지 쓸 수 있습니다.
        </p>
      ) : null}
      <div className="flex flex-wrap items-center justify-end gap-2">
        {hasNewMention ? <NotifyStudentsOption choice={push} disabled={isPending} /> : null}
        <Button type="button" variant="ghost" size="sm" onClick={cancel} disabled={isPending} className="max-md:h-11">취소</Button>
        <Button type="submit" size="sm" pending={isPending} disabled={!draft.loaded || !draft.canSubmit || changed || !content.trim() || tooLong} className="max-md:h-11">
          저장
        </Button>
      </div>
      <DraftStatus {...draft} onRestoreRecovery={draft.restoreRecovery} onDiscardRecovery={draft.discardRecovery} disabled={isPending} quiet />
    </form>
  );
}
