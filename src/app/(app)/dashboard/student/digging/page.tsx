import { RouteAutoRefresh } from "@/components/app-shell/RouteAutoRefresh";
import { MobileDiggingPosition } from "@/components/digging/MobileDiggingList";
import { DiggingLayout, TrackHeading } from "@/components/digging/DiggingLayout";
/**
 * @file src/app/(app)/dashboard/student/digging/page.tsx
 * @description 학생 본인의 디깅 보드(Digging·MobileDigging 보드). 맨 위에 Stann의 디깅 피드백, 그 아래 플레이리스트 목록(트랙 가져오기 포함)과 아티스트·레이블, 아래에 트랙 값 편집·삭제와 컬럼 관리를 전체 화면에서 제공한다.
 * 이동은 사이드바(좁은 화면은 메뉴 서랍)가 맡고, 좁은 화면 위쪽 막대 오른쪽에 트랙 추가를 둔다.
 * 캘린더·홈 등에서 `returnTo`와 함께 열면 좁은 화면 위쪽 막대 왼쪽이 그 화면으로 돌아가는 뒤로가 된다.
 */
import { redirectPage } from "@/components/student-view/redirect-page";
import { WorkPage } from "@/components/app-shell/tabs/WorkPage";
import { getRequestNow } from "@/lib/request-time";
import { getActiveAuthSession } from "@/lib/auth-guard";
import { getDiggingTracks, getOrSeedColumns } from "@/lib/actions/digging";
import { getDiggingNames } from "@/lib/actions/digging-names";
import { getDiggingPlaylists } from "@/lib/actions/digging-playlists";
import { getDiggingFeedbacks } from "@/lib/actions/digging-feedback";
import { DiggingFeedbackList } from "@/components/digging/DiggingFeedbackPanel";
import { safeReturnPath } from "@/lib/safe-return-path";
import { StudentDiggingWorkspace } from "@/components/digging/StudentDiggingWorkspace";
import type { DiggingColumnType } from "@/db/schema";

export const metadata = { title: "디깅 보드" };

type RawColumn = Awaited<ReturnType<typeof getOrSeedColumns>>[number];

export default async function StudentDiggingPage({
  searchParams,
}: {
  searchParams: Promise<{ returnTo?: string | string[] }>;
}) {
  const session = await getActiveAuthSession();
  if (!session?.user?.id) return redirectPage("/login");
  if (session.user.role !== "student") return redirectPage("/dashboard/admin");

  const studentId = session.user.id;
  const query = await searchParams;
  const returnTo = safeReturnPath(query.returnTo, "");
  const [columns, tracks, playlists, names, feedbacks] = await Promise.all([
    getOrSeedColumns(studentId),
    getDiggingTracks(studentId),
    getDiggingPlaylists(studentId),
    getDiggingNames(studentId),
    getDiggingFeedbacks(studentId),
  ]);

  return (
    <WorkPage role={session.user.role} actorId={studentId} pathname="/dashboard/student/digging" title="디깅" skeleton="board" readAt={getRequestNow()} params={query}>
    <RouteAutoRefresh />
    <MobileDiggingPosition key={studentId} scope={studentId}>
    <DiggingLayout>
      {/* Stann이 날짜별로 남긴 피드백(알림을 누르면 그 날짜 줄로 온다, 캔버스 FlowGaps1123 ④). */}
      <DiggingFeedbackList feedbacks={feedbacks} />
      <StudentDiggingWorkspace
        studentId={studentId}
        playlists={playlists}
        names={names}
        board={{
          heading: <TrackHeading />,
          mobileTopBar: true,
          mobileBack: returnTo ? { href: returnTo, label: "이전 화면으로" } : undefined,
          initialColumns: columns.map((c: RawColumn) => ({
            id: c.id,
            name: c.name,
            columnType: c.columnType as DiggingColumnType,
            options: c.options,
            isDefault: c.isDefault ?? false,
            sortOrder: c.sortOrder ?? 0,
          })),
          initialTracks: tracks,
        }}
      />
    </DiggingLayout>
    </MobileDiggingPosition>
    </WorkPage>
  );
}
