import assert from "node:assert/strict";
import { test } from "node:test";
import { clampPaneRatio, paneRatioBounds, readMemoPaneSession } from "./pane-session";

test("분할 양쪽은 30rem과 22.5rem을 확보하며 기기 폭이 작아지면 저장 비율을 제한한다", () => {
  const minimum = paneRatioBounds(856, 16);
  assert.equal(Math.round(clampPaneRatio(75, minimum) / 100 * minimum.available), 480);
  const bounds = paneRatioBounds(1040, 16);
  assert.equal(clampPaneRatio(55, bounds), 55);
  assert.equal(clampPaneRatio(10, bounds) / 100 * bounds.available, 480);
  assert.equal(Math.round((100 - clampPaneRatio(95, bounds)) / 100 * bounds.available), 360);
  assert.equal(paneRatioBounds(855, 16).available, 0);
  assert.equal(paneRatioBounds(1440, 32).available, 0);
});

test("복구 제안은 같은 계정의 만료되지 않은 주 노트 및 정상 날짜만 읽는다", () => {
  const now = 10 * 60 * 60 * 1000;
  const value = { version: 1, actorId: "a", anchor: "/dashboard/notes/123", studentId: "s", date: "2024-02-29", touchedAt: now };
  const read = (patch: Partial<typeof value> = {}, actor = "a") => readMemoPaneSession(JSON.stringify({ ...value, ...patch }), actor, now);
  assert.deepEqual(read(), value);
  assert.equal(read({}, "b"), null);
  assert.equal(read({ version: 2 }), null);
  assert.equal(read({ date: "2025-02-29" }), null);
  assert.equal(read({ anchor: "//outside.test" }), null);
  assert.equal(read({ anchor: value.anchor + "?memo=private" }), null);
  assert.equal(read({ touchedAt: 0 }), null);
});
