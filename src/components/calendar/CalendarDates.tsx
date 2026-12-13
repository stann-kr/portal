import { Fragment } from "react";
import { SkeletonBar } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";
import { isInMonth, monthGridWeeks, monthOf, WEEKDAYS, weekKeys, weekStartKey } from "./calendar-dates";

export const WEEK_START_HOUR = 10;

export function calendarHour(hour: number) {
  return `${String(hour).padStart(2, "0")}:00`;
}

/** FullCalendar와 첫 응답의 주 머리에 같은 요일·날짜를 쓴다. */
export function WeekdayTitle({ weekday, day }: { weekday: string; day: number }) {
  return (
    <span className="calendar-dayhead">
      <span>{weekday}</span>
      <span className="calendar-dayhead-num">{day}</span>
    </span>
  );
}

/**
 * 데이터와 FullCalendar가 도착하기 전에도 주소가 정한 실제 달을 그린다.
 * 월의 주 수는 점 달력과 같은 달력 함수에서, 칸 높이와 글꼴은 실제 달력의 CSS에서 온다.
 */
export function MonthDates({ activeDate, today }: { activeDate: string; today: string }) {
  const month = monthOf(activeDate);
  return (
    <div aria-hidden="true" className="fc-dayGridMonth-view grid grid-cols-7 border-l border-t border-border">
      {WEEKDAYS.map((weekday) => (
        <div key={weekday} className="fc-col-header-cell border-b border-r border-border leading-normal">
          <span className="fc-col-header-cell-cushion">{weekday}</span>
        </div>
      ))}
      {monthGridWeeks(month).flatMap((dates) => dates.map((date, column) => (
        <div key={date} className={cn(
          "fc-daygrid-day border-b border-r border-border",
          column === 0 && "fc-day-sun", column === 6 && "fc-day-sat",
          date === today && "fc-day-today", !isInMonth(date, month) && "fc-day-other",
        )}>
          <div className="fc-daygrid-day-frame">
            <span className="fc-daygrid-day-number">{Number(date.slice(-2))}</span>
            <SkeletonBar className="mx-1 mt-1 h-2 w-1/2" />
          </div>
        </div>
      )))}
    </div>
  );
}

/** 주 보기에도 시간 축을 먼저 둔다. 최종 보기와 똑같이 30분 슬롯 두 개가 한 시간이다. */
export function WeekDates({ activeDate, today }: { activeDate: string; today: string }) {
  const days = weekKeys(weekStartKey(activeDate));
  return (
    <div aria-hidden="true" className="fc-timeGridWeek-view absolute inset-0 grid grid-cols-[auto_repeat(7,minmax(0,1fr))] content-start overflow-hidden border-y border-border">
      <span className="border-b border-border" />
      {days.map((date, i) => (
        <div key={date} className={cn("fc-col-header-cell border-b border-l border-border leading-normal", date === today && "fc-day-today")}>
          <WeekdayTitle weekday={WEEKDAYS[i]} day={Number(date.slice(-2))} />
        </div>
      ))}
      <span className="fc-timegrid-axis-cushion border-b border-border">종일</span>
      {days.map((date) => (
        <div key={date} className="fc-daygrid-body border-b border-l border-border">
          <div className="fc-daygrid-day-frame"><SkeletonBar className="mx-1 mt-1 h-2 w-1/2" /></div>
        </div>
      ))}
      {Array.from({ length: 24 - WEEK_START_HOUR }, (_, i) => (
        <Fragment key={i}>
          <span className="fc-timegrid-slot-label-cushion">{calendarHour(i + WEEK_START_HOUR)}</span>
          {days.map((date) => (
            <div key={date} className={cn("fc-timegrid-col border-b border-l border-muted", date === today && "fc-day-today")}>
              <div className="fc-timegrid-slot" />
              <div className="fc-timegrid-slot" />
            </div>
          ))}
        </Fragment>
      ))}
    </div>
  );
}
