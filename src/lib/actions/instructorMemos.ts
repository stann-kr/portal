/**
 * @file src/lib/actions/instructorMemos.ts
 * @description 관리자만 보는 수업 메모(학생별·노트별·학생 날짜별) server action. 모든 호출이 관리자 세션을 요구하고,
 * 수업 도구에서 여는 날짜 메모는 저장된 노트와 현재 학생 범위를 다시 확인한다.
 */
"use server";

import { and, asc, desc, eq, gte, isNotNull, isNull, lt, ne } from "drizzle-orm";
import { createDb } from "@/db/client";
import { instructorMemos, lessonGroupMembers, lessonGroups, lessons, privateNotes, profiles } from "@/db/schema";
import { listActiveStudentProfiles, parseActiveProfile } from "@/lib/active-profile";
import { activeStudentProfileCondition } from "@/lib/student-status";
import { findStudentTarget, requireAdmin, requireStudentTarget } from "@/lib/auth-guard";
import { dayNumberFromKey, kstTodayKey } from "@/lib/assignment-recurrence";
import {
  INSTRUCTOR_MEMO_MAX_HTML_LENGTH,
  listDatedInstructorMemos,
  listDatedInstructorMemosForStudents,
  listInstructorMemoRevisions,
  readInstructorMemo,
  saveInstructorMemo,
  type InstructorMemoHead,
  type InstructorMemoTarget,
} from "@/lib/instructor-memo";
import { plainTextToHtml } from "@/lib/assignment-submission";
import { savedNoteMemoDate, validNoteMemoDate } from "@/lib/note-memo-date";
import { isRichTextEmpty } from "@/lib/rich-text";
import { sanitizeHtml } from "@/lib/sanitize-html";
import { getUnifiedItemSpaceLabel } from "@/lib/unified-item-normalization";

/** 첫 저장 전에는 작성 화면 학생이 그룹의 현재 멤버인지도 확인한다. */
export type NoteMemoContext = { groupId: string | null } & (
  | { noteId: string }
  | { newNoteStudentId: string }
);

/** 이전 노트 메모는 읽기 전용이다. 수업 도구의 새 메모는 날짜 행을 공유한다. */
export type InstructorMemoScope =
  | { kind: "student"; studentId: string; noteContext?: NoteMemoContext }
  | { kind: "note"; noteId: string }
  /** 노트 없이 남기는 그 날짜(KST YYYY-MM-DD)의 학생 메모. 진도 체크·다음 수업 참고용(2026-11-27 사용자 요청). */
  | { kind: "date"; studentId: string; date: string; noteContext?: NoteMemoContext; paneNoteContext?: NoteMemoContext };

export type InstructorMemoSnapshot = {
  memoId: string | null;
  contentHtml: string;
  /** 0이면 아직 저장한 적 없는 메모 */
  version: number;
  updatedAt: Date | null;
};

export type SaveInstructorMemoState =
  | { ok: true; memo: InstructorMemoSnapshot }
  | { ok: false; error: string; conflict?: InstructorMemoSnapshot };

function toSnapshot(memo: InstructorMemoHead | null): InstructorMemoSnapshot {
  return memo
    ? { memoId: memo.id, contentHtml: memo.contentHtml, version: memo.version, updatedAt: memo.updatedAt }
    : { memoId: null, contentHtml: "", version: 0, updatedAt: null };
}

async function readMemoNoteHead(noteId: string) {
  const [note] = await createDb()
    .select({
      studentId: privateNotes.studentId,
      title: privateNotes.title,
      groupId: privateNotes.groupId,
      noteDate: privateNotes.noteDate,
      createdAt: privateNotes.createdAt,
      version: privateNotes.version,
    })
    .from(privateNotes)
    .where(and(eq(privateNotes.id, noteId), isNull(privateNotes.deletedAt)))
    .limit(1);
  return note ?? null;
}

