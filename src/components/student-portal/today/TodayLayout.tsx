import Link from "next/link";
import type { ReactNode } from "react";
import { formatKst } from "@/lib/kst-format";
import { buildNoteCreateHref } from "@/lib/note-create-route";
import { buildQnaListHref } from "@/lib/qna-routes";
import { cn } from "@/lib/utils";
import { SkeletonLines, SkeletonRows, SkeletonText } from "@/components/ui/skeleton";
import { AgendaPlaceholder } from "./AgendaRow";
import { QuickActions } from "./QuickActions";
import { WithinPageLink } from "./WithinPageLink";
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
const NOTES_HREF = "/dashboard/student/notes";
const ANNOUNCEMENTS_HREF = "/community?boardType=ANNOUNCEMENT";

/**
 * 좁은 화면은 한 줄(오늘 → 할 일 → 최근 노트 → 다가오는 일정 → 공지), 넓은 화면은 두 열(Main·MobileHome 보드).
 * 좁은 화면에서는 두 열 묶음을 풀어(`contents`) 문서 순서 그대로 한 줄로 놓는다.
 */
const COLUMN_CLASS = "contents @min-[816px]:flex @min-[816px]:min-w-0 @min-[816px]:flex-col @min-[816px]:gap-10";

type Layout = "narrow" | "wide";
const LAYOUT_ONLY_CLASS: Record<Layout, string> = { narrow: "@min-[816px]:hidden", wide: "@max-[816px]:hidden" };

export const newNoteHref = buildNoteCreateHref({
  pathname: "/dashboard/student/notes/new",
  returnTo: TODAY_PATH,
  returnFallback: TODAY_PATH,
});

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
  // 좁은 화면 순서(오늘 → 할 일 → 최근 노트 → 다가오는 일정 → 공지)가 넓은 화면의 두 열을 오가므로,
  // 할 일·다가오는 일정은 폭마다 한 벌만 보이게 두 번 둔다. 숨은 벌은 display:none이라 읽기·Tab 순서에 들어가지 않는다.
  const renderUpcoming = (layout: Layout) => (
    <LedgerSection labelledBy={`upcoming-heading-${layout}`} className={LAYOUT_ONLY_CLASS[layout]}>
      <LedgerSectionHeader
        id={`upcoming-heading-${layout}`}
        title="다가오는 일정"
        aside={<span className={LEDGER_HEADER_NOTE_CLASS}>7일</span>}
      />
      {data ? data.upcoming(layout) : <AgendaPlaceholder variant="upcoming" />}
    </LedgerSection>
  );

  const renderTodo = (layout: Layout) => (
    <LedgerSection labelledBy={`todo-heading-${layout}`} className={LAYOUT_ONLY_CLASS[layout]}>
      <LedgerSectionHeader
        id={`todo-heading-${layout}`}
        title="할 일"
        count={data ? data.todoCount || undefined : <SkeletonText className="w-[1ch]" />}
        aside={
          <Link prefetch={data ? undefined : false} href={buildQnaListHref(TODAY_PATH)} className={cn(LEDGER_HEADER_LINK_CLASS, "hidden md:flex")}>
            전체 Q&A
          </Link>
        }
      />
      {data ? data.todo : <ul><SkeletonRows count={5} className={TODO_ROW_CLASS}><SkeletonLines /></SkeletonRows></ul>}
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
          <QuickActions pending={!data} newNoteHref={newNoteHref} returnTo={TODAY_PATH} />
        </header>
        {data?.notices}

        <div className="flex flex-col gap-7 @min-[816px]:flex-row @min-[816px]:items-start @min-[816px]:gap-x-14">
          <div className={cn(COLUMN_CLASS, "@min-[816px]:flex-[2_1_480px]")}>
            <LedgerSection labelledBy="today-agenda-heading">
              <LedgerSectionHeader
                id="today-agenda-heading"
                title="오늘"
                count={data ? data.agendaCount || undefined : <SkeletonText className="w-[1ch]" />}
                aside={
                  <WithinPageLink prefetch={data ? undefined : false} href={CALENDAR_HREF} className={LEDGER_HEADER_LINK_CLASS}>
                    <span className="md:hidden">캘린더</span>
                    <span className="hidden md:inline">캘린더 열기</span>
                  </WithinPageLink>
                }
              />
              {data ? data.agenda : <AgendaPlaceholder variant="today" />}
            </LedgerSection>

            {renderTodo("narrow")}
            {renderUpcoming("wide")}

            <LedgerSection labelledBy="recent-notes-heading">
              <LedgerSectionHeader
                id="recent-notes-heading"
                title="최근 노트"
                aside={<Link prefetch={data ? undefined : false} href={NOTES_HREF} className={LEDGER_HEADER_LINK_CLASS}>모든 노트</Link>}
              />
              {data ? data.notes : <ul><SkeletonRows className={RECENT_ROW_CLASS}><span className="text-body"><SkeletonText className="w-40" /></span></SkeletonRows></ul>}
            </LedgerSection>
          </div>

          <div className={cn(COLUMN_CLASS, "@min-[816px]:flex-[1_1_280px]")}>
            {renderTodo("wide")}
            {renderUpcoming("narrow")}

            <LedgerSection labelledBy="announcement-heading">
              <LedgerSectionHeader
                id="announcement-heading"
                title="공지"
                aside={<Link prefetch={data ? undefined : false} href={ANNOUNCEMENTS_HREF} className={LEDGER_HEADER_LINK_CLASS}>전체</Link>}
              />
              {data ? data.announcements : <ul><SkeletonRows className={POST_ROW_CLASS}><SkeletonLines /></SkeletonRows></ul>}
            </LedgerSection>
          </div>
        </div>
      </div>
    </div>
  );
}
