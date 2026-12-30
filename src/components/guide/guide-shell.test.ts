import assert from "node:assert/strict";
import test from "node:test";
import { parseGuideProgress } from "./guide-progress";
import { currentGuidePageId, isGuideEditPath } from "./GuideShell";

const pages = [{ id: "p1", title: "첫 페이지" }, { id: "p2", title: "둘째" }];

test("가이드 틀: 첫 화면은 첫 페이지, 페이지 주소는 그 id, 편집 화면은 목차 없이", () => {
  assert.equal(currentGuidePageId("/dashboard/guide", pages), "p1");
  assert.equal(currentGuidePageId("/dashboard/guide/", pages), "p1");
  assert.equal(currentGuidePageId("/dashboard/guide/p2", pages), "p2");
  assert.equal(currentGuidePageId("/dashboard/guide", []), null);
  assert.equal(isGuideEditPath("/dashboard/guide/p2/edit"), true);
  assert.equal(isGuideEditPath("/dashboard/guide/p2"), false);
  assert.equal(isGuideEditPath("/dashboard/guide/p2/history"), true);
  assert.equal(isGuideEditPath("/dashboard/guide/trash"), true);
});

test("기존 가이드 진행 기록을 읽고 쪽별 마지막 단계는 제목만 복원한다", () => {
  const old = { view: "document", checks: { item: true }, missions: { cdj: ["bar"] } };
  assert.deepEqual(parseGuideProgress(JSON.stringify(old)), { ...old, lastSteps: {} });
  const pending = { results: [null, { detail: {} }], missions: [null, { toolId: "cdj", missionId: "bar", at: 0 }] };
  assert.deepEqual(parseGuideProgress(JSON.stringify({ pending })).pending, { results: [], missions: pending.missions.slice(1) });
  assert.deepEqual(parseGuideProgress('{"lastSteps":{"a":"믹서","b":4}}').lastSteps, { a: "믹서" });
});

test("가이드 연습의 서버 목록이 실제 도구의 과제와 단계에 맞는다", async () => {
  const { GUIDE_TOOLS } = await import("./tools/registry");
  const { PRACTICE_TOOLS } = await import("@/lib/guide-practice");
  assert.deepEqual(Object.keys(PRACTICE_TOOLS).sort(), Object.keys(GUIDE_TOOLS).sort());
  // Node에서 화면을 그리지 않고 도구 정의만 읽는다.
  const css = require.extensions[".css"];
  require.extensions[".css"] = () => {};
  try {
    for (const [id, load] of Object.entries(GUIDE_TOOLS)) {
      const tool = await load();
      assert.equal(tool.id, id);
      const catalog = PRACTICE_TOOLS[id];
      assert.equal(catalog.title, tool.title);
      if (catalog.levels.length && !tool.levels) {
        // 단계가 붙기 전의 도구도 이전 기기에 남은 과제 id를 전부 받아야 한다.
        for (const mission of tool.missions) assert.ok(catalog.missions.some((m) => m.id === mission.id));
      } else {
        assert.deepEqual(catalog.missions, tool.missions.map(({ id, text }) => ({ id, text })));
        assert.deepEqual(catalog.levels, tool.levels ?? []);
      }
    }
  } finally {
    if (css) require.extensions[".css"] = css;
    else delete require.extensions[".css"];
  }
});
