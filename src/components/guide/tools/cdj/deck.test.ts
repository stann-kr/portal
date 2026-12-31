import assert from "node:assert/strict";
import test from "node:test";
import { models } from "./models";
import { judge, inLevel, levels, startRound, type Mission } from "./practice";
import { guide, stagePanel } from "./steps";
import { saveDeck, restoreDeck } from "./storage";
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

test("세 기종의 과제를 모두 조작으로 끝내고 묶음마다 한 번만 기록한다", () => {
  const play: Action = { type: "play" }, cue: Action = { type: "cue" }, hot: Action = { type: "hot", value: 0 }, mt: Action = { type: "keylock" };
  const tick: Action = { type: "tick", value: 1 }, four: Action = { type: "beats", value: 4 }, exit: Action = { type: "exit" };
  const actions: Record<Mission, Action[]> = {
    "cue-play": [play, tick, cue],
    "new-cue": [{ type: "turn", value: 0.25 }, cue],
    continue: [cue, play, { type: "release" }],
    bar: [{ type: "turn", value: 1 }, cue],
    break: [{ type: "lock" }, { type: "turn", value: 1.1 }],
    "tempo-match": [{ type: "tempo", value: 1.44 }],
    "master-tempo": [play, { type: "tempo", value: 5 }, mt, mt],
    "screen-loop": [{ type: "screenLoop", value: 4 }],
    "loop-exit": [{ type: "screenLoop", value: 4 }, exit],
    "manual-loop": [{ type: "in" }, { type: "turn", value: 1 }, { type: "out" }],
    "loop-half": [{ type: "screenLoop", value: 4 }, play, { type: "call", value: -1 }, { type: "call", value: 1 }],
    "hot-set": [{ type: "needle", value: 128 }, hot],
    "hot-jump": [hot, play, tick, hot],
    "hot-clear": [hot, { type: "erase" }, hot],
    "beat-jump": [{ type: "jump", value: 1, beats: 16 }],
    "slip-loop": [play, { type: "slip" }, four, tick, exit],
    "quantize-off": [hot, { type: "quantize" }, play, { type: "tick", value: 1 / 2.3 }, hot],
  };
  for (const model of models) {
    if (model === "XDJ-1000MK2") {
      actions["beat-jump"] = Array.from({ length: 4 }, () => ({ type: "jump", value: 1, beats: 4 }));
      actions["slip-loop"] = [play, { type: "slip" }, { type: "in" }, tick, { type: "holdLoop", button: "in" }, tick, exit];
    }
    for (const level of levels) {
      const list = inLevel(level.id);
      for (let attempt = 0; attempt < 2; attempt++) {
        let round = startRound(), now = 0, results = 0;
        for (const { id } of list) {
          let s = { ...initial, model };
          for (const action of [...actions[id], ...actions[id]]) {
            const after = reduce(s, action);
            now += 1000;
            if (action.type !== "tick") {
              const update = judge(round, id, s, action, after, now);
              round = update.round;
              if (update.result) {
                results++;
                assert.deepEqual(update.result, { level: level.id, passed: true, seconds: now / 1000 - 1, detail: { missions: list.length } });
              }
            }
            s = after;
          }
          assert.ok(round.done.includes(id), model + " " + id);
        }
        assert.equal(results, 1);
      }
    }
  }
});

