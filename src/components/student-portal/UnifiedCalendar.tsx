/**
 * @file src/components/student-portal/UnifiedCalendar.tsx
 * @description 통합 캘린더의 월·주 보기(캔버스 Calendar·CalendarWeek·AdminSchedule).
 * 칸을 누르거나 끌어 고르면 그 자리에서 만들고, 권한이 있는 일정·레슨·노트는 끌어서 옮긴다.
 * 항목을 누르면 상세 패널을 연다. 좁은 화면은 MobileSpec대로 작은 월 달력과 고른 날 목록을 그린다.
 */
"use client";

import { useState, useCallback, useEffect, useInsertionEffect, useLayoutEffect, useRef, useSyncExternalStore, type ReactNode } from "react";
import type FullCalendar from "@fullcalendar/react";
import type {
  DateSelectArg,
  DateSpanApi,
  DayCellContentArg,
  DayHeaderContentArg,
  DatesSetArg,
  EventApi,
  EventClickArg,
  EventDropArg,
  EventInput,
  EventMountArg,
  MoreLinkContentArg,
  SlotLabelContentArg,
} from "@fullcalendar/core";
import type { DateClickArg, EventResizeDoneArg } from "@fullcalendar/interaction";
import { ChevronLeft, ChevronRight, TriangleAlert, X } from "lucide-react";
import type { UnifiedItem, UnifiedItemType } from "@/lib/utils/unifiedItemUtils";
import { getUnifiedItemColor, getUnifiedItemKey } from "@/lib/utils/unifiedItemUtils";
import { UnifiedItemDetailPanel, type UnifiedItemChangeHandlers } from "./UnifiedItemDetailPanel";
import { describeUnifiedItemRow, getUnifiedItemKindLabel, UNIFIED_ITEM_TYPES } from "@/components/ui/unified-item-type";
import { renderCalendarEventContent } from "@/components/calendar/CalendarEventChip";
import { MobileMonthView } from "@/components/calendar/MobileMonthView";
import { CalendarAgendaRow } from "@/components/calendar/CalendarAgendaRow";
import { formatDayHeading, getItemDateKey, todayKey } from "@/components/calendar/calendar-dates";
import { crowdedWeekGroups, weekColumnCapacity, WEEK_EVENT_MIN_HEIGHT, WEEK_TOUCH_MIN_HEIGHT } from "@/components/calendar/week-event-groups";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import {
  CalendarQuickCreate,
  canUseQuickCreate,
  getQuickCreateAnchor,
  type CalendarQuickCreateOptions,
} from "@/components/calendar/CalendarQuickCreate";
import { Button, ButtonSpinner } from "@/components/ui/button";
import {
  matchesCalendarPreset,
  type CalendarPreset,
} from "@/lib/calendar-section-contract";
import {
  applyCalendarMoveToItem,
  buildCalendarMoveRequest,
  CALENDAR_TIME_ZONE,
  calendarWallStringToKst,
  createLatestMoveTracker,
  fromCalendarWallTime,
  getCalendarItemEditing,
  needsGroupCopyMoveConfirm,
  getCalendarItemLockReason,
  getCalendarNow,
  isCalendarMoveReflected,
  resolveSavedMove,
  selectedItemAfterMove,
  toCalendarWallTime,
  getNoteCalendarDateKey,
  type CalendarEditContext,
  type CalendarMoveRequest,
} from "@/lib/calendar-interaction";
import type { CalendarQuickCreateSelection } from "@/lib/calendar-quick-create";
import { createDaySelection, sortDayAgenda } from "@/lib/unified-item-views";
import { moveCalendarEvent } from "@/lib/actions/calendarEvents";
import { GroupCopyMoveDialog } from "@/components/calendar/GroupCopyMoveDialog";
import { moveLesson } from "@/lib/actions/lessons";
import { readGroupLessonMetadata, readMemberGroupLessonTag, readStudentGroupLessonTag, untagStudentGroupLesson } from "@/lib/group-lesson-items";
import { movePrivateNoteDate } from "@/lib/actions/privateNotes";
import { createCreationOperationId } from "@/lib/creation-operation";
import { formatKst } from "@/lib/kst-format";
import { cn } from "@/lib/utils";
import { SkeletonBar } from "@/components/ui/skeleton";
import { LazyLoadFailed, retryableLazy } from "@/components/ui/retryable-lazy";
import { useIdlePreload } from "@/lib/hooks/useIdlePreload";

/**
 * FullCalendar(월·주 달력)는 코드가 커서 첫 화면 JS에서 빼고 따로 받는다. 받는 동안은 아래 같은 높이의 빈 판이
 * 자리를 지킨다(loading은 그리지 않는다). 화면이 뜬 뒤 한가할 때 미리 받아 월·주를 열 때 기다리지 않게 한다.
 */
const preloadFullCalendarGrid = () => import("./FullCalendarGrid");
const FullCalendarGrid = retryableLazy(
  () => preloadFullCalendarGrid().then((m) => m.FullCalendarGrid),
  {
    loading: null,
    // 빈 판(absolute) 위에 보이도록 한 겹 올린다.
    failed: (retry) => (
      <div className="relative z-[1] bg-background">
        <LazyLoadFailed
          message="달력을 불러오지 못했습니다."
          description="연결을 확인한 뒤 다시 시도해 주세요."
          minHeight="12.5rem"
          onRetry={retry}
        />
      </div>
    ),
  },
);

export type CalendarGridView = "dayGridMonth" | "timeGridWeek";

const ALL_TYPES: ReadonlySet<UnifiedItemType> = new Set(UNIFIED_ITEM_TYPES);

