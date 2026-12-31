"use client";

import { Children, createContext, useContext, useEffect, useState, type ReactNode } from "react";
import { useTabLocation } from "@/components/app-shell/tabs/tab-location";
import { useStudentView } from "@/components/student-view/StudentViewContext";
import { LEDGER_ADD_ROW_CLASS } from "@/components/student-portal/today/HomeSection";
import { usePhoneViewport } from "@/lib/hooks/usePhoneViewport";

class Position {
  top = 0;
  counts = new Map<string, number>();
  expanded = new Map<string, boolean>();
  collapsedDates = new Set<string>();

  rememberTracks(expanded: Map<string, boolean>, collapsedDates: Set<string>) {
    this.expanded = expanded;
    this.collapsedDates = collapsedDates;
  }
}

// 같은 작업 탭에서 메뉴로 다른 화면을 열면 본문이 교체된다. 입력 내용은 담지 않고
// 이번 문서 안에서만 최근에 본 목록의 펼침과 위치를 기억한다.
const positions = new Map<string, Position>();
const PositionContext = createContext<Position | null>(null);

export function MobileDiggingPosition({ scope, children }: { scope: string; children: ReactNode }) {
  const tab = useTabLocation();
  const view = useStudentView();
  const mobile = usePhoneViewport();
  const key = JSON.stringify([tab?.tabId, scope]);
  const [position] = useState<Position>(() => (!view && typeof window !== "undefined" ? positions.get(key) : null)
    ?? new Position());
  const active = !view && mobile && (!tab || tab.active && !tab.split);
  const hash = tab?.href.split("#")[1];
  useEffect(() => {
    if (!active) return;
    positions.delete(key);
    positions.set(key, position);
    if (positions.size > 24) positions.delete(positions.keys().next().value!);
    // 셸의 새 화면 초기화 뒤 복원한다. 알림의 특정 날짜 이동은 항상 우선한다.
    const capture = () => { position.top = window.scrollY; };
    const frame = requestAnimationFrame(() => {
      if (position.top && !hash && !window.location.hash) window.scrollTo(0, position.top);
      window.addEventListener("scroll", capture, { passive: true });
    });
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener("scroll", capture);
    };
  }, [active, hash, key, position]);
  return <PositionContext.Provider value={view ? null : position}>{children}</PositionContext.Provider>;
}

export function useTrackExpansion() {
  const position = useContext(PositionContext);
  const mobile = usePhoneViewport();
  const [expanded, setExpanded] = useState(() => position?.expanded ?? new Map<string, boolean>());
  const [collapsedDates, setCollapsedDates] = useState(() => position?.collapsedDates ?? new Set<string>());
  useEffect(() => {
    if (mobile) position?.rememberTracks(expanded, collapsedDates);
  }, [mobile, position, expanded, collapsedDates]);
  return { expanded, setExpanded, collapsedDates, setCollapsedDates };
}

export function useMobileDiggingList(total: number, list: "tracks" | "feedback" | "waiting" | "done", minimum = 0) {
  const mobile = usePhoneViewport();
  const position = useContext(PositionContext);
  const step = list === "tracks" ? 20 : 10;
  const [count, setCount] = useState(() => position?.counts.get(list) ?? step);
  const limit = mobile ? Math.max(count, minimum) : total;
  const showMore = () => {
    position?.counts.set(list, limit + step);
    setCount(limit + step);
  };
  const more = limit < total ? (
    <button type="button" className={LEDGER_ADD_ROW_CLASS} onClick={showMore}>
      {Math.min(step, total - limit)}{list === "tracks" ? "곡" : "건"} 더 보기 · 남은 {total - limit}
    </button>
  ) : null;
  return { mobile, limit, more };
}

export function MobileDiggingDays({ children, next }: { children: ReactNode; next?: ReactNode }) {
  const rows = Children.toArray(children);
  const { limit, more } = useMobileDiggingList(rows.length, next ? "done" : "waiting");
  return <><ul>{rows.slice(0, limit)}</ul>{more ?? next}</>;
}
