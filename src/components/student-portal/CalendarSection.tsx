/**
 * @file src/components/student-portal/CalendarSection.tsx
 * @description 캘린더(학생)·일정(관리자) 화면과 같은 워크스페이스의 커리큘럼·과제 보기.
 * 캘린더는 "월·주·일별·전체" 하나의 세그먼트로 보기를 바꾼다(좁은 화면은 월·일별·전체, MobileSpec).
 * 머리의 주 버튼은 이 화면이 만드는 것 하나다: 학생은 "일정 추가", 관리자는 "레슨 예약"(IA-09). 노트·디깅·1:1 질문은 셸의 "+ 만들기" 목록이 맡는다.
 * 넓은 화면의 항목 상세는 이 화면 옆에 붙는 비모달 패널(`SlidePanelDock`, 캔버스 Calendar 보드)이다.
 */
"use client";

import type { StudentAssignmentSummary } from "@/lib/assignment-summary";
import type { AssignmentTaskItem } from "@/lib/actions/assignmentTasks";
import { useState, useEffect, useSyncExternalStore, useId } from "react";
import Link from "@/components/ui/app-link";
import * as DropdownMenu from "@radix-ui/react-dropdown-menu";
import { Ellipsis, FileText, Music, TriangleAlert } from "lucide-react";
import { TabsContent } from "@/components/ui/tabs";
import { CalendarHeader, CalendarScope, CalendarTabs, type SegmentValue } from "./CalendarLayout";
import { Button } from "@/components/ui/button";
import type { UnifiedItem, UnifiedItemType } from "@/lib/utils/unifiedItemUtils";
import { UnifiedCalendar, type CalendarGridView } from "./UnifiedCalendar";
import { DailyListView } from "./DailyListView";
import { AllItemsView } from "./AllItemsView";
import { CurriculumView } from "./CurriculumView";
import { isCurriculumVisible } from "@/lib/curriculum-visibility";
import { AssignmentView } from "./AssignmentView";
import { CreateEntryDropdown } from "./CreateEntryDropdown";
import { SlidePanelDock } from "./SlidePanel";
import { CalendarTypeFilter } from "@/components/calendar/CalendarTypeFilter";
import {
  type CalendarQuickCreateOptions,
  type QuickCreateGroupChoice,
  type QuickCreateStudentChoice,
} from "@/components/calendar/CalendarQuickCreate";
import { UNIFIED_ITEM_TYPES } from "@/components/ui/unified-item-type";
import { assertAccountOwnerMayPersist } from "@/lib/account-terminal-lock";
import { createAccountCalendarTabStorageKey } from "@/lib/local-owner-keys";
import { ExternalCalendarNotice } from "./ExternalCalendarConnection";
import type { ExternalCalendarConnectionSummary } from "@/lib/external-calendar";
import { buildNoteCreateHref } from "@/lib/note-create-route";
import { buildAdminStudentDetailHref, buildStudentDiggingBoardHref } from "@/lib/student-space-routes";
import { ALL_STUDENTS_SCOPE } from "@/lib/admin-schedule-scope";
import { parseCalendarDateParam, type WorkspaceLocation } from "@/lib/portal-location";
import { TabSection, useTabLocation } from "@/components/app-shell/tabs/tab-location";
import {
  resolveCalendarPreset,
  resolveCalendarTab,
  resolveUnifiedItemType,
  type CalendarPreset,
  type CalendarTabValue,
} from "@/lib/calendar-section-contract";
import { NARROW_QUERY, useNarrowViewport } from "@/components/calendar/useNarrowViewport";


// ── 타입 ──────────────────────────────────────────

type CurriculumModule = {
  id: string;
  weekNum: number;
  title: string;
  description: string | null;
  isCompleted: boolean;
};



/** 이전 버전 캘린더 내부 탭 localStorage 키 */
const LEGACY_CALENDAR_TAB_STORAGE_KEY = "studentPortal:calendarTab";

