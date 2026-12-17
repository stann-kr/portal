"use client";

import * as React from "react";
import { PanelLeftClose, PanelLeftOpen, PanelRightClose, PanelRightOpen } from "lucide-react";
import { KEY_GHOST_CLASS } from "@/components/ui/plate";
import { cn } from "@/lib/utils";

export interface PanelToggleProps extends Omit<React.ButtonHTMLAttributes<HTMLButtonElement>, "aria-label"> {
  /** 접근 가능한 버튼 이름(예: '메뉴 접기', '메뉴 펼치기', '수업 도구 접기'). 비울 수 없다. */
  label: string;
  /** 대상 패널이 현재 펼쳐져 있는지(aria-expanded). */
  expanded: boolean;
  /** 조작 대상 패널/목록 ID(aria-controls). */
  controls?: string;
  /** 접고 펼치는 패널의 위치. */
  side: "left" | "right";
  /** default: 데스크톱 32×32·터치 44×44, rail: 레일 44×44 고정 누름 영역. */
  size?: "default" | "rail";
}

/**
 * 왼쪽 사이드바와 오른쪽 수업 도구가 공유하는 접기/펼치기 버튼(패밀리룩: 모서리 0, 면 없는 키, 포커스 링).
 * 상태가 바뀌어도 같은 button 요소를 유지해 초점이 빠지지 않게 한다.
 */
export const PanelToggle = React.forwardRef<HTMLButtonElement, PanelToggleProps>(
  ({ label, expanded, controls, side, size = "default", className, type = "button", children, ...props }, ref) => {
    const Icon = side === "left"
      ? (expanded ? PanelLeftClose : PanelLeftOpen)
      : (expanded ? PanelRightClose : PanelRightOpen);
    return (
      <button
        ref={ref}
        type={type}
        aria-label={label}
        aria-expanded={expanded}
        aria-controls={controls}
        data-panel-toggle={side}
        className={cn(
          "inline-flex shrink-0 items-center justify-center gap-1.5 text-secondary-foreground transition-colors duration-[var(--duration-fast)] hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring motion-reduce:transition-none",
          KEY_GHOST_CLASS,
          size === "rail" ? "size-11" : "size-11 fine-hover:size-8",
          className,
        )}
        {...props}
      >
        <Icon className={size === "rail" ? "size-[18px]" : "size-4"} strokeWidth={1.6} aria-hidden="true" />
        {children}
      </button>
    );
  },
);
PanelToggle.displayName = "PanelToggle";
