"use client";

import { LEDGER_HEADER_LINK_CLASS } from "@/components/student-portal/today/HomeSection";
import { cn } from "@/lib/utils";

/**
 * 구독한 외부 캘린더의 레슨을 지금 다시 읽어 와 화면에 반영하는 섹션 머리 aside 키.
 * 업무함 "이번 주 레슨"·학생 개요 "레슨 일정"·일정 머리에서 같은 자리·같은 이름으로 쓴다.
 */
export function ExternalCalendarSyncKey({ pending, onSync, className }: { pending: boolean; onSync: () => void; className?: string }) {
  return (
    <button
      type="button"
      onClick={onSync}
      disabled={pending}
      title="구독한 외부 캘린더에서 레슨 일정을 다시 읽어 옵니다"
      className={cn(LEDGER_HEADER_LINK_CLASS, "disabled:text-muted-foreground", className)}
    >
      {pending ? "외부 캘린더 반영 중…" : "외부 캘린더 반영"}
    </button>
  );
}

/** 반영 결과 한 줄. 빈 결과·성공은 status, 실패는 alert로 알린다. */
export type ExternalCalendarSyncOutcome = { tone: "status" | "alert"; message: string };

export function ExternalCalendarSyncResult({ result, className }: { result: ExternalCalendarSyncOutcome | null; className?: string }) {
  if (!result) return null;
  return (
    <p role={result.tone} className={cn("px-3.5 pb-2 text-ui", result.tone === "alert" ? "text-destructive" : "text-secondary-foreground", className)}>
      {result.message}
    </p>
  );
}
