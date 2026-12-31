import type { PracticeResult } from "../types";
import { advance, bpm, free, gapPct, HOLD, levels, LIMIT, PAIRS, phase, press, start, type Level, type Match, type Pair } from "./match";

// 가장 작은 0.8%도 네 마디(16박)를 들으면 0.128박(138 BPM에서 약 56ms) 벌어진다.
// 통과 폭의 두 배를 넘게 들려주되, 가장 큰 차이도 모든 곡에서 페이더의 ±6% 안에 둔다.
const GAPS = [2.8, 2.2, 1.6, 1.2, 0.8];
export const QUESTIONS = GAPS.length;
export function quiz(first: Pair, random = Math.random) {
  let pairs = PAIRS;
  const signs = [-1, -1, 1, 1, random() < 0.5 ? -1 : 1];
  return GAPS.map((size, index) => {
    const pair = index ? pairs[Math.floor(random() * pairs.length)]! : first;
    pairs = pairs.filter(([a, b]) => !pair.includes(a) || !pair.includes(b));
    return { pair, gap: size * signs.splice(Math.floor(random() * signs.length), 1)[0]! };
  });
}

export function firstLevel(results: readonly PracticeResult[]) {
  return levels.find(({ id }) => !results.some(r => r.level === id && r.passed))?.id ?? "ear";
}
export function best(results: readonly PracticeResult[]) {
  return results.reduce<PracticeResult | undefined>((top, r) =>
    r.passed && (!top || r.seconds < top.seconds || (r.seconds === top.seconds && r.detail.driftPct < top.detail.driftPct)) ? r : top, undefined);
}

export type Point = { time: number; offset: number; cut: boolean };
export type Round = {
  level: Level;
  pair: Pair;
  match: Match;
  questions: ReturnType<typeof quiz>;
  answered: number;
  correct: number;
  feedback: string;
  ready: boolean;
  revealed: boolean;
  elapsed: number;
  played: number;
  measured: number;
  total: number;
  firstOffset?: number;
  nudges: number;
  points: Point[];
  spacing: number;
  cut: boolean;
  missions: Set<string>;
};

export function begin(level: Level, pair: Pair): Round {
  const questions = level === "tempo" ? quiz(pair) : [];
  return { level, pair, match: start(pair, level, questions[0]?.gap), questions, answered: 0, correct: 0,
    feedback: "", ready: false, revealed: false, elapsed: 0, played: 0, measured: 0, total: 0, nudges: 0,
    points: [], spacing: 0.1, cut: true, missions: new Set() };
}

/** 무대 밖 시간은 세지 않고, 누르고 있던 미리 듣기만 큐로 돌려놓는다. */
export function pauseForStage(round: Round): Round {
  return { ...round, cut: true, ready: false, match: press(round.match, "release") };
}

export function passed(round: Round) {
  return round.level === "tempo" ? round.answered === QUESTIONS && round.correct >= LIMIT.correct
    : round.match.held >= HOLD[round.level];
}

/** 한 판의 누계만 고친다. 프레임 수 대신 실제로 손을 뗀 시간을 가중치로 쓴다. */
export function tick(round: Round, seconds: number, touching: boolean) {
  const prev = round.match;
  const next = round.match = advance(prev, seconds, touching);
  round.elapsed += seconds;
  if (next.mode !== "play") {
    round.cut = true;
    return;
  }
  round.played += seconds;
  const offset = phase(next) * 100;
  if (!touching && free(prev)) {
    round.measured += seconds;
    round.total += Math.abs(offset) * seconds;
  }
  const last = round.points.at(-1);
  if (round.cut || !last || round.elapsed - last.time >= round.spacing) {
    round.points.push({ time: round.elapsed, offset, cut: round.cut });
    round.cut = false;
    if (round.points.length >= 600) {
      round.points = round.points.filter((_, i) => i % 2 === 0);
      round.spacing *= 2;
    }
  }
}

