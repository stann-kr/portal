/**
 * 관리자 메모(캔버스 MemoNav1127 ①). 사이드바 "메모"와 업무함 레슨 줄 "메모"가 이 화면을 연다.
 * 노트 없이 학생·날짜마다 남기는 메모를 날짜 먼저 고르는 화면에서 쓴다. 그날 레슨 학생이 먼저 보인다.
 * 학생 상세 개요의 "날짜별 메모"와 같은 메모를 읽고 쓴다(2026-11-27 사용자 요청 "접근이 너무 깊다").
 */
import { WorkPage } from "@/components/app-shell/tabs/WorkPage";
import { redirectPage } from "@/components/student-view/redirect-page";
import { MobileTopBar } from "@/components/app-shell/AppSidebar";
import { MemoPage } from "@/components/lesson/MemoLayout";
import { AdminMemoBoard } from "@/components/lesson/AdminMemoBoard";
import { getAdminMemoBoard } from "@/lib/actions/instructorMemos";
import { getActiveAuthSession } from "@/lib/auth-guard";
import { parsePastRows } from "@/lib/past-rows";
import { firstSearchValue } from "@/lib/portal-location";
import { getRequestNow } from "@/lib/request-time";

export const metadata = { title: "메모" };

export default async function AdminMemosPage({
  searchParams,
}: {
  searchParams: Promise<{ date?: string | string[]; student?: string | string[]; past?: string | string[] }>;
}) {
  const session = await getActiveAuthSession();
  if (!session?.user?.id) return redirectPage("/login");
  if (session.user.role !== "admin") return redirectPage("/dashboard/student");

  const params = await searchParams;
  const board = await getAdminMemoBoard({
    date: firstSearchValue(params.date),
    studentId: firstSearchValue(params.student),
    pastRows: parsePastRows(firstSearchValue(params.past)),
    now: new Date(getRequestNow()),
  });

  const body = (
    <MemoPage>
      <MobileTopBar title="메모" />
      <AdminMemoBoard board={board} actorId={session.user.id} />
    </MemoPage>
  );

  return (
    <WorkPage feature="memos" role={session.user.role} actorId={session.user.id} pathname={"/dashboard/admin/memos"}
      title="메모" skeleton="memos" readAt={getRequestNow()} params={params}>
      {body}
    </WorkPage>
  );
}
