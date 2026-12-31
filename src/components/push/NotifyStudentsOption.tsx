"use client";

import { useState } from "react";

/** 초안이나 계정 설정에 넣지 않고, 저장에 성공했을 때만 기본값으로 돌린다. */
/** 원래 알림이 가지 않던 저장(과제 고치기)은 initial을 false로 두어 고른 때만 보낸다. */
export function useNotifyStudents(initial = true) {
  const [checked, setChecked] = useState(initial);
  return {
    checked,
    setChecked,
    mode: checked ? "send" : "silent",
    reset: () => setChecked(initial),
  };
}

export function NotifyStudentsOption({ choice, disabled, label = "학생에게 알림 보내기" }: {
  label?: string;
  choice: ReturnType<typeof useNotifyStudents>;
  disabled?: boolean;
}) {
  return (
    <label className="inline-flex min-h-11 w-fit max-w-full cursor-pointer items-center gap-2 text-xs text-secondary-foreground md:min-h-8">
      <input type="hidden" name="pushMode" value={choice.mode} />
      <input
        type="checkbox"
        checked={choice.checked}
        onChange={(event) => choice.setChecked(event.target.checked)}
        disabled={disabled}
        className="size-4 shrink-0 accent-[var(--color-foreground)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
      />
      {label}
    </label>
  );
}