/** 같은 일정을 다른 모양으로 보는 보기. 화면 안에서 전환한다. */
const CALENDAR_FAMILY_VIEWS: ReadonlySet<CalendarTabValue> = new Set(["calendar", "daily", "all"]);
// 학생 캘린더 머리는 "일정 추가" 하나라 디깅 트랙 창을 열지 않는다. 디깅 추가는 셸의 "+ 만들기"가 맡는다.
const NO_DIGGING_COLUMNS: never[] = [];

/**
 * 상세 패널을 캘린더 옆에 붙이는 폭(xl, 1280px 이상). 캔버스 Calendar 보드는 1440 기준이고, 그보다 좁은
 * 태블릿 폭에서 붙이면 달력이 300px 안팎으로 줄어 기존 오른쪽 서랍(모달)으로 연다.
 */
const DOCK_QUERY = "(min-width: 80rem)";
function subscribeDock(onChange: () => void) {
  const query = window.matchMedia(DOCK_QUERY);
  query.addEventListener("change", onChange);
  return () => query.removeEventListener("change", onChange);
}
function useDockableViewport(): boolean {
  return useSyncExternalStore(
    subscribeDock,
    () => window.matchMedia(DOCK_QUERY).matches,
    () => false,
  );
}

const EMPTY_ASSIGNMENT_TASKS: AssignmentTaskItem[] = [];

interface CalendarSectionProps {
  initialLocation?: WorkspaceLocation;
  /** 딥링크 `?task=`로 과제 목록에서 펼칠 과제(서버가 현재 학생 것인지 확인함). AssignmentView가 펼치고 표시한다. */
  initialOpenTaskId?: string | null;
  /** 딥링크 `?date=`: 월·주 달력이 처음 보여 줄 날짜(YYYY-MM-DD). */
  initialCalendarDate?: string | null;
  /** 딥링크 `?item=`: 달력에서 처음 열 항목 키(서버가 현재 목록에 있는지 확인함). */
  initialCalendarItemKey?: string | null;
  unifiedItems: UnifiedItem[];
  curriculumModules: CurriculumModule[];
  assignments: StudentAssignmentSummary[];
  /** 학생 과제 보기의 받은 과제(관리자는 쓰지 않는다) */
  assignmentTasks?: AssignmentTaskItem[];
  studentId: string;
  /** 현재 작성자의 ID. draft를 계정별로 격리한다. */
  actorId: string;
  /** 현재 보고 있는 학생 스페이스의 표시명. */
  spaceLabel: string;
  /** 관리자/학생에 따른 스페이스 문맥 표기. */
  workspaceRole: "admin" | "student";
  externalCalendarConnection?: ExternalCalendarConnectionSummary;
  /** 어드민에서 주입하는 머리 슬롯(학생 선택). 세그먼트 옆, 좁은 화면은 세그먼트 위에 놓는다. */
  headerSlot?: React.ReactNode;
  /** QnA 생성 성공 시 낙관적 업데이트 콜백 */
  onAddItem?: (item: UnifiedItem) => void;
  /** 학생 본인 일정 삭제 성공 시 즉시 목록에서 제외한다. */
  onRemoveItem?: (item: UnifiedItem) => void;
  /** 예전 머리 메뉴의 1:1 질문 작성 허용 값. 머리는 이제 "일정 추가"·"레슨 예약" 하나라 쓰지 않는다(부르는 쪽 정리 전까지 받기만 한다). */
  canCreateQna?: boolean;
  /** 숨김 마운트 상태에서도 section 진입 시 view URL을 canonicalize하기 위한 활성 상태 */
  isActive?: boolean;
  loading?: boolean;
  loadError?: string | null;
  onRetry?: () => void;
  /**
   * 관리자 일정 "전체 학생": 모든 학생 항목을 한 달력에 모으고 항목마다 학생 이름 칩을 붙인다.
   * 만들기(칸 선택·레슨 예약)는 이 목록에서 학생을 먼저 고른다. 이때 studentId는 빈 값이다.
   */
  studentChoices?: readonly QuickCreateStudentChoice[];
  /** 관리자 일정의 그룹레슨 그룹. "전체 학생"은 레슨 대상으로, 학생 한 명이면 그 학생 그룹의 "받는 학생"으로 쓴다. */
  groupChoices?: readonly QuickCreateGroupChoice[];
  /** 달력이 보여 주는 기간이 바뀔 때("전체 학생"은 아직 읽지 않은 기간을 더 읽는다). */
  onVisibleRangeChange?: (start: Date, end: Date) => void;
  /** 머리줄 오른쪽 "전체 노트 보기" 링크(관리자). */
  allNotesHref?: string;
  /** 머리 아래 범위 안내(전체 학생 보기의 포탈 일정만·일부만 보임 등). */
  scopeNotice?: React.ReactNode;
}

