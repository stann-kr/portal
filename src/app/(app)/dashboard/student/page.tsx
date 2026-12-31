/**
 * @file src/app/(app)/dashboard/student/page.tsx
 * @description 학생 원페이지 포탈 — RSC 데이터 프리패치 셸.
 * 모든 조회를 한 번에 병렬로 실행한 뒤 StudentPortalClient에 props 전달.
 */
import { MemberHome } from "./MemberHome";
import { redirectPage } from "@/components/student-view/redirect-page";
import { NotificationLink } from "@/components/push/NotificationLink";
import { WorkPage } from "@/components/app-shell/tabs/WorkPage";
import { getPortalSession } from "@/lib/auth-guard";
import { getAnnouncementSummaries } from "@/lib/actions/posts";
import { getMyUnreadPushNotices } from "@/lib/actions/pushNotices";
import { getMyUnreadMentions } from "@/lib/actions/mentions";
import { getMyHomeSurveys } from "@/lib/actions/surveyOutreach";
import { getMyHomeArrivals } from "@/lib/actions/studentHome";
import { getMyInitialCalendar } from "@/lib/actions/unifiedItems";
import { getMyCurriculum } from "@/lib/actions/curriculum";
import { isCurriculumVisible } from "@/lib/curriculum-visibility";
import { getMyAssignments } from "@/lib/actions/assignments";
import { getMyAssignmentTasks } from "@/lib/actions/assignmentTasks";
import { getMyFeedbacksMap } from "@/lib/actions/feedbacks";
import { toStudentAssignmentSummaries } from "@/lib/assignment-summary";
import { StudentPortalClient } from "@/components/student-portal/StudentPortalClient";
import { getUnifiedItemSpaceLabel } from "@/lib/unified-item-normalization";
import { getExternalCalendarConnectionSummary } from "@/lib/actions/externalCalendars";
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
import { getMyHomeLessonGroup } from "@/lib/actions/lessonGroups";
import { tagStudentGroupLessons } from "@/lib/group-lesson-items";
import { resolveMobileTopBar } from "@/components/app-shell/navigation";
import { RouteAutoRefresh } from "@/components/app-shell/RouteAutoRefresh";
import { CollabNotifyRefresh } from "@/components/app-shell/CollabNotifyRefresh";

/** 홈·캘린더·과제가 한 주소를 쓰므로 브라우저 탭·방문 기록에서 구별되게 보기 이름을 제목으로 쓴다. */
export async function generateMetadata({ searchParams }: { searchParams: Promise<PortalSearchParams> }) {
  const search = new URLSearchParams(portalSearchString(await searchParams));
  return { title: resolveMobileTopBar("student", { pathname: "/dashboard/student", searchParams: search }).title };
}

