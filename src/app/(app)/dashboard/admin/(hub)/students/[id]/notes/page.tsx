import { WorkPage } from "@/components/app-shell/tabs/WorkPage";
import { isAdminWorkspaceEnabled } from "@/lib/work-tabs-rollout";
import { renderStudentHubContent } from "../../../StudentHubContent";
/**
 * 관리자 학생 스페이스의 canonical 노트 목록(AdminStudentNotes 보드). 학생 상세의 노트 탭이 이 화면으로 온다.
 * 머리는 다른 탭과 같은 학생 상세 머리(학생 바꾸기·새 노트·과제 내기·탭, 캔버스 AdminUx1123 ②)를 쓰고,
 * 아래에 시간으로 보기·휴지통과 노트 표/목록을 둔다. 작성은 별도 composer route를 사용한다.
 */
import { redirectPage } from "@/components/student-view/redirect-page";
import { getActiveAuthSession } from "@/lib/auth-guard";
import { getStudentById, getStudentOptions, getStudentWorkCounts } from "@/lib/actions/students";
import { getLessonGroups } from "@/lib/actions/lessonGroups";
import { StudentDetailLayout, StudentNotesTab } from "@/components/admin/StudentDetailLayout";
import { StudentDetailHead } from "@/components/admin/StudentDetailHead";
import { StudentDetailTopBar } from "../StudentDetailTopBar";
import { getPrivateNotes, getStudentGroupNotes } from "@/lib/actions/privateNotes";
import { NotesMobileLinks } from "@/components/notes/NotesPageHeader";
import { NotesDatabase } from "@/components/notes/NotesDatabase";
import { toNotesDatabaseRows } from "@/lib/notes-database";
import { getNoteSearchQuery, searchPrivateNotes } from "@/components/notes/NoteSearch";
import { buildNotesLessonsTimelineHref } from "@/lib/calendar-section-contract";
import { getRequestNow } from "@/lib/request-time";
import { getNoteViews } from "@/lib/actions/noteViews";
import { formatNoteViewed } from "@/components/notes/note-display";
import { RouteAutoRefresh } from "@/components/app-shell/RouteAutoRefresh";
import { CollabNotifyRefresh } from "@/components/app-shell/CollabNotifyRefresh";
import { buildArchivedStudentHref, isArchivedStudent } from "@/lib/archived-student-records";

export const metadata = { title: "학생 노트" };

export default async function AdminStudentNotesPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ q?: string | string[] }>;
}) {
  const session = await getActiveAuthSession();
  if (!session?.user?.id) return redirectPage("/login");
  if (session.user.role !== "admin") return redirectPage("/dashboard/student");

  const { id: studentId } = await params;
  const student = await getStudentById(studentId);
  if (!student || student.role !== "student") {
    // 수강 종료한 학생의 노트는 보기 전용 상세의 노트 탭에서 본다(캔버스 UxReview1120Policies ⑩).
    if (await isArchivedStudent(studentId, true)) return redirectPage(`/dashboard/admin/students/members/${encodeURIComponent(studentId)}`);
    return redirectPage(await isArchivedStudent(studentId) ? buildArchivedStudentHref(studentId) : "/dashboard/admin");
  }

  const listPath = `/dashboard/admin/students/${studentId}/notes`;
  const composerPath = `${listPath}/new`;
  const paramsQuery = await searchParams;
  const query = getNoteSearchQuery(paramsQuery.q);
  const returnTo = query ? `${listPath}?q=${encodeURIComponent(query)}` : listPath;
  const now = getRequestNow();
  // 개인 노트와 그 학생이 지금 속한 그룹의 그룹 노트를 함께 보이고, 그룹이 있으면 범위 보기를 둔다.
  const [personalNotes, groupNotes, workCounts, switcherStudents, switcherGroups] = await Promise.all([
    // 검색할 때만 전체 본문을 읽고, 아니면 미리보기용 앞부분만 읽는다.
    getPrivateNotes(studentId, { fullContent: Boolean(query) }),
    getStudentGroupNotes(studentId, { fullContent: Boolean(query) }),
    getStudentWorkCounts(studentId),
    // 머리 이름의 학생 고르기. 못 읽으면 이름만 보인다.
    getStudentOptions().catch(() => []),
    getLessonGroups().catch(() => []),
  ]);
  const notes = [
    ...personalNotes.map((note) => ({ ...note, groupName: null })),
    ...(groupNotes?.notes ?? []).map((note) => ({ ...note, groupName: groupNotes!.group.name })),
  ];
  const matchingNotes = searchPrivateNotes(notes, query);
  // 학생 열람(관리자만, 0044): 이 학생이 노트를 마지막으로 연 때. 그룹 노트도 이 학생 기준.
  const views = await getNoteViews(matchingNotes.map((note) => note.id), studentId);
  const rows = toNotesDatabaseRows(matchingNotes).map((row) => {
    const view = views[row.id]?.[0];
    return { ...row, viewedLabel: view ? formatNoteViewed(view.lastViewedAt, now) : null };
  });
  const name = student.displayName?.trim() || student.email;
  const timelineHref = buildNotesLessonsTimelineHref({ role: "admin", studentId });
  const trashHref = `/dashboard/notes/trash?studentId=${encodeURIComponent(studentId)}&returnTo=${encodeURIComponent(returnTo)}`;
  const body = (
    <StudentDetailLayout
      topBar={
        <>
          <StudentDetailTopBar
            studentId={studentId}
            activeTab="notes"
            switcher={switcherStudents.length > 1 ? { name, tab: "notes", students: switcherStudents, groups: switcherGroups } : null}
          />
          {/* 자동 저장은 목록을 revalidate하지 않으므로 편집에서 돌아오거나 창으로 돌아올 때 제목·날짜를 다시 받는다. */}
          <RouteAutoRefresh />
          <CollabNotifyRefresh topic="student-notes" id={studentId} since={now} keepPollingInterval />
        </>
      }
      head={
        <StudentDetailHead
          studentId={studentId}
          name={name}
          email={student.email}
          activeTab="notes"
          counts={{ assignments: workCounts.pendingFeedbackCount, qna: workCounts.openQnaCount }}
          switcherStudents={switcherStudents}
          switcherGroups={switcherGroups}
        />
      }
    >
      <StudentNotesTab timelineHref={timelineHref} trashHref={trashHref}>
        <NotesDatabase
          rows={rows}
          studentLabel={name}
          ownerId={session.user.id}
          returnTo={returnTo}
          returnFallback={listPath}
          composerPath={composerPath}
          searchAction={listPath}
          query={query}
          totalCount={notes.length}
          scopeFilter={groupNotes !== null}
          now={now}
          emptyMessage={query ? "검색 결과가 없습니다. 다른 단어로 검색하거나 검색을 초기화해 주세요." : "아직 이 학생 스페이스에 작성된 노트가 없습니다."}
        />
        <NotesMobileLinks timelineHref={timelineHref} trashHref={trashHref} />
      </StudentNotesTab>
    </StudentDetailLayout>
  );
  if (!isAdminWorkspaceEnabled(session.user.role)) return body;
  return <WorkPage feature="admin" role={session.user.role} actorId={session.user.id}
    pathname={listPath} params={paramsQuery} title={`${name} · 노트`} skeleton="student-notes" readAt={now}>
    {await renderStudentHubContent(body, switcherGroups)}
  </WorkPage>;
}
