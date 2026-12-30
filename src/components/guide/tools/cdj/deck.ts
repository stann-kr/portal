import { GUIDE_TRACKS } from "@/lib/guide-tracks";

import { layout, beatLabel, type Model, type Panel } from "./models";

export const PADS = "ABCDEFGH";
/** 큐는 곡 끝에 붙여 잡지 않는다. 끝에 잡히면 미리듣기가 바로 끝난다. */
const TAIL = 4;
export const trackOf = (s: Deck) => GUIDE_TRACKS[s.track]!;
export const bps = (s: Deck) => trackOf(s).bpm / 60;
export const inBreak = (s: Deck) => trackOf(s).breaks.some(([start, end]) => s.position >= start && s.position < end);
export const hotCues = (s: Deck) => s.hot[s.track] ?? {};

type Direction = -1 | 1;
export const ranges = [6, 10, 16, 100] as const;
export const rangeLabel = (n: number) => n === 100 ? "WIDE" : "±" + n;
export const tempoStep = (n: number) => n === 100 ? 0.5 : n === 6 ? 0.02 : 0.05;
export const memory = (s: Deck) => s.memories[s.track] ?? [];
type Point = { start: number; end?: number };
type Slip = { kind: "loop" | "screen" | "hot" | "scratch" | "pause" | "reverse"; position: number; beats: number };
type Loop = { start: number; end: number };
export type Deck = {
  quantize: boolean;
  slip: boolean;
  background: Slip | null;
  reverse: boolean;
  range: typeof ranges[number];
  memories: Record<number, Point[]>;
  deleting: boolean;
  adjust: { edge: "in" | "out"; origin: number; idle: number } | null;
  elapsed: boolean;
  autoCue: boolean;
  keyShift: number;
  zoom: number;
  brake: number;
  release: number;
  motor: number; // VINYL 가속·감속 중의 속도 비율
  model: Model;
  keyLock: boolean;
  panel: Panel;
  bank: number;
  track: number;
  position: number; // All transport coordinates are beats.
  cue: number;
  playing: boolean;
  preview: boolean;
  vinyl: boolean;
  scratch: boolean;
  tempo: number;
  reset: boolean;
  fader: number;
  bend: number;
  search: number;
  searchHeld: number; // 멈춘 상태에서 SEARCH를 누르고 있는 시간(초)
  fastJog: boolean;
  stutter: boolean;
  lock: boolean;
  trackHeld: boolean;
  turns: number;
  backWindow: number;
  jump: number;
  loop: Loop | null;
  lastLoop: Loop | null;
  hot: Record<number, Record<number, Point>>; // 곡 → 패드 → 박
  message: string;
};
export const initial: Deck = {
  quantize: true, slip: false, background: null, reverse: false, range: 6, memories: {}, deleting: false, adjust: null,
  elapsed: false, autoCue: false, keyShift: 0, zoom: 1, brake: 0, release: 0, motor: 0,
  model: "CDJ-3000", keyLock: false, panel: null, bank: 0,
  track: 0, position: 0, cue: 0, playing: false, preview: false,
  vinyl: true, scratch: false, tempo: 0, reset: false, fader: 0, stutter: false, fastJog: false, bend: 0, search: 0, searchHeld: 0, lock: false,
  trackHeld: false, turns: 0, backWindow: 0, jump: 4, loop: null, lastLoop: null, hot: {},
  message: "조그를 시계 방향으로 돌려 큐에서 벗어나 보세요.",
};
export type Action =
  | { type: "clearSaved" }
  | { type: "reset" | "quantize" | "slip" | "range" | "memory" | "delete" | "erase" | "reverse" | "slipReverse" | "time" | "autoCue" }
  | { type: "shift" | "zoom" | "brake" | "releaseTime"; value: number }
  | { type: "endSlip"; kind: Slip["kind"] }
  | { type: "call"; value: Direction }
  | { type: "model"; value: Model }
  | { type: "panel"; value: Panel }
  | { type: "keylock" | "bank" }
  | { type: "holdLoop"; button: "in" | "cutter" }
  | { type: "screenLoop" | "needle"; value: number }
  | { type: "play" | "cue" | "release" | "vinyl" | "lock" | "in" | "out" | "exit" | "lift" | "stop" }
  | { type: "touch"; top: boolean }
  | { type: "tempo" | "size" | "turn" | "tick" | "beats" | "hot" | "load"; value: number }
  | { type: "jump"; value: Direction; beats?: number }
  | { type: "search" | "track"; value: Direction | 0 };

