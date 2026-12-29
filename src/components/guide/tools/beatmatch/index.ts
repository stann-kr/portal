import type { GuideTool } from "../types";
import { Beatmatch } from "./Beatmatch";

export const beatmatch: GuideTool = {
  id: "beatmatch",
  title: "귀로 박 맞추기",
  missions: [
    { id: "align", text: "조그로 두 킥을 한 박에 붙이기" },
    { id: "hold", text: "템포까지 맞춰 손을 떼고 20초 유지하기" },
    { id: "recover", text: "일부러 어긋낸 뒤 멈추지 않고 다시 붙이기" },
  ],
  Component: Beatmatch,
};
