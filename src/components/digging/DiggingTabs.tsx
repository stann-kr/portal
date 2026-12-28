"use client";

/**
 * @file src/components/digging/DiggingTabs.tsx
 * @description 디깅 화면의 트랙 | 아티스트 | 레이블 탭. 학생 본인, 관리자 학생 상세, 수강 종료 기록이 함께 쓴다.
 * 받은 데이터 안에서만 바꾸므로 서버 왕복 없이 바로 바뀌고, 주소의 `?dig=`만 고쳐 남긴다(`?tab=`은 학생 상세의 상위 탭).
 * 세 칸은 계속 그려 두고 숨겨, 쓰던 입력·저장 중 상태·보드 필터가 남는다.
 */
import { useCallback, useState, type ReactNode } from "react";
import { useTabLocation, useTabSearchParams } from "@/components/app-shell/tabs/tab-location";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import type { DiggingName } from "@/lib/actions/digging-names";
import { NAME_KIND } from "@/lib/digging-names";
import { NameSection, useDiggingNames } from "./NameSection";
import { UnsavedMarkContext } from "./unsaved-mark";

const TABS = ["track", "artist", "label"] as const;
type DiggingTab = (typeof TABS)[number];
const LABEL: Record<DiggingTab, string> = { track: "트랙", ...NAME_KIND };
export const DIGGING_PANEL = "mt-0 flex flex-col gap-5 md:gap-7 data-[state=inactive]:hidden";

const parseTab = (value: string | null | undefined): DiggingTab => (value === "artist" || value === "label" ? value : "track");

export function DiggingTabs({ studentId, initialNames, trackCount, topBar, children }: {
  /** 수강 종료 기록에는 주지 않아 아티스트·레이블을 읽기만 한다. */
  studentId?: string;
  initialNames: DiggingName[];
  trackCount: number;
  /** 학생 본인 화면만 넘긴다. 좁은 화면 위쪽 막대 +가 지금 탭의 추가를 연다. */
  topBar?: { back?: { href: string; label: string } };
  /** 트랙 탭의 내용. 함수는 client 화면만 넘길 수 있고, 이 탭이 보이는지 받는다. */
  children: ReactNode | ((active: boolean) => ReactNode);
}) {
  const names = useDiggingNames(studentId, initialNames);
  const location = useTabLocation();
  const param = useTabSearchParams()?.get("dig") ?? null;
  const [view, setView] = useState(() => ({ param, tab: parseTab(param) }));
  if (view.param !== param) setView({ param, tab: parseTab(param) });
  const [marks, setMarks] = useState<Record<DiggingTab, string[]>>({ track: [], artist: [], label: [] });
  const markOf = useCallback((tab: DiggingTab) => (id: string, unsaved: boolean) => {
    setMarks((current) => ({ ...current, [tab]: unsaved ? [...current[tab], id] : current[tab].filter((entry) => entry !== id) }));
  }, []);
  const [markers] = useState(() => ({ track: markOf("track"), artist: markOf("artist"), label: markOf("label") }));

  function select(value: string) {
    const tab = parseTab(value);
    setView((current) => ({ ...current, tab }));
    const url = new URL(location?.href ?? window.location.href, window.location.origin);
    if (tab === "track") url.searchParams.delete("dig");
    else url.searchParams.set("dig", tab);
    const href = `${url.pathname}${url.search}${url.hash}`;
    // Next는 state가 null인 replaceState를 받아 주소만 맞춘다(화면을 다시 받지 않는다).
    if (location?.updateHref) location.updateHref(href, "replace");
    else window.history.replaceState(null, "", href);
  }

  const counts: Record<DiggingTab, number> = {
    track: trackCount,
    artist: names.items.filter((item) => item.kind === "artist").length,
    label: names.items.filter((item) => item.kind === "label").length,
  };

  return (
    <Tabs value={view.tab} onValueChange={select} className="flex flex-col gap-5 md:gap-7">
      <TabsList aria-label="디깅 종류" className="flex w-full md:inline-flex md:w-auto md:self-start">
        {TABS.map((tab) => (
          <TabsTrigger key={tab} value={tab}>
            {LABEL[tab]} <span className="font-mono text-xs tabular-nums">{counts[tab]}</span>
            {tab !== view.tab && marks[tab].length > 0 ? (
              <>
                <span aria-hidden="true" data-unsaved-mark="" className="size-1.5 shrink-0 bg-current" />
                <span className="sr-only">, 저장하지 않은 입력 있음</span>
              </>
            ) : null}
          </TabsTrigger>
        ))}
      </TabsList>
      {TABS.map((tab) => (
        <TabsContent key={tab} value={tab} forceMount hidden={tab !== view.tab} className={DIGGING_PANEL}>
          <UnsavedMarkContext.Provider value={markers[tab]}>
            {tab === "track"
              ? typeof children === "function" ? children(view.tab === "track") : children
              : <NameSection kind={tab} names={names} topBar={view.tab === tab ? topBar : undefined} />}
          </UnsavedMarkContext.Provider>
        </TabsContent>
      ))}
    </Tabs>
  );
}
