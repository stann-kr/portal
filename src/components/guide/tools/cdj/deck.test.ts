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
  assert.deepEqual(reduce(s, { type: "holdLoop", button: "cutter", start: 1 }).loop, { start: 1, end: 9 });
  assert.deepEqual(reduce(s, { type: "holdLoop", button: "in", start: 1 }).loop, { start: 1, end: 5 });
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
