export type MixerModel = "xone" | "v10" | "djm" | "isolator";
export type EqBand = "hi" | "mid" | "lowMid" | "low";
export type ChannelEq = Record<EqBand, number>;
export type Band = {
  key: EqBand;
  label: string;
  hz: number;
  min: number;
  max: number;
};

export const EQ_TWELVE = 0.5;
export const FLAT_EQ: ChannelEq = { hi: EQ_TWELVE, mid: EQ_TWELVE, lowMid: EQ_TWELVE, low: EQ_TWELVE };

export const mixerOptions = [
  { value: "xone", label: "Xone:96 · 4밴드" },
  { value: "v10", label: "DJM-V10 · 4밴드" },
  { value: "djm", label: "DJM-900NXS2/A9 · 3밴드" },
] as const;

export function parseMixerModel(value: string | null): MixerModel {
  return value === "v10" || value === "djm" || value === "isolator" ? value : "xone";
}

// DJM-900NXS 1세대(13 kHz, 1 kHz, 70 Hz)와 A9 DRI1785B(20 kHz, 1 kHz, 20 Hz)는
// 측정점만 공개한다. 두 기종의 측정값을 만족하도록 셸프 경계를 추정했다.
const djm: Band[] = [
  { key: "hi", label: "HI", hz: 3800, min: -26, max: 6 },
  { key: "mid", label: "MID", hz: 1000, min: -26, max: 6 },
  { key: "low", label: "LOW", hz: 240, min: -26, max: 6 },
];

export const bands: Record<MixerModel, readonly Band[]> = {
  // Allen & Heath Xone:96 AP11645 p.10, CH 1–4
  xone: [
    { key: "hi", label: "HI", hz: 3000, min: -Infinity, max: 6 },
    { key: "mid", label: "HI MID", hz: 1100, min: -27, max: 10 },
    { key: "lowMid", label: "LO MID", hz: 350, min: -27, max: 10 },
    { key: "low", label: "LO", hz: 180, min: -Infinity, max: 6 },
  ],
  // DJM-V10-LF 사양표의 채널 EQ 특성
  v10: [
    { key: "hi", label: "HI", hz: 2000, min: -Infinity, max: 6 },
    { key: "mid", label: "HI MID", hz: 1200, min: -26, max: 6 },
    { key: "lowMid", label: "LOW MID", hz: 400, min: -26, max: 6 },
    { key: "low", label: "LOW", hz: 200, min: -Infinity, max: 6 },
  ],
  djm,
  isolator: djm.map(band => ({ ...band, min: -Infinity })),
};

export function clampUnit(value: number): number {
  return Math.max(0, Math.min(1, value));
}

export function eqValueToDb(value: number, band: Band): number {
  const position = 2 * clampUnit(value) - 1;
  if (position >= 0) return position * band.max;
  if (Number.isFinite(band.min)) return -position * band.min;
  // kill 대역의 노브 곡선은 추정. 12시부터 진폭을 줄이며 끝에서 0이 된다.
  return 20 * Math.log10(1 + position);
}

export function formatEqLabel(value: number, band: Band): string {
  if (Math.abs(value - EQ_TWELVE) < 0.005) return "12시";
  const db = Math.round(eqValueToDb(value, band));
  if (!Number.isFinite(db)) return "−∞ dB";
  return db > 0 ? `+${db} dB` : `${db} dB`;
}
