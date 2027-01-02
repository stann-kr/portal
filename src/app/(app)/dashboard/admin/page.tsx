import { RouteAutoRefresh } from "@/components/app-shell/RouteAutoRefresh";
import { NotificationLink } from "@/components/push/NotificationLink";
import { WorkPage } from "@/components/app-shell/tabs/WorkPage";
import { isAdminWorkspaceEnabled } from "@/lib/work-tabs-rollout";
import { getAllStudentsItemsWindow } from "@/lib/unified-items-query";
import { getRequestNow } from "@/lib/request-time";
/**
 * @file src/app/(app)/dashboard/admin/page.tsx
 * @description 관리자 원페이지 포탈. RSC 데이터 프리패치 셸.
 * AdminPortalClient에 병렬 패치한 데이터를 props로 전달. 바깥 iCal 구독의 다음 레슨은 기다리지 않고 promise로 넘긴다.
 */
import { redirectPage } from "@/components/student-view/redirect-page";
import { getActiveAuthSession } from "@/lib/auth-guard";
import { getAdminWorkRoster, getArchivedStudentCount, getLessonsInRange, getStudentRosterStats, getSubscribedNextLessons } from "@/lib/actions/students";
import { withConnectedNextLessons } from "@/lib/student-roster";
import { getLessonGroups } from "@/lib/actions/lessonGroups";
import {
  getUnifiedItemsForAllStudents,
  getUnifiedItemsForStudent,
  getWorkScheduleForStudent,
  type AllStudentsUnifiedItems,
} from "@/lib/actions/unifiedItems";
import { ALL_STUDENTS_SCOPE, resolveAdminScheduleStudent } from "@/lib/admin-schedule-scope";
import { getOpenQnaThreadsForWorkQueue } from "@/lib/actions/qna";
import { getPendingFeedbackAssignments } from "@/lib/actions/assignments";
import { getDayLessonNotes } from "@/lib/actions/lesson-notes";
import { getTodayLessonBriefs } from "@/lib/actions/today-lesson-briefs";
import { getAdminDiggingWaiting } from "@/lib/actions/digging-feedback";
import { buildTodayLessons, kstDayRange, workLessonRange } from "@/lib/admin-work-inbox";
import { AdminPortalClient, type AdminLateRoster } from "@/components/admin-portal/AdminPortalClient";
import {
  firstSearchValue,
  portalSearchString,
  resolvePortalDeepLink,
  resolvePortalLocation,
  resolveStudentDeepLink,
  type PortalSearchParams,
} from "@/lib/portal-location";
import { legacyRedirectTarget } from "@/lib/legacy-dashboard-routes";
import { getUnifiedItemKey } from "@/lib/utils/unifiedItemUtils";

import { countMyUnreadMentions, getMyUnreadMentions } from "@/lib/actions/mentions";

export const metadata = { title: "Stann 포탈" };

