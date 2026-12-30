import { toKstDateInputValue } from "@/lib/date-input";
import { isSubmissionSettled } from "@/lib/assignment-submission";
import { ASSIGNMENT_TASK_SUBTYPE, type UnifiedItem } from "@/lib/utils/unifiedItemUtils";
import type { StudentHomeArrival } from "@/lib/student-home-arrivals";

export type StudentTodaySummary = {
  nextCue: UnifiedItem | null;
  /** 아직 제출하지 않았는데 마감이 지난 관리자 과제(마감이 가까웠던 순). */
  overdueTasks: UnifiedItem[];
  /** 아직 제출하지 않은 과제 중 7일 안에 마감되거나 마감이 없는 것(마감이 가까운 순). */
  upcomingTasks: UnifiedItem[];
  feedbackItems: UnifiedItem[];
  answeredQnaItems: UnifiedItem[];
  waitingAssignment: UnifiedItem | null;
  openQnaItems: UnifiedItem[];
};

function newestFirst(a: UnifiedItem, b: UnifiedItem) {
  return b.date.getTime() - a.date.getTime();
}

function oldestFirst(a: UnifiedItem, b: UnifiedItem) {
  return a.date.getTime() - b.date.getTime();
}

const DUE_TASK_WINDOW_MS = 7 * 24 * 60 * 60 * 1000;

/** 미제출 과제 항목의 마감 시각. 마감이 없으면 null. */
export function getAssignmentTaskDueAt(item: UnifiedItem): Date | null {
  const raw = item.metadata.dueAt;
  if (typeof raw !== "string" && !(raw instanceof Date)) return null;
  const date = new Date(raw);
  return Number.isFinite(date.getTime()) ? date : null;
}

export function isAssignmentTaskItem(item: UnifiedItem): boolean {
  return item.type === "ASSIGNMENT" && item.subType === ASSIGNMENT_TASK_SUBTYPE;
}

function feedbackCount(item: UnifiedItem): number {
  const count = item.metadata.feedbackCount;
  return typeof count === "number" && Number.isFinite(count) ? count : 0;
}

/** 피드백이 있거나 Stann이 확인함으로 표시한 제출은 더 이상 "피드백 대기"가 아니다. */
function isSettled(item: UnifiedItem): boolean {
  const reviewedAt = item.metadata.reviewedAt;
  return isSubmissionSettled({
    feedbackCount: feedbackCount(item),
    reviewedAt: typeof reviewedAt === "string" && reviewedAt ? reviewedAt : null,
  });
}

export function getStudentTodaySummary(
  items: UnifiedItem[],
  referenceTime: Date,
): StudentTodaySummary {
  const futureEvents = items
    .filter(
      (item) =>
        item.type === "EVENT" && item.date.getTime() >= referenceTime.getTime(),
    )
    .sort(oldestFirst);
  const nextCue =
    futureEvents.find((item) => item.subType === "LESSON") ??
    futureEvents[0] ??
    null;

  const assignments = items
    .filter((item) => item.type === "ASSIGNMENT" && !isAssignmentTaskItem(item))
    .sort(newestFirst);
  const now = referenceTime.getTime();
  const tasks = items
    .filter(isAssignmentTaskItem)
    .map((item) => ({ item, due: getAssignmentTaskDueAt(item)?.getTime() ?? null }))
    .sort((a, b) => (a.due ?? Number.MAX_SAFE_INTEGER) - (b.due ?? Number.MAX_SAFE_INTEGER));
  const overdueTasks = tasks
    .filter(({ due }) => due !== null && due < now)
    .slice(-3)
    .map(({ item }) => item);
  const upcomingTasks = tasks
    .filter(({ due }) => due === null || (due >= now && due <= now + DUE_TASK_WINDOW_MS))
    .slice(0, 3)
    .map(({ item }) => item);
  const qnaItems = items.filter((item) => item.type === "QNA").sort(newestFirst);

  return {
    nextCue,
    overdueTasks,
    upcomingTasks,
    feedbackItems: assignments.filter((item) => feedbackCount(item) > 0).slice(0, 3),
    answeredQnaItems: qnaItems
      .filter((item) => item.subType === "ANSWERED")
      .slice(0, 3),
    waitingAssignment:
      assignments.find((item) => !isSettled(item)) ?? null,
    openQnaItems: qnaItems.filter((item) => item.subType === "OPEN").slice(0, 3),
  };
}

// ─── 홈(오늘) 화면 파생 데이터 ─────────────────────────────
// 화면은 render 중 현재 시각을 읽지 않고 서버가 넘긴 referenceTime만 기준으로 삼는다.
// 날짜 경계는 실행 환경과 무관하게 KST(UTC+9) 달력 날짜로 계산한다.

const KST_OFFSET_MS = 9 * 60 * 60 * 1000;
const DAY_MS = 24 * 60 * 60 * 1000;
const DATE_KEY_PATTERN = /^\d{4}-\d{2}-\d{2}$/u;

/** KST 달력 날짜 키(YYYY-MM-DD). */
export function toKstDayKey(date: Date): string {
  return toKstDateInputValue(date);
}

