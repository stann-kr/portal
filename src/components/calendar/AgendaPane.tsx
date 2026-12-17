/**
 * @file src/components/calendar/AgendaPane.tsx
 * @description 노트 옆 보조 칸의 학생 7일 일정(읽기 전용): DB 내부 일정만 표시(외부 캘린더 feed 호출 0, 회차 생성 0).
 * 주 전후 이동(±365일 범위 내)과 일별 목록, 선택한 항목의 읽기 전용 요약·정식 화면 링크를 제공한다.
 */
"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { ChevronLeft, ChevronRight, X } from "lucide-react";
import { CalendarAgendaRow } from "@/components/calendar/CalendarAgendaRow";
import { formatDayHeading, formatItemTime, getItemDateKey } from "@/components/calendar/calendar-dates";
import { Button } from "@/components/ui/button";
import { getUnifiedItemKindLabel } from "@/components/ui/unified-item-type";
import {
  AGENDA_MAX_ITEMS,
  PANE_EMPTY_MESSAGES,
  canShiftAgendaWeek,
  kstWeekStartKey,
  shiftKstDateKey,
} from "@/lib/pane-views";
import { buildAdminStudentDetailHref } from "@/lib/student-space-routes";
import { describeRelativeDay, sortDayAgenda } from "@/lib/unified-item-views";
import { getUnifiedItemKey, type UnifiedItem } from "@/lib/utils/unifiedItemUtils";
import type { StudentAgendaPaneData } from "@/lib/actions/paneViews";

function itemCanonicalHref(item: UnifiedItem, studentId: string): string {
  const scheduleHref = `/dashboard/admin?section=schedule&student=${encodeURIComponent(studentId)}`;
  switch (item.source.entity) {
    case "PRIVATE_NOTE":
      return `/dashboard/notes/${encodeURIComponent(item.id)}?returnTo=${encodeURIComponent(scheduleHref)}`;
    case "ASSIGNMENT":
      return `/dashboard/student/assignments/${encodeURIComponent(item.id)}?returnTo=${encodeURIComponent(scheduleHref)}`;
    case "QNA_THREAD":
      return `/dashboard/qna/${encodeURIComponent(item.id)}?returnTo=${encodeURIComponent(scheduleHref)}`;
    case "DIGGING_TRACK":
      return buildAdminStudentDetailHref(studentId, "digging");
    case "ASSIGNMENT_TASK":
      return buildAdminStudentDetailHref(studentId, "assignments");
    case "LESSON":
    case "CALENDAR_EVENT":
    default: {
      const dayKey = getItemDateKey(item);
      return `${scheduleHref}&date=${encodeURIComponent(dayKey)}&item=${encodeURIComponent(getUnifiedItemKey(item))}`;
    }
  }
}

