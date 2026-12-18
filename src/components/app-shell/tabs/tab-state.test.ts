import assert from "node:assert/strict";
import test from "node:test";
import { mostRecentTab, moveTab, OPEN_TAB_LIMIT, pinTab, registerTab, removeTab, replaceWorkPane, sameWorkPath, tabTraversalIndex, workDropLayout, workDropReason, workDropZone, workResource, type Tabs } from "./tab-state";

test("관리자 작업은 정규 리소스별이고 작성·이력·휴지통·다른 화면은 분리한다", () => {
  assert.equal(workResource("/dashboard/notes/one%2Dtwo/"), "note:one-two");
  assert.equal(sameWorkPath("/dashboard/notes/one%2Dtwo/", "/dashboard/notes/one-two"), true);
  assert.equal(workResource("/dashboard/guide"), "guide");
  assert.equal(workResource("/dashboard/guide/page-1"), "guide");
  assert.equal(workResource("/community"), "community");
  assert.equal(workResource("/community/post%2D1"), "post:post-1");
  assert.equal(workResource("/dashboard/qna"), "qna");
  assert.equal(workResource("/dashboard/qna/thread-1"), "thread:thread-1");
  for (const href of ["/dashboard/notes/one/history", "/dashboard/notes/%", "/dashboard/guide/trash", "/dashboard/guide/page/edit", "/dashboard/admin", "/community/new", "/community/one/history", "/dashboard/qna/trash", "/dashboard/qna/new"]) {
    assert.equal(workResource(href), null, href);
  }
});

