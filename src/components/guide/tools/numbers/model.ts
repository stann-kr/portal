export type NumbersTab = "tempo" | "loop" | "sound";
export type TempoRangeKey = "6" | "10" | "16" | "WIDE";
export type LoopBeats = 4 | 8 | 16;

export const TEMPO_BPM_PRESETS = [120, 124, 128, 132, 136, 140] as const;
export const LOOP_EXTRA_BAR_PRESETS = [4, 8, 16, 32] as const;
export const SOUND_DBA_PRESETS = [85, 88, 91, 94, 97, 100] as const;

export type TempoRangeResult = {
  range: TempoRangeKey;
  rangeLabel: string;
  stepPercent: number;
  stepBpm: number;
  minBpm: number;
  maxBpm: number;
  isWide: boolean;
  note: string;
};

const TEMPO_SPECS: Record<TempoRangeKey, { label: string; percent: number; stepPercent: number }> = {
  "6": { label: "±6%", percent: 6, stepPercent: 0.02 },
  "10": { label: "±10%", percent: 10, stepPercent: 0.05 },
  "16": { label: "±16%", percent: 16, stepPercent: 0.05 },
  WIDE: { label: "WIDE (±100%)", percent: 100, stepPercent: 0.5 },
};

export function calcTempoRange(baseBpm: number, range: TempoRangeKey): TempoRangeResult {
  const spec = TEMPO_SPECS[range];
  const minBpm = Number((baseBpm * (1 - spec.percent / 100)).toFixed(1));
  const maxBpm = Number((baseBpm * (1 + spec.percent / 100)).toFixed(1));
  const stepBpm = Number(((baseBpm * spec.stepPercent) / 100).toFixed(3));
  const isWide = range === "WIDE";
  const note = isWide
    ? "WIDE는 0.5%씩 움직이고 −100%에서는 재생이 멈춥니다."
    : "범위가 좁을수록 미세하게 맞추기 쉽습니다. 숫자는 출발점이고 마무리는 귀로 합니다.";

  return {
    range,
    rangeLabel: spec.label,
    stepPercent: spec.stepPercent,
    stepBpm,
    minBpm,
    maxBpm,
    isWide,
    note,
  };
}

export type LoopRepeatResult = {
  extraBars: number;
  loopBeats: LoopBeats;
  barsPerLoop: number;
  repeats: number;
  exact: boolean;
  note: string;
};

export function calcLoopRepeats(extraBars: number, loopBeats: LoopBeats): LoopRepeatResult {
  const barsPerLoop = loopBeats / 4;
  const repeats = extraBars / barsPerLoop;
  const exact = Number.isInteger(repeats);
  const note = exact
    ? `4/4박자에서 ${loopBeats}박은 ${barsPerLoop}마디입니다. SLIP을 끄고 원래 구간보다 ${repeats}번 더 반복하면 ${extraBars}마디를 법니다.`
    : `${extraBars}마디는 ${barsPerLoop}마디 단위로 딱 떨어지지 않습니다. 더 짧은 루프를 고릅니다.`;

  return {
    extraBars,
    loopBeats,
    barsPerLoop,
    repeats,
    exact,
    note,
  };
}

export type SoundExposureResult = {
  dba: number;
  minutes: number;
  formatted: string;
  ratioOfEightHours: number;
};

/** NIOSH 하루 직업 소음 권고량: 85 dBA 8시간(480분), 3 dB 커질 때마다 절반. */
export function calcNioshMinutes(dba: number): number {
  return 480 / Math.pow(2, (dba - 85) / 3);
}

export function formatExposureDuration(minutes: number): string {
  if (minutes >= 60) {
    const hours = minutes / 60;
    if (Number.isInteger(hours)) return `${hours}시간`;
    const wholeHours = Math.floor(hours);
    const remMinutes = Math.round(minutes - wholeHours * 60);
    return remMinutes > 0 ? `${wholeHours}시간 ${remMinutes}분` : `${wholeHours}시간`;
  }
  if (minutes >= 1) {
    const rounded = Math.round(minutes);
    return `${rounded}분`;
  }
  return `${Math.max(1, Math.round(minutes * 60))}초`;
}

export function evaluateSoundExposure(dba: number): SoundExposureResult {
  const minutes = calcNioshMinutes(dba);
  return {
    dba,
    minutes,
    formatted: formatExposureDuration(minutes),
    ratioOfEightHours: Math.min(1, minutes / 480),
  };
}
