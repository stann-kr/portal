/**
 * @file src/lib/pane-views.ts
 * @description 노트 옆 보조 칸의 보기 종류(지난 노트·학생 요약·과제·일정), 진입점별 켜기/끄기,
 * 7일 일정 KST 구간 검증, 빈 상태·잘림 계산을 모은 순수 모듈.
 */
import { toKstDateInputValue } from "@/lib/date-input";
import { getSearchableDocumentText } from "@/lib/document-search";
import { validNoteMemoDate } from "@/lib/note-memo-date";
import { getNoteCalendarDateKey } from "@/lib/calendar-interaction";
import type { UnifiedItem } from "@/lib/utils/unifiedItemUtils";

export const AUXILIARY_PANE_KINDS = ["note", "student", "submissions", "agenda"] as const;
export type AuxiliaryPaneKind = (typeof AUXILIARY_PANE_KINDS)[number];

export const AUXILIARY_PANE_LABELS: Readonly<Record<AuxiliaryPaneKind, string>> = {
  note: "지난 노트",
  student: "학생 요약",
  submissions: "과제",
  agenda: "일정",
};

/**
 * 각 보조 보기 종류의 진입점·서버 허용 스위치.
 * 특정 보기에서 문제가 생기면 해당 종류만 false로 꺼서 그 입구와 서버 응답만 되돌릴 수 있다.
 */
export const AUXILIARY_PANE_KIND_ENABLED: Readonly<Record<AuxiliaryPaneKind, boolean>> = {
  note: true,
  student: true,
  submissions: true,
  agenda: true,
};

export type AuxiliaryPaneOverrides = Partial<Record<AuxiliaryPaneKind, boolean>>;

export function isAuxiliaryPaneKind(value: unknown): value is AuxiliaryPaneKind {
  return typeof value === "string" && (AUXILIARY_PANE_KINDS as readonly string[]).includes(value);
}

export function isAuxiliaryPaneKindEnabled(
  kind: AuxiliaryPaneKind,
  overrides?: AuxiliaryPaneOverrides,
): boolean {
  if (overrides && typeof overrides[kind] === "boolean") return overrides[kind];
  return AUXILIARY_PANE_KIND_ENABLED[kind];
}

export function enabledAuxiliaryPaneKinds(
  overrides?: AuxiliaryPaneOverrides,
): AuxiliaryPaneKind[] {
  return AUXILIARY_PANE_KINDS.filter((kind) => isAuxiliaryPaneKindEnabled(kind, overrides));
}

/** 켜진 보조 보기 중 기본으로 열 종류를 고른다. 모두 꺼져 있으면 null을 돌려준다. */
export function resolveDefaultAuxiliaryPaneKind(
  overrides?: AuxiliaryPaneOverrides,
): AuxiliaryPaneKind | null {
  const enabled = enabledAuxiliaryPaneKinds(overrides);
  if (enabled.length === 0) return null;
  return enabled.includes("note") ? "note" : enabled[0]!;
}

export const STUDENT_MEMO_PREVIEW_MAX_CHARS = 240;
export const SUBMISSION_LIST_LIMIT = 15;
export const STUDENT_SUMMARY_RECENT_SUBMISSIONS_LIMIT = 5;
export const AGENDA_WINDOW_DAYS = 7;
export const AGENDA_MAX_OFFSET_DAYS = 365;
export const AGENDA_MAX_ITEMS = 100;

const DAY_MS = 24 * 60 * 60 * 1_000;

function keyToUtcMs(dateKey: string): number {
  return Date.parse(`${dateKey}T00:00:00Z`);
}

function utcMsToKey(value: number): string {
  return new Date(value).toISOString().slice(0, 10);
}

export function shiftKstDateKey(dateKey: string, days: number): string {
  return utcMsToKey(keyToUtcMs(dateKey) + days * DAY_MS);
}

export function kstDayDiff(fromKey: string, toKey: string): number {
  return Math.round((keyToUtcMs(toKey) - keyToUtcMs(fromKey)) / DAY_MS);
}

/** 일요일(0) 시작 7일 주의 시작 날짜 키(YYYY-MM-DD). */
export function kstWeekStartKey(dateKey: string): string {
  const weekday = new Date(keyToUtcMs(dateKey)).getUTCDay();
  return shiftKstDateKey(dateKey, -weekday);
}

export function kstWeekDateKeys(startKey: string): string[] {
  return Array.from({ length: AGENDA_WINDOW_DAYS }, (_, index) => shiftKstDateKey(startKey, index));
}

export type ResolvedAgendaRange = {
  startKey: string;
  endKey: string;
  todayKey: string;
  days: string[];
  start: Date;
  end: Date;
};

/**
 * 7일 일정 조회 기간을 검증하고 KST 자정 경계(00:00:00.000 ~ 23:59:59.999 +09:00)로 계산한다.
 * 날짜 형식이 틀리거나 허용 오프셋(±365일)을 넘으면 null을 돌려주어 fail-closed 한다.
 */
