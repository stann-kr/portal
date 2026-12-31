import { bands, eqValueToDb, FLAT_EQ, type ChannelEq, type MixerModel } from "../mixer/eq";

export type InputSource = "LINE" | "DIGITAL" | "PHONO" | "USB 1" | "USB 2";
export type CrossfaderAssign = "A" | "THRU" | "B";
export type CrossfaderPos = "A" | "CENTER" | "B";

export type SignalStageId =
  | "cdj"
  | "input"
  | "trim"
  | "eq"
  | "cue"
  | "fader"
  | "filter"
  | "crossfader"
  | "output";

export type SignalState = {
  cdjPlaying: boolean;
  inputSource: InputSource;
  connectedInput: InputSource;
  trim: number; // 0..100
  eq: ChannelEq;
  postEq: boolean;
  filter: "OFF" | "1" | "2";
  cueOn: boolean;
  headphoneMix: number; // 0 (CUE) .. 100 (MASTER)
  headphoneLevel: number; // 0..100
  channelFader: number; // 0..100
  crossfaderAssign: CrossfaderAssign;
  crossfaderPos: CrossfaderPos;
  masterLevel: number; // 0..100
  boothLevel: number; // 0..100
};

export type SignalEvaluation = {
  cdjActive: boolean;
  inputMatched: boolean;
  afterTrim: number;
  afterEq: number;
  channelMeter: number;
  headphoneCueActive: boolean;
  headphoneOut: number;
  afterFader: number;
  crossfaderPasses: boolean;
  masterMeter: number;
  masterOut: number;
  boothOut: number;
  stageActive: Record<SignalStageId, boolean>;
};

export type SignalStageInfo = {
  id: SignalStageId;
  label: string;
  shortLabel: string;
  summary: string;
};

export const SIGNAL_STAGES: readonly SignalStageInfo[] = [
  {
    id: "cdj",
    label: "CDJ",
    shortLabel: "CDJ",
    summary: "USB의 곡을 재생해 믹서의 한 채널로 보냅니다.",
  },
  {
    id: "input",
    label: "입력 선택",
    shortLabel: "입력",
    summary: "그 채널이 어떤 입력을 들을지 고릅니다. CDJ의 AUDIO OUT 연결이면 LINE을 고릅니다.",
  },
  {
    id: "trim",
    label: "TRIM",
    shortLabel: "TRIM",
    summary: "들어온 소리의 크기를 맞춥니다. 내려가 있으면 채널 미터도 움직이지 않습니다.",
  },
  {
    id: "eq",
    label: "EQ",
    shortLabel: "EQ",
    summary: "EQ로 음색을 다듬습니다. 채널 미터는 EQ를 거친 뒤, 페이더에 들어가기 전의 크기입니다.",
  },
  {
    id: "cue",
    label: "CUE · 헤드폰",
    shortLabel: "CUE",
    summary: "채널 페이더를 올리기 전의 소리를 미터와 헤드폰으로 미리 확인합니다. 플로어에는 아직 나가지 않습니다.",
  },
  {
    id: "fader",
    label: "채널 페이더",
    shortLabel: "페이더",
    summary: "플로어로 내보낼 양을 정합니다. 내려 두면 헤드폰으로만 들을 수 있습니다.",
  },
  {
    id: "crossfader",
    label: "크로스페이더 할당",
    shortLabel: "CF 할당",
    summary: "크로스페이더를 거칠지 정합니다. THRU면 위치와 상관없이 통과합니다.",
  },
  {
    id: "output",
    label: "MASTER · BOOTH",
    shortLabel: "출력",
    summary: "플로어는 MASTER, 부스 스피커는 BOOTH에서 각각 크기를 조절합니다.",
  },
] as const;

