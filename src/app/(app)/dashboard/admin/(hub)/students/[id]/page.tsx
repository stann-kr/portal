import { RouteAutoRefresh } from "@/components/app-shell/RouteAutoRefresh";
import { MobileDiggingPosition } from "@/components/digging/MobileDiggingList";
import { WorkPage } from "@/components/app-shell/tabs/WorkPage";
import { isAdminWorkspaceEnabled } from "@/lib/work-tabs-rollout";
import { renderStudentHubContent } from "../../StudentHubContent";
import { validNoteMemoDate } from "@/lib/note-memo-date";
/**
 * @file src/app/(app)/dashboard/admin/students/[id]/page.tsx
 * @description 학생 상세 페이지 (Admin 전용) — RSC 탭 통합 뷰(AdminStudentDetail·Assignments·Digging·Qna 보드).
 * URL searchParams(?tab=xxx)로 개요 / 과제 / 디깅 / Q&A 전환. 노트 탭은 학생 스페이스 노트 화면으로 보낸다.
 * 각 탭은 서버에서 데이터를 병렬 fetch하여 렌더링.
 */
import { Suspense } from "react";
import { StudentTabLoading } from "@/components/admin/StudentTabLoading";
import { DIGGING_TAB_BODY, SubmittedTasksHeader } from "@/components/admin/StudentTabLayout";
import { TrackHeading } from "@/components/digging/DiggingLayout";
import { redirectPage } from "@/components/student-view/redirect-page";
import Link from "@/components/ui/app-link";
import { FileText, Lock, Play } from "lucide-react";
import { getActiveAuthSession } from "@/lib/auth-guard";
import {
  getStudentAccountState,
  getStudentById,
  getStudentDeletionState,
  getStudentOptions,
  getStudentWorkCounts,
  type StudentDeletionState,
} from "@/lib/actions/students";
import { getCurriculumByStudent } from "@/lib/actions/curriculum";
import { isCurriculumVisible } from "@/lib/curriculum-visibility";
import { getConnectedLessonsForStudent, getLessonsByStudent, getSubscribedLessonsForStudent } from "@/lib/actions/lessons";
import { getOrSeedColumns, getDiggingTracks } from "@/lib/actions/digging";
import { DiggingTabs } from "@/components/digging/DiggingTabs";
import { getDiggingNames } from "@/lib/actions/digging-names";
import { getDiggingPlaylists } from "@/lib/actions/digging-playlists";
import { getStudentDiggingDays } from "@/lib/actions/digging-feedback";
import { DiggingFeedbackPanel } from "@/components/digging/DiggingFeedbackPanel";
import { getQnaThreadsByStudent } from "@/lib/actions/qna";
import { getAssignmentSummariesByStudent } from "@/lib/actions/assignments";
import { getAssignmentTasksForStudent } from "@/lib/actions/assignmentTasks";
import { AdminAssignmentsPanel } from "@/components/admin/assignments/AdminAssignmentsPanel";
import { getLessonGroups, getStudentGroupLessonStarts, getStudentLessonGroup } from "@/lib/actions/lessonGroups";
import { getStudentCalendarFeedIssuedAt } from "@/lib/actions/calendarFeed";
import { getCalendarSyncTargetState, type CalendarSyncTargetState } from "@/lib/actions/calendarSync";
import { getGuidePractice } from "@/lib/actions/guidePractice";
import type { GuidePractice } from "@/lib/guide-practice";
import { getStudentGuideAccess, type StudentGuideAccessView } from "@/lib/actions/guideAccess";
import { StatusBadge } from "@/components/ui/status-badge";
import { getSubmissionReviewStatus } from "@/lib/assignment-submission";
import { SUBMISSION_REVIEW_PORTAL_STATUS } from "@/lib/portal-status";
import { formatKstShortDate } from "@/lib/kst-format";
import { describeAssignmentSubmission } from "@/lib/unified-item-normalization";
import { buildAdminStudentNotesHref } from "@/components/admin/StudentDetailTabs";
import { StudentDetailLayout } from "@/components/admin/StudentDetailLayout";
import { StudentDetailHead } from "@/components/admin/StudentDetailHead";
import { OverviewTab } from "@/components/admin/OverviewTab";
import { DiggingBoard } from "@/components/digging/DiggingBoard";
import { PlaylistSection } from "@/components/digging/PlaylistSection";
import { ThreadList } from "@/components/qna/ThreadList";
import {
  LEDGER_ROW_CLASS,
  LedgerSection,
} from "@/components/student-portal/today/HomeSection";
import { resolveQnaFilter } from "@/lib/qna-routes";
import { normalizeDocumentSearchQuery } from "@/lib/document-search";
import { cn } from "@/lib/utils";
import type { DiggingColumnType, QnaStatus } from "@/db/schema";
import {
  buildAdminStudentDetailHref,
  resolveStudentDetailTab,
  type StudentDetailTab,
} from "@/lib/student-space-routes";
import { getRequestNow } from "@/lib/request-time";
import { StudentDetailTopBar } from "./StudentDetailTopBar";
import { InstructorMemoEditor } from "@/components/lesson/InstructorMemoEditor";
import { getDatedInstructorMemos, getInstructorMemo } from "@/lib/actions/instructorMemos";
import { DatedInstructorMemos } from "@/components/lesson/DatedInstructorMemos";
import { kstTodayKey } from "@/lib/assignment-recurrence";
import { getLessonNoteIdsForStudent } from "@/lib/actions/lesson-notes";
import { buildArchivedStudentHref, isArchivedStudent } from "@/lib/archived-student-records";
import { resolveAssignmentCompose, type AssignmentComposeKind } from "@/lib/admin-create-links";
import { safeReturnPath } from "@/lib/safe-return-path";
import { firstSearchValue, portalSearchString } from "@/lib/portal-location";
import { legacyRedirectTarget } from "@/lib/legacy-dashboard-routes";

