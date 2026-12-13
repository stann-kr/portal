"use client";

/**
 * 커뮤니티 멘션 후보(캔버스 Mentions1213 ①②). 게시물·새 글 화면이 서버에서 읽은 후보(수강 중 학생·Stann, 나는 빼고)를
 * 넘기면 그 아래 댓글·답글 입력과 글 본문 편집기가 @ 목록을 띄운다. 후보가 없으면(노트·Q&A·과제 화면) 목록은 뜨지 않는다.
 */
import { createContext, useContext, type CSSProperties, type ReactNode } from "react";
import type { MentionCandidate } from "@/lib/mentions";
import { initialOf } from "@/components/qna/qna-display";
import { cn } from "@/lib/utils";

const MentionCandidatesContext = createContext<readonly MentionCandidate[] | null>(null);

export function MentionCandidatesProvider({
  candidates,
  children,
}: {
  candidates: readonly MentionCandidate[] | null;
  children: ReactNode;
}) {
  return <MentionCandidatesContext.Provider value={candidates}>{children}</MentionCandidatesContext.Provider>;
}

/** 이 화면에서 부를 수 있는 사람. null이면 멘션을 쓰지 않는 화면이다. */
export function useMentionCandidates(): readonly MentionCandidate[] | null {
  return useContext(MentionCandidatesContext);
}

/**
 * 부를 사람 목록. floating은 떠 있는 상자(에디터: 280px, 줄 36px), responsive는 댓글 입력용으로 좁은 화면에서는
 * 입력칸 바로 위 전체 폭 목록(줄 48px), 넓은 화면에서는 floating과 같은 상자다. 마우스 누름은 입력의 초점을 빼앗지 않는다.
 */
export function MentionCandidateList({
  id,
  candidates,
  activeIndex,
  onPick,
  onHover,
  layout = "floating",
  className,
  style,
}: {
  id: string;
  candidates: readonly MentionCandidate[];
  activeIndex: number;
  onPick: (candidate: MentionCandidate) => void;
  onHover: (index: number) => void;
  layout?: "floating" | "responsive";
  className?: string;
  style?: CSSProperties;
}) {
  const responsive = layout === "responsive";
  return (
    <div
      id={id}
      role="listbox"
      aria-label="부를 사람"
      onMouseDown={(event) => event.preventDefault()}
      className={cn(
        "z-[var(--z-dropdown)] flex flex-col bg-background",
        responsive
          ? "border-t border-border md:w-[280px] md:rounded-touch md:border md:p-1 md:shadow-floating"
          : "w-[280px] rounded-touch border border-border p-1 shadow-floating",
        className,
      )}
      style={style}
    >
      {candidates.map((candidate, index) => {
        const active = index === activeIndex;
        return (
          <div
            id={`${id}-${index}`}
            key={candidate.id}
            role="option"
            aria-selected={active}
            onMouseEnter={() => onHover(index)}
            onClick={() => onPick(candidate)}
            className={cn(
              "flex cursor-pointer items-center gap-2.5 text-foreground",
              responsive ? "h-12 px-5 md:h-9 md:rounded-md md:px-2" : "h-9 rounded-md px-2",
              active && "bg-muted",
            )}
          >
            <span
              aria-hidden="true"
              className={cn(
                "flex shrink-0 items-center justify-center rounded-full bg-selected font-semibold text-secondary-foreground",
                responsive ? "size-7 text-xs md:size-6 md:text-[11px]" : "size-6 text-[11px]",
              )}
            >
              {initialOf(candidate.name)}
            </span>
            <span className={cn("min-w-0 flex-1 truncate", responsive ? "text-md md:text-body" : "text-body")}>{candidate.name}</span>
          </div>
        );
      })}
    </div>
  );
}