export function resolveAgendaWeekRange(
  startDateKey: string | null | undefined,
  referenceTime: Date = new Date(),
): ResolvedAgendaRange | null {
  if (!Number.isFinite(referenceTime.getTime())) return null;
  const todayKey = toKstDateInputValue(referenceTime);
  let startKey: string;
  if (startDateKey === null || startDateKey === undefined || startDateKey === "") {
    startKey = kstWeekStartKey(todayKey);
  } else {
    const valid = validNoteMemoDate(startDateKey);
    if (!valid) return null;
    startKey = valid;
  }

  if (Math.abs(kstDayDiff(todayKey, startKey)) > AGENDA_MAX_OFFSET_DAYS) {
    return null;
  }

  const endKey = shiftKstDateKey(startKey, AGENDA_WINDOW_DAYS - 1);
  const start = new Date(`${startKey}T00:00:00.000+09:00`);
  const end = new Date(`${endKey}T23:59:59.999+09:00`);
  if (!Number.isFinite(start.getTime()) || !Number.isFinite(end.getTime())) return null;

  return {
    startKey,
    endKey,
    todayKey,
    days: kstWeekDateKeys(startKey),
    start,
    end,
  };
}

/** 7일 이동 시 허용 범위(±365일) 안인지 확인한다. */
export function canShiftAgendaWeek(startKey: string, deltaDays: number, todayKey: string): boolean {
  const validStart = validNoteMemoDate(startKey);
  const validToday = validNoteMemoDate(todayKey);
  if (!validStart || !validToday) return false;
  const nextKey = shiftKstDateKey(validStart, deltaDays);
  return Math.abs(kstDayDiff(validToday, nextKey)) <= AGENDA_MAX_OFFSET_DAYS;
}

/** KST 날짜 키 계산(캘린더와 동일: 노트는 지정 날짜, 종일은 시작일, 나머지는 KST 시각 기준). */
export function resolveAgendaItemDateKey(item: UnifiedItem): string {
  if (item.type === "NOTE") return getNoteCalendarDateKey(item);
  const allDayStart = item.metadata.allDayStartDate;
  if (item.metadata.allDay === true && typeof allDayStart === "string" && /^\d{4}-\d{2}-\d{2}$/u.test(allDayStart)) {
    return allDayStart;
  }
  return toKstDateInputValue(new Date(item.date));
}

/** 기간에 속한 항목만 남기고 7일 버킷으로 묶는다(자정 KST 경계 보정 포함). */
export function filterAgendaItemsToDays(
  items: readonly UnifiedItem[],
  days: readonly string[],
): UnifiedItem[] {
  const daySet = new Set(days);
  return items.filter((item) => daySet.has(resolveAgendaItemDateKey(item)));
}

export type TextPreviewResult = {
  text: string;
  truncated: boolean;
};

/** 서로게이트 쌍을 깨뜨리지 않고 지정 글자 수에서 안전하게 자른다. */
export function truncatePlainText(
  text: string,
  maxChars: number = STUDENT_MEMO_PREVIEW_MAX_CHARS,
): TextPreviewResult {
  const normalized = text.trim();
  if (!normalized || maxChars <= 0) return { text: "", truncated: false };
  const chars = Array.from(normalized);
  if (chars.length <= maxChars) return { text: normalized, truncated: false };
  return {
    text: `${chars.slice(0, maxChars).join("").trimEnd()}…`,
    truncated: true,
  };
}

/** HTML 메모에서 안전한 평문 미리보기와 잘림 여부를 만든다. 내용이 비어 있으면 null. */
export function createStudentMemoPreview(
  contentHtml: string | null | undefined,
  maxChars: number = STUDENT_MEMO_PREVIEW_MAX_CHARS,
): TextPreviewResult | null {
  if (!contentHtml) return null;
  const plain = getSearchableDocumentText(contentHtml);
  if (!plain) return null;
  return truncatePlainText(plain, maxChars);
}

/** 보조 보기별 빈 상태 문구. */
export const PANE_EMPTY_MESSAGES = {
  note: "열 수 있는 지난 개인 노트가 없습니다.",
  studentNextLesson: "예정된 레슨이 없습니다.",
  studentSubmissions: "아직 제출한 과제가 없습니다.",
  studentMemo: "남겨 둔 학생 전체 메모가 없습니다.",
  submissions: "제출한 과제가 없습니다.",
  submissionFeedbacks: "아직 피드백이 없습니다.",
  submissionAcknowledged: "피드백 없이 확인함으로 표시한 제출입니다.",
  submissionEmptyBody: "제출된 글이나 미디어 링크가 없습니다.",
  agenda: "이 7일 동안 등록된 일정이 없습니다.",
  groupMembers: "선택할 수 있는 수강 중인 그룹 멤버가 없습니다.",
} as const;
