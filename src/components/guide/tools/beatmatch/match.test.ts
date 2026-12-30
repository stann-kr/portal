import assert from "node:assert/strict";
import test from "node:test";
import { GUIDE_TRACKS } from "@/lib/guide-tracks";
import { advance, bpm, close, GROOVE_BEATS, grooveOf, inGroove, nextPair, PAIRS, phase, push, start, type Pair } from "./match";

const slower: Pair = [0, 1], faster: Pair = [1, 5];
test("BPM이 다른 두 곡만 짝짓고, 템포 폭 ±6% 안에서 맞출 수 있다", () => {
  assert.ok(PAIRS.length > 0);
  for (const pair of PAIRS) {
    const s = start(pair, 0.5);
    assert.notEqual(s.base, s.reference);
    assert.ok(Math.abs(s.reference / s.base - 1) < 0.06);
    assert.ok(!close(s));
    assert.notDeepEqual(nextPair(pair, 0.999), pair);
  }
});
test("되풀이하는 16마디는 브레이크와 겹치지 않는다", () => {
  GUIDE_TRACKS.forEach((track, i) => {
    const { start: from, end } = grooveOf(i);
    assert.ok(track.breaks.every(([a, b]) => end <= a || from >= b));
    assert.equal(inGroove(i, GROOVE_BEATS + 1.5), from + 1.5);
  });
});
test("조그는 위치만 바꾸고 템포 차이는 다시 벌어집니다", () => {
  const s = { ...start(faster, 0), b: 0 };
  assert.ok(close(s));
  assert.ok(!close(advance(s, 5)));
  const jog = advance(push(s, 0.05), 0.25);
  assert.ok(phase(jog) > phase(advance(s, 0.25)));
  assert.equal(bpm(jog), bpm(s));
  assert.equal(jog.held, 0);
});
test("0.02% 단위로 맞추고 20초간 손을 떼야 합니다", () => {
  const s = start(slower, 0);
  const tempo = Math.round((s.reference / s.base - 1) * 5000) / 50;
  const held = advance({ ...s, b: 0, tempo }, 20);
  assert.equal(held.held, 20);
  assert.equal(push(held, -0.1).held, 0);
});
test("일부러 벌리고 다시 맞추기", () => {
  const s = { ...start(slower, 0), base: 138, b: 0.023 };
  const crossing = advance(push(s, -0.01), 0.5);
  assert.ok(!crossing.aligned);
  const aligned = advance(crossing, 0.25);
  assert.ok(aligned.aligned && !aligned.recovered);
  const displaced = advance(push(aligned, 0.1), 0.6);
  assert.ok(displaced.displaced && !displaced.recovered);
  assert.ok(advance(advance(push(displaced, -0.1), 0.6), 0.25).recovered);
});
