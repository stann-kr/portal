export const BPM = 130;
export const BPS = BPM / 60;
export const length = 256;
export function section(beat: number) {
  return beat < 32 ? "인트로" : beat < 112 ? "메인" : beat < 144 ? "브레이크" : beat < 224 ? "메인" : "아웃트로";
}

type Direction = -1 | 1;
export type Deck = {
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
  fastJog: boolean;
  stutter: boolean;
  lock: boolean;
  trackHeld: boolean;
  turns: number;
  backWindow: number;
  jump: number;
  loop: { start: number; end: number } | null;
  message: string;
};
export const initial: Deck = {
  track: 1, position: 0, cue: 0, playing: false, preview: false,
  vinyl: true, scratch: false, tempo: 0, stutter: false, fastJog: false, bend: 0, search: 0, lock: false,
  trackHeld: false, turns: 0, backWindow: 0, jump: 4, loop: null,
  message: "조그를 시계 방향으로 돌려 큐에서 벗어나 보세요.",
};
export type Action =
  | { type: "play" | "cue" | "release" | "vinyl" | "lock" | "in" | "out" | "four" | "exit" | "lift" | "stop" }
  | { type: "touch"; top: boolean }
  | { type: "tempo" | "size" | "turn" | "tick"; value: number }
  | { type: "jump"; value: Direction }
  | { type: "search" | "track"; value: Direction | 0 };

const clamp = (n: number) => Math.max(0, Math.min(length, n));
export const atCue = (s: Deck) => Math.abs(s.cue - s.position) < 0.00001;
export const speed = (s: Deck) => s.scratch || !s.playing ? 0 : s.search && !s.fastJog ? s.search * 6 : 1 + s.tempo / 100 + s.bend;

function load(s: Deck, delta: number): Deck {
  const track = ((s.track + delta) % 3 + 3) % 3;
  return { ...initial, track, tempo: s.tempo, vinyl: s.vinyl, jump: s.jump, playing: s.playing && !s.preview,
    trackHeld: true, message: delta ? `예시 곡 0${track + 1}을 불러왔습니다.` : "지금 곡의 처음으로 돌아왔습니다." };
}

export function reduce(s: Deck, a: Action): Deck {
  switch (a.type) {
    case "tick": {
      let position = s.position + speed(s) * BPS * a.value;
      if (s.loop && position >= s.loop.end) position = s.loop.start + (position - s.loop.start) % (s.loop.end - s.loop.start);
      const ended = position >= length && s.playing;
      return { ...s, position: clamp(position), bend: s.bend * Math.exp(-a.value * 13),
        backWindow: Math.max(0, s.backWindow - a.value),
        ...(ended && { playing: false, message: "곡이 끝났습니다. CUE로 돌아가세요." }) };
    }
    case "stop": return { ...s, playing: false, position: s.preview ? s.cue : s.position, preview: false,
      search: 0, fastJog: false, stutter: false, scratch: false, bend: 0, trackHeld: false, message: "재생을 멈췄습니다." };
    case "cue":
      if (s.playing) return { ...reduce(s, { type: "stop" }), position: s.cue, loop: null, message: "큐로 돌아가 멈췄습니다." };
      if (!atCue(s)) {
        // Allow a fine jog adjustment to land exactly on the next bar.
        const cue = s.cue + 4 <= length && Math.abs(s.position - s.cue - 4) < 0.03 ? s.cue + 4 : s.position;
        return { ...s, cue, position: cue, stutter: false, loop: null, message: "이 자리에 새 큐를 잡았습니다." };
      }
      return { ...s, preview: true, stutter: false, playing: true, message: "미리 듣습니다. P 또는 PLAY로 이어 갑니다." };
    case "release": return s.preview ? reduce(s, { type: "cue" }) : s;
    case "play":
      if (s.preview) return { ...s, preview: false, message: "CUE를 떼도 재생이 이어집니다." };
      return { ...s, playing: !s.playing, stutter: s.playing && !s.vinyl, bend: 0, scratch: false,
        position: !s.playing && s.position >= length ? 0 : s.position,
        message: s.playing ? (s.vinyl ? "이 자리에서 멈췄습니다." : "짧은 소리가 반복됩니다. CUE로 멈춥니다.") : "재생합니다. CUE를 누르면 큐로 돌아갑니다." };
    case "in": return { ...s, cue: s.position, loop: null, message: s.playing ? "재생하면서 새 큐와 루프 시작을 잡았습니다." : "큐와 루프 시작을 잡았습니다." };
    case "out": return s.position <= s.cue + 0.01 ? { ...s, message: "루프 시작보다 뒤에서 OUT을 누르세요." }
      : { ...s, loop: { start: s.cue, end: s.position }, position: s.cue, message: "IN부터 OUT까지 반복합니다." };
    case "four": {
      const start = Math.min(length - 4, Math.floor(s.position));
      return { ...s, loop: { start, end: start + 4 }, message: "현재 박부터 네 박을 반복합니다." };
    }
    case "exit": return { ...s, loop: null, message: "반복을 해제했습니다." };
    case "size": return { ...s, jump: a.value, message: a.value + "박씩 이동합니다." };
    case "jump": {
      const d = Math.max(-(s.loop?.start ?? s.position), Math.min(length - (s.loop?.end ?? s.position), a.value * s.jump));
      return { ...s, position: clamp(s.position + d), loop: s.loop && { start: s.loop.start + d, end: s.loop.end + d },
        message: (s.loop ? "반복 구간을 " : "") + (d >= 0 ? "+" : "") + Number(d.toFixed(2)) + "박 옮겼습니다." };
    }
    case "tempo": return { ...s, tempo: a.value, message: "재생 속도를 " + (BPM * (1 + a.value / 100)).toFixed(2) + " BPM으로 맞췄습니다." };
    case "vinyl": return { ...s, vinyl: !s.vinyl, stutter: false, scratch: false, message: s.vinyl ? "CDJ 모드에서는 윗면도 속도를 조절합니다." : "VINYL 모드에서는 윗면을 누르면 멈춥니다." };
    case "lock": return { ...s, lock: !s.lock, message: s.lock ? "SEARCH 잠금을 풀었습니다." : "이제 조그만 돌려도 빠르게 이동합니다." };
    case "search": return a.value ? { ...s, search: a.value, fastJog: false, loop: null, scratch: false,
      position: clamp(s.position + a.value * (s.playing ? 0.25 : 1 / 32)),
      message: s.playing ? "누르는 동안 곡 안에서 빠르게 이동합니다." : "멈춘 위치를 조금 옮겼습니다." }
      : { ...s, search: 0, fastJog: false, message: s.playing ? "이 자리에서 재생을 이어 갑니다." : s.message };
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
        position: clamp(s.position + a.value * (fast ? 96 : BPS * 1.8)),
        message: fast ? "SEARCH와 조그로 빠르게 이동합니다." : s.scratch ? "손을 따라 재생 위치가 움직입니다." : "위치를 옮겼습니다. 빨간 바에서 CUE를 누르세요." };
      return { ...s, bend: Math.max(-0.85, Math.min(0.85, s.bend + a.value * 6)),
        message: a.value > 0 ? "잠깐 빨라집니다." : "잠깐 느려집니다." };
    }
  }
}