test("따라 하기는 패널을 닫거나 자리를 벗어나면 돌아가고, 오차는 누르기 전 박과 실제로 저장한 박을 구별한다", () => {
  const cue = { type: "cue" } as const, hot = { type: "hot", value: 0 } as const;
  const press = (id: Mission, s: typeof initial, action: Action) => judge(startRound(), id, s, action, reduce(s, action), 0).round;
  const xdj = run({ type: "model", value: "XDJ-1000MK2" });
  const panel = reduce(xdj, { type: "panel", value: "perform" });
  assert.equal(guide("beat-jump", panel, {}).target, "jumpMenu");
  assert.equal(guide("beat-jump", reduce(panel, { type: "panel", value: null }), {}).target, "perform");
  assert.equal(guide("slip-loop", xdj, {}, true).target, "more");
  assert.equal(guide("slip-loop", xdj, {}, true, true).target, "slip");
  const slip = reduce(reduce(panel, { type: "play" }), { type: "slip" });
  assert.equal(guide("loop-half", slip, {}).target, "perform");
  assert.equal(guide("loop-half", slip, {}, true, true).target, "slip");
  const atEnd = { ...initial, position: 128 };
  assert.equal(guide("hot-set", atEnd, {}, true).target, "more");
  assert.equal(guide("hot-set", atEnd, {}, true, true).target, "hot-0");
  assert.equal(guide("hot-set", { ...atEnd, model: xdj.model }, {}, true).target, "perform");
  const tooFar = press("beat-jump", initial, { type: "jump", value: 1, beats: 32 });
  assert.equal(tooFar.evidence.jumped, 0);
  assert.equal(guide("beat-jump", { ...initial, panel: "jump" }, tooFar.evidence).target, "jumpPage");
  assert.equal(guide("beat-jump", { ...initial, panel: "jump" }, tooFar.evidence, true, false, 4).target, "jump-16");
  const ready = { ...initial, position: 4 };
  assert.equal(guide("bar", ready, {}).target, "cue");
  assert.equal(guide("bar", reduce(ready, { type: "turn", value: 1 }), {}).target, "turn");
  assert.match(press("bar", { ...initial, position: 3 }, cue).reason!, /3박 뒤/);
  assert.match(press("hot-set", { ...initial, position: 128.5, quantize: false }, hot).reason!, /반 박 늦게/);
  assert.equal(press("manual-loop", ready, { type: "out" }).done.length, 0);
  assert.equal(press("cue-play", run(hot, hot), cue).done.length, 0);
  assert.equal(press("tempo-match", initial, { type: "tempo", value: 1.36 }).done.length, 1); // 표시 139.9
  assert.equal(press("tempo-match", initial, { type: "tempo", value: 1.3 }).done.length, 0);
  const clear = run(hot, { type: "erase" });
  const partial = { ...startRound(["hot-set", "hot-jump"]), elapsed: 3000, last: 100 };
  const complete = judge(partial, "hot-clear", clear, hot, reduce(clear, hot), 60000);
  assert.equal(complete.result?.seconds, 3);
  assert.equal(judge(complete.round, "hot-clear", clear, hot, reduce(clear, hot), 61000).result, undefined);
  const playing = run(hot, { type: "play" }, { type: "quantize" });
  assert.match(press("quantize-off", { ...playing, position: 2.87 }, hot).reason!, /일찍/);
  assert.ok(press("quantize-off", { ...playing, position: 3.12 }, hot).done.includes("quantize-off"));
  assert.equal(press("quantize-off", { ...playing, position: 3.121 }, hot).done.length, 0);
});

test("사용자별 기종·곡·핫큐·메모리 복원, 곡별 지우기, 깨진 값과 읽기 전용", t => {
  const original = Object.getOwnPropertyDescriptor(globalThis, "localStorage");
  const data = new Map<string, string>();
  const storage = { getItem: (key: string) => data.get(key), setItem: (key: string, value: string) => data.set(key, value) };
  Object.defineProperty(globalThis, "localStorage", { configurable: true, value: storage });
  t.after(() => {
    if (original) Object.defineProperty(globalThis, "localStorage", original);
    else Reflect.deleteProperty(globalThis, "localStorage");
  });
  const s = run({ type: "hot", value: 1 }, { type: "model", value: "CDJ-2000NXS2" }, { type: "load", value: 2 },
    { type: "jump", value: 1 }, { type: "screenLoop", value: 4 }, { type: "memory" }, { type: "hot", value: 2 }, { type: "play" });
  saveDeck(undefined, s, false);
  assert.equal(data.size, 0);
  saveDeck("a", s, false);
  assert.deepEqual(restoreDeck("b"), { deck: initial, follow: true });
  const { deck, follow } = restoreDeck("a");
  assert.deepEqual({ deck, follow }, { deck: { ...initial, track: 2, model: s.model, hot: s.hot, memories: s.memories }, follow: false });
  saveDeck("a", reduce(deck, { type: "clearSaved" }), true);
  assert.deepEqual(restoreDeck("a").deck.hot, { 0: { 1: { start: 0 } } });
  assert.deepEqual(restoreDeck("a").deck.memories, {});
  const key = [...data.keys()][0]!;
  data.set(key, "{");
  assert.deepEqual(restoreDeck("a").deck, initial);
  data.set(key, JSON.stringify({ model: "?", track: 99, playing: true, tracks: {
    "shadow-of-solitude": { hot: { 0: { start: -1 }, 1: { start: 8, end: 7 }, 2: { start: 1000 } }, memory: "?" },
  } }));
  assert.deepEqual(restoreDeck("a").deck, initial);
});

test("무대 따라 하기는 기종별 본체와 화면에 없는 조작만 보조 시트로 안내한다", () => {
  for (const model of models) {
    const deck = { ...initial, model, position: 128 };
    const target = (id: Mission, state = deck) => guide(id, state, {}, true, true).target;
    const hot = target("hot-set");
    assert.equal(hot, model === "XDJ-1000MK2" ? "perform" : "hot-0");
    assert.equal(stagePanel(hot, model), null);
    assert.equal(stagePanel(target("break"), model), "left");
    assert.equal(stagePanel("start", model), model === "CDJ-3000" ? "left" : null);
    assert.equal(stagePanel(target("slip-loop"), model), "left");
    assert.equal(stagePanel(target("tempo-match", reduce(deck, { type: "range" })), model), "right");
    const loop = reduce(reduce(deck, { type: "play" }), { type: "screenLoop", value: 4 });
    const half = target("loop-half", loop);
    assert.equal(stagePanel(half, model), model === "XDJ-1000MK2" ? "left" : null);
    const twice = guide("loop-half", loop, { half: loop.loop! }, true, true).target;
    assert.equal(stagePanel(twice, model), model === "CDJ-3000" ? null : "left");
  }
});
