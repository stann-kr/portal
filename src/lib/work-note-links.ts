import type { NoteReferenceSource } from "@/lib/actions/noteReferences";
import type { NoteMemoContext } from "@/lib/actions/instructorMemos";

type SourceQuery = { fromNote?: string; fromStudent?: string; fromGroup?: string };

const NOTE_REFERENCE_PARAMS = ["fromNote", "fromStudent", "fromGroup"] as const;

export function noteReferenceSearch(query: SourceQuery | URLSearchParams) {
  const reference = new URLSearchParams();
  for (const key of NOTE_REFERENCE_PARAMS) {
    const value = query instanceof URLSearchParams ? query.get(key) : query[key];
    if (typeof value === "string") reference.set(key, value);
  }
  return reference.toString();
}

export function deleteNoteReferenceSearch(query: URLSearchParams) {
  for (const key of NOTE_REFERENCE_PARAMS) query.delete(key);
}

export function noteSourceQuery(context: NoteMemoContext) {
  const query = new URLSearchParams();
  if ("noteId" in context) query.set("fromNote", context.noteId);
  else query.set("fromStudent", context.newNoteStudentId);
  if (context.groupId) query.set("fromGroup", context.groupId);
  return query;
}

export function workNoteSource(query: SourceQuery): NoteReferenceSource | null {
  if (query.fromNote) return { kind: "note", noteId: query.fromNote };
  if (query.fromStudent) return { kind: "new", studentId: query.fromStudent, groupId: query.fromGroup ?? null };
  return null;
}

export function workMemoContext(query: SourceQuery): NoteMemoContext | null {
  if (query.fromNote) return { noteId: query.fromNote, groupId: query.fromGroup ?? null };
  if (query.fromStudent) return { newNoteStudentId: query.fromStudent, groupId: query.fromGroup ?? null };
  return null;
}

export function workSnapshotHref(noteId: string, source: NoteReferenceSource) {
  const params = noteSourceQuery(source.kind === "note"
    ? { noteId: source.noteId, groupId: null }
    : { newNoteStudentId: source.studentId, groupId: source.groupId });
  return `/dashboard/notes/${encodeURIComponent(noteId)}/snapshot?${params}`;
}

export function workDayMemoHref(studentId: string, date: string, context?: NoteMemoContext | null) {
  const params = context ? `?${noteSourceQuery(context)}` : "";
  return `/dashboard/admin/memos/day/${encodeURIComponent(date)}/${encodeURIComponent(studentId)}${params}`;
}