test("문서 작성과 하루 메모의 진입 플래그가 독립적으로 정식 리소스를 연다", () => {
  const docs = { documents: true };
  const memos = { memos: true };
  assert.equal(workResource("/dashboard/admin/students/student-a/notes/new", docs), "new-note:student-a");
  assert.equal(workResource("/dashboard/notes/note-a/snapshot", docs), "note:note-a");
  assert.equal(workResource("/dashboard/notes/note-a", docs), "note:note-a");
  assert.equal(workResource("/dashboard/notes/trash", docs), "trash:dashboard/notes");
  assert.equal(workResource("/dashboard/guide/guide-a/edit", docs), "guide-edit:guide-a");
  assert.equal(workResource("/dashboard/qna/question-a/history", docs), "history:dashboard/qna:question-a");
  assert.equal(workResource("/community/new", docs), "new-post");
  assert.equal(workResource("/dashboard/qna/new", docs), null, "관리자가 학생의 새 질문 작성 경로를 열 수 없다");
  assert.equal(workResource("/dashboard/admin/memos", docs), null);
  assert.equal(workResource("/dashboard/admin/memos", memos), "memo-board");
  assert.equal(workResource("/dashboard/admin/memos/day/2026-12-18/student-a", memos), "day-memo:student-a");
  assert.equal(workResource("/dashboard/admin/memos/day/2026-12-19/student-a", memos), "day-memo:student-a");
  assert.equal(workResource("/dashboard/guide/guide-a/edit", memos), null);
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

test("목록 한도에서 새 작업을 거절해도 기존 탭 선택과 갱신은 계속된다", () => {
  let state: Tabs<number> = { tabs: [], active: null, visit: 0 };
  for (let i = 0; i < OPEN_TAB_LIMIT; i += 1) {
    state = registerTab(state, { id: `work-${i}`, resource: `note:${i}`, href: `/dashboard/notes/${i}`, title: "노트", entry: i });
  }
  assert.equal(registerTab(state, { id: "work-20", resource: "guide", href: "/dashboard/guide", title: "가이드", entry: 0 }), state);
  const switched = registerTab(state, { id: "work-21", resource: "note:0", href: "/dashboard/notes/0?focus=end", title: "노트", entry: 2 });
  assert.equal(switched.active, "work-0");
  assert.equal(switched.tabs.length, OPEN_TAB_LIMIT);
});

test("고정 탭은 앞쪽으로 옮기고 구역을 유지하며 칸 교체는 다른 칸을 보존한다", () => {
  let state: Tabs<number> = { tabs: [], active: null, visit: 0 };
  for (const id of [1, 2, 3]) state = registerTab(state, { id: `work-${id}`, resource: `post:${id}`, href: `/community/${id}`, title: String(id), entry: id });
  state = pinTab(state, "work-3");
  assert.deepEqual(state.tabs.map(({ id }) => id), ["work-3", "work-1", "work-2"]);
  assert.equal(moveTab(state, "work-1", "work-3"), state);
  assert.deepEqual(moveTab(state, "work-2", "work-1").tabs.map(({ id }) => id), ["work-3", "work-2", "work-1"]);
  assert.deepEqual(replaceWorkPane(["work-1", "work-2"], "work-2", "work-3"), ["work-1", "work-3"]);
  assert.deepEqual(replaceWorkPane(["work-1", "work-2"], "work-2", "work-1"), ["work-1", "work-2"]);
});

test("탭 안쪽 탐색 기록은 다른 탭과 분리되고 뒤로 간 뒤 새 탐색하면 앞으로 기록을 버린다", () => {
  const initial: Tabs<number> = { tabs: [], active: null, visit: 0 };
  const route = (href: string) => ({ id: "work-1" as const, resource: "qna" as const, href, title: "질문", entry: 1 });
  const first = registerTab(initial, route("/dashboard/qna"));
  const next = registerTab(first, route("/dashboard/qna?qnaStatus=OPEN"));
  const back = registerTab(next, route("/dashboard/qna"), 0);
  assert.equal(back.tabs[0]?.history?.index, 0);
  assert.equal(back.tabs[0]?.history?.hrefs.length, 2);
  const other = registerTab(back, route("/dashboard/qna?qnaStatus=CLOSED"));
  assert.deepEqual(other.tabs[0]?.history?.hrefs, ["/dashboard/qna", "/dashboard/qna?qnaStatus=CLOSED"]);
});

test("관리자 학생 상세와 학생 노트는 같은 학생 작업을 사용하고 보관 기록은 분리된다", () => {
  const flags = { admin: true };
  assert.equal(workResource("/dashboard/admin/students/first?tab=assignments", flags), "student:first");
  assert.equal(workResource("/dashboard/admin/students/first/notes?q=keyword", flags), "student:first");
  assert.equal(workResource("/dashboard/admin/students/second", flags), "student:second");
  assert.equal(workResource("/dashboard/admin/students/archived/first?tab=notes", flags), "archived-student:first");
  assert.equal(workResource("/dashboard/admin/students/new", flags), "admin:new-student");
  assert.equal(workResource("/dashboard/admin/students/first"), null);
  assert.equal(workResource("/invite?token=secret", flags), null);
});

test("관리자 업무함·학생 목록·일정은 경로를 공유해도 서로 다른 작업이고 일정 필터는 같은 작업이다", () => {
  const flags = { admin: true };
  assert.equal(workResource("/dashboard/admin", flags), "admin:work");
  assert.equal(workResource("/dashboard/admin?section=students", flags), "admin:students");
  assert.equal(workResource("/dashboard/admin?section=schedule&student=one&date=2026-12-18&view=daily", flags), "admin:schedule");
  assert.equal(workResource("/dashboard/admin?section=schedule&student=two&view=calendar", flags), "admin:schedule");
  assert.equal(workResource("/dashboard/admin/calendar-sync", flags), "admin:calendar-sync");
  assert.equal(workResource("/dashboard/admin/calendar-sync?google=connected", flags), null);
  assert.equal(workResource("/dashboard/admin/calendar-sync?message=one-time", flags), null);
  assert.equal(workResource("/dashboard/drafts", flags), "admin:drafts");
  assert.equal(workResource("/dashboard/admin?section=schedule", { admin: false }), null);
});

test("본문 놓기 위치는 중앙과 양쪽을 판정하고 영역 밖이면 취소한다", () => {
  const body = { left: 200, right: 1200, top: 44, bottom: 900 };
  assert.equal(workDropZone(body, 350, 400), "left");
  assert.equal(workDropZone(body, 700, 400), "center");
  assert.equal(workDropZone(body, 1050, 400), "right");
  assert.equal(workDropZone(body, 150, 400), null);
  assert.equal(workDropZone(body, 700, 20), null);
  assert.equal(workDropZone(body, 700, 901), null);
});

test("탭 놓기는 현재 편집을 유지하고 칸 교체·반대 위치·중앙·막대 복귀를 결정한다", () => {
  let state: Tabs<number> = { tabs: [], active: null, visit: 0 };
  state = registerTab(state, { id: "work-1", resource: "note:a", href: "/dashboard/notes/a", title: "A", entry: 1 });
  state = registerTab(state, { id: "work-2", resource: "guide", href: "/dashboard/guide", title: "B", entry: 2 });
  state = registerTab(state, { id: "work-3", resource: "post:c", href: "/community/c", title: "C", entry: 3 });
  const tabs = state.tabs;
  assert.deepEqual(workDropLayout(state, null, "work-1", "left", true), { pair: ["work-1", "work-3"], select: null });
  assert.deepEqual(workDropLayout(state, null, "work-1", "right", true), { pair: ["work-3", "work-1"], select: null });
  assert.deepEqual(workDropLayout(state, null, "work-3", "left", true), { pair: ["work-3", "work-2"], select: null });
  assert.deepEqual(workDropLayout(state, ["work-1", "work-3"], "work-2", "left", true), { pair: ["work-2", "work-3"], select: null });
  assert.deepEqual(workDropLayout(state, ["work-1", "work-3"], "work-2", "right", true), { pair: ["work-1", "work-2"], select: "work-2" });
  assert.deepEqual(workDropLayout(state, ["work-1", "work-3"], "work-3", "left", true), { pair: ["work-3", "work-1"], select: null });
  assert.deepEqual(workDropLayout(state, ["work-1", "work-3"], "work-1", "center", true), { pair: null, select: "work-1" });
  assert.deepEqual(workDropLayout(state, ["work-1", "work-3"], "work-3", "bar", true), { pair: null, select: "work-1" });
  assert.deepEqual(workDropLayout(state, ["work-1", "work-3"], "work-1", "bar", true), { pair: null, select: null });
  assert.equal(workDropLayout(state, null, "work-1", "bar", true), null);
  assert.equal(workDropLayout(state, ["work-1", "work-3"], "work-2", "bar", true), null, "분할되지 않은 탭을 막대에 놓으면 배치를 바꾸지 않는다");
  assert.equal(workDropLayout(state, null, "work-99", "left", true), null);
  assert.equal(state.tabs, tabs);
  const parked = { ...state, tabs: tabs.map((tab) => tab.id === "work-1" ? { ...tab, entry: null, parked: true } : tab) };
  assert.deepEqual(workDropLayout(parked, null, "work-1", "right", true), { pair: ["work-3", "work-1"], select: "work-1" });
  const twoNotes = registerTab(state, { id: "work-4", resource: "note:d", href: "/dashboard/notes/d", title: "D", entry: 4 });
  assert.equal(workDropLayout(twoNotes, null, "work-1", "left", false), null);
});

test("배치가 달라지는 놓기만 허용하고 단독·두 노트 제한에 맞는 이유를 안내한다", () => {
  const single = registerTab<number>({ tabs: [], active: null, visit: 0 },
    { id: "work-1", resource: "note:a", href: "/dashboard/notes/a", title: "A", entry: 1 });
  for (const zone of ["left", "center", "right"] as const) {
    assert.equal(workDropLayout(single, null, "work-1", zone, true), null);
    assert.match(workDropReason(single, null, "work-1", zone, true), /다른 작업 탭/u);
  }
  const notes = registerTab(single, { id: "work-2", resource: "note:b", href: "/dashboard/notes/b", title: "B", entry: 2 });
  assert.equal(workDropLayout(notes, null, "work-1", "left", false), null);
  assert.equal(workDropLayout(notes, null, "work-1", "right", false), null);
  assert.deepEqual(workDropLayout(notes, null, "work-1", "center", false), { pair: null, select: "work-1" });
  assert.match(workDropReason(notes, null, "work-1", "left", false), /두 노트/u);
  assert.equal(workDropLayout(notes, ["work-1", "work-2"], "work-1", "left", true), null);
  assert.match(workDropReason(notes, ["work-1", "work-2"], "work-1", "left", true), /이미 이 칸/u);
  assert.deepEqual(workDropLayout(notes, ["work-1", "work-2"], "work-1", "right", true), { pair: ["work-2", "work-1"], select: null });
});


test("브라우저 작업 이력은 실제 방문 위치 힌트를 우선하고 가까운 동일 주소로 복귀한다", () => {
  const tab = { history: { hrefs: ["/a", "/b", "/a", "/c"], index: 1 } };
  assert.equal(tabTraversalIndex(tab, "/a", 2), 2);
  assert.equal(tabTraversalIndex(tab, "/a", 0), 0);
  assert.equal(tabTraversalIndex(tab, "/a", 3), 0);
  assert.equal(tabTraversalIndex(tab, "/b"), 1);
  assert.equal(tabTraversalIndex({ history: { hrefs: ["/a", "/b"], index: 0 } }, "/b"), 1);
  assert.equal(tabTraversalIndex(tab, "/outside"), undefined);
});