function roundTo(value: number) {
  const rounded = Number(value.toFixed(3));
  return rounded === 0 ? 0 : rounded; // 한 박에 붙은 출발은 -0도 0으로 남긴다.
}
export function outcome(r: Round) {
  const passedRound = passed(r);
  const result: PracticeResult = {
    level: r.level, seconds: roundTo(r.elapsed), passed: passedRound,
    detail: {
      driftPct: roundTo(r.measured ? r.total / r.measured : 0),
      tempoGapPct: roundTo(Math.abs(gapPct(r.match))),
      startOffsetPct: roundTo(r.firstOffset ?? 0), nudges: r.nudges,
      ...(r.level === "tempo" && { correct: r.correct, questions: r.answered }),
    },
  };
  return { result, recordable: !r.revealed && r.played >= 1 };
}

export function launchText(offset: number) {
  const abs = Math.abs(offset);
  if (abs < 1) return "B가 박에 맞춰 출발했습니다.";
  const amount = abs >= 45 ? "반 박" : abs >= 22 && abs <= 28 ? "¼박" : `한 박의 ${abs.toFixed(0)}%`;
  return `B가 ${amount} ${offset > 0 ? "일찍" : "늦게"} 출발했습니다.`;
}

export function feel(pct: number) {
  return pct < LIMIT.phase * 100 ? "거의 붙음" : pct < 18 ? "조금 벌어짐" : pct < 35 ? "약 ¼박" : "반 박 가까이";
}

/** 한 번에 한 원인만 짚는다. 계속 벌어지게 하는 템포부터, 그다음 출발과 조그 순서다. */
export function advice(result: PracticeResult, match: Match, launched: boolean) {
  const { correct, questions, startOffsetPct, driftPct, nudges } = result.detail;
  if (result.level === "tempo") {
    if (questions < QUESTIONS) return `네 마디씩 듣고 남은 ${QUESTIONS - questions}문제도 풀어 보세요.`;
    return result.passed ? `${correct}문제를 맞혔습니다. 이제 TEMPO로 간격을 좁혀 보세요.`
      : `${questions - correct}문제를 놓쳤습니다. 헤드폰으로 나눠 듣고 어느 쪽 킥이 먼저 오는지 확인하세요.`;
  }
  if (!launched) return "A의 킥을 네 번 세고 다음 킥에 PLAY를 누르세요.";
  if (Math.abs(bpm(match) - match.reference) >= LIMIT.tempoBpm) {
    const delta = (match.reference - bpm(match)) / match.base * 100;
    return `TEMPO 값을 ${Math.abs(delta).toFixed(2)}% 더 ${delta > 0 ? "높인" : "낮춘"} 뒤 조그로 박을 붙여 보세요.`;
  }
  if (Math.abs(startOffsetPct) > LIMIT.launchPct && Math.abs(startOffsetPct) >= driftPct) {
    return `첫 출발이 한 박의 ${Math.abs(startOffsetPct).toFixed(0)}% ${startOffsetPct > 0 ? "빨랐습니다. 조금 늦게" : "늦었습니다. 조금 일찍"} 눌러 보세요.`;
  }
  if (driftPct >= LIMIT.phase * 100 || Math.abs(phase(match)) >= LIMIT.phase) {
    return nudges ? `조그를 ${nudges}번 돌렸습니다. 한 번에 더 짧게 돌리고 두 박을 들어 보세요.`
      : `B가 ${phase(match) > 0 ? "앞서면 조그를 시계 반대 방향으로" : "뒤처지면 조그를 시계 방향으로"} 조금 돌려 보세요.`;
  }
  return result.passed ? `평균 차이가 한 박의 ${driftPct.toFixed(1)}%입니다. 다른 곡으로도 도전해 보세요.`
    : `손을 떼고 ${Math.max(1, Math.ceil((result.level === "phase" ? HOLD.phase : HOLD.both) - match.held))}초 더 들어 보세요.`;
}
