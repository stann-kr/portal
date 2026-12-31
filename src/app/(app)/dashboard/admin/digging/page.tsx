import { MobileDiggingDays, MobileDiggingPosition } from "@/components/digging/MobileDiggingList";
import { WorkPage } from "@/components/app-shell/tabs/WorkPage";
/**
 * 관리자 디깅(캔버스 FlowGaps1123 ②). 사이드바 "디깅"이 이 화면을 연다.
 * 수강 중인 학생 전체(또는 `?student=`로 고른 한 명)가 디깅한 날을 최근 순으로 보이고, 날마다 트랙·플레이리스트·아티스트·레이블 수와
 * 피드백·확인 여부를 둔다. 피드백 전과 끝난 날을 따로 읽고, 끝난 날은 `?past=`만큼 펼친다. 피드백 전인 날은 "확인"으로, 확인한 날은 "확인 취소"로 그 자리에서 바꾼다. 줄을 누르면 학생 상세 디깅 탭의 그 날짜 줄로 가서 바로 피드백을 남긴다.
 */
import Link from "@/components/ui/app-link";
import { Fragment } from "react";
import { cookies } from "next/headers";
import { redirectPage } from "@/components/student-view/redirect-page";
import { MobileTopBar } from "@/components/app-shell/AppSidebar";
import { RouteAutoRefresh } from "@/components/app-shell/RouteAutoRefresh";
import { DiggingAckButton } from "@/components/digging/DiggingAckButton";
import { formatDiggingDay } from "@/lib/digging-day";
import { ActivityLayout, ActivitySection, DIGGING_ITEM, DIGGING_ROW } from "@/components/admin/ActivityLayout";
import {
  LedgerEmptyRow,
} from "@/components/student-portal/today/HomeSection";
import { getAdminDiggingOverview, type DiggingDay } from "@/lib/actions/digging-feedback";
import { ADMIN_LIST_FILTER_COOKIES, resolveRememberedStudent } from "@/lib/admin-list-filter-memory";
import { getActiveAuthSession } from "@/lib/auth-guard";
import { ADMIN_DIGGING_HREF } from "@/components/app-shell/navigation";
import { PastMoreLink } from "@/components/ui/past-more-link";
import { TruncatedNote } from "@/components/ui/truncated-note";
import { adminListHref, parsePastRows, PAST_ROWS_STEP } from "@/lib/past-rows";
import { firstSearchValue } from "@/lib/portal-location";
import { STATUS_TONE_DOT_CLASS_NAMES } from "@/lib/portal-status";
import { getRequestNow } from "@/lib/request-time";
import { buildAdminStudentDetailHref, diggingFeedbackAnchorId } from "@/lib/student-space-routes";
import { cn } from "@/lib/utils";

export const metadata = { title: "디깅" };

/** 종류별 수. 좁은 화면에서는 항목 사이에서만 줄을 바꾼다("아티스트·레이블 3"은 나누지 않는다). */
function counts(day: DiggingDay) {
  const parts = [
    day.trackCount > 0 ? `트랙 ${day.trackCount}` : null,
    day.playlistCount > 0 ? `플레이리스트 ${day.playlistCount}` : null,
    day.nameCount > 0 ? `아티스트·레이블 ${day.nameCount}` : null,
  ].filter(Boolean);
  if (parts.length === 0) return "피드백만 남음";
  return parts.map((part, index) => (
    <Fragment key={part}>{index > 0 ? " " : null}<span className="whitespace-nowrap">{part}{index < parts.length - 1 ? " ·" : null}</span></Fragment>
  ));
}

