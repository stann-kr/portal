import { GUIDE_TRACKS } from "@/lib/guide-tracks";

/** 킥이 빠지지 않고 이어지는 16마디(박). 이 구간을 되풀이한다. */
const GROOVES: Record<string, number> = {
  "shadow-of-solitude": 128, "astral-prologue": 128, "eclipse-horizon": 64,
  "ethereal-drift": 256, "frame-dragging": 128, "internal-frame": 64,
};
export const GROOVE_BEATS = 64;
export type Pair = readonly [a: number, b: number];
export const grooveOf = (track: number) => {
  const start = GROOVES[GUIDE_TRACKS[track]!.slug]!;
  return { start, end: start + GROOVE_BEATS };
};
/** 이어 세는 박을 되풀이하는 구간 안의 자리로 바꾼다. */
export const inGroove = (track: number, beat: number) =>
  grooveOf(track).start + ((beat % GROOVE_BEATS) + GROOVE_BEATS) % GROOVE_BEATS;

/** BPM이 다른 두 곡만 짝짓는다. 같으면 맞출 템포가 없다. */
export const PAIRS: readonly Pair[] = GUIDE_TRACKS.flatMap((a, i) =>
  GUIDE_TRACKS.flatMap((b, j) => (a.bpm === b.bpm ? [] : [[i, j] as const])));
export function nextPair(now: Pair, random: number): Pair {
  const others = PAIRS.filter(([a, b]) => a !== now[0] || b !== now[1]);
  return others[Math.min(others.length - 1, Math.floor(random * others.length))]!;
}

export const levels = [
  { id: "phase", title: "박 붙이기" },
  { id: "tempo", title: "빠른지 느린지 맞히기" },
  { id: "both", title: "박과 템포 맞추기" },
  { id: "ear", title: "귀로만 맞추기" },
] as const;
export type Level = typeof levels[number]["id"];
export const LIMIT = { phase: 0.055, tempoBpm: 0.08, launchPct: 8, bend: 0.005, correct: 4 };
export const HOLD = { phase: 8, both: 20, ear: 20 };

export function start([a, b]: Pair, level: Level = "both", gapPct = 0) {
  const reference = GUIDE_TRACKS[a]!.bpm, base = GUIDE_TRACKS[b]!.bpm;
  const tempo = level === "phase" || level === "tempo" ? (reference * (1 + gapPct / 100) / base - 1) * 100 : 0;
  return { a: 0, b: 0, reference, base, tempo,
    mode: (level === "tempo" ? "play" : "cue") as "cue" | "preview" | "play",
    offset: 0, bend: 0, nudged: false, settled: 0, held: 0, aligned: false, displaced: false, recovered: false };
}
export type Match = ReturnType<typeof start>;
export const bpm = (s: Match) => s.base * (1 + s.tempo / 100);
export const gapPct = (s: Match) => (bpm(s) / s.reference - 1) * 100;
const nearest = (beats: number) => beats - Math.round(beats);
export const phase = (s: Match) => nearest(s.b - s.a);
export const close = (s: Match) => s.mode === "play" && Math.abs(phase(s)) < LIMIT.phase;
export const free = (s: Match) => s.mode === "play" && Math.abs(s.bend) <= LIMIT.bend;

/** 화면과 출발 판정은 스피커에서 들리는 A를 기준으로 한다. 양수면 B가 먼저 나갔다. */
export const heardA = (s: Match, delay: number) => Math.max(0, s.a - delay * s.reference / 60);
export function press(s: Match, key: "cue" | "release" | "play", delay = 0): Match {
  if (key === "play") {
    // 미리 듣던 곡은 큐를 누른 때의 출발을 그대로 이어 간다.
    if (s.mode !== "cue") return { ...s, mode: "play" };
    const heard = heardA(s, delay);
    // 지금 렌더링 중인 A와 같은 시간만큼 B도 앞서 읽어 출력 지연이 박 차이로 남지 않게 한다.
    return { ...s, mode: "play", offset: nearest(-heard) * 100, b: (s.a - heard) * bpm(s) / s.reference };
  }
  if (key === "release" && s.mode !== "preview") return s;
  // 미리 듣기는 첫 킥을 자르지 않고 실제로 소리가 시작되는 두 덱의 차이를 기억한다.
  if (key === "cue" && s.mode === "cue") return { ...s, mode: "preview", offset: nearest(-s.a) * 100 };
  return { ...s, mode: "cue", b: 0, bend: 0, held: 0, nudged: false, settled: 0,
    aligned: false, displaced: false, recovered: false };
}

export function push(s: Match, turns: number): Match {
  if (s.mode !== "play") return s;
  return { ...s, held: 0, nudged: true, settled: 0, bend: Math.max(-0.85, Math.min(0.85, s.bend + turns * 10)) };
}
export function advance(s: Match, seconds: number, touching = false): Match {
  const a = s.a + seconds * s.reference / 60;
  if (s.mode === "cue") return { ...s, a };
  const decay = Math.exp(-seconds * 10);
  const next = { ...s, a,
    b: s.b + (seconds + s.bend * (1 - decay) / 10) * bpm(s) / 60, bend: s.bend * decay };
  const moving = touching || !free(s);
  next.held = close(next) && !moving && Math.abs(bpm(s) - s.reference) < LIMIT.tempoBpm ? s.held + seconds : 0;
  // 조그를 돌리다 박이 잠깐 겹치거나, 나중에 템포 차이로 우연히 겹친 경우는 제외한다.
  if (s.nudged && !moving) {
    next.settled += seconds;
    if (!close(next) || next.settled >= 0.2) next.nudged = false;
  }
  if (s.nudged && next.settled >= 0.2 && close(next)) {
    next.aligned = true;
    if (s.displaced) next.recovered = true;
  }
  if (s.aligned && moving && Math.abs(phase(next)) > 0.18 && Math.abs(phase(s)) <= 0.18) next.displaced = true;
  return next;
}
