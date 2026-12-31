import { signalMissions } from "./model";
import type { GuideTool } from "../types";
import { SignalTool } from "./SignalTool";

export const signalTool: GuideTool = {
  id: "signal",
  title: "소리가 지나가는 길",
  ownsMissionList: true,
  missions: signalMissions,
  Component: SignalTool,
};
