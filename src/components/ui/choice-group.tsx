/**
 * @file src/components/ui/choice-group.tsx
 * @description 하나만 고르는 선택 줄(캔버스 CommunityNew의 게시판 유형 세그먼트·채널 칩).
 * radiogroup 키보드 규칙: 선택된 항목만 Tab으로 들어오고, 화살표·Home·End가 선택과 초점을 함께 옮긴다.
 */
"use client";

import { useId, useRef, type KeyboardEvent } from "react";
import { cn } from "@/lib/utils";

export type ChoiceOption<T extends string> = { value: T; label: string };

export function ChoiceGroup<T extends string>({
  label,
  options,
  value,
  onChange,
  variant,
  disabled = false,
  labelHidden = false,
  labelledBy,
  required,
  errorId,
  firstOptionId,
}: {
  label: string;
  options: readonly ChoiceOption<T>[];
  value: T | string;
  onChange: (value: T) => void;
  /** segment: 채움 면 위의 세그먼트(게시판 유형), chips: 둥근 칩(채널) */
  variant: "segment" | "chips";
  disabled?: boolean;
  /** 이름이 바로 옆 줄에 이미 보일 때: 이름을 화면에서 숨기고 보조 기술에만 알린다. */
  labelHidden?: boolean;
  labelledBy?: string;
  required?: boolean;
  errorId?: string;
  firstOptionId?: string;
}) {
  const labelId = useId();
  const buttonsRef = useRef<(HTMLButtonElement | null)[]>([]);
  const selectedIndex = options.findIndex((option) => option.value === value);
  const focusableIndex = selectedIndex >= 0 ? selectedIndex : 0;

  const move = (event: KeyboardEvent<HTMLButtonElement>, index: number) => {
    const last = options.length - 1;
    const next =
      event.key === "ArrowRight" || event.key === "ArrowDown"
        ? (index === last ? 0 : index + 1)
        : event.key === "ArrowLeft" || event.key === "ArrowUp"
          ? (index === 0 ? last : index - 1)
          : event.key === "Home"
            ? 0
            : event.key === "End"
              ? last
              : null;
    if (next === null) return;
    event.preventDefault();
    onChange(options[next].value);
    buttonsRef.current[next]?.focus();
  };

  return (
    <div className={cn("flex min-w-0 flex-col gap-2", options.length === 4 && variant === "segment" && "@container")}>
      <span id={labelId} className={labelHidden ? "sr-only" : "text-body font-medium text-secondary-foreground md:text-ui"}>{label}</span>
      <div
        role="radiogroup"
        aria-labelledby={labelledBy ? `${labelledBy} ${labelId}` : labelId}
        aria-required={required}
        aria-invalid={errorId ? true : undefined}
        aria-describedby={errorId}
        className={cn(
          variant === "segment"
            ? cn(
              "inline-flex min-h-12 max-w-full gap-0.5 self-start rounded-touch bg-muted p-0.5 md:fine-hover:min-h-8 md:rounded-md",
              options.length === 4 && "@max-[344px]:grid @max-[344px]:w-full @max-[344px]:grid-cols-2",
            )
            : "flex flex-wrap gap-2 fine-hover:gap-1.5",
        )}
      >
        {options.map((option, index) => {
          const checked = option.value === value;
          return (
            <button
              key={option.value}
              id={index === 0 ? firstOptionId : undefined}
              ref={(element) => {
                buttonsRef.current[index] = element;
              }}
              type="button"
              role="radio"
              aria-checked={checked}
              tabIndex={index === focusableIndex ? 0 : -1}
              disabled={disabled}
              onClick={() => {
                if (!checked) onChange(option.value);
              }}
              onKeyDown={(event) => move(event, index)}
              className={cn(
                "whitespace-nowrap transition-colors duration-[var(--duration-fast)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring motion-reduce:transition-none disabled:opacity-50",
                variant === "segment"
                  ? cn(
                    "min-h-11 min-w-0 whitespace-normal [overflow-wrap:anywhere] touch:min-w-11 rounded-md px-3 text-body md:fine-hover:min-h-7 md:rounded-sm md:px-3.5 md:text-ui",
                    checked ? "bg-foreground font-medium text-background" : "text-secondary-foreground hover:text-foreground",
                  )
                  : cn(
                    "h-11 touch:min-w-11 px-3.5 text-ui md:fine-hover:h-[30px] md:px-3 md:text-xs",
                    checked ? "bg-primary text-primary-foreground" : "bg-muted text-secondary-foreground hover:text-foreground",
                  ),
              )}
            >
              {option.label}
            </button>
          );
        })}
      </div>
    </div>
  );
}