/** 날짜 키에 일 수를 더한다. 키는 KST 달력 날짜이므로 UTC 산술로 충분하다. */
export function addDaysToDayKey(dayKey: string, days: number): string {
  const base = Date.parse(`${dayKey}T00:00:00.000Z`);
  return new Date(base + days * DAY_MS).toISOString().slice(0, 10);
}

/** 날짜 키의 KST 자정 시각. 화면에서 요일·날짜를 표시할 때 쓴다. */
export function kstDayKeyToDate(dayKey: string): Date {
  return new Date(Date.parse(`${dayKey}T00:00:00.000Z`) - KST_OFFSET_MS);
}

export function isAllDayItem(item: UnifiedItem): boolean {
  return item.metadata.allDay === true;
}

/** 일정이 시작하는 KST 날짜와 끝나는 날짜(포함)를 구한다. */
export function eventDayRange(item: UnifiedItem): { start: string; end: string } {
  if (isAllDayItem(item)) {
    const startRaw = item.metadata.allDayStartDate;
    const endRaw = item.metadata.allDayEndDate;
    const start = typeof startRaw === "string" && DATE_KEY_PATTERN.test(startRaw)
      ? startRaw
      : toKstDayKey(item.date);
    // iCal 종일 일정의 종료 날짜는 배타적이다.
    const endExclusive = typeof endRaw === "string" && DATE_KEY_PATTERN.test(endRaw) && endRaw > start
      ? endRaw
      : addDaysToDayKey(start, 1);
    return { start, end: addDaysToDayKey(endExclusive, -1) };
  }
  const start = toKstDayKey(item.date);
  const endTime = item.endDate?.getTime();
  if (endTime === undefined || endTime <= item.date.getTime()) return { start, end: start };
  const end = toKstDayKey(new Date(endTime - 1));
  return { start, end: end < start ? start : end };
}

export type AgendaEntryKind = "allDay" | "timed" | "note";

export type AgendaEntry = {
  item: UnifiedItem;
  kind: AgendaEntryKind;
  /** 오늘보다 앞서 시작해 오늘까지 이어지는 일정 */
  continued: boolean;
};

const KIND_ORDER: Record<AgendaEntryKind, number> = { allDay: 0, timed: 1, note: 2 };

function compareAgenda(a: AgendaEntry, b: AgendaEntry) {
  if (a.kind !== b.kind) return KIND_ORDER[a.kind] - KIND_ORDER[b.kind];
  if (a.kind === "timed" && a.continued !== b.continued) return a.continued ? -1 : 1;
  const byTime = a.item.date.getTime() - b.item.date.getTime();
  return byTime !== 0 ? byTime : a.item.title.localeCompare(b.item.title, "ko");
}

/** 오늘(KST)의 일정과 오늘 날짜 노트를 종일 → 시간순 → 노트 순서로 정렬한다. */
export function getStudentTodayAgenda(items: UnifiedItem[], referenceTime: Date): AgendaEntry[] {
  const today = toKstDayKey(referenceTime);
  const entries: AgendaEntry[] = [];
  for (const item of items) {
    if (item.type === "EVENT") {
      const range = eventDayRange(item);
      if (range.start > today || range.end < today) continue;
      entries.push({
        item,
        kind: isAllDayItem(item) ? "allDay" : "timed",
        continued: range.start < today,
      });
    } else if (item.type === "NOTE" && toKstDayKey(item.date) === today) {
      entries.push({ item, kind: "note", continued: false });
    }
  }
  return entries.sort(compareAgenda);
}

export type UpcomingDayGroup = {
  dayKey: string;
  /** 오늘 기준 며칠 뒤인지(1 = 내일) */
  offset: number;
  entries: AgendaEntry[];
};

export type StudentUpcomingSchedule = {
  groups: UpcomingDayGroup[];
  /** 기간 안의 전체 일정 수(표시 한도로 잘린 항목 포함) */
  totalCount: number;
  shownCount: number;
};

/** 내일부터 days일 동안 시작하는 일정을 날짜별로 묶고, 전체 행 수를 limit으로 제한한다. */
export function getStudentUpcomingSchedule(
  items: UnifiedItem[],
  referenceTime: Date,
  { days = 7, limit = 8 }: { days?: number; limit?: number } = {},
): StudentUpcomingSchedule {
  const today = toKstDayKey(referenceTime);
  const first = addDaysToDayKey(today, 1);
  const last = addDaysToDayKey(today, days);
  const entries = items
    .filter((item) => item.type === "EVENT")
    .map((item) => ({ item, dayKey: eventDayRange(item).start }))
    .filter(({ dayKey }) => dayKey >= first && dayKey <= last)
    .map(({ item, dayKey }) => ({
      dayKey,
      entry: { item, kind: isAllDayItem(item) ? "allDay" : "timed", continued: false } as AgendaEntry,
    }))
    .sort((a, b) => (a.dayKey === b.dayKey ? compareAgenda(a.entry, b.entry) : a.dayKey < b.dayKey ? -1 : 1));

  const shown = entries.slice(0, Math.max(0, limit));
  const groups: UpcomingDayGroup[] = [];
  for (const { dayKey, entry } of shown) {
    const current = groups.at(-1);
    if (current?.dayKey === dayKey) {
      current.entries.push(entry);
    } else {
      const offset = Math.round(
        (Date.parse(`${dayKey}T00:00:00.000Z`) - Date.parse(`${today}T00:00:00.000Z`)) / DAY_MS,
      );
      groups.push({ dayKey, offset, entries: [entry] });
    }
  }
  return { groups, totalCount: entries.length, shownCount: shown.length };
}

