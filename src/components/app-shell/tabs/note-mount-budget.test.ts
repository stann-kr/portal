import assert from "node:assert/strict";
import { test } from "node:test";
import { NoteMountBudget } from "./note-mount-budget";

test("파생 ID와 같은 노트를 따로 열어도 기존 작성본을 파킹하거나 중복 연결하지 않는다", async () => {
  const budget = new NoteMountBudget();
  const release = budget.register("draft", "note:derived-id");
  budget.register("direct", "note:derived-id");
  budget.register("guide", "guide:page");
  budget.setSave("draft", async () => assert.fail("같은 문서는 기존 실시간 편집기의 자리를 빼앗으면 안 된다"));
  budget.foreground("draft", true);
  budget.foreground("draft", false);
  budget.foreground("direct", true);
  budget.foreground("guide", true);
  assert.equal(budget.read("draft"), "mounted");
  assert.equal(budget.read("direct"), "blocked");
  assert.equal(budget.read("guide"), "mounted");
  release();
  await new Promise<void>((resolve) => setImmediate(resolve));
  assert.equal(budget.read("direct"), "mounted");
});

test("세 번째 실시간 문서는 가장 오래된 숨은 노트의 저장 뒤 자리를 받는다", async () => {
  const budget = new NoteMountBudget();
  const saved: string[] = [];
  budget.register("primary");
  budget.register("reference");
  budget.register("next");
  const save = (id: string) => async () => { saved.push(id); return true; };
  budget.setSave("primary", save("primary"));
  budget.setSave("reference", save("reference"));
  budget.foreground("primary", true);
  budget.foreground("reference", true);
  budget.foreground("primary", false);
  budget.foreground("reference", false);
  budget.foreground("next", true);
  assert.equal(budget.read("next"), "waiting");
  assert.equal(budget.read("primary"), "mounted");
  await new Promise<void>((resolve) => setImmediate(resolve));
  assert.deepEqual(saved, ["primary"]);
  assert.equal(budget.read("primary"), "parked");
  assert.equal(budget.read("reference"), "mounted");
  assert.equal(budget.read("next"), "mounted");
});

test("저장 실패한 숨은 문서를 유지하고 명시 재시도 때 저장을 다시 확인한다", async () => {
  const budget = new NoteMountBudget();
  for (const id of ["old", "keep", "new"]) budget.register(id);
  let succeeds = false;
  budget.setSave("old", async () => succeeds);
  budget.foreground("old", true);
  budget.foreground("keep", true);
  budget.foreground("old", false);
  budget.foreground("new", true);
  await new Promise<void>((resolve) => setImmediate(resolve));
  assert.equal(budget.read("old"), "mounted");
  assert.equal(budget.read("new"), "blocked");
  succeeds = true;
  budget.retry("new");
  await new Promise<void>((resolve) => setImmediate(resolve));
  assert.equal(budget.read("old"), "parked");
  assert.equal(budget.read("keep"), "mounted");
  assert.equal(budget.read("new"), "mounted");
});

test("오래된 숨은 문서를 보관할 수 없으면 다음 숨은 후보를 검사한다", async () => {
  const budget = new NoteMountBudget();
  const attempted: string[] = [];
  for (const id of ["old", "next", "incoming"]) budget.register(id);
  budget.setSave("old", async () => { attempted.push("old"); return false; });
  budget.setSave("next", async () => { attempted.push("next"); return true; });
  for (const id of ["old", "next"]) budget.foreground(id, true);
  for (const id of ["old", "next"]) budget.foreground(id, false);
  budget.foreground("incoming", true);
  await new Promise<void>((resolve) => setImmediate(resolve));
  assert.deepEqual(attempted, ["old", "next"]);
  assert.equal(budget.read("old"), "mounted");
  assert.equal(budget.read("next"), "parked");
  assert.equal(budget.read("incoming"), "mounted");
});
