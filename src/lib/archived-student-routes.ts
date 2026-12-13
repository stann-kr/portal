export const ARCHIVED_RECORD_TABS = ["notes", "assignments", "qna", "digging"] as const;
export type ArchivedRecordTab = (typeof ARCHIVED_RECORD_TABS)[number];

export function resolveArchivedRecordTab(value: string | string[] | undefined): ArchivedRecordTab {
  const raw = Array.isArray(value) ? value[0] : value;
  return (ARCHIVED_RECORD_TABS as readonly string[]).includes(raw ?? "") ? (raw as ArchivedRecordTab) : "notes";
}

export function buildArchivedStudentHref(studentId: string, tab: ArchivedRecordTab = "notes"): string {
  const base = `/dashboard/admin/students/archived/${encodeURIComponent(studentId)}`;
  return tab === "notes" ? base : `${base}?tab=${tab}`;
}
