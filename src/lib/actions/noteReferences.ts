"use server";

import { and, desc, eq, inArray, isNull, lt, ne, or } from "drizzle-orm";
import { createDbContext } from "@/db/client";
import { lessonGroupMembers, privateNotes, profiles } from "@/db/schema";
import { ACTIVE_ACCOUNT_STATUS } from "@/lib/student-status";
import { findStudentTarget, getActiveAuthSession } from "@/lib/auth-guard";
import { asDocumentReadDb } from "@/lib/document-lifecycle-atomic";
import { isCurrentLessonGroupMember, readNoteAccess } from "@/lib/note-access";
import { isNotePaneEditingEnabled } from "@/lib/note-pane-rollout";
import { isWorkDocumentsEnabled } from "@/lib/work-tabs-rollout";

export type NoteReferenceSource =
  | { kind: "note"; noteId: string }
  | { kind: "new"; studentId: string; groupId: string | null };

export type NoteReferenceSummary = {
  id: string;
  title: string;
  studentName: string | null;
  noteDate: Date | null;
  createdAt: Date;
};

export type NoteReferenceSnapshot = NoteReferenceSummary & { contentHtml: string; updatedAt: Date; studentId?: string };
export type NoteReferenceEditorSeed = NoteReferenceSnapshot & { version: number };
export type NoteReferenceCursor = { createdAt: number; id: string };
export type NoteReferencePage = { rows: NoteReferenceSummary[]; next: NoteReferenceCursor | null };
type NoteReferenceResult<T> = { status: "ok"; data: T } | { status: "denied" | "duplicate" };

const PAGE_SIZE = 10;
const DENIED = { status: "denied" } as const;
const DUPLICATE = { status: "duplicate" } as const;
const SUMMARY = {
  id: privateNotes.id,
  title: privateNotes.title,
  studentName: profiles.displayName,
  noteDate: privateNotes.noteDate,
  createdAt: privateNotes.createdAt,
};

function validId(value: unknown): value is string {
  return typeof value === "string" && value.length > 0 && value.length <= 256;
}

function validCursor(cursor: NoteReferenceCursor): boolean {
  return Number.isSafeInteger(cursor.createdAt) && Math.abs(cursor.createdAt) <= 8.64e15 && validId(cursor.id);
}

async function resolveReferenceScope(source: NoteReferenceSource) {
  const session = await getActiveAuthSession();
  if (!session || session.user.role !== "admin" || !source) return null;
  const actor = { id: session.user.id, isAdmin: true };
  const context = createDbContext();
  const db = asDocumentReadDb(context);
  let scope: { id: string | null; studentId: string; groupId: string | null };

  if (source.kind === "note" && validId(source.noteId)) {
    const [note] = await db.select({
      id: privateNotes.id,
      studentId: privateNotes.studentId,
      groupId: privateNotes.groupId,
      authorId: privateNotes.authorId,
      studentReadOnly: privateNotes.studentReadOnly,
    }).from(privateNotes).where(and(eq(privateNotes.id, source.noteId), isNull(privateNotes.deletedAt))).limit(1);
    if (!note || !await readNoteAccess(context, actor, note)) return null;
    if (!note.groupId && !await findStudentTarget(note.studentId)) return null;
    scope = note;
  } else if (source.kind === "new" && validId(source.studentId) && (source.groupId === null || validId(source.groupId))) {
    if (!await findStudentTarget(source.studentId)) return null;
    if (source.groupId && !await isCurrentLessonGroupMember(context, source.studentId, source.groupId)) return null;
    scope = { id: null, studentId: source.studentId, groupId: source.groupId };
  } else {
    return null;
  }

  const memberIds = scope.groupId ? db
    .select({ id: lessonGroupMembers.studentId })
    .from(lessonGroupMembers)
    .where(eq(lessonGroupMembers.groupId, scope.groupId)) : null;
  return {
    actor,
    context,
    db,
    sourceId: scope.id,
    filter: and(
      isNull(privateNotes.deletedAt),
      isNull(privateNotes.groupId),
      eq(profiles.accountStatus, ACTIVE_ACCOUNT_STATUS),
      eq(profiles.role, "student"),
      scope.id ? ne(privateNotes.id, scope.id) : undefined,
      memberIds
        ? inArray(privateNotes.studentId, memberIds)
        : eq(privateNotes.studentId, scope.studentId),
    ),
  };
}

