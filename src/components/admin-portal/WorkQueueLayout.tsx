import type { ReactNode } from "react";
import { LedgerSection, LedgerSectionHeader } from "@/components/student-portal/today/HomeSection";
import { KEY_CLASS, PRESS_ROW_CLASS } from "@/components/ui/plate";
import { SkeletonRows, SkeletonText } from "@/components/ui/skeleton";
import { formatKst } from "@/lib/kst-format";
import { cn } from "@/lib/utils";

/**
 * 업무함 목록 행(캔버스 Simplify1216 ②): 넓은 화면은 종류 · 학생 · 내용 · 행동 한 줄 52px,
 * 좁은 화면은 종류·학생 아래 내용, 행동은 오른쪽. DOM은 종류 → 학생 → 내용 → 행동 순서로 읽힌다.
 */
export const WORK_ROW_CLASS = cn(
  // 줄무늬(짝수 줄 row 톤) + 판별 hover(ui/plate.ts): 홀수·짝수 줄 모두 hover 톤이 바탕·줄무늬와 다르다.
  "px-3.5 text-foreground even:bg-row",
  PRESS_ROW_CLASS,
  "flex flex-wrap items-center gap-x-2.5 gap-y-1 py-3 md:min-h-13 md:flex-nowrap md:gap-x-3.5 md:py-2",
);

/** 줄 오른쪽 행동 버튼(메모·수업 열기·피드백 쓰기·답하기 등). 휴대폰은 누르는 곳 44px. */
export const WORK_ACTION_CLASS =
  `inline-flex h-11 shrink-0 items-center justify-center gap-1.5 whitespace-nowrap px-3.5 font-medium text-ui ${KEY_CLASS} transition-colors duration-[var(--duration-fast)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring motion-reduce:transition-none md:fine-hover:h-8`;

/** 주 행동(지금 할 수업의 "수업 열기"). */
export const WORK_PRIMARY_ACTION_CLASS = cn(WORK_ACTION_CLASS, "bg-foreground text-background hover:bg-foreground/90");

function SkeletonList() {
  return (
    <ul>
      <SkeletonRows className={WORK_ROW_CLASS}>
        <span className="w-12"><SkeletonText className="w-10" /></span>
        <span className="min-w-0 flex-1"><SkeletonText className="w-[55%]" /></span>
      </SkeletonRows>
    </ul>
  );
}

type WorkData = {
  banner: ReactNode;
  lessonCount: number;
  lessons: ReactNode;
  workCount: number;
  /** 종류 칩(처리할 일 머리 옆). */
  chips: ReactNode;
  items: ReactNode;
  week: ReactNode;
  /** "이번 주 레슨" 머리 오른쪽 키(외부 캘린더 반영)와 그 결과 한 줄. */
  weekAside?: ReactNode;
  weekStatus?: ReactNode;
  toast: ReactNode;
};

export function WorkQueueLayout({ referenceTime, data }: { referenceTime: Date; data?: WorkData }) {
  return (
    <div className="px-5 pb-8 pt-6 md:px-[clamp(20px,4.5vw,64px)] md:pb-20 md:pt-14">
      <div className="flex max-w-[1040px] flex-col gap-8 md:mx-auto md:gap-10">
        {data?.banner}
        <header className="flex items-baseline gap-3">
          <h1 className="text-mobile-title font-semibold tracking-display text-foreground md:text-display">업무함</h1>
          <p className="label-ko text-muted-foreground">{formatKst(referenceTime, { month: "long", day: "numeric", weekday: "short" })}</p>
        </header>

        <LedgerSection labelledBy="today-lesson-heading">
          <LedgerSectionHeader
            id="today-lesson-heading"
            title="오늘 레슨"
            count={<span className="font-mono font-normal text-muted-foreground">{data ? data.lessonCount : <SkeletonText className="w-[1ch]" />}</span>}
          />
          {data ? data.lessons : <SkeletonList />}
        </LedgerSection>

        <LedgerSection labelledBy="work-items-heading">
          <div className="flex flex-col gap-2.5 pb-2.5">
            <LedgerSectionHeader
              id="work-items-heading"
              title="처리할 일"
              count={<span className="font-mono font-normal text-muted-foreground">{data ? data.workCount : <SkeletonText className="w-[1ch]" />}</span>}
            />
            {data?.chips}
          </div>
          {data ? data.items : <SkeletonList />}
        </LedgerSection>

        <LedgerSection labelledBy="week-lesson-heading">
          <LedgerSectionHeader id="week-lesson-heading" title="이번 주 레슨" aside={data?.weekAside} />
          {data?.weekStatus}
          {data ? data.week : <SkeletonText className="mt-3 w-[60%]" />}
        </LedgerSection>
      </div>
      {data?.toast}
    </div>
  );
}
