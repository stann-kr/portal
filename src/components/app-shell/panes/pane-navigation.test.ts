import assert from "node:assert/strict";
import { test } from "node:test";
import { affectedPanes, deferPaneNavigation, installPaneNavigation, replayPaneNavigation } from "./pane-navigation";

test("칸 전환에는 이탈 대상이 없고 보조 날짜 변경은 주 노트를 건드리지 않는다", () => {
  assert.deepEqual(affectedPanes("switch", true), []);
  assert.deepEqual(affectedPanes("reference", true), ["reference"]);
  assert.deepEqual(affectedPanes("route", false), []);
  assert.deepEqual(affectedPanes("route", true), ["primary", "reference"]);
  assert.deepEqual(affectedPanes("drafts", true), ["reference"]);
});

test("셸 해제 또는 확인 뒤 재호출에서 이전 이탈 판단을 실행하지 않는다", () => {
  let bypassed = false;
  const releaseOld = installPaneNavigation(() => { throw new Error("이전 계정의 핸들러"); });
  const releaseNew = installPaneNavigation(() => { throw new Error("확인한 이동을 반복해서 검사함"); });
  releaseOld();
  replayPaneNavigation(() => { bypassed = !deferPaneNavigation("route", () => {}); });
  assert.equal(bypassed, true);
  releaseNew();
  assert.equal(deferPaneNavigation("route", () => {}), false);
});
