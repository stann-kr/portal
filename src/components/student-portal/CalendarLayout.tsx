import type { ReactNode, Ref } from "react";
import Link from "@/components/ui/app-link";
import { ChevronLeft, ChevronRight, FileText } from "lucide-react";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Button } from "@/components/ui/button";
import { MonthDates, WeekDates } from "@/components/calendar/CalendarDates";
import { SkeletonBar } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";
import type { CalendarWorkspaceRole } from "@/lib/calendar-section-contract";
import { formatMonthTitle, monthOf, shiftDateKey, weekStartKey } from "@/components/calendar/calendar-dates";
import type { CalendarGridView } from "./UnifiedCalendar";

/** 세그먼트 칸. 월·주는 같은 캘린더 보기(view=calendar) 안의 달력 모양이다. */
export type SegmentValue = "month" | "week" | "daily" | "all";

const SEGMENTS: ReadonlyArray<{ value: SegmentValue; label: string }> = [
  { value: "month", label: "월" },
  { value: "week", label: "주" },
  { value: "daily", label: "일별" },
  { value: "all", label: "전체" },
];

export const ALL_STUDENTS_NOTICE = "전체 학생의 포탈 일정입니다(외부 캘린더 제외).";

export function CalendarTabs({ segmentValue, handleSegmentChange, isCalendarFamily, children, fillWeek }: {
  segmentValue: SegmentValue;
  handleSegmentChange?: (value: string) => void;
  isCalendarFamily: boolean;
  fillWeek?: boolean;
  children: ReactNode;
}) {
  return (
    <Tabs
      value={segmentValue}
      onValueChange={handleSegmentChange}
      activationMode="manual"
      // 주 보기가 화면 영역을 채울 때 달력 말고 나머지 높이를 재는 기준(UnifiedCalendar weekFillHeight).
      data-calendar-page=""
      className={cn("flex flex-col", isCalendarFamily && "@container/calendar pb-8 md:gap-5 md:px-[clamp(20px,3vw,40px)] md:pb-10 md:pt-8", fillWeek && "md:min-h-[100dvh]")}
    >
      {children}
    </Tabs>
  );
}

export function CalendarHeader({ workspaceRole, headerSlot, calendarPanelId, allNotesHref, children, pending }: {
  workspaceRole: CalendarWorkspaceRole;
  headerSlot?: ReactNode;
  calendarPanelId: string;
  allNotesHref?: string;
  children: ReactNode;
  pending?: boolean;
}) {
  const pageTitle = workspaceRole === "admin" ? "일정" : "캘린더";
  return (
    <header className={cn(
      "flex flex-wrap items-center justify-between gap-4 px-5 pt-3 md:px-0 md:pt-0",
      workspaceRole === "admin" && "md:@max-[920px]/calendar:grid md:@max-[920px]/calendar:grid-cols-[minmax(0,1fr)_auto]",
    )}>
      <div className={cn(
        "flex w-full min-w-0 flex-col gap-2 md:w-auto md:flex-row md:flex-wrap md:items-center",
        workspaceRole === "admin" ? "md:gap-4 md:@max-[920px]/calendar:contents" : "md:gap-x-5 md:gap-y-2",
      )}>
        <h1 className="sr-only text-2xl font-semibold tracking-display md:not-sr-only">{pageTitle}</h1>
        <div className={cn(
          "flex min-w-0 flex-col gap-2 md:flex-row md:flex-wrap md:items-center md:gap-x-4",
          workspaceRole === "admin" && "md:@max-[920px]/calendar:col-span-2 md:@max-[920px]/calendar:row-start-2",
        )}>
          {workspaceRole === "admin" && headerSlot ? <div className="min-w-0">{headerSlot}</div> : null}
          <TabsList aria-label="보기" className="flex w-full md:inline-flex md:w-auto">
            {SEGMENTS.map(({ value, label }) => (
              <TabsTrigger
                key={value}
                value={value}
                className={value === "week" ? "hidden md:inline-flex" : undefined}
                {...(value === "month" || value === "week"
                  ? { id: `${calendarPanelId}-tab-${value}`, "aria-controls": calendarPanelId }
                  : {})}
              >
                {label}
              </TabsTrigger>
            ))}
          </TabsList>
        </div>
      </div>

      {allNotesHref ? (
        <Link
          prefetch={pending ? false : undefined}
          href={allNotesHref}
          className="inline-flex h-11 items-center gap-1.5 px-2 text-ui text-secondary-foreground transition-colors hover:bg-plate-key hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring md:ml-auto md:fine-hover:h-8 md:@max-[920px]/calendar:hidden"
        >
          <FileText className="size-3.5" strokeWidth={1.6} aria-hidden="true" />
          전체 노트 보기 <span aria-hidden="true">→</span>
        </Link>
      ) : null}
      <div className={cn(
        "hidden items-center gap-1 md:flex touch:gap-2",
        workspaceRole === "admin" && "md:@max-[920px]/calendar:col-start-2 md:@max-[920px]/calendar:row-start-1",
      )}>
        {children}
      </div>
    </header>
  );
}