type RawColumn = Awaited<ReturnType<typeof getOrSeedColumns>>[number];
type RawQnaThread = Awaited<ReturnType<typeof getQnaThreadsByStudent>>[number];

// ─── 탭별 콘텐츠 ───────────────────────────────────

async function DiggingTabContent({ actorId, studentId }: { actorId: string; studentId: string }) {
  const [columns, tracks, playlists, names, { days, truncated }] = await Promise.all([
    getOrSeedColumns(studentId),
    getDiggingTracks(studentId),
    getDiggingPlaylists(studentId),
    getDiggingNames(studentId),
    getStudentDiggingDays(studentId),
  ]);

  return (
    <MobileDiggingPosition key={studentId} scope={`${actorId}:${studentId}`}>
    <div className={DIGGING_TAB_BODY}>
      {/* 날짜별 피드백을 맨 위에 둔다(관리자 디깅 화면·알림이 이 날짜 줄로 바로 온다, 캔버스 FlowGaps1123 ④). */}
      <DiggingFeedbackPanel actorId={actorId} studentId={studentId} days={days} truncated={truncated} />
      <DiggingTabs key={studentId} studentId={studentId} initialNames={names} trackCount={tracks.length}>
        <>
            <PlaylistSection studentId={studentId} initialPlaylists={playlists} viewer="admin" />
            <DiggingBoard
              heading={<TrackHeading />}
              initialColumns={columns.map((c: RawColumn) => ({
                id: c.id,
                name: c.name,
                columnType: c.columnType as DiggingColumnType,
                options: c.options,
                isDefault: c.isDefault ?? false,
                sortOrder: c.sortOrder ?? 0,
              }))}
              initialTracks={tracks}
              readonly
            />
        </>
      </DiggingTabs>
    </div>
    </MobileDiggingPosition>
  );
}

