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

export function start([a, b]: Pair, randomPhase: number) {
  return { a: 0, b: 0.22 + randomPhase * 0.56, reference: GUIDE_TRACKS[a]!.bpm as number, base: GUIDE_TRACKS[b]!.bpm as number,
    tempo: 0, bend: 0, nudged: false, settled: 0, held: 0, aligned: false, displaced: false, recovered: false };
}
export type Match = ReturnType<typeof start>;
export const bpm = (s: Match) => s.base * (1 + s.tempo / 100);
export const phase = (s: Match) => s.b - s.a - Math.round(s.b - s.a);
export const close = (s: Match) => Math.abs(phase(s)) < 0.055;
export function push(s: Match, turns: number): Match {
  return { ...s, held: 0, nudged: true, settled: 0, bend: Math.max(-0.85, Math.min(0.85, s.bend + turns * 10)) };
}
export function advance(s: Match, seconds: number): Match {
  const decay = Math.exp(-seconds * 10);
  const next = { ...s, a: s.a + seconds * s.reference / 60,
    b: s.b + (seconds + s.bend * (1 - decay) / 10) * bpm(s) / 60, bend: s.bend * decay };
  const moving = Math.abs(s.bend) > 0.005;
  next.held = close(next) && !moving && Math.abs(bpm(s) - s.reference) < 0.08 ? s.held + seconds : 0;
  // A sweep through zero phase is not an alignment. Listen for a short
  // settled interval after a nudge and reject later coincidence by drift.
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
