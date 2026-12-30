import { GUIDE_TRACKS } from "@/lib/guide-tracks";

import type { Model, Panel } from "./models";

export const PADS = "ABCDEFGH";
/** 큐는 곡 끝에 붙여 잡지 않는다. 끝에 잡히면 미리듣기가 바로 끝난다. */
const TAIL = 4;
export const trackOf = (s: Deck) => GUIDE_TRACKS[s.track]!;
export const bps = (s: Deck) => trackOf(s).bpm / 60;
export const inBreak = (s: Deck) => trackOf(s).breaks.some(([start, end]) => s.position >= start && s.position < end);
export const hotCues = (s: Deck) => s.hot[s.track] ?? {};

type Direction = -1 | 1;
type Loop = { start: number; end: number };
export type Deck = {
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
  hot: Record<number, Record<number, number>>; // 곡 → 패드 → 박
  message: string;
};
export const initial: Deck = {
  model: "CDJ-3000", keyLock: false, panel: null, bank: 0,
  track: 0, position: 0, cue: 0, playing: false, preview: false,
  vinyl: true, scratch: false, tempo: 0, stutter: false, fastJog: false, bend: 0, search: 0, searchHeld: 0, lock: false,
  trackHeld: false, turns: 0, backWindow: 0, jump: 4, loop: null, lastLoop: null, hot: {},
  message: "조그를 시계 방향으로 돌려 큐에서 벗어나 보세요.",
};
export type Action =
  | { type: "model"; value: Model }
  | { type: "panel"; value: Panel }
  | { type: "keylock" | "bank" }
  | { type: "holdLoop"; button: "in" | "cutter"; start: number }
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
const seeking = (s: Deck) => s.playing || (s.search !== 0 && s.searchHeld >= HOLD);
export const speed = (s: Deck) => s.scratch || !seeking(s) ? 0 : s.search && !s.fastJog ? s.search * 6 : s.playing ? 1 + s.tempo / 100 + s.bend : 0;

function load(s: Deck, delta: number): Deck {
  const count = GUIDE_TRACKS.length;
  const track = ((s.track + delta) % count + count) % count;
  return { ...initial, track, model: s.model, keyLock: s.keyLock, bank: s.bank, tempo: s.tempo, vinyl: s.vinyl, jump: s.jump, hot: s.hot, playing: s.playing && !s.preview,
    trackHeld: true, message: delta ? `${GUIDE_TRACKS[track]!.title} 곡을 불러왔습니다.` : "지금 곡의 처음으로 돌아왔습니다." };
}

function looped(s: Deck, start: number, size: number, message: string): Deck {
  const loop = { start, end: start + size };
  return { ...s, loop, lastLoop: loop, position: s.position >= loop.end ? start + (s.position - start) % size : s.position, message };
}