function DayRow({ day, studentLabel }: { day: DiggingDay; studentLabel: string }) {
  const href = `${buildAdminStudentDetailHref(day.studentId, "digging")}#${diggingFeedbackAnchorId(day.dugOn)}`;
  const done = day.feedback !== null;
  const acked = !done && day.ackedAt !== null;
  const dayLabel = formatDiggingDay(day.dugOn);
  return (
    // 줄은 학생 상세로 가는 링크이고, 확인 키는 링크 안이 아니라 그 위 오른쪽에 겹쳐 둔다(링크 안에 버튼을 둘 수 없다).
    // 줄 색(줄무늬·hover)은 li가 정해 키가 그 줄의 판 톤을 물려받고, 링크는 키 자리만큼 오른쪽을 비워 상태 열이 줄마다 같은 자리에 온다.
    <li className={DIGGING_ITEM}>
      <Link href={href} className={cn(DIGGING_ROW, "pr-[120px]")}>
        <span className="min-w-0 basis-full truncate text-md font-medium @min-[800px]:flex-1 @min-[800px]:basis-auto @min-[800px]:text-body">{dayLabel}</span>
        <span className="truncate text-ui text-secondary-foreground @max-[800px]:shrink-0 @max-[800px]:self-baseline @max-[800px]:max-w-[45%] @min-[800px]:order-first @min-[800px]:w-32 @min-[800px]:shrink-0">{studentLabel}</span>
        <span className="label-ko min-w-0 flex-1 text-muted-foreground @max-[800px]:-ml-1.5 @max-[800px]:self-baseline @max-[800px]:before:mr-1.5 @max-[800px]:before:content-['·'] @min-[800px]:w-64 @min-[800px]:flex-none">{counts(day)}</span>
        <span className={cn(
          "inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap text-ui text-secondary-foreground @max-[800px]:basis-full @min-[800px]:w-28",
          // 좁은 화면의 "피드백 전" 구역은 띠가 이미 상태를 말한다.
          !done && !acked && "@max-[800px]:sr-only",
        )}>
          <span aria-hidden="true" className={cn("size-1.5 shrink-0", STATUS_TONE_DOT_CLASS_NAMES[done || acked ? "success" : "warning"])} />
          {done ? "피드백 남김" : acked ? "확인함" : "피드백 전"}
        </span>
      </Link>
      {done ? null : (
        <DiggingAckButton
          studentId={day.studentId}
          dugOn={day.dugOn}
          acked={acked}
          label={`${studentLabel} ${dayLabel}`}
          className="absolute inset-y-0 right-3.5"
        />
      )}
    </li>
  );
}

export default async function AdminDiggingPage({
  searchParams,
}: {
  searchParams: Promise<{ student?: string | string[]; past?: string | string[] }>;
}) {
  const session = await getActiveAuthSession();
  if (!session?.user?.id) return redirectPage("/login");
  if (session.user.role !== "admin") return redirectPage("/dashboard/student/digging");

  const params = await searchParams;
  const pastRows = parsePastRows(firstSearchValue(params.past));
  const { students, selectedStudentId, waiting, done, totals } = await getAdminDiggingOverview({
    pastRows,
    studentId: resolveRememberedStudent(firstSearchValue(params.student), (await cookies()).get(ADMIN_LIST_FILTER_COOKIES.digging)?.value),
  }, new Date(getRequestNow()));
  const labels = new Map(students.map((student) => [student.id, student.label]));
  const label = (id: string) => labels.get(id) ?? "학생";

  return (
    <WorkPage feature="admin" role={session.user.role} actorId={session.user.id!} pathname="/dashboard/admin/digging"
      title="디깅" skeleton="digging-list" readAt={getRequestNow()} params={params}>
    <MobileDiggingPosition key={selectedStudentId} scope={`overview:${session.user.id}:${selectedStudentId}`}>
    <ActivityLayout kind="digging" data={{ students, selectedStudentId, totals: [totals.waiting, totals.weekTracks, totals.waiting + totals.done] }}>
      <MobileTopBar title="디깅" />
      {/* 학생이 디깅을 기록하거나 다른 탭에서 피드백하면 돌아올 때 목록을 다시 받는다. */}
      <RouteAutoRefresh />
      <ActivitySection id="admin-digging-waiting-heading" count={totals.waiting}>
        {waiting.length === 0 ? (
          <LedgerEmptyRow>
            {totals.done === 0 ? "아직 디깅한 학생이 없습니다." : "모든 디깅에 피드백을 남기거나 확인했습니다."}
          </LedgerEmptyRow>
        ) : (
          <MobileDiggingDays>{waiting.map((day) => <DayRow key={`${day.studentId}:${day.dugOn}`} day={day} studentLabel={label(day.studentId)} />)}</MobileDiggingDays>
        )}
        {totals.waiting > waiting.length ? (
          <TruncatedNote>최근 {waiting.length}건만 보입니다. 피드백을 남기거나 확인하면 남은 {totals.waiting - waiting.length}건이 이어서 보입니다.</TruncatedNote>
        ) : null}
      </ActivitySection>

      <ActivitySection id="admin-digging-done-heading" count={totals.done}>
        {done.length === 0 ? (
          <LedgerEmptyRow>아직 피드백을 남기거나 확인한 날이 없습니다.</LedgerEmptyRow>
        ) : (
          <MobileDiggingDays next={
            <PastMoreLink label="지난 디깅" unit="건" rows={pastRows} shown={done.length} total={totals.done}
              nextHref={adminListHref(ADMIN_DIGGING_HREF, selectedStudentId, pastRows + PAST_ROWS_STEP)} />
          }>
            {done.map((day) => <DayRow key={`${day.studentId}:${day.dugOn}`} day={day} studentLabel={label(day.studentId)} />)}
          </MobileDiggingDays>
        )}
      </ActivitySection>
    </ActivityLayout>
    </MobileDiggingPosition>
    </WorkPage>
  );
}
