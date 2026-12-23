import type { ReactNode } from "react";
import { LedgerSection, LedgerSectionHeader } from "@/components/student-portal/today/HomeSection";
import { PageFrame, PageHeader } from "@/components/ui/page-frame";
import { KEY_CLASS, PRESS_ROW_CLASS } from "@/components/ui/plate";
import { SkeletonRows, SkeletonText } from "@/components/ui/skeleton";
import { formatKst } from "@/lib/kst-format";
import { cn } from "@/lib/utils";

/**
 * 업무함 목록 행(캔버스 Simplify1216 ②): 넓은 화면은 종류 · 학생 · 내용 · 행동 한 줄 52px,
 * 좁은 화면은 왼쪽 두 줄(학생 / 종류·내용)과 오른쪽 행동. 이름이 길어도 줄 구조는 같고 글자만 말줄임한다.
 */
export const WORK_ROW_CLASS = cn(
  // 줄무늬(짝수 줄 row 톤) + 판별 hover(ui/plate.ts): 홀수·짝수 줄 모두 hover 톤이 바탕·줄무늬와 다르다.
  "px-3.5 text-foreground even:bg-row",
  PRESS_ROW_CLASS,
  "flex items-center gap-x-2.5 py-3 md:min-h-13 md:gap-x-3.5 md:py-2",
);

/** 줄의 글자 묶음: 좁은 화면은 이름 / 내용 두 줄, 넓은 화면은 한 줄. */
export const WORK_TEXT_CLASS = "flex min-w-0 flex-1 flex-col gap-0.5 md:flex-row md:items-center md:gap-3.5";
export const WORK_NAME_CLASS = "min-w-0 truncate font-medium md:max-w-[40%] md:shrink-0";
export const WORK_META_CLASS = "min-w-0 truncate text-ui text-muted-foreground md:flex-1";

/** 줄 오른쪽 행동 버튼(메모·수업 열기·피드백 쓰기·답하기 등). 휴대폰은 누르는 곳 44px. */
export const WORK_ACTION_CLASS =
  `inline-flex h-11 shrink-0 items-center justify-center gap-1.5 whitespace-nowrap px-3.5 font-medium text-ui ${KEY_CLASS} transition-colors duration-[var(--duration-fast)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring motion-reduce:transition-none md:fine-hover:h-8`;

/** 주 행동(지금 할 수업의 "수업 열기"). */
export const WORK_PRIMARY_ACTION_CLASS = cn(WORK_ACTION_CLASS, "bg-foreground text-background hover:bg-foreground/90");

function SkeletonList() {
  return (
    <ul>
      <SkeletonRows className={WORK_ROW_CLASS}>
        <span className={WORK_TEXT_CLASS}>
          <span className={WORK_NAME_CLASS}><SkeletonText className="w-24" /></span>
          <span className={WORK_META_CLASS}><SkeletonText className="w-[55%]" /></span>
        </span>
        <span className="h-11 md:fine-hover:h-8" />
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
    <PageFrame>
        <PageHeader title="업무함" meta={formatKst(referenceTime, { month: "long", day: "numeric", weekday: "short" })} />
        {data?.banner}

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
      {data?.toast}
    </PageFrame>
  );
}
