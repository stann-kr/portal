import type { ReactNode } from "react";
import Link from "next/link";
import { ADMIN_ASSIGNMENTS_HREF } from "@/components/app-shell/navigation";
import { LEDGER_HEADER_LINK_CLASS, LEDGER_ROW_CLASS, LedgerSection, LedgerSectionHeader } from "@/components/student-portal/today/HomeSection";
import { SkeletonRows, SkeletonText } from "@/components/ui/skeleton";
import { ADMIN_WORK_QUEUE_PATH, type getAdminWorkQueue } from "@/lib/admin-work-queue";
import { formatKst } from "@/lib/kst-format";
import { buildQnaListHref } from "@/lib/qna-routes";
import { cn } from "@/lib/utils";

/**
 * 업무함 목록 행(AdminWork·MobileAdminWork 보드): 넓은 화면은 학생(56px) · 제목 · 값 한 줄 52px,
 * 좁은 화면은 제목 아래 학생과 값 두 줄. DOM은 제목 → 학생 → 값 순서로 읽힌다.
 */
export const QUEUE_ROW_CLASS = cn(
  LEDGER_ROW_CLASS,
  "flex flex-wrap items-center gap-x-2 gap-y-0.5 py-3 md:h-13 md:flex-nowrap md:gap-x-3 md:px-1 md:py-0",
);

export const LESSON_GRID_CLASS = "grid grid-cols-[repeat(auto-fit,minmax(min(400px,100%),1fr))] gap-x-14";

function QueueRows() {
  return (
    <ul>
      <SkeletonRows className={QUEUE_ROW_CLASS}>
        <span className="basis-full text-md md:flex-1 md:basis-auto md:text-body"><SkeletonText className="w-[60%]" /></span>
        <span className="text-ui md:order-first md:w-14"><SkeletonText className="w-12" /></span>
      </SkeletonRows>
    </ul>
  );
}

type WorkData = {
  metrics: ReturnType<typeof getAdminWorkQueue>["metrics"];
  banner: ReactNode;
  mentions: ReactNode;
  questions: ReactNode;
  feedback: ReactNode;
  lessons: ReactNode;
  onOpenSchedule: () => void;
  toast: ReactNode;
};

export function WorkQueueLayout({ referenceTime, data }: { referenceTime: Date; data?: WorkData }) {
  const metrics = [
    { label: "미답변 질문", value: data?.metrics.openThreadCount },
    { label: "피드백 대기", value: data?.metrics.pendingFeedbackCount },
    { label: "7일 내 레슨", value: data?.metrics.upcomingLessonCount },
    { label: "전체 학생", value: data?.metrics.studentCount },
  ];

  return (
    <div className="px-5 pb-8 pt-6 md:px-[clamp(20px,4.5vw,64px)] md:pb-20 md:pt-14">
      <div className="flex max-w-[1040px] flex-col gap-7 md:gap-10 md:mx-auto">
        {data?.banner}
        <header className="flex flex-col gap-1.5 md:gap-2">
          <p className="font-mono text-xs text-muted-foreground">{formatKst(referenceTime, { month: "long", day: "numeric", weekday: "long" })}</p>
          <h1 className="text-mobile-title font-semibold tracking-display text-foreground md:text-display">오늘 처리할 일</h1>
          <dl className="mt-[22px] grid grid-cols-2 gap-x-5 border-t border-border md:mt-2 md:flex md:flex-wrap md:gap-x-7 md:gap-y-2 md:border-0">
            {metrics.map((metric) => (
              <div
                key={metric.label}
                className="flex flex-col gap-0.5 border-b border-muted py-3 md:flex-row md:gap-2 md:border-0 md:py-0 md:text-ui"
              >
                <dt className="text-xs text-muted-foreground md:text-ui">{metric.label}</dt>
                <dd className="font-mono text-xl font-medium tabular-nums text-foreground md:text-ui">{metric.value ?? <SkeletonText className="w-[1ch]" />}</dd>
              </div>
            ))}
          </dl>
        </header>

        {data?.mentions}

        <div className="flex flex-col gap-7 md:flex-row md:flex-wrap md:gap-x-14 md:gap-y-10">
          <LedgerSection labelledBy="open-qna-heading" className="md:flex-[1_1_400px]">
            <LedgerSectionHeader
              id="open-qna-heading"
              title="미답변 Q&A"
              count={<span className="md:hidden">{data?.metrics.openThreadCount}</span>}
              aside={
                <Link prefetch={data ? undefined : false} href={buildQnaListHref(ADMIN_WORK_QUEUE_PATH)} className={cn(LEDGER_HEADER_LINK_CLASS, "min-w-11 justify-end")}>
                  전체 Q&A
                </Link>
              }
            />
            {data ? data.questions : <QueueRows />}
          </LedgerSection>

          <LedgerSection labelledBy="pending-feedback-heading" className="md:flex-[1_1_400px]">
            <LedgerSectionHeader
              id="pending-feedback-heading"
              title="피드백 대기"
              count={<span className="md:hidden">{data?.metrics.pendingFeedbackCount}</span>}
              aside={
                <Link prefetch={data ? undefined : false} href={ADMIN_ASSIGNMENTS_HREF} className={cn(LEDGER_HEADER_LINK_CLASS, "min-w-11 justify-end")}>
                  전체 과제
                </Link>
              }
            />
            {data ? data.feedback : <QueueRows />}
          </LedgerSection>
        </div>

        <LedgerSection labelledBy="upcoming-lesson-heading">
          <LedgerSectionHeader
            id="upcoming-lesson-heading"
            title="다가오는 레슨"
            count={<span className="md:hidden">{data?.metrics.upcomingLessonCount}</span>}
            aside={
              <button type="button" className={cn(LEDGER_HEADER_LINK_CLASS, "min-w-11 justify-end")} onClick={data?.onOpenSchedule}>
                일정 열기
              </button>
            }
          />
          {data ? data.lessons : (
            <ul className={LESSON_GRID_CLASS}><SkeletonRows className="flex h-12 items-center border-b border-muted md:h-13" /></ul>
          )}
        </LedgerSection>
      </div>
      {data?.toast}
    </div>
  );
}
