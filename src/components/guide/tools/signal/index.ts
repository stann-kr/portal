import type { GuideTool } from "../types";
import { SignalTool } from "./SignalTool";

export const signalTool: GuideTool = {
  id: "signal",
  title: "소리가 지나가는 길",
  missions: [
    { id: "headphone-cue", text: "페이더를 내린 채 헤드폰으로만 듣기" },
    { id: "fix-two-faults", text: "고장 찾기에서 원인 두 개 찾아 고치기" },
  ],
  Component: SignalTool,
};
