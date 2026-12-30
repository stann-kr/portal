import assert from "node:assert/strict";
import test from "node:test";
import { GUIDE_FIGURE_SPOTS } from "./guide-figure-spots";
import { guideTableKind, segmentGuideHtml } from "./guide-figures";

const spotAsset = Object.keys(GUIDE_FIGURE_SPOTS)[0]!;
const figure = (src: string, name: string, id: string) =>
  `<img src="/api/guide-assets/${src}" alt="${name}" data-block-id="${id}"><p data-block-id="${id}-c">${name}</p>`;
const table = (rows: string) => `<table><thead><tr><th>번호</th><th>이름</th><th>기능</th></tr></thead><tbody>${rows}</tbody></table>`;

test("가이드 그림: 이어지는 그림은 한 묶음, 번호 표는 다음 h2 전까지 곁에 두고 표마다 번호를 따로 찾는다", () => {
  const html = `<p>앞 글</p>${figure(spotAsset, "CDJ-3000 · 버튼 번호", "a")}${figure("plain", "XDJ · 버튼 번호", "b")}`
    + `<h3>공통</h3>${table("<tr><td>1</td><td>EQ</td><td>노브</td></tr>")}<h3>전용</h3>${table("<tr><td><p>1</p></td><td>COLOR</td><td>필터</td></tr>")}`
    + `<p>뒤 글</p><h2>믹서</h2>${table("<tr><td>9</td><td>다른 구역</td><td></td></tr>")}`;
  const segments = segmentGuideHtml(html);
  assert.deepEqual(segments.map((segment) => segment.kind), ["html", "figures", "html"]);
  const group = segments[1]!;
  assert.ok(group.kind === "figures");
  assert.deepEqual(group.figures.map((item) => [item.label, item.blockId, item.captionBlockId, item.spots !== null]), [
    ["CDJ-3000", "a", "a-c", true], ["XDJ", "b", "b-c", false],
  ]);
  assert.deepEqual(group.parts.map((part) => [part.key, part.name]), [["0:1", "EQ"], ["1:1", "COLOR"]]);
  assert.match(group.companionHtml ?? "", /공통[\s\S]*전용/u);
  assert.doesNotMatch(group.companionHtml ?? "", /뒤 글/u);
  assert.ok(segments[2]!.kind === "html" && segments[2]!.html.startsWith("<p>뒤 글</p><h2>"));
});

test("가이드 그림: 이름표가 없는 캡처 사진과 그림이 없는 글은 본문 그대로 둔다", () => {
  const html = '<p>글</p><img src="/api/guide-assets/x" alt="Beatport 화면"><img src="/api/guide-assets/y" alt="레이블 화면"><ol><li>목록</li></ol>';
  assert.deepEqual(segmentGuideHtml(html), [{ kind: "html", html }]);
  assert.deepEqual(segmentGuideHtml(""), []);
});

test("번호 설명과 넓은 기종 비교표만 읽기 배치를 바꾼다", () => {
  assert.equal(guideTableKind(["번호", "이름", "기능"]), "parts");
  assert.equal(guideTableKind(["찾을 것", "CDJ-3000", "CDJ-2000NXS2", "XDJ-RX3"]), "comparison");
  assert.equal(guideTableKind(["조작", "VINYL", "CDJ"]), "plain");
});
