import * as React from "react";
import { AlertCircle, Lock } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

/** 접힌 수업 도구 키 옆에 노출하는 비민감 상태(비밀 메모 내용은 포함하지 않는다). */
export type LessonToolsHeaderStatus = {
  timerRunning: boolean;
  memoFailed: boolean;
};

export interface LessonToolsButtonProps {
  size: "touch" | "sm";
  open?: boolean;
  controls?: string;
  status?: LessonToolsHeaderStatus;
  onToggle?: () => void;
}

/**
 * 노트 머리줄 상시 '수업 도구' 키. 넓은 화면(xl)에서는 0px 접기/펼치기, 중간·좁은 화면에서는 서랍 열기/닫기를 맡는다.
 * 패널이 닫혀 있을 때만 '타이머 실행 중'·'메모 저장 실패' 상태만 키 옆에 표시한다.
 */
export const LessonToolsButton = React.forwardRef<HTMLButtonElement, LessonToolsButtonProps>(
  ({ size, open, controls, status, onToggle }, ref) => {
    const showStatus = open === false;
    const timerRunning = showStatus && Boolean(status?.timerRunning);
    const memoFailed = showStatus && Boolean(status?.memoFailed);

    if (size === "touch") {
      return (
        <Button
          ref={ref}
          type="button"
          variant="ghost"
          size="touch"
          className={cn("relative size-11 px-0", open && "bg-plate-key text-foreground")}
          aria-expanded={open}
          aria-controls={controls}
          data-lesson-tools-toggle=""
          onClick={onToggle}
        >
          <Lock className="size-4" strokeWidth={1.8} aria-hidden="true" />
          <span className="sr-only">
            수업 도구
            {timerRunning ? ", 타이머 실행 중" : ""}
            {memoFailed ? ", 메모 저장 실패" : ""}
          </span>
          {memoFailed ? (
            <span
              aria-hidden="true"
              data-lesson-tools-status="memo-failed"
              className="absolute right-2 top-2 size-2 rounded-full bg-destructive"
            />
          ) : timerRunning ? (
            <span
              aria-hidden="true"
              data-lesson-tools-status="timer"
              className="absolute right-2 top-2 size-2 rounded-full bg-highlight"
            />
          ) : null}
        </Button>
      );
    }

    return (
      <span className="inline-flex shrink-0 items-center gap-1.5">
        <Button
          ref={ref}
          type="button"
          variant="ghost"
          size="sm"
          className={cn(open && "bg-plate-key text-foreground")}
          aria-expanded={open}
          aria-controls={controls}
          data-lesson-tools-toggle=""
          onClick={onToggle}
        >
          <Lock className="size-3.5" strokeWidth={1.8} aria-hidden="true" />
          <span>수업 도구</span>
        </Button>
        {timerRunning ? (
          <span
            data-lesson-tools-status="timer"
            className="inline-flex items-center gap-1 whitespace-nowrap text-xs text-secondary-foreground"
          >
            <span aria-hidden="true" className="size-1.5 shrink-0 bg-highlight" />
            타이머 실행 중
          </span>
        ) : null}
        {memoFailed ? (
          <span
            role="status"
            data-lesson-tools-status="memo-failed"
            className="inline-flex items-center gap-1 whitespace-nowrap text-xs font-medium text-destructive"
          >
            <AlertCircle className="size-3.5 shrink-0" strokeWidth={1.8} aria-hidden="true" />
            메모 저장 실패
          </span>
        ) : null}
      </span>
    );
  },
);
LessonToolsButton.displayName = "LessonToolsButton";
