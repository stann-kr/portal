/**
 * @file src/components/student-portal/StudentPortalClient.tsx
 * @description 학생 포탈 메인 오케스트레이터.
 * 구역(오늘 / 워크스페이스)은 공통 사이드바가 주소로 전환하고(커뮤니티는 /community),
 * PortalShell은 주소 기반 구역 상태만 관리한다.
 */
"use client";

import type { StudentHomeLessonGroup } from "@/lib/lesson-group-rules";
import type { StudentAssignmentSummary } from "@/lib/assignment-summary";
import type { AssignmentTaskItem } from "@/lib/actions/assignmentTasks";
import { useContext, useState, useCallback, useEffect, useMemo, useRef, type ReactNode } from "react";
import { StandaloneWorkHomeContext } from "@/components/app-shell/tabs/RouteEntry";
import { TabSection, useTabLocation, useTabRefresh } from "@/components/app-shell/tabs/tab-location";
import {
  upsertUnifiedItem,
  upsertUnifiedItems,
  getUnifiedItemKey,
  type UnifiedItem,
} from "@/lib/utils/unifiedItemUtils";
import { usePathname, useSearchParams } from "next/navigation";
import { resolveMobileTopBar } from "@/components/app-shell/navigation";
import { syncAndGetExternalItems } from "@/lib/actions/calendarSync";
import { Button } from "@/components/ui/button";
import { getMyCalendarPage } from "@/lib/actions/unifiedItems";
import { overlapsItemsWindow, resolveUnifiedItemsQuery, type UnifiedItemsWindow } from "@/lib/unified-items-query";
import { tagStudentGroupLessons } from "@/lib/group-lesson-items";
import { PortalShell } from "@/components/ui/portal-shell";

// ── 섹션 컴포넌트
import { CalendarSection } from "./CalendarSection";
import { TodaySection } from "./TodaySection";
import type { StudentPushNotice } from "@/lib/actions/pushNotices";
import type { MentionInboxItem } from "@/lib/mention-records";
import type { HomeSurvey } from "@/lib/student-today";
import type { StudentHomeArrival } from "@/lib/student-home-arrivals";
import type { ExternalCalendarConnectionSummary } from "@/lib/external-calendar";
import { resolvePortalLocation, type PortalLocation, type PortalSection, type StudentDeepLink } from "@/lib/portal-location";

// ── 타입 ──────────────────────────────────────────────

type Section = PortalSection<"student">;

type Post = {
  id: string;
  title: string;
  isPinned: boolean;
  createdAt: Date | null;
};

type CurriculumModule = {
  id: string;
  weekNum: number;
  title: string;
  description: string | null;
  isCompleted: boolean;
};


export interface StudentPortalClientProps {
  initialLocation?: PortalLocation<"student">;
  /** 서버가 이 학생의 과제·항목과 대조한 딥링크(?task=, ?date=&item=). */
  deepLink?: StudentDeepLink;
  announcements: Post[];
  unifiedItems: UnifiedItem[];
  calendarTruncated?: boolean;
  curriculumModules: CurriculumModule[];
  assignments: StudentAssignmentSummary[];
  /** 관리자가 낸 받은 과제(정기 과제 회차 포함) */
  assignmentTasks?: AssignmentTaskItem[];
  studentId: string;
  displayName: string;
  spaceLabel: string;
  externalCalendarConnection: ExternalCalendarConnectionSummary;
  /** 그룹레슨 묶음(이름·함께하는 학생·같은 시각 레슨). 그룹이 없으면 null. */
  lessonGroup?: StudentHomeLessonGroup | null;
  /** 아직 확인하지 않은 Stann의 알림(홈 맨 위 카드). */
  pushNotices?: StudentPushNotice[];
  /** 휴대폰 알림을 눌러 연 알림 id(?notice=). */
  openedNoticeId?: string | null;
  /** 아직 확인하지 않은, 나를 부른 커뮤니티 멘션(홈 맨 위 카드). */
  mentions?: MentionInboxItem[];
  /** 최근 도착한 피드백(과제·디깅)·답변. 홈 "오늘 할 것"에 섞는다. */
  homeArrivals?: StudentHomeArrival[] | null;
  homeSurveys?: HomeSurvey[] | null;
  referenceTime: Date;
}

// ── 구역 정의 ──────────────────────────────────────────

/** 사이드바가 이동을 맡고, 여기서는 주소로 열 수 있는 구역만 정한다. */
const SECTIONS: readonly { id: Section }[] = [
  { id: "today" },
  { id: "workspace" },
];

/** 마지막으로 연 구역을 기억하는 localStorage 키 */
const SECTION_STORAGE_KEY = "studentPortal:section";
/** 창 복귀 시 외부 캘린더 재동기화 최소 간격(서버 조회 동기화 throttle과 같다). */
const EXTERNAL_RESYNC_MIN_INTERVAL_MS = 60_000;