async function AssignmentsTabContent({
  actorId,
  studentId,
  referenceTime,
  compose,
  work,
}: {
  actorId: string;
  studentId: string;
  referenceTime: Date;
  compose: { kind: AssignmentComposeKind; returnTo: string | null; group: boolean } | null;
  work: boolean;
}) {
  // 작업 탭의 재조회는 기존 회차만 읽는다.
  const { tasks, recurrences } = await getAssignmentTasksForStudent(studentId, { readOnly: work });
  const [summaries, studentOptions, lessonGroup] = await Promise.all([
    getAssignmentSummariesByStudent(studentId),
    getStudentOptions().catch(() => []),
    getStudentLessonGroup(studentId),
  ]);
  const returnTo = buildAdminStudentDetailHref(studentId, "assignments");
  const freeSubmissions = summaries.filter((assignment) => assignment.taskTitle === null);

  return (
    <div className="flex flex-col gap-5 md:gap-7">
      <AdminAssignmentsPanel
        actorId={actorId}
        studentId={studentId}
        tasks={tasks}
        recurrences={recurrences}
        referenceTime={referenceTime}
        returnTo={returnTo}
        studentOptions={studentOptions}
        lessonGroup={lessonGroup ? { name: lessonGroup.name, memberIds: lessonGroup.members.map((member) => member.id) } : null}
        initialCompose={compose?.kind ?? null}
        composeReturnTo={compose?.returnTo ?? null}
        composeForGroup={compose?.group ?? false}
        prepareOccurrences={work}
      />
      {/* 과제에 연결된 제출은 위 "낸 과제" 줄에서 보이므로, 여기에는 과제 없이 자유롭게 낸 제출만 둔다. 없으면 섹션을 숨긴다(C-06). */}
      {freeSubmissions.length > 0 ? (
        <LedgerSection labelledBy={`assignments-heading-${studentId}`} className="max-w-[880px]">
          <SubmittedTasksHeader id={`assignments-heading-${studentId}`} count={freeSubmissions.length} />
          <ul>
            {freeSubmissions.map((assignment) => {
              const submitted = formatKstShortDate(assignment.submittedAt, "", referenceTime);
              return (
                <li key={assignment.id}>
                  <Link
                    href={`/dashboard/student/assignments/${encodeURIComponent(assignment.id)}?student=${encodeURIComponent(studentId)}&returnTo=${encodeURIComponent(returnTo)}`}
                    className={cn(LEDGER_ROW_CLASS, "flex min-h-15 items-center gap-3.5 py-2")}
                  >
                    <span aria-hidden="true" className="flex size-8 shrink-0 items-center justify-center rounded-md bg-muted text-secondary-foreground">
                      {assignment.mediaUrl
                        ? <Play className="size-3.5 fill-current" strokeWidth={1.6} />
                        : <FileText className="size-3.5" strokeWidth={1.6} />}
                    </span>
                    <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                      <span className="truncate text-body font-medium">{describeAssignmentSubmission(assignment)}</span>
                      <span className="text-xs text-muted-foreground">
                        {submitted ? `${submitted} 제출` : "제출일 미정"} · 피드백 {assignment.feedbackCount}건
                      </span>
                    </span>
                    <StatusBadge status={SUBMISSION_REVIEW_PORTAL_STATUS[getSubmissionReviewStatus(assignment)]} />
                  </Link>
                </li>
              );
            })}
          </ul>
        </LedgerSection>
      ) : null}
    </div>
  );
}

async function QnaTabContent({ studentId, filter, query }: { studentId: string; filter: ReturnType<typeof resolveQnaFilter>; query: string }) {
  const rawThreads = await getQnaThreadsByStudent(studentId, query);
  const threads = rawThreads.map((t: RawQnaThread) => ({
    ...t,
    status: t.status as QnaStatus,
  }));

  return (
    <div className="max-w-[880px]">
      <ThreadList
        threads={threads}
        isAdmin={true}
        returnTo={buildAdminStudentDetailHref(studentId, "qna")}
        filter={filter}
        query={query}
        variant="chips"
      />
    </div>
  );
}

