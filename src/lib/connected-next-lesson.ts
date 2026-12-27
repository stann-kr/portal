/**
 * 학생에게 연결한 바깥 캘린더의 가장 가까운 일정을 학생별로 찾는다. 연결된 일정은 모두 레슨으로 센다(2026-11-03 사용자 결정).
 * - 관리자 양방향 동기화: 매핑에 연결된 학생 일정(calendar_events)과 원격 반복 일정 사본(calendar_remote_series)
 * - 그룹 캘린더: 그룹 일정 원본에 연결된 멤버 사본(calendar_events.group_event_id)과 그룹 캘린더의 반복 일정 사본
 * - 학생 공개 iCal 구독: 저장하지 않으므로 그때 읽는다(실패하면 건너뛴다)
 */
import { and, asc, eq, gte, isNotNull, lt, min, ne, sql } from "drizzle-orm";
import type { DrizzleDb } from "@/db/client";
import {
  calendarConnections,
  calendarEvents,
  calendarMappings,
  calendarRemoteSeries,
  calendarSyncLinks,
  externalCalendarSubscriptions,
  lessonGroupMembers,
  profiles,
} from "@/db/schema";
import { DELETED_FINGERPRINT } from "@/lib/calendar-sync/engine";
import { activeStudentProfileCondition } from "@/lib/student-status";
import { seriesStartsByMapping, loadRemoteSeriesItems } from "@/lib/calendar-sync/remote-series-items";
import type { UnifiedItemsQueryInput } from "@/lib/unified-items-query";
import type { TodayLessonEntry } from "@/lib/admin-work-inbox";
import type { UnifiedItem } from "@/lib/utils/unifiedItemUtils";

/** 이보다 먼 일정은 "다음 레슨"으로 보지 않는다. */
export const CONNECTED_NEXT_LESSON_WINDOW_DAYS = 90;

export type FetchSubscribedItems = (studentId: string, input: UnifiedItemsQueryInput) => Promise<UnifiedItem[]>;

function keepEarliest(target: Map<string, Date>, studentId: string, date: Date | null | undefined): void {
  if (!date || !Number.isFinite(date.getTime())) return;
  const current = target.get(studentId);
  if (!current || date.getTime() < current.getTime()) target.set(studentId, date);
}

type QueueRange = { from: Date; to: Date };

/** 90일 안의 다음 수업과 업무함에 쓸 모든 시작 시각을 한 번에 모은다. */
function lessonTimes(referenceTime: Date, range?: QueueRange) {
  const start = range?.from ?? referenceTime;
  const end = new Date(referenceTime.getTime() + CONNECTED_NEXT_LESSON_WINDOW_DAYS * 86_400_000);
  const next = new Map<string, Date>();
  const queue = new Map<string, TodayLessonEntry>();
  const add = (studentId: string, at: Date) => {
    if (!Number.isFinite(at.getTime()) || at < start || at >= end) return;
    if (at >= referenceTime) keepEarliest(next, studentId, at);
    if (range && at < range.to) {
      const id = `connected:${studentId}:${at.getTime()}`;
      queue.set(id, { id, studentId, at });
    }
  };
  return { start, end, add, result: () => ({ next, lessons: [...queue.values()] }) };
}

/**
 * `fetchSubscribedItems`가 null이면 공개 iCal 구독(바깥 HTTP 요청)은 건너뛰고 DB에 있는 연결 일정만 센다.
 * 바깥 요청은 느릴 수 있어(최대 수 초) 화면 첫 응답을 막지 않게 `querySubscribedNextEvents`로 따로 읽는다.
 */
export async function queryConnectedNextEvents(
  db: DrizzleDb,
  referenceTime: Date,
  fetchSubscribedItems: FetchSubscribedItems | null,
): Promise<Map<string, Date>> {
  const [{ next }, subscribed] = await Promise.all([
    queryConnectedLessonSchedule(db, referenceTime),
    fetchSubscribedItems ? querySubscribedNextEvents(db, referenceTime, fetchSubscribedItems) : null,
  ]);
  subscribed?.forEach((date, id) => keepEarliest(next, id, date));
  return next;
}

