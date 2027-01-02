/**
 * @file src/app/(app)/dashboard/qna/page.tsx
 * @description Q&A 스레드 목록 페이지(캔버스 Qna·MobileQna 보드).
 * 학생: 본인 스레드만, 어드민: 전체 + 학생명 표시. 어드민은 질문한 학생이 둘 이상이면 학생 필터(`?qnaStudent=`)를 둔다.
 */
export const dynamic = "force-dynamic";

import { RouteAutoRefresh } from "@/components/app-shell/RouteAutoRefresh";
import { WorkPage } from "@/components/app-shell/tabs/WorkPage";
import { getActiveAuthSession } from "@/lib/auth-guard";
import { redirectPage } from "@/components/student-view/redirect-page";
import { QnaLayout } from "@/components/qna/QnaLayout";
import { getQnaThreadList } from "@/lib/actions/qna";
import { ThreadList } from "@/components/qna/ThreadList";
import type { QnaStatus } from "@/db/schema";
import { safeReturnPath } from "@/lib/safe-return-path";
import { buildQnaListHref, resolveQnaFilter } from "@/lib/qna-routes";
import { normalizeDocumentSearchQuery } from "@/lib/document-search";
import { firstSearchValue } from "@/lib/portal-location";

type RawThread = Awaited<ReturnType<typeof getQnaThreadList>>["threads"][number];

type QnaThreadItem = {
  id: string;
  title: string;
  status: QnaStatus;
  createdAt: Date | null | undefined;
  updatedAt: Date | null | undefined;
  studentId: string | null | undefined;
  studentName: string | null | undefined;
  studentEmail: string | null | undefined;
  studentArchived?: boolean;
  searchPreview?: string;
};

export const metadata = { title: "1:1 질문" };

export default async function QnaPage({
  searchParams,
}: {
  searchParams: Promise<{ returnTo?: string; qnaStatus?: string | string[]; qnaQuery?: string | string[]; qnaStudent?: string | string[] }>;
}) {
  const readAt = new Date().getTime();
  const session = await getActiveAuthSession();
  if (!session?.user?.id) return redirectPage("/login");

  const isAdmin = session.user.role === "admin";
  const query = await searchParams;
  const parentReturnTo = safeReturnPath(
    query.returnTo,
    isAdmin ? "/dashboard/admin?section=work" : "/dashboard/student?section=today",
  );
  const filter = resolveQnaFilter(query.qnaStatus);
  const search = normalizeDocumentSearchQuery(query.qnaQuery);
  const { threads: rawThreads, studentOptions } = await getQnaThreadList(search);
  // 관리자 학생 필터는 검색 결과와 독립적으로 받은 질문에 등장한 학생만 허용한다.
  const requestedStudent = isAdmin ? firstSearchValue(query.qnaStudent) : null;
  const student = studentOptions.some((option) => option.id === requestedStudent) ? requestedStudent : null;
  const listHref = buildQnaListHref(parentReturnTo, filter, search, student);

  const threads: QnaThreadItem[] = rawThreads
    .filter((t: RawThread) => !student || t.studentId === student)
    .map((t: RawThread) => ({
      ...t,
      status: t.status as QnaStatus,
    }));

  // 머리 링크는 화면 안 상태 탭을 바꾼 뒤에도 그 탭으로 돌아오게 client에서 복귀 주소를 만든다.
  const context = { parentReturnTo, filter, search, student };

  return (
    <WorkPage role={session.user.role} actorId={session.user.id} pathname="/dashboard/qna" title="1:1 질문" skeleton="qna" readAt={readAt} params={query}>
      <RouteAutoRefresh />
      <QnaLayout isAdmin={isAdmin} context={context}>
        <ThreadList
          variant="tabs"
          threads={threads}
          isAdmin={isAdmin}
          returnTo={listHref}
          filter={filter}
          query={search}
          studentFilter={isAdmin && studentOptions.length > 1 ? { options: studentOptions, selected: student } : undefined}
        />
      </QnaLayout>
    </WorkPage>
  );
}
