import assert from "node:assert/strict";
import test from "node:test";
import { weekDisplayRange } from "./week-event-groups";

const kst = (value: string) => new Date(`${value}+09:00`);

test("주 보기는 자정을 넘을 항목을 그날 마지막 한 시간 안에 그리고, 옮길 때 되돌릴 만큼을 함께 준다", () => {
  const due = kst("2026-12-23T23:59:00");
  const shown = weekDisplayRange({ date: due, endDate: null });
  assert.equal(shown.start, kst("2026-12-23T23:00:00").getTime());
  assert.equal(shown.end, kst("2026-12-24T00:00:00").getTime());
  assert.equal(shown.start + shown.shift, due.getTime(), "올린 만큼 더하면 실제 시각");

  const onTheHour = kst("2026-12-23T23:00:00");
  assert.equal(weekDisplayRange({ date: onTheHour, endDate: null }).shift, 0);
  const overnight = weekDisplayRange({ date: due, endDate: kst("2026-12-24T01:00:00") });
  assert.deepEqual([overnight.start, overnight.shift], [due.getTime(), 0], "끝이 있는 일정은 그대로 둔다");
});