export function signalStages(model: MixerModel): readonly SignalStageInfo[] {
  if (model !== "xone") return SIGNAL_STAGES;
  const stages = SIGNAL_STAGES.map(stage => {
    switch (stage.id) {
      case "trim": return { ...stage, label: "GAIN", shortLabel: "GAIN" };
      case "cue": return { ...stage, summary: "POST EQ를 켜면 EQ 뒤, 끄면 EQ 앞을 듣습니다. AUTO-CUE에서는 다른 채널의 CUE를 누르면 앞 선택이 풀립니다." };
      case "crossfader": return { ...stage, label: "XFADER 할당", shortLabel: "XFADER", summary: "가운데 OFF에 두면 크로스페이더 위치와 상관없이 통과합니다." };
      default: return stage;
    }
  });
  stages.splice(stages.findIndex(stage => stage.id === "output"), 0, {
    id: "filter", label: "FILTER", shortLabel: "FILTER",
    summary: "페이더 뒤에서 FILTER 1·2로 보내거나 OFF로 바로 통과시킵니다. 채널 미터와 CUE에는 필터가 걸리지 않습니다.",
  });
  return stages;
}

export const DEFAULT_SIGNAL_STATE: SignalState = {
  cdjPlaying: true,
  inputSource: "LINE",
  connectedInput: "LINE",
  trim: 75,
  eq: FLAT_EQ,
  postEq: false,
  filter: "OFF",
  cueOn: true,
  headphoneMix: 0,
  headphoneLevel: 70,
  channelFader: 80,
  crossfaderAssign: "THRU",
  crossfaderPos: "CENTER",
  masterLevel: 75,
  boothLevel: 60,
};

function clampPercent(value: number): number {
  return Math.max(0, Math.min(100, Math.round(value)));
}

export function evaluateSignal(state: SignalState, model: MixerModel): SignalEvaluation {
  const cdjActive = state.cdjPlaying;
  const inputMatched = cdjActive && state.inputSource === state.connectedInput;
  const afterTrim = inputMatched ? clampPercent(state.trim) : 0;

  // 실제 음원이 없는 도식이므로 각 대역의 상대 진폭을 같은 비중으로 평균 낸다.
  const eqFactor = bands[model].reduce((sum, band) =>
    sum + 10 ** (eqValueToDb(state.eq[band.key], band) / 20), 0) / bands[model].length;
  const afterEq = afterTrim > 0 ? clampPercent(afterTrim * eqFactor) : 0;
  const channelMeter = afterEq;

  const afterFader = afterEq > 0 ? clampPercent((afterEq * clampPercent(state.channelFader)) / 100) : 0;

  const crossfaderPasses =
    state.crossfaderAssign === "THRU" ||
    state.crossfaderPos === "CENTER" ||
    state.crossfaderAssign === state.crossfaderPos;

  const masterMeter = crossfaderPasses ? afterFader : 0;
  const masterOut = masterMeter > 0 ? clampPercent((masterMeter * clampPercent(state.masterLevel)) / 100) : 0;
  const boothOut = masterMeter > 0 ? clampPercent((masterMeter * clampPercent(state.boothLevel)) / 100) : 0;

  const cueSource = model === "xone" && !state.postEq ? afterTrim : afterEq;
  const cueSignal = state.cueOn ? cueSource : 0;
  const mixRatio = clampPercent(state.headphoneMix) / 100;
  const headphoneSource = cueSignal * (1 - mixRatio) + masterMeter * mixRatio;
  const headphoneOut = headphoneSource > 0 ? clampPercent((headphoneSource * clampPercent(state.headphoneLevel)) / 100) : 0;
  const headphoneCueActive = cueSignal > 0 && state.headphoneLevel > 0 && mixRatio < 1;

  return {
    cdjActive,
    inputMatched,
    afterTrim,
    afterEq,
    channelMeter,
    headphoneCueActive,
    headphoneOut,
    afterFader,
    crossfaderPasses,
    masterMeter,
    masterOut,
    boothOut,
    stageActive: {
      cdj: cdjActive,
      input: inputMatched,
      trim: afterTrim > 0,
      eq: afterEq > 0,
      cue: headphoneOut > 0,
      fader: afterFader > 0,
      crossfader: masterMeter > 0,
      filter: masterMeter > 0 && state.filter !== "OFF",
      output: masterOut > 0 || boothOut > 0,
    },
  };
}

export function isHeadphoneOnlyCue(state: SignalState, model: MixerModel): boolean {
  const result = evaluateSignal(state, model);
  return state.channelFader === 0 && result.masterOut === 0 && result.headphoneCueActive && result.headphoneOut > 0;
}

export type SignalFault = {
  id: string;
  title: string;
  symptom: string;
  hint: string;
  resolution: string;
  target: "floor" | "headphone" | "booth";
  patch: Partial<SignalState>;
};