export async function queryConnectedLessonSchedule(db: DrizzleDb, referenceTime: Date, range?: QueueRange) {
  const times = lessonTimes(referenceTime, range);
  // 업무함 기간만 시작 시각별로 나누고, 그 뒤는 학생별 최소 시각 하나만 읽는다.
  const slots = range ? [sql`CASE WHEN ${calendarEvents.startTime} < ${range.to.getTime() / 1000} THEN ${calendarEvents.startTime} END`] : [];
  const [syncedRows, groupCopyRows, seriesStudentRows, groupSeriesMemberRows] = await Promise.all([
    db
      .select({ studentId: calendarMappings.studentId, startTime: min(calendarEvents.startTime) })
      .from(calendarSyncLinks)
      .innerJoin(calendarMappings, eq(calendarMappings.id, calendarSyncLinks.mappingId))
      .innerJoin(
        calendarEvents,
        and(eq(calendarEvents.id, calendarSyncLinks.localId), eq(calendarEvents.userId, calendarMappings.studentId)),
      )
      .where(and(
        eq(calendarSyncLinks.localKind, "EVENT"),
        ne(calendarSyncLinks.localFingerprint, DELETED_FINGERPRINT),
        gte(calendarEvents.startTime, times.start),
        lt(calendarEvents.startTime, times.end),
      ))
      .groupBy(calendarMappings.studentId, ...slots),
    db
      .select({ studentId: calendarEvents.userId, startTime: min(calendarEvents.startTime) })
      .from(calendarEvents)
      .innerJoin(
        calendarSyncLinks,
        and(eq(calendarSyncLinks.localId, calendarEvents.groupEventId), eq(calendarSyncLinks.localKind, "EVENT")),
      )
      .innerJoin(calendarMappings, and(eq(calendarMappings.id, calendarSyncLinks.mappingId), isNotNull(calendarMappings.groupId)))
      .where(and(
        ne(calendarSyncLinks.localFingerprint, DELETED_FINGERPRINT),
        gte(calendarEvents.startTime, times.start),
        lt(calendarEvents.startTime, times.end),
      ))
      .groupBy(calendarEvents.userId, ...slots),
    db
      .selectDistinct({ studentId: profiles.id, mappingId: calendarMappings.id })
      .from(calendarRemoteSeries)
      .innerJoin(calendarMappings, eq(calendarMappings.id, calendarRemoteSeries.mappingId))
      .innerJoin(profiles, eq(profiles.id, calendarMappings.studentId))
      .where(activeStudentProfileCondition()),
    db
      .selectDistinct({ studentId: profiles.id, mappingId: calendarMappings.id })
      .from(calendarRemoteSeries)
      .innerJoin(calendarMappings, eq(calendarMappings.id, calendarRemoteSeries.mappingId))
      .innerJoin(lessonGroupMembers, eq(lessonGroupMembers.groupId, calendarMappings.groupId))
      .innerJoin(profiles, eq(profiles.id, lessonGroupMembers.studentId))
      .where(activeStudentProfileCondition()),
  ]);
  for (const row of [...syncedRows, ...groupCopyRows]) {
    if (row.studentId && row.startTime) times.add(row.studentId, row.startTime);
  }
  const recipients = [...seriesStudentRows, ...groupSeriesMemberRows];
  const dates = await seriesStartsByMapping(db, [...new Set(recipients.map((row) => row.mappingId))], times);
  for (const row of recipients) {
    for (const date of dates.get(row.mappingId) ?? []) times.add(row.studentId, date);
  }
  return times.result();
}

/** 학생 공개 iCal 구독에서만 가장 가까운 앞으로의 일정을 학생별로 찾는다(바깥 요청, 실패한 학생은 건너뛴다). */
export async function querySubscribedNextEvents(
  db: DrizzleDb,
  referenceTime: Date,
  fetchSubscribedItems: FetchSubscribedItems,
): Promise<Map<string, Date>> {
  return (await querySubscribedLessonSchedule(db, referenceTime, fetchSubscribedItems)).next;
}

