import { classifyKeyPair, type CamelotKey, type KeyRelationKind } from "../keys/model";

export type SetRole = "opening" | "peak";

export type SetTrack = {
  id: string;
  title: string;
  bpm: number | null;
  key: CamelotKey | null;
  energy: 1 | 2 | 3 | 4 | 5;
  isExample: boolean;
};

export const EXAMPLE_TRACKS: readonly SetTrack[] = [
  { id: "ex-1", title: "예시 01 · 깊은 패드 인트로", bpm: 122, key: "8A", energy: 1, isExample: true },
  { id: "ex-2", title: "예시 02 · 여백 있는 웜업 그루브", bpm: 124, key: "8A", energy: 2, isExample: true },
  { id: "ex-3", title: "예시 03 · 딥 하우스 롤러", bpm: 125, key: "9A", energy: 2, isExample: true },
  { id: "ex-4", title: "예시 04 · 리듬이 붙는 중반 트랙", bpm: 126, key: "9A", energy: 3, isExample: true },
  { id: "ex-5", title: "예시 05 · 밝아지는 코드 루프", bpm: 127, key: "9B", energy: 3, isExample: true },
  { id: "ex-6", title: "예시 06 · 단단한 킥 드라이브", bpm: 128, key: "10A", energy: 4, isExample: true },
  { id: "ex-7", title: "예시 07 · 밀어붙이는 정점 툴", bpm: 130, key: "10A", energy: 5, isExample: true },
  { id: "ex-8", title: "예시 08 · 하이 에너지 피크 트랙", bpm: 131, key: "11A", energy: 5, isExample: true },
  { id: "ex-9", title: "예시 09 · 숨을 돌리는 아웃트로", bpm: 126, key: "8B", energy: 2, isExample: true },
] as const;

export const INITIAL_SET_IDS: readonly string[] = ["ex-1", "ex-4", "ex-7", "ex-3", "ex-6"];

export function createInitialTracks(): SetTrack[] {
  return INITIAL_SET_IDS.map((id) => EXAMPLE_TRACKS.find((track) => track.id === id))
    .filter((track): track is SetTrack => Boolean(track))
    .map((track) => ({ ...track }));
}

/** 곡마다 5분, 전환마다 1분 겹침 기준 전체 길이(분). */
export function calcSetDuration(trackCount: number): number {
  if (trackCount <= 0) return 0;
  return trackCount * 5 - (trackCount - 1);
}

export function reorderTracks<T>(items: readonly T[], fromIndex: number, toIndex: number): T[] {
  if (
    fromIndex < 0 ||
    toIndex < 0 ||
    fromIndex >= items.length ||
    toIndex >= items.length ||
    fromIndex === toIndex
  ) {
    return [...items];
  }
  const next = [...items];
  const [moved] = next.splice(fromIndex, 1);
  next.splice(toIndex, 0, moved);
  return next;
}

export type TransitionRelation = {
  fromKey: CamelotKey;
  toKey: CamelotKey;
  kind: KeyRelationKind;
  label: string;
};

export function describeTransition(fromKey: CamelotKey, toKey: CamelotKey): TransitionRelation {
  const kind = classifyKeyPair(fromKey, toKey);
  const labelMap: Record<KeyRelationKind, string> = {
    same: "같은 키",
    minus1: "숫자 −1",
    plus1: "숫자 +1",
    relative: "A↔B 전환",
    boost: "+2 실험용",
    other: "헤드폰 확인",
  };
  return { fromKey, toKey, kind, label: labelMap[kind] };
}

export type SetEvaluation = {
  durationMinutes: number;
  inTargetDuration: boolean;
  maxEnergy: number;
  firstPeakIndex: number;
  peakAfterMidpoint: boolean;
  transitions: (TransitionRelation | null)[];
  comparablePairs: number;
  harmonicMatches: number;
  advice: string;
};

