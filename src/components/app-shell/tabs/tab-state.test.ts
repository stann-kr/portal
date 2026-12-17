import assert from "node:assert/strict";
import test from "node:test";
import { mostRecentTab, registerTab, removeTab, RETAINED_TAB_LIMIT, sameWorkPath, workResource, type Tabs } from "./tab-state";

test("관리자 작업 종류는 노트의 정규 ID와 가이드 읽기이며 편집·휴지통·다른 화면은 분리한다", () => {
  assert.equal(workResource("/dashboard/notes/one%2Dtwo/"), "note:one-two");
  assert.equal(sameWorkPath("/dashboard/notes/one%2Dtwo/", "/dashboard/notes/one-two"), true);
  assert.equal(workResource("/dashboard/guide"), "guide");
  assert.equal(workResource("/dashboard/guide/page-1"), "guide");
  for (const href of ["/dashboard/notes/one/history", "/dashboard/notes/%", "/dashboard/guide/trash", "/dashboard/guide/page/edit", "/dashboard/admin"]) {
    assert.equal(workResource(href), null, href);
  }
});

test("리소스마다 탭 ID가 유지되고 가이드 내부 이동과 재등록은 탭을 추가하지 않는다", () => {
  let state: Tabs<number> = { tabs: [], active: null, visit: 0 };
  state = registerTab(state, { id: "work-1", resource: "note:a", href: "/dashboard/notes/a", title: "노트 A", entry: 1 });
  state = registerTab(state, { id: "work-2", resource: "guide", href: "/dashboard/guide", title: "가이드", entry: 2 });
  state = registerTab(state, { id: "work-3", resource: "guide", href: "/dashboard/guide/b", title: "가이드", entry: 3 });
  assert.equal(state.active, "work-2");
  assert.equal(state.tabs.length, 2);
  assert.equal(state.tabs[1]?.href, "/dashboard/guide/b");
  assert.equal(mostRecentTab(state.tabs, "work-2")?.id, "work-1");
  assert.equal(removeTab(state, "work-1").active, "work-2");
});

test("유지 한도에서 새 작업을 거절해도 기존 탭 선택과 갱신은 계속된다", () => {
  let state: Tabs<number> = { tabs: [], active: null, visit: 0 };
  for (let i = 0; i < RETAINED_TAB_LIMIT; i += 1) {
    state = registerTab(state, { id: `work-${i}`, resource: `note:${i}`, href: `/dashboard/notes/${i}`, title: "노트", entry: i });
  }
  assert.equal(registerTab(state, { id: "work-20", resource: "guide", href: "/dashboard/guide", title: "가이드", entry: 0 }), state);
  const switched = registerTab(state, { id: "work-21", resource: "note:0", href: "/dashboard/notes/0?focus=end", title: "노트", entry: 2 });
  assert.equal(switched.active, "work-0");
  assert.equal(switched.tabs.length, RETAINED_TAB_LIMIT);
});
