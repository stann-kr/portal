/**
 * @file src/components/calendar/CalendarAgendaRow.tsx
 * @description 일별 목록과 좁은 화면 월·일별 보기의 한 줄: 시각 Mono · 유형 점 · 제목 · 종류.
 * 넓은 화면 44px(CalendarDaily), 좁은 화면 48px(MobileCalendar·MobileCalendarMonth).
 */
"use client";

import { SkeletonCircle, SkeletonText } from "@/components/ui/skeleton";
import type { UnifiedItem } from "@/lib/utils/unifiedItemUtils";
import {
  describeUnifiedItemRow,
  getUnifiedItemKindLabel,
  UnifiedItemDot,
  UnifiedItemStudentChip,
} from "@/components/ui/unified-item-type";
import { toKstDateTimeInputValue } from "@/lib/date-input";
import { cn } from "@/lib/utils";
import { formatDayHeading, formatItemTime, getItemDateKey } from "./calendar-dates";

const AGENDA_ROW = "flex min-h-12 w-full items-start gap-3 border-b py-2.5 md:h-11 md:min-h-0 md:items-center md:py-0 border-muted text-left text-foreground transition-colors duration-[var(--duration-fast)] hover:bg-sidebar focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring motion-reduce:transition-none md:px-1";

type RowOptions = {
  /** 관리자 일정 "전체 학생": 제목 앞에 학생 이름 칩. */
  showStudentChip?: boolean;
  /** 관리자 좁은 화면 일정은 "14:00–15:30"처럼 끝 시각까지 보인다. */
  showTimeRange?: boolean;
};

function RowContent({ item, when, date, showStudentChip, showTimeRange }: RowOptions & {
  item?: UnifiedItem;
  when?: string;
  date?: string | null;
}) {
  const kind = item ? getUnifiedItemKindLabel(item) : <SkeletonText className="w-[2em]" />;
  return (
    <>
      <span className={cn("flex shrink-0 flex-col gap-0.5", showTimeRange ? "w-[88px]" : "w-10 md:w-12")}>
        {date ? <span className="text-[11px] text-muted-foreground">{date}</span> : null}
        <span className="font-mono text-xs leading-[22px] text-muted-foreground md:leading-normal">
          {when ?? <SkeletonText className="w-full" />}
        </span>
        <span className="truncate text-[11px] leading-4 text-muted-foreground md:hidden">{kind}</span>
      </span>
      <span className="mt-2 flex shrink-0 md:mt-0">
        {item ? <UnifiedItemDot item={item} /> : <SkeletonCircle className="size-1.5" />}
      </span>
      {showStudentChip ? <UnifiedItemStudentChip label={item?.space.label ?? <SkeletonText className="w-13" />} /> : null}
      <span className="line-clamp-2 min-w-0 flex-1 text-md leading-[22px] md:line-clamp-none md:truncate md:text-body md:leading-normal">
        {item?.title ?? <SkeletonText className="w-36" />}
      </span>
      <span className="hidden shrink-0 text-xs text-muted-foreground md:inline">
        {kind}
        {item && item.source.kind !== "PORTAL" ? ` · ${item.source.label}` : null}
      </span>
    </>
  );
}

export function CalendarAgendaPlaceholder(options: RowOptions) {
  return <li><div className={AGENDA_ROW}><RowContent {...options} /></div></li>;
}

export function CalendarAgendaRow({
  item,
  showSpaceContext,
  showTimeRange = false,
  showDate = false,
  showStudentChip = false,
  onOpen,
}: RowOptions & {
  item: UnifiedItem;
  showSpaceContext: boolean;
  /** 자정을 사이에 둔 겹침 목록은 시각만으로 날짜를 구별할 수 없다. */
  showDate?: boolean;
  onOpen: (item: UnifiedItem) => void;
}) {
  const start = formatItemTime(item);
  const end = showTimeRange && item.endDate && start !== "종일" ? toKstDateTimeInputValue(new Date(item.endDate)).slice(11) : null;
  const when = end ? `${start}–${end}` : start;
  const date = showDate ? formatDayHeading(getItemDateKey(item)) : null;
  const moment = date ? `${date} ${when}` : when;
  return (
    <li>
      <button
        type="button"
        aria-label={describeUnifiedItemRow(item, item.type === "EVENT" ? `${getUnifiedItemKindLabel(item)}, ${moment}` : moment, showSpaceContext)}
        onClick={() => onOpen(item)}
        className={AGENDA_ROW}
      >
        <RowContent item={item} when={when} date={date} showStudentChip={showStudentChip} showTimeRange={showTimeRange} />
      </button>
    </li>
  );
}