export async function getNoteMemoHead(noteId: string) {
  await requireAdmin();
  const note = await readMemoNoteHead(noteId);
  return note ? {
    date: savedNoteMemoDate(note.noteDate, note.createdAt),
    createdAt: note.createdAt,
    version: note.version,
    groupId: note.groupId,
  } : null;
}

async function isCurrentMemoGroupMember(studentId: string, groupId: string): Promise<boolean> {
  const [member] = await createDb()
    .select({ id: profiles.id })
    .from(lessonGroupMembers)
    .innerJoin(lessonGroups, eq(lessonGroups.id, lessonGroupMembers.groupId))
    .innerJoin(profiles, eq(profiles.id, lessonGroupMembers.studentId))
    .where(and(
      eq(lessonGroups.id, groupId),
      isNull(lessonGroups.dissolvedAt),
      eq(profiles.id, studentId),
      activeStudentProfileCondition(),
    ))
    .limit(1);
  return Boolean(member);
}

async function matchesMemoNote(scope: Exclude<InstructorMemoScope, { kind: "note" }>, context: NoteMemoContext, allowOtherDates = false) {
  let anchorStudentId: string;
  if ("noteId" in context) {
    const note = await readMemoNoteHead(context.noteId);
    if (!note || note.groupId !== context.groupId) return false;
    if (!allowOtherDates && scope.kind === "date" && scope.date !== savedNoteMemoDate(note.noteDate, note.createdAt)) return false;
    anchorStudentId = note.studentId;
  } else {
    anchorStudentId = context.newNoteStudentId;
    if (context.groupId && !await isCurrentMemoGroupMember(anchorStudentId, context.groupId)) return false;
  }

  return context.groupId
    ? isCurrentMemoGroupMember(scope.studentId, context.groupId)
    : scope.studentId === anchorStudentId;
}

async function resolveTarget(scope: InstructorMemoScope): Promise<InstructorMemoTarget | null> {
  if (scope.kind === "note") {
    const note = await readMemoNoteHead(scope.noteId);
    return note ? { studentId: note.studentId, noteId: scope.noteId } : null;
  }
  if (scope.kind !== "student" && scope.kind !== "date") return null;
  if (scope.kind === "date" && !validNoteMemoDate(scope.date)) return null;
  if (scope.kind === "date" && scope.paneNoteContext) {
    if (!await findStudentTarget(scope.studentId) || !await matchesMemoNote(scope, scope.paneNoteContext, true)) return null;
  } else {
    await requireStudentTarget(scope.studentId);
  }
  if (scope.noteContext && !await matchesMemoNote(scope, scope.noteContext)) return null;
  return {
    studentId: scope.studentId,
    noteId: null,
    memoDate: scope.kind === "date" ? scope.date : null,
  };
}

export async function getInstructorMemo(scope: InstructorMemoScope): Promise<InstructorMemoSnapshot | null> {
  await requireAdmin();
  const target = await resolveTarget(scope);
  if (!target) return null;
  return toSnapshot(await readInstructorMemo(createDb(), target));
}

/** List only recent dates for the same checked note/student, without memo bodies. */
export async function getRecentPaneMemoDates(scope: Extract<InstructorMemoScope, { kind: "date" }>): Promise<string[] | null> {
  await requireAdmin();
  if (scope.kind !== "date" || !scope.paneNoteContext || !await resolveTarget(scope)) return null;
  const rows = await createDb().select({ date: instructorMemos.memoDate }).from(instructorMemos)
    .where(and(eq(instructorMemos.studentId, scope.studentId), isNull(instructorMemos.noteId),
      isNotNull(instructorMemos.memoDate), ne(instructorMemos.contentHtml, "")))
    .orderBy(desc(instructorMemos.memoDate))
    .limit(6);
  return rows.flatMap(({ date }) => date ? [date] : []);
}

/**
 * 그룹 수업 도구의 학생 탭. 현재 멤버십과 활성 학생 여부를 메모와 한 번에 확인한다.
 * 메모가 없는 학생도 빈 편집기를 열 수 있게 남기고 날짜별·노트별 메모는 제외한다.
 */