const clamp = (s: Deck, n: number, tail = 0) => Math.max(0, Math.min(trackOf(s).beats - tail, n));
const ended = (s: Deck) => s.position >= trackOf(s).beats;
export const atCue = (s: Deck) => Math.abs(s.cue - s.position) < 0.00001;
/** 멈춘 상태의 SEARCH는 짧게 누르면 조금 옮기고, 이만큼 넘게 누르면 이어서 감는다. */
const HOLD = 0.3;
const snap = (s: Deck, at: number) => s.quantize ? Math.round(at) : at;
const moving = (s: Deck) => s.playing && !s.scratch;
const normal = (s: Deck) => 1 + s.tempo / 100;
export function speed(s: Deck) {
  if (s.search && !s.fastJog && (s.playing || s.searchHeld >= HOLD)) return s.search * 6;
  return (s.reverse ? -1 : 1) * s.motor * Math.max(0, normal(s) + s.bend);
}

function background(s: Deck, kind: Slip["kind"], force = false): Slip | null {
  if (!s.playing || (!s.slip && !force)) return null;
  return { kind, position: s.background?.position ?? s.position, beats: 0 };
}

function resume(s: Deck): Deck {
  if (!s.background) return s;
  const position = s.background.position;
  const playing = position < trackOf(s).beats;
  return { ...s, playing, position, background: null, scratch: false, loop: null, adjust: null,
    reverse: false, motor: playing ? 1 : 0, message: "원래 흘러가던 위치에서 이어 갑니다." };
}

function adjustLoop(s: Deck, delta: number): Deck {
  if (!s.loop || !s.adjust) return s;
  const { edge, origin } = s.adjust;
  const step = bps(s) / 150; // 반 프레임
  const amount = Math.sign(delta) * Math.max(1, Math.round(Math.abs(delta) / step)) * step;
  const limit = s.model === "CDJ-3000" ? trackOf(s).beats : 60 * step;
  const start = edge === "in" ? Math.max(0, origin - limit, Math.min(origin + limit, s.loop.end - step, s.loop.start + amount)) : s.loop.start;
  const end = edge === "out" ? clamp(s, Math.max(start + step, s.loop.end + amount)) : s.loop.end;
  const loop = { start, end };
  return { ...s, loop, lastLoop: loop, adjust: { ...s.adjust, idle: 0 },
    position: s.position < start || s.position >= end ? start : s.position,
    message: (edge === "in" ? "시작" : "끝") + "을 옮겨 " + (end - start).toFixed(3) + "박을 반복합니다." };
}

function recall(s: Deck, dir: Direction): Deck {
  if (s.loop && s.playing) return reduce(s, { type: "beats", value: dir < 0 ? 4 : 8 });
  const list = memory(s);
  const point = dir < 0 ? list.findLast(p => p.start < s.position) : list.find(p => p.start > s.position);
  if (!point) return { ...s, message: "이 방향에는 저장한 큐가 없습니다." };
  const loop = point.end === undefined ? null : { start: point.start, end: point.end };
  return { ...reduce(s, { type: "stop" }), position: point.start, cue: point.start, loop, lastLoop: loop ?? s.lastLoop,
    message: loop ? "저장한 루프에서 기다립니다." : "저장한 큐에서 기다립니다." };
}

