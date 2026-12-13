import { dayKeyFromNumber, dayNumberFromKey } from "@/lib/assignment-recurrence";

const WEEKDAYS = ["일", "월", "화", "수", "목", "금", "토"];

/** "11.27 (목)" — 날짜 키(KST YYYY-MM-DD)를 그대로 읽어 시간대에 흔들리지 않는다. */
export function formatMemoDate(key: string): string {
  const day = dayNumberFromKey(key);
  if (day === null) return key;
  const [, month, date] = key.split("-");
  // dayNumber 0은 1970-01-01(목요일)이다.
  return `${month}.${date} (${WEEKDAYS[(((day + 4) % 7) + 7) % 7]})`;
}

export function shiftMemoDateKey(key: string, days: number): string {
  const day = dayNumberFromKey(key);
  return day === null ? key : dayKeyFromNumber(day + days);
}
