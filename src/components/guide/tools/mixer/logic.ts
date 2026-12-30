import { GUIDE_TRACKS } from "@/lib/guide-tracks";

export type MixerMode = "fader" | "eq-swap";
export type ChannelId = "a" | "b";
export type EqBand = "hi" | "mid" | "low";

export type ChannelEq = Record<EqBand, number>; // 0 (끝까지 깎임) ~ 0.5 (12시, 0dB) ~ 1 (+6dB)

export type ChannelState = {
  fader: number; // 0 ~ 1
  eq: ChannelEq;
};

export type MixerState = {
  a: ChannelState;
  b: ChannelState;
};

export type TraceSample = {
  beat: number; // 0..63
  faderA: number;
  faderB: number;
  lowA: number;
  lowB: number;
  lowOverlap: boolean;
};

export const MIXER_BARS = 16;
export const MIXER_TOTAL_BEATS = MIXER_BARS * 4; // 64
/** A는 킥이 끝나거나 고음이 줄어드는 뒷부분, B는 킥이 이어지는 앞부분이다. */
function pair(outgoing: string, a: number, incoming: string, b: number) {
  const clip = (slug: string, start: number) => ({
    track: GUIDE_TRACKS.findIndex((item) => item.slug === slug), start, end: start + MIXER_TOTAL_BEATS,
  });
  return [clip(outgoing, a), clip(incoming, b)] as const;
}
export const MIX_PAIRS = [
  pair("shadow-of-solitude", 672, "astral-prologue", 32),
  pair("eclipse-horizon", 640, "internal-frame", 0),
  pair("ethereal-drift", 704, "eclipse-horizon", 32),
  pair("frame-dragging", 768, "shadow-of-solitude", 0),
  pair("eclipse-horizon", 640, "ethereal-drift", 0),
  pair("shadow-of-solitude", 672, "frame-dragging", 128),
];

export const EQ_TWELVE = 0.5;

export function clampUnit(value: number): number {
  return Math.max(0, Math.min(1, value));
}

export function createInitialMixerState(mode: MixerMode): MixerState {
  return {
    a: { fader: 1, eq: { hi: EQ_TWELVE, mid: EQ_TWELVE, low: EQ_TWELVE } },
    b: {
      fader: 0,
      eq: { hi: EQ_TWELVE, mid: EQ_TWELVE, low: mode === "eq-swap" ? 0 : EQ_TWELVE },
    },
  };
}

/** 노브 값(0~1)을 dB로 변환합니다. 0.5(12시) = 0 dB, 0 = -36 dB(끝까지 깎임), 1 = +6 dB. */
export function eqValueToDb(value: number): number {
  const v = clampUnit(value);
  if (v < EQ_TWELVE) {
    return -36 * (1 - v / EQ_TWELVE);
  }
  return 6 * ((v - EQ_TWELVE) / (1 - EQ_TWELVE));
}

export function formatEqLabel(value: number): string {
  const v = clampUnit(value);
  if (Math.abs(v - EQ_TWELVE) <= 0.03) return "12시";
  if (v <= 0.03) return "최소";
  const db = Math.round(eqValueToDb(v));
  return db > 0 ? `+${db} dB` : `${db} dB`;
}

/** 두 채널의 페이더와 LOW가 함께 올라와 저음이 겹치는지 판정합니다. */
export function isLowOverlapping(state: MixerState): boolean {
  return (
    state.a.fader >= 0.35 &&
    state.b.fader >= 0.35 &&
    state.a.eq.low >= 0.32 &&
    state.b.eq.low >= 0.32
  );
}

/** 지정 채널의 HI·MID·LOW가 모두 12시 기준에 돌아왔는지 확인합니다. */
export function isChannelEqAtTwelve(eq: ChannelEq, tolerance = 0.05): boolean {
  return (
    Math.abs(eq.hi - EQ_TWELVE) <= tolerance &&
    Math.abs(eq.mid - EQ_TWELVE) <= tolerance &&
    Math.abs(eq.low - EQ_TWELVE) <= tolerance
  );
}

function lerp(from: number, to: number, t: number): number {
  const clamped = clampUnit(t);
  return from + (to - from) * clamped;
}

