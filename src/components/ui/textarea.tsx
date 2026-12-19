/**
 * @file src/components/ui/textarea.tsx
 * @description 여러 줄 입력. 공통 Input과 같은 표면(채운 바탕 + 아래 2px 선, 모서리 0)·초점 링·틀린 칸 표시를 쓰고,
 * 좁은 화면·터치에서는 16px 글자로 iOS 확대를 막는다.
 * autoResize를 주면 내용에 맞춰 minRows~maxRows 줄 사이로 높이가 늘고, 그보다 길면 칸 안에서 스크롤한다.
 */
"use client";

import * as React from "react";
import { cn } from "@/lib/utils";

export type TextareaProps = React.TextareaHTMLAttributes<HTMLTextAreaElement> & {
  autoResize?: { minRows: number; maxRows: number };
};

function fitHeight(field: HTMLTextAreaElement, minRows: number, maxRows: number) {
  const style = window.getComputedStyle(field);
  const line = Number.parseFloat(style.lineHeight) || 24;
  const chrome = (Number.parseFloat(style.paddingTop) || 0) + (Number.parseFloat(style.paddingBottom) || 0)
    + (Number.parseFloat(style.borderTopWidth) || 0) + (Number.parseFloat(style.borderBottomWidth) || 0);
  field.style.height = "auto";
  const content = field.scrollHeight + (Number.parseFloat(style.borderTopWidth) || 0) + (Number.parseFloat(style.borderBottomWidth) || 0);
  const height = Math.min(Math.max(content, minRows * line + chrome), maxRows * line + chrome);
  field.style.height = `${height}px`;
  field.style.overflowY = content > height ? "auto" : "hidden";
}

const Textarea = React.forwardRef<HTMLTextAreaElement, TextareaProps>(
  ({ className, autoResize, rows, value, onInput, ...props }, ref) => {
    const innerRef = React.useRef<HTMLTextAreaElement | null>(null);
    const setRef = React.useCallback((node: HTMLTextAreaElement | null) => {
      innerRef.current = node;
      if (typeof ref === "function") ref(node);
      else if (ref) ref.current = node;
    }, [ref]);
    const minRows = autoResize?.minRows ?? 0;
    const maxRows = autoResize?.maxRows ?? 0;
    React.useLayoutEffect(() => {
      if (autoResize && innerRef.current) fitHeight(innerRef.current, minRows, maxRows);
    }, [autoResize, minRows, maxRows, value]);
    return (
      <textarea
        ref={setRef}
        rows={rows ?? (autoResize ? minRows : undefined)}
        value={value}
        onInput={(event) => {
          if (autoResize) fitHeight(event.currentTarget, minRows, maxRows);
          onInput?.(event);
        }}
        className={cn(
          // Input과 같은 칸: 채운 바탕(키) + 아래 2px 선, 초점은 글자색 2px 링·2px 띄움, 틀린 칸은 호박색.
          "flex w-full border-0 border-b-2 border-input bg-muted px-3 py-2 text-base leading-6 text-foreground transition-[border-color,background-color] placeholder:text-muted-foreground focus-visible:outline-2 focus-visible:outline-ring focus-visible:outline-offset-2 disabled:cursor-not-allowed disabled:opacity-50 aria-invalid:border-destructive aria-invalid:bg-destructive-muted md:text-sm md:leading-5 touch:text-base! touch:leading-6!",
          autoResize ? "resize-none" : "resize-y",
          className,
        )}
        {...props}
      />
    );
  },
);
Textarea.displayName = "Textarea";

export { Textarea };