// ── 컴포넌트 ─────────────────────────────────────

export function CalendarSection({
  initialLocation,
  initialOpenTaskId = null,
  initialCalendarDate = null,
  initialCalendarItemKey = null,
  unifiedItems,
  curriculumModules,
  assignments,
  assignmentTasks = EMPTY_ASSIGNMENT_TASKS,
  studentId,
  actorId,
  spaceLabel,
  workspaceRole,
  externalCalendarConnection,
  headerSlot,
  onAddItem,
  onRemoveItem,
  isActive = true,
  loading = false,
  loadError = null,
  onRetry,
  studentChoices,
  groupChoices,
  onVisibleRangeChange,
  allNotesHref,
  scopeNotice,
}: CalendarSectionProps) {
  const work = useTabLocation();
  const workHref = work?.href;
  const updateHref = work?.updateHref;
  const locationUrl = () => new URL(workHref ?? window.location.href, window.location.origin);
  const writeLocation = (url: URL, mode: "push" | "replace") => {
    const href = `${url.pathname}${url.search}${url.hash}`;
    if (updateHref) updateHref(href, mode);
    else window.history[mode === "push" ? "pushState" : "replaceState"](null, "", href);
  };
  const [createMenuOpen, setCreateMenuOpen] = useState(false);
  const [activeTab, setActiveTab] = useState<CalendarTabValue>(initialLocation?.view ?? "calendar");
  // 관리자 일정은 주 보기(AdminSchedule 보드), 학생 캘린더는 월 보기(Calendar 보드)로 시작한다. 이 세션 동안 유지한다.
  const [calendarView, setCalendarView] = useState<CalendarGridView>(
    workspaceRole === "admin" ? "timeGridWeek" : "dayGridMonth",
  );
  const [calendarPreset, setCalendarPreset] = useState<CalendarPreset | null>(initialLocation?.preset ?? null);
  const [allItemsInitialType, setAllItemsInitialType] = useState<UnifiedItemType | null>(initialLocation?.type ?? null);
  const [selectedDate, setSelectedDate] = useState(initialCalendarDate);
  // 보기를 바꿔도 남는 유형 필터(월·주·일별 공통).
  const [visibleTypes, setVisibleTypes] = useState<ReadonlySet<UnifiedItemType>>(() => new Set(UNIFIED_ITEM_TYPES));
  const narrow = useNarrowViewport();
  const dockable = useDockableViewport();
  // 월·주 탭이 함께 가리키는 달력 패널 id(두 값이 같은 FullCalendar를 쓴다).
  const calendarPanelId = `${useId().replace(/:/gu, "")}-calendar-grid`;
  const calendarTabStorageKey = createAccountCalendarTabStorageKey(actorId);
  const isStudentWorkspace = actorId === studentId;
  const showSpaceContext = workspaceRole === "admin";
  // 관리자 "전체 학생": 항목의 학생은 item.space.studentId가 정하고, 만들 때는 학생을 먼저 고른다.
  const allStudents = workspaceRole === "admin" && studentChoices !== undefined;
  const workspaceSection = isStudentWorkspace ? "workspace" : "schedule";
  const workspaceReturnTo = workHref?.split("#", 1)[0] ?? (isStudentWorkspace
    ? `/dashboard/student?section=${workspaceSection}&view=${encodeURIComponent(activeTab)}`
    : `/dashboard/admin?section=${workspaceSection}&view=${encodeURIComponent(activeTab)}&student=${encodeURIComponent(allStudents ? ALL_STUDENTS_SCOPE : studentId)}`);
  const hasSingleNoteTarget = workspaceRole === "student" || (!allStudents && studentId.trim().length > 0);
  const hasNoteTarget = hasSingleNoteTarget || (allStudents && (studentChoices?.length ?? 0) > 0);
  const noteListHref = allStudents
    ? "/dashboard/admin/notes"
    : hasSingleNoteTarget
      ? workspaceRole === "student"
        ? "/dashboard/student/notes"
        : `/dashboard/admin/students/${studentId}/notes`
      : undefined;
  const noteCreatePathnameFor = (targetStudentId: string) => workspaceRole === "student"
    ? "/dashboard/student/notes/new"
    : `/dashboard/admin/students/${targetStudentId}/notes/new`;
  const noteReturnFallback = workspaceRole === "student" ? "/dashboard/student" : "/dashboard/admin";
  const diggingBoardHref = workspaceRole === "student"
    ? buildStudentDiggingBoardHref(workspaceReturnTo)
    : hasSingleNoteTarget
      ? buildAdminStudentDetailHref(studentId, "digging")
      : undefined;
  const canManageLessons = workspaceRole === "admin"
    && (allStudents ? (studentChoices?.length ?? 0) > 0 : studentId.trim().length > 0);
  const isCalendarFamily = CALENDAR_FAMILY_VIEWS.has(activeTab);
  // 머리의 주 버튼은 하나다: 관리자 "레슨 예약", 학생 "일정 추가"(IA-09). 노트는 칸 선택의 빠른 만들기와 셸의 "+ 만들기"가 맡는다.
  const canShowCreateMenu = workspaceRole === "admin" ? canManageLessons : isStudentWorkspace;
  // 학생 작업 탭은 캘린더와 과제를 오가도 한 번 연 화면을 감춰만 둔다. 열린 패널·고치던 일정·펼친 과제가 남는다.
  const keepsViews = Boolean(work) && workspaceRole === "student";
  const [visited, setVisited] = useState<{ family: CalendarTabValue | null; assignments: boolean }>({
    family: isCalendarFamily ? activeTab : null, assignments: activeTab === "assignments",
  });
  if (isCalendarFamily ? visited.family !== activeTab : activeTab === "assignments" && !visited.assignments) {
    setVisited(isCalendarFamily ? { ...visited, family: activeTab } : { ...visited, assignments: true });
  }
  const familyTab = isCalendarFamily ? activeTab : visited.family;
  const showsCalendar = isCalendarFamily || (keepsViews && familyTab !== null);
  const showsAssignments = activeTab === "assignments" || (keepsViews && visited.assignments);
  const segmentValue: SegmentValue = familyTab === "calendar"
    ? calendarView === "timeGridWeek" && !narrow ? "week" : "month"
    : familyTab === "daily" ? "daily" : "all";
  const effectiveCalendarView: CalendarGridView = narrow ? "dayGridMonth" : calendarView;

  // URL이 없을 때만 기기의 직전 탭을 복원하고 history 이동을 구독한다.
  useEffect(() => {
    const restore = () => {
      const params = new URLSearchParams(workHref?.split("#", 1)[0]?.split("?")[1] ?? window.location.search);
      if (workHref) {
        const date = parseCalendarDateParam(params.get("date"));
        if (date) setSelectedDate(date);
        const grid = params.get("grid");
        if (grid === "week" || grid === "month") setCalendarView(grid === "week" ? "timeGridWeek" : "dayGridMonth");
      }
      const fromUrl = params.get("view");
      const resolvedFromUrl = resolveCalendarTab(fromUrl, workspaceRole);
      const section = params.get("section");
      // 홈을 보는 동안에는 감춰 둔 보기를 바꾸지 않는다.
      if (workHref && isStudentWorkspace && section !== workspaceSection) return;
      setCalendarPreset(resolveCalendarPreset(params.get("preset")));
      setAllItemsInitialType(resolveUnifiedItemType(params.get("type")));
      if (fromUrl && resolvedFromUrl === fromUrl) {
        setActiveTab(resolvedFromUrl);
        return;
      }

      // 저장된 선택이 없으면 좁은 화면은 일별(MobileCalendar·MobileAdminSchedule), 넓은 화면은 달력으로 시작한다.
      // 주소에 보기가 없으면(사이드바 "캘린더") 기기 저장값은 달력·일별·전체만 따른다. 예전 버전이 남긴
      // 과제·커리큘럼 값으로 캘린더 메뉴가 다른 화면을 열지 않게 한다. 과제·커리큘럼은 주소의 view로만 연다.
      let restored: CalendarTabValue = window.matchMedia(NARROW_QUERY).matches ? "daily" : "calendar";
      try {
        const saved = localStorage.getItem(calendarTabStorageKey)
          ?? localStorage.getItem(LEGACY_CALENDAR_TAB_STORAGE_KEY);
        // resolveCalendarTab은 모르는 값을 달력으로 바꾸므로, 저장값 그대로 인정될 때만 따른다.
        const savedTab = saved ? resolveCalendarTab(saved, workspaceRole) : null;
        if (savedTab && savedTab === saved && CALENDAR_FAMILY_VIEWS.has(savedTab)) restored = savedTab;
      } catch {
        /* localStorage 접근 불가 환경 무시 */
      }
      setActiveTab(restored);

      if (!workHref && isActive && (section === "workspace" || section === "schedule")) {
        const url = new URL(window.location.href);
        url.searchParams.set("view", restored);
        window.history.replaceState({}, "", `${url.pathname}${url.search}${url.hash}`);
      }
    };

    restore();
    if (workHref) return;
    window.addEventListener("popstate", restore);
    return () => window.removeEventListener("popstate", restore);
  }, [calendarTabStorageKey, isActive, isStudentWorkspace, workHref, workspaceRole, workspaceSection]);

  // 탭 변경 시 영속화
  const handleTabChange = (value: string, grid?: "month" | "week") => {
    const nextTab = resolveCalendarTab(value, workspaceRole);
    if (nextTab === activeTab && !grid) return;
    setActiveTab(nextTab);
    try {
      assertAccountOwnerMayPersist(localStorage, actorId);
      localStorage.setItem(calendarTabStorageKey, nextTab);
    } catch {
      /* localStorage 접근 불가 환경 무시 */
    }
    const url = locationUrl();
    if (grid && work) url.searchParams.set("grid", grid);
    url.searchParams.set("section", workspaceSection);
    url.searchParams.set("view", nextTab);
    if (nextTab !== "calendar") {
      setCalendarPreset(null);
      url.searchParams.delete("preset");
    }
    if (nextTab !== "all") {
      setAllItemsInitialType(null);
      url.searchParams.delete("type");
    }
    writeLocation(url, "push");
  };

  const handleSegmentChange = (value: string) => {
    if (value === "month" || value === "week") {
      setCalendarView(value === "week" ? "timeGridWeek" : "dayGridMonth");
      handleTabChange("calendar", value);
      return;
    }
    handleTabChange(value);
  };

  const handleDateChange = (date: string) => {
    if (date === selectedDate) return;
    setSelectedDate(date);
    if (!work || !parseCalendarDateParam(date)) return;
    const url = locationUrl();
    url.searchParams.set("date", date);
    url.searchParams.delete("item");
    writeLocation(url, "push");
  };

  // 캘린더 칸에서 바로 만들기. 노트는 그 날짜의 작성 페이지로, 일정·레슨은 그 자리에서 저장한다.
  const quickCreate: CalendarQuickCreateOptions = {
    buildNoteHref: hasNoteTarget
      ? (dateKey, title, targetStudentId) => buildNoteCreateHref({
        pathname: noteCreatePathnameFor(allStudents ? targetStudentId : studentId),
        defaultDate: dateKey,
        defaultTitle: title,
        returnTo: workspaceReturnTo,
        returnFallback: noteReturnFallback,
      })
      : undefined,
    canCreateEvent: isStudentWorkspace,
    canCreateLesson: canManageLessons,
    studentId,
    spaceLabel,
    studentChoices: allStudents ? studentChoices : undefined,
    groupChoices,
  };

  const clearPreset = () => {
    setCalendarPreset(null);
    const url = locationUrl();
    url.searchParams.delete("preset");
    writeLocation(url, "replace");
  };

  const toggleType = (type: UnifiedItemType) => {
    if (calendarPreset) clearPreset();
    setVisibleTypes((prev) => {
      const next = new Set(prev);
      if (next.has(type)) next.delete(type);
      else next.add(type);
      return next;
    });
  };

  const filterProps = {
    visibleTypes,
    onToggle: toggleType,
    presetActive: Boolean(calendarPreset),
    onClearPreset: clearPreset,
  };
  const filters = <CalendarTypeFilter {...filterProps} />;
  const mobileFilters = <CalendarTypeFilter {...filterProps} variant="touch" className="-mr-5 pr-5" />;
  const viewer = { actorId, role: workspaceRole };

  const moreLinks = workspaceRole === "admin" ? [
    // 새 노트는 "+ 만들기"가 맡는다(캔버스 Simplify1216 ⑤, 중복 버튼 정리). 더 보기에는 목록·보드로 가는 길만 둔다.
    noteListHref ? { href: noteListHref, label: allStudents ? "전체 노트" : "노트 목록", Icon: FileText } : null,
    allNotesHref && allNotesHref !== noteListHref ? { href: allNotesHref, label: "전체 노트", Icon: FileText } : null,
    diggingBoardHref ? { href: diggingBoardHref, label: "디깅 보드", Icon: Music } : null,
  ].filter((link): link is NonNullable<typeof link> => link !== null) : [];

  return (
    // 1280px 이상: [캘린더 flex 999 1 560px][상세 패널 flex 1 1 440px](캔버스 Calendar 보드). 패널이 열리면 캘린더 폭이
    // 줄고 UnifiedCalendar의 ResizeObserver가 달력을 다시 잰다. 그보다 좁으면 패널 자리를 쓰지 않고 모달(서랍·시트)로 연다.
    <SlidePanelDock enabled={dockable || Boolean(work)} panelHidden={!isCalendarFamily} data-work-calendar-dock={work ? "" : undefined} className="flex min-h-full flex-col xl:flex-row xl:items-start" aria-busy={loading}>
      <div className="flex min-w-0 flex-col md:flex-[999_1_560px]">
        <CalendarTabs segmentValue={segmentValue} handleSegmentChange={handleSegmentChange} isCalendarFamily={isCalendarFamily}>
          {showsCalendar ? (
            <div hidden={!isCalendarFamily} className={isCalendarFamily ? "contents" : undefined}>
            <TabSection shown={isCalendarFamily}>
              {/* 학생 선택과 보기의 시각·키보드 순서를 맞춘다. 좁은 관리자 본문에서는 레슨 예약을 제목 줄에 둔다. */}
              <CalendarHeader
                workspaceRole={workspaceRole}
                headerSlot={headerSlot}
                calendarPanelId={calendarPanelId}
                allNotesHref={allNotesHref}
              >
                {canShowCreateMenu ? (
                  <CreateEntryDropdown
                    studentId={studentId}
                    diggingColumns={NO_DIGGING_COLUMNS}
                    spaceLabel={spaceLabel}
                    open={createMenuOpen}
                    onOpenChange={setCreateMenuOpen}
                    canCreateQna={false}
                    canCreateEvent={isStudentWorkspace}
                    canCreateDigging={false}
                    canCreateLesson={canManageLessons}
                    lessonStudentChoices={allStudents ? studentChoices : undefined}
                    lessonGroupChoices={groupChoices}
                    onSuccess={(item) => {
                      onAddItem?.(item);
                      setCreateMenuOpen(false);
                    }}
                  />
                ) : null}
                {moreLinks.length > 0 ? (
                  <DropdownMenu.Root>
                    <DropdownMenu.Trigger asChild>
                      <Button type="button" variant="ghost" size="icon" aria-label="더 보기">
                        <Ellipsis className="size-4" strokeWidth={1.6} aria-hidden="true" />
                      </Button>
                    </DropdownMenu.Trigger>
                    <DropdownMenu.Portal>
                      <DropdownMenu.Content align="end" sideOffset={6} className="portal-menu z-50 w-48 bg-surface-elevated p-1 shadow-floating">
                        {moreLinks.map(({ href, label, Icon }) => (
                          <DropdownMenu.Item key={href} asChild>
                            <Link href={href} className="flex h-9 w-full cursor-default touch:min-h-11 select-none items-center gap-2.5 rounded-md px-2.5 text-ui text-foreground outline-none data-[highlighted]:bg-plate-hi">
                              <Icon className="size-4 text-secondary-foreground" strokeWidth={1.6} aria-hidden="true" />
                              {label}
                            </Link>
                          </DropdownMenu.Item>
                        ))}
                      </DropdownMenu.Content>
                    </DropdownMenu.Portal>
                  </DropdownMenu.Root>
                ) : null}
              </CalendarHeader>

              {loading ? (
                <p className="mx-5 mt-3 text-xs text-muted-foreground md:mx-0 md:mt-0" role="status">학생 일정을 불러오는 중입니다.</p>
              ) : null}
              {loadError ? (
                <div className="mx-5 mt-3 flex min-h-10 flex-wrap items-center justify-between gap-2 rounded-touch bg-destructive-muted py-1.5 pl-3.5 pr-2 md:mx-0 md:mt-0" role="alert">
                  <p className="flex items-center gap-2 text-ui text-destructive">
                    <TriangleAlert className="size-3.5 shrink-0" strokeWidth={1.8} aria-hidden="true" />
                    {loadError}
                  </p>
                  {onRetry ? <Button type="button" size="sm" variant="outline" onClick={onRetry}>다시 시도</Button> : null}
                </div>
              ) : null}

              {/* 월·주: FullCalendar(넓은 화면)·작은 월 달력(좁은 화면). 날짜와 보기를 지키려고 늘 마운트해 둔다.
                  월·주 탭이 가리키는 패널이 되도록 같은 자리의 TabsContent 값만 바꾼다(다시 마운트하지 않는다). */}
              <div
                role="tabpanel"
                id={calendarPanelId}
                aria-labelledby={`${calendarPanelId}-tab-${segmentValue === "week" ? "week" : "month"}`}
                tabIndex={0}
                hidden={familyTab !== "calendar"}
                className="m-0 focus-visible:outline-none"
              >
                <UnifiedCalendar
                  isActive={isActive && activeTab === "calendar"}
                  retainPreview={Boolean(work)}
                  items={unifiedItems}
                  selectedDate={selectedDate}
                  onSelectedDateChange={handleDateChange}
                  initialItemKey={initialCalendarItemKey}
                  view={effectiveCalendarView}
                  visibleTypes={visibleTypes}
                  preset={calendarPreset}
                  filters={activeTab === "calendar" ? filters : null}
                  mobileFilters={activeTab === "calendar" ? mobileFilters : null}
                  editContext={viewer}
                  quickCreate={quickCreate}
                  returnTo={workspaceReturnTo}
                  showSpaceContext={showSpaceContext}
                  showStudentChip={allStudents}
                  onVisibleRangeChange={isStudentWorkspace && activeTab !== "calendar" ? undefined : onVisibleRangeChange}
                  scopeNotice={scopeNotice}
                  canManageEvents={isStudentWorkspace}
                  canManageLessons={canManageLessons}
                  onItemUpdated={onAddItem}
                  onItemRemoved={onRemoveItem}
                />
              </div>

              <TabsContent value="daily" className="m-0">
                <DailyListView
                  items={unifiedItems}
                  selectedDate={selectedDate}
                  onSelectedDateChange={handleDateChange}
                  onVisibleRangeChange={onVisibleRangeChange}
                  quickCreate={quickCreate}
                  visibleTypes={visibleTypes}
                  preset={calendarPreset}
                  filters={filters}
                  mobileFilters={mobileFilters}
                  viewer={viewer}
                  returnTo={workspaceReturnTo}
                  showSpaceContext={showSpaceContext}
                  showStudentChip={allStudents}
                  canManageEvents={isStudentWorkspace}
                  canManageLessons={canManageLessons}
                  onItemUpdated={onAddItem}
                  onItemRemoved={onRemoveItem}
                />
              </TabsContent>

              <TabsContent value="all" className="m-0">
                {isStudentWorkspace ? (
                  <CalendarScope className="mx-5 pb-2 md:mx-0">처음 읽은 앞뒤 1년과 지금 연 기간의 항목만 검색합니다. 빠진 항목은 월·주·일별 보기에서 날짜를 열어 확인하세요.</CalendarScope>
                ) : null}
                <AllItemsView
                  items={unifiedItems}
                  viewer={viewer}
                  returnTo={workspaceReturnTo}
                  showSpaceContext={showSpaceContext}
                  showStudentChip={allStudents}
                  initialType={allItemsInitialType}
                  canManageEvents={isStudentWorkspace}
                  canManageLessons={canManageLessons}
                  onItemUpdated={onAddItem}
                  onItemRemoved={onRemoveItem}
                  onInitialTypeCleared={() => {
                    setAllItemsInitialType(null);
                    const url = locationUrl();
                    url.searchParams.delete("type");
                    writeLocation(url, "replace");
                  }}
                />
              </TabsContent>

              {scopeNotice && activeTab !== "calendar" ? <CalendarScope className="mx-5 pb-8 md:mx-0 md:pb-0">{scopeNotice}</CalendarScope> : null}

              {/* 레슨 캘린더 가져오기: 연결 전에는 한 줄 안내, 연결 뒤에는 작은 상태 표시(IA-05). 설정은 계정 메뉴 "캘린더 연결"과 같은 대화상자. */}
              {workspaceRole === "student" && externalCalendarConnection ? (
                <ExternalCalendarNotice
                  connection={externalCalendarConnection}
                  className="mx-5 mt-2 md:mx-0 md:mt-0"
                />
              ) : null}
            </TabSection>
            </div>
          ) : null}

          {/* 같은 워크스페이스의 커리큘럼·과제. 두 보기가 캔버스(Curriculum·Assignments)의 제목·여백·최대 폭을 직접 그린다.
              커리큘럼은 숨김 스위치가 꺼져 있으면 resolveCalendarTab이 캘린더로 돌려 이 보기가 열리지 않는다. */}
          {workspaceRole === "student" && activeTab === "curriculum" && isCurriculumVisible() ? (
            <CurriculumView pageHeader initialModules={curriculumModules} />
          ) : null}
          {workspaceRole === "student" && showsAssignments ? (
            <div hidden={activeTab !== "assignments"} className={activeTab === "assignments" ? "contents" : undefined}>
              <TabSection shown={activeTab === "assignments"}>
                <AssignmentView
                  pageHeader
                  actorId={actorId}
                  initialAssignments={assignments}
                  initialTasks={assignmentTasks}
                  initialOpenTaskId={initialOpenTaskId}
                />
              </TabSection>
            </div>
          ) : null}
        </CalendarTabs>

      </div>
    </SlidePanelDock>
  );
}
