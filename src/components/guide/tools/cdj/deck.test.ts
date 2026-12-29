import assert from "node:assert/strict";
import test from "node:test";
import { atCue, initial, reduce, speed, type Action } from "./deck";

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
  const loop = run({ type: "four" }, { type: "size", value: 16 }, { type: "jump", value: 1 });
  assert.deepEqual(loop.loop, { start: 16, end: 20 });
  assert.ok(reduce({ ...loop, playing: true }, { type: "tick", value: 3 }).position < 20);
});
test("SEARCH 미세 이동과 조그, TRACK SEARCH 두 번", () => {
  const step = run({ type: "search", value: 1 });
  assert.ok(step.position > 0 && step.position < 0.1);
  assert.ok(reduce(step, { type: "turn", value: 1 }).position > 90);
  const back = { type: "track", value: -1 } as const;
  assert.equal(run(back).track, initial.track);
  assert.equal(run(back, { type: "track", value: 0 }, back).track, initial.track - 1);
});
test("정지 조그 한 바퀴, VINYL 윗면 정지, CDJ 임시 가속", () => {
  assert.equal(run({ type: "turn", value: 1 }).position, 3.9);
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