// ─── 메인 페이지 (RSC) ────────────────────────────

export const metadata = { title: "학생 상세" };

export default async function StudentDetailPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{
    memoDate?: string | string[];
    tab?: string;
    qnaStatus?: string | string[];
    qnaQuery?: string | string[];
    compose?: string | string[];
    returnTo?: string | string[];
    recipients?: string | string[];
  }>;
}) {
  const session = await getActiveAuthSession();
  if (!session?.user || session.user.role !== "admin") return redirectPage("/login");

  const { id: studentId } = await params;
  const rawSearchParams = await searchParams;
  const { tab = "overview", qnaStatus, qnaQuery, compose: composeParam, returnTo: returnToParam, recipients: recipientsParam } = rawSearchParams;
  const activeTab: StudentDetailTab = resolveStudentDetailTab(tab);
  if (tab !== activeTab) return redirectPage(buildAdminStudentDetailHref(studentId, activeTab));

  const student = await getStudentById(studentId);
  // 수강 종료한 학생은 보기 전용 상세에서 본다(캔버스 UxReview1120Policies ⑩).
  if (!student) {
    if (await isArchivedStudent(studentId, true)) return redirectPage(`/dashboard/admin/students/members/${encodeURIComponent(studentId)}`);
    return redirectPage(await isArchivedStudent(studentId) ? buildArchivedStudentHref(studentId) : "/dashboard/admin");
  }
  // 노트 탭은 검색·표/목록을 갖춘 학생 스페이스 노트 화면이 canonical이다(AdminStudentNotes 보드). 예전 `?tab=notes`는
  // proxy가 먼저 넘기고(나머지 query 포함), 여기는 그 뒤의 안전망이다.
  if (activeTab === "notes") {
    return redirectPage(legacyRedirectTarget({
      role: "admin",
      pathname: `/dashboard/admin/students/${encodeURIComponent(studentId)}`,
      search: portalSearchString(rawSearchParams),
    }) ?? buildAdminStudentNotesHref(studentId));
  }
  const [workCounts, lessonGroup, groupLessonStarts, switcherStudents, switcherGroups] = await Promise.all([
    getStudentWorkCounts(studentId),
    activeTab === "overview" ? getStudentLessonGroup(studentId) : Promise.resolve(null),
    activeTab === "overview" ? getStudentGroupLessonStarts(studentId) : Promise.resolve([]),
    // 머리 이름의 학생 고르기(캔버스 UxReview1120Admin ③). 못 읽으면 이름만 보인다.
    getStudentOptions().catch(() => []),
    getLessonGroups().catch(() => []),
  ]);

  // 학생 공개 iCal 구독 일정(바깥 요청)은 기다리지 않고 promise로 넘겨 화면이 뜬 뒤 레슨 일정에 합친다.
  const workEnabled = isAdminWorkspaceEnabled(session.user.role);
  const subscribedLessons = activeTab === "overview" && !workEnabled
    ? getSubscribedLessonsForStudent(studentId).catch(() => [])
    : undefined;
  // Overview 탭 데이터는 미리 병렬 fetch
  const [modules, lessons, calendarFeedIssuedAt, accountState, studentMemo, connectedLessons, lessonNoteIds, guideAccess, guidePractice, calendarSync] = await (activeTab === "overview"
    ? Promise.all([
        // 커리큘럼이 숨겨져 있으면 읽지 않는다(src/lib/curriculum-visibility.ts).
        isCurriculumVisible() ? getCurriculumByStudent(studentId) : Promise.resolve([]),
        getLessonsByStudent(studentId),
        getStudentCalendarFeedIssuedAt(studentId),
        getStudentAccountState(studentId),
        getInstructorMemo({ kind: "student", studentId }),
        getConnectedLessonsForStudent(studentId),
        getLessonNoteIdsForStudent(studentId),
        getStudentGuideAccess(studentId),
        getGuidePractice(studentId).catch(() => null),
        // 캘린더 구역(IA-01): 이 학생의 동기화 매핑과 레슨 캘린더 가져오기 상태. 못 읽으면 구역이 열릴 때 다시 읽는다.
        getCalendarSyncTargetState({ kind: "student", id: studentId }).catch(() => undefined),
      ])
    : Promise.resolve([[], [], null, { kind: "active" }, null, [], {}, undefined, undefined, undefined] as [
        Awaited<ReturnType<typeof getCurriculumByStudent>>,
        Awaited<ReturnType<typeof getLessonsByStudent>>,
        Date | null,
        Awaited<ReturnType<typeof getStudentAccountState>>,
        Awaited<ReturnType<typeof getInstructorMemo>>,
        Awaited<ReturnType<typeof getConnectedLessonsForStudent>>,
        Record<string, string>,
        StudentGuideAccessView | undefined,
        GuidePractice | null | undefined,
        CalendarSyncTargetState | null | undefined,
      ]));
  // 만료·지난 레슨 판단은 서버 시각 하나로 정해 화면 hydration과 어긋나지 않게 한다.
  const referenceTime = new Date(getRequestNow());
  // 삭제 판정은 가입 전 학생에게만 필요하다(가입한 학생은 수강 종료만).
  const deletion: StudentDeletionState = activeTab === "overview" && accountState.kind === "invite"
    ? await getStudentDeletionState(studentId)
    : { kind: "signed-up" };
  const account = accountState.kind === "invite"
    ? { ...accountState, expired: accountState.expiresAt.getTime() <= referenceTime.getTime() }
    : accountState;
  const name = student.displayName?.trim() || student.email;
  // 날짜별 메모(노트 없이 날짜마다, 관리자만): 오늘 메모와 남긴 날짜 목록, 레슨 있던 날 몇 개.
  const memoToday = kstTodayKey(referenceTime);
  const initialMemoDate = validNoteMemoDate(firstSearchValue(rawSearchParams.memoDate)) ?? memoToday;
  const datedMemos = activeTab === "overview" && studentMemo
    ? await Promise.all([
        getInstructorMemo({ kind: "date", studentId, date: initialMemoDate }),
        getDatedInstructorMemos(studentId),
      ])
    : null;
  const lessonMemoDates = [...new Set(lessons
    .map((lesson) => kstTodayKey(lesson.scheduledAt))
    .filter((key) => key <= memoToday))]
    .slice(0, 4);
  // 다른 화면의 "과제 내기"(캔버스 AdminUx1123 ①)로 왔으면 과제 탭 폼을 펼치고, 저장·닫기 뒤 그 화면으로 돌려보낸다.
  const composeKind = activeTab === "assignments" ? resolveAssignmentCompose(firstSearchValue(composeParam)) : null;
  const composeReturnPath = firstSearchValue(returnToParam);
  const compose = composeKind
    ? {
      kind: composeKind,
      returnTo: composeReturnPath ? safeReturnPath(composeReturnPath, buildAdminStudentDetailHref(studentId, "assignments")) : null,
      // "+ 만들기"의 그룹 과제(캔버스 Simplify1216 ⑤): 받는 학생을 그룹 전체로 골라 둔 채 연다. 과제는 학생마다 따로 생긴다.
      group: firstSearchValue(recipientsParam) === "group",
    }
    : null;

  // 학생 메모·날짜별 메모는 개요의 레슨 일정 바로 아래에 둔다(IA-04, 좁은 화면에서 계정·캘린더 구역보다 먼저).
  const memos = activeTab === "overview" ? (
    <>
      {studentMemo ? (
        <section aria-labelledby={`student-memo-heading-${studentId}`} className="flex max-w-[880px] flex-col gap-3">
          <h2 id={`student-memo-heading-${studentId}`} className="flex min-h-9 items-center gap-1.5 bg-muted px-3.5 text-ui font-semibold text-foreground">
            <Lock className="size-3.5" strokeWidth={1.8} aria-hidden="true" />
            학생 메모
            <span className="font-normal text-muted-foreground">· 나만 보기</span>
          </h2>
          <InstructorMemoEditor
            scope={{ kind: "student", studentId }}
            initial={studentMemo}
            actorId={session.user.id!}
            label={`${name} 학생 메모`}
            placeholder="성향, 장기 과제, 주의할 점처럼 계속 볼 메모(학생에게 보이지 않음)"
          />
        </section>
      ) : null}

      {datedMemos?.[0] ? (
        <DatedInstructorMemos
          key={`${studentId}:${initialMemoDate}`}
          studentId={studentId}
          studentName={name}
          actorId={session.user.id!}
          today={memoToday}
          initialMemo={datedMemos[0]}
          initialDate={initialMemoDate}
          initialList={datedMemos[1]}
          lessonDates={lessonMemoDates}
        />
      ) : null}
    </>
  ) : null;

  const body = (
    <StudentDetailLayout
      topBar={
        <StudentDetailTopBar
          studentId={studentId}
          switcher={switcherStudents.length > 1 ? { name, tab: activeTab, students: switcherStudents, groups: switcherGroups } : null}
        />
      }
      head={
        <StudentDetailHead
          studentId={studentId}
          name={name}
          email={student.email}
          nickname={activeTab === "overview" ? student.nickname : null}
          activeTab={activeTab}
          counts={{ assignments: workCounts.pendingFeedbackCount, qna: workCounts.openQnaCount }}
          switcherStudents={switcherStudents}
          switcherGroups={switcherGroups}
        />
      }
    >
      {activeTab === "overview" && student.nickname ? <p className="hidden break-words text-ui text-secondary-foreground sm:block">활동명 · {student.nickname}</p> : null}
      {activeTab === "overview" && (
        <OverviewTab
          studentId={studentId}
          modules={modules}
          lessons={lessons}
          connectedLessons={connectedLessons}
          subscribedLessons={subscribedLessons}
          readSubscribedLessons={workEnabled ? getSubscribedLessonsForStudent.bind(null, studentId, true) : undefined}
          calendarFeedIssuedAt={calendarFeedIssuedAt}
          calendarSync={calendarSync}
          memos={memos}
          account={account}
          guideAccess={guideAccess}
          guidePractice={guidePractice}
          studentName={name}
          deletion={deletion}
          referenceTime={referenceTime}
          lessonNoteIds={lessonNoteIds}
          lessonGroup={lessonGroup ? {
            id: lessonGroup.id,
            name: lessonGroup.name,
            partners: lessonGroup.members.filter((member) => member.id !== studentId),
            sharedLessonStarts: groupLessonStarts,
          } : null}
        />
      )}

      {activeTab === "assignments" && (
        <Suspense fallback={<StudentTabLoading tab={activeTab} />}>
          <AssignmentsTabContent actorId={session.user.id!} studentId={studentId} referenceTime={referenceTime} compose={compose} work={workEnabled} />
        </Suspense>
      )}

      {activeTab === "digging" && (
        <Suspense fallback={<StudentTabLoading tab={activeTab} />}>
          <DiggingTabContent actorId={session.user.id!} studentId={studentId} />
        </Suspense>
      )}

      {activeTab === "qna" && (
        <Suspense fallback={<StudentTabLoading tab={activeTab} />}>
          <QnaTabContent studentId={studentId} filter={resolveQnaFilter(qnaStatus)} query={normalizeDocumentSearchQuery(qnaQuery)} />
        </Suspense>
      )}
    </StudentDetailLayout>
  );
  if (!workEnabled) return body;
  return <WorkPage feature="admin" role={session.user.role} actorId={session.user.id!}
    pathname={`/dashboard/admin/students/${encodeURIComponent(studentId)}`} params={rawSearchParams}
    title={name} skeleton="student-detail" readAt={referenceTime.getTime()}>
    <RouteAutoRefresh intervalMs={60_000} />
    {await renderStudentHubContent(body, switcherGroups)}
  </WorkPage>;
}
