import type { GuideTool } from "../types";
import { DeckView } from "./DeckView";

export const cdj: GuideTool = {
  id: "cdj",
  title: "CDJ 직접 만져 보기",
  missions: [
    { id: "new-cue", text: "CUE가 깜박일 때 눌러 새 큐 잡기" },
    { id: "continue", text: "CUE를 누른 채 PLAY로 끌거나 P를 눌러 이어 재생하기" },
    { id: "bar", text: "큐를 정확히 한 마디 뒤로 옮기기" },
    { id: "break", text: "SEARCH를 누르거나 고정하고 조그로 브레이크 찾기" },
    { id: "screen-loop", text: "화면에서 박 수를 눌러 루프 걸기" },
    { id: "loop-exit", text: "RELOOP/EXIT로 루프 풀기" },
  ],
  Component: DeckView,
};