function load(s: Deck, delta: number): Deck {
  const count = GUIDE_TRACKS.length;
  const track = ((s.track + delta) % count + count) % count;
  return { ...initial, track, quantize: s.quantize, range: s.range, memories: s.memories, autoCue: s.autoCue, elapsed: s.elapsed,
    zoom: s.zoom, brake: s.brake, release: s.release, model: s.model, keyLock: s.keyLock, bank: s.bank, reset: s.reset, fader: s.fader, tempo: s.tempo, vinyl: s.vinyl, jump: s.jump, hot: s.hot, playing: s.playing && !s.preview && !s.autoCue,
    trackHeld: true, message: s.autoCue ? "첫 소리 앞에 큐를 잡고 멈췄습니다." : delta ? `${GUIDE_TRACKS[track]!.title} 곡을 불러왔습니다.` : "지금 곡의 처음으로 돌아왔습니다." };
}

function looped(s: Deck, start: number, size: number, message: string): Deck {
  const loop = { start, end: start + size };
  return { ...s, loop, lastLoop: loop, adjust: null, background: s.loop ? s.background : background(s, "loop"),
    position: s.position < start ? start : s.position >= loop.end ? start + (s.position - start) % size : s.position, message };
}

export function reduce(s: Deck, a: Action): Deck {
  let next = apply(s, a);
  if (a.type === "tick") return next;
  if (next.background?.kind === "loop" && !next.loop) next = { ...next, background: null };
  if (next.adjust && !next.loop) next = { ...next, adjust: null };
  // PLAY와 조그에서만 관성이 생기며, CUE와 탐색은 지연 없이 반응한다.
  const ramp = next.vinyl && (a.type === "touch" || a.type === "lift" || a.type === "play");
  const motor = moving(next) ? 1 : 0;
  if (ramp && (motor ? next.release : next.brake)) return next;
  if (moving(next) !== moving(s) || a.type === "stop" || a.type === "vinyl" || a.type === "load" || a.type === "track")
    return { ...next, motor };
  return next;
}

