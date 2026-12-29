import assert from "node:assert/strict";
import test from "node:test";
import { advance, bpm, close, phase, push, reference, start } from "./match";

test("두 방향의 임의 템포와 박 경계", () => {
  assert.ok(bpm(start(0.1, 0)) < reference);
  assert.ok(bpm(start(0.9, 1)) > reference);
  assert.ok(phase(start(0.1, 1)) < 0);
  assert.ok(!close(start(0.9, 0)));
});
test("조그는 위치만 바꾸고 템포 차이는 다시 벌어집니다", () => {
  const s = { ...start(0.9, 0), b: 0 };
  assert.ok(close(s));
  assert.ok(!close(advance(s, 5)));
  const jog = advance(push(s, 0.05), 0.25);
  assert.ok(phase(jog) > phase(advance(s, 0.25)));
  assert.equal(bpm(jog), bpm(s));
  assert.equal(jog.held, 0);
});
test("0.02% 단위로 맞추고 20초간 손을 떼야 합니다", () => {
  const s = start(0.1, 0);
  const tempo = Math.round((reference / s.base - 1) * 5000) / 50;
  const held = advance({ ...s, b: 0, tempo }, 20);
  assert.equal(held.held, 20);
  assert.equal(push(held, -0.1).held, 0);
});
test("일부러 벌리고 다시 맞추기", () => {
  const s = { ...start(0.5, 0), base: reference, b: 0.023 };
  const crossing = advance(push(s, -0.01), 0.5);
  assert.ok(!crossing.aligned);
  const aligned = advance(crossing, 0.25);
  assert.ok(aligned.aligned && !aligned.recovered);
  const displaced = advance(push(aligned, 0.1), 0.6);
  assert.ok(displaced.displaced && !displaced.recovered);
  assert.ok(advance(advance(push(displaced, -0.1), 0.6), 0.25).recovered);
});
