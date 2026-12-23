import { isUnifiedItemAllDay } from "@/lib/unified-item-views";
import type { UnifiedItem } from "@/lib/utils/unifiedItemUtils";
import { weekStartKey } from "./calendar-dates";

const HOUR = 60 * 60 * 1000;
const DAY = 24 * HOUR;
// 주간 시간축은 시간당 48px이다. 짧은 칩도 이 높이를 차지하므로 실제 종료와 배치용 끝을 구분한다.
export const WEEK_EVENT_MIN_HEIGHT = 15;
// FullCalendar는 시간 칸 아래에 1px 여백을 남긴다. 44px 실제 버튼과 여백을 함께 확보한다.
export const WEEK_TOUCH_MIN_HEIGHT = 44 + 1;

/** FullCalendar의 시간축과 양옆 여백을 뺀 실제 요일 칸을 잰다. */
export function weekColumnCapacity(width: number) {
  return Math.max(1, Math.floor(width / 44));
}

/** 그 시각이 속한 KST 날의 끝(다음 날 0시). */
function kstDayEnd(time: number): number {
  const offset = 9 * HOUR;
  return Math.floor((time + offset) / DAY) * DAY + DAY - offset;
}

/**
 * 주간 시간축에 그릴 구간. 끝이 없는 항목은 한 시간인데, 23:59 마감처럼 자정을 넘으면 다음 날 칸에 이어지고
 * 표 맨 아래로 삐져나온다. 그날 마지막 한 시간 안으로 올려 그리고, 올린 만큼(shift)을 돌려준다.
 */
export function weekDisplayRange(item: Pick<UnifiedItem, "date" | "endDate">): { start: number; end: number; shift: number } {
  const start = item.date.getTime();
  const explicitEnd = item.endDate ? new Date(item.endDate).getTime() : 0;
  if (explicitEnd > start) return { start, end: explicitEnd, shift: 0 };
  const dayEnd = kstDayEnd(start);
  if (start + HOUR <= dayEnd) return { start, end: start + HOUR, shift: 0 };
  return { start: dayEnd - HOUR, end: dayEnd, shift: start - (dayEnd - HOUR) };
}

export type WeekEventGroup = {
  id: string;
  start: Date;
  end: Date;
  items: UnifiedItem[];
};

/**
 * 겹침이 끊기는 시각마다 새 구간을 시작한다. 한 구간에 항목이 많아도 동시에 필요한
 * 열 수가 허용치 이하면 원래 칩과 끌기 동작을 유지한다. 종일 항목은 별도 줄이다.
 */
export function crowdedWeekGroups(
  items: readonly UnifiedItem[],
  day: string,
  capacity: number,
  minHeight = WEEK_EVENT_MIN_HEIGHT,
): WeekEventGroup[] {
  const minDisplayDuration = HOUR * minHeight / 48;
  const weekStart = Date.parse(`${weekStartKey(day)}T00:00:00+09:00`);
  const weekEnd = weekStart + 7 * DAY;
  const intervals = items.filter((item) => !isUnifiedItemAllDay(item)).map((item) => {
    // 끝이 없는 칩은 달력의 defaultTimedEventDuration과 같은 한 시간이고, 자정을 넘지 않게 그날 안에 둔다.
    const { start, end } = weekDisplayRange(item);
    return { item, start, end };
  }).filter(({ start, end }) => start < weekEnd && end > weekStart)
    .sort((a, b) => a.start - b.start);

  const groups: WeekEventGroup[] = [];
  let members: UnifiedItem[] = [];
  let activeEnds: number[] = [];
  let start = 0;
  let end = 0;
  let displayEnd = 0;
  let crowded = false;
  const finish = () => {
    if (crowded) {
      groups.push({ id: `overlap:${start}`, start: new Date(start), end: new Date(end), items: members });
    }
  };
  for (const interval of intervals) {
    if (interval.start >= displayEnd || members.length === 0) {
      finish();
      members = [];
      start = interval.start;
      end = interval.end;
      displayEnd = 0;
      activeEnds = [];
      crowded = false;
    }
    members.push(interval.item);
    end = Math.max(end, interval.end);
    // 자정을 넘는 일정의 마지막 칸도 최소 높이를 갖지만, 다음 날의 별도 열까지 밀지는 않는다.
    const lastDay = weekStart + Math.floor((interval.end - 1 - weekStart) / DAY) * DAY;
    const minEnd = Math.max(lastDay, interval.start) + minDisplayDuration;
    const visualEnd = Math.min(lastDay + DAY, Math.max(interval.end, minEnd));
    displayEnd = Math.max(displayEnd, visualEnd);
    // 용량을 넘은 뒤에는 다시 셀 필요가 없다. 끝과 다음 시작이 맞닿기만 하면 한 열을 재사용한다.
    if (!crowded) {
      activeEnds = activeEnds.filter((value) => value > interval.start);
      activeEnds.push(visualEnd);
      crowded = activeEnds.length > capacity;
    }
  }
  finish();
  return groups;
}
