import { toKstDateInputValue } from "@/lib/date-input";
import { normalizeDocumentSnapshotNoteDate } from "@/lib/document-snapshot-fingerprint";

export function savedNoteMemoDate(noteDate: Date | null, createdAt: Date): string {
  return noteDate ? noteDate.toISOString().slice(0, 10) : toKstDateInputValue(createdAt);
}

export function validNoteMemoDate(value: unknown): string | null {
  if (typeof value !== "string") return null;
  try {
    return normalizeDocumentSnapshotNoteDate(value);
  } catch {
    return null;
  }
}

export function adjacentNoteMemoDate(date: string, days: number): string {
  const time = new Date(`${date}T12:00:00Z`);
  if (!Number.isFinite(time.getTime())) return date;
  time.setUTCDate(time.getUTCDate() + days);
  return validNoteMemoDate(time.toISOString().slice(0, 10)) ?? date;
}