function apply(s: Deck, a: Action): Deck {
  switch (a.type) {
    case "clearSaved": {
      const hot = { ...s.hot }, memories = { ...s.memories };
      delete hot[s.track];
      delete memories[s.track];
      return { ...s, hot, memories, deleting: false, message: "이 곡의 핫큐와 메모리를 지웠습니다." };
    }
    case "quantize": return { ...s, quantize: !s.quantize, message: s.quantize ? "누른 위치를 그대로 씁니다." : "큐와 루프, 점프를 가까운 박에 맞춥니다." };
    case "slip": return { ...(s.slip ? resume(s) : s), slip: !s.slip, message: s.slip ? "SLIP을 껐습니다." : "루프나 스크래치를 풀면 원래 흐르던 위치로 돌아갑니다." };
    case "endSlip": return s.background?.kind === a.kind ? resume(s) : s;
    case "range": {
      const range = ranges[(ranges.indexOf(s.range) + 1) % ranges.length]!;
      const step = tempoStep(range);
      const fader = Number((Math.round(s.fader / s.range * range / step) * step).toFixed(2));
      return { ...s, range, fader, tempo: s.reset ? 0 : fader, message: "페이더 범위가 " + (range === 100 ? "WIDE" : rangeLabel(range) + "%") + "입니다." };
    }
    case "memory": {
      const point = s.loop ?? { start: s.cue };
      const list = memory(s).filter(p => p.start !== point.start);
      if (list.length >= 10) return { ...s, message: "한 곡에 열 곳까지 저장할 수 있습니다." };
      return { ...s, memories: { ...s.memories, [s.track]: [...list, point].sort((a, b) => a.start - b.start) },
        message: s.loop ? "반복 구간을 저장했습니다." : "현재 큐를 저장했습니다." };
    }
    case "call": return recall(s, a.value);
    case "delete": {
      const list = memory(s).filter(p => p.start !== s.position);
      if (list.length === memory(s).length || s.playing) return { ...s, message: "먼저 CALL로 지울 큐를 불러오세요." };
      return { ...s, memories: { ...s.memories, [s.track]: list }, message: "이 자리에 저장한 큐를 지웠습니다." };
    }
    case "erase": return { ...s, deleting: !s.deleting, message: s.deleting ? "핫큐 삭제를 취소했습니다." : "지울 핫큐를 누르세요." };
    case "reverse":
    case "slipReverse":
      if (a.type === "slipReverse" && !s.playing) return { ...s, message: "재생 중에 SLIP REV를 누르세요." };
      if (s.reverse && s.background?.kind === "reverse") return resume(s);
      return { ...s, reverse: !s.reverse, loop: null, background: s.reverse ? null : background(s, "reverse", a.type === "slipReverse"),
        message: s.reverse ? "정방향으로 돌아갑니다." : "거꾸로 재생합니다." };
    case "time": return { ...s, elapsed: !s.elapsed, message: s.elapsed ? "남은 시간을 표시합니다." : "지난 시간을 표시합니다." };
    case "autoCue": return { ...s, autoCue: !s.autoCue, message: s.autoCue ? "자동 큐를 껐습니다." : "곡을 불러오면 첫 소리 앞에서 기다립니다." };
    case "shift": {
      const keyShift = Math.max(-12, Math.min(12, a.value));
      return { ...s, keyShift, message: keyShift ? "키를 반음 단위로 " + (keyShift > 0 ? "+" : "") + keyShift + "만큼 옮겼습니다." : "원래 키로 돌아갑니다." };
    }
    case "zoom": return { ...s, zoom: a.value, message: "파형 배율을 " + a.value + "배로 바꿨습니다." };
    case "brake":
    case "releaseTime": {
      const both = s.model !== "CDJ-2000NXS2";
      return { ...s, brake: both || a.type === "brake" ? a.value : s.brake, release: both || a.type === "releaseTime" ? a.value : s.release,
        message: (both ? "정지와 출발" : a.type === "brake" ? "정지" : "출발") + "에 " + a.value + "초가 걸립니다." };
    }
    case "model": return { ...s, ...(a.value === "XDJ-1000MK2" && { reset: false, tempo: s.fader }), model: a.value, deleting: false, keyShift: a.value === "CDJ-3000" ? s.keyShift : 0, release: a.value === "CDJ-2000NXS2" ? s.release : s.brake, panel: null, bank: 0, message: a.value + " 배치로 바꿨습니다." };
    case "keylock": return { ...s, keyLock: !s.keyLock, message: s.keyLock ? "속도에 따라 음높이도 바뀝니다." : "속도를 바꿔도 원래 음높이를 유지합니다." };
    case "bank": return { ...s, bank: s.bank ? 0 : 4, message: s.bank ? "핫큐 A부터 D까지 씁니다." : "핫큐 E부터 H까지 씁니다." };
    case "panel": return { ...s, panel: a.value, message: !a.value ? "파형으로 돌아왔습니다." : a.value === "shift" ? "반음씩 키를 옮기세요." : a.value === "jump" ? "방향과 이동할 박 수를 누르세요." : a.value === "perform" ? "핫큐를 누르거나 아래에서 반복할 박 수를 고르세요." : "반복할 박 수를 누르세요." };
    case "needle":
      if (s.playing && !(s.vinyl && s.scratch)) return { ...s, message: "일시정지하거나 VINYL에서 조그 윗면을 누른 채 전체 파형을 누르세요." };
      return { ...s, position: clamp(s, a.value, TAIL), loop: null, message: "전체 파형에서 누른 위치로 옮겼습니다." };
    case "holdLoop": {
      if (s.model === "CDJ-3000" || (a.button === "cutter" && s.model !== "CDJ-2000NXS2")) return s;
      const size = a.button === "in" ? 4 : 8;
      // IN은 누른 순간 큐를 잡고 4/8은 먼저 4박을 건다. 길게 눌러도 시작점은 바뀌지 않는다.
      const start = a.button === "in" ? s.cue : s.loop?.start;
      if (start === undefined) return s;
      return looped(s, clamp(s, start, size), size, "길게 누른 자리부터 " + size + "박을 반복합니다.");
    }
    case "screenLoop":
      return { ...looped(s, clamp(s, snap(s, s.position), a.value), a.value, "화면에서 고른 " + beatLabel(a.value) + "박을 반복합니다."),
        background: background(s, "screen") };
    case "tick": {
      const dt = a.value;
      const motor = moving(s) ? Math.min(1, s.motor + (s.release ? dt / s.release : 1)) : Math.max(0, s.motor - (s.brake ? dt / s.brake : 1));
      const advance = bps(s) * normal(s) * dt;
      const bg = s.background && { ...s.background, position: clamp(s, s.background.position + advance), beats: s.background.beats + advance };
      if (bg && s.model !== "CDJ-3000" && ((bg.kind === "hot" && bg.beats >= 4) || (bg.kind === "reverse" && bg.beats >= 8)))
        return resume({ ...s, background: bg });
      const adjust = s.adjust && s.adjust.idle + dt < 10 ? { ...s.adjust, idle: s.adjust.idle + dt } : null;
      let position = s.position + speed({ ...s, motor: (s.motor + motor) / 2 }) * bps(s) * dt;
      if (s.loop && position < s.loop.start) position = s.loop.end - (s.loop.start - position) % (s.loop.end - s.loop.start);
      if (s.loop && position >= s.loop.end) position = s.loop.start + (position - s.loop.start) % (s.loop.end - s.loop.start);
      // 감는 중에는 곡 끝에서 기다리고, 그냥 재생하다 끝나면 멈춘다. 미리듣기가 끝나면 큐로 돌아간다.
      const over = s.playing && !s.search && !bg && (position >= trackOf(s).beats || position < 0);
      if (over && s.preview) return { ...s, playing: false, motor: 0, preview: false, position: s.cue, message: "큐로 돌아왔습니다." };
      return { ...s, adjust, motor: over ? 0 : motor, background: bg, position: clamp(s, position, s.search > 0 ? TAIL : 0), bend: s.bend * Math.exp(-a.value * 13),
        searchHeld: s.search ? s.searchHeld + a.value : 0,
        backWindow: Math.max(0, s.backWindow - a.value),
        ...(over && { playing: false, message: "곡이 끝났습니다. CUE는 큐로, PLAY는 처음으로 돌아갑니다." }) };
    }
    case "stop": return { ...s, motor: 0, adjust: null, reverse: false, background: null, playing: false, position: s.preview ? s.cue : s.position, preview: false,
      search: 0, fastJog: false, stutter: false, scratch: false, bend: 0, trackHeld: false, message: "재생을 멈췄습니다." };
    case "cue":
      if (s.playing) return { ...reduce(s, { type: "stop" }), position: s.cue, loop: null, message: "큐로 돌아가 멈췄습니다." };
      if (ended(s)) return { ...s, position: s.cue, loop: null, message: "큐로 돌아왔습니다." };
      if (!atCue(s)) {
        const cue = clamp(s, snap(s, s.position), TAIL);
        return { ...s, cue, position: cue, stutter: false, loop: null, message: "이 자리에 새 큐를 잡았습니다." };
      }
      return { ...s, preview: true, stutter: false, playing: true, message: "미리 듣습니다. 누른 채 PLAY로 끌거나 P를 누르면 이어 갑니다." };
    case "release": return s.preview ? reduce(s, { type: "cue" }) : s;
    case "play":
      if (s.preview) return { ...s, preview: false, message: "CUE를 떼도 재생이 이어집니다." };
      if (s.background?.kind === "pause") return resume(s);
      return { ...s, background: s.vinyl && !s.loop ? background(s, "pause") : s.background, playing: !s.playing, stutter: s.playing && !s.vinyl, bend: 0, scratch: false,
        position: !s.playing && ended(s) ? 0 : s.position,
        message: s.playing ? (s.vinyl ? "이 자리에서 멈췄습니다." : "짧은 소리가 반복됩니다. CUE로 멈춥니다.") : "재생합니다. CUE를 누르면 큐로 돌아갑니다." };
    case "in":
    case "out": {
      if (s.loop) {
        const adjust = s.adjust?.edge === a.type ? null : { edge: a.type, origin: a.type === "in" ? s.loop.start : s.loop.end, idle: 0 };
        return { ...s, adjust, message: adjust ? "조그나 SEARCH로 반복 " + (a.type === "in" ? "시작" : "끝") + "을 옮기세요." : "루프 조절을 마쳤습니다." };
      }
      const at = snap(s, s.position);
      if (a.type === "in") return { ...s, cue: clamp(s, at, TAIL), message: "큐와 루프 시작을 잡았습니다." };
      if (at <= s.cue + 0.01) return { ...s, message: "루프 시작보다 뒤에서 OUT을 누르세요." };
      return { ...looped(s, s.cue, at - s.cue, "IN부터 OUT까지 반복합니다."), position: s.cue };
    }
    case "beats": {
      // 루프 중에는 4가 절반(1/2X), 8이 두 배(2X)로 바뀐다.
      if (s.loop) {
        const size = Math.max(1/64, Math.min(64, (s.loop.end - s.loop.start) * (a.value === 4 ? 0.5 : 2)));
        return s.loop.start + size > trackOf(s).beats ? s : looped(s, s.loop.start, size, `반복 길이를 ${Number(size.toFixed(2))}박으로 바꿨습니다.`);
      }
      return looped(s, clamp(s, snap(s, s.position), a.value), a.value, `지금 박부터 ${a.value}박을 반복합니다. EXIT로 풉니다.`);
    }
    case "exit":
      if (s.loop && s.background) return resume(s);
      return s.loop ? { ...s, loop: null, message: "반복을 풀고 이어서 재생합니다." }
      : s.lastLoop ? { ...s, loop: s.lastLoop, background: background(s, "loop"), position: s.lastLoop.start, message: "방금 쓴 루프로 돌아갔습니다." }
        : { ...s, message: "먼저 루프를 거세요." };
    case "hot": {
      const pad = PADS[a.value];
      const saved = hotCues(s)[a.value];
      const pads = { ...hotCues(s) };
      if (s.deleting) {
        delete pads[a.value];
        return { ...s, deleting: false, hot: { ...s.hot, [s.track]: pads }, message: saved ? "핫큐 " + pad + "를 지웠습니다." : "비어 있는 핫큐입니다." };
      }
      if (saved) {
        const loop = saved.end === undefined ? null : { start: saved.start, end: saved.end };
        return { ...s, position: saved.start, background: background(s, "hot"), playing: true, preview: false, stutter: false, scratch: false, bend: 0,
          loop, lastLoop: loop ?? s.lastLoop, message: "핫큐 " + pad + (loop ? "의 루프를 재생합니다." : "부터 재생합니다.") };
      }
      pads[a.value] = s.loop ?? { start: clamp(s, snap(s, s.position), TAIL) };
      return { ...s, hot: { ...s.hot, [s.track]: pads }, message: "핫큐 " + pad + "에 " + (s.loop ? "루프" : "위치") + "를 저장했습니다." };
    }
    case "load": return a.value === s.track ? { ...s, message: "이미 불러온 곡입니다." } : { ...load(s, a.value - s.track), trackHeld: false };
    case "size": return { ...s, jump: a.value, message: a.value + "박씩 이동합니다." };
    case "jump": {
      if (s.deleting && !a.beats && s.model === "CDJ-3000") {
        const steps = layout[s.model].steps;
        const jump = steps[steps.indexOf(s.jump) + a.value] ?? s.jump;
        return { ...s, jump, deleting: false, message: "본체에서 " + beatLabel(jump) + "박씩 이동합니다." };
      }
      const at = s.loop?.start ?? s.position;
      const distance = a.beats ?? s.jump;
      const unit = Math.min(1, distance);
      const d = Math.max(-at, Math.min(trackOf(s).beats - (s.loop?.end ?? s.position), snap(s, at / unit) * unit - at + a.value * distance));
      const loop = s.loop && { start: s.loop.start + d, end: s.loop.end + d };
      return { ...s, position: clamp(s, s.position + d), loop, lastLoop: loop ?? s.lastLoop,
        message: (s.loop ? "반복 구간을 " : "") + (d >= 0 ? "+" : "") + Number(d.toFixed(2)) + "박 옮겼습니다." };
    }
    case "reset": return { ...s, reset: !s.reset, tempo: s.reset ? s.fader : 0, message: s.reset ? "페이더 위치의 속도로 돌아갑니다." : "페이더와 관계없이 원래 속도로 재생합니다." };
    case "tempo":
      if (s.reset) return { ...s, fader: a.value, message: "RESET을 풀면 페이더 속도가 적용됩니다." };
      return { ...s, fader: a.value, tempo: a.value, message: "재생 속도를 " + (trackOf(s).bpm * (1 + a.value / 100)).toFixed(2) + " BPM으로 맞췄습니다." };
    case "vinyl": return { ...s, vinyl: !s.vinyl, stutter: false, scratch: false, message: s.vinyl ? "CDJ 모드에서는 윗면도 속도를 조절합니다." : "VINYL 모드에서는 윗면을 누르면 멈춥니다." };
    case "lock": return { ...s, lock: !s.lock, message: s.lock ? "SEARCH 고정을 풀었습니다." : "이제 조그만 돌려도 빠르게 이동합니다." };
    case "search":
      if (s.adjust) return a.value ? adjustLoop(s, a.value * bps(s) / 150) : s;
      return a.value ? { ...s, search: a.value, background: null, fastJog: false, loop: null, scratch: false,
      position: clamp(s, s.position + a.value * (s.playing ? 0.25 : 1 / 16), TAIL), searchHeld: 0,
      message: s.playing ? "누르는 동안 곡 안에서 빠르게 이동합니다." : "조금 옮겼습니다. 계속 누르고 있으면 이어서 감습니다." }
      : { ...s, search: 0, searchHeld: 0, fastJog: false, message: s.playing ? "이 자리에서 재생을 이어 갑니다."
        : s.searchHeld >= HOLD && !atCue(s) ? "이 자리에서 기다립니다. CUE를 누르면 새 큐가 됩니다." : s.message };
    case "track": return a.value ? { ...load(s, a.value > 0 ? 1 : s.backWindow > 0 ? -1 : 0),
      backWindow: a.value < 0 ? 0.7 : 0 } : { ...s, trackHeld: false, turns: 0 };
    case "touch": return !s.adjust && a.top && s.vinyl && s.playing && !s.search && !s.lock && !s.trackHeld
      ? { ...s, scratch: true, background: background(s, "scratch"), message: "윗면을 눌러 멈췄습니다. 돌려 보세요." } : s;
    case "lift": return s.background?.kind === "scratch" ? resume(s) : { ...s, scratch: false, message: s.scratch ? "손을 떼어 재생을 이어 갑니다." : s.message };
    case "turn": {
      if (s.adjust) return adjustLoop(s, a.value * bps(s) * 1.8);
      if (s.trackHeld) {
        const turns = s.turns + a.value * 8;
        return Math.abs(turns) >= 1 ? { ...load(s, Math.trunc(turns)), turns: turns % 1 } : { ...s, turns };
      }
      const fast = s.search || s.lock;
      if (fast || !s.playing || s.scratch) return { ...s, loop: null, motor: s.scratch || !s.playing ? 0 : s.motor, fastJog: !!s.search,
        position: clamp(s, s.position + a.value * (fast ? 96 : bps(s) * 1.8), TAIL),
        message: fast ? "SEARCH와 조그로 빠르게 이동합니다." : s.scratch ? "손을 따라 재생 위치가 움직입니다." : "위치를 옮겼습니다. CUE로 새 큐를 잡으세요." };
      return { ...s, bend: Math.max(-0.85, Math.min(0.85, s.bend + a.value * 6)),
        message: a.value > 0 ? "잠깐 빨라집니다." : "잠깐 느려집니다." };
    }
  }
}
