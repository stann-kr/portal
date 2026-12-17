import assert from "node:assert/strict";
import { test } from "node:test";
import { affectedPanes, affectsPaneCheck, deferPaneNavigation, installPaneNavigation, replayPaneNavigation, type PaneLeaveIntent } from "./pane-navigation";

test("칸 전환에는 이탈 대상이 없고 보조 날짜 변경은 주 노트를 건드리지 않는다", () => {
  assert.deepEqual(affectedPanes("switch", true), []);
  assert.deepEqual(affectedPanes("reference", true), ["reference"]);
  assert.deepEqual(affectedPanes("route", false), []);
  assert.deepEqual(affectedPanes("route", true), ["primary", "reference"]);
  assert.deepEqual(affectedPanes("popstate", true), ["reference"]);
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

test("옆 노트는 자기 칸 닫기와 로그아웃만 검사하고 주 화면 이동 동안 살아 있다", () => {
  for (const intent of ["switch", "route", "notification", "drafts"] satisfies PaneLeaveIntent[]) {
    assert.equal(affectsPaneCheck(intent, true, { side: "reference", kind: "note" }), false);
  }
  assert.equal(affectsPaneCheck("reference", false, { side: "reference", kind: "note" }), true);
  assert.equal(affectsPaneCheck("logout", false, { side: "reference", kind: "note" }), true);
  assert.equal(affectsPaneCheck("reference", true, { side: "primary", kind: "note" }), false);
});

test("작업 닫기는 그 탭과 소유한 보조 칸만 검사하고 로그아웃과 창 닫기는 모든 작업을 검사한다", () => {
  const first = { side: "work-1", kind: "note" } as const;
  const second = { side: "work-2", kind: "note" } as const;
  const reference = { side: "reference", kind: "note" } as const;
  assert.equal(affectsPaneCheck("switch", true, first), false);
  assert.equal(affectsPaneCheck("route", true, first), false);
  assert.equal(affectsPaneCheck("tab", true, first, "work-1"), true);
  assert.equal(affectsPaneCheck("tab", true, second, "work-1"), false);
  assert.equal(affectsPaneCheck("tab", true, reference, "work-1", false, true), true);
  for (const check of [first, second, reference]) {
    assert.equal(affectsPaneCheck("logout", true, check), true);
    assert.equal(affectsPaneCheck("unload", true, check), true);
  }
});

test("초안 폐기는 보조 메모와 작업 메모를 검사하고 popstate와 분리한다", () => {
  const tab = { side: "work-1", draftKey: "note-memo" } as const;
  const reference = { side: "reference", draftKey: "date-memo" } as const;
  assert.equal(affectsPaneCheck("drafts", true, tab), true);
  assert.equal(affectsPaneCheck("drafts", true, reference, undefined, true), true);
  assert.equal(affectsPaneCheck("popstate", true, tab), false);
  assert.equal(affectsPaneCheck("popstate", true, reference, undefined, true), false);
});
