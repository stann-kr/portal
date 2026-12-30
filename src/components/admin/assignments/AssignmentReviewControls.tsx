/**
 * @file src/components/admin/assignments/AssignmentReviewControls.tsx
 * @description 과제 "확인함"(AssignmentAck 보드) 화면 조각.
 * - AssignmentReviewStatusRow: Stann 과제 상세 머리의 상태 줄(피드백 대기 + 확인함으로 표시 / 확인함 + 확인 취소 / 피드백 완료).
 * - AssignmentAcknowledgedNotice: 학생 과제 상세의 "Stann이 확인했습니다" 안내.
 * - QueueNextBar: 업무함에서 들어와 처리한 뒤 다음 피드백 대기(또는 미답변 질문)로 이어 주는 막대.
 */
"use client";

import { NotifyStudentsOption, useNotifyStudents } from "@/components/push/NotifyStudentsOption";
import { useState, useTransition } from "react";
import Link from "@/components/ui/app-link";
import { ArrowRight, Check } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useProgressRouter } from "@/components/app-shell/NavigationProgress";
import { setAssignmentReviewed } from "@/lib/actions/assignment-review";
import { getSubmissionReviewStatus } from "@/lib/assignment-submission";
import { formatKst } from "@/lib/kst-format";
import { ErrorText } from "@/components/ui/error-text";

const TIME = { hour: "2-digit", minute: "2-digit", hourCycle: "h23" } as const;

/** "11월 9일 08:20"(KST). */
export function formatReviewedAt(value: Date | string): string {
  return formatKst(value, { month: "long", day: "numeric", ...TIME });
}

function StatusDot({ className }: { className: string }) {
  return <span aria-hidden="true" className={`size-1.5 shrink-0 ${className}`} />;
}

export function AssignmentReviewStatusRow({
  assignmentId,
  feedbackCount,
  reviewedAt,
  submissionBasis,
}: {
  assignmentId: string;
  /** 지금 화면에 보이는 제출의 기준값. 그 사이 학생이 고친 제출을 확인함으로 두지 않게 함께 보낸다. */
  submissionBasis?: string;
  feedbackCount: number;
  reviewedAt: Date | string | null;
}) {
  const router = useProgressRouter();
  const [isPending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const push = useNotifyStudents();
  const status = getSubmissionReviewStatus({ feedbackCount, reviewedAt });

  const change = (reviewed: boolean) => {
    setError(null);
    startTransition(async () => {
      try {
        const result = await setAssignmentReviewed(assignmentId, reviewed, submissionBasis, reviewed ? push.mode : undefined);
        if (!result.success) {
          setError(result.error);
          return;
        }
        push.reset();
        router.refresh();
      } catch {
        setError(reviewed ? "확인함으로 표시하지 못했습니다. 다시 시도해 주세요." : "확인을 취소하지 못했습니다. 다시 시도해 주세요.");
      }
    });
  };

  return (
    <div className="flex flex-col gap-1.5">
      <div className="flex flex-wrap items-center gap-3">
        {status === "reviewed" ? (
          <span className="inline-flex items-center gap-1.5 text-ui text-secondary-foreground">
            <StatusDot className="bg-foreground" />
            피드백 완료 · <span className="font-mono tabular-nums">{feedbackCount}</span>
          </span>
        ) : status === "acknowledged" && reviewedAt ? (
          <>
            <span className="inline-flex items-center gap-1.5 text-ui text-foreground">
              <Check className="size-3.5" strokeWidth={1.8} aria-hidden="true" />
              확인함 · {formatReviewedAt(reviewedAt)}
            </span>
            <button
              type="button"
              onClick={() => change(false)}
              disabled={isPending}
              aria-busy={isPending || undefined}
              className="inline-flex h-11 items-center bg-plate-key px-3 text-ui font-medium text-foreground hover:bg-plate-key-hi focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50 md:h-8"
            >
              확인 취소
            </button>
          </>
        ) : (
          <>
            <span className="inline-flex items-center gap-1.5 text-ui text-secondary-foreground">
              <StatusDot className="bg-item-note" />
              피드백 대기
            </span>
            <NotifyStudentsOption choice={push} disabled={isPending} />
            <Button
              type="button"
              variant="outline"
              onClick={() => change(true)}
              pending={isPending}
              className="max-md:h-11 font-medium"
            >
              {isPending ? null : <Check className="size-3.5" strokeWidth={1.8} aria-hidden="true" />}
              확인함으로 표시
            </Button>
          </>
        )}
      </div>
      {error ? <ErrorText role="alert" className="text-xs">{error}</ErrorText> : null}
    </div>
  );
}

export function AssignmentAcknowledgedNotice({ reviewedAt }: { reviewedAt: Date | string }) {
  return (
    <section aria-label="Stann 확인" className="flex flex-col gap-2.5 bg-panel p-4">
      <p className="inline-flex items-center gap-2 text-body font-medium">
        <Check className="size-3.5 shrink-0" strokeWidth={1.8} aria-hidden="true" />
        Stann이 확인했습니다 · {formatKst(reviewedAt, { month: "long", day: "numeric" })}
      </p>
      <p className="pl-[22px] text-ui leading-5 text-secondary-foreground">
        따로 남긴 피드백은 없습니다. 제출을 고치면 다시 피드백 대기로 돌아갑니다.
      </p>
    </section>
  );
}

export type QueueNext = {
  remaining: number;
  next: { href: string; label: string } | null;
  queueHref: string;
};

const QUEUE_NEXT_LABELS = {
  assignment: { nav: "다음 피드백 대기", remaining: "남은 피드백 대기", done: "피드백 대기를 모두 처리했습니다" },
  qna: { nav: "다음 미답변 질문", remaining: "남은 미답변 질문", done: "미답변 질문을 모두 처리했습니다" },
} as const;

/** 업무함에서 연 과제·Q&A를 처리한 뒤 업무함 순서의 다음 항목으로 이어 준다(캔버스 AssignmentAck·UxReview1120Admin ①). */
export function QueueNextBar({ queueNext, kind = "assignment" }: { queueNext: QueueNext; kind?: keyof typeof QUEUE_NEXT_LABELS }) {
  const labels = QUEUE_NEXT_LABELS[kind];
  return (
    <nav
      aria-label={labels.nav}
      className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 bg-panel px-4 py-3 md:max-w-[760px]"
    >
      {queueNext.next ? (
        <>
          <span className="text-ui text-secondary-foreground">
            {labels.remaining} <span className="font-mono tabular-nums text-foreground">{queueNext.remaining}</span>건
          </span>
          <Link
            href={queueNext.next.href}
            className="inline-flex h-11 min-w-0 items-center gap-1.5 bg-primary px-3 text-ui font-medium text-primary-foreground transition-colors duration-[var(--duration-fast)] hover:bg-primary/88 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 motion-reduce:transition-none md:h-8"
          >
            <span className="truncate">다음: {queueNext.next.label}</span>
            <ArrowRight className="size-3.5 shrink-0" strokeWidth={1.8} aria-hidden="true" />
          </Link>
        </>
      ) : (
        <span className="text-ui text-secondary-foreground">
          {labels.done} ·{" "}
          <Link href={queueNext.queueHref} className="inline-flex h-11 items-center gap-1 font-medium text-foreground hover:text-secondary-foreground md:h-auto">
            업무함으로 <span aria-hidden="true">→</span>
          </Link>
        </span>
      )}
    </nav>
  );
}
