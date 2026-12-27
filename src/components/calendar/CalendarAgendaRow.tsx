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
} from "@/components/ui/unified-item-type";
import { toKstDateTimeInputValue } from "@/lib/date-input";
import { cn } from "@/lib/utils";
import { formatDayHeading, formatItemTime, getItemDateKey } from "./calendar-dates";

const AGENDA_ROW = "flex min-h-12 w-full items-start gap-3 px-3.5 py-2.5 md:h-11 md:min-h-0 md:items-center md:py-0 text-left text-foreground transition-colors duration-[var(--duration-fast)] press-row focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring motion-reduce:transition-none";

type RowOptions = {
  /** 관리자 일정 "전체 학생": 종류 옆에 학생 이름("레슨 · 김학생"). 제목은 이름 길이와 무관하게 같은 자리에서 시작한다. */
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
  const student = item?.space.label ?? <SkeletonText className="w-13" />;
  return (
    <>
      <span className={cn("flex shrink-0 flex-col gap-0.5", showTimeRange ? "w-[88px]" : "w-12")}>
        {date ? <span className="text-xs text-muted-foreground">{date}</span> : null}
        <span className="font-mono text-xs/[22px] text-muted-foreground md:leading-normal">
          {when ?? <SkeletonText className="w-full" />}
        </span>
        {showStudentChip ? null : <span className="truncate text-xs text-muted-foreground md:hidden">{kind}</span>}
      </span>
      <span className="mt-2 flex shrink-0 md:mt-0">
        {item ? <UnifiedItemDot item={item} /> : <SkeletonCircle className="size-1.5" />}
      </span>
      <span className="flex min-w-0 flex-1 flex-col gap-0.5">
        <span className="line-clamp-2 min-w-0 text-md md:line-clamp-none md:truncate md:text-body">
          {item?.title ?? <SkeletonText className="w-36" />}
        </span>
        {showStudentChip ? <span className="truncate text-xs text-muted-foreground md:hidden">{kind} · {student}</span> : null}
      </span>
      <span className="hidden max-w-[45%] shrink-0 truncate text-xs text-muted-foreground md:inline">
        {kind}
        {showStudentChip ? <> · {student}</> : null}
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
  dayKey,
  showStudentChip = false,
  onOpen,
}: RowOptions & {
  item: UnifiedItem;
  showSpaceContext: boolean;
  /** 자정을 사이에 둔 겹침 목록은 시각만으로 날짜를 구별할 수 없다. */
  showDate?: boolean;
  dayKey?: string;
  onOpen: (item: UnifiedItem) => void;
}) {
  const start = formatItemTime(item);
  const end = showTimeRange && item.endDate && start !== "종일" ? toKstDateTimeInputValue(new Date(item.endDate)).slice(11) : null;
  const when = dayKey && getItemDateKey(item) < dayKey ? "계속" : end ? `${start}–${end}` : start;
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
