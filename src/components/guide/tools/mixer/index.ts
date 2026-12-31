import { mixerMissions } from "./logic";
import type { GuideTool } from "../types";
import { MixerTool } from "./MixerTool";

export const mixerTool: GuideTool = {
  id: "mixer",
  title: "두 곡 넘겨 보기",
  ownsMissionList: true,
  missions: mixerMissions,
  Component: MixerTool,
};
