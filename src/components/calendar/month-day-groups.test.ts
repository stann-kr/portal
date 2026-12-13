import assert from "node:assert/strict";
import test from "node:test";
import type { UnifiedItem } from "@/lib/utils/unifiedItemUtils";
import { groupItemsBySpannedDay } from "./MobileMonthView";
import { crowdedWeekGroups, weekColumnCapacity, WEEK_TOUCH_MIN_HEIGHT } from "./week-event-groups";

const base = {
  space: { studentId: "s1", label: "김학생" },
  source: { kind: "PORTAL", entity: "CALENDAR_EVENT", label: "포탈" },
} as unknown as Pick<UnifiedItem, "space" | "source">;

function appointment(id: string, hour: number, duration = 60): UnifiedItem {
  const date = new Date(Date.parse("2026-12-15T00:00:00+09:00") + hour * 3600_000);
  return {
    ...base, id, title: id, type: "EVENT", date, metadata: {},
    endDate: new Date(date.getTime() + duration * 60_000),
  };
}

test("주간 보기의 실제 칸에서 일정마다 44px를 확보할 수 있는 구간만 개별로 둔다", () => {
  const simultaneous = [appointment("a", 18), appointment("b", 18), appointment("c", 18.5, 90)];
  const items = [...simultaneous, appointment("earlier", 17), appointment("later", 20),
    { ...appointment("note", 18), type: "NOTE" as const },
    { ...appointment("allDay", 18), metadata: { allDay: true } }];
  const before = structuredClone(items);
  assert.equal(weekColumnCapacity(87.99), 1);
  assert.equal(weekColumnCapacity(88), 2);
  assert.deepEqual(crowdedWeekGroups(items, "2026-12-15", weekColumnCapacity(132)), []);
  const groups = crowdedWeekGroups(items, "2026-12-15", weekColumnCapacity(131.99));
  assert.equal(groups.length, 1);
  assert.deepEqual(groups[0].items, simultaneous);
  assert.equal(groups[0].start.toISOString(), "2026-12-15T09:00:00.000Z");
  assert.equal(groups[0].end.toISOString(), "2026-12-15T11:00:00.000Z");
  assert.deepEqual(items, before, "원본 항목과 이동 시각은 바꾸지 않는다");
  assert.deepEqual(crowdedWeekGroups(items, "2026-12-23", 1), [], "이번 주 밖의 묶음은 그리지 않는다");
});

test("주간 겹침은 동시성으로 세고, 끝 시각 없는 칩과 KST 자정 너머의 일정도 포함한다", () => {
  const chain = [appointment("첫째", 10), appointment("둘째", 10.5), appointment("셋째", 11)];
  assert.deepEqual(crowdedWeekGroups(chain, "2026-12-15", 2), [], "세 일정이 이어져도 최대 두 열이다");
  const overnight = [appointment("심야", 23.5), { ...appointment("기록", 24), endDate: undefined }];
  const groups = crowdedWeekGroups([...overnight, ...chain], "2026-12-15", 1);
  assert.deepEqual(groups.map((group) => group.items.map((item) => item.id)),
    [["첫째", "둘째", "셋째"], ["심야", "기록"]]);
  assert.equal(groups[1].end.toISOString(), "2026-12-15T16:00:00.000Z");
});

test("주간의 5분 연속 일정은 칩 최소 높이를 포함해 묶되 종료와 자정 경계는 바꾸지 않는다", () => {
  const short = Array.from({ length: 4 }, (_, index) => appointment(`연습 ${index}`, 12 + index / 12, 5));
  const midnight = [appointment("전날", 23 + 55 / 60, 5), appointment("다음 날", 24, 5)];
  const groups = crowdedWeekGroups([...short, ...midnight], "2026-12-15", weekColumnCapacity(145));
  assert.deepEqual(groups.map((group) => group.items), [short]);
  assert.equal(groups[0].end.toISOString(), "2026-12-15T03:20:00.000Z");
  assert.deepEqual(crowdedWeekGroups(midnight, "2026-12-15", 1), []);
});

test("터치에서 반시간 간격의 짧은 일정은 44px 영역이 겹칠 때만 묶고 실제 시각을 유지한다", () => {
  const items = [appointment("첫 곡", 13, 10), appointment("둘째 곡", 13.5, 10)];
  assert.equal(WEEK_TOUCH_MIN_HEIGHT - 1, 44, "FullCalendar의 아래 여백 1px를 제외한 조작 영역");
  assert.deepEqual(crowdedWeekGroups(items, "2026-12-15", 1), [], "마우스는 기존 표시 높이");
  const groups = crowdedWeekGroups(items, "2026-12-15", 1, WEEK_TOUCH_MIN_HEIGHT);
  assert.deepEqual(groups.map((group) => group.items), [items]);
  assert.equal(groups[0].end.toISOString(), "2026-12-15T04:40:00.000Z");
  assert.deepEqual(crowdedWeekGroups(items, "2026-12-15", 2, WEEK_TOUCH_MIN_HEIGHT), []);
});

test("좁은 화면 월 보기는 여러 날 일정을 기간의 날마다 놓고 종일 종료일은 포함하지 않는다", () => {
  const allDay: UnifiedItem = {
    ...base,
    id: "e1",
    type: "EVENT",
    title: "워크숍",
    date: new Date("2026-10-25T15:00:00.000Z"),
    endDate: new Date("2026-10-28T15:00:00.000Z"),
    metadata: { allDay: true, allDayStartDate: "2026-10-26", allDayEndDate: "2026-10-29" },
  };
  const overnight: UnifiedItem = {
    ...base,
    id: "e2",
    type: "EVENT",
    title: "밤샘 공연",
    date: new Date("2026-10-30T13:00:00.000Z"),
    endDate: new Date("2026-10-30T17:00:00.000Z"),
    metadata: {},
  };
  const groups = groupItemsBySpannedDay([allDay, overnight]);
  assert.deepEqual(groups.get("2026-10-26")?.map((item) => item.id), ["e1"]);
  assert.deepEqual(groups.get("2026-10-27")?.map((item) => item.id), ["e1"]);
  assert.deepEqual(groups.get("2026-10-28")?.map((item) => item.id), ["e1"]);
  assert.equal(groups.get("2026-10-29"), undefined);
  // KST 22:00~다음 날 02:00 일정은 두 날에 모두 보인다.
  assert.deepEqual(groups.get("2026-10-30")?.map((item) => item.id), ["e2"]);
  assert.deepEqual(groups.get("2026-10-31")?.map((item) => item.id), ["e2"]);
});
