import type { GuideTool } from "../types";
import { NumbersTool } from "./NumbersTool";

export const numbersTool: GuideTool = {
  id: "numbers",
  title: "숫자로 확인하기",
  missions: [
    { id: "tempo-128-6", text: "128 BPM ±6%의 폭 보기" },
    { id: "loop-8beat-16bar", text: "8박 루프로 16마디 늘리기" },
  ],
  Component: NumbersTool,
};