/** 최근 작성순. 같은 초에 작성한 노트도 ID로 순서를 정해 페이지 경계에서 빠뜨리지 않는다. */
export async function listNoteReferences(
  source: NoteReferenceSource,
  cursor: NoteReferenceCursor | null = null,
): Promise<NoteReferenceResult<NoteReferencePage>> {
  const scope = await resolveReferenceScope(source);
  if (!scope || (cursor !== null && !validCursor(cursor))) return DENIED;
  const boundary = cursor ? new Date(cursor.createdAt) : null;
  const rows = await scope.db.select(SUMMARY).from(privateNotes)
    .innerJoin(profiles, eq(privateNotes.studentId, profiles.id))
    .where(and(scope.filter, cursor && boundary ? or(
      lt(privateNotes.createdAt, boundary),
      and(eq(privateNotes.createdAt, boundary), lt(privateNotes.id, cursor.id)),
    ) : undefined))
    .orderBy(desc(privateNotes.createdAt), desc(privateNotes.id))
    .limit(PAGE_SIZE + 1);
  const pageRows = rows.slice(0, PAGE_SIZE);
  const last = pageRows.at(-1);
  return {
    status: "ok",
    data: { rows: pageRows, next: last && rows.length > PAGE_SIZE ? { createdAt: last.createdAt.getTime(), id: last.id } : null },
  };
}

/** 매번 범위와 권한을 확인하고 D1에 저장된 본문만 읽는다. */
export async function readNoteReference(
  source: NoteReferenceSource,
  noteId: string,
): Promise<NoteReferenceResult<NoteReferenceSnapshot>> {
  const result = await readScopedNote(source, noteId, false);
  if (result.status !== "ok") return result;
  const { id, title, studentId, studentName, noteDate, createdAt, updatedAt, contentHtml } = result.data;
  return { status: "ok", data: { id, title, studentId, studentName, noteDate, createdAt, updatedAt, contentHtml } };
}

/** 편집 진입은 이전 저장본을 신뢰하지 않고 현재 범위와 쓰기 권한을 다시 확인한다. */
export async function openNoteReferenceEditor(
  source: NoteReferenceSource,
  noteId: string,
  workTab = false,
): Promise<NoteReferenceResult<NoteReferenceEditorSeed>> {
  const enabled = workTab ? isWorkDocumentsEnabled("admin") : isNotePaneEditingEnabled();
  return enabled ? readScopedNote(source, noteId, true) : DENIED;
}

async function readScopedNote(
  source: NoteReferenceSource,
  noteId: string,
  requireWrite: boolean,
): Promise<NoteReferenceResult<NoteReferenceEditorSeed>> {
  const scope = await resolveReferenceScope(source);
  if (!scope || !validId(noteId)) return DENIED;
  if (scope.sourceId === noteId) return DUPLICATE;
  const [note] = await scope.db.select({
    ...SUMMARY,
    contentHtml: privateNotes.contentHtml,
    updatedAt: privateNotes.updatedAt,
    version: privateNotes.version,
    studentId: privateNotes.studentId,
    authorId: privateNotes.authorId,
    groupId: privateNotes.groupId,
    studentReadOnly: privateNotes.studentReadOnly,
  }).from(privateNotes)
    .innerJoin(profiles, eq(privateNotes.studentId, profiles.id))
    .where(and(scope.filter, eq(privateNotes.id, noteId)))
    .limit(1);
  if (!note) return DENIED;
  const access = await readNoteAccess(scope.context, scope.actor, note);
  if (!access || (requireWrite && access !== "write")) return DENIED;
  const { id, title, studentId, studentName, noteDate, createdAt, updatedAt, contentHtml, version } = note;
  return { status: "ok", data: { id, title, studentId: note.groupId ? undefined : studentId, studentName, noteDate, createdAt, updatedAt, contentHtml, version } };
}