const SECTION_ALIASES: Readonly<Record<string, Section>> = {
  announcements: "today",
  calendar: "workspace",
};

// ── 컴포넌트 ─────────────────────────────────────────

/** 한 번 연 구역은 감춰만 둔다. 걷은 알림·언급·도착 항목이 다른 구역에 다녀와도 다시 나오지 않는다. */
function KeptSection({ shown, children }: { shown: boolean; children: ReactNode }) {
  const [opened, setOpened] = useState(shown);
  if (shown && !opened) setOpened(true);
  if (!opened) return null;
  return <div hidden={!shown} className={shown ? "contents" : undefined}><TabSection shown={shown}>{children}</TabSection></div>;
}

export function StudentPortalClient({
  initialLocation,
  deepLink,
  announcements,
  unifiedItems: initialUnifiedItems,
  calendarTruncated = false,
  curriculumModules,
  assignments,
  assignmentTasks = [],
  studentId,
  displayName,
  spaceLabel,
  externalCalendarConnection,
  lessonGroup = null,
  pushNotices = [],
  openedNoticeId = null,
  mentions = [],
  homeArrivals = [],
  homeSurveys = [],
  referenceTime,
}: StudentPortalClientProps) {
  const tab = useTabLocation();
  const standaloneHome = useContext(StandaloneWorkHomeContext);
  // 작업 탭에서는 기기에 남은 구역이나 지금 브라우저 주소가 아니라 이 탭의 주소가 구역을 정한다.
  const work = Boolean(tab) || standaloneHome;
  const tabActive = tab?.active ?? true;
  const tabVisible = tab?.visible ?? tabActive;
  // 탭 주소에서 빠진 대상(날짜·구역을 옮김)은 처음 링크의 값으로 다시 열지 않는다.
  const tabQuery = tab ? new URLSearchParams(tab.href.split("#", 1)[0]?.split("?")[1]) : null;
  const linked = <T,>(key: string, value: T | null | undefined) => tabQuery && !tabQuery.has(key) ? null : value ?? null;
  const tabSection = tabQuery ? resolvePortalLocation("student", { section: tabQuery.get("section") ?? undefined }).section
    : standaloneHome ? "today" : undefined;
  // 화면 안에서 홈이나 과제로 옮긴 동안에는 감춰 둔 캘린더의 기간도 읽지 않는다.
  const calendarVisible = tabVisible && (tabSection === undefined || (tabSection === "workspace" &&
    !["assignments", "curriculum"].includes(tabQuery?.get("view") ?? "")));
  const [createdItems, setCreatedItems] = useState<UnifiedItem[]>([]);
  const [externalItems, setExternalItems] = useState<UnifiedItem[]>([]);
  const [removedKeys, setRemovedKeys] = useState<ReadonlySet<string>>(() => new Set());
  const [externalLimited, setExternalLimited] = useState(false);
  const [externalFailed, setExternalFailed] = useState(false);
  const [visible, setVisible] = useState<UnifiedItemsWindow | null>(null);
  const [result, setResult] = useState<{
    range: UnifiedItemsWindow; items: UnifiedItem[]; internal: boolean; external: boolean; failed: boolean;
  } | null>(null);
  // 기본 범위 밖에서 저장한 항목도 서버가 확인한 뒤에는 다음 갱신의 이동·삭제를 따라야 한다.
  const confirmedPage = result?.internal ? result.items : null;
  const serverItemKeys = useMemo(() => new Set([...initialUnifiedItems, ...(confirmedPage ?? [])].map(getUnifiedItemKey)),
    [initialUnifiedItems, confirmedPage]);
  const [rangeRevision, setRangeRevision] = useState(0);
  const showRange = useCallback((start: Date, end: Date) => {
    setVisible((prev) => prev && +prev.start === +start && +prev.end === +end ? prev : { start, end });
  }, []);
  const base = useMemo(() => resolveUnifiedItemsQuery(undefined, referenceTime), [referenceTime]);
  const outside = visible !== null && (visible.start < base.start || visible.end > base.end);
  const readInternal = outside || calendarTruncated;
  const readExternal = outside || externalLimited || externalFailed;
  const requested = readInternal || readExternal ? visible : null;

  useEffect(() => {
    // 가려진 탭은 기간을 읽지 않고, 다시 보일 때 이어 읽는다.
    if (!requested || !calendarVisible) return;
    let cancelled = false;
    const query = { start: requested.start.toISOString(), end: requested.end.toISOString() };
    const read = async () => {
      let moreInternal = readInternal;
      let moreExternal = readExternal;
      let merged: UnifiedItem[] = [];
      let failed = false;
      for (let page = 0; moreInternal || moreExternal; page++) {
        const [internal, external] = await Promise.all([
          moreInternal ? getMyCalendarPage(query.start, query.end, page) : null,
          moreExternal ? syncAndGetExternalItems({ query, page }) : null,
        ]);
        if (cancelled) return;
        if (internal) merged = upsertUnifiedItems(merged, internal.items);
        if (external) merged = upsertUnifiedItems(merged, external.items);
        moreInternal = Boolean(internal?.truncated);
        moreExternal = Boolean(external?.truncated);
        failed ||= Boolean(external?.failed);
        if (page >= 100 && (moreExternal || moreInternal)) {
          failed = true;
          break;
        }
      }
      setResult((prev) => {
        const remaining = failed && prev?.range === requested
          ? prev.items.filter((item) => item.source.kind !== "PORTAL" || moreInternal)
          : [];
        return {
          range: requested, items: upsertUnifiedItems(remaining, merged),
          internal: readInternal && !moreInternal, external: readExternal && !failed, failed,
        };
      });
    };
    void read().catch(() => {
      if (!cancelled) setResult((prev) => prev?.range === requested ? { ...prev, failed: true }
        : { range: requested, items: [], internal: false, external: false, failed: true });
    });
    return () => { cancelled = true; };
  }, [requested, readInternal, readExternal, initialUnifiedItems, externalItems, rangeRevision, calendarVisible]);

  const items = useMemo(() => {
    let list = upsertUnifiedItems(initialUnifiedItems, externalItems);
    if (result && result.range === requested) {
      list = list.filter((item) => !(item.source.kind === "PORTAL" ? result.internal : result.external)
        || !overlapsItemsWindow(item, result.range));
      list = upsertUnifiedItems(list, tagStudentGroupLessons(result.items, lessonGroup));
    }
    return upsertUnifiedItems(list, createdItems).filter((item) => !removedKeys.has(getUnifiedItemKey(item)));
  }, [createdItems, externalItems, initialUnifiedItems, removedKeys, requested, result, lessonGroup]);

  // Retire confirmed additions so a later server deletion cannot resurrect them.
  // 서버 목록이 바뀐 렌더에서 바로 정리한다(이전 서버 목록과 비교).
  const [reconciledServerItemKeys, setReconciledServerItemKeys] = useState(serverItemKeys);
  if (reconciledServerItemKeys !== serverItemKeys) {
    setReconciledServerItemKeys(serverItemKeys);
    setCreatedItems((current) => {
      const remaining = current.filter((item) => !serverItemKeys.has(getUnifiedItemKey(item)));
      return remaining.length === current.length ? current : remaining;
    });
    // 서버 목록에서 사라진 삭제 항목은 더 숨길 필요가 없다.
    setRemovedKeys((current) => {
      if (current.size === 0) return current;
      const remaining = new Set([...current].filter((key) => serverItemKeys.has(key)));
      return remaining.size === current.size ? current : remaining;
    });
  }

  const addItem = useCallback((item: UnifiedItem) => {
    setCreatedItems((prev) => upsertUnifiedItem(prev, item));
    setRangeRevision((value) => value + 1);
  }, []);

  const removeItem = useCallback((item: UnifiedItem) => {
    const key = getUnifiedItemKey(item);
    setCreatedItems((prev) => prev.filter((candidate) => getUnifiedItemKey(candidate) !== key));
    setRemovedKeys((prev) => new Set(prev).add(key));
    setRangeRevision((value) => value + 1);
  }, []);

  // 내부 일정은 RSC에서 먼저 표시하고 외부 provider는 hydration 뒤 fail-soft로 병합한다.
  // iCal 연결이 끊기면 렌더 중 바로 외부 일정을 비우고, 아래 effect가 남은 동기화 항목을 다시 받는다.
  const [externalConnected, setExternalConnected] = useState(externalCalendarConnection.connected);
  if (externalConnected !== externalCalendarConnection.connected) {
    setExternalConnected(externalCalendarConnection.connected);
    if (!externalCalendarConnection.connected) {
      setExternalItems([]);
      setExternalFailed(false);
      setExternalLimited(false);
      setResult(null);
    }
  }

  // iCal 구독이 없어도 관리자가 Google·iCloud 캘린더를 매핑했을 수 있으므로 항상 부른다(설정이 없으면 바로 끝난다).
  // 동기화가 포탈 레슨·일정을 바꿨으면 서버 목록을 다시 받는다.
  const refresh = useTabRefresh();
  const refreshRef = useRef(refresh);
  useEffect(() => {
    refreshRef.current = refresh;
  }, [refresh]);
  const lastSyncAt = useRef(0);
  const syncedConnection = useRef<string | null>(null);
  // 창으로 돌아오면(focus·visible) 외부 변경을 다시 받는다. 서버 throttle(60초)에 맞춰 client도 60초에 한 번만 부른다.
  useEffect(() => {
    if (!tabActive) return;
    let cancelled = false;
    let inFlight = false;
    const run = () => {
      if (inFlight) return;
      inFlight = true;
      lastSyncAt.current = Date.now();
      void syncAndGetExternalItems({}).then((result) => {
        if (cancelled) return;
        setExternalFailed(Boolean(result.failed));
        setExternalLimited(Boolean(result.truncated));
        setExternalItems((prev) => result.failed ? upsertUnifiedItems(prev, result.items) : result.items);
        if (result.localChanged) refreshRef.current();
      }).catch(() => { if (!cancelled) setExternalFailed(true); }).finally(() => {
        inFlight = false;
      });
    };
    const onReturn = () => {
      if (document.visibilityState !== "visible") return;
      if (Date.now() - lastSyncAt.current < EXTERNAL_RESYNC_MIN_INTERVAL_MS) return;
      run();
    };
    // 다른 탭에서 돌아온 것도 창 복귀와 같은 간격을 지킨다. 연결이 바뀌면 바로 받는다.
    const connection = `${externalCalendarConnection.connected}:${externalCalendarConnection.provider}`;
    if (syncedConnection.current !== connection) {
      syncedConnection.current = connection;
      run();
    } else onReturn();
    window.addEventListener("focus", onReturn);
    document.addEventListener("visibilitychange", onReturn);
    return () => {
      cancelled = true;
      // 탭을 옮겨 버린 응답은 돌아왔을 때 다시 받는다.
      if (inFlight) syncedConnection.current = null;
      window.removeEventListener("focus", onReturn);
      document.removeEventListener("visibilitychange", onReturn);
    };
  }, [externalCalendarConnection.connected, externalCalendarConnection.provider, tabActive]);

  // 홈·캘린더·과제는 서버를 거치지 않고 주소만 바꿔 옮기므로 브라우저 탭 제목도 여기서 맞춘다.
  const pathname = usePathname();
  const search = useSearchParams()?.toString() ?? "";
  useEffect(() => {
    // 작업 탭의 제목은 셸이 활성 탭에 맞춘다.
    if (tab || pathname !== "/dashboard/student") return;
    document.title = `${resolveMobileTopBar("student", { pathname, searchParams: new URLSearchParams(search) }).title} | Portal - Stann`;
  }, [pathname, search, tab]);

  return (
    <PortalShell
      items={SECTIONS}
      initialItem={initialLocation?.section ?? "today"}
      currentItem={tabSection}
      storageKey={work ? undefined : SECTION_STORAGE_KEY}
      storageAliases={SECTION_ALIASES}
      urlParamKey={work ? undefined : "section"}
      ariaLabel="학생 포탈"
    >
      {(activeSection) => (
        <>
          <KeptSection shown={activeSection === "today"}>
            <TodaySection
              announcements={announcements}
              limited={calendarTruncated || externalLimited || externalFailed}
              unifiedItems={items}
              displayName={displayName}
              referenceTime={referenceTime}
              pushOwnerId={studentId}
              lessonGroup={lessonGroup}
              pushNotices={pushNotices}
              openedNoticeId={openedNoticeId}
              mentions={mentions}
              arrivals={homeArrivals}
              surveys={homeSurveys}
            />
          </KeptSection>

          <div
            hidden={activeSection !== "workspace"}
            className="h-full"
          >
            <TabSection shown={activeSection === "workspace"}>
            <CalendarSection
              initialLocation={initialLocation}
              initialOpenTaskId={linked("task", deepLink?.initialOpenTaskId)}
              initialCalendarDate={deepLink?.calendarDate ?? null}
              initialCalendarItemKey={linked("item", deepLink?.calendarItemKey)}
              unifiedItems={items}
              curriculumModules={curriculumModules}
              assignments={assignments}
              assignmentTasks={assignmentTasks}
              studentId={studentId}
              actorId={studentId}
              spaceLabel={spaceLabel}
              workspaceRole="student"
              externalCalendarConnection={externalCalendarConnection}
              isActive={activeSection === "workspace" && tabVisible}
              onVisibleRangeChange={showRange}
              scopeNotice={requested && result?.range !== requested ? (
                <span role="status">이 기간의 일정을 읽고 있습니다.</span>
              ) : requested && result?.failed ? (
                <span role="alert">일부 일정을 읽지 못했습니다. <Button type="button" variant="outline" onClick={() => setRangeRevision((value) => value + 1)}>다시 시도</Button></span>
              ) : null}
              onAddItem={addItem}
              onRemoveItem={removeItem}
            />
            </TabSection>
          </div>
        </>
      )}
    </PortalShell>
  );
}
