/**
 * @file src/components/calendar/CalendarEventChip.tsx
 * @description 통합 캘린더 칸 안의 항목. 월 칸은 점·시각·제목 한 줄(24px), 주 칸 시간 블록은
 * 점·시간 범위 줄과 제목 줄(캔버스 Calendar·CalendarWeek 보드).
 */
import type { EventContentArg } from "@fullcalendar/core";
import { UNIFIED_ITEM_TYPE_LABELS, UnifiedItemStudentChip } from "@/components/ui/unified-item-type";
import type { UnifiedItemType } from "@/lib/utils/unifiedItemUtils";

type ChipProps = {
  itemType?: unknown;
  movable?: unknown;
  timeLabel?: unknown;
  timeRangeLabel?: unknown;
  overlapCount?: number;
  accessibleName?: string;
  /** 관리자 일정 "전체 학생"에서만 채우는 학생 이름. */
  studentLabel?: unknown;
};

function isUnifiedItemType(value: unknown): value is UnifiedItemType {
  return typeof value === "string" && Object.hasOwn(UNIFIED_ITEM_TYPE_LABELS, value);
}

function CalendarEventChip({ arg }: { arg: EventContentArg }) {
  const props = arg.event.extendedProps as ChipProps;
  if (props.overlapCount) {
    return (
      <span aria-hidden="true" className="calendar-chip calendar-chip-overlap">
        <span>겹친 일정</span>
        <strong>{props.overlapCount}개</strong>
      </span>
    );
  }
  const itemType = isUnifiedItemType(props.itemType) ? props.itemType : null;
  const timeLabel = typeof props.timeLabel === "string" ? props.timeLabel : null;
  const timeRange = typeof props.timeRangeLabel === "string" ? props.timeRangeLabel : timeLabel;
  const dot = itemType ? <span className="calendar-chip-dot" aria-hidden="true" /> : null;
  const movable = props.movable === true ? "true" : undefined;
  const studentChip = typeof props.studentLabel === "string" && props.studentLabel
    ? <UnifiedItemStudentChip label={props.studentLabel} className="h-4 px-[3px] text-[10px]" />
    : null;

  // 주 보기의 시간 블록: 첫 줄에 점과 시간 범위, 둘째 줄에 제목.
  if (arg.view.type.startsWith("timeGrid") && !arg.event.allDay) {
    return (
      <span className="calendar-chip calendar-chip-block" data-movable={movable} aria-hidden={props.accessibleName ? true : undefined}>
        <span className="calendar-chip-line">
          {dot}
          {timeRange ? <span className="calendar-chip-time">{timeRange}</span> : null}
          {studentChip}
        </span>
        <span className="calendar-chip-title">{arg.event.title}</span>
      </span>
    );
  }

  return (
    <span className="calendar-chip" data-movable={movable} aria-hidden={props.accessibleName ? true : undefined}>
      {dot}
      {timeLabel && !arg.event.allDay ? <span className="calendar-chip-time">{timeLabel}</span> : null}
      {studentChip}
      <span className="calendar-chip-title">{arg.event.title}</span>
    </span>
  );
}

/**
 * 주 보기에서 칸을 고를 때 FullCalendar가 그리는 선택 미리보기(mirror)는 항목 정보가 없으므로
 * 기본 렌더를 쓰고, CSS가 점선 선택 블록으로 그린다.
 */
export function renderCalendarEventContent(arg: EventContentArg) {
  if (arg.isMirror && !isUnifiedItemType((arg.event.extendedProps as ChipProps).itemType)) return true;
  const { accessibleName } = arg.event.extendedProps as ChipProps;
  return (
    <>
      {accessibleName ? <span className="sr-only">{accessibleName}</span> : null}
      <CalendarEventChip arg={arg} />
    </>
  );
}
