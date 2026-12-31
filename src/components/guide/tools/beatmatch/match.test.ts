import assert from "node:assert/strict";
import test from "node:test";
import { GUIDE_TRACKS } from "@/lib/guide-tracks";
import { advance, bpm, close, GROOVE_BEATS, grooveOf, inGroove, nextPair, PAIRS, phase, press, push, start, type Pair } from "./match";
import { advice, begin, best, firstLevel, outcome, passed, pauseForStage, quiz, tick } from "./practice";

const slower: Pair = [0, 1], faster: Pair = [1, 5];
test("BPM이 다른 두 곡만 짝짓고, 템포 폭 ±6% 안에서 맞출 수 있다", () => {
  assert.ok(PAIRS.length > 0);
  for (const pair of PAIRS) {
    const s = start(pair);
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
  const s = press(start(faster), "play");
  assert.ok(close(s));
  assert.ok(!close(advance(s, 5)));
  const jog = advance(push(s, 0.05), 0.25);
  assert.ok(phase(jog) > phase(advance(s, 0.25)));
  assert.equal(bpm(jog), bpm(s));
  assert.equal(jog.held, 0);
});
test("0.02% 단위로 맞추고 20초간 손을 떼야 합니다", () => {
  const s = press(start(slower), "play");
  const tempo = Math.round((s.reference / s.base - 1) * 5000) / 50;
  const held = advance({ ...s, b: 0, tempo }, 20);
  assert.equal(held.held, 20);
  assert.equal(push(held, -0.1).held, 0);
});
test("일부러 벌리고 다시 맞추기", () => {
  const s = { ...press(start(slower), "play"), base: 138, b: 0.023 };
  const crossing = advance(push(s, -0.01), 0.5);
  assert.ok(!crossing.aligned);
  const aligned = advance(crossing, 0.25);
  assert.ok(aligned.aligned && !aligned.recovered);
  const displaced = advance(push(aligned, 0.1), 0.6);
  assert.ok(displaced.displaced && !displaced.recovered);
  assert.ok(advance(advance(push(displaced, -0.1), 0.6), 0.25).recovered);
});

test("출력 지연을 빼고 첫 박의 앞섬과 뒤처짐을 가른다. 미리 듣기에서 이어 가면 출발이 바뀌지 않는다", () => {
  const ready = advance(start(slower, "phase"), 60 / 138);
  assert.equal(ready.a, 1);
  assert.equal(ready.b, 0);
  for (const offset of [-0.32, -0.08, 0, 0.08, 0.45]) {
    const late = advance({ ...ready, a: 1 - offset }, 0.07);
    const played = press(late, "play", 0.07);
    assert.ok(Math.abs(played.offset - offset * 100) < 1e-8);
    assert.ok(Math.abs(phase(played) - offset) < 1e-8);
  }
  const preview = advance(press(ready, "cue"), 0.2);
  assert.ok(preview.b > 0);
  assert.equal(preview.held, 0);
  assert.equal(press(preview, "release").b, 0);
  const continued = press(press(preview, "play"), "release");
  assert.equal(continued.b, preview.b);
  assert.equal(continued.offset, 0);
  assert.equal(continued.mode, "play");
  assert.equal(press(continued, "cue").b, 0);
});

test("손을 떼고 단계별 시간을 채워야 통과한다. 화면을 본 귀 연습은 저장하지 않는다", () => {
  for (const level of ["phase", "both", "ear"] as const) {
    const r = begin(level, slower);
    const goal = level === "phase" ? 8 : 20;
    tick(r, goal, false);
    assert.ok(!passed(r) && !outcome(r).recordable);
    if (level === "phase") assert.equal(bpm(r.match), r.match.reference);
    else r.match.tempo = (138 / 136 - 1) * 100;
    r.match = press({ ...r.match, a: 0.04 }, "play");
    r.firstOffset = r.match.offset;
    tick(r, 0.5, false);
    assert.ok(!outcome(r).recordable);
    tick(r, 1, true);
    assert.equal(r.match.held, 0);
    tick(r, goal - 0.1, false);
    assert.ok(!passed(r));
    tick(r, 0.1, false);
    assert.ok(passed(r));
    const { result, recordable } = outcome(r);
    assert.ok(recordable);
    assert.equal(result.detail.driftPct, 4);
    assert.equal(result.detail.startOffsetPct, -4);
    assert.equal(result.detail.tempoGapPct, 0);
    if (level === "ear") {
      r.revealed = true;
      assert.ok(!outcome(r).recordable);
    }
    assert.match(advice(result, r.match, true), /평균 차이/);
    assert.match(advice(result, { ...r.match, tempo: 0 }, true), /1.47% 더 높인/);
    assert.match(advice({ ...result, detail: { ...result.detail, startOffsetPct: 20 } }, r.match, true), /조금 늦게/);
    const better = { ...result, detail: { ...result.detail, driftPct: 2 } };
    assert.equal(best([result, better, { ...result, seconds: 1, passed: false }]), better);
    assert.equal(firstLevel([result]), level === "phase" ? "tempo" : "phase");
  }
});

test("다섯 쌍을 박에 붙여 출발시키고 템포 차이를 0.8%까지 줄인다. 다 풀고 네 문제를 맞혀야 통과한다", () => {
  for (const first of PAIRS) {
    for (const random of [0, 0.42, 0.999]) {
      const items = quiz(first, () => random);
      assert.equal(items.length, 5);
      assert.equal(new Set(items.map(q => [...q.pair].sort().join())).size, 5);
      assert.equal(new Set(items.map(q => Math.sign(q.gap))).size, 2);
      let previous = Infinity;
      for (const { pair, gap } of items) {
        const s = start(pair, "tempo", gap);
        assert.equal(s.mode, "play");
        assert.ok(close(s));
        assert.ok(Math.abs(s.tempo) <= 6);
        assert.ok(Math.abs((bpm(s) / s.reference - 1) * 100 - gap) < 1e-8);
        assert.ok(Math.abs(gap) >= 0.8 && Math.abs(gap) < previous);
        previous = Math.abs(gap);
      }
      assert.equal(previous, 0.8);
    }
  }
  const r = begin("tempo", faster);
  assert.ok(!passed({ ...r, answered: 4, correct: 4 }));
  assert.ok(!passed({ ...r, answered: 5, correct: 3 }));
  assert.ok(passed({ ...r, answered: 5, correct: 4 }));
});

test("무대를 닫으면 미리 듣기는 풀고 재생 위치와 한 판의 판정은 이어 간다", () => {
  const round = begin("both", slower);
  round.ready = true;
  round.match = press(round.match, "cue");
  tick(round, 0.5, false);
  const preview = pauseForStage(round);
  assert.equal(preview.match.mode, "cue");
  assert.equal(preview.match.b, 0);
  assert.equal(preview.ready, false);

  round.match = press(round.match, "play");
  tick(round, 2, false);
  const paused = pauseForStage(round);
  assert.equal(paused.cut, true);
  assert.equal(paused.ready, false);
  assert.deepEqual(paused.match, round.match);
  assert.deepEqual(outcome(paused), outcome(round));
  tick(paused, 0.25, false);
  assert.equal(paused.elapsed, round.elapsed + 0.25);
});
