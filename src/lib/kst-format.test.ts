import assert from "node:assert/strict";
import test from "node:test";
import { formatKst, formatKstClock, formatKstDot, formatKstMonthDay, formatKstMonthDayTime, formatKstShortDate, formatRecordTime, shouldOmitKstYear } from "./kst-format";
import { formatDetailMoment } from "@/components/calendar/calendar-dates";

test("UTC로 실행되는 서버에서도 KST 날짜와 시각으로 표시한다", () => {
  const previousTimeZone = process.env.TZ;
  process.env.TZ = "UTC";
  try {
    const lateEveningUtc = new Date("2026-10-08T15:30:00.000Z");
    assert.equal(formatKst(lateEveningUtc, { year: "numeric", month: "numeric", day: "numeric" }), "2026. 10. 9.");
    assert.match(formatKst(lateEveningUtc), /2026\. 10\. 9\. 오전 12:30/u);
  } finally {
    if (previousTimeZone === undefined) delete process.env.TZ;
    else process.env.TZ = previousTimeZone;
  }
});

test("값이 없거나 잘못되면 fallback을 표시한다", () => {
  assert.equal(formatKst(null, undefined, "날짜 정보 없음"), "날짜 정보 없음");
  assert.equal(formatKst("not-a-date", undefined, "작성일 미정"), "작성일 미정");
  assert.equal(formatKst(undefined), "");
});

test("짧은 날짜는 KST 기준 다른 해의 기록에만 연도를 붙인다", () => {
  const reference = new Date("2026-10-09T00:00:00.000Z");
  assert.equal(formatKstShortDate(new Date("2026-03-02T03:00:00.000Z"), "", reference), "3월 2일");
  assert.equal(formatKstShortDate(new Date("2025-12-31T16:00:00.000Z"), "", reference), "1월 1일");
  assert.equal(formatKstShortDate(new Date("2025-12-31T14:00:00.000Z"), "", reference), "2025년 12월 31일");
  assert.equal(formatKstShortDate(null, "날짜 정보 없음", reference), "날짜 정보 없음");
});

test("목록 점 날짜·이력 시각은 KST로 표시하고 다른 해에는 연도를 붙인다", () => {
  // 2026-10-26 18:40 KST
  const now = Date.UTC(2026, 9, 26, 9, 40);
  assert.equal(formatKstDot(new Date(now), { weekday: true, time: true, referenceTime: new Date(now) }), "10.26 (월) 18:40");
  assert.equal(formatKstDot(Date.UTC(2025, 0, 2, 0, 5), { referenceTime: new Date(now) }), "2025.01.02");
  assert.equal(formatKstMonthDay(now), "10.26");
  assert.equal(formatKstMonthDay(null, "날짜 미정"), "날짜 미정");
  assert.equal(formatKstMonthDayTime(now), "10.26 18:40");
  assert.equal(formatRecordTime(new Date(now), now), "10.26 18:40");
  assert.equal(formatRecordTime(Date.UTC(2025, 0, 2, 0, 5), now), "2025.01.02 09:05");
  assert.equal(formatRecordTime(null, now), "시각 없음");
});

test("연도가 달라도 기준 시각과 183일 안쪽이면 연도를 빼고 183일을 넘으면 연도를 남긴다", () => {
  // 2026-12-30 12:00 KST
  const ref = new Date("2026-12-30T03:00:00.000Z");
  const nearNextYear = new Date("2027-01-02T05:00:00.000Z"); // 2027-01-02 14:00 KST (3일 뒤)
  const at183Days = new Date(ref.getTime() + 183 * 24 * 60 * 60 * 1000); // 2027-07-01 12:00 KST
  const over183Days = new Date(ref.getTime() + 184 * 24 * 60 * 60 * 1000); // 2027-07-02 12:00 KST
  const past184Days = new Date(ref.getTime() - 184 * 24 * 60 * 60 * 1000); // 2026-06-29 (같은 해)
  const pastPrevYearOver183 = new Date("2025-12-31T03:00:00.000Z"); // 364일 전

  assert.equal(shouldOmitKstYear(nearNextYear, ref), true);
  assert.equal(shouldOmitKstYear(at183Days, ref), true);
  assert.equal(shouldOmitKstYear(over183Days, ref), false);
  assert.equal(shouldOmitKstYear(past184Days, ref), true, "같은 KST 해는 183일을 넘어도 연도를 뺀다");
  assert.equal(shouldOmitKstYear(pastPrevYearOver183, ref), false);

  assert.equal(formatKstDot(nearNextYear, { weekday: true, time: true, referenceTime: ref }), "01.02 (토) 14:00");
  assert.equal(formatKstDot(at183Days, { referenceTime: ref }), "07.01");
  assert.equal(formatKstDot(over183Days, { referenceTime: ref }), "2027.07.02");
  assert.equal(formatKstShortDate(nearNextYear, "", ref), "1월 2일");
  assert.equal(formatKstShortDate(at183Days, "", ref), "7월 1일");
  assert.equal(formatKstShortDate(over183Days, "", ref), "2027년 7월 2일");
  assert.equal(formatDetailMoment(nearNextYear, { referenceTime: ref }), "01.02 (토) 14:00");
  assert.equal(formatDetailMoment(over183Days, { referenceTime: ref }), "2027.07.02 (금) 12:00");
});

test("시각만 쓰는 곳은 KST 24시간 HH:mm이다", () => {
  assert.equal(formatKstClock(new Date("2026-11-23T12:40:00.000Z")), "21:40");
  assert.equal(formatKstClock(new Date("2026-11-23T15:05:00.000Z")), "00:05");
  assert.equal(formatKstClock(null, "-"), "-");
});
