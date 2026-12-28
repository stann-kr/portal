/**
 * 관리자 전체 노트 목록(개선 2차 시안 3번). 사이드바 "노트"와 일정 머리줄의 "전체 노트 보기"가 이 화면으로 온다.
 * 모든 활성 학생의 노트를 최근 수정순으로 50개씩 보이고, 학생 필터(`?student=`)·제목·본문 검색(`?q=`)·다음 페이지(`?cursor=`)를 둔다.
 * 주소에 학생이 없으면 마지막에 고른 학생으로 연다(`admin-list-filter-memory`).
 * 검색·필터·페이지는 서버 SQL이 처리하고, 화면에는 표에 필요한 필드와 짧은 미리보기만 온다.
 * 학생을 골라 둔 상태면 머리 오른쪽 "새 노트"(좁은 화면은 위쪽 막대 +)가 그 학생의 새 노트를 열고, 저장하거나 닫으면
 * 지금 보던 목록(같은 필터·검색·페이지)으로 돌아온다. "전체 학생"이면 그룹·학생을 고르는 화면을 먼저 연다(캔버스 AdminUx1123 ①).
 */
import Link from "@/components/ui/app-link";
import { redirectPage } from "@/components/student-view/redirect-page";
import { Plus } from "lucide-react";
import { buildAdminStudentNotesHref } from "@/components/admin/StudentDetailTabs";
import { buttonClassName } from "@/components/ui/button";
import { MobileTopBar } from "@/components/app-shell/AppSidebar";
import { ADMIN_NOTE_PICKER_HREF } from "@/components/app-shell/navigation";
import { formatGroupLabel } from "@/lib/lesson-group-rules";
import { WorkPage } from "@/components/app-shell/tabs/WorkPage";
import { RouteAutoRefresh } from "@/components/app-shell/RouteAutoRefresh";
import { CollabNotifyRefresh } from "@/components/app-shell/CollabNotifyRefresh";
import { AllNotesTable, type AllNotesTableRow } from "@/components/notes/AllNotesTable";
import { getNoteSearchQuery } from "@/components/notes/NoteSearch";
import { AllNotesLayout, ALL_NOTES_PATH as LIST_PATH } from "@/components/notes/NoteListLayout";
import { NotesEmptyState } from "@/components/notes/PrivateNoteList";
import { getAllStudentNotes } from "@/lib/actions/all-notes";
import { getNoteViews } from "@/lib/actions/noteViews";
import { formatNoteViewed } from "@/components/notes/note-display";
import { ALL_NOTE_KIND_LABELS, ALL_NOTES_PAGE_SIZE } from "@/lib/all-notes-query";
import { getActiveAuthSession } from "@/lib/auth-guard";
import { toNotesDatabaseRow } from "@/lib/notes-database";
import { getRequestNow } from "@/lib/request-time";
import { getUnifiedItemSpaceLabel } from "@/lib/unified-item-normalization";
import { firstSearchValue } from "@/lib/portal-location";
import { cookies } from "next/headers";
import { ADMIN_LIST_FILTER_COOKIES, resolveRememberedStudent } from "@/lib/admin-list-filter-memory";

export const metadata = { title: "전체 노트" };

const PAGE_LINK_CLASS =
  "inline-flex min-h-11 items-center gap-1 bg-plate-key px-3 text-ui font-medium text-foreground transition-colors hover:bg-plate-key-hi focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring md:min-h-8";