export default async function AdminPortalPage({ searchParams }: { searchParams: Promise<PortalSearchParams> }) {
  const session = await getActiveAuthSession();
  if (session?.user?.role !== "admin") return redirectPage("/dashboard/student");

  const adminId = session.user.id!;
  const params = await searchParams;
  // 예전 구역 주소(커뮤니티·공지)와 예전 위쪽 막대 +의 `create`는 proxy가 먼저 넘긴다. 여기는 그 뒤의 안전망이다.
  const legacyRedirect = legacyRedirectTarget({ role: "admin", pathname: "/dashboard/admin", search: portalSearchString(params) });
  if (legacyRedirect) return redirectPage(legacyRedirect);
  const initialLocation = resolvePortalLocation("admin", params);
  const workEnabled = isAdminWorkspaceEnabled(session.user.role);

  // 바깥 iCal 구독(느릴 수 있는 HTTP)의 다음 레슨은 학생 목록과 같이 시작하되 기다리지 않는다.
  // 첫 화면은 DB 데이터로 그리고, 받은 뒤 업무함·학생 목록에 합친다(AdminPortalClient lateRoster).
  const subscribedNextLessons = workEnabled ? undefined : getSubscribedNextLessons().catch(() => ({ nextLessonDates: {}, lessons: [] }));
  const showQueue = !workEnabled || initialLocation.section === "work";
  const { students, connectedLessons } = showQueue
    ? await getAdminWorkRoster()
    : { students: await getStudentRosterStats({ subscribed: false }), connectedLessons: [] };
  // 일정의 학생 선택: `?student=<id>` 딥링크는 그 학생, 없거나 `all`이면 전체 학생(기본).
  const initialStudentId = resolveAdminScheduleStudent(
    firstSearchValue(params.student),
    students.map((student) => student.id),
  );
  // 일정 데이터는 일정 구역으로 열 때만 서버에서 읽는다. 업무함·학생으로 열면 일정 구역을 처음 열 때 받는다.
  const loadCalendar = initialLocation.section === "schedule";

  // 병렬 데이터 패치
  const referenceTime = new Date(getRequestNow());
  const deepLink = resolvePortalDeepLink(params);
  const window = workEnabled && loadCalendar ? getAllStudentsItemsWindow(
    deepLink.date ? new Date(`${deepLink.date}T12:00:00+09:00`) : referenceTime,
  ) : null;
  const range = window ? { start: window.start.toISOString(), end: window.end.toISOString() } : undefined;
  // 업무함 "오늘 레슨"은 KST 하루 전체를 본다(이미 시작한 수업·같은 날 두 번째 수업도 넣는다, 캔버스 Simplify1216 ②).
  // 일정·학생 구역으로 열어도 업무함으로 바로 옮겨 갈 수 있게 함께 읽는다(구역 이동은 서버를 다시 부르지 않는다).
  const today = kstDayRange(referenceTime);
  const [initialCalendar, qnaThreads, pendingAssignments, portalLessons, dayNotes, diggingWaiting, lessonGroups, archivedStudentCount, memberCount, mentions, mentionTotal] = await Promise.all([
    !loadCalendar
      ? Promise.resolve(null)
      : initialStudentId === ALL_STUDENTS_SCOPE
        ? getUnifiedItemsForAllStudents(range).then((result: AllStudentsUnifiedItems) => ({ items: result.items, window: result }))
        : initialStudentId
          ? workEnabled
            ? getWorkScheduleForStudent(initialStudentId, range).then((result) => ({ items: result.items, window: result }))
            : getUnifiedItemsForStudent(initialStudentId).then((items) => ({ items, window: null }))
          : Promise.resolve({ items: [], window: null }),
    // 업무함 질문은 답변을 기다리는(OPEN) 것만, 수강 중인 학생 것만(수강 종료한 학생의 질문은 Q&A 게시판에 그대로 남는다).
    !showQueue ? Promise.resolve([]) : getOpenQnaThreadsForWorkQueue().then((threads) => {
      const enrolled = new Set(students.map((student) => student.id));
      return threads.filter((thread) => enrolled.has(thread.studentId));
    }),
    showQueue ? getPendingFeedbackAssignments() : Promise.resolve([]),
    showQueue ? getLessonsInRange(workLessonRange(referenceTime)) : Promise.resolve([]),
    // "수업 열기"가 열거나 고르는 그날 개인·그룹 노트.
    showQueue ? getDayLessonNotes(today).catch(() => []) : Promise.resolve([]),
    // 업무함 "디깅": 피드백 전 디깅한 날. 읽지 못해도 업무함은 그대로 연다.
    showQueue ? getAdminDiggingWaiting().catch(() => ({ days: [], total: 0 })) : Promise.resolve(undefined),
    getLessonGroups(),
    getArchivedStudentCount(),
    getArchivedStudentCount(true),
    // 업무함 "멘션" 줄: 아직 열지 않은, Stann을 부른 커뮤니티 글·댓글(최근 20건)과 전체 수.
    showQueue ? getMyUnreadMentions() : Promise.resolve([]),
    showQueue ? countMyUnreadMentions().catch(() => 0) : Promise.resolve(0),
  ]);
  const queueLessons = [...portalLessons, ...connectedLessons];
  // 오늘 개인 레슨 줄의 지난 메모·밀린 과제. 그 학생들만 한 번에 읽고, 읽지 못하면 업무함은 요약 없이 뜬다.
  const briefStudentIds = showQueue
    ? buildTodayLessons(queueLessons, students, lessonGroups)
      .flatMap((row) => row.kind === "student" && row.at >= today.from && row.at < today.to ? [row.student.id] : [])
    : [];
  const lessonBriefs = briefStudentIds.length > 0
    ? await getTodayLessonBriefs(briefStudentIds, referenceTime).catch(() => ({}))
    : {};
  // iCal 구독 일정이 DB 다음 레슨보다 이르면 바꾼다. 기다리지 않는 promise로 넘겨 화면이 뜬 뒤 합친다.
  // 구독 원문을 읽지 못하면 DB 데이터 그대로 둔다. 업무함은 다음 레슨 외의 회차도 받는다.
  const lateRoster: Promise<AdminLateRoster> | undefined = subscribedNextLessons
    ?.then(({ nextLessonDates: subscribed, lessons }) => {
      const merged = withConnectedNextLessons(students, new Map(Object.entries(subscribed)));
      const nextLessonDates: Record<string, Date> = {};
      merged.forEach((student, index) => {
        if (student.nextLessonDate && student.nextLessonDate !== students[index]?.nextLessonDate) {
          nextLessonDates[student.id] = student.nextLessonDate;
        }
      });
      const active = new Set(students.map((student) => student.id));
      return { nextLessonDates, lessons: lessons.filter((lesson) => active.has(lesson.studentId)) };
    });
  // 학생 일정 딥링크(?student=&date=&item=, 학생이 옮긴 레슨 알림): 그 날짜로 가서 그 학생 목록에 있는 항목이면 상세를 연다.
  const calendarDeepLink = initialCalendar && initialStudentId && (workEnabled || initialStudentId !== ALL_STUDENTS_SCOPE)
    ? resolveStudentDeepLink(deepLink, { taskIds: [], items: initialCalendar.items, keyOf: getUnifiedItemKey })
    : null;

  const titles = { work: "업무함", students: "학생", schedule: "일정" } as const;
  const skeletons = { work: "work-queue", students: "students", schedule: "calendar-admin" } as const;
  return (
    <WorkPage feature="admin" role={session.user.role} actorId={adminId} pathname="/dashboard/admin" params={params}
      activeStudentIds={students.map((student) => student.id)}
      title={titles[initialLocation.section]} skeleton={skeletons[initialLocation.section]} readAt={referenceTime.getTime()}>
    <NotificationLink />
    <RouteAutoRefresh intervalMs={60_000} />
    <AdminPortalClient
      initialLocation={initialLocation}
      initialStudentId={initialStudentId}
      initialCalendarDeepLink={calendarDeepLink
        ? { date: calendarDeepLink.calendarDate, itemKey: calendarDeepLink.calendarItemKey }
        : undefined}
      initialUnifiedItems={initialCalendar?.items}
      initialAllStudentsWindow={initialCalendar?.window
        ? { start: initialCalendar.window.start, end: initialCalendar.window.end, truncated: initialCalendar.window.truncated }
        : undefined}
      students={students}
      lessonGroups={lessonGroups}
      archivedStudentCount={archivedStudentCount}
      memberCount={memberCount}
      adminId={adminId}
      qnaThreads={qnaThreads}
      mentions={mentions}
      pendingAssignments={pendingAssignments}
      queueLessons={queueLessons}
      lessonBriefs={lessonBriefs}
      dayNotes={dayNotes}
      diggingWaiting={diggingWaiting}
      mentionTotal={mentionTotal}
      lateRoster={lateRoster}
      referenceTime={referenceTime}
    />
    </WorkPage>
  );
}