export const SIGNAL_FAULTS: readonly SignalFault[] = [
  {
    id: "cdj-paused",
    title: "고장 1",
    symptom: "채널 미터가 움직이지 않고 헤드폰과 플로어 모두 조용합니다.",
    hint: "흐름의 맨 앞, CDJ가 재생 중인지 확인합니다.",
    resolution: "CDJ가 멈춰 있었습니다. 재생을 누르면 신호가 들어옵니다.",
    target: "floor",
    patch: { cdjPlaying: false },
  },
  {
    id: "wrong-input",
    title: "고장 2",
    symptom: "CDJ는 재생 중인데 채널 미터가 움직이지 않습니다. CDJ는 AUDIO OUT(LINE)에 연결돼 있습니다.",
    hint: "입력 선택이 연결된 단자와 같은지 확인합니다.",
    resolution: "입력 선택이 PHONO에 있었습니다. LINE으로 맞추면 신호가 들어옵니다.",
    target: "floor",
    patch: { inputSource: "PHONO" },
  },
  {
    id: "trim-zero",
    title: "고장 3",
    symptom: "CDJ 재생과 입력 선택(LINE)은 맞는데 채널 미터가 움직이지 않습니다.",
    hint: "들어온 소리의 크기를 맞추는 노브를 확인합니다.",
    resolution: "TRIM이 0으로 내려가 있었습니다. TRIM을 올리면 채널 미터가 움직입니다.",
    target: "floor",
    patch: { trim: 0 },
  },
  {
    id: "fader-down",
    title: "고장 4",
    symptom: "채널 미터는 움직이고 헤드폰에서도 들리는데, 플로어와 부스 소리가 안 납니다.",
    hint: "플로어로 내보내는 양을 정하는 페이더를 확인합니다.",
    resolution: "채널 페이더가 내려가 있었습니다. 페이더를 올리면 플로어로 나갑니다.",
    target: "floor",
    patch: { channelFader: 0 },
  },
  {
    id: "crossfader-mismatch",
    title: "고장 5",
    symptom: "채널 미터가 움직이고 채널 페이더도 올라가 있는데 마스터 미터가 움직이지 않습니다.",
    hint: "크로스페이더 할당과 크로스페이더 위치를 함께 확인합니다.",
    resolution: "크로스페이더 할당이 A인데 페이더가 B 쪽에 있었습니다. THRU로 두거나 위치를 맞추면 통과합니다.",
    target: "floor",
    patch: { crossfaderAssign: "A", crossfaderPos: "B" },
  },
  {
    id: "master-down",
    title: "고장 6",
    symptom: "채널 미터와 마스터 미터가 모두 움직이는데 플로어(MASTER) 소리가 안 납니다.",
    hint: "마지막 출력 볼륨을 확인합니다.",
    resolution: "MASTER 볼륨이 내려가 있었습니다. MASTER를 올리면 플로어에 소리가 나갑니다.",
    target: "floor",
    patch: { masterLevel: 0 },
  },
] as const;

export function faultResolution(fault: SignalFault, model: MixerModel) {
  if (model === "xone") {
    if (fault.id === "trim-zero") return "GAIN이 0이었습니다. GAIN을 올리면 채널 미터가 움직입니다.";
    if (fault.id === "crossfader-mismatch") return "할당은 X인데 페이더는 Y 쪽이었습니다. OFF로 두거나 위치를 맞추면 통과합니다.";
  }
  return fault.resolution;
}

export function createFaultState(fault: SignalFault): SignalState {
  return { ...DEFAULT_SIGNAL_STATE, ...fault.patch };
}

export function isFaultSolved(fault: SignalFault, state: SignalState, model: MixerModel): boolean {
  const result = evaluateSignal(state, model);
  if (fault.target === "headphone") return result.headphoneOut > 0;
  if (fault.target === "booth") return result.boothOut > 0;
  return result.masterOut > 0;
}

export const signalMissions = [
  { id: "headphone-cue", text: "페이더를 내린 채 헤드폰으로만 듣기" },
  { id: "fix-two-faults", text: "고장 찾기에서 원인 두 개 찾아 고치기" },
] as const;