export function evaluateSet(tracks: readonly SetTrack[], role: SetRole): SetEvaluation {
  const durationMinutes = calcSetDuration(tracks.length);
  const inTargetDuration = durationMinutes >= 28 && durationMinutes <= 32;

  let maxEnergy = 0;
  let firstPeakIndex = -1;
  tracks.forEach((track, index) => {
    if (track.energy > maxEnergy) {
      maxEnergy = track.energy;
      firstPeakIndex = index;
    }
  });

  const midpoint = (tracks.length - 1) / 2;
  const peakAfterMidpoint = tracks.length >= 3 && firstPeakIndex > midpoint;

  const transitions: SetEvaluation["transitions"] = [];
  let harmonicMatches = 0;
  for (let index = 0; index < tracks.length - 1; index += 1) {
    const from = tracks[index].key;
    const to = tracks[index + 1].key;
    if (!from || !to) {
      transitions.push(null);
      continue;
    }
    const relation = describeTransition(from, to);
    transitions.push(relation);
    if (relation.kind !== "other" && relation.kind !== "boost") {
      harmonicMatches += 1;
    }
  }

  let advice: string;
  if (tracks.length === 0) {
    advice = "곡을 추가해 셋의 길이와 에너지 흐름을 확인합니다.";
  } else if (role === "opening") {
    const last = tracks[tracks.length - 1];
    if (maxEnergy >= 5) {
      advice = "오프닝은 정점용 곡(에너지 5)을 아껴 두고 다음 DJ가 더 올릴 수 있게 남깁니다.";
    } else if (last.energy >= 4) {
      advice = "오프닝 마지막 곡의 에너지가 높습니다. 다음 DJ가 이어받기 좋은 곡으로 마무리합니다.";
    } else {
      advice = "낮은 에너지로 시작해 다음 DJ의 자리를 남겨 둔 오프닝 흐름입니다.";
    }
  } else {
    const allHigh = tracks.length >= 3 && tracks.every((track) => track.energy >= 4);
    if (allHigh) {
      advice = "센 곡만 이어 틀면 금방 지칩니다. 올렸다가 내려 주는 굴곡을 넣습니다.";
    } else if (!peakAfterMidpoint) {
      advice = "정점을 너무 일찍 썼습니다. 가장 센 곡은 셋의 가운데보다 뒤에 둡니다.";
    } else {
      advice = "가장 센 곡이 가운데보다 뒤에 놓여 흐름이 살아나는 정점 셋입니다.";
    }
  }

  return {
    durationMinutes,
    inTargetDuration,
    maxEnergy,
    firstPeakIndex,
    peakAfterMidpoint,
    transitions,
    comparablePairs: transitions.filter(Boolean).length,
    harmonicMatches,
    advice,
  };
}

export const SET_STORAGE_KEY = "stann-guide-tool-set-v1";

export type SavedSetPayload = {
  role: SetRole;
  tracks: SetTrack[];
};

export function loadSavedSet(): SavedSetPayload | null {
  try {
    if (typeof window === "undefined" || !window.localStorage) return null;
    const raw = window.localStorage.getItem(SET_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<SavedSetPayload>;
    if ((parsed.role !== "opening" && parsed.role !== "peak") || !Array.isArray(parsed.tracks)) {
      return null;
    }
    const tracks: SetTrack[] = [];
    for (const item of parsed.tracks) {
      if (
        item &&
        typeof item.id === "string" &&
        typeof item.title === "string" &&
        (item.bpm === null || typeof item.bpm === "number") &&
        (item.key === null || typeof item.key === "string") &&
        typeof item.energy === "number" &&
        item.energy >= 1 &&
        item.energy <= 5
      ) {
        // 이전 버전은 직접 추가한 모든 곡에 이 두 값을 자동으로 넣었다.
        const placeholder = !item.isExample && item.bpm === 126 && item.key === "8A";
        tracks.push({
          id: item.id,
          title: item.title,
          bpm: placeholder ? null : item.bpm,
          key: placeholder ? null : item.key,
          energy: Math.round(item.energy) as 1 | 2 | 3 | 4 | 5,
          isExample: Boolean(item.isExample),
        });
      }
    }
    return { role: parsed.role, tracks };
  } catch {
    return null;
  }
}

export function saveSet(payload: SavedSetPayload): boolean {
  try {
    if (typeof window === "undefined" || !window.localStorage) return false;
    window.localStorage.setItem(SET_STORAGE_KEY, JSON.stringify(payload));
    return true;
  } catch {
    return false;
  }
}
