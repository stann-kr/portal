import { GUIDE_TRACKS } from "@/lib/guide-tracks";
import { EQ_TWELVE, FLAT_EQ, bands, clampUnit, type ChannelEq, type MixerModel } from "./eq";

export type MixerMode = "fader" | "eq-swap";
export type ChannelId = "a" | "b";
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
  lowMidA: number;
  lowMidB: number;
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

export function createInitialMixerState(mode: MixerMode): MixerState {
  return {
    a: { fader: 1, eq: { ...FLAT_EQ } },
    b: { fader: 0, eq: { ...FLAT_EQ, low: mode === "eq-swap" ? 0 : EQ_TWELVE } },
  };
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

export function sampleMix(beat: number, state: MixerState): TraceSample {
  return {
    beat, faderA: state.a.fader, faderB: state.b.fader,
    lowA: state.a.eq.low, lowB: state.b.eq.low, lowOverlap: isLowOverlapping(state),
    lowMidA: state.a.eq.lowMid, lowMidB: state.b.eq.lowMid,
  };
}

export function isChannelEqAtTwelve(eq: ChannelEq, model: MixerModel): boolean {
  return bands[model].every(({ key }) => Math.abs(eq[key] - EQ_TWELVE) <= 0.05);
}

function lerp(from: number, to: number, t: number): number {
  const clamped = clampUnit(t);
  return from + (to - from) * clamped;
}

/** 시범 보기용 16마디 자동 조작 상태(beat: 0..64). */
export function sampleDemoState(mode: MixerMode, beat: number, model: MixerModel): MixerState {
  const b = Math.max(0, Math.min(MIXER_TOTAL_BEATS, beat));
  if (mode === "fader") {
    // 5단계: 첫 8마디(0..32박) B 올리기, 9마디 첫 박부터 A 내리기
    const faderB = b <= 32 ? lerp(0, 1, b / 32) : 1;
    const faderA = b < 32 ? lerp(1, 0.85, b / 32) : lerp(0.85, 0, (b - 32) / 32);
    return {
      a: { fader: faderA, eq: { ...FLAT_EQ } },
      b: { fader: faderB, eq: { ...FLAT_EQ } },
    };
  }

  if (bands[model].length === 4) {
    // 9마디 첫 박에 저음을 맞바꾸고 두 박 뒤부터 한 마디에 걸쳐 아래 중역을 넘긴다.
    const low = lerp(0, EQ_TWELVE, b - 31);
    const body = lerp(0, 0.22, (b - 34) / 4);
    const reset = (b - 56) / 6;
    return {
      a: {
        fader: lerp(1, 0, (b - 36) / 20),
        eq: { ...FLAT_EQ, low: lerp(EQ_TWELVE - low, EQ_TWELVE, reset), lowMid: lerp(EQ_TWELVE - body, EQ_TWELVE, reset) },
      },
      b: {
        fader: lerp(0, 1, b / 16),
        eq: { ...FLAT_EQ, low, lowMid: EQ_TWELVE - lerp(0, 0.22, b / 4) + body },
      },
    };
  }

  // 3밴드 저음 교체:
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
    a: { fader: faderA, eq: { ...FLAT_EQ, hi: hiA, mid: midA, low: lowA } },
    b: { fader: faderB, eq: { ...FLAT_EQ, low: lowB } },
  };
}

export type MixEvaluation = {
  good: string;
  improve: string;
  lowMidAdvice?: string;
  transitionCompleted: boolean;
  overlapBeats: number;
  cleanBassSwap: boolean;
};

export function evaluateMixRun(
  mode: MixerMode,
  trace: readonly TraceSample[],
  finalState: MixerState,
  model: MixerModel,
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

  const eqReset = isChannelEqAtTwelve(finalState.a.eq, model);
  const low = model === "xone" ? "LO" : "LOW";
  // 두 페이더가 열린 채 두 마디 넘게 아래 중역이 겹치면 조언만 한다.
  const lowMidAdvice = bands[model].length === 4 && trace.filter(s =>
    s.faderA >= 0.35 && s.faderB >= 0.35 && s.lowMidA >= 0.4 && s.lowMidB >= 0.4,
  ).length > 8 ? `${low} MID를 조금 내려 킥과 베이스의 몸통을 비워 보세요.` : undefined;
  const good = cleanBassSwap
    ? `${low}를 맞바꿔 A에서 B로 넘겼습니다.`
    : transitionCompleted
      ? "B로 곡을 넘기는 흐름을 끝까지 마쳤습니다."
      : "저음 노브와 페이더를 함께 움직여 보았습니다.";

  const improve = !transitionCompleted
    ? "B 페이더를 올리고 17마디 첫 박 전에 A 페이더를 끝까지 내려 넘김을 마무리해 보세요."
    : overlapBeats > 2
      ? `저음이 ${overlapBeats}박 동안 겹쳤습니다. 9마디 첫 박에 A ${low}를 내리며 B ${low}를 올려 보세요.`
      : !eqReset
        ? "나간 채널 A의 EQ를 12시로 돌려놓으면 다음 곡을 불러왔을 때 저음이 빠지지 않습니다."
        : "다음에는 한 박 교체와 4마디 교체를 번갈아 해 보세요.";

  return { good, improve, transitionCompleted, overlapBeats, cleanBassSwap, lowMidAdvice };
}

export const mixerMissions = [
  { id: "fader-16bar", text: "페이더만으로 16마디 넘기기" },
  { id: "bass-swap-clean", text: "저음이 겹치지 않게 교체하기" },
  { id: "eq-reset-12", text: "끝나고 EQ를 12시로 돌려놓기" },
] as const;
