/**
 * @file src/components/student-portal/DailyListLayout.tsx
 * @description 일별 보기. 넓은 화면은 날짜별 묶음(캔버스 CalendarDaily: 오늘·내일 표시, 개수, 그날 추가),
 * 좁은 화면은 주 띠와 그 주의 날짜별 목록(MobileCalendar)이다.
 */
"use client";

import { useEffect, useInsertionEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { LocateFixed, Plus } from "lucide-react";
import {
  getUnifiedItemKey,
  type UnifiedItem,
  type UnifiedItemType,
} from "@/lib/utils/unifiedItemUtils";
import { UNIFIED_ITEM_TYPES } from "@/components/ui/unified-item-type";
import { SkeletonText } from "@/components/ui/skeleton";
import { CalendarAgendaRow, CalendarAgendaPlaceholder } from "@/components/calendar/CalendarAgendaRow";
import { formatAgendaHeading, groupItemsBySpannedDay, MobilePeriodBar } from "@/components/calendar/MobileMonthView";
import {
  formatDayHeading,
  formatMonthTitle,
  monthOf,
  shiftDateKey,
  todayKey as readTodayKey,
  weekKeys,
  weekStartKey,
} from "@/components/calendar/calendar-dates";
import {
  describeRelativeDay,
  findClosestDayKey,
  sortDayAgenda,
} from "@/lib/unified-item-views";
import { matchesCalendarPreset, type CalendarPreset } from "@/lib/calendar-section-contract";
import { EmptyState } from "@/components/ui/empty-state";
import { Button } from "@/components/ui/button";
import { formatKst } from "@/lib/kst-format";
import { cn } from "@/lib/utils";

const ALL_TYPES: ReadonlySet<UnifiedItemType> = new Set(UNIFIED_ITEM_TYPES);

export interface DailyListLayoutProps {
  /** 보이는 주가 바뀌면 그 주의 시작·끝(KST)을 알린다. 전체 학생 보기는 이걸로 읽지 않은 기간을 더 읽는다. */
  onVisibleRangeChange?: (start: Date, end: Date) => void;
  items: UnifiedItem[];
  selectedDate: string | null;
  onSelectedDateChange: (dateKey: string) => void;
  showSpaceContext: boolean;
  /** 관리자 일정 "전체 학생": 줄마다 종류 옆에 학생 이름. */
  showStudentChip?: boolean;
  /** 캘린더와 같은 빠른 만들기. 없으면 날짜별 추가를 숨긴다. */
  onCreate?: (dateKey: string, trigger: HTMLElement) => void;
  onOpen?: (item: UnifiedItem, dateKey: string) => void;
  /** 캘린더와 함께 쓰는 유형 필터. 없으면 모두 보인다. */
  visibleTypes?: ReadonlySet<UnifiedItemType>;
  preset?: CalendarPreset | null;
  filters?: ReactNode;
  mobileFilters?: ReactNode;
}

/** JS 스크롤은 전역 CSS의 움직임 줄이기 규칙을 따르지 않으므로 직접 확인한다. */
function scrollBehavior(): ScrollBehavior {
  return window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth";
}

function yearOf(dateKey: string): string {
  return dateKey.slice(0, 4);
}

export function DailyListLayout({
  items,
  selectedDate,
  onSelectedDateChange: setSelectedDay,
  onOpen,
  showSpaceContext,
  showStudentChip = false,
  onCreate,
  visibleTypes = ALL_TYPES,
  preset = null,
  filters,
  mobileFilters,
  onVisibleRangeChange,
}: DailyListLayoutProps) {
  const [todayKey] = useState(readTodayKey);
  const selectedDay = selectedDate ?? todayKey;
  const listRef = useRef<HTMLDivElement>(null);
  const mobileListRef = useRef<HTMLDivElement>(null);
  const pending = !onOpen;
  const canAdd = pending || Boolean(onCreate);

  const visible = useMemo(
    () => items.filter((item) => visibleTypes.has(item.type) && matchesCalendarPreset(item, preset)),
    [items, preset, visibleTypes],
  );
  const grouped = useMemo(() => groupItemsBySpannedDay(visible), [visible]);
  const sortedKeys = pending ? [selectedDay] : Array.from(grouped.keys());
  const jumpKey = findClosestDayKey(sortedKeys, todayKey);
  if (!pending && selectedDate && sortedKeys.length && !grouped.has(selectedDate)) sortedKeys.push(selectedDate);
  sortedKeys.sort((a, b) => b.localeCompare(a));
  // 월·주에서 날짜를 고른 뒤 일별로 오면 같은 날을 보인다. 목록의 키보드 초점은 빼앗지 않는다.
  useEffect(() => {
    if (pending || !selectedDate) return;
    listRef.current?.querySelector<HTMLElement>(`[data-day="${selectedDate}"]`)?.scrollIntoView({ block: "nearest" });
  }, [pending, selectedDate]);
  const currentYear = yearOf(todayKey);

  // 좁은 화면: 고른 날이 속한 주(일요일 시작). 항목이 있는 날과 고른 날만 묶음으로 보인다.
  const weekStart = weekStartKey(selectedDay);
  const week = weekKeys(weekStart);
  const weekEnd = week[6];
  const rangeChangeRef = useRef(onVisibleRangeChange);
  useInsertionEffect(() => {
    rangeChangeRef.current = onVisibleRangeChange;
  });
  useEffect(() => {
    rangeChangeRef.current?.(new Date(`${weekStart}T00:00:00+09:00`), new Date(`${weekEnd}T23:59:59.999+09:00`));
  }, [weekStart, weekEnd]);
  const mobileDays = week.filter((dateKey) => grouped.has(dateKey) || dateKey === selectedDay);
  const weekLabel = `${formatKst(new Date(`${weekStart}T12:00:00+09:00`), { month: "long", day: "numeric" })}부터 ${
    monthOf(weekEnd).month === monthOf(weekStart).month ? `${Number(weekEnd.slice(8))}일` : formatKst(new Date(`${weekEnd}T12:00:00+09:00`), { month: "long", day: "numeric" })
  }까지`;

  // 관리자 좁은 화면 일정은 기간 줄에 그 주를 보인다(MobileAdminSchedule "10월 25일 – 31일").
  const weekRangeTitle = `${formatKst(new Date(`${weekStart}T12:00:00+09:00`), { month: "long", day: "numeric" })} – ${
    monthOf(weekEnd).month === monthOf(weekStart).month ? `${Number(weekEnd.slice(8))}일` : formatKst(new Date(`${weekEnd}T12:00:00+09:00`), { month: "long", day: "numeric" })
  }`;

  const selectMobileDay = (dateKey: string) => {
    setSelectedDay(dateKey);
    requestAnimationFrame(() => {
      mobileListRef.current
        ?.querySelector<HTMLElement>(`[data-day="${dateKey}"]`)
        ?.scrollIntoView({ block: "nearest", behavior: scrollBehavior() });
    });
  };

  return (
    <>
      {/* 넓은 화면: 날짜별 묶음 */}
      <div className="hidden md:flex md:flex-col md:gap-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          {jumpKey ? (
            <Button
              type="button"
              variant="outline"
              className="px-2.5"
              onClick={() => {
                const target = listRef.current?.querySelector<HTMLElement>(`[data-day="${jumpKey}"]`);
                setSelectedDay(jumpKey);
                target?.scrollIntoView({ block: "start", behavior: scrollBehavior() });
                target?.querySelector<HTMLElement>("h2")?.focus({ preventScroll: true });
              }}
            >
              <LocateFixed className="size-3.5" strokeWidth={1.6} aria-hidden="true" />
              {jumpKey === todayKey ? "오늘로 이동" : "가까운 날로 이동"}
            </Button>
          ) : <span />}
          {filters}
        </div>

        {sortedKeys.length === 0 ? (
          <EmptyState
            className="max-w-[880px] md:mx-auto"
            title={items.length === 0 ? "표시할 기록이 없습니다" : "필터에 맞는 기록이 없습니다"}
            description={items.length === 0
              ? "일정·노트·디깅·질문을 기록하면 날짜별로 모입니다."
              : "위의 유형 필터에서 숨긴 유형을 다시 켜 보세요."}
            action={canAdd && items.length === 0 ? (
              <Button type="button" variant="outline" onClick={(event) => onCreate?.(todayKey, event.currentTarget)}>
                <Plus className="size-3.5" aria-hidden="true" />
                오늘 항목 만들기
              </Button>
            ) : undefined}
          />
        ) : (
          <div className="flex max-w-[880px] flex-col gap-3 md:mx-auto" ref={listRef}>
            {sortedKeys.map((dateKey) => {
              const dayItems = sortDayAgenda(grouped.get(dateKey) ?? []);
              const relative = describeRelativeDay(dateKey, todayKey);
              const heading = `${yearOf(dateKey) !== currentYear ? `${yearOf(dateKey)}년 ` : ""}${formatDayHeading(dateKey)}`;
              return (
                <section key={dateKey} data-day={dateKey} aria-labelledby={`day-${dateKey}`} className="flex scroll-mt-4 flex-col">
                  <div className="band h-10 justify-between gap-3 pr-1.5 touch:h-12">
                    <h2
                      id={`day-${dateKey}`}
                      aria-current={dateKey === selectedDate ? "date" : undefined}
                      tabIndex={-1}
                      className="flex items-center gap-2 text-ui font-semibold tracking-[0.02em] text-foreground touch:min-h-11 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    >
                      {relative ? (
                        <span
                          className={cn(
                            "inline-flex h-5 items-center gap-1.5 px-1.5 text-xs font-medium",
                            relative === "오늘" ? "bg-background text-foreground" : "bg-background text-secondary-foreground",
                          )}
                        >
                          {/* 오늘 램프: 빨강은 오늘·지금·현재 위치에만(캔버스 FamilyLook1217) */}
                          {relative === "오늘" ? <span aria-hidden="true" className="size-1.5 shrink-0 bg-highlight" /> : null}
                          {relative}
                        </span>
                      ) : null}
                      {heading}
                      <span className="font-mono font-normal text-muted-foreground">{pending ? <SkeletonText className="w-5" /> : `${dayItems.length}개`}</span>
                    </h2>
                    {canAdd ? (
                      <button
                        type="button"
                        onClick={(event) => onCreate?.(dateKey, event.currentTarget)}
                        aria-label={`${heading}에 추가`}
                        className="inline-flex h-7 items-center gap-1 rounded-md px-2 touch:min-h-11 touch:min-w-11 text-xs text-muted-foreground transition-colors duration-[var(--duration-fast)] hover:bg-plate-key hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring motion-reduce:transition-none"
                      >
                        <Plus className="size-3" strokeWidth={1.8} aria-hidden="true" />
                        추가
                      </button>
                    ) : null}
                  </div>
                  {!pending && dayItems.length === 0 ? <p className="px-3.5 py-3 text-ui text-muted-foreground">이 날에는 항목이 없습니다.</p> : null}
                  <ul className="rows-alt flex flex-col">
                    {!onOpen ? <CalendarAgendaPlaceholder showStudentChip={showStudentChip} /> : dayItems.map((item) => (
                      <CalendarAgendaRow key={getUnifiedItemKey(item)} item={item} showSpaceContext={showSpaceContext} showStudentChip={showStudentChip} dayKey={dateKey} onOpen={(entry) => onOpen(entry, dateKey)} />
                    ))}
                  </ul>
                </section>
              );
            })}
          </div>
        )}
      </div>

      {/* 좁은 화면: 주 띠와 그 주의 날짜별 목록 */}
      <div className="md:hidden">
        <MobilePeriodBar
          title={showSpaceContext ? weekRangeTitle : formatMonthTitle(monthOf(selectedDay))}
          unit="주"
          onPrev={() => setSelectedDay(shiftDateKey(selectedDay, -7))}
          onNext={() => setSelectedDay(shiftDateKey(selectedDay, 7))}
          onToday={() => selectMobileDay(todayKey)}
        />
        {mobileFilters ? <div className="px-5 pb-1">{mobileFilters}</div> : null}
        <div role="group" aria-label={weekLabel} className="grid grid-cols-7 px-2 pb-2.5">
          {week.map((dateKey) => {
            const isToday = dateKey === todayKey;
            const isSelected = dateKey === selectedDay;
            const hasItems = grouped.has(dateKey);
            const date = new Date(`${dateKey}T12:00:00+09:00`);
            const weekday = formatKst(date, { weekday: "short" });
            return (
              <button
                key={dateKey}
                type="button"
                aria-label={`${formatKst(date, { month: "long", day: "numeric", weekday: "long" })}${isToday ? ", 오늘" : ""}${hasItems ? ", 항목 있음" : ""}`}
                aria-pressed={isSelected}
                onClick={() => selectMobileDay(dateKey)}
                className="flex h-[68px] flex-col items-center gap-1 rounded-touch pt-1 text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
              >
                <span className={cn("text-xs", isToday ? "font-medium text-foreground" : "text-muted-foreground")}>{weekday}</span>
                <span
                  className={cn(
                    "flex size-8 items-center justify-center font-mono text-body",
                    isToday && "bg-highlight font-medium text-highlight-foreground",
                    isSelected && !isToday && "bg-primary font-medium text-primary-foreground",
                  )}
                >
                  {Number(dateKey.slice(8))}
                </span>
                <span aria-hidden="true" className={cn("size-1", hasItems ? "bg-item-note" : "bg-transparent")} />
              </button>
            );
          })}
        </div>
        <div ref={mobileListRef} className="flex flex-col px-5 pb-8">
          {mobileDays.map((dateKey) => {
            const dayItems = sortDayAgenda(grouped.get(dateKey) ?? []);
            return (
              <section key={dateKey} data-day={dateKey} aria-labelledby={`mobile-day-${dateKey}`} className="flex scroll-mt-4 flex-col pt-5">
                <h2 id={`mobile-day-${dateKey}`} className="band mb-0.5 text-ui font-semibold tracking-[0.02em] text-foreground">
                  {formatAgendaHeading(dateKey, todayKey)}
                </h2>
                {pending || dayItems.length > 0 ? (
                  <ul className="rows-alt flex flex-col">
                    {!onOpen ? <CalendarAgendaPlaceholder showStudentChip={showStudentChip} showTimeRange={showSpaceContext} /> : dayItems.map((item) => (
                      <CalendarAgendaRow key={getUnifiedItemKey(item)} item={item} showSpaceContext={showSpaceContext} showStudentChip={showStudentChip} showTimeRange={showSpaceContext} dayKey={dateKey} onOpen={(entry) => onOpen(entry, dateKey)} />
                    ))}
                  </ul>
                ) : (
                  <p className="px-3.5 py-3 text-ui text-muted-foreground">이 날에는 항목이 없습니다.</p>
                )}
              </section>
            );
          })}
        </div>
      </div>

    </>
  );
}
