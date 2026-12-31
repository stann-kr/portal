"use client";

import { useCommunityMember } from "@/components/app-shell/CommunityMember";
import { PageFrame, PageHeader } from "./page-frame";
import { lazy, useState } from "react";
import type { AppRole } from "@/components/app-shell/navigation";
import { ADMIN_WORK_QUEUE_PATH } from "@/lib/admin-work-queue";
import { resolveArchivedRecordTab } from "@/lib/archived-student-routes";
import { resolveCommunityBoardType } from "@/lib/community-location";
import { toKstDateInputValue } from "@/lib/date-input";
import { normalizeDocumentSearchQuery } from "@/lib/document-search-query";
import { parseCalendarDateParam } from "@/lib/portal-location";
import { resolveStudentDetailTab } from "@/lib/student-space-routes";
import { ROUTE_SKELETON_LABELS, type RouteSkeletonKind } from "./route-skeleton-kind";
import { SkeletonRegion, SkeletonText } from "./skeleton";

// 최초 HTML에는 해당 화면을 서버 렌더하고, 브라우저에서는 열린 화면의 배치 코드만 불러온다.
// 전체 앱의 셸에 모든 관리 도구·양식·달력 코드를 함께 넣지 않는다.
const ChannelLayout = lazy(() => import("@/app/(app)/dashboard/admin/categories/ChannelLayout").then((m) => ({ default: m.ChannelLayout })));
const ArchivedDetailLayout = lazy(() => import("@/app/(app)/dashboard/admin/students/archived/[id]/ArchivedDetailLayout").then((m) => ({ default: m.ArchivedDetailLayout })));
const ArchivedStudentsClient = lazy(() => import("@/app/(app)/dashboard/admin/students/archived/ArchivedStudentsClient").then((m) => ({ default: m.ArchivedStudentsClient })));
const NewStudentLayout = lazy(() => import("@/app/(app)/dashboard/admin/students/new/NewStudentLayout").then((m) => ({ default: m.NewStudentLayout })));
const OperationsLayout = lazy(() => import("@/components/admin-portal/OperationsLayout").then((m) => ({ default: m.OperationsLayout })));
const RosterLayout = lazy(() => import("@/components/admin-portal/RosterLayout").then((m) => ({ default: m.RosterLayout })));
const WorkQueueLayout = lazy(() => import("@/components/admin-portal/WorkQueueLayout").then((m) => ({ default: m.WorkQueueLayout })));
const ActivityLayout = lazy(() => import("@/components/admin/ActivityLayout").then((m) => ({ default: m.ActivityLayout })));
const CalendarSyncLayout = lazy(() => import("@/components/admin/calendar-sync/CalendarSyncLayout").then((m) => ({ default: m.CalendarSyncLayout })));
const CreateTargetPicker = lazy(() => import("@/components/admin/CreateTargetPicker").then((m) => ({ default: m.CreateTargetPicker })));
const StudentHubLoadingFrame = lazy(() => import("@/components/admin/hub/StudentHubRail").then((m) => ({ default: m.StudentHubLoadingFrame })));
const StudentDetailLoading = lazy(() => import("@/components/admin/StudentTabLoading").then((m) => ({ default: m.StudentDetailLoading })));
const CommunityLayout = lazy(() => import("@/components/community/CommunityLayout").then((m) => ({ default: m.CommunityLayout })));
const ComposerLoading = lazy(() => import("@/components/community/ComposerLayout").then((m) => ({ default: m.ComposerLoading })));
const SurveyLoading = lazy(() => import("@/components/community/surveys/SurveyFrame").then((m) => ({ default: m.SurveyLoading })));
const DiscussionLoading = lazy(() => import("@/components/community/DiscussionLayout").then((m) => ({ default: m.DiscussionLoading })));
const DiggingLayout = lazy(() => import("@/components/digging/DiggingLayout").then((m) => ({ default: m.DiggingLayout })));
const GuideLoading = lazy(() => import("@/components/guide/GuideShell").then((m) => ({ default: m.GuideLoading })));
const MemoLoading = lazy(() => import("@/components/lesson/MemoLayout").then((m) => ({ default: m.MemoLoading })));
const NoteLoading = lazy(() => import("@/components/notes/DocumentLoading").then((m) => ({ default: m.NoteLoading })));
const GuideEditLoading = lazy(() => import("@/components/notes/DocumentLoading").then((m) => ({ default: m.GuideEditLoading })));
const RecordLoading = lazy(() => import("@/components/notes/DocumentRecordFrame").then((m) => ({ default: m.RecordLoading })));
const AllNotesLayout = lazy(() => import("@/components/notes/NoteListLayout").then((m) => ({ default: m.AllNotesLayout })));
const MyNotesLoading = lazy(() => import("@/components/notes/NoteListLayout").then((m) => ({ default: m.MyNotesLoading })));
const QnaLoading = lazy(() => import("@/components/qna/QnaLayout").then((m) => ({ default: m.QnaLoading })));
const AnalysisLoading = lazy(() => import("@/components/student-portal/AnalysisLayout").then((m) => ({ default: m.AnalysisLoading })));
const AssignmentLoading = lazy(() => import("@/components/student-portal/AssignmentLayout").then((m) => ({ default: m.AssignmentLoading })));
const CalendarLoading = lazy(() => import("@/components/student-portal/CalendarLoading").then((m) => ({ default: m.CalendarLoading })));
const SubmissionLoading = lazy(() => import("@/components/student-portal/SubmissionLayout").then((m) => ({ default: m.SubmissionLoading })));
const TodayLayout = lazy(() => import("@/components/student-portal/today/TodayLayout").then((m) => ({ default: m.TodayLayout })));