export function AgendaPane({
  agenda,
  pending,
  onNavigateWeek,
  onOpenNote,
  onOpenSubmission,
}: {
  agenda: StudentAgendaPaneData;
  pending: boolean;
  onNavigateWeek: (nextStartKey: string) => void;
  onOpenNote?: (noteId: string) => void;
  onOpenSubmission?: (assignmentId: string) => void;
}) {
  const [selectedKey, setSelectedKey] = useState<string | null>(null);
  const weekHeadingRef = useRef<HTMLHeadingElement>(null);
  const prevButtonRef = useRef<HTMLButtonElement>(null);
  const todayButtonRef = useRef<HTMLButtonElement>(null);
  const nextButtonRef = useRef<HTMLButtonElement>(null);
  const rowButtonsRef = useRef(new Map<string, HTMLButtonElement>());
  const lastNavControlRef = useRef<"prev" | "today" | "next" | null>(null);

  const grouped = useMemo(() => {
    const byDay = new Map<string, UnifiedItem[]>(agenda.days.map((day) => [day, []]));
    for (const item of agenda.items) {
      const key = getItemDateKey(item);
      byDay.get(key)?.push(item);
    }
    return agenda.days.map((day) => ({
      day,
      items: sortDayAgenda(byDay.get(day) ?? []),
    }));
  }, [agenda.days, agenda.items]);

  const selectedItem = selectedKey
    ? agenda.items.find((item) => getUnifiedItemKey(item) === selectedKey) ?? null
    : null;

  const canShiftPrev = canShiftAgendaWeek(agenda.startKey, -7, agenda.todayKey);
  const canShiftNext = canShiftAgendaWeek(agenda.startKey, 7, agenda.todayKey);
  const currentWeekStart = kstWeekStartKey(agenda.todayKey);
  const isCurrentWeek = agenda.startKey === currentWeekStart;
  const scheduleHref = `/dashboard/admin?section=schedule&student=${encodeURIComponent(agenda.studentId)}`;
  const daysWithItems = grouped.filter((entry) => entry.items.length > 0);

  // 주 이동 완료 뒤 누른 버튼이 끝 주·이번 주 상태가 되어 비활성화되면 주 제목으로 초점을 옮겨 초점 유실을 막는다.
  useEffect(() => {
    if (pending || !lastNavControlRef.current) return;
    const nav = lastNavControlRef.current;
    lastNavControlRef.current = null;
    const button = nav === "prev" ? prevButtonRef.current : nav === "next" ? nextButtonRef.current : todayButtonRef.current;
    const boundaryDisabled = (nav === "prev" && !canShiftPrev)
      || (nav === "next" && !canShiftNext)
      || (nav === "today" && isCurrentWeek);
    if (boundaryDisabled) {
      weekHeadingRef.current?.focus({ preventScroll: true });
    } else if (button && document.activeElement !== button) {
      button.focus({ preventScroll: true });
    }
  }, [pending, agenda.startKey, canShiftPrev, canShiftNext, isCurrentWeek]);

  const closeSelectedItem = () => {
    const returnKey = selectedKey;
    setSelectedKey(null);
    if (returnKey) {
      requestAnimationFrame(() => rowButtonsRef.current.get(returnKey)?.focus({ preventScroll: true }));
    }
  };

  return (
    <article className="grid min-w-0 gap-3.5">
      <header className="grid min-w-0 gap-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 ref={weekHeadingRef} tabIndex={-1} className="min-w-0 break-words text-base font-semibold text-foreground focus-visible:outline-ring">
            {formatDayHeading(agenda.startKey)} – {formatDayHeading(agenda.endKey)}
          </h3>
          <div className="flex items-center gap-1">
            <Button
              ref={prevButtonRef}
              type="button"
              variant="outline"
              size="sm"
              disabled={!canShiftPrev}
              aria-disabled={pending || !canShiftPrev}
              aria-label="이전 7일"
              onClick={() => {
                if (pending || !canShiftPrev) return;
                lastNavControlRef.current = "prev";
                setSelectedKey(null);
                onNavigateWeek(shiftKstDateKey(agenda.startKey, -7));
              }}
              className="min-h-11 min-w-11 px-2 aria-disabled:opacity-50 md:fine-hover:min-h-8 md:fine-hover:min-w-8"
            >
              <ChevronLeft className="size-4" strokeWidth={1.6} aria-hidden="true" />
            </Button>
            <Button
              ref={todayButtonRef}
              type="button"
              variant="outline"
              size="sm"
              disabled={isCurrentWeek}
              aria-disabled={pending || isCurrentWeek}
              onClick={() => {
                if (pending || isCurrentWeek) return;
                lastNavControlRef.current = "today";
                setSelectedKey(null);
                onNavigateWeek(currentWeekStart);
              }}
              className="min-h-11 aria-disabled:opacity-50 md:fine-hover:min-h-8"
            >
              이번 주
            </Button>
            <Button
              ref={nextButtonRef}
              type="button"
              variant="outline"
              size="sm"
              disabled={!canShiftNext}
              aria-disabled={pending || !canShiftNext}
              aria-label="다음 7일"
              onClick={() => {
                if (pending || !canShiftNext) return;
                lastNavControlRef.current = "next";
                setSelectedKey(null);
                onNavigateWeek(shiftKstDateKey(agenda.startKey, 7));
              }}
              className="min-h-11 min-w-11 px-2 aria-disabled:opacity-50 md:fine-hover:min-h-8 md:fine-hover:min-w-8"
            >
              <ChevronRight className="size-4" strokeWidth={1.6} aria-hidden="true" />
            </Button>
          </div>
        </div>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="text-xs text-muted-foreground">
            포탈에 저장된 일정만 표시합니다(외부 캘린더 제외).
          </p>
          <Link
            prefetch={false}
            href={scheduleHref}
            className="inline-flex min-h-11 items-center px-1 text-xs font-medium text-secondary-foreground hover:bg-plate-key hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring md:fine-hover:min-h-0"
          >
            정식 일정 화면 →
          </Link>
        </div>
      </header>

      {agenda.truncated ? (
        <p role="status" className="bg-background px-3 py-2 text-xs text-muted-foreground">
          이 7일의 일정이 많아 최대 {AGENDA_MAX_ITEMS}건만 표시했습니다. 전체 일정은 정식 일정 화면에서 확인해 주세요.
        </p>
      ) : null}

      {selectedItem ? (
        <section aria-label="선택한 일정 요약" className="grid min-w-0 gap-2 bg-background p-3.5">
          <div className="flex items-start justify-between gap-2">
            <div className="grid min-w-0 gap-0.5">
              <p className="text-xs text-muted-foreground">
                {formatDayHeading(getItemDateKey(selectedItem))} · {formatItemTime(selectedItem)} · {getUnifiedItemKindLabel(selectedItem)}
              </p>
              <h4 className="break-words text-body font-semibold text-foreground">{selectedItem.title}</h4>
            </div>
            <Button
              type="button"
              variant="ghost"
              size="icon"
              aria-label="선택한 일정 닫기"
              onClick={closeSelectedItem}
              className="min-h-11 min-w-11 shrink-0 md:fine-hover:min-h-8 md:fine-hover:min-w-8"
            >
              <X className="size-4" strokeWidth={1.6} aria-hidden="true" />
            </Button>
          </div>
          {typeof selectedItem.metadata.preview === "string" && selectedItem.metadata.preview ? (
            <p className="break-words text-ui text-secondary-foreground">{selectedItem.metadata.preview}</p>
          ) : null}
          {typeof selectedItem.metadata.description === "string" && selectedItem.metadata.description ? (
            <p className="whitespace-pre-wrap break-words text-ui text-secondary-foreground">{selectedItem.metadata.description}</p>
          ) : null}
          <div className="flex flex-wrap gap-2 pt-1">
            <Button asChild variant="outline" size="sm" className="min-h-11 md:fine-hover:min-h-8">
              <Link prefetch={false} href={itemCanonicalHref(selectedItem, agenda.studentId)}>정식 화면에서 열기</Link>
            </Button>
            {selectedItem.source.entity === "ASSIGNMENT" && onOpenSubmission ? (
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => onOpenSubmission(selectedItem.id)}
                className="min-h-11 md:fine-hover:min-h-8"
              >
                옆에서 제출 보기
              </Button>
            ) : null}
            {selectedItem.source.entity === "PRIVATE_NOTE" && onOpenNote ? (
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => onOpenNote(selectedItem.id)}
                className="min-h-11 md:fine-hover:min-h-8"
              >
                옆에서 노트 보기
              </Button>
            ) : null}
          </div>
        </section>
      ) : null}

      {daysWithItems.length === 0 ? (
        <p role="status" className="bg-background px-3.5 py-5 text-ui text-muted-foreground">
          {PANE_EMPTY_MESSAGES.agenda}
        </p>
      ) : (
        <div className="grid min-w-0 gap-3">
          {daysWithItems.map(({ day, items }) => {
            const relative = describeRelativeDay(day, agenda.todayKey);
            const isToday = day === agenda.todayKey;
            return (
              <section key={day} aria-labelledby={`pane-agenda-day-${day}`} className="grid min-w-0 gap-1">
                <div className="flex items-center gap-2 px-1 py-1">
                  <h4 id={`pane-agenda-day-${day}`} className="text-xs font-semibold text-secondary-foreground">
                    {formatDayHeading(day)}
                  </h4>
                  {isToday ? (
                    <span className="bg-highlight px-1.5 py-0.5 text-[11px] font-medium text-highlight-foreground">
                      오늘
                    </span>
                  ) : relative ? (
                    <span className="text-[11px] text-muted-foreground">{relative}</span>
                  ) : null}
                </div>
                <ul className="rows-alt bg-background">
                  {items.map((item) => {
                    const key = getUnifiedItemKey(item);
                    return (
                      <CalendarAgendaRow
                        key={key}
                        item={item}
                        showSpaceContext={false}
                        showTimeRange
                        compact
                        buttonRef={(node) => {
                          if (node) rowButtonsRef.current.set(key, node);
                          else rowButtonsRef.current.delete(key);
                        }}
                        onOpen={(clicked) => setSelectedKey(getUnifiedItemKey(clicked))}
                      />
                    );
                  })}
                </ul>
              </section>
            );
          })}
        </div>
      )}
    </article>
  );
}
