import { notFound } from "next/navigation";
import { redirectPage } from "@/components/student-view/redirect-page";
import { WorkPage } from "@/components/app-shell/tabs/WorkPage";
import { NoteReferencePane } from "@/components/notes/NoteReferencePane";
import { readNoteReference } from "@/lib/actions/noteReferences";
import { getActiveAuthSession } from "@/lib/auth-guard";
import { getRequestNow } from "@/lib/request-time";
import { isWorkDocumentsEnabled } from "@/lib/work-tabs-rollout";
import { workNoteSource } from "@/lib/work-note-links";

export const metadata = { title: "지난 노트 저장본" };

export default async function NoteSnapshotPage({ params, searchParams }: {
  params: Promise<{ noteId: string }>;
  searchParams: Promise<{ fromNote?: string; fromStudent?: string; fromGroup?: string }>;
}) {
  const session = await getActiveAuthSession();
  if (!session?.user?.id) return redirectPage("/login");
  if (session.user.role !== "admin" || !isWorkDocumentsEnabled(session.user.role)) notFound();
  const { noteId } = await params;
  const query = await searchParams;
  const source = workNoteSource(query);
  if (!source) notFound();
  const result = await readNoteReference(source, noteId);
  if (result.status !== "ok") notFound();
  const pathname = `/dashboard/notes/${encodeURIComponent(noteId)}`;
  const edit = new URLSearchParams();
  for (const key of ["fromNote", "fromStudent", "fromGroup"] as const) {
    if (query[key]) edit.set(key, query[key]);
  }
  const title = result.data.title || "지난 노트";
  return (
    <WorkPage feature="documents" role={session.user.role} actorId={session.user.id} pathname={`${pathname}/snapshot`}
      title={title} studentId={result.data.studentId} skeleton="note" readAt={getRequestNow()} params={query}>
      <div className="mx-auto min-w-0 max-w-4xl px-5 py-6">
        <NoteReferencePane snapshot={result.data} editHref={`${pathname}?${edit}`} />
      </div>
    </WorkPage>
  );
}
