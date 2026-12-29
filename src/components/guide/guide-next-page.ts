import { createContext } from "react";

/** 목차에서 지금 쪽 다음에 오는 쪽(레슨의 마지막 단계에서 이어 간다). */
export const GuideNextPageContext = createContext<{ id: string; title: string } | null>(null);
