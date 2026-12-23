"use client";

import { useId, useState } from "react";
import { Ellipsis, Plus } from "lucide-react";
import { StudentFilterDropdown } from "@/components/admin-portal/StudentFilterDropdown";
import { CalendarTypeFilter } from "@/components/calendar/CalendarTypeFilter";
import { MobileMonthView } from "@/components/calendar/MobileMonthView";
import { todayKey } from "@/components/calendar/calendar-dates";
import { SkeletonText } from "@/components/ui/skeleton";
import { Button } from "@/components/ui/button";
import { UNIFIED_ITEM_TYPES } from "@/components/ui/unified-item-type";
import { ALL_STUDENTS_SCOPE } from "@/lib/admin-schedule-scope";
import { resolveCalendarPreset, resolveCalendarTab, resolveUnifiedItemType, type CalendarWorkspaceRole } from "@/lib/calendar-section-contract";
import { parseCalendarDateParam } from "@/lib/portal-location";
import { AllItemsLayout } from "./AllItemsLayout";
import { DailyListLayout } from "./DailyListLayout";
import {
  ALL_STUDENTS_NOTICE,
  CalendarGridFrame,
  calendarGridDisplay,
  CalendarHeader,
  CalendarPeriod,
  CalendarScope,
  CalendarTabs,
  initialPeriodTitle,
} from "./CalendarLayout";

const allTypes = new Set(UNIFIED_ITEM_TYPES);
const inert = () => {};

/** 주소와 현재 날짜만 쓴다. 이름·일정·연결 상태, 패널과 외부 동기화는 실제 조회 뒤에 붙는다. */
type CalendarAddress = { role: CalendarWorkspaceRole; search: URLSearchParams };

export function CalendarLoading(props: CalendarAddress) {
  const requested = props.search.get("view");
  const explicit = requested === resolveCalendarTab(requested, props.role);
  // 서버 응답에는 화면 폭이 없다. 기본 보기가 달라지는 경우에만 두 배치를 CSS로 고른다.
  if (explicit && (requested !== "calendar" || props.role === "student")) {
    return <CalendarView {...props} />;
  }
  return (
    <>
      <div className="hidden md:contents"><CalendarView {...props} /></div>
      <div className="contents md:hidden"><CalendarView {...props} narrow /></div>
    </>
  );
}

function CalendarView({ role, search, narrow }: CalendarAddress & { narrow?: boolean }) {
  const [today] = useState(todayKey);
  const id = useId();
  const admin = role === "admin";
  const allStudents = admin && (!search.get("student") || search.get("student") === ALL_STUDENTS_SCOPE);
  const requested = search.get("view");
  const resolved = resolveCalendarTab(requested, role);
  const view = requested === resolved ? resolved : narrow ? "daily" : "calendar";
  const grid = admin && !narrow ? "timeGridWeek" : "dayGridMonth";
  const segment = view === "daily" || view === "all" ? view : grid === "timeGridWeek" ? "week" : "month";
  const date = parseCalendarDateParam(search.get("date")) ?? today;
  const filterProps = { visibleTypes: allTypes, onToggle: inert, presetActive: Boolean(resolveCalendarPreset(search.get("preset"))) };
  const filters = <CalendarTypeFilter {...filterProps} />;
  const mobileFilters = <CalendarTypeFilter {...filterProps} variant="touch" className="-mr-5 pr-5" />;
  return (
    <CalendarTabs segmentValue={segment} isCalendarFamily fillWeek={segment === "week"}>
      <CalendarHeader
        pending
        workspaceRole={role}
        calendarPanelId={id}
        headerSlot={admin ? (
          <StudentFilterDropdown
            pending
            students={[]}
            allStudentsValue={ALL_STUDENTS_SCOPE}
            selectedStudentId={allStudents ? ALL_STUDENTS_SCOPE : ""}
            onStudentChange={inert}
          />
        ) : null}
      >
        <Button type="button" className="shrink-0">
          <Plus className="size-3.5" strokeWidth={1.8} aria-hidden="true" />
          {admin ? "레슨 예약" : "일정 추가"}
        </Button>
        {admin ? <Button type="button" variant="ghost" size="icon" aria-label="더 보기"><Ellipsis className="size-4" strokeWidth={1.6} /></Button> : null}
      </CalendarHeader>
      {view === "all" ? (
        <AllItemsLayout initialType={resolveUnifiedItemType(search.get("type"))} showSpaceContext={admin} showStudentChip={allStudents} />
      ) : view === "daily" ? (
        <DailyListLayout
          items={[]}
          selectedDate={date}
          onSelectedDateChange={inert}
          filters={filters}
          mobileFilters={mobileFilters}
          showSpaceContext={admin}
          showStudentChip={allStudents}
        />
      ) : (
        <div id={id} className="@container flex flex-1 flex-col md:gap-5">
          <CalendarPeriod view={grid} title={initialPeriodTitle(grid, date, today)} filters={filters} />
          <CalendarGridFrame view={grid} activeDate={date} today={today} pending />
          <CalendarScope className={`hidden ${calendarGridDisplay(grid)}`}><SkeletonText className="w-64" />{allStudents ? ` ${ALL_STUDENTS_NOTICE}` : null}</CalendarScope>
          {grid === "timeGridWeek" ? null : (
            <div className="md:@min-[700px]:hidden">
              <MobileMonthView
                pending
                items={[]}
                showSpaceContext={admin}
                showStudentChip={allStudents}
                selectedDate={date}
                onOpenItem={inert}
                onSelectedDateChange={inert}
                onCreateForDay={inert}
                filters={mobileFilters}
              />
            </div>
          )}
        </div>
      )}
      {allStudents && view !== "calendar" ? <CalendarScope className="mx-5 pb-8 md:mx-0 md:pb-0">{ALL_STUDENTS_NOTICE}</CalendarScope> : null}
    </CalendarTabs>
  );
}
