"use client";

import { LEDGER_HEADER_LINK_CLASS } from "@/components/student-portal/today/HomeSection";
import { cn } from "@/lib/utils";

/**
 * "레슨 캘린더 가져오기"(학생이 붙인 iCal, 읽기 전용)를 지금 다시 읽어 화면에 반영하는 섹션 머리 aside 키(IA-02).
 * 학생 개요 "레슨 일정"·일정 머리(학생 한 명)에서 같은 자리·같은 이름으로 쓴다. 업무함에는 두지 않는다.
 */
export function ExternalCalendarSyncKey({ pending, onSync, className }: { pending: boolean; onSync: () => void; className?: string }) {
  return (
    <button
      type="button"
      onClick={onSync}
      disabled={pending}
      title="학생이 연결한 레슨 캘린더에서 레슨 일정을 다시 읽어 옵니다"
      className={cn(LEDGER_HEADER_LINK_CLASS, "disabled:text-muted-foreground", className)}
    >
      {pending ? "레슨 캘린더 읽는 중…" : "레슨 캘린더 다시 읽기"}
    </button>
  );
}

/** 다시 읽은 결과 한 줄. 빈 결과·성공은 status, 실패는 alert로 알린다. */
export type ExternalCalendarSyncOutcome = { tone: "status" | "alert"; message: string };

export function ExternalCalendarSyncResult({ result, className }: { result: ExternalCalendarSyncOutcome | null; className?: string }) {
  if (!result) return null;
  return (
    <p role={result.tone} className={cn("px-3.5 pb-2 text-ui", result.tone === "alert" ? "text-destructive" : "text-secondary-foreground", className)}>
      {result.message}
    </p>
  );
}