export async function querySubscribedLessonSchedule(
  db: DrizzleDb, referenceTime: Date, fetchSubscribedItems: FetchSubscribedItems, range?: QueueRange,
) {
  const times = lessonTimes(referenceTime, range);
  const subscriptionRows = await db
    .selectDistinct({ studentId: externalCalendarSubscriptions.studentId })
    .from(externalCalendarSubscriptions);
  const results = await Promise.all(subscriptionRows.map(async ({ studentId }) => {
    try {
      const items = await fetchSubscribedItems(studentId, {
        start: times.start.toISOString(),
        end: times.end.toISOString(),
        types: ["EVENT"],
      });
      return { studentId, items };
    } catch {
      return { studentId, items: [] };
    }
  }));
  for (const { studentId, items } of results) {
    for (const item of items) times.add(studentId, new Date(item.date));
  }
  return times.result();
}

/** 학생 상세 레슨 일정에 함께 보이는 연결된 캘린더 일정(읽기 전용). */
export type ConnectedLesson = { id: string; title: string; scheduledAt: Date; sourceLabel: string };

const PROVIDER_LABEL = { GOOGLE: "Google Calendar", ICLOUD: "iCloud Calendar" } as const;

/**
 * 한 학생의 연결된 캘린더에서 앞으로 90일 일정을 가까운 순서로 모은다.
 * `fetchSubscribedItems`가 null이면 공개 iCal 구독(바깥 요청)은 빼고 DB에 있는 연결 일정만 모은다
 * (학생 상세는 구독 일정을 `querySubscribedLessonsForStudent`로 따로 받아 첫 화면을 막지 않는다).
 */
