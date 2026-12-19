import Link from "next/link";
import { useId, type ReactNode } from "react";
import { formatKst } from "@/lib/kst-format";
import { cn } from "@/lib/utils";
import { SkeletonLines, SkeletonRows, SkeletonText } from "@/components/ui/skeleton";
import { AgendaPlaceholder } from "./AgendaRow";
import {
  LEDGER_HEADER_LINK_CLASS,
  LEDGER_HEADER_NOTE_CLASS,
  LedgerSection,
  LedgerSectionHeader,
  POST_ROW_CLASS,
  RECENT_ROW_CLASS,
  TODO_ROW_CLASS,
} from "./HomeSection";

export const TODAY_PATH = "/dashboard/student?section=today";
export const CALENDAR_HREF = "/dashboard/student?section=workspace";
const ANNOUNCEMENTS_HREF = "/community?boardType=ANNOUNCEMENT";

/**
 * 홈은 "오늘 할 것"이 맨 앞이다(캔버스 Simplify1216 ④). 좁은 화면은 한 줄(오늘 할 것 → 오늘 일정 → 다가오는 일정 → 최근 노트 → 공지),
 * 넓은 화면은 머리 아래 첫 줄부터 두 열이다: 왼쪽 열(오늘 할 것·오늘 일정·최근 노트)은 한 열 폭을 함께 쓰고, 오른쪽 열(다가오는 일정·공지)은
 * "오늘 할 것"과 같은 높이에서 시작한다(B-10, 오른쪽 위가 비던 배치). 좁은 화면에서는 두 열 묶음을 풀어(`contents`) 문서 순서 그대로 놓는다.
 * 사이드바와 같은 곳으로 가는 링크(캘린더 열기·모든 노트·전체 Q&A)와 빠른 기록 버튼은 두지 않는다. 만들기는 "+ 만들기"가 맡는다.
 */
const COLUMN_CLASS = "contents @min-[816px]:flex @min-[816px]:min-w-0 @min-[816px]:flex-col @min-[816px]:gap-10";

type Layout = "narrow" | "wide";
const LAYOUT_ONLY_CLASS: Record<Layout, string> = { narrow: "@min-[816px]:hidden", wide: "@max-[816px]:hidden" };

type TodayData = {
  name: string;
  banner: ReactNode;
  notices: ReactNode;
  summary: ReactNode;
  agendaCount: number;
  agenda: ReactNode;
  todoCount: number;
  todo: ReactNode;
  upcoming: (layout: Layout) => ReactNode;
  notes: ReactNode;
  announcements: ReactNode;
};

export function TodayLayout({ referenceTime, data }: { referenceTime: Date; data?: TodayData }) {
  // 숨은 작업 탭도 DOM에 남으므로 제목 id는 useId로 만든다(D-04).
  const headingId = useId();
  // 좁은 화면 순서(오늘 → 다가오는 일정 → 최근 노트 → 공지)가 넓은 화면의 두 열을 오가므로,
  // 다가오는 일정은 폭마다 한 벌만 보이게 두 번 둔다. 숨은 벌은 display:none이라 읽기·Tab 순서에 들어가지 않는다.
  const renderUpcoming = (layout: Layout) => (
    <LedgerSection labelledBy={`${headingId}-upcoming-${layout}`} className={LAYOUT_ONLY_CLASS[layout]}>
      <LedgerSectionHeader
        id={`${headingId}-upcoming-${layout}`}
        title="다가오는 일정"
        aside={<span className={LEDGER_HEADER_NOTE_CLASS}>7일</span>}
      />
      {data ? data.upcoming(layout) : <AgendaPlaceholder variant="upcoming" />}
    </LedgerSection>
  );

  return (
    <div className="px-5 pb-8 pt-6 md:px-[clamp(20px,4.5vw,64px)] md:pb-20 md:pt-14">
      <div className="@container flex max-w-[1040px] flex-col gap-7 md:gap-10 md:mx-auto">
        {data?.banner}
        <header className="flex flex-col gap-1.5 md:gap-2">
          <p className="font-mono text-xs text-muted-foreground">{formatKst(referenceTime, { month: "long", day: "numeric", weekday: "long" })}</p>
          <h1 className="break-words text-mobile-title font-semibold tracking-display text-foreground md:text-display">
            {data ? data.name : <SkeletonText className="w-16" />}님, 오늘의 흐름입니다.
          </h1>
          {data ? data.summary : (
            <p className="text-body text-secondary-foreground"><SkeletonText className="w-72" /></p>
          )}
        </header>
        {data?.notices}

        <div className="flex flex-col gap-7 @min-[816px]:flex-row @min-[816px]:items-start @min-[816px]:gap-x-14">
          <div className={cn(COLUMN_CLASS, "@min-[816px]:flex-[2_1_480px]")}>
            <LedgerSection labelledBy={`${headingId}-todo`}>
              <LedgerSectionHeader
                id={`${headingId}-todo`}
                title="오늘 할 것"
                count={data ? data.todoCount || undefined : <SkeletonText className="w-[1ch]" />}
              />
              {data ? data.todo : <ul><SkeletonRows count={5} className={TODO_ROW_CLASS}><SkeletonLines /></SkeletonRows></ul>}
            </LedgerSection>

            <LedgerSection labelledBy={`${headingId}-agenda`}>
              <LedgerSectionHeader
                id={`${headingId}-agenda`}
                title="오늘 일정"
                count={data ? data.agendaCount || undefined : <SkeletonText className="w-[1ch]" />}
              />
              {data ? data.agenda : <AgendaPlaceholder variant="today" />}
            </LedgerSection>

            {renderUpcoming("narrow")}

            <LedgerSection labelledBy={`${headingId}-notes`}>
              <LedgerSectionHeader id={`${headingId}-notes`} title="최근 노트" />
              {data ? data.notes : <ul><SkeletonRows className={RECENT_ROW_CLASS}><span className="text-body"><SkeletonText className="w-40" /></span></SkeletonRows></ul>}
            </LedgerSection>
          </div>

          <div className={cn(COLUMN_CLASS, "@min-[816px]:flex-[1_1_280px]")}>
            {renderUpcoming("wide")}

            <LedgerSection labelledBy={`${headingId}-announcements`}>
              <LedgerSectionHeader
                id={`${headingId}-announcements`}
                title="공지"
                aside={<Link prefetch={data ? undefined : false} href={ANNOUNCEMENTS_HREF} className={LEDGER_HEADER_LINK_CLASS}>전체 <span aria-hidden="true" className="ml-1">→</span></Link>}
              />
              {data ? data.announcements : <ul><SkeletonRows className={POST_ROW_CLASS}><SkeletonLines /></SkeletonRows></ul>}
            </LedgerSection>
          </div>
        </div>
      </div>
    </div>
  );
}
