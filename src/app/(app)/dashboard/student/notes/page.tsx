/**
 * @file src/app/(app)/dashboard/student/notes/page.tsx
 * @description 학생 전용 노트 목록(Notes·MobileNotes 보드). 작성은 별도 full-page composer로 이동한다.
 */
import { redirectPage } from "@/components/student-view/redirect-page";
import { WorkPage } from "@/components/app-shell/tabs/WorkPage";
import { getActiveAuthSession } from "@/lib/auth-guard";
import { getPrivateNotes, getStudentGroupNotes } from "@/lib/actions/privateNotes";
import { NotesMobileLinks, NotesPageHeader } from "@/components/notes/NotesPageHeader";
import { MyNotesLayout } from "@/components/notes/NoteListLayout";
import { NotesDatabase } from "@/components/notes/NotesDatabase";
import { toNotesDatabaseRows } from "@/lib/notes-database";
import { getNoteSearchQuery, searchPrivateNotes } from "@/components/notes/NoteSearch";
import { buildNotesLessonsTimelineHref } from "@/lib/calendar-section-contract";
import { getRequestNow } from "@/lib/request-time";
import { RouteAutoRefresh } from "@/components/app-shell/RouteAutoRefresh";
import { CollabNotifyRefresh } from "@/components/app-shell/CollabNotifyRefresh";

export const metadata = { title: "내 노트" };

export default async function StudentNotesPage({ searchParams }: {
  searchParams: Promise<{ q?: string | string[] }>;
}) {
  const session = await getActiveAuthSession();
  if (!session?.user?.id) return redirectPage("/login");
  if (session.user.role !== "student") return redirectPage("/dashboard/admin");

  const listPath = "/dashboard/student/notes";
  const composerPath = `${listPath}/new`;
  const params = await searchParams;
  const query = getNoteSearchQuery(params.q);
  const returnTo = query ? `${listPath}?q=${encodeURIComponent(query)}` : listPath;
  const now = getRequestNow();
  // 개인 노트와 그 학생이 지금 속한 그룹의 그룹 노트를 함께 보이고, 그룹이 있으면 범위 보기를 둔다.
  const [personalNotes, groupNotes] = await Promise.all([
    getPrivateNotes(session.user.id, { fullContent: Boolean(query) }),
    getStudentGroupNotes(session.user.id, { fullContent: Boolean(query) }),
  ]);
  const notes = [
    ...personalNotes.map((note) => ({ ...note, groupName: null })),
    ...(groupNotes?.notes ?? []).map((note) => ({ ...note, groupName: groupNotes!.group.name })),
  ];
  const matchingNotes = searchPrivateNotes(notes, query);
  const timelineHref = buildNotesLessonsTimelineHref({ role: "student" });
  const trashHref = `/dashboard/notes/trash?returnTo=${encodeURIComponent(returnTo)}`;
  return (
    <WorkPage role={session.user.role} actorId={session.user.id} pathname={listPath} title="노트" skeleton="notes" readAt={now} params={params}>
    <MyNotesLayout>
      {/* 구독을 시작하기 전에 바뀐 노트도 조회 시작 시각을 기준으로 따라잡는다. */}
      <RouteAutoRefresh />
      <CollabNotifyRefresh topic="student-notes" id={session.user.id} since={now} keepPollingInterval />
      <NotesPageHeader
        timelineHref={timelineHref}
        trashHref={trashHref}
        newNoteHref={`${composerPath}?returnTo=${encodeURIComponent(returnTo)}`}
      />
      <NotesDatabase
        rows={toNotesDatabaseRows(matchingNotes)}
        ownerId={session.user.id}
        returnTo={returnTo}
        returnFallback={listPath}
        composerPath={composerPath}
        searchAction={listPath}
        query={query}
        totalCount={notes.length}
        scopeFilter={groupNotes !== null}
        now={now}
        emptyMessage={query ? "검색 결과가 없습니다. 다른 단어로 검색하거나 검색을 초기화해 주세요." : "아직 작성된 노트가 없습니다."}
      />
      <NotesMobileLinks timelineHref={timelineHref} trashHref={trashHref} />
    </MyNotesLayout>
    </WorkPage>
  );
}