export default async function StudentPortalPage({ searchParams }: { searchParams: Promise<PortalSearchParams> }) {
  const session = await getPortalSession();
  if (session?.user?.role !== "student") return redirectPage("/dashboard/admin");
  const params = await searchParams;
  // 예전 구역 주소(커뮤니티·공지)와 예전 위쪽 막대 +의 `create`는 proxy가 먼저 넘긴다. 여기는 그 뒤의 안전망이다.
  const legacyRedirect = legacyRedirectTarget({ role: "student", pathname: "/dashboard/student", search: portalSearchString(params) });
  if (legacyRedirect) return redirectPage(legacyRedirect);
  if (session.membership) {
    if (Object.keys(params).some((key) => key !== "notice" && key !== "notifications" && !(key === "section" && params.section === "today"))) {
      return redirectPage("/dashboard/student");
    }
    return <MemberHome ownerId={session.user.id} params={params} />;
  }
  const initialLocation = resolvePortalLocation("student", params);

  const studentId = session.user.id!;
  // 알림 room이 "그린 뒤의 변경"을 따라잡는 기준 시각.
  const renderedAt = new Date().getTime();
  const displayName = session.user.name ?? "";
  const spaceLabel = getUnifiedItemSpaceLabel({
    displayName: session.user.name ?? null,
    email: session.user.email ?? "학생",
  });

  // 정기 과제 회차를 먼저 만들어 오늘·캘린더(통합 항목)가 같은 회차를 보게 한다.
  // 통합 항목만 회차 생성 뒤에 읽고, 나머지 조회는 회차 생성과 함께 병렬로 시작한다.
  const assignmentTasksPromise = getMyAssignmentTasks();
  const requested = resolvePortalDeepLink(params);
  const unifiedItemsPromise = assignmentTasksPromise.then(() => getMyInitialCalendar(requested.date));
  // 회차 생성이 실패하면 아래 Promise.all이 같은 오류로 끝난다. 통합 항목 promise의 같은 실패는 따로 알리지 않는다.
  unifiedItemsPromise.catch(() => undefined);

  // 병렬 데이터 패치. 게시물은 본문 없이 화면에 필요한 개수만 읽는다.
  const referenceTime = new Date();
  const [assignmentTasks, announcements, initialCalendar, curriculumModules, rawAssignments, feedbacksMap, externalCalendarConnection, lessonGroup, pushNotices, mentions, homeArrivals, homeSurveys] =
    await Promise.all([
      assignmentTasksPromise,
      getAnnouncementSummaries(3),
      unifiedItemsPromise,
      // 커리큘럼이 숨겨져 있으면 읽지 않는다(src/lib/curriculum-visibility.ts).
      isCurriculumVisible() ? getMyCurriculum() : Promise.resolve([]),
      getMyAssignments(),
      getMyFeedbacksMap(),
      getExternalCalendarConnectionSummary(),
      getMyHomeLessonGroup(referenceTime),
      getMyUnreadPushNotices(),
      getMyUnreadMentions(),
      // 홈 "오늘 할 것": 실제로 도착한 피드백(과제·디깅)·답변. 각 조회가 실패해도 나머지는 보인다.
      getMyHomeArrivals(referenceTime).catch(() => null),
      getMyHomeSurveys().catch(() => null),
    ]);

  // 과제 피드백 카운트 병합
  const assignmentList = toStudentAssignmentSummaries(rawAssignments, feedbacksMap);
  // 딥링크(?task=, ?date=&item=)는 이 학생의 과제·항목 목록에 있을 때만 쓴다.
  const deepLink = resolveStudentDeepLink(requested, {
    taskIds: assignmentTasks.map((task) => task.id),
    items: initialCalendar.items,
    keyOf: getUnifiedItemKey,
  });

  const title = resolveMobileTopBar("student", { pathname: "/dashboard/student", searchParams: new URLSearchParams(portalSearchString(params)) }).title;

  return (
    <WorkPage role={session.user.role} actorId={studentId} pathname="/dashboard/student" title={title} skeleton={initialLocation.section === "today" ? "today" : initialLocation.view === "assignments" ? "student-assignments" : "calendar"} readAt={renderedAt} params={params}>
      {/* Stann이 만든 새 노트·일정이 캘린더·목록에 새로고침 없이 나타나게 한다. 입력 중(패널 편집)에는 건너뛴다. */}
      <RouteAutoRefresh />
      {/* 최근 노트가 바뀌면(Stann의 저장·새 노트) 알림 room으로 바로 다시 받는다. */}
      <CollabNotifyRefresh topic="student-notes" id={studentId} since={renderedAt} />
      <NotificationLink />
      <StudentPortalClient
        initialLocation={initialLocation}
        deepLink={deepLink}
        announcements={announcements}
        pushNotices={pushNotices}
        mentions={mentions}
        homeArrivals={homeArrivals}
        homeSurveys={homeSurveys}
        openedNoticeId={firstSearchValue(params.notice)}
        unifiedItems={tagStudentGroupLessons(initialCalendar.items, lessonGroup)}
        calendarTruncated={initialCalendar.truncated}
        curriculumModules={curriculumModules.map((module) => ({
          ...module,
          description: null,
        }))}
        assignments={assignmentList}
        assignmentTasks={assignmentTasks}
        studentId={studentId}
        displayName={displayName}
        spaceLabel={spaceLabel}
        externalCalendarConnection={externalCalendarConnection}
        lessonGroup={lessonGroup}
        referenceTime={referenceTime}
      />
    </WorkPage>
  );
}
