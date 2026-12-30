import type { GuideTool } from "../types";
import { levels, missions } from "./practice";
import { DeckView } from "./DeckView";

export const cdj: GuideTool = {
  id: "cdj",
  title: "CDJ 직접 만져 보기",
  ownsMissionList: true,
  levels,
  missions,
  Component: DeckView,
};
