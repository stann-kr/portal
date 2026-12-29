import type { ComponentType } from "react";

/**
 * 가이드의 "직접 해 보기" 도구. 도구는 본문과 떨어진 client component 하나이고, 글·권한·저장은 모른다.
 * 같은 도구를 레슨 보기와 문서 보기가 함께 쓴다.
 */
export type GuideToolProps = {
  /** 과제 하나를 해냈을 때 부른다. id는 도구 안에서 바뀌지 않는 이름이다. 같은 id를 여러 번 불러도 된다. */
  onMission?: (missionId: string) => void;
  /** 이미 해낸 과제(다시 열었을 때 표시용). */
  completed?: readonly string[];
  /** 화면이 여럿인 도구에서 먼저 열 화면. */
  initial?: string;
};

export type GuideToolMission = { id: string; text: string };

export type GuideTool = {
  id: string;
  title: string;
  missions: readonly GuideToolMission[];
  Component: ComponentType<GuideToolProps>;
  initial?: string;
};
