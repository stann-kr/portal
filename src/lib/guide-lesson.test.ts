import assert from "node:assert/strict";
import test from "node:test";
import { sanitizeHtml } from "@/lib/sanitize-html";
import { missionExplanation, splitGuideLesson } from "@/lib/guide-lesson";

const tools = new Set(["cdj"]);

test("가이드 본문은 h2마다 한 단계가 되고 머리글은 첫 단계에, 도구 링크는 그 자리에 놓인다", () => {
  const html = sanitizeHtml('<p data-block-id="a1">머리글</p><h2 data-block-id="a2">첫 구역</h2><p data-block-id="a3"><a href="#tool-cdj">직접 해 보기</a></p><ul><li data-block-id="a4"><p data-block-id="a5">글</p></li></ul><h2 data-block-id="b1">둘째</h2><p data-block-id="b2"><a href="#tool-none">모르는 도구</a></p>');
  const [first, second, ...rest] = splitGuideLesson(html, tools);
  assert.equal(rest.length, 0);
  assert.equal(first!.title, "첫 구역");
  assert.deepEqual(first!.parts.map((part) => part.kind), ["html", "tool", "html"]);
  assert.deepEqual(first!.parts[1], { kind: "tool", toolId: "cdj", label: "직접 해 보기", blockId: "a3" });
  assert.deepEqual(first!.blockIds, ["a1", "a2", "a3", "a4", "a5"]);
  // 모르는 도구는 글로 남아 내용이 사라지지 않는다.
  assert.match(second!.parts[0]!.kind === "html" ? second!.parts[0]!.html : "", /모르는 도구/u);
});

test("h3가 둘 이상이면 접는 글로 나누고 합치면 원문과 같은 글이다", () => {
  const [step] = splitGuideLesson("<h2>구역</h2><p>앞</p><h3>하나</h3><p>가</p><h3>둘</h3><p>나</p>", tools);
  const part = step!.parts[0]!;
  assert.ok(part.kind === "html");
  assert.equal(part.introHtml, "<h2>구역</h2><p>앞</p>");
  assert.deepEqual(part.folds.map((fold) => [fold.title, fold.bodyHtml]), [["하나", "<p>가</p>"], ["둘", "<p>나</p>"]]);
});

test("과제 설명은 같은 단계에 같은 제목이 딱 하나 있을 때만 연결한다", () => {
  const [step] = splitGuideLesson("<h2>조작</h2><h3>한 <strong>마디</strong> 옮기기</h3><h2>다음</h2><h3>큐를 잡는 순서</h3>", tools);
  assert.equal(missionExplanation("bar", step.headings), "한 마디 옮기기");
  assert.equal(missionExplanation("new-cue", step.headings), null);
  assert.equal(missionExplanation("bar", [...step.headings, ...step.headings]), null);
});