export default async function AdminAllNotesPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string | string[]; student?: string | string[]; cursor?: string | string[] }>;
}) {
  const session = await getActiveAuthSession();
  if (!session?.user?.id) return redirectPage("/login");
  if (session.user.role !== "admin") return redirectPage("/dashboard/student");

  const params = await searchParams;
  const query = getNoteSearchQuery(params.q);
  const now = getRequestNow();
  const { students, selectedStudentId, notes, continued, nextCursor } = await getAllStudentNotes({
    studentId: resolveRememberedStudent(firstSearchValue(params.student), (await cookies()).get(ADMIN_LIST_FILTER_COOKIES.notes)?.value),
    query,
    cursor: firstSearchValue(params.cursor),
  });
  const labels = new Map(students.map((student) => [student.id, getUnifiedItemSpaceLabel(student)]));
  // 학생 열람(관리자만, 0044): 노트마다 가장 최근에 연 학생의 시각. 그룹 노트는 멤버 중 가장 최근.
  const views = await getNoteViews(notes.map((note) => note.id));
  const rows: AllNotesTableRow[] = notes.map((note) => ({
    // 서버가 이미 짧은 미리보기(검색이면 일치 주변)를 만들었으므로 본문 HTML 없이 행을 만든다.
    ...toNotesDatabaseRow({ ...note, contentHtml: "", searchPreview: note.preview }),
    studentLabel: note.groupName ? formatGroupLabel(note.groupName) : labels.get(note.studentId) ?? "학생",
    kindLabel: ALL_NOTE_KIND_LABELS[note.kind],
    viewedLabel: views[note.id]?.[0] ? formatNoteViewed(views[note.id][0].lastViewedAt, now) : null,
  }));

  const search = new URLSearchParams();
  if (selectedStudentId) search.set("student", selectedStudentId);
  const filterOnlyHref = search.size > 0 ? `${LIST_PATH}?${search.toString()}` : LIST_PATH;
  if (query) search.set("q", query);
  const firstPageHref = search.size > 0 ? `${LIST_PATH}?${search.toString()}` : LIST_PATH;
  const pageSearch = (cursor: string) => {
    const next = new URLSearchParams(search);
    next.set("cursor", cursor);
    return `${LIST_PATH}?${next.toString()}`;
  };
  const currentCursor = continued ? firstSearchValue(params.cursor) : null;
  // 노트에서 돌아오면 같은 페이지로 온다.
  const returnTo = currentCursor ? pageSearch(currentCursor) : firstPageHref;
  const countLabel = `${continued ? "이어서 " : ""}${query ? "검색 결과" : "노트"} ${rows.length}개${nextCursor ? " · 더 있음" : ""}`;
  const selectedLabel = selectedStudentId ? labels.get(selectedStudentId) ?? null : null;
  const newNote = selectedStudentId && selectedLabel
    ? { href: `${buildAdminStudentNotesHref(selectedStudentId)}/new?returnTo=${encodeURIComponent(returnTo)}`, label: `${selectedLabel} 새 노트` }
    : { href: `${ADMIN_NOTE_PICKER_HREF}?returnTo=${encodeURIComponent(returnTo)}`, label: "새 노트" };
  const emptyMessage = continued
    ? "이 뒤로는 노트가 없습니다."
    : query
      ? "검색 결과가 없습니다. 다른 단어로 검색하거나 검색을 초기화해 주세요."
      : students.length === 0
        ? "등록된 학생이 없습니다. 수강생을 먼저 추가해 주세요."
        : "아직 작성된 노트가 없습니다.";

  return (
    <WorkPage feature="admin" role={session.user.role} actorId={session.user.id} pathname={LIST_PATH}
      params={params} title="전체 노트" skeleton="all-notes" readAt={now}>
      <MobileTopBar title="노트" create />
      {/* 자동 저장은 목록을 revalidate하지 않으므로 편집에서 돌아오거나 창으로 돌아올 때 제목·날짜를 다시 받는다. */}
      <RouteAutoRefresh />
      {/* 서버에서 확인한 학생 한 명만 구독한다. 전체 화면에서는 학생 수만큼 연결을 만들지 않는다. */}
      {selectedStudentId ? <CollabNotifyRefresh topic="student-notes" id={selectedStudentId} since={now} keepPollingInterval /> : null}
      <AllNotesLayout
        query={query}
        data={{
          newNote,
          students: students.map((student) => ({ id: student.id, label: labels.get(student.id) ?? student.email })),
          selectedStudentId,
          selectedLabel,
          countLabel,
          returnTo,
          filterOnlyHref,
        }}
      >
        {rows.length === 0 ? (
          <NotesEmptyState message={emptyMessage}>
            {!continued && !query && students.length === 0 ? (
              <Link href="/dashboard/admin/students/new" className={buttonClassName({ variant: "outline", size: "sm" })}>
                <Plus className="size-3.5" strokeWidth={1.8} aria-hidden="true" />수강생 추가
              </Link>
            ) : null}
          </NotesEmptyState>
        ) : (
          <AllNotesTable rows={rows} returnTo={returnTo} now={now} />
        )}
        {continued || nextCursor ? (
          <nav aria-label="노트 페이지" className="flex items-center justify-between gap-3 pt-2">
            {continued ? (
              <Link href={firstPageHref} className={PAGE_LINK_CLASS}><span aria-hidden="true">←</span> 처음부터 보기</Link>
            ) : <span />}
            {nextCursor ? (
              <Link href={pageSearch(nextCursor)} className={PAGE_LINK_CLASS}>다음 <span className="tabular-nums">{ALL_NOTES_PAGE_SIZE}</span>개 더 보기 <span aria-hidden="true">→</span></Link>
            ) : null}
          </nav>
        ) : null}
      </AllNotesLayout>
    </WorkPage>
  );
}