export function reduce(s: Deck, a: Action): Deck {
  switch (a.type) {
    case "model": return { ...s, model: a.value, panel: null, bank: 0, message: a.value + " 배치로 바꿨습니다." };
    case "keylock": return { ...s, keyLock: !s.keyLock, message: s.keyLock ? "속도에 따라 음높이도 바뀝니다." : "속도를 바꿔도 원래 음높이를 유지합니다." };
    case "bank": return { ...s, bank: s.bank ? 0 : 4, message: s.bank ? "핫큐 A부터 D까지 씁니다." : "핫큐 E부터 H까지 씁니다." };
    case "panel": return { ...s, panel: a.value, message: !a.value ? "파형으로 돌아왔습니다." : a.value === "jump" ? "방향과 이동할 박 수를 누르세요." : a.value === "perform" ? "핫큐를 누르거나 아래에서 반복할 박 수를 고르세요." : "반복할 박 수를 누르세요." };
    case "needle":
      if (s.playing && !(s.vinyl && s.scratch)) return { ...s, message: "일시정지하거나 VINYL에서 조그 윗면을 누른 채 전체 파형을 누르세요." };
      return { ...s, position: clamp(s, a.value, TAIL), loop: null, message: "전체 파형에서 누른 위치로 옮겼습니다." };
    case "holdLoop": {
      if (s.model === "CDJ-3000" || (a.button === "cutter" && s.model !== "CDJ-2000NXS2")) return s;
      const size = a.button === "in" ? 4 : 8;
      return looped(s, Math.floor(clamp(s, a.start, size)), size, "길게 누른 자리부터 " + size + "박을 반복합니다.");
    }
    case "screenLoop":
      return looped(s, Math.floor(clamp(s, s.position, a.value)), a.value, "화면에서 고른 " + Number(a.value.toFixed(3)) + "박을 반복합니다.");
    case "tick": {
      let position = s.position + speed(s) * bps(s) * a.value;
      if (s.loop && position >= s.loop.end) position = s.loop.start + (position - s.loop.start) % (s.loop.end - s.loop.start);
      // 감는 중에는 곡 끝에서 기다리고, 그냥 재생하다 끝나면 멈춘다. 미리듣기가 끝나면 큐로 돌아간다.
      const over = s.playing && !s.search && position >= trackOf(s).beats;
      if (over && s.preview) return { ...s, playing: false, preview: false, position: s.cue, message: "큐로 돌아왔습니다." };
      return { ...s, position: clamp(s, position, s.search > 0 ? TAIL : 0), bend: s.bend * Math.exp(-a.value * 13),
        searchHeld: s.search ? s.searchHeld + a.value : 0,
        backWindow: Math.max(0, s.backWindow - a.value),
        ...(over && { playing: false, message: "곡이 끝났습니다. CUE는 큐로, PLAY는 처음으로 돌아갑니다." }) };
    }
    case "stop": return { ...s, playing: false, position: s.preview ? s.cue : s.position, preview: false,
      search: 0, fastJog: false, stutter: false, scratch: false, bend: 0, trackHeld: false, message: "재생을 멈췄습니다." };
    case "cue":
      if (s.playing) return { ...reduce(s, { type: "stop" }), position: s.cue, loop: null, message: "큐로 돌아가 멈췄습니다." };
      if (ended(s)) return { ...s, position: s.cue, loop: null, message: "큐로 돌아왔습니다." };
      if (!atCue(s)) {
        // Allow a fine jog adjustment to land exactly on the next bar.
        const cue = Math.abs(s.position - s.cue - 4) < 0.03 ? s.cue + 4 : clamp(s, s.position, TAIL);
        return { ...s, cue, position: cue, stutter: false, loop: null, message: "이 자리에 새 큐를 잡았습니다." };
      }
      return { ...s, preview: true, stutter: false, playing: true, message: "미리 듣습니다. 누른 채 PLAY로 끌거나 P를 누르면 이어 갑니다." };
    case "release": return s.preview ? reduce(s, { type: "cue" }) : s;
    case "play":
      if (s.preview) return { ...s, preview: false, message: "CUE를 떼도 재생이 이어집니다." };
      return { ...s, playing: !s.playing, stutter: s.playing && !s.vinyl, bend: 0, scratch: false,
        position: !s.playing && ended(s) ? 0 : s.position,
        message: s.playing ? (s.vinyl ? "이 자리에서 멈췄습니다." : "짧은 소리가 반복됩니다. CUE로 멈춥니다.") : "재생합니다. CUE를 누르면 큐로 돌아갑니다." };
    case "in": return { ...s, cue: clamp(s, s.position, TAIL), loop: null, message: s.playing ? "재생하면서 새 큐와 루프 시작을 잡았습니다." : "큐와 루프 시작을 잡았습니다." };
    case "out": return s.position <= s.cue + 0.01 ? { ...s, message: "루프 시작보다 뒤에서 OUT을 누르세요." }
      : { ...s, loop: { start: s.cue, end: s.position }, lastLoop: { start: s.cue, end: s.position }, position: s.cue, message: "IN부터 OUT까지 반복합니다." };
    case "beats": {
      // 루프 중에는 4가 절반(1/2X), 8이 두 배(2X)로 바뀐다.
      if (s.loop) {
        const size = Math.max(0.25, Math.min(64, (s.loop.end - s.loop.start) * (a.value === 4 ? 0.5 : 2)));
        return s.loop.start + size > trackOf(s).beats ? s : looped(s, s.loop.start, size, `반복 길이를 ${Number(size.toFixed(2))}박으로 바꿨습니다.`);
      }
      return looped(s, Math.floor(clamp(s, s.position, a.value)), a.value, `지금 박부터 ${a.value}박을 반복합니다. EXIT로 풉니다.`);
    }
    case "exit": return s.loop ? { ...s, loop: null, message: "반복을 풀고 이어서 재생합니다." }
      : s.lastLoop ? { ...s, loop: s.lastLoop, position: s.lastLoop.start, message: "방금 쓴 루프로 돌아갔습니다." }
        : { ...s, message: "먼저 루프를 거세요." };
    case "hot": {
      const pad = PADS[a.value];
      const saved = hotCues(s)[a.value];
      if (saved !== undefined) return { ...s, position: saved, playing: true, preview: false, stutter: false, scratch: false, bend: 0, loop: null,
        message: `핫큐 ${pad}부터 재생합니다.` };
      const at = clamp(s, s.playing ? Math.round(s.position) : s.position, TAIL);
      return { ...s, hot: { ...s.hot, [s.track]: { ...hotCues(s), [a.value]: at } }, message: `핫큐 ${pad}를 저장했습니다. 다시 누르면 여기부터 재생합니다.` };
    }
    case "load": return a.value === s.track ? { ...s, message: "이미 불러온 곡입니다." } : { ...load(s, a.value - s.track), trackHeld: false };
    case "size": return { ...s, jump: a.value, message: a.value + "박씩 이동합니다." };
    case "jump": {
      const d = Math.max(-(s.loop?.start ?? s.position), Math.min(trackOf(s).beats - (s.loop?.end ?? s.position), a.value * (a.beats ?? s.jump)));
      return { ...s, position: clamp(s, s.position + d), loop: s.loop && { start: s.loop.start + d, end: s.loop.end + d },
        message: (s.loop ? "반복 구간을 " : "") + (d >= 0 ? "+" : "") + Number(d.toFixed(2)) + "박 옮겼습니다." };
    }
    case "tempo": return { ...s, tempo: a.value, message: "재생 속도를 " + (trackOf(s).bpm * (1 + a.value / 100)).toFixed(2) + " BPM으로 맞췄습니다." };
    case "vinyl": return { ...s, vinyl: !s.vinyl, stutter: false, scratch: false, message: s.vinyl ? "CDJ 모드에서는 윗면도 속도를 조절합니다." : "VINYL 모드에서는 윗면을 누르면 멈춥니다." };
    case "lock": return { ...s, lock: !s.lock, message: s.lock ? "SEARCH 고정을 풀었습니다." : "이제 조그만 돌려도 빠르게 이동합니다." };
    case "search": return a.value ? { ...s, search: a.value, fastJog: false, loop: null, scratch: false,
      position: clamp(s, s.position + a.value * (s.playing ? 0.25 : 1 / 16), TAIL), searchHeld: 0,
      message: s.playing ? "누르는 동안 곡 안에서 빠르게 이동합니다." : "조금 옮겼습니다. 계속 누르고 있으면 이어서 감습니다." }
      : { ...s, search: 0, searchHeld: 0, fastJog: false, message: s.playing ? "이 자리에서 재생을 이어 갑니다."
        : s.searchHeld >= HOLD && !atCue(s) ? "이 자리에서 기다립니다. CUE를 누르면 새 큐가 됩니다." : s.message };
    case "track": return a.value ? { ...load(s, a.value > 0 ? 1 : s.backWindow > 0 ? -1 : 0),
      backWindow: a.value < 0 ? 0.7 : 0 } : { ...s, trackHeld: false, turns: 0 };
    case "touch": return a.top && s.vinyl && s.playing && !s.search && !s.lock && !s.trackHeld
      ? { ...s, scratch: true, message: "윗면을 눌러 멈췄습니다. 돌려 보세요." } : s;
    case "lift": return { ...s, scratch: false, message: s.scratch ? "손을 떼어 재생을 이어 갑니다." : s.message };
    case "turn": {
      if (s.trackHeld) {
        const turns = s.turns + a.value * 8;
        return Math.abs(turns) >= 1 ? { ...load(s, Math.trunc(turns)), turns: turns % 1 } : { ...s, turns };
      }
      const fast = s.search || s.lock;
      if (fast || !s.playing || s.scratch) return { ...s, loop: null, fastJog: !!s.search,
        position: clamp(s, s.position + a.value * (fast ? 96 : bps(s) * 1.8), TAIL),
        message: fast ? "SEARCH와 조그로 빠르게 이동합니다." : s.scratch ? "손을 따라 재생 위치가 움직입니다." : "위치를 옮겼습니다. 빨간 바에서 CUE를 누르세요." };
      return { ...s, bend: Math.max(-0.85, Math.min(0.85, s.bend + a.value * 6)),
        message: a.value > 0 ? "잠깐 빨라집니다." : "잠깐 느려집니다." };
    }
  }
}