export async function queryConnectedLessonsForStudent(
  db: DrizzleDb,
  studentId: string,
  referenceTime: Date,
  fetchSubscribedItems: FetchSubscribedItems | null,
): Promise<ConnectedLesson[]> {
  const windowEnd = new Date(referenceTime.getTime() + CONNECTED_NEXT_LESSON_WINDOW_DAYS * 86_400_000);
  const [syncedRows, groupCopyRows, subscriptionRows] = await Promise.all([
    db
      .select({
        id: calendarEvents.id,
        title: calendarEvents.title,
        startTime: calendarEvents.startTime,
        provider: calendarConnections.provider,
      })
      .from(calendarSyncLinks)
      .innerJoin(calendarMappings, eq(calendarMappings.id, calendarSyncLinks.mappingId))
      .innerJoin(calendarConnections, eq(calendarConnections.id, calendarMappings.connectionId))
      .innerJoin(
        calendarEvents,
        and(eq(calendarEvents.id, calendarSyncLinks.localId), eq(calendarEvents.userId, calendarMappings.studentId)),
      )
      .where(and(
        eq(calendarMappings.studentId, studentId),
        eq(calendarSyncLinks.localKind, "EVENT"),
        ne(calendarSyncLinks.localFingerprint, DELETED_FINGERPRINT),
        gte(calendarEvents.startTime, referenceTime),
        lt(calendarEvents.startTime, windowEnd),
      ))
      .orderBy(asc(calendarEvents.startTime)),
    db
      .select({
        id: calendarEvents.id,
        title: calendarEvents.title,
        startTime: calendarEvents.startTime,
        provider: calendarConnections.provider,
      })
      .from(calendarEvents)
      .innerJoin(
        calendarSyncLinks,
        and(eq(calendarSyncLinks.localId, calendarEvents.groupEventId), eq(calendarSyncLinks.localKind, "EVENT")),
      )
      .innerJoin(calendarMappings, and(eq(calendarMappings.id, calendarSyncLinks.mappingId), isNotNull(calendarMappings.groupId)))
      .innerJoin(calendarConnections, eq(calendarConnections.id, calendarMappings.connectionId))
      .where(and(
        eq(calendarEvents.userId, studentId),
        ne(calendarSyncLinks.localFingerprint, DELETED_FINGERPRINT),
        gte(calendarEvents.startTime, referenceTime),
        lt(calendarEvents.startTime, windowEnd),
      ))
      .orderBy(asc(calendarEvents.startTime), asc(calendarConnections.provider)),
    db
      .select({ id: externalCalendarSubscriptions.id })
      .from(externalCalendarSubscriptions)
      .where(eq(externalCalendarSubscriptions.studentId, studentId))
      .limit(1),
  ]);
  const window = { start: referenceTime, end: windowEnd };
  const [seriesItems, subscribedItems] = await Promise.all([
    loadRemoteSeriesItems(db, { studentId, spaceLabel: "", window }).catch(() => []),
    fetchSubscribedItems && subscriptionRows.length > 0
      ? fetchSubscribedItems(studentId, {
          start: referenceTime.toISOString(),
          end: windowEnd.toISOString(),
          types: ["EVENT"],
        }).catch(() => [])
      : Promise.resolve([]),
  ]);

  const seen = new Set<string>();
  const lessons: ConnectedLesson[] = [];
  const add = (lesson: ConnectedLesson) => {
    if (!Number.isFinite(lesson.scheduledAt.getTime()) || lesson.scheduledAt.getTime() < referenceTime.getTime()) return;
    if (lesson.scheduledAt.getTime() >= windowEnd.getTime() || seen.has(lesson.id)) return;
    seen.add(lesson.id);
    lessons.push(lesson);
  };
  // 그룹 일정이 Google·iCloud 그룹 캘린더 둘 다에 있으면 사본 하나로 한 번만 센다(seen).
  for (const row of [...syncedRows, ...groupCopyRows]) {
    add({ id: `event:${row.id}`, title: row.title, scheduledAt: row.startTime, sourceLabel: PROVIDER_LABEL[row.provider] });
  }
  for (const item of [...seriesItems, ...subscribedItems]) {
    add({ id: `${item.source.kind}:${item.id}`, title: item.title, scheduledAt: new Date(item.date), sourceLabel: item.source.label });
  }
  return lessons.sort((a, b) => a.scheduledAt.getTime() - b.scheduledAt.getTime());
}

/** 한 학생의 공개 iCal 구독에서 앞으로 90일 일정만 가까운 순서로 모은다(바깥 요청, 실패하면 빈 목록). */
export async function querySubscribedLessonsForStudent(
  db: DrizzleDb,
  studentId: string,
  referenceTime: Date,
  fetchSubscribedItems: FetchSubscribedItems,
  strict = false,
): Promise<ConnectedLesson[]> {
  const windowEnd = new Date(referenceTime.getTime() + CONNECTED_NEXT_LESSON_WINDOW_DAYS * 86_400_000);
  const [subscription] = await db
    .select({ id: externalCalendarSubscriptions.id })
    .from(externalCalendarSubscriptions)
    .where(eq(externalCalendarSubscriptions.studentId, studentId))
    .limit(1);
  if (!subscription) return [];
  const request = fetchSubscribedItems(studentId, {
    start: referenceTime.toISOString(),
    end: windowEnd.toISOString(),
    types: ["EVENT"],
  });
  const items = strict ? await request : await request.catch(() => []);
  const seen = new Set<string>();
  const lessons: ConnectedLesson[] = [];
  for (const item of items) {
    const scheduledAt = new Date(item.date);
    const id = `${item.source.kind}:${item.id}`;
    if (!Number.isFinite(scheduledAt.getTime()) || scheduledAt.getTime() < referenceTime.getTime()) continue;
    if (scheduledAt.getTime() >= windowEnd.getTime() || seen.has(id)) continue;
    seen.add(id);
    lessons.push({ id, title: item.title, scheduledAt, sourceLabel: item.source.label });
  }
  return lessons.sort((a, b) => a.scheduledAt.getTime() - b.scheduledAt.getTime());
}
