/**
 * calendar_remote_series(원격 반복 일정 사본)를 읽기 전용 UnifiedItem으로 펼친다.
 * 같은 series_key의 VEVENT(master·예외)를 한 VCALENDAR로 합쳐 parseExternalCalendarItems에 넘긴다.
 */
import ICAL from "ical.js";
import { asc, eq, inArray, or, type SQL } from "drizzle-orm";
import type { DrizzleDb } from "@/db/client";
import { calendarConnections, calendarMappings, calendarRemoteSeries, lessonGroupMembers } from "@/db/schema";
import { parseExternalCalendarItems } from "@/lib/external-calendar";
import type { UnifiedItem } from "@/lib/utils/unifiedItemUtils";

/** 같은 series의 VCALENDAR 조각들을 VEVENT·VTIMEZONE만 모아 하나로 합친다(TZID 중복 제거). */
export function mergeSeriesIcs(parts: string[]): string {
  const calendar = new ICAL.Component(["vcalendar", [], []]);
  calendar.addPropertyWithValue("version", "2.0");
  calendar.addPropertyWithValue("prodid", "-//Stann Lumo Portal//Calendar Sync//KO");
  const timezones = new Set<string>();
  for (const part of parts) {
    const component = new ICAL.Component(ICAL.parse(part));
    for (const timezone of component.getAllSubcomponents("vtimezone")) {
      const tzid = String(timezone.getFirstPropertyValue("tzid") ?? "");
      if (!tzid || timezones.has(tzid)) continue;
      timezones.add(tzid);
      calendar.addSubcomponent(timezone);
    }
    for (const event of component.getAllSubcomponents("vevent")) calendar.addSubcomponent(event);
  }
  return calendar.toString();
}

/**
 * 학생 캘린더와 학생이 속한 그룹의 그룹 캘린더에 있는 원격 반복 일정을 window 안 회차로 펼친다(그룹 캘린더의 반복 일정은
 * 멤버 모두에게 보인다). 망가진 사본 하나는 건너뛴다.
 */
export async function loadRemoteSeriesItems(
  db: DrizzleDb,
  input: { studentId: string; spaceLabel: string; window: SeriesWindow; onSeriesError?: () => void },
): Promise<UnifiedItem[]> {
  return expandSeries(await readSeries(db, or(
    eq(calendarMappings.studentId, input.studentId),
    inArray(
      calendarMappings.groupId,
      db.select({ groupId: lessonGroupMembers.groupId }).from(lessonGroupMembers).where(eq(lessonGroupMembers.studentId, input.studentId)),
    ),
  )), input);
}

function readSeries(db: DrizzleDb, condition: SQL | undefined) {
  return db
    .select({
      mappingId: calendarRemoteSeries.mappingId,
      seriesKey: calendarRemoteSeries.seriesKey,
      icsText: calendarRemoteSeries.icsText,
      provider: calendarConnections.provider,
    })
    .from(calendarRemoteSeries)
    .innerJoin(calendarMappings, eq(calendarMappings.id, calendarRemoteSeries.mappingId))
    .innerJoin(calendarConnections, eq(calendarConnections.id, calendarMappings.connectionId))
    .where(condition)
    .orderBy(asc(calendarRemoteSeries.mappingId), asc(calendarRemoteSeries.seriesKey));
}

type SeriesRows = Awaited<ReturnType<typeof readSeries>>;
type SeriesWindow = { start: Date; end: Date };

async function expandSeries(
  rows: SeriesRows,
  input: { studentId: string; spaceLabel: string; window: SeriesWindow; onSeriesError?: () => void },
): Promise<UnifiedItem[]> {
  const groups = new Map<string, { mappingId: string; provider: (typeof rows)[number]["provider"]; parts: string[] }>();
  for (const row of rows) {
    const key = `${row.mappingId}\u0000${row.seriesKey}`;
    const group = groups.get(key) ?? { mappingId: row.mappingId, provider: row.provider, parts: [] };
    group.parts.push(row.icsText);
    groups.set(key, group);
  }
  const items: UnifiedItem[] = [];
  for (const group of groups.values()) {
    try {
      const occurrences = await parseExternalCalendarItems({
        ics: mergeSeriesIcs(group.parts),
        subscriptionId: `sync-${group.mappingId}`,
        studentId: input.studentId,
        provider: group.provider,
        spaceLabel: input.spaceLabel,
        window: input.window,
      });
      for (const item of occurrences) {
        item.metadata.syncedSeries = true;
        items.push(item);
      }
    } catch {
      // 원격 사본 하나가 망가져도 다른 일정 표시는 막지 않는다.
      input.onSeriesError?.();
    }
  }
  return items.sort((left, right) => left.date.getTime() - right.date.getTime());
}

/** 관리자 홈은 같은 그룹 사본을 한 번만 펼친다. 매핑 ID를 D1 bind 상한 안에서 나눈다. */
export async function earliestSeriesByMapping(db: DrizzleDb, mappingIds: string[], window: SeriesWindow) {
  const result = new Map<string, Date>();
  for (let index = 0; index < mappingIds.length; index += 90) {
    const rows = await readSeries(db, inArray(calendarRemoteSeries.mappingId, mappingIds.slice(index, index + 90)));
    const byMapping = new Map<string, SeriesRows>();
    for (const row of rows) {
      const group = byMapping.get(row.mappingId) ?? [];
      group.push(row);
      byMapping.set(row.mappingId, group);
    }
    for (const [mappingId, group] of byMapping) {
      const items = await expandSeries(group, { studentId: "", spaceLabel: "", window });
      const first = items.find((item) => item.date >= window.start && item.date < window.end);
      if (first) result.set(mappingId, first.date);
    }
  }
  return result;
}