export async function getInstructorGroupMemos(groupId: string): Promise<Map<string, InstructorMemoSnapshot>> {
  await requireAdmin();
  const rows = await createDb()
    .select({
      id: profiles.id,
      email: profiles.email,
      displayName: profiles.displayName,
      role: profiles.role,
      accountStatus: profiles.accountStatus,
      memo: {
        id: instructorMemos.id,
        contentHtml: instructorMemos.contentHtml,
        version: instructorMemos.version,
        updatedAt: instructorMemos.updatedAt,
      },
    })
    .from(lessonGroupMembers)
    .innerJoin(profiles, eq(profiles.id, lessonGroupMembers.studentId))
    .leftJoin(instructorMemos, and(
      eq(instructorMemos.studentId, profiles.id),
      isNull(instructorMemos.noteId),
      isNull(instructorMemos.memoDate),
    ))
    .where(and(eq(lessonGroupMembers.groupId, groupId), activeStudentProfileCondition()));
  const memos = new Map<string, InstructorMemoSnapshot>();
  for (const row of rows) {
    if (parseActiveProfile(row)?.role === "student") memos.set(row.id, toSnapshot(row.memo));
  }
  return memos;
}

export async function saveInstructorMemoAction(
  scope: InstructorMemoScope,
  input: { contentHtml: string; baseVersion: number },
): Promise<SaveInstructorMemoState> {
  const session = await requireAdmin();
  if (scope.kind === "note") {
    return { ok: false, error: "이전 노트 메모는 수업 도구에서 읽을 수 있습니다. 새 내용은 날짜별 메모에 적어 주세요." };
  }
  if (!Number.isInteger(input.baseVersion) || input.baseVersion < 0) {
    return { ok: false, error: "저장 기준을 확인할 수 없습니다. 새로고침한 뒤 다시 시도해 주세요." };
  }
  const target = await resolveTarget(scope);
  if (!target) {
    return { ok: false, error: "노트의 날짜 또는 학생이 바뀌었습니다. 현재 메모 대상을 확인해 주세요." };
  }
  const raw = typeof input.contentHtml === "string" ? input.contentHtml : "";
  const contentHtml = isRichTextEmpty(raw) ? "" : sanitizeHtml(raw);
  if (contentHtml.length > INSTRUCTOR_MEMO_MAX_HTML_LENGTH) {
    return { ok: false, error: "메모가 너무 깁니다. 일부를 나눠 적어 주세요." };
  }
  const db = createDb();
  // 처음 쓰는 메모를 비운 채 저장하지 않는다.
  if (input.baseVersion === 0 && contentHtml === "") {
    return { ok: true, memo: toSnapshot(null) };
  }
  const result = await saveInstructorMemo(db, {
    ...target,
    contentHtml,
    baseVersion: input.baseVersion,
    actorId: session.user.id!,
    now: new Date(),
  });
  if (!result.ok) {
    return {
      ok: false,
      error: "다른 기기에서 먼저 저장한 메모가 있습니다.",
      conflict: toSnapshot(result.current),
    };
  }
  return { ok: true, memo: toSnapshot(result.memo) };
}