interface UnifiedCalendarProps extends UnifiedItemChangeHandlers {
  isActive?: boolean;
  items: UnifiedItem[];
  /** 일별 보기와 공유하는 KST 날짜. */
  selectedDate?: string | null;
  onSelectedDateChange?: (dateKey: string) => void;
  /** 처음 열 항목 키(`kind:entity:id`, 딥링크). 목록에 없으면 열지 않는다. */
  initialItemKey?: string | null;
  returnTo: string;
  showSpaceContext: boolean;
  /** 월·주 보기. 보기 전환은 CalendarSection의 "월·주·일별·전체" 세그먼트가 맡는다. */
  view?: CalendarGridView;
  /** 보기를 바꿔도 남도록 CalendarSection이 가진 유형 필터. 없으면 모두 보인다. */
  visibleTypes?: ReadonlySet<UnifiedItemType>;
  preset?: CalendarPreset | null;
  /** 기간 줄 오른쪽(좁은 화면은 기간 줄 아래)에 놓는 필터. */
  filters?: ReactNode;
  mobileFilters?: ReactNode;
  /** 보는 사람과 이 스페이스에서의 권한. 없으면 아무것도 끌 수 없다. */
  editContext?: CalendarEditContext;
  /** 칸을 눌러 바로 만들기. 없으면 칸 선택을 끈다. */
  quickCreate?: CalendarQuickCreateOptions;
  /** 관리자 일정 "전체 학생": 항목마다 학생 이름 칩을 붙인다. */
  showStudentChip?: boolean;
  /** 달력이 보여 주는 기간(실제 시각)이 바뀔 때. "전체 학생"은 이 기간을 아직 읽지 않았으면 더 읽는다. */
  onVisibleRangeChange?: (start: Date, end: Date) => void;
}

type PendingMove = { request: CalendarMoveRequest; saved: boolean };

// fine-hover와 같은 조건이다. FullCalendar의 표시 높이와 겹침 계산에 같은 값을 전달한다.
const FINE_HOVER = "(hover: hover) and (pointer: fine)";
function subscribeWeekPointer(onChange: () => void) {
  const query = window.matchMedia(FINE_HOVER);
  query.addEventListener("change", onChange);
  return () => query.removeEventListener("change", onChange);
}

function isTouchEvent(event: Event | null | undefined): boolean {
  if (!event) return false;
  return event.type.startsWith("touch") || (event as PointerEvent).pointerType === "touch";
}

/** 마우스·포인터는 clientX/Y, 터치는 마지막 손가락 위치를 빠른 만들기 창의 기준점으로 쓴다. */
function getEventPoint(event: Event | null | undefined): { x: number; y: number } | null {
  if (!event) return null;
  const touch = (event as TouchEvent).changedTouches?.[0];
  if (touch) return { x: touch.clientX, y: touch.clientY };
  const pointer = event as MouseEvent;
  return typeof pointer.clientX === "number" ? { x: pointer.clientX, y: pointer.clientY } : null;
}

type MoveNotice =
  | { tone: "status"; message: string; undo?: { item: UnifiedItem; request: CalendarMoveRequest } }
  | { tone: "error"; message: string };

const KST_TIME = { hour: "2-digit", minute: "2-digit", hourCycle: "h23" } as const;

const KST_MOVE_DATE = { month: "long", day: "numeric", weekday: "short" } as const;

// 조사가 앞말에 따라 바뀌지 않도록 "무엇 · 어디로" 형태로 알린다.
function describeMove(item: UnifiedItem, request: CalendarMoveRequest, detachedGroupCopy = false): string {
  const kind = item.type === "NOTE" ? "노트" : item.source.entity === "LESSON" ? (readGroupLessonMetadata(item) || readMemberGroupLessonTag(item) ? "그룹레슨" : "레슨") : "일정";
  const name = item.source.entity === "LESSON" ? "" : ` "${item.title}"`;
  let when: string;
  if (request.kind === "note") {
    when = formatKst(`${request.noteDate}T12:00:00+09:00`, KST_MOVE_DATE);
  } else if (request.kind === "lesson") {
    when = `${formatKst(request.scheduledAt, KST_MOVE_DATE)} ${formatKst(request.scheduledAt, KST_TIME)}`;
  } else {
    when = `${formatKst(request.startTime, KST_MOVE_DATE)} ${formatKst(request.startTime, KST_TIME)}`;
    if (request.endTime) when += `–${formatKst(request.endTime, KST_TIME)}`;
  }
  // 학생이 그룹레슨을 옮기면 본인 레슨만 바뀐다(2026-11-15 사용자 결정).
  const onlyMine = readStudentGroupLessonTag(item) ? " 내 레슨만 옮겨졌습니다." : "";
  // 관리자가 확인하고 옮긴 그룹 캘린더 사본. 되돌리기는 시간만 되돌리고 그룹 원본과 다시 잇지 않는다.
  const detached = detachedGroupCopy ? " 이 학생 일정은 그룹 일정에서 떼어졌습니다." : "";
  return `${kind}${name} → ${when}에 저장했습니다.${onlyMine}${detached}`;
}

function reverseRequest(item: UnifiedItem, request: CalendarMoveRequest): CalendarMoveRequest {
  switch (request.kind) {
    case "event":
      return {
        kind: "event",
        startTime: item.date.toISOString(),
        endTime: item.endDate ? new Date(item.endDate).toISOString() : null,
      };
    case "lesson":
      return { kind: "lesson", scheduledAt: item.date.toISOString() };
    case "note":
      return { kind: "note", noteDate: getNoteCalendarDateKey(item) };
  }
}

async function sendMove(item: UnifiedItem, request: CalendarMoveRequest, operationId: string): Promise<string | null> {
  if (request.kind === "event") {
    const result = await moveCalendarEvent(item.id, request.startTime, request.endTime, item.space.studentId);
    return result.ok ? null : result.error;
  }
  if (request.kind === "lesson") {
    const result = await moveLesson(item.id, item.space.studentId, request.scheduledAt);
    return result.success ? null : result.error ?? "레슨을 옮기지 못했습니다.";
  }
  const result = await movePrivateNoteDate(item.id, request.noteDate, operationId);
  return result.ok ? null : result.error;
}

// 이동은 같은 값을 다시 보내도 결과가 같으므로, 응답을 잃으면 같은 작업 ID로 한 번 더 보낸다.
async function saveMove(item: UnifiedItem, request: CalendarMoveRequest): Promise<string | null> {
  const operationId = createCreationOperationId();
  try {
    return await sendMove(item, request, operationId);
  } catch {
    try {
      return await sendMove(item, request, operationId);
    } catch {
      return "저장 결과를 확인하지 못했습니다. 원래 자리로 되돌렸습니다. 새로고침해 실제 날짜를 확인해 주세요.";
    }
  }
}

