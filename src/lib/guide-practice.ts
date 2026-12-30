import { parseCreationOperationId } from "@/lib/creation-operation";
import type { GuideToolMission, SavedPracticeResult } from "@/components/guide/tools/types";

export type PracticeEntry = SavedPracticeResult & { id: string; toolId: string };
/** 기기에서 가져온 옛 체크에는 시각이 없어 at을 0으로 둔다. */
export type PracticeMission = { toolId: string; missionId: string; at: number };
export type GuidePractice = { results: PracticeEntry[]; missions: PracticeMission[] };

type PracticeTool = {
  title: string;
  levels: { id: string; title: string }[];
  missions: GuideToolMission[];
};

// 도구의 화면·오디오 모듈을 서버와 학생 상세에서 불러오지 않는다. registry와 대조하는 시험이 있다.
export const PRACTICE_TOOLS: Readonly<Record<string, PracticeTool>> = {
  cdj: {
    title: "CDJ 직접 만져 보기",
    levels: [
      { id: "basic", title: "기본" },
      { id: "loop", title: "루프" },
      { id: "hotcue", title: "핫큐" },
      { id: "advanced", title: "응용" },
    ],
    missions: [
      { id: "cue-play", text: "큐에서 재생하고 큐로 돌아오기" },
      { id: "new-cue", text: "CUE가 깜박일 때 새 큐 잡기" },
      { id: "continue", text: "CUE를 누른 채 PLAY로 이어 재생하기" },
      { id: "bar", text: "큐를 한 마디 뒤로 옮기기" },
      { id: "break", text: "SEARCH와 조그로 브레이크 찾기" },
      { id: "tempo-match", text: "TEMPO로 140 BPM 맞추기" },
      { id: "master-tempo", text: "MASTER TEMPO를 켜고 꺼서 음높이 비교하기" },
      { id: "screen-loop", text: "화면에서 박 수를 눌러 루프 걸기" },
      { id: "loop-exit", text: "RELOOP/EXIT로 루프 풀기" },
      { id: "manual-loop", text: "IN과 OUT으로 4박 루프 만들기" },
      { id: "loop-half", text: "루프를 반으로 줄였다가 되돌리기" },
      { id: "hot-set", text: "브레이크 끝에 핫큐 저장하기" },
      { id: "hot-jump", text: "재생 중 핫큐로 넘어가기" },
      { id: "hot-clear", text: "저장한 핫큐 지우기" },
      { id: "beat-jump", text: "16박 앞으로 건너뛰기" },
      { id: "slip-loop", text: "SLIP으로 루프를 풀고 원래 흐름으로 돌아오기" },
      { id: "quantize-off", text: "퀀타이즈를 끄고 박에 맞춰 핫큐 누르기" },
    ],
  },
  beatmatch: {
    title: "귀로 박 맞추기",
    levels: [
      { id: "phase", title: "박 붙이기" },
      { id: "tempo", title: "빠른지 느린지 맞히기" },
      { id: "both", title: "박과 템포 맞추기" },
      { id: "ear", title: "귀로만 맞추기" },
    ],
    missions: [
      { id: "launch", text: "B를 첫 박에 출발시키기" },
      { id: "align", text: "조그로 두 킥을 한 박에 붙이기" },
      { id: "hold", text: "템포까지 맞춰 손을 떼고 20초 유지하기" },
      { id: "recover", text: "일부러 어긋낸 뒤 멈추지 않고 다시 붙이기" },
      { id: "ear-pass", text: "화면 없이 맞추기" },
    ],
  },
  rhythm: {
    title: "드럼 한 마디 만져 보기",
    levels: [],
    missions: [
      { id: "kick-only", text: "킥만 남기고 들어 보기" },
      { id: "clap-2-4", text: "클랩으로 2·4박 찾기" },
    ],
  },
  phrase: {
    title: "프레이즈 세어 보기",
    levels: [],
    missions: [
      { id: "phrase-visible", text: "숫자를 보며 새 프레이즈 맞히기" },
      { id: "phrase-hidden", text: "숫자를 숨기고 맞히기" },
    ],
  },
  mixer: {
    title: "페이더로 넘겨 보기",
    levels: [],
    missions: [
      { id: "fader-16bar", text: "페이더만으로 16마디 넘기기" },
    ],
  },
  bass: {
    title: "저음 교체해 보기",
    levels: [],
    missions: [
      { id: "bass-swap-clean", text: "저음이 겹치지 않게 교체하기" },
      { id: "eq-reset-12", text: "끝나고 EQ를 12시로 돌려놓기" },
    ],
  },
  signal: {
    title: "소리가 지나가는 길",
    levels: [],
    missions: [
      { id: "headphone-cue", text: "페이더를 내린 채 헤드폰으로만 듣기" },
      { id: "fix-two-faults", text: "고장 찾기에서 원인 두 개 찾아 고치기" },
    ],
  },
  keys: {
    title: "어울리는 키 찾기",
    levels: [],
    missions: [
      { id: "pick-8a-three", text: "8A와 어울리는 키 세 가지 고르기" },
      { id: "next-after-12a", text: "12A에서 다음 숫자 찾기" },
    ],
  },
  set: {
    title: "30분 셋 짜 보기",
    levels: [],
    missions: [
      { id: "fit-30min", text: "전체 길이를 28~32분으로 맞추기" },
      { id: "peak-after-mid", text: "가장 센 곡을 가운데보다 뒤에 두기" },
      { id: "try-opening", text: "오프닝용으로 바꿔 보기" },
    ],
  },
  tempo: {
    title: "템포 폭 계산하기",
    levels: [],
    missions: [
      { id: "tempo-128-6", text: "128 BPM ±6%의 폭 보기" },
    ],
  },
  loop: {
    title: "루프로 늘릴 길이 계산하기",
    levels: [],
    missions: [
      { id: "loop-8beat-16bar", text: "8박 루프로 16마디 늘리기" },
    ],
  },
  ear: {
    title: "소리 크기와 시간 보기",
    levels: [],
    missions: [],
  },
};

export function isPracticeMission(row: PracticeMission) {
  if (!row || !Number.isSafeInteger(row.at) || row.at < 0) return false;
  const { toolId, missionId } = row;
  return typeof toolId === "string" && Object.hasOwn(PRACTICE_TOOLS, toolId)
    && PRACTICE_TOOLS[toolId].missions.some((mission) => mission.id === missionId);
}

export function isPracticeResult(row: PracticeEntry) {
  if (!row || !row.id || parseCreationOperationId(row.id) !== row.id || !Number.isSafeInteger(row.at) || row.at <= 0
    || typeof row.toolId !== "string" || !Object.hasOwn(PRACTICE_TOOLS, row.toolId)
    || !PRACTICE_TOOLS[row.toolId].levels.some(({ id }) => id === row.level)
    || typeof row.passed !== "boolean" || !Number.isFinite(row.seconds) || row.seconds < 0 || row.seconds > 86400
    || !row.detail || typeof row.detail !== "object" || Object.getPrototypeOf(row.detail) !== Object.prototype) return false;
  const fields = Object.entries(row.detail);
  return fields.length <= 8 && fields.every(([key, value]) =>
    /^[a-zA-Z]{1,40}$/u.test(key) && Number.isFinite(value) && Math.abs(value) <= 1_000_000);
}

export const RECENT_LIMIT = 30;
