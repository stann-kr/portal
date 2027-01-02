"use client";

import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

/** 떠 있는 메뉴의 버튼 모양. 링크 메뉴의 "열기"(a)도 같은 모양을 쓴다. */
export const BUBBLE_BUTTON_CLASS =
  "inline-flex size-7 items-center justify-center rounded-sm text-ui text-primary-foreground transition-colors duration-[var(--duration-fast)] hover:bg-primary-foreground/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring motion-reduce:transition-none";

/** 떠 있는 메뉴(서식·링크)의 버튼(NoteDoc 보드): 먹색 면, 28px 칸. 누르는 동안 본문 선택을 유지한다. */
export function BubbleButton({
  onClick,
  active,
  label,
  children,
  className,
}: {
  onClick: () => void;
  active?: boolean;
  label: string;
  children: ReactNode;
  className?: string;
}) {
  return (
    <button
      type="button"
      title={label}
      aria-label={label}
      aria-pressed={active}
      onMouseDown={(event) => event.preventDefault()}
      onClick={onClick}
      className={cn(BUBBLE_BUTTON_CLASS, active && "bg-primary-foreground/20", className)}
    >
      {children}
    </button>
  );
}
