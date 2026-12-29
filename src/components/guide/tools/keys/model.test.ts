import assert from "node:assert/strict";
import test from "node:test";
import { classifyKeyPair, getCamelotRelations, isStandardMatch, wrapCamelotNumber } from "./model";

test("카멜롯 숫자 순환: 12 다음은 1, 1 이전은 12", () => {
  assert.equal(wrapCamelotNumber(13), 1);
  assert.equal(wrapCamelotNumber(0), 12);
  assert.equal(wrapCamelotNumber(14), 2);
});

test("카멜롯 관계: 8A의 기본 후보(8A·7A·9A·8B)와 +2 실험용(10A)", () => {
  const relations = getCamelotRelations("8A");
  assert.deepEqual(
    relations.map((entry) => [entry.kind, entry.key, entry.experimental]),
    [
      ["same", "8A", false],
      ["minus1", "7A", false],
      ["plus1", "9A", false],
      ["relative", "8B", false],
      ["boost", "10A", true],
    ],
  );
});

test("카멜롯 경계: 12A의 +1은 1A, +2는 2A", () => {
  assert.equal(classifyKeyPair("12A", "1A"), "plus1");
  assert.equal(classifyKeyPair("12A", "2A"), "boost");
  assert.equal(classifyKeyPair("1B", "12B"), "minus1");
});

test("카멜롯 어울림 판정: +2와 먼 키는 기본 어울림에서 제외", () => {
  assert.equal(isStandardMatch("8A", "7A"), true);
  assert.equal(isStandardMatch("8A", "9A"), true);
  assert.equal(isStandardMatch("8A", "8B"), true);
  assert.equal(isStandardMatch("8A", "10A"), false);
  assert.equal(isStandardMatch("8A", "3B"), false);
});