// FullCalendar 옵션은 렌더마다 새로 만들면 다시 계산되므로 모듈 상수로 고정한다.
function handleEventDidMount(arg: EventMountArg) {
  const { color, lockReason } = arg.event.extendedProps as { color?: string; lockReason?: string | null };
  // FullCalendar의 href 없는 a는 Enter·Space로 상세를 여는 버튼이다.
  if (!arg.isMirror) {
    arg.el.setAttribute("role", "button");
    if (arg.event.extendedProps.overlapCount) arg.el.setAttribute("aria-haspopup", "dialog");
  }
  if (color) arg.el.style.setProperty("--chip-color", color);
  if (lockReason) {
    arg.el.dataset.lockReason = lockReason;
    arg.el.setAttribute("title", `${arg.event.title} · ${lockReason}`);
  }
}

function allowSameSlotKind(drop: DateSpanApi, dragged: EventApi | null) {
  return drop.allDay === Boolean(dragged?.allDay);
}

// 한국어 locale은 "26일"처럼 붙이므로 숫자만 남긴다.
function renderDayCell(arg: DayCellContentArg) {
  return arg.dayNumberText.replace(/일$/u, "");
}

// 주 보기 머리는 요일과 날짜 숫자(오늘은 파랑 원)를 함께 둔다. 월 보기는 요일만.
function renderDayHeader(arg: DayHeaderContentArg) {
  if (!arg.view.type.startsWith("timeGrid")) return arg.text;
  return (
    <span className="calendar-dayhead">
      <span>{arg.text}</span>
      <span className="calendar-dayhead-num">{arg.date.getUTCDate()}</span>
    </span>
  );
}

function renderMoreLink(arg: MoreLinkContentArg) {
  return `+${arg.num}개 더`;
}

/** 캘린더는 UTC에 KST 벽시계를 넣으므로 UTC 값이 곧 화면 날짜다. */
function formatPeriodTitle(arg: DatesSetArg): string {
  const start = arg.view.currentStart;
  if (arg.view.type === "dayGridMonth") return `${start.getUTCFullYear()}년 ${start.getUTCMonth() + 1}월`;
  const last = new Date(arg.view.currentEnd.getTime() - 24 * 60 * 60 * 1_000);
  const startLabel = `${start.getUTCMonth() + 1}월 ${start.getUTCDate()}일`;
  const endLabel = last.getUTCMonth() === start.getUTCMonth()
    ? `${last.getUTCDate()}일`
    : `${last.getUTCMonth() + 1}월 ${last.getUTCDate()}일`;
  const thisYear = getCalendarNow().getUTCFullYear();
  const year = start.getUTCFullYear() !== thisYear || last.getUTCFullYear() !== thisYear ? `${start.getUTCFullYear()}년 ` : "";
  return `${year}${startLabel} – ${endLabel}`;
}

// 시각 열은 "10:00"(Mono 11). UTC 칸에 KST 벽시계를 넣으므로 UTC 시가 곧 화면 시각이다.
function renderSlotLabel(arg: SlotLabelContentArg) {
  return `${String(arg.date.getUTCHours()).padStart(2, "0")}:00`;
}

const DAY_HEADER_FORMAT = { weekday: "short" } as const;
/** 주 보기는 12시간(48px × 12)이 한 화면에 들어오는 높이로 두고 안에서 넘긴다(창 높이를 재기 전 기본값). */
const WEEK_CONTENT_HEIGHT = 680;
/** 주 보기 전체 높이(머리줄 포함)의 하한. 창이 낮아도 이보다 줄이지 않는다. */
const WEEK_MIN_HEIGHT = 560;
/** 월 보기(5주 달)가 붙기 전 빈 판 높이. 실제 높이와 같아 붙을 때 아래 내용이 밀리지 않는다. */
const MONTH_PLACEHOLDER_HEIGHT = 681;
/** 서버가 그릴 때(창 높이를 재기 전) 주 보기 빈 판 높이. 관리자 일정 배치(달력 외 248px)와 일정 스켈레톤과 같은 식이다. */
const WEEK_PLACEHOLDER_CSS_HEIGHT = "max(560px, calc(100dvh - 248px))";
/**
 * 주 보기가 스크롤 영역(화면 영역) 아래 끝까지 채우는 전체 높이(px).
 * 스크롤 영역의 보이는 높이에서 달력 말고 나머지 내용(페이지 열 위쪽 내용 + 페이지 열에서 달력을 뺀 높이) 높이를 뺀다.
 * 스크롤 영역 scrollHeight는 내용이 짧으면 보이는 높이에 고정돼(min-h-full 포함) 쓰지 않는다. 페이지 열은 늘어나지 않으므로
 * 달력 높이와 무관한 값이 나와 줄였다 늘려도 다시 채운다.
 */
export function weekFillHeight(scrollerClientHeight: number, contentAbovePage: number, pageHeight: number, calendarHeight: number): number {
  const rest = contentAbovePage + pageHeight - calendarHeight;
  return Math.max(WEEK_MIN_HEIGHT, Math.floor(scrollerClientHeight - rest));
}

/** 가장 가까운 세로 스크롤 영역(셸의 화면 영역). 없으면 문서. */
function nearestScroller(element: HTMLElement): HTMLElement {
  for (let node = element.parentElement; node; node = node.parentElement) {
    const overflow = getComputedStyle(node).overflowY;
    if (overflow === "auto" || overflow === "scroll") return node;
  }
  return document.documentElement;
}

