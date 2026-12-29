import type { GuideTool } from "./types";

/** 같은 도구를 다른 화면에서 시작한다. 과제는 그 화면에서 할 수 있는 것만 남긴다. */
function startAt(tool: GuideTool, id: string, initial: string, title: string, missionIds: readonly string[]): GuideTool {
  return { ...tool, id, initial, title, missions: tool.missions.filter((mission) => missionIds.includes(mission.id)) };
}

/** 본문의 `#tool-<id>` 링크가 가리킬 수 있는 도구. 화면에 나올 때만 내려받는다. */
export const GUIDE_TOOLS: Readonly<Record<string, () => Promise<GuideTool>>> = {
  cdj: () => import("./cdj").then((module) => module.cdj),
  beatmatch: () => import("./beatmatch").then((module) => module.beatmatch),
  rhythm: () => import("./rhythm").then(({ rhythmTool }) => startAt(rhythmTool, "rhythm", "pattern", "드럼 한 마디 만져 보기", ["kick-only", "clap-2-4"])),
  phrase: () => import("./rhythm").then(({ rhythmTool }) => startAt(rhythmTool, "phrase", "structure", "프레이즈 세어 보기", ["phrase-visible", "phrase-hidden"])),
  mixer: () => import("./mixer").then(({ mixerTool }) => startAt(mixerTool, "mixer", "fader", "페이더로 넘겨 보기", ["fader-16bar"])),
  bass: () => import("./mixer").then(({ mixerTool }) => startAt(mixerTool, "bass", "eq-swap", "저음 교체해 보기", ["bass-swap-clean", "eq-reset-12"])),
  signal: () => import("./signal").then((module) => module.signalTool),
  keys: () => import("./keys").then((module) => module.keysTool),
  set: () => import("./set").then((module) => module.setTool),
  tempo: () => import("./numbers").then(({ numbersTool }) => startAt(numbersTool, "tempo", "tempo", "템포 폭 계산하기", ["tempo-128-6"])),
  loop: () => import("./numbers").then(({ numbersTool }) => startAt(numbersTool, "loop", "loop", "루프로 늘릴 길이 계산하기", ["loop-8beat-16bar"])),
  ear: () => import("./numbers").then(({ numbersTool }) => startAt(numbersTool, "ear", "sound", "소리 크기와 시간 보기", [])),
};
