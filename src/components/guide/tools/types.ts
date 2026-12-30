import type { ComponentType } from "react";

/**
 * 가이드의 "직접 해 보기" 도구. 도구는 본문과 떨어진 client component 하나이고, 글·권한·저장은 모른다.
 * 같은 도구를 레슨 보기와 문서 보기가 함께 쓴다.
 */
export type GuideToolProps = {
  /** 과제 하나를 해냈을 때 부른다. id는 도구 안에서 바뀌지 않는 이름이다. 같은 id를 여러 번 불러도 된다. */
  onMission?: (missionId: string) => void;
  onExplain?: (missionId: string, source: HTMLElement) => void;
  explainable?: readonly string[];
  /** 기기·사용자별 저장을 허용할 때만 준다. */
  storageKey?: string;
  /** 이미 해낸 과제(다시 열었을 때 표시용). */
  completed?: readonly string[];
  /** 한 판이 끝났을 때 부른다. 저장과 누가 보는지는 도구가 모른다. */
  onResult?: (result: PracticeResult) => void;
  /** 이 도구에서 남긴 결과. 최신이 앞이다. 저장을 못 하는 화면에서는 비어 있다. */
  results?: readonly SavedPracticeResult[];
  /** 화면이 여럿인 도구에서 먼저 열 화면. */
  initial?: string;
};

/** 연습 한 판의 결과. 화면 문장이 아니라 값만 담는다(문장은 도구가 값으로 만든다). */
export type PracticeResult = {
  /** 도구 안에서 바뀌지 않는 단계 이름(소문자·숫자·하이픈). */
  level: string;
  passed: boolean;
  /** 시작부터 끝까지 걸린 초. */
  seconds: number;
  /** 그 단계의 세부 값(예: driftPct, tempoGapPct). 이름은 영문, 값은 숫자. 8개까지. */
  detail: Readonly<Record<string, number>>;
};
export type SavedPracticeResult = PracticeResult & { /** 끝난 시각(ms). */ at: number };

export type GuideToolMission = { id: string; text: string };

export type GuideTool = {
  id: string;
  title: string;
  missions: readonly GuideToolMission[];
  ownsMissionList?: true;
  /** 결과를 남기는 단계. 쉬운 것부터이며 선생님 화면도 이 이름과 순서를 쓴다. */
  levels?: readonly { id: string; title: string }[];
  Component: ComponentType<GuideToolProps>;
  initial?: string;
};
