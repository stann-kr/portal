import type { GuideTool } from "../types";
import { MixerTool } from "./MixerTool";

export const mixerTool: GuideTool = {
  id: "mixer",
  title: "두 곡 넘겨 보기",
  missions: [
    { id: "fader-16bar", text: "페이더만으로 16마디 넘기기" },
    { id: "bass-swap-clean", text: "저음이 겹치지 않게 교체하기" },
    { id: "eq-reset-12", text: "끝나고 EQ를 12시로 돌려놓기" },
  ],
  Component: MixerTool,
};