/** 시범 보기용 16마디 자동 조작 상태(beat: 0..64). */
export function sampleDemoState(mode: MixerMode, beat: number): MixerState {
  const b = Math.max(0, Math.min(MIXER_TOTAL_BEATS, beat));
  if (mode === "fader") {
    // 5단계: 첫 8마디(0..32박) B 올리기, 9마디 첫 박부터 A 내리기
    const faderB = b <= 32 ? lerp(0, 1, b / 32) : 1;
    const faderA = b < 32 ? lerp(1, 0.85, b / 32) : lerp(0.85, 0, (b - 32) / 32);
    return {
      a: { fader: faderA, eq: { hi: EQ_TWELVE, mid: EQ_TWELVE, low: EQ_TWELVE } },
      b: { fader: faderB, eq: { hi: EQ_TWELVE, mid: EQ_TWELVE, low: EQ_TWELVE } },
    };
  }

  // 6단계 저음 교체:
  // 0~16박(0~4마디): B LOW 0인 채로 B 페이더 올리기
  // 32박(9마디 첫 박): 1박 동안 A LOW 0, B LOW 12시로 교체
  // 36~56박(9~14마디): A MID·HI 조금 깎으며 A 페이더 내리기
  // 58~64박(끝나고): A EQ 12시로 되돌리기
  const faderB = b <= 16 ? lerp(0, 1, b / 16) : 1;
  const faderA = b <= 36 ? 1 : b <= 56 ? lerp(1, 0, (b - 36) / 20) : 0;

  let lowA = EQ_TWELVE;
  let lowB = 0;
  let midA = EQ_TWELVE;
  let hiA = EQ_TWELVE;

  if (b >= 31.5 && b <= 32.5) {
    const t = (b - 31.5) / 1;
    lowA = lerp(EQ_TWELVE, 0, t);
    lowB = lerp(0, EQ_TWELVE, t);
  } else if (b > 32.5) {
    lowA = 0;
    lowB = EQ_TWELVE;
  }

  if (b > 36 && b <= 56) {
    const t = (b - 36) / 20;
    midA = lerp(EQ_TWELVE, 0.28, t);
    hiA = lerp(EQ_TWELVE, 0.25, t);
  } else if (b > 56 && b <= 62) {
    const t = (b - 56) / 6;
    lowA = lerp(0, EQ_TWELVE, t);
    midA = lerp(0.28, EQ_TWELVE, t);
    hiA = lerp(0.25, EQ_TWELVE, t);
  } else if (b > 62) {
    lowA = EQ_TWELVE;
    midA = EQ_TWELVE;
    hiA = EQ_TWELVE;
  }

  return {
    a: { fader: faderA, eq: { hi: hiA, mid: midA, low: lowA } },
    b: { fader: faderB, eq: { hi: EQ_TWELVE, mid: EQ_TWELVE, low: lowB } },
  };
}

export type MixEvaluation = {
  good: string;
  improve: string;
  transitionCompleted: boolean;
  overlapBeats: number;
  cleanBassSwap: boolean;
};

export function evaluateMixRun(
  mode: MixerMode,
  trace: readonly TraceSample[],
  finalState: MixerState,
): MixEvaluation {
  const overlapBeats = trace.filter((sample) => sample.lowOverlap).length;
  const transitionCompleted = finalState.a.fader <= 0.15 && finalState.b.fader >= 0.8;
  const aLowCutUsed = trace.some((sample) => sample.lowA <= 0.2);
  const bLowRaised = finalState.b.eq.low >= 0.42;
  const cleanBassSwap =
    mode === "eq-swap" && transitionCompleted && aLowCutUsed && bLowRaised && overlapBeats <= 2;

  if (mode === "fader") {
    const good = transitionCompleted
      ? "16마디 안에서 A 페이더를 닫고 B로 넘겼습니다."
      : "두 곡의 볼륨 변화를 귀로 확인하며 페이더를 움직였습니다.";
    const improve = !transitionCompleted
      ? "17마디 첫 박까지 A 페이더를 끝까지 내리고 B를 올려 마무리해 보세요."
      : overlapBeats > 12
        ? `두 페이더가 함께 올라간 구간이 ${Math.round(overlapBeats / 4)}마디 길었습니다. 9마디 첫 박부터 A를 조금 더 일찍 내려 보세요.`
        : "다음에는 저음 교체 방식으로 옮겨 두 곡의 킥이 겹치지 않게 다뤄 보세요.";
    return { good, improve, transitionCompleted, overlapBeats, cleanBassSwap: false };
  }

  const eqReset = isChannelEqAtTwelve(finalState.a.eq);
  const good = cleanBassSwap
    ? "저음이 겹치지 않게 A에서 B로 넘겼습니다."
    : transitionCompleted
      ? "B로 곡을 넘기는 흐름을 끝까지 마쳤습니다."
      : "저음 노브와 페이더를 함께 움직여 보았습니다.";

  const improve = !transitionCompleted
    ? "B 페이더를 올리고 17마디 첫 박 전에 A 페이더를 끝까지 내려 넘김을 마무리해 보세요."
    : overlapBeats > 2
      ? `저음이 ${overlapBeats}박 동안 겹쳤습니다. 9마디 첫 박에 A LOW를 내리며 B LOW를 올려 보세요.`
      : !eqReset
        ? "나간 채널 A의 EQ를 12시로 돌려놓으면 다음 곡을 불러왔을 때 저음이 빠지지 않습니다."
        : "교체 타이밍과 마무리가 깔끔합니다. 한 박 교체와 4마디 교체를 번갈아 연습해 보세요.";

  return { good, improve, transitionCompleted, overlapBeats, cleanBassSwap };
}