export function UnifiedCalendar({
  isActive = true,
  items,
  selectedDate,
  onSelectedDateChange,
  initialItemKey = null,
  returnTo,
  showSpaceContext,
  view = "dayGridMonth",
  visibleTypes = ALL_TYPES,
  preset = null,
  filters,
  mobileFilters,
  editContext,
  quickCreate,
  showStudentChip = false,
  onVisibleRangeChange,
  canManageEvents,
  canManageLessons,
  onItemUpdated,
  onItemRemoved,
}: UnifiedCalendarProps) {
  const [localDate, setLocalDate] = useState(todayKey);
  const activeDate = selectedDate ?? localDate;
  const selectDate = onSelectedDateChange ?? setLocalDate;
  const calendarRef = useRef<FullCalendar>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  useIdlePreload(preloadFullCalendarGrid);
  // 서버 렌더에는 기간 제목을 모르므로 비워 두고, 달력이 알려 준 실제 기간으로 채운다.
  const [period, setPeriod] = useState<{ type: CalendarGridView | null; title: string }>({ type: null, title: "" });

  // Hidden tabs keep their date/view; FullCalendar must remeasure once visible.
  useEffect(() => {
    if (!isActive) return;
    let frame = 0;
    const updateSize = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => calendarRef.current?.getApi().updateSize());
    };
    const observer = new ResizeObserver(updateSize);
    if (containerRef.current) observer.observe(containerRef.current);
    updateSize();
    return () => {
      observer.disconnect();
      cancelAnimationFrame(frame);
    };
  }, [isActive]);

  // 세그먼트에서 고른 월·주 보기를 달력에 맞춘다. 날짜는 그대로 둔다. FullCalendar는 보기를 바꿀 때
  // 동기 렌더(flushSync)를 쓰므로 React의 커밋이 끝난 뒤(microtask)에 바꾼다.
  useEffect(() => {
    let cancelled = false;
    queueMicrotask(() => {
      const api = calendarRef.current?.getApi();
      if (cancelled || !api) return;
      if (api.view.type !== view) api.changeView(view, activeDate);
      else if (activeDate < api.view.currentStart.toISOString().slice(0, 10)
        || activeDate >= api.view.currentEnd.toISOString().slice(0, 10)) api.gotoDate(activeDate);
    });
    return () => {
      cancelled = true;
    };
  }, [view, activeDate]);

  // 상세 패널 상태
  // 딥링크 항목은 첫 렌더부터 열어 둔다(효과에서 setState하지 않는다).
  const [selectedItem, setSelectedItem] = useState<UnifiedItem | null>(() =>
    initialItemKey ? (items.find((item) => getUnifiedItemKey(item) === initialItemKey) ?? null) : null,
  );
  const [panelOpen, setPanelOpen] = useState(() => selectedItem !== null);

  // 저장을 기다리는 이동은 요청만 들고 있다가 최신 항목에 겹쳐 보여 주고, 실패하면 지워 원래 자리로 돌린다.
  // 저장된 이동(saved)은 서버에서 다시 받은 목록이 그 자리를 반영할 때까지 유지해 원위치로 깜빡이지 않게 한다.
  const [pendingMoves, setPendingMoves] = useState<ReadonlyMap<string, PendingMove>>(() => new Map());
  const [reconciledItems, setReconciledItems] = useState(items);
  if (reconciledItems !== items) {
    setReconciledItems(items);
    const settled = [...pendingMoves].filter(([key, pending]) => {
      if (!pending.saved) return false;
      const current = items.find((item) => getUnifiedItemKey(item) === key);
      return !current || isCalendarMoveReflected(current, pending.request);
    });
    if (settled.length > 0) {
      const next = new Map(pendingMoves);
      for (const [key] of settled) next.delete(key);
      setPendingMoves(next);
    }
  }
  // 저장이 끝났을 때 그 사이 바뀐 항목(제목·metadata)에 이동만 합치기 위해 최신 목록을 둔다.
  const latestItemsRef = useRef(items);
  const moveTrackerRef = useRef(createLatestMoveTracker());
  useInsertionEffect(() => {
    latestItemsRef.current = items;
  });
  const [notice, setNotice] = useState<MoveNotice | null>(null);
  // 관리자가 그룹 캘린더 사본을 끌어 놓은 뒤 확인을 기다리는 이동. 그동안 칩은 놓은 자리에 보인다.
  const [groupCopyMove, setGroupCopyMove] = useState<{
    original: UnifiedItem;
    request: CalendarMoveRequest;
  } | null>(null);
  const [quickSelection, setQuickSelection] = useState<{
    selection: CalendarQuickCreateSelection;
    anchor: { x: number; y: number } | null;
    trigger?: HTMLButtonElement;
  } | null>(null);

  const context: CalendarEditContext | null = editContext ?? null;
  // 잠긴 칩을 끌려고 하면 이유를 알려 준다(끌기는 FullCalendar가 시작하지 않음).
  const lockedPressRef = useRef<{ pointerId: number; x: number; y: number; reason: string } | null>(null);
  const withPendingMove = (item: UnifiedItem) => {
    const pending = pendingMoves.get(getUnifiedItemKey(item));
    return pending ? applyCalendarMoveToItem(item, pending.request) : item;
  };
  // 확인을 기다리는 사본 이동도 놓은 자리에 겹쳐 보인다. 다시 그려도 FullCalendar가 칩을 원래 자리로 돌리지 않고,
  // 취소하면 겹침을 지워 원래 자리로 돌아간다.
  const confirmingKey = groupCopyMove ? getUnifiedItemKey(groupCopyMove.original) : null;
  const withConfirmingMove = (item: UnifiedItem) => (
    groupCopyMove && getUnifiedItemKey(item) === confirmingKey ? applyCalendarMoveToItem(item, groupCopyMove.request) : item
  );
  const displayedItems = pendingMoves.size === 0 && !groupCopyMove
    ? items
    : items.map((item) => withConfirmingMove(withPendingMove(item)));
  // 저장 응답을 기다리는 이동이 있으면 달력 위 알림 자리에 저장 중을 보인다.
  const savingMove = [...pendingMoves.values()].some((pending) => !pending.saved);
  const visibleItems = displayedItems.filter((item) => matchesCalendarPreset(item, preset) && visibleTypes.has(item.type));
  const selectedKey = panelOpen && selectedItem ? getUnifiedItemKey(selectedItem) : null;

  // 주간 시간축과 여백을 뺀 실제 칸의 폭을 쓴다. 종일·이동 중인 원본 항목은 그대로 보존한다.
  const weekMinHeight = useSyncExternalStore(
    subscribeWeekPointer,
    () => window.matchMedia(FINE_HOVER).matches ? WEEK_EVENT_MIN_HEIGHT : WEEK_TOUCH_MIN_HEIGHT,
    () => WEEK_EVENT_MIN_HEIGHT,
  );
  const [weekCapacity, setWeekCapacity] = useState<number | null>(null);
  // 열린 동안 목록이 갱신되면 삭제된 항목이나 옛 제목을 다시 노출하지 않는다.
  const [openGroup, setOpenGroup] = useState<ReadonlySet<string> | null>(null);
  const groupItems = openGroup ? sortDayAgenda(visibleItems.filter((item) => openGroup.has(getUnifiedItemKey(item)))) : [];
  const groupDay = groupItems.length ? getItemDateKey(groupItems[0]) : null;
  const multipleDays = groupItems.some((item) => getItemDateKey(item) !== groupDay);
  const groupTrigger = useRef<HTMLElement | null>(null);
  const groupChoice = useRef<UnifiedItem | null>(null);
  const groups = view === "timeGridWeek" && weekCapacity !== null
    ? crowdedWeekGroups(visibleItems, activeDate, weekCapacity, weekMinHeight)
    : [];
  const groupedKeys = new Set(groups.flatMap((group) => group.items.map(getUnifiedItemKey)));

  // UnifiedItem → FullCalendar EventInput
  const fcEvents: EventInput[] = visibleItems.filter((item) => !groupedKeys.has(getUnifiedItemKey(item))).map((item) => {
    const key = getUnifiedItemKey(item);
    const color = getUnifiedItemColor(item);
    const editing = context ? getCalendarItemEditing(item, context) : null;
    const movable = Boolean(editing?.movable) && pendingMoves.get(key)?.saved !== false;
    const isNote = item.type === "NOTE";
    const allDay = isNote || item.metadata.allDay === true;
    const allDayStartDate = isNote
      ? getNoteCalendarDateKey(item)
      : typeof item.metadata.allDayStartDate === "string" ? item.metadata.allDayStartDate : null;
    const allDayEndDate = !isNote && typeof item.metadata.allDayEndDate === "string"
      ? item.metadata.allDayEndDate
      : null;
    const title = item.title;
    const timeLabel = allDay ? null : formatKst(item.date, KST_TIME);
    const timeRangeLabel = timeLabel && item.endDate ? `${timeLabel}–${formatKst(item.endDate, KST_TIME)}` : timeLabel;
    const when = timeRangeLabel ?? "종일";
    return {
      id: key,
      // 학생 한 명 일정은 칩에 제목만 둔다(학생은 상세 패널 머리의 칩이 보인다). "전체 학생"은 학생 이름 칩을 함께 그린다.
      title,
      start: allDay && allDayStartDate ? allDayStartDate : toCalendarWallTime(item.date),
      end: allDay
        ? allDayEndDate ?? undefined
        : item.endDate ? toCalendarWallTime(new Date(item.endDate)) : undefined,
      allDay,
      startEditable: movable,
      durationEditable: movable && editing?.resizable === true && Boolean(item.endDate),
      backgroundColor: "transparent",
      borderColor: "transparent",
      textColor: "inherit",
      classNames: [
        "calendar-event",
        movable ? "calendar-event-movable" : "calendar-event-locked",
        ...(key === selectedKey ? ["calendar-event-selected"] : []),
      ],
      extendedProps: {
        itemType: item.type,
        movable,
        color,
        timeLabel,
        timeRangeLabel,
        accessibleName: describeUnifiedItemRow(item, item.type === "EVENT" ? `${getUnifiedItemKindLabel(item)}, ${when}` : when, showSpaceContext),
        lockReason: context ? getCalendarItemLockReason(item, context) : null,
        spaceLabel: item.space.label,
        studentLabel: showStudentChip ? item.space.label : null,
        sourceLabel: item.source.label,
      },
    };
  });

  for (const group of groups) {
    const title = `겹친 일정 ${group.items.length}개`;
    fcEvents.push({
      id: group.id,
      title,
      start: toCalendarWallTime(group.start),
      end: toCalendarWallTime(group.end),
      allDay: false,
      editable: false,
      interactive: true,
      classNames: ["calendar-event", "calendar-overlap"],
      extendedProps: {
        overlapCount: group.items.length,
        accessibleName: `${title}, ${formatKst(group.start, KST_TIME)}–${formatKst(group.end, KST_TIME)}, 목록 열기`,
      },
    });
  }

  const commitMove = useCallback(
    async (original: UnifiedItem, request: CalendarMoveRequest, options: { undoable: boolean; detachedGroupCopy?: boolean }) => {
      const key = getUnifiedItemKey(original);
      const entry: PendingMove = { request, saved: false };
      const token = moveTrackerRef.current.start(key);
      setPendingMoves((current) => new Map(current).set(key, entry));
      setNotice(null);
      const error = await saveMove(original, request);
      // 그 사이 같은 항목을 다시 옮겼다면 이 응답은 목록·알림·되돌리기 어느 것도 바꾸지 않는다.
      if (!moveTrackerRef.current.isLatest(key, token)) return;
      moveTrackerRef.current.finish(key, token);
      setPendingMoves((current) => {
        if (current.get(key) !== entry) return current;
        const next = new Map(current);
        if (error) next.delete(key);
        else next.set(key, { request, saved: true });
        return next;
      });
      if (error) {
        setNotice({ tone: "error", message: error });
        return;
      }
      // 기다리는 동안 목록에서 빠진 항목은 되살리지 않고, 남아 있으면 최신 값에 이동만 합친다.
      const resolved = resolveSavedMove(latestItemsRef.current, key, request);
      const saved = resolved ? untagStudentGroupLesson(resolved) : null;
      if (saved) onItemUpdated?.(saved);
      const moved = saved ?? untagStudentGroupLesson(applyCalendarMoveToItem(original, request));
      // 옆에 열려 있는 상세 패널이 이 항목이면 옮긴 시각으로 맞춘다.
      setSelectedItem((current) => selectedItemAfterMove(current, moved));
      setNotice({
        tone: "status",
        message: describeMove(original, request, options.detachedGroupCopy),
        undo: options.undoable ? { item: moved, request: reverseRequest(original, request) } : undefined,
      });
    },
    [onItemUpdated],
  );

  const handleMove = (info: EventDropArg | EventResizeDoneArg) => {
    const listed = items.find((item) => getUnifiedItemKey(item) === info.event.id);
    // 저장됐지만 아직 목록에 반영되지 않은 이동이 있으면 그 자리를 출발점으로 삼는다.
    const original = listed ? withPendingMove(listed) : undefined;
    const editing = original && context ? getCalendarItemEditing(original, context) : null;
    const request = editing
      ? buildCalendarMoveRequest(editing, {
        start: info.event.start ? fromCalendarWallTime(info.event.start) : null,
        end: info.event.end ? fromCalendarWallTime(info.event.end) : null,
        allDay: info.event.allDay,
        startStr: info.event.startStr,
      })
      : null;
    if (!original || !request) {
      info.revert();
      return;
    }
    // 관리자가 그룹 캘린더 사본을 옮기면 그 학생 사본만 떼어지므로 저장 전에 묻는다. 그동안 칩은 놓은 자리에 둔다.
    if (context && needsGroupCopyMoveConfirm(original, context)) {
      setGroupCopyMove({ original, request });
      return;
    }
    void commitMove(original, request, { undoable: true });
  };

  const handleSelect = useCallback(
    (arg: DateSelectArg) => {
      if (!quickCreate) return;
      selectDate(arg.startStr.slice(0, 10));
      setQuickSelection({
        selection: {
          startStr: calendarWallStringToKst(arg.startStr),
          endStr: calendarWallStringToKst(arg.endStr),
          allDay: arg.allDay,
        },
        anchor: getEventPoint(arg.jsEvent),
      });
    },
    [quickCreate, selectDate],
  );

  // 터치는 칸을 길게 눌러야 선택이 시작되므로, 짧게 탭한 칸도 바로 만들기를 연다. 마우스는 select가 맡는다.
  const handleDateClick = useCallback(
    (arg: DateClickArg) => {
      if (!quickCreate || !isTouchEvent(arg.jsEvent)) return;
      selectDate(arg.dateStr.slice(0, 10));
      const selection: CalendarQuickCreateSelection = arg.allDay
        ? createDaySelection(arg.dateStr.slice(0, 10))
        : {
          startStr: calendarWallStringToKst(arg.dateStr),
          endStr: calendarWallStringToKst(
            toCalendarWallTime(new Date(fromCalendarWallTime(arg.date).getTime() + 30 * 60 * 1_000)),
          ),
          allDay: false,
        };
      setQuickSelection((current) =>
        current?.selection.startStr === selection.startStr ? current : { selection, anchor: getEventPoint(arg.jsEvent) });
    },
    [quickCreate, selectDate],
  );

  const closeQuickCreate = useCallback(() => {
    quickSelection?.trigger?.focus({ preventScroll: true });
    setQuickSelection(null);
    calendarRef.current?.getApi().unselect();
  }, [quickSelection]);

  const openItem = (item: UnifiedItem) => {
    setSelectedItem(withPendingMove(item));
    setPanelOpen(true);
  };

  // 이벤트 클릭 → 상세 패널
  const handleEventClick = (arg: EventClickArg) => {
    const group = groups.find((candidate) => candidate.id === arg.event.id);
    if (group) {
      arg.el.focus({ preventScroll: true });
      groupTrigger.current = arg.el;
      groupChoice.current = null;
      selectDate(arg.el.closest<HTMLElement>("[data-date]")?.dataset.date ?? toCalendarWallTime(group.start).slice(0, 10));
      setOpenGroup(new Set(group.items.map(getUnifiedItemKey)));
      return;
    }
    const found = visibleItems.find((item) => getUnifiedItemKey(item) === arg.event.id);
    if (!found) return;
    selectDate(arg.el.closest<HTMLElement>("[data-date]")?.dataset.date ?? getItemDateKey(found));
    // 패널이 닫히면 누른 칩으로 초점을 돌려주도록 먼저 칩에 초점을 둔다.
    const trigger = arg.el.matches("a, button, [tabindex]")
      ? arg.el
      : arg.el.querySelector<HTMLElement>("a, button, [tabindex]");
    trigger?.focus({ preventScroll: true });
    openItem(found);
  };

  const rangeChangeRef = useRef(onVisibleRangeChange);
  useInsertionEffect(() => {
    rangeChangeRef.current = onVisibleRangeChange;
  });
  const handleDatesSet = useCallback((arg: DatesSetArg) => {
    const next = { type: arg.view.type as CalendarGridView, title: formatPeriodTitle(arg) };
    setPeriod((current) => (current.type === next.type && current.title === next.title ? current : next));
    // 달력 칸은 UTC에 KST 벽시계를 넣으므로 실제 시각으로 되돌려 알린다. 끝은 다음 칸 시작이라 1ms 앞을 쓴다.
    rangeChangeRef.current?.(
      fromCalendarWallTime(arg.view.activeStart),
      new Date(fromCalendarWallTime(arg.view.activeEnd).getTime() - 1),
    );
  }, []);

  const navigate = (direction: "prev" | "next" | "today") => {
    const api = calendarRef.current?.getApi();
    if (!api) return;
    api[direction]();
    selectDate(api.getDate().toISOString().slice(0, 10));
  };
  // 주 보기는 창 높이에 맞춰 아래 끝까지 채운다(고정 680px이면 큰 화면에서 아래가 비었다).
  const gridRef = useRef<HTMLDivElement>(null);
  const [weekHeight, setWeekHeight] = useState<number | null>(null);
  useLayoutEffect(() => {
    if (!isActive || period.type !== "timeGridWeek") return;
    const columns = gridRef.current?.querySelectorAll<HTMLElement>(".fc-timegrid-col-events");
    if (!columns?.length) return;
    const measure = () => {
      const width = Math.min(...Array.from(columns, (element) => element.getBoundingClientRect().width));
      if (width > 0) setWeekCapacity(weekColumnCapacity(width));
    };
    measure();
    const observer = new ResizeObserver(measure);
    columns.forEach((column) => observer.observe(column));
    return () => observer.disconnect();
  }, [isActive, period.type, period.title]);
  // 그리기 전에 재서 680px로 먼저 그렸다가 늘어나는 깜빡임이 없게 한다. 창 크기·화면 영역 크기가 바뀌면 다시 잰다.
  useLayoutEffect(() => {
    if (view !== "timeGridWeek" || !isActive) return;
    const element = gridRef.current;
    if (!element) return;
    const scroller = nearestScroller(element);
    const page = element.closest<HTMLElement>("[data-calendar-page]") ?? element;
    const measure = () => {
      const above = page.getBoundingClientRect().top - scroller.getBoundingClientRect().top + scroller.scrollTop;
      setWeekHeight(weekFillHeight(scroller.clientHeight, above, page.offsetHeight, element.offsetHeight));
    };
    measure();
    window.addEventListener("resize", measure);
    // 월→주 전환 뒤 FullCalendar가 자리를 잡을 때(달력 크기 변화)도 다시 잰다. 같은 값이면 다시 그리지 않아 반복되지 않는다.
    const observer = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(measure);
    observer?.observe(scroller);
    observer?.observe(page);
    return () => {
      window.removeEventListener("resize", measure);
      observer?.disconnect();
    };
  }, [isActive, view]);
  const canQuickCreate = canUseQuickCreate(quickCreate);
  const isWeek = (period.type ?? view) === "timeGridWeek";
  const unit = isWeek ? "주" : "달";
  const hint = canQuickCreate && context
    ? isWeek
      ? "칸을 끌어서 시간을 정해 만들고, 항목을 끌어 날짜와 시간을 옮깁니다."
      : "칸을 누르거나 끌어서 만들고, 항목을 끌어 날짜를 옮깁니다."
    : canQuickCreate
      ? isWeek ? "칸을 끌어서 시간을 정해 만듭니다." : "칸을 누르거나 끌어서 만듭니다."
      : context
        ? isWeek ? "항목을 끌어 날짜와 시간을 옮깁니다." : "항목을 끌어 날짜를 옮깁니다."
        : null;
  // 월 7칸 × 100px를 확보하지 못하면 점 달력과 같은 날의 목록을 보인다.
  const gridDisplay = view === "timeGridWeek" ? "md:block" : "md:@min-[700px]:block";
  const iconButton = "inline-flex size-11 items-center justify-center rounded-md text-secondary-foreground fine-hover:size-8 transition-colors duration-[var(--duration-fast)] hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring motion-reduce:transition-none";

  return (
    <div
      ref={containerRef}
      className="@container flex flex-col md:gap-5"
      onPointerDownCapture={(event) => {
        const locked = (event.target as Element).closest<HTMLElement>(".calendar-event-locked");
        const reason = locked?.dataset.lockReason;
        lockedPressRef.current = reason
          ? { pointerId: event.pointerId, x: event.clientX, y: event.clientY, reason }
          : null;
      }}
      onPointerMoveCapture={(event) => {
        const press = lockedPressRef.current;
        if (!press || press.pointerId !== event.pointerId) return;
        if (Math.hypot(event.clientX - press.x, event.clientY - press.y) < 6) return;
        lockedPressRef.current = null;
        setNotice({ tone: "status", message: press.reason });
      }}
      onPointerUpCapture={() => {
        lockedPressRef.current = null;
      }}
      onPointerCancelCapture={() => {
        lockedPressRef.current = null;
      }}
    >
      {/* 기간 줄: 제목 · 이전/오늘/다음 · 유형 필터 */}
      <div className={cn("hidden flex-wrap items-center justify-between gap-3", view === "timeGridWeek" ? "md:flex" : "md:@min-[700px]:flex")}>
        <div className="flex min-w-0 items-center gap-1 touch:gap-2">
          <h2 className="mr-3 min-w-0 truncate text-lg/[26px] font-semibold tracking-title" data-calendar-title aria-live="polite">
            {period.title || <SkeletonBar className="my-[3px] h-5 w-36" />}
          </h2>
          <button type="button" onClick={() => navigate("prev")} aria-label={`이전 ${unit}`} className={iconButton}>
            <ChevronLeft className="size-4" strokeWidth={1.8} aria-hidden="true" />
          </button>
          <Button type="button" variant="outline" className="px-2.5" onClick={() => navigate("today")}>
            오늘
          </Button>
          <button type="button" onClick={() => navigate("next")} aria-label={`다음 ${unit}`} className={iconButton}>
            <ChevronRight className="size-4" strokeWidth={1.8} aria-hidden="true" />
          </button>
        </div>
        {filters}
      </div>

      <GroupCopyMoveDialog
        open={groupCopyMove !== null}
        studentName={groupCopyMove?.original.space.label ?? "이 학생"}
        onCancel={() => setGroupCopyMove(null)}
        onConfirm={() => {
          if (!groupCopyMove) return;
          setGroupCopyMove(null);
          void commitMove(groupCopyMove.original, groupCopyMove.request, { undoable: true, detachedGroupCopy: true });
        }}
      />
      {savingMove ? (
        <div role="status" className="mx-5 mb-3 flex min-h-10 items-center gap-2 rounded-touch bg-sidebar px-3.5 py-1.5 text-ui text-secondary-foreground md:mx-0 md:mb-0">
          <ButtonSpinner />
          옮긴 자리를 저장하는 중…
        </div>
      ) : null}
      {notice ? (
        <div
          role={notice.tone === "error" ? "alert" : "status"}
          className={cn(
            "mx-5 mb-3 flex min-h-10 flex-wrap items-center gap-2 rounded-touch text-ui md:mx-0 md:mb-0",
            notice.tone === "error"
              ? "bg-destructive-muted px-3.5 py-2 text-destructive"
              : "justify-between bg-sidebar py-1.5 pl-3.5 pr-2 text-foreground",
          )}
        >
          {notice.tone === "error" ? <TriangleAlert className="size-3.5 shrink-0" strokeWidth={1.8} aria-hidden="true" /> : null}
          <span className="min-w-0 flex-1 break-words">{notice.message}</span>
          <span className="flex items-center gap-1">
            {notice.tone === "status" && notice.undo ? (
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => {
                  const undo = notice.undo;
                  if (undo) void commitMove(undo.item, undo.request, { undoable: false });
                }}
              >
                되돌리기
              </Button>
            ) : null}
            <button
              type="button"
              onClick={() => setNotice(null)}
              aria-label="알림 닫기"
              className={cn(
                "inline-flex size-7 items-center justify-center rounded-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                notice.tone === "error" ? "hover:bg-background/60" : "text-secondary-foreground hover:bg-background hover:text-foreground",
              )}
            >
              <X className="size-3.5" strokeWidth={1.6} aria-hidden="true" />
            </button>
          </span>
        </div>
      ) : null}

      {/* 넓은 화면: FullCalendar 월·주 */}
      {/*
        FullCalendar는 서버에서 그리지 않고 브라우저에서 붙은 뒤에 그린다. 그 사이(새로고침 때 약 0.4초) 달력 자리가 비고
        아래 내용이 나중에 밀려 내려가지 않게 같은 높이의 빈 판을 둔다.
      */}
      <div
        ref={gridRef}
        className={cn("fc-custom fc-notion relative hidden", gridDisplay, canQuickCreate && "calendar-can-create")}
        style={period.type === null ? { minHeight: view === "timeGridWeek" ? (weekHeight ?? WEEK_PLACEHOLDER_CSS_HEIGHT) : MONTH_PLACEHOLDER_HEIGHT } : undefined}
        aria-label="통합 일정 달력"
      >
        {period.type === null ? (
          <div aria-hidden="true" className="absolute inset-0 grid grid-cols-7 overflow-hidden rounded-lg border border-border">
            {Array.from({ length: 7 }, (_, index) => (
              <div key={index} className="border-r border-border p-2 last:border-r-0">
                <SkeletonBar className="h-3 w-10" />
              </div>
            ))}
          </div>
        ) : null}
        <FullCalendarGrid
          calendarRef={calendarRef}
          initialView={view}
          initialDate={activeDate}
          slotEventOverlap={false}
          eventMinHeight={weekMinHeight}
          defaultTimedEventDuration="01:00:00"
          headerToolbar={false}
          timeZone={CALENDAR_TIME_ZONE}
          now={getCalendarNow}
          events={fcEvents}
          datesSet={handleDatesSet}
          eventClick={handleEventClick}
          eventContent={renderCalendarEventContent}
          eventDidMount={handleEventDidMount}
          eventAllow={allowSameSlotKind}
          eventDrop={handleMove}
          eventResize={handleMove}
          eventLongPressDelay={350}
          selectable={canQuickCreate}
          selectMirror
          selectLongPressDelay={350}
          unselectAuto={false}
          select={handleSelect}
          dateClick={handleDateClick}
          height={view === "timeGridWeek" ? (weekHeight ?? undefined) : "auto"}
          contentHeight={view === "timeGridWeek" && weekHeight === null ? WEEK_CONTENT_HEIGHT : undefined}
          eventDisplay="block"
          dayMaxEvents={3}
          moreLinkContent={renderMoreLink}
          dayCellContent={renderDayCell}
          dayHeaderContent={renderDayHeader}
          allDayText="종일"
          nowIndicator
          scrollTime="10:00:00"
          slotLabelContent={renderSlotLabel}
          dayHeaderFormat={DAY_HEADER_FORMAT}
          fixedWeekCount={false}
        />
      </div>
      {hint ? <p className={cn("hidden text-xs text-muted-foreground", gridDisplay)}>{hint}</p> : null}

      {/* 좁은 화면: 작은 월 달력과 고른 날 목록(MobileCalendarMonth) */}
      <div className={view === "timeGridWeek" ? "hidden" : "md:@min-[700px]:hidden"}>
        <MobileMonthView
          items={visibleItems}
          showSpaceContext={showSpaceContext}
          showStudentChip={showStudentChip}
          onVisibleRangeChange={isActive && view === "dayGridMonth" ? onVisibleRangeChange : undefined}
          onOpenItem={openItem}
          onCreateForDay={canQuickCreate ? (date, trigger) => setQuickSelection({
            selection: createDaySelection(date),
            anchor: getQuickCreateAnchor(trigger),
            trigger,
          }) : undefined}
          filters={mobileFilters}
          selectedDate={activeDate}
          onSelectedDateChange={selectDate}
        />
      </div>

      {openGroup ? (
        <Dialog open onOpenChange={(open) => { if (!open) setOpenGroup(null); }}>
          <DialogContent
            aria-describedby={undefined}
            onCloseAutoFocus={(event) => {
              const choice = groupChoice.current;
              if (!choice) return;
              // 목록이 닫힌 뒤 상세가 초점을 받는다. 상세를 닫으면 묶음으로 돌아간다.
              event.preventDefault();
              groupTrigger.current?.focus({ preventScroll: true });
              openItem(choice);
            }}
          >
            <DialogTitle className="mb-3">
              {groupDay && !multipleDays ? `${formatDayHeading(groupDay)} · ` : ""}겹친 일정 {groupItems.length}개
            </DialogTitle>
            {!groupItems.length ? <p className="text-ui text-muted-foreground">이 시간에 남아 있는 일정이 없습니다.</p> : null}
            <ul>
              {groupItems.map((item) => (
                <CalendarAgendaRow
                  key={getUnifiedItemKey(item)}
                  item={item}
                  showSpaceContext={showSpaceContext}
                  showStudentChip={showStudentChip}
                  showTimeRange
                  showDate={multipleDays}
                  onOpen={(choice) => {
                    groupChoice.current = choice;
                    setOpenGroup(null);
                  }}
                />
              ))}
            </ul>
          </DialogContent>
        </Dialog>
      ) : null}

      {quickSelection && quickCreate ? (
        <CalendarQuickCreate
          selection={quickSelection.selection}
          anchor={quickSelection.anchor}
          options={quickCreate}
          onCreated={(item) => onItemUpdated?.(item)}
          onClose={closeQuickCreate}
        />
      ) : null}

      {context ? (
        <p className="sr-only">
          권한이 있는 일정·레슨·노트는 끌어서 날짜를 옮길 수 있습니다. 키보드로는 항목을 열어 상세에서 날짜를 바꿉니다.
        </p>
      ) : null}

      {/* 상세 패널 */}
      <UnifiedItemDetailPanel
        item={selectedItem}
        open={panelOpen && isActive}
        onOpenChange={setPanelOpen}
        onItemChange={setSelectedItem}
        returnTo={returnTo}
        showSpaceContext={showSpaceContext}
        canManageEvents={canManageEvents}
        canManageLessons={canManageLessons}
        onItemUpdated={onItemUpdated}
        onItemRemoved={onItemRemoved}
        viewer={editContext}
      />
    </div>
  );
}