export type RecentNote = {
  item: UnifiedItem;
  preview: string;
};

/** 노트 날짜가 가까운 순서로 최근 노트를 고른다. 아직 오지 않은 날짜의 노트는 뒤로 미룬다. */
export function getStudentRecentNotes(
  items: UnifiedItem[],
  referenceTime: Date,
  limit = 5,
): RecentNote[] {
  const today = toKstDayKey(referenceTime);
  const notes = items.filter((item) => item.type === "NOTE");
  const isFuture = (item: UnifiedItem) => toKstDayKey(item.date) > today;
  return notes
    .sort((a, b) => {
      const futureA = isFuture(a);
      const futureB = isFuture(b);
      if (futureA !== futureB) return futureA ? 1 : -1;
      // 지난 노트는 최근 순, 앞으로의 노트는 가까운 순.
      return futureA ? oldestFirst(a, b) : newestFirst(a, b);
    })
    .slice(0, Math.max(0, limit))
    .map((item) => ({
      item,
      preview: typeof item.metadata.preview === "string" ? item.metadata.preview.trim() : "",
    }));
}

/** 같은 창에 열어 둔 홈에서도 방금 답한 설문을 걷는다. */
export const SURVEY_ANSWERED_EVENT = "portal:survey-answered";
export type HomeSurvey = { id: string; title: string; closesAt: Date | null };
export type StudentTodoStatus = "taskOverdue" | "taskDue";

/**
 * 홈 "오늘 할 것" 한 줄(캔버스 Simplify1216 ④): 낼 과제·답할 설문 또는 도착한 피드백(과제·디깅)·답변.
 * 기다리는 쪽(피드백 대기 제출·답변 대기 질문)은 학생이 할 일이 아니어서 두지 않는다.
 */
export type StudentTodoEntry =
  | { kind: "survey"; survey: HomeSurvey }
  | { kind: "task"; item: UnifiedItem; status: StudentTodoStatus }
  | { kind: "arrival"; arrival: StudentHomeArrival };

/** 이 시간 안에 마감되는 과제는 도착한 피드백·답변보다 앞에 둔다. */
export const NEAR_DUE_MS = 3 * 24 * 60 * 60 * 1000;

/**
 * 오늘 할 것 순서: 늦은 과제 → 곧 마감(3일 안) 과제 → 도착한 피드백·답변(실제 도착 시각, 최신 위) → 나머지 낼 과제.
 * 과제와 설문은 함께 마감이 가까운 순으로 두고 마감이 없으면 맨 뒤다.
 */
export function getStudentTodoEntries(
  summary: Pick<StudentTodaySummary, "overdueTasks" | "upcomingTasks">,
  arrivals: readonly StudentHomeArrival[],
  referenceTime: Date,
  limit = 6,
  surveys: readonly HomeSurvey[] = [],
): StudentTodoEntry[] {
  const near = referenceTime.getTime() + NEAR_DUE_MS;
  const upcoming = [
    ...summary.upcomingTasks.map((item) => ({
      due: getAssignmentTaskDueAt(item)?.getTime() ?? Number.MAX_SAFE_INTEGER,
      entry: { kind: "task", item, status: "taskDue" } as const,
    })),
    ...surveys.map((survey) => ({
      due: survey.closesAt?.getTime() ?? Number.MAX_SAFE_INTEGER,
      entry: { kind: "survey", survey } as const,
    })),
  ].sort((a, b) => a.due - b.due);
  return [
    ...summary.overdueTasks.map((item): StudentTodoEntry => ({ kind: "task", item, status: "taskOverdue" })),
    ...upcoming.filter(({ due }) => due <= near).map(({ entry }) => entry),
    ...[...arrivals]
      .sort((a, b) => b.arrivedAt.getTime() - a.arrivedAt.getTime())
      .map((arrival): StudentTodoEntry => ({ kind: "arrival", arrival })),
    ...upcoming.filter(({ due }) => due > near).map(({ entry }) => entry),
  ].slice(0, Math.max(0, limit));
}

const EVENT_KIND_LABELS: Record<string, string> = {
  LESSON: "레슨",
  PRACTICE: "연습",
  GIG: "공연",
  NOTE: "메모",
};

/** 홈 일정 행의 짧은 유형 이름. 외부 캘린더 일정은 출처 이름을 쓴다. */
export function describeAgendaKind(item: UnifiedItem): string {
  if (item.type === "NOTE") return "노트";
  if (item.source.kind !== "PORTAL") return item.source.label;
  return EVENT_KIND_LABELS[item.subType ?? ""] ?? "일정";
}