/** Copy a single legacy memo into the explicitly selected member's current date memo. */
export async function mergeLegacyNoteMemoAction(input: {
  noteId: string;
  groupId: string | null;
  studentId: string;
  date: string;
  baseVersion: number;
}): Promise<SaveInstructorMemoState> {
  const session = await requireAdmin();
  const note = await readMemoNoteHead(input.noteId);
  const target = await resolveTarget({
    kind: "date",
    studentId: input.studentId,
    date: input.date,
    noteContext: { noteId: input.noteId, groupId: input.groupId },
  });
  if (!note || !target) return { ok: false, error: "노트의 날짜와 메모 대상 학생을 확인해 주세요." };
  const db = createDb();
  const [source, current] = await Promise.all([
    readInstructorMemo(db, { studentId: note.studentId, noteId: input.noteId }),
    readInstructorMemo(db, target),
  ]);
  if (!source || isRichTextEmpty(source.contentHtml)) return { ok: false, error: "합칠 이전 노트 메모가 없습니다." };
  // The original-note link stays with the copied paragraph through editor round trips.
  const href = `/dashboard/notes/${encodeURIComponent(input.noteId)}?memo=legacy`;
  const hasSource = (html: string) => html.includes(`href="${href}"`);
  if (current && (hasSource(current.contentHtml) ||
      (await listInstructorMemoRevisions(db, current.id)).some((revision) => hasSource(revision.contentHtml)))) {
    return { ok: false, error: "이 날짜 메모에 이미 합쳐진 이전 노트 메모입니다." };
  }
  if (input.baseVersion !== (current?.version ?? 0)) {
    return { ok: false, error: "날짜 메모가 먼저 바뀌었습니다. 최신 내용을 확인해 주세요.", conflict: toSnapshot(current) };
  }
  const label = plainTextToHtml(`이전 수업 메모 · ${note.title.replace(/\s+/gu, " ")} · ${kstTodayKey(note.createdAt)}`).slice(3, -4);
  const contentHtml = sanitizeHtml(`${current?.contentHtml ?? ""}<p><a href="${href}">${label}</a></p>${source.contentHtml}`);
  if (contentHtml.length > INSTRUCTOR_MEMO_MAX_HTML_LENGTH) {
    return { ok: false, error: "합친 메모가 너무 깁니다. 날짜 메모에 필요한 내용을 직접 옮겨 주세요." };
  }
  const result = await saveInstructorMemo(db, {
    ...target, contentHtml, baseVersion: input.baseVersion, actorId: session.user.id!, now: new Date(), forceNewRevision: true,
  });
  return result.ok ? { ok: true, memo: toSnapshot(result.memo) } : {
    ok: false, error: "날짜 메모가 먼저 바뀌었습니다. 최신 내용을 확인해 주세요.", conflict: toSnapshot(result.current),
  };
}

export type InstructorMemoRevisionItem = {
  id: string;
  contentHtml: string;
  savedAt: Date;
};

export async function getInstructorMemoRevisions(scope: InstructorMemoScope): Promise<InstructorMemoRevisionItem[]> {
  await requireAdmin();
  const target = await resolveTarget(scope);
  if (!target) return [];
  const db = createDb();
  const memo = await readInstructorMemo(db, target);
  if (!memo) return [];
  const revisions = await listInstructorMemoRevisions(db, memo.id);
  return revisions.map((revision) => ({
    id: revision.id,
    contentHtml: revision.contentHtml,
    savedAt: revision.updatedAt,
  }));
}

export type DatedInstructorMemoItem = {
  date: string;
  contentHtml: string;
  updatedAt: Date;
};

/** 학생의 날짜 메모 목록(최근 날짜부터, 비운 날짜 제외). 관리자만, 대상 학생을 확인한 뒤 읽는다. */
export async function getDatedInstructorMemos(studentId: string): Promise<DatedInstructorMemoItem[]> {
  await requireStudentTarget(studentId);
  const memos = await listDatedInstructorMemos(createDb(), studentId);
  return memos.map((memo) => ({ date: memo.memoDate, contentHtml: memo.contentHtml, updatedAt: memo.updatedAt }));
}

export type AdminMemoBoardStudent = {
  id: string;
  label: string;
  /** 고른 날짜의 레슨 시작(첫 레슨). 없으면 null. */
  lessonAt: Date | null;
  /** 고른 날짜에 메모가 있는지. */
  hasMemo: boolean;
};

export type AdminMemoBoardEntry = DatedInstructorMemoItem & { studentId: string };

