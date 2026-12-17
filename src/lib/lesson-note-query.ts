/**
 * 레슨 행 수업 노트 링크용 조회. 노트 날짜는 noteDate, 없으면 createdAt(노트 목록과 같은 규칙)이다.
 */
import { and, desc, eq, gte, inArray, isNotNull, isNull, lt, lte, or } from "drizzle-orm";
import type { DrizzleDb } from "@/db/client";
import { privateNotes } from "@/db/schema";
import { savedNoteMemoDate } from "@/lib/note-memo-date";

/** D1 statement당 bind 100개 제한 안에서 학생 id를 받는다. */
export const LESSON_NOTE_STUDENT_LIMIT = 80;

/**
 * 학생들의 노트를 "학생:KST 날짜" → 노트 id로 묶는다. 같은 날 노트가 여럿이면 가장 최근에 고친 노트.
 * range가 있으면 그 기간(앞뒤 하루 여유)의 노트만 읽는다.
 */
export async function queryLessonNoteIds(
  db: DrizzleDb,
  studentIds: readonly string[],
  range?: { from: Date; to: Date },
): Promise<Record<string, string>> {
  const ids = [...new Set(studentIds)].slice(0, LESSON_NOTE_STUDENT_LIMIT);
  if (ids.length === 0) return {};
  const margin = 24 * 60 * 60 * 1000;
  const from = range ? new Date(range.from.getTime() - margin) : null;
  const to = range ? new Date(range.to.getTime() + margin) : null;
  const rows = await db
    .select({
      id: privateNotes.id,
      studentId: privateNotes.studentId,
      noteDate: privateNotes.noteDate,
      createdAt: privateNotes.createdAt,
      updatedAt: privateNotes.updatedAt,
    })
    .from(privateNotes)
    .where(and(
      inArray(privateNotes.studentId, ids),
      // 학생 한 명의 레슨에 거는 링크이므로 개인 노트만 본다(그룹 노트는 만든 사람의 노트처럼 붙이지 않는다).
      isNull(privateNotes.groupId),
      isNull(privateNotes.deletedAt),
      from && to
        ? or(
            and(gte(privateNotes.noteDate, from), lte(privateNotes.noteDate, to)),
            and(isNull(privateNotes.noteDate), gte(privateNotes.createdAt, from), lte(privateNotes.createdAt, to)),
          )
        : undefined,
    ));
  const picked = new Map<string, { id: string; updated: number }>();
  for (const row of rows) {
    const key = `${row.studentId}:${savedNoteMemoDate(row.noteDate, row.createdAt)}`;
    const updated = row.updatedAt?.getTime() ?? 0;
    const current = picked.get(key);
    if (!current || updated > current.updated) picked.set(key, { id: row.id, updated });
  }
  return Object.fromEntries([...picked].map(([key, value]) => [key, value.id]));
}


/**
 * 그룹 노트를 "group:그룹:KST 날짜" → 노트 id로 묶는다(업무함·학생 상세의 그룹레슨 줄). 같은 날 여럿이면 가장 최근에 고친 노트.
 * 관리자 화면 전용이다. groupId가 있으면 그 그룹만, range가 있으면 그 기간(앞뒤 하루 여유)만 읽는다.
 */
