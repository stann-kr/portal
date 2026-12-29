import type { GuideTool } from "../types";
import { KeysTool } from "./KeysTool";

export const keysTool: GuideTool = {
  id: "keys",
  title: "어울리는 키 찾기",
  missions: [
    { id: "pick-8a-three", text: "8A와 어울리는 키 세 가지 고르기" },
    { id: "next-after-12a", text: "12A에서 다음 숫자 찾기" },
  ],
  Component: KeysTool,
};
