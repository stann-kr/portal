import assert from "node:assert/strict";
import test from "node:test";
import { atCue, hotCues, initial, reduce, speed, type Action } from "./deck";

const run = (...actions: Action[]) => actions.reduce(reduce, initial);
test("흰 바 미리듣기와 PLAY 이어 재생, 재생 중 CUE", () => {
  const preview = run({ type: "cue" }, { type: "tick", value: 1 });
  assert.ok(preview.playing && preview.preview && preview.position > 2);
  assert.equal(reduce(preview, { type: "release" }).position, 0);
  const play = reduce(reduce(preview, { type: "play" }), { type: "release" });
  assert.ok(play.playing && !play.preview);
  assert.ok(atCue(reduce(play, { type: "cue" })));
  assert.ok(reduce(play, { type: "in" }).playing);
});
test("빨간 바에서만 새 큐 설정, 4박 루프도 통째로 이동", () => {
  const red = run({ type: "jump", value: 1 });
  assert.ok(!atCue(red));
  assert.equal(reduce(red, { type: "cue" }).cue, 4);
  const loop = run({ type: "beats", value: 4 }, { type: "size", value: 16 }, { type: "jump", value: 1 });
  assert.deepEqual(loop.loop, { start: 16, end: 20 });
  assert.ok(reduce({ ...loop, playing: true }, { type: "tick", value: 3 }).position < 20);
});
test("SEARCH 미세 이동과 조그, TRACK SEARCH 두 번", () => {
  const step = run({ type: "search", value: 1 });
  assert.ok(step.position > 0 && step.position < 0.1);
  assert.ok(reduce(step, { type: "turn", value: 1 }).position > 90);
  const back = { type: "track", value: -1 } as const;
  assert.equal(run(back).track, initial.track);
  assert.equal(run(back, { type: "track", value: 0 }, back).track, 5);
});
test("정지 조그 한 바퀴, VINYL 윗면 정지, CDJ 임시 가속", () => {
  assert.equal(run({ type: "turn", value: 1 }).position, 4.14);
  const touch = { type: "touch", top: true } as const;
  assert.equal(speed(run({ type: "play" }, touch)), 0);
  const push = run({ type: "vinyl" }, { type: "play" }, touch, { type: "turn", value: 0.1 });
  assert.ok(speed(push) > 1);
  assert.ok(speed(reduce(push, { type: "tick", value: 1 })) < 1.001);
});
test("CDJ 모드의 PLAY 정지와 CUE 정지, 조그 검색 후 보통 속도", () => {
  const play = { type: "play" } as const;
  const paused = run({ type: "vinyl" }, play, { type: "tick", value: 1 }, play);
  assert.ok(paused.stutter && !reduce(paused, { type: "cue" }).stutter);
  const search = run(play, { type: "search", value: 1 });
  assert.ok(speed(search) > 1);
  assert.equal(speed(reduce(search, { type: "turn", value: 0.1 })), 1);
});
test("곡 끝까지 가도 CUE와 PLAY로 다시 시작", () => {
  const play = { type: "play" } as const, cue = { type: "cue" } as const, tick = { type: "tick", value: 999 } as const;
  const end = run(play, tick);
  assert.ok(!end.playing);
  assert.equal(reduce(end, cue).position, 0);
  assert.ok(reduce(reduce(end, play), { type: "tick", value: 1 }).playing);
  // 조그로 끝까지 감아도 큐는 재생할 자리가 남고, 미리듣기는 손을 뗀 뒤 멈춰 있는다.
  const last = run({ type: "lock" }, { type: "turn", value: 99 }, cue);
  const preview = reduce(reduce(last, cue), tick);
  assert.ok(!preview.playing && !preview.preview && atCue(preview));
  assert.ok(!reduce(preview, { type: "release" }).playing);
});
test("루프 절반·두 배와 RELOOP, 핫큐는 곡마다 따로", () => {
  const four = { type: "beats", value: 4 } as const, exit = { type: "exit" } as const;
  assert.deepEqual(run(four, four).loop, { start: 0, end: 2 });
  assert.deepEqual(run(four, exit, exit).loop, { start: 0, end: 4 });
  const saved = run({ type: "jump", value: 1 }, { type: "hot", value: 0 }, { type: "cue" }, { type: "jump", value: 1 }, { type: "hot", value: 0 });
  assert.ok(saved.playing && saved.position === 4);
  assert.deepEqual(hotCues(reduce(saved, { type: "load", value: 2 })), {});
});
test("멈춘 상태에서 SEARCH를 누르고 있으면 이어서 감고, 떼면 그 자리에서 멈춘다", () => {
  const held = run({ type: "search", value: 1 }, { type: "tick", value: 0.4 }, { type: "tick", value: 1 });
  assert.ok(held.position > 10 && !held.playing);
  const released = reduce(held, { type: "search", value: 0 });
  assert.equal(reduce(released, { type: "tick", value: 1 }).position, held.position);
  assert.ok(!atCue(released));
});
test("기종 전환과 마스터 템포는 재생과 위치를 보존하고 NXS2의 긴 누름은 처음 누른 자리를 쓴다", () => {
  const s = run({ type: "jump", value: 1 }, { type: "cue" }, { type: "play" }, { type: "keylock" }, { type: "model", value: "CDJ-2000NXS2" });
  assert.ok(s.playing && s.keyLock && s.position === 4 && s.cue === 4);
  const held = { type: "tick", value: 1.1 } as const;
  const cutter = reduce(s, { type: "beats", value: 4 });
  assert.deepEqual(cutter.loop, { start: 4, end: 8 });
  assert.deepEqual(reduce(reduce(cutter, held), { type: "holdLoop", button: "cutter" }).loop, { start: 4, end: 12 });
  const pressed = reduce(s, { type: "in" });
  assert.deepEqual(reduce(reduce(pressed, held), { type: "holdLoop", button: "in" }).loop, { start: 4, end: 8 });
});
test("화면 루프는 박 수를 그대로 쓰고, 본체 점프 길이와 무관하게 이동한다", () => {
  const loop = run({ type: "beats", value: 4 }, { type: "screenLoop", value: 0.25 }, { type: "jump", value: 1, beats: 1 });
  assert.deepEqual(loop.loop, { start: 1, end: 1.25 });
});
test("전체 파형은 정지 중이거나 VINYL 윗면을 누른 상태에서만 이동한다", () => {
  const seek = { type: "needle", value: 35 } as const, play = { type: "play" } as const, top = { type: "touch", top: true } as const;
  assert.equal(run(seek).position, 35);
  assert.equal(run(play, seek).position, 0);
  assert.equal(run(play, top, seek).position, 35);
  assert.equal(run(play, { type: "vinyl" }, top, seek).position, 0);
});
test("QUANTIZE는 큐·루프·핫큐·점프를 박에 맞추고 끄면 그대로 둔다", () => {
  for (const quantize of [true, false]) {
    const s = { ...initial, quantize, position: 4.7 };
    const at = quantize ? 5 : 4.7;
    assert.equal(reduce(s, { type: "cue" }).cue, at);
    assert.equal(reduce(s, { type: "in" }).cue, at);
    assert.equal(reduce(s, { type: "out" }).loop?.end, at);
    assert.equal(reduce(s, { type: "screenLoop", value: 2 }).loop?.start, at);
    assert.equal(hotCues(reduce(s, { type: "hot", value: 2 }))[2]?.start, at);
    assert.equal(reduce(s, { type: "jump", value: 1 }).position, at + 4);
  }
});
test("SLIP에서 멈춤·스크래치·루프·핫큐를 풀면 원래 곡 위치로 돌아간다", () => {
  const play = { type: "play" } as const;
  const s = run({ type: "hot", value: 0 }, { type: "jump", value: 1 }, play, { type: "slip" });
  for (const [begin, end] of [
    [play, play], [{ type: "touch", top: true }, { type: "lift" }], [{ type: "beats", value: 4 }, { type: "exit" }],
    [{ type: "screenLoop", value: 1 }, { type: "endSlip", kind: "screen" }],
    [{ type: "hot", value: 0 }, { type: "endSlip", kind: "hot" }],
  ] satisfies [Action, Action][]) {
    const resumed = [begin, { type: "tick", value: 3 } as const, end].reduce(reduce, s);
    assert.ok(resumed.playing && !resumed.loop && !resumed.background);
    assert.ok(Math.abs(resumed.position - 10.9) < 0.0001);
  }
});
test("템포 범위는 페이더 위치를 유지하고 WIDE 최저점에서 멈춘다", () => {
  const range = { type: "range" } as const;
  const full = run({ type: "tempo", value: -6 }, range, range, range, { type: "play" });
  assert.equal(full.tempo, -100);
  assert.equal(speed(full), 0);
  assert.equal(reduce(full, range).tempo, -6);
});
test("메모리 큐와 핫큐에 루프를 저장하고 개별 삭제한다", () => {
  const s = run({ type: "jump", value: 1 }, { type: "beats", value: 4 }, { type: "memory" }, { type: "hot", value: 0 },
    { type: "exit" }, { type: "jump", value: 1 }, { type: "call", value: -1 });
  assert.deepEqual(s.loop, { start: 4, end: 8 });
  const empty = reduce(s, { type: "delete" });
  assert.deepEqual(empty.memories[0], []);
  const hot = reduce(reduce(empty, { type: "exit" }), { type: "hot", value: 0 });
  assert.deepEqual(hot.loop, s.loop);
  assert.deepEqual(hotCues(reduce(reduce(hot, { type: "erase" }), { type: "hot", value: 0 })), {});
});
test("루프 IN/OUT은 조그와 SEARCH로 조절하고 10초 뒤 끝난다", () => {
  const s = run({ type: "beats", value: 4 }, { type: "in" }, { type: "turn", value: 0.01 }, { type: "in" },
    { type: "out" }, { type: "search", value: 1 }, { type: "tick", value: 10 });
  assert.ok(s.loop && s.loop.start > 0 && s.loop.end > 4 && !s.adjust);
});
test("역재생과 SLIP REV는 돌아갈 위치가 다르다", () => {
  const s = run({ type: "jump", value: 1 }, { type: "play" });
  const tick = { type: "tick", value: 1 } as const;
  assert.ok(reduce(reduce(s, { type: "reverse" }), tick).position < 4);
  const slip = reduce(reduce(s, { type: "slipReverse" }), tick);
  assert.equal(reduce(slip, { type: "endSlip", kind: "reverse" }).position, 6.3);
});
test("AUTO CUE는 다음 곡의 첫 박에서 기다리고 TIME은 유지한다", () => {
  const s = run({ type: "play" }, { type: "time" }, { type: "autoCue" }, { type: "track", value: 1 });
  assert.ok(!s.playing && atCue(s) && s.elapsed && s.track === 1);
});
test("KEY SHIFT와 확대는 재생 속도에 영향을 주지 않고 VINYL 감속은 서서히 멈춘다", () => {
  const s = run({ type: "play" }, { type: "shift", value: 1 }, { type: "zoom", value: 2 }, { type: "brake", value: 1 });
  assert.ok(s.keyShift === 1 && s.zoom === 2 && speed(s) === 1);
  const half = reduce(reduce(s, { type: "play" }), { type: "tick", value: 0.5 });
  assert.equal(speed(half), 0.5);
  assert.equal(speed(reduce(half, { type: "tick", value: 0.5 })), 0);
});
test("TEMPO RESET은 페이더 위치만 기억하고 해제한 순간 반영한다", () => {
  const s = run({ type: "reset" }, { type: "tempo", value: 5 });
  assert.equal(s.tempo, 0);
  assert.equal(reduce(s, { type: "reset" }).tempo, 5);
});