export type AdminMemoBoard = {
  date: string;
  today: string;
  /** 그날 레슨 학생(시간 순) 먼저, 나머지는 이름 순. */
  students: AdminMemoBoardStudent[];
  selectedStudentId: string | null;
  /** 고른 학생의 그 날짜 메모. 학생을 고르지 않았으면 null. */
  memo: InstructorMemoSnapshot | null;
  /** 그 날짜에 남긴 모든 학생의 메모. */
  dayEntries: AdminMemoBoardEntry[];
  /** 학생 상관없이 최근 날짜부터. */
  recentEntries: AdminMemoBoardEntry[];
};

const KST_DAY_MS = 24 * 60 * 60 * 1000;
const RECENT_MEMO_LIMIT = 30;

/**
 * 관리자 "메모" 화면(사이드바, 2026-11-27 사용자 요청 "날짜별 학생 메모 접근이 너무 깊다").
 * 날짜를 먼저 고르고 그날 레슨 학생부터 보인다. 학생은 수강 중인 학생 목록에 있을 때만 고른다.
 * 레슨은 DB(lessons)만 본다. 바깥 캘린더 구독은 느릴 수 있어 이 화면을 막지 않는다.
 */
export async function getAdminMemoBoard(
  input: { date?: string | null; studentId?: string | null; now: Date },
): Promise<AdminMemoBoard> {
  await requireAdmin();
  const db = createDb();
  const today = kstTodayKey(input.now);
  const date = input.date && dayNumberFromKey(input.date) !== null ? input.date : today;
  const profiles = await listActiveStudentProfiles(db);
  const ids = profiles.map((profile) => profile.id);
  const dayStart = new Date(Date.parse(`${date}T00:00:00+09:00`));
  const dayEnd = new Date(dayStart.getTime() + KST_DAY_MS);
  const [lessonRows, dayMemos, recentMemos] = await Promise.all([
    ids.length === 0
      ? Promise.resolve([])
      : db
        .select({ studentId: lessons.studentId, scheduledAt: lessons.scheduledAt })
        .from(lessons)
        .where(and(gte(lessons.scheduledAt, dayStart), lt(lessons.scheduledAt, dayEnd)))
        .orderBy(asc(lessons.scheduledAt)),
    listDatedInstructorMemosForStudents(db, ids, { date }),
    listDatedInstructorMemosForStudents(db, ids, { limit: RECENT_MEMO_LIMIT }),
  ]);
  const lessonAt = new Map<string, Date>();
  for (const row of lessonRows) if (!lessonAt.has(row.studentId)) lessonAt.set(row.studentId, row.scheduledAt);
  const memoStudents = new Set(dayMemos.map((memo) => memo.studentId));
  const students = profiles
    .map((profile) => ({
      id: profile.id,
      label: getUnifiedItemSpaceLabel(profile),
      lessonAt: lessonAt.get(profile.id) ?? null,
      hasMemo: memoStudents.has(profile.id),
    }))
    .sort((a, b) => {
      if (a.lessonAt && b.lessonAt) return a.lessonAt.getTime() - b.lessonAt.getTime();
      if (a.lessonAt || b.lessonAt) return a.lessonAt ? -1 : 1;
      return a.label.localeCompare(b.label, "ko");
    });
  const selectedStudentId = input.studentId && ids.includes(input.studentId) ? input.studentId : null;
  const memo = selectedStudentId
    ? toSnapshot(await readInstructorMemo(db, { studentId: selectedStudentId, noteId: null, memoDate: date }))
    : null;
  const entry = (row: { studentId: string; memoDate: string; contentHtml: string; updatedAt: Date }): AdminMemoBoardEntry => ({
    studentId: row.studentId,
    date: row.memoDate,
    contentHtml: row.contentHtml,
    updatedAt: row.updatedAt,
  });
  return {
    date,
    today,
    students,
    selectedStudentId,
    memo,
    dayEntries: dayMemos.map(entry),
    recentEntries: recentMemos.map(entry),
  };
}
