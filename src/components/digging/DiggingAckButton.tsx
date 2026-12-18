/**
 * @file src/components/digging/DiggingAckButton.tsx
 * @description 디깅한 날 "확인"·"확인 취소"(관리자 디깅 화면·학생 상세 디깅 탭). 업무함 디깅 줄의 "✓ 확인"과 같은 표시를 쓴다.
 * 과제 상세의 "확인 취소"처럼 저장한 뒤 화면을 다시 받아 상태를 바꾸고, 실패하면 이유를 버튼 옆에 남긴다. 학생에게는 알리지 않는다.
 */
"use client";

import { useState, useTransition } from "react";
import { useTabRefresh } from "@/components/app-shell/tabs/tab-location";
import { Check } from "lucide-react";
import { ErrorText } from "@/components/ui/error-text";
import { KEY_CLASS } from "@/components/ui/plate";
import { ackDiggingDay, unackDiggingDay } from "@/lib/actions/digging-feedback";
import { cn } from "@/lib/utils";

/** 업무함·과제 상세의 확인 버튼과 같은 채운 키(판 키 톤, ui/plate.ts). 휴대폰은 누르는 곳 44px. */
export const DIGGING_ACK_KEY_CLASS =
  `inline-flex h-11 shrink-0 items-center justify-center gap-1.5 whitespace-nowrap px-3 text-ui font-medium ${KEY_CLASS} transition-colors duration-[var(--duration-fast)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50 motion-reduce:transition-none md:h-8`;

export function DiggingAckButton({
  studentId,
  dugOn,
  acked,
  label,
  className,
  actions = { ack: ackDiggingDay, unack: unackDiggingDay },
}: {
  studentId: string;
  dugOn: string;
  /** 지금 확인함인지(그 뒤 새 디깅이 올라오면 서버가 false로 준다). */
  acked: boolean;
  /** 읽기 프로그램이 들을 날짜·학생("민지 12월 9일"). */
  label: string;
  className?: string;
  /** 테스트가 바꿔 끼운다. */
  actions?: { ack: typeof ackDiggingDay; unack: typeof unackDiggingDay };
}) {
  const refresh = useTabRefresh();
  const [isPending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);

  const change = (next: boolean) => {
    setError(null);
    startTransition(async () => {
      try {
        const result = next ? await actions.ack(studentId, dugOn) : await actions.unack(studentId, dugOn);
        if (!result.success) {
          setError(result.error);
          return;
        }
        refresh();
      } catch {
        setError(next ? "확인함으로 표시하지 못했습니다. 다시 시도해 주세요." : "확인을 취소하지 못했습니다. 다시 시도해 주세요.");
      }
    });
  };

  return (
    <span className={cn("flex shrink-0 flex-wrap items-center justify-end gap-x-2 gap-y-1", className)}>
      {/* 줄 위에 겹쳐 놓일 때도 읽히게 바탕을 깐다. */}
      {error ? <ErrorText role="alert" className="max-w-72 bg-background px-2 py-1 text-xs">{error}</ErrorText> : null}
      <button
        type="button"
        onClick={() => change(!acked)}
        disabled={isPending}
        aria-busy={isPending || undefined}
        aria-label={acked ? `${label} 디깅 확인 취소` : `${label} 디깅 확인함으로 표시`}
        className={DIGGING_ACK_KEY_CLASS}
      >
        {acked ? null : <Check className="size-[13px]" strokeWidth={1.8} aria-hidden="true" />}
        {acked ? "확인 취소" : "확인"}
      </button>
    </span>
  );
}
