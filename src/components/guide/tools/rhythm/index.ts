import type { GuideTool } from "../types";
import { RhythmTool } from "./RhythmTool";

export const rhythmTool: GuideTool = {
  id: "rhythm",
  title: "박과 프레이즈 듣기",
  missions: [
    { id: "kick-only", text: "킥만 남기고 들어 보기" },
    { id: "clap-2-4", text: "클랩으로 2·4박 찾기" },
    { id: "phrase-visible", text: "숫자를 보며 새 프레이즈 맞히기" },
    { id: "phrase-hidden", text: "숫자를 숨기고 맞히기" },
  ],
  Component: RhythmTool,
};