/** 달력·목록 아래의 안내 한 줄(만드는 법·일정 범위). 표가 위로 올라오게 머리에는 두지 않는다. */
export function CalendarScope({ children, className }: { children: ReactNode; className?: string }) {
  return <div className={cn("text-xs text-muted-foreground", className)}>{children}</div>;
}

export function weekTitle(start: Date, last: Date, thisYear: number) {
  const startLabel = `${start.getUTCMonth() + 1}월 ${start.getUTCDate()}일`;
  const endLabel = last.getUTCMonth() === start.getUTCMonth()
    ? `${last.getUTCDate()}일`
    : `${last.getUTCMonth() + 1}월 ${last.getUTCDate()}일`;
  const year = start.getUTCFullYear() !== thisYear || last.getUTCFullYear() !== thisYear ? `${start.getUTCFullYear()}년 ` : "";
  return `${year}${startLabel} – ${endLabel}`;
}

export function initialPeriodTitle(view: CalendarGridView, activeDate: string, today: string) {
  if (view === "dayGridMonth") return formatMonthTitle(monthOf(activeDate));
  const start = weekStartKey(activeDate);
  return weekTitle(new Date(start), new Date(shiftDateKey(start, 6)), monthOf(today).year);
}

export function CalendarPeriod({ view, title, filters, navigate }: {
  view: CalendarGridView;
  title: string;
  filters?: ReactNode;
  navigate?: (direction: "prev" | "today" | "next") => void;
}) {
  const unit = view === "timeGridWeek" ? "주" : "달";
  const iconButton = "inline-flex size-11 items-center justify-center rounded-md text-secondary-foreground fine-hover:size-8 transition-colors duration-[var(--duration-fast)] hover:bg-plate-key hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring motion-reduce:transition-none";
  return (
    <div className={cn("hidden flex-wrap items-center justify-between gap-3", view === "timeGridWeek" ? "md:flex" : "md:@min-[700px]:flex")}>
      <div className="flex min-w-0 items-center gap-1 touch:gap-2">
        <h2 className="mr-3 min-w-0 truncate text-lg/[26px] font-semibold tracking-title" data-calendar-title aria-live="polite">
          {title || <SkeletonBar className="my-[3px] h-5 w-36" />}
        </h2>
        <button type="button" onClick={() => navigate?.("prev")} aria-label={`이전 ${unit}`} className={iconButton}>
          <ChevronLeft className="size-4" strokeWidth={1.8} aria-hidden="true" />
        </button>
        <Button type="button" variant="outline" className="px-2.5" onClick={() => navigate?.("today")}>
          오늘
        </Button>
        <button type="button" onClick={() => navigate?.("next")} aria-label={`다음 ${unit}`} className={iconButton}>
          <ChevronRight className="size-4" strokeWidth={1.8} aria-hidden="true" />
        </button>
      </div>
      {filters}
    </div>
  );
}

export const WEEK_MIN_HEIGHT = 560;

export function calendarGridDisplay(view: CalendarGridView) {
  return view === "timeGridWeek" ? "md:block" : "md:@min-[700px]:block";
}

/** 페이지 조회와 FullCalendar 코드 다운로드에 같은 달력 자리를 쓴다. */
export function CalendarGridFrame({ view, activeDate, today, gridRef, pending, weekHeight, canQuickCreate, children }: {
  view: CalendarGridView;
  gridRef?: Ref<HTMLDivElement>;
  activeDate: string;
  today: string;
  pending: boolean;
  weekHeight?: number | null;
  canQuickCreate?: boolean;
  children?: ReactNode;
}) {
  const gridDisplay = calendarGridDisplay(view);
  const week = view === "timeGridWeek";
  return (
    <div
      ref={gridRef}
      className={cn(
        "fc-custom fc-notion relative hidden",
        gridDisplay,
        canQuickCreate && "calendar-can-create",
        pending && week && "flex-1",
        pending && !week && "[&>.fc]:absolute [&>.fc]:inset-x-0 [&>.fc]:top-0",
      )}
      style={pending && week ? { minHeight: weekHeight ?? WEEK_MIN_HEIGHT } : undefined}
      aria-label="통합 일정 달력"
    >
      {pending && (week
        ? <WeekDates activeDate={activeDate} today={today} />
        : <MonthDates activeDate={activeDate} today={today} />)}
      {children}
    </div>
  );
}