export async function queryGroupLessonNoteIds(
  db: DrizzleDb,
  filter: { range?: { from: Date; to: Date }; groupId?: string },
): Promise<Record<string, string>> {
  const { range, groupId } = filter;
  const margin = 24 * 60 * 60 * 1000;
  const from = range ? new Date(range.from.getTime() - margin) : null;
  const to = range ? new Date(range.to.getTime() + margin) : null;
  const rows = await db
    .select({
      id: privateNotes.id,
      groupId: privateNotes.groupId,
      noteDate: privateNotes.noteDate,
      createdAt: privateNotes.createdAt,
      updatedAt: privateNotes.updatedAt,
    })
    .from(privateNotes)
    .where(and(
      groupId ? eq(privateNotes.groupId, groupId) : isNotNull(privateNotes.groupId),
      isNull(privateNotes.deletedAt),
      from && to
        ? or(
            and(gte(privateNotes.noteDate, from), lte(privateNotes.noteDate, to)),
            and(isNull(privateNotes.noteDate), gte(privateNotes.createdAt, from), lte(privateNotes.createdAt, to)),
          )
        : undefined,
    ));
  const picked = new Map<string, { id: string; updated: number }>();
  for (const row of rows) {
    if (!row.groupId) continue;
    const key = `group:${row.groupId}:${savedNoteMemoDate(row.noteDate, row.createdAt)}`;
    const updated = row.updatedAt?.getTime() ?? 0;
    const current = picked.get(key);
    if (!current || updated > current.updated) picked.set(key, { id: row.id, updated });
  }
  return Object.fromEntries([...picked].map(([key, value]) => [key, value.id]));
}

/**
 * 하루(range) 동안의 노트 후보(업무함 "수업 열기"). 노트 날짜는 noteDate, 없으면 createdAt이다(노트 목록과 같은 규칙).
 * 개인 노트는 studentId, 그룹 노트는 groupId가 있다. 휴지통 노트는 뺀다. 관리자 화면 전용이다.
 */
export async function queryDayLessonNotes(
  db: DrizzleDb,
  range: { from: Date; to: Date },
): Promise<{ id: string; title: string; studentId: string | null; groupId: string | null }[]> {
  const rows = await db
    .select({
      id: privateNotes.id,
      title: privateNotes.title,
      studentId: privateNotes.studentId,
      groupId: privateNotes.groupId,
      updatedAt: privateNotes.updatedAt,
    })
    .from(privateNotes)
    .where(and(
      isNull(privateNotes.deletedAt),
      or(
        and(gte(privateNotes.noteDate, range.from), lt(privateNotes.noteDate, range.to)),
        and(isNull(privateNotes.noteDate), gte(privateNotes.createdAt, range.from), lt(privateNotes.createdAt, range.to)),
      ),
    ));
  // 최근에 고친 노트가 먼저 오게 둔다(고르기 창의 순서).
  return rows
    .sort((a, b) => (b.updatedAt?.getTime() ?? 0) - (a.updatedAt?.getTime() ?? 0))
    .map(({ id, title, studentId, groupId }) => ({ id, title, studentId: groupId ? null : studentId, groupId }));
}

export const MEMO_DAY_NOTES_PAGE_SIZE = 10;

/** Explicit note dates are UTC calendar values. Undated notes use the KST creation day. */
export async function queryMemoDayNotes(db: DrizzleDb, studentId: string, groupId: string | null, date: string, page: number) {
  const utc = new Date(`${date}T00:00:00Z`);
  const kst = new Date(`${date}T00:00:00+09:00`);
  const dayMs = 86_400_000;
  const rows = await db.select({
    id: privateNotes.id,
    title: privateNotes.title,
    groupId: privateNotes.groupId,
    updatedAt: privateNotes.updatedAt,
  }).from(privateNotes)
    .where(and(
      isNull(privateNotes.deletedAt),
      or(
        and(eq(privateNotes.studentId, studentId), isNull(privateNotes.groupId)),
        groupId ? eq(privateNotes.groupId, groupId) : undefined,
      ),
      or(
        and(gte(privateNotes.noteDate, utc), lt(privateNotes.noteDate, new Date(utc.getTime() + dayMs))),
        and(isNull(privateNotes.noteDate), gte(privateNotes.createdAt, kst), lt(privateNotes.createdAt, new Date(kst.getTime() + dayMs))),
      ),
    ))
    .orderBy(desc(privateNotes.updatedAt), desc(privateNotes.id))
    .offset(page * MEMO_DAY_NOTES_PAGE_SIZE)
    .limit(MEMO_DAY_NOTES_PAGE_SIZE + 1);
  return { notes: rows.slice(0, MEMO_DAY_NOTES_PAGE_SIZE), hasMore: rows.length > MEMO_DAY_NOTES_PAGE_SIZE };
}
