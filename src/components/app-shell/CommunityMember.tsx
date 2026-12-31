"use client";

import { createContext, useContext } from "react";

/** 메뉴와 기기 저장 항목을 고르는 표시용 값. 서버는 매 요청마다 계정 상태를 다시 확인한다. */
export const CommunityMember = createContext(false);
export function useCommunityMember() {
  return useContext(CommunityMember);
}
