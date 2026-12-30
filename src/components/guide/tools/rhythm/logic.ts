export type DrumTrackId = "kick" | "clap" | "openHat" | "closedHat";

export type DrumPattern = Record<DrumTrackId, boolean[]>;
export type DrumMutes = Record<DrumTrackId, boolean>;

export const STEP_COUNT = 16;
export const BPM_MIN = 120;
export const BPM_MAX = 140;
export const DEFAULT_BPM = 128;

export const DRUM_TRACKS: readonly {
  id: DrumTrackId;
  label: string;
  defaultSteps: readonly number[];
  description: string;
}[] = [
  {
    id: "kick",
    label: "킥",
    defaultSteps: [0, 4, 8, 12],
    description: "매 박 첫 칸(1·5·9·13)에 킥이 나오는 포 온 더 플로어 패턴입니다.",
  },
  {
    id: "clap",
    label: "클랩",
    defaultSteps: [4, 12],
    description: "클랩은 2박(5칸)과 4박(13칸)에 와서 마디의 위치를 찾기 쉽게 해 줍니다.",
  },
  {
    id: "openHat",
    label: "오픈 하이햇",
    defaultSteps: [2, 6, 10, 14],
    description: "박과 박 사이 엇박(3·7·11·15칸)에 오면 그루브가 앞으로 굴러갑니다.",
  },
  {
    id: "closedHat",
    label: "16칸 하이햇",
    defaultSteps: [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15],
    description: "한 마디 네 박을 네 칸씩 모두 채워 16분음표 간격을 듣는 줄입니다.",
  },
];

export function createDefaultPattern(): DrumPattern {
  const makeRow = (steps: readonly number[]) =>
    Array.from({ length: STEP_COUNT }, (_, index) => steps.includes(index));
  return {
    kick: makeRow(DRUM_TRACKS[0].defaultSteps),
    clap: makeRow(DRUM_TRACKS[1].defaultSteps),
    openHat: makeRow(DRUM_TRACKS[2].defaultSteps),
    closedHat: makeRow(DRUM_TRACKS[3].defaultSteps),
  };
}

export function createDefaultMutes(): DrumMutes {
  return { kick: false, clap: false, openHat: false, closedHat: false };
}

export function togglePatternStep(pattern: DrumPattern, track: DrumTrackId, step: number): DrumPattern {
  if (step < 0 || step >= STEP_COUNT) return pattern;
  const nextRow = pattern[track].slice();
  nextRow[step] = !nextRow[step];
  return { ...pattern, [track]: nextRow };
}

export function clampBpm(bpm: number): number {
  return Math.max(BPM_MIN, Math.min(BPM_MAX, Math.round(bpm)));
}

/** 킥만 소리 나고(다른 줄은 음소거), 킥 칸이 하나 이상 켜져 있는지 확인합니다. */
export function isKickOnlyActive(pattern: DrumPattern, mutes: DrumMutes): boolean {
  const kickHasSound = !mutes.kick && pattern.kick.some(Boolean);
  const othersMuted = mutes.clap && mutes.openHat && mutes.closedHat;
  return kickHasSound && othersMuted;
}

/** 클랩이 2·4박(5·13칸)에 켜져 있고 소리가 들리는 상태인지 확인합니다. */
export function isClapOnTwoFour(pattern: DrumPattern, mutes: DrumMutes): boolean {
  return !mutes.clap && pattern.clap[4] && pattern.clap[12];
}

export const PHRASE_LEAD_BARS = 8;
export const PHRASE_TARGET_BEAT = PHRASE_LEAD_BARS * 4;
export const PHRASE_TOTAL_BEATS = (PHRASE_LEAD_BARS + 2) * 4; // 40 beats (8 lead bars + 2 follow-through bars)
export const PHRASE_HIT_TOLERANCE_BEATS = 0.75;

export type PhraseCountDisplay = {
  main: string;
  barIndex: number;
  beatInBar: number; // 1..4
  isChangeBeat: boolean;
};

export type CountMode = "one" | "zero";

/** 두 방식 모두 32박마다 같은 자리에서 바뀐다. 0부터 셀 때 첫 쿵만 흘려보낸다. */
export function formatPhraseCount(beatIndex: number, mode: CountMode = "one"): PhraseCountDisplay {
  const safe = Math.max(0, Math.floor(beatIndex));
  const barIndex = Math.floor(safe / 4);
  const beatInBar = (safe % 4) + 1;
  const isChangeBeat = safe > 0 && safe % PHRASE_TARGET_BEAT === 0;
  const first = mode === "one" ? barIndex % PHRASE_LEAD_BARS + 1
    : barIndex === 0 ? "쿵" : (barIndex - 1) % PHRASE_LEAD_BARS + 1;
  return { main: String(beatInBar === 1 ? first : beatInBar), barIndex, beatInBar, isChangeBeat };
}

export type PhraseHitResult = {
  hit: boolean;
  diffBeats: number; // 음수: 이름, 양수: 늦음
  roundedDiff: number; // 0.5박 단위
  message: string;
};

export function evaluatePhraseHit(actualBeat: number, mode: CountMode = "one"): PhraseHitResult {
  const target = mode === "one" ? "새로운 ‘1’" : "‘8’";
  const before = mode === "one" ? "8-2-3-4" : "7-2-3-4";
  const diffBeats = actualBeat - PHRASE_TARGET_BEAT;
  const roundedDiff = Math.round(diffBeats * 2) / 2;
  const absDiff = Math.abs(diffBeats);
  const hit = absDiff <= PHRASE_HIT_TOLERANCE_BEATS;

  if (Math.abs(roundedDiff) < 0.25) {
    return {
      hit: true,
      diffBeats,
      roundedDiff: 0,
      message: `정확한 첫 박입니다. ${target}에 맞춰 새 프레이즈를 짚었습니다.`,
    };
  }

  const amount = Math.abs(roundedDiff).toFixed(roundedDiff % 1 === 0 ? 0 : 1);
  if (hit) {
    return {
      hit: true,
      diffBeats,
      roundedDiff,
      message:
        diffBeats < 0
          ? `${amount}박 일렀지만 새 프레이즈 첫 박에 거의 맞췄습니다.`
          : `${amount}박 늦었지만 새 프레이즈 첫 박에 거의 맞췄습니다.`,
    };
  }

  return {
    hit: false,
    diffBeats,
    roundedDiff,
    message:
      diffBeats < 0
        ? `${amount}박 일렀습니다. ‘${before}’ 다음 ${target}에 눌러 보세요.`
        : `${amount}박 늦었습니다. ${target}이 오는 순간을 다시 듣고 도전합니다.`,
  };
}
