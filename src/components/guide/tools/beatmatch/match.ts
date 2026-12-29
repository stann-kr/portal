export const reference = 128;
export function start(randomTempo: number, randomPhase: number) {
  const offset = 1 + Math.floor(Math.abs(randomTempo - 0.5) * 6);
  return { a: 0, b: 0.22 + randomPhase * 0.56, base: reference + (randomTempo < 0.5 ? -offset : offset),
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
  const next = { ...s, a: s.a + seconds * reference / 60,
    b: s.b + (seconds + s.bend * (1 - decay) / 10) * bpm(s) / 60, bend: s.bend * decay };
  const moving = Math.abs(s.bend) > 0.005;
  next.held = close(next) && !moving && Math.abs(bpm(s) - reference) < 0.08 ? s.held + seconds : 0;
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