type PendingRoute = {
  kind: RouteSkeletonKind;
  role: AppRole;
  search: URLSearchParams;
  guideArticleOnly?: boolean;
};

/** URL·역할로 실제 화면을 고른다. 배치와 반응형 규칙은 각 화면이 소유한다. */
function RouteContent({ kind, role, search, guideArticleOnly }: PendingRoute) {
  const [now] = useState(() => new Date());
  const admin = role === "admin";
  const query = normalizeDocumentSearchQuery(search.get("q") ?? undefined);
  switch (kind) {
    case "work-queue":
      return <WorkQueueLayout referenceTime={now} />;
    case "member-home":
    case "members":
      return <PageFrame width="list" back={kind === "members"}>
        <PageHeader title={kind === "members" ? "커뮤니티 멤버" : "홈"} />
        {Array.from({ length: 3 }, (_, index) => <SkeletonText key={index} className="w-2/3" />)}
      </PageFrame>;
    case "records":
      return <ArchivedDetailLayout mode="self" activeTab={resolveArchivedRecordTab(search.get("tab") ?? undefined)} />;
    case "member-detail":
      return <ArchivedDetailLayout mode="member" activeTab={resolveArchivedRecordTab(search.get("tab") ?? undefined)}
        banner={<SkeletonText className="w-1/2" />} />;
    case "today":
      return <TodayLayout referenceTime={now} />;
    case "students":
      return <RosterLayout />;
    case "student-detail":
    case "student-notes": {
      const tab = kind === "student-notes" ? "notes" : resolveStudentDetailTab(search.get("tab"));
      // 학생 허브: 넓은 화면은 왼쪽 학생 목록 자리도 함께 그린다(허브 layout 안에서는 목록이 이미 있다).
      return <StudentHubLoadingFrame><StudentDetailLoading tab={tab} search={search} /></StudentHubLoadingFrame>;
    }
    case "calendar":
    case "calendar-admin":
      return <CalendarLoading role={kind === "calendar-admin" ? "admin" : "student"} search={search} />;
    case "student-assignments":
      return <AssignmentLoading />;
    case "assignment-list":
    case "digging-list":
      return <ActivityLayout kind={kind === "assignment-list" ? "assignments" : "digging"} />;
    case "memos": {
      const today = toKstDateInputValue(now);
      return <MemoLoading today={today} date={parseCalendarDateParam(search.get("date")) ?? today} />;
    }
    case "pick-note":
    case "pick-assignment":
      return <CreateTargetPicker kind={kind === "pick-note" ? "note" : "assignment"} />;
    case "notes":
      return <MyNotesLoading query={query} />;
    case "all-notes":
      return <AllNotesLayout query={query} />;
    case "new-note":
    case "note":
      return <NoteLoading admin={admin} creating={kind === "new-note"} />;
    case "qna":
      return <QnaLoading isAdmin={admin} search={search} />;
    case "community":
      return <CommunityLayout isAdmin={admin} activeTab={resolveCommunityBoardType(search.get("boardType"))} query={query} />;
    case "surveys":
      return <CommunityLayout isAdmin={admin} activeTab="SURVEY" query="" />;
    case "survey":
      return <SurveyLoading />;
    case "qna-thread":
    case "post":
      return <DiscussionLoading question={kind === "qna-thread"} admin={admin} fromWork={search.get("returnTo") === ADMIN_WORK_QUEUE_PATH} />;
    case "new-question":
    case "new-post":
      return <ComposerLoading question={kind === "new-question"} admin={admin} search={search} />;
    case "guide-page":
      return <GuideLoading isAdmin={admin} articleOnly={guideArticleOnly} />;
    case "guide-edit":
      return <GuideEditLoading />;
    case "drafts":
    case "note-history":
    case "qna-history":
    case "post-history":
    case "guide-history":
    case "note-trash":
    case "qna-trash":
    case "post-trash":
    case "guide-trash":
      return <RecordLoading kind={kind} chooseStudent={admin && !search.get("studentId") && !search.get("groupId")} />;
    case "archived-students":
      return <ArchivedStudentsClient />;
    case "archived-detail":
      return <ArchivedDetailLayout activeTab={resolveArchivedRecordTab(search.get("tab") ?? undefined)} />;
    case "student-new":
      return <NewStudentLayout />;
    case "categories":
      return <ChannelLayout />;
    case "operations":
      return <OperationsLayout pending />;
    case "calendar-sync":
      return <CalendarSyncLayout />;
    case "board":
      return <DiggingLayout />;
    case "assignment":
      return <SubmissionLoading admin={admin} search={search} />;
    case "analysis":
      return <AnalysisLoading />;
    default:
      return <SkeletonText />;
  }
}

export function RouteSkeleton(props: PendingRoute) {
  const member = useCommunityMember();
  const kind = member && !["records", "community", "post", "new-post", "post-trash", "post-history", "surveys", "survey", "guide-page", "drafts"].includes(props.kind)
    ? "member-home" : props.kind;
  return (
    <SkeletonRegion label={ROUTE_SKELETON_LABELS[kind]} className="min-w-0">
      <RouteContent {...props} kind={kind} />
    </SkeletonRegion>
  );
}
