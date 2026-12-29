import type { GuideTool } from "../types";
import { SetTool } from "./SetTool";

export const setTool: GuideTool = {
  id: "set",
  title: "30분 셋 짜 보기",
  missions: [
    { id: "fit-30min", text: "전체 길이를 28~32분으로 맞추기" },
    { id: "peak-after-mid", text: "가장 센 곡을 가운데보다 뒤에 두기" },
    { id: "try-opening", text: "오프닝용으로 바꿔 보기" },
  ],
  Component: SetTool,
};
