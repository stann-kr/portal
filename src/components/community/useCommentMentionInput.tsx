"use client";

/**
 * 댓글·답글·댓글 고치기 입력의 @ 부르기(캔버스 Mentions1213 ①). 입력은 평문이라 칸에는 "@이름 "이 들어가고,
 * 고른 사람은 따로 기억해 form이 id만 보낸다(서버가 다시 확인해 표식을 만든다).
 * ↑↓로 고르고 Enter·Tab으로 넣고 Esc는 목록만 닫는다. 한글 조합 중 키는 입력기 몫이라 넘긴다. 누르거나 탭해도 넣는다.
 */
import { type KeyboardEvent, type RefObject, useCallback, useId, useLayoutEffect, useMemo, useRef, useState } from "react";
import { MentionCandidateList, useMentionCandidates } from "@/components/community/MentionCandidates";
import {
  filterMentionCandidates,
  findMentionQuery,
  insertMentionText,
  type MentionCandidate,
  type MentionQueryMatch,
  type PickedMention,
} from "@/lib/mentions";
import { cn } from "@/lib/utils";

type TextField = HTMLInputElement | HTMLTextAreaElement;

export function useCommentMentionInput({
  fieldRef,
  value,
  mentions,
  onChange,
  disabled = false,
}: {
  fieldRef: RefObject<TextField | null>;
  value: string;
  mentions: readonly PickedMention[];
  /** 사람을 넣은 뒤의 입력값과 고른 사람. 부른 쪽이 길이 한도·초안 저장을 맡는다. */
  onChange: (text: string, mentions: PickedMention[]) => void;
  disabled?: boolean;
}) {
  const candidates = useMentionCandidates();
  const listId = useId();
  const [match, setMatch] = useState<MentionQueryMatch | null>(null);
  const [activeIndex, setActiveIndex] = useState(0);
  // Esc로 닫은 @ 자리. 그 자리에서 다시 글자를 치면(거르기가 바뀌면) 다시 연다.
  const [dismissed, setDismissed] = useState<MentionQueryMatch | null>(null);
  // 사람을 넣은 뒤 둘 커서 자리. 새 값이 그려진 직후(다음 키보다 먼저) 옮긴다.
  const pendingCaret = useRef<{ field: TextField; caret: number; text: string } | null>(null);
  useLayoutEffect(() => {
    const pending = pendingCaret.current;
    if (!pending || pending.field !== fieldRef.current || pending.field.value !== pending.text) return;
    pendingCaret.current = null;
    pending.field.setSelectionRange(pending.caret, pending.caret);
  }, [fieldRef, value]);

  const shown = useMemo(
    () => (candidates && match ? filterMentionCandidates(candidates, match.query) : []),
    [candidates, match],
  );
  const open = !disabled && match !== null && shown.length > 0 &&
    !(dismissed && dismissed.start === match.start && dismissed.query === match.query);
  const safeIndex = Math.min(activeIndex, Math.max(0, shown.length - 1));

  /** 입력값·커서가 바뀌면 커서 앞의 @거르기를 다시 찾는다. */
  const sync = useCallback((text?: string) => {
    if (!candidates || candidates.length === 0) return;
    const field = fieldRef.current;
    if (!field) return;
    const caret = field.selectionStart ?? field.value.length;
    const caretEnd = field.selectionEnd ?? caret;
    const next = caret === caretEnd ? findMentionQuery(text ?? field.value, caret) : null;
    if (match?.start === next?.start && match?.query === next?.query) return;
    if (match?.query !== next?.query) setActiveIndex(0);
    setMatch(next);
  }, [candidates, fieldRef, match]);

  const pick = useCallback((candidate: MentionCandidate) => {
    const field = fieldRef.current;
    if (!match || !field) return;
    const next = insertMentionText(value, match, candidate.mentionName ?? candidate.name);
    const nextMentions = mentions.some((mention) => mention.id === candidate.id)
      ? [...mentions]
      : [...mentions, { id: candidate.id, name: candidate.mentionName ?? candidate.name }];
    pendingCaret.current = { field, caret: next.caret, text: next.text };
    onChange(next.text, nextMentions);
    setMatch(null);
    setDismissed(null);
    field.focus();
  }, [fieldRef, match, mentions, onChange, value]);

  /** 목록이 열려 있을 때의 키. 처리했으면 true(부른 쪽은 그 키를 더 쓰지 않는다). */
  const handleKeyDown = useCallback((event: KeyboardEvent<TextField>): boolean => {
    if (!open || !match) return false;
    // 한글 조합 중 Enter·화살표는 입력기 몫이다. 확정 전 글자가 이름 뒤에 남거나 두 번 들어가지 않게 한다.
    if (event.nativeEvent.isComposing) {
      if (event.key === "Escape") event.stopPropagation();
      return event.key === "Enter" || event.key === "Escape";
    }
    if (event.key === "Escape") {
      event.preventDefault();
      event.stopPropagation();
      setDismissed(match);
      return true;
    }
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      const delta = event.key === "ArrowDown" ? 1 : -1;
      setActiveIndex((index) => (Math.min(index, shown.length - 1) + delta + shown.length) % shown.length);
      return true;
    }
    if (event.key === "Enter" || event.key === "Tab") {
      event.preventDefault();
      const candidate = shown[safeIndex];
      if (candidate) pick(candidate);
      return true;
    }
    return false;
  }, [match, open, pick, safeIndex, shown]);

  const fieldProps = open
    ? {
        role: "combobox" as const,
        "aria-expanded": true,
        "aria-controls": listId,
        "aria-autocomplete": "list" as const,
        "aria-activedescendant": `${listId}-${safeIndex}`,
      }
    : {};

  const list = (className?: string) =>
    open ? (
      <MentionCandidateList
        id={listId}
        layout="responsive"
        candidates={shown}
        activeIndex={safeIndex}
        onPick={pick}
        onHover={setActiveIndex}
        className={cn("absolute bottom-full left-0 right-0 md:right-auto md:mb-2", className)}
      />
    ) : null;

  return {
    /** 이 화면에서 @ 부르기를 쓰는지(후보가 있음). */
    enabled: Boolean(candidates && candidates.length > 0),
    candidates,
    open,
    sync,
    handleKeyDown,
    fieldProps,
    list,
    close: () => setMatch(null),
  };
}
