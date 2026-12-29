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

export type TrackSectionId = "intro" | "main1" | "break" | "main2" | "outro";

export type TrackSection = {
  id: TrackSectionId;
  label: string;
  startBar: number; // 1-indexed (1, 33, 97, 129, 193)
  endBar: number; // 1-indexed inclusive (32, 96, 128, 192, 224)
  bars: number;
  targetBar: number; // 변화가 오는 마디(1-indexed)
  previewStartBar: number; // 그 앞 8마디 시작(1-indexed)
  description: string;
  changeHint: string;
};

export const TOTAL_TRACK_BARS = 224;

export const TRACK_SECTIONS: readonly TrackSection[] = [
  {
    id: "intro",
    label: "인트로",
    startBar: 1,
    endBar: 32,
    bars: 32,
    targetBar: 9,
    previewStartBar: 1,
    description: "킥과 하이햇 위주로 소리가 하나씩 들어옵니다. 앞 곡과 섞는 구간입니다.",
    changeHint: "1마디부터 8마디를 세고 9마디 첫 박('8')에 클랩과 오픈 하이햇이 들어옵니다.",
  },
  {
    id: "main1",
    label: "메인 1",
    startBar: 33,
    endBar: 96,
    bars: 64,
    targetBar: 33,
    previewStartBar: 25,
    description: "베이스와 주요 소리가 모두 나옵니다. 곡을 들려주며 다음 곡을 준비합니다.",
    changeHint: "25마디부터 8마디를 세고 33마디 첫 박('8')에 베이스와 신스가 들어옵니다.",
  },
  {
    id: "break",
    label: "브레이크",
    startBar: 97,
    endBar: 128,
    bars: 32,
    targetBar: 97,
    previewStartBar: 89,
    description: "킥이 빠지고 긴장이 쌓입니다. 다음 곡의 박을 맞춰 두고 기다립니다.",
    changeHint: "89마디부터 8마디를 세고 97마디 첫 박('8')에 킥이 빠집니다.",
  },
  {
    id: "main2",
    label: "메인 2",
    startBar: 129,
    endBar: 192,
    bars: 64,
    targetBar: 129,
    previewStartBar: 121,
    description: "브레이크 뒤 킥이 다시 돌아오는 지점(드롭)에서 에너지가 가장 높아집니다.",
    changeHint: "121마디부터 8마디를 세고 129마디 첫 박('8')에 킥과 베이스가 돌아옵니다.",
  },
  {
    id: "outro",
    label: "아웃트로",
    startBar: 193,
    endBar: 224,
    bars: 32,
    targetBar: 193,
    previewStartBar: 185,
    description: "소리가 하나씩 빠집니다. 193마디 첫 박에 다음 곡을 시작하면 32마디를 겹칠 수 있습니다.",
    changeHint: "185마디부터 8마디를 세고 193마디 첫 박('8')에 베이스가 빠지며 아웃트로가 시작됩니다.",
  },
];

export const PHRASE_LEAD_BARS = 8;
export const PHRASE_TARGET_BEAT = PHRASE_LEAD_BARS * 4; // 32 (0-indexed beat where '8' lands)
export const PHRASE_TOTAL_BEATS = (PHRASE_LEAD_BARS + 2) * 4; // 40 beats (8 lead bars + 2 follow-through bars)
export const PHRASE_HIT_TOLERANCE_BEATS = 0.75;

export type PhraseCountDisplay = {
  main: string;
  barIndex: number; // 0..9
  beatInBar: number; // 1..4
  isChangeBeat: boolean;
};

/**
 * 레슨의 프레이즈 세는 법:
 * 첫 쿵은 0으로 흘려보내고 "(쿵)-2-3-4, 1-2-3-4 ... 7-2-3-4, 8"로 셉니다.
 */
export function formatPhraseCount(beatIndex: number): PhraseCountDisplay {
  const safe = Math.max(0, Math.floor(beatIndex));
  const barIndex = Math.floor(safe / 4);
  const beatInBar = (safe % 4) + 1;
  const isChangeBeat = safe === PHRASE_TARGET_BEAT;

  if (barIndex === 0) {
    return {
      main: beatInBar === 1 ? "쿵" : String(beatInBar),
      barIndex,
      beatInBar,
      isChangeBeat,
    };
  }
  if (barIndex <= 8) {
    return {
      main: beatInBar === 1 ? String(barIndex) : String(beatInBar),
      barIndex,
      beatInBar,
      isChangeBeat,
    };
  }
  // 8 이후 다음 마디는 새 프레이즈의 1-2-3-4로 이어 갑니다.
  const afterBar = barIndex - 8;
  return {
    main: beatInBar === 1 ? String(afterBar) : String(beatInBar),
    barIndex,
    beatInBar,
    isChangeBeat,
  };
}

export type PhraseHitResult = {
  hit: boolean;
  diffBeats: number; // 음수: 이름, 양수: 늦음
  roundedDiff: number; // 0.5박 단위
  message: string;
};

export function evaluatePhraseHit(actualBeat: number): PhraseHitResult {
  const diffBeats = actualBeat - PHRASE_TARGET_BEAT;
  const roundedDiff = Math.round(diffBeats * 2) / 2;
  const absDiff = Math.abs(diffBeats);
  const hit = absDiff <= PHRASE_HIT_TOLERANCE_BEATS;

  if (Math.abs(roundedDiff) < 0.25) {
    return {
      hit: true,
      diffBeats,
      roundedDiff: 0,
      message: "정확한 첫 박입니다. '8'에 맞춰 새 프레이즈를 짚었습니다.",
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
        ? `${amount}박 일렀습니다. '7-2-3-4' 다음 '8'에 눌러 보세요.`
        : `${amount}박 늦었습니다. '8'이 오는 순간을 다시 듣고 도전합니다.`,
  };
}
