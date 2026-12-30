import assert from "node:assert/strict";
import { after, before, mock, type TestContext } from "node:test";
import { Window } from "happy-dom";
import React, { act, useEffect, useRef } from "react";
import type { ReactPlayerProps } from "react-player/types";
import type { UnifiedItem } from "@/lib/utils/unifiedItemUtils";

export let createRoot: typeof import("react-dom/client").createRoot;
export let renderToString: typeof import("react-dom/server").renderToString;

export let browser: Window;
export let PortalShell: typeof import("@/components/ui/portal-shell").PortalShell;
export let navigateWithinPage: typeof import("@/components/app-shell/navigation").navigateWithinPage;
export let SlidePanel: typeof import("@/components/student-portal/SlidePanel").SlidePanel;
export let SlidePanelDock: typeof import("@/components/student-portal/SlidePanel").SlidePanelDock;
export let CreateEntryDropdown: typeof import("@/components/student-portal/CreateEntryDropdown").CreateEntryDropdown;
export let AdminPortalClient: typeof import("@/components/admin-portal/AdminPortalClient").AdminPortalClient;
export let StudentPortalClient: typeof import("@/components/student-portal/StudentPortalClient").StudentPortalClient;
export let EventFormDialog: typeof import("@/components/calendar/EventFormDialog").EventFormDialog;
export let GroupCopyMoveDialog: typeof import("@/components/calendar/GroupCopyMoveDialog").GroupCopyMoveDialog;
export let AddTrackDialog: typeof import("@/components/digging/AddTrackDialog").AddTrackDialog;
export let LegacyDraftArchive: typeof import("@/components/drafts/LegacyDraftArchive").LegacyDraftArchive;
export let CurriculumView: typeof import("@/components/student-portal/CurriculumView").CurriculumView;
export let TiptapEditor: typeof import("@tiptap/core").Editor;
export let StarterKit: typeof import("@tiptap/starter-kit").default;
export let BlockCommandMenu: typeof import("@/components/editor/BlockCommandMenu").BlockCommandMenu;
export let UnifiedCalendar: typeof import("@/components/student-portal/UnifiedCalendar").UnifiedCalendar;
export let CalendarQuickCreate: typeof import("@/components/calendar/CalendarQuickCreate").CalendarQuickCreate;
export let renderCalendarEventContent: typeof import("@/components/calendar/CalendarEventChip").renderCalendarEventContent;
export let VideoPlayer: typeof import("@/components/player/VideoPlayer").VideoPlayer;
export type PlaybackController = import("@/components/player/VideoPlayer").PlaybackController;
export let TimelineFeedback: typeof import("@/components/feedback/TimelineFeedback").TimelineFeedback;
export let PostDetailClient: typeof import("@/app/(app)/community/[postId]/PostDetailClient").PostDetailClient;
export let PushNoticeCards: typeof import("@/components/student-portal/today/PushNoticeCards").PushNoticeCards;
export let navigationProgress: typeof import("@/components/app-shell/NavigationProgress");
export let playerStore: typeof import("@/components/player/player-store");
export let PersistentPlayerHost: typeof import("@/components/player/PersistentPlayerHost").PersistentPlayerHost;
export let MixsetFeedbackCard: typeof import("@/components/community/MixsetFeedbackCard").MixsetFeedbackCard;
export let CommentForm: typeof import("@/components/community/CommentForm").CommentForm;
export let AssignmentView: typeof import("@/components/student-portal/AssignmentView").AssignmentView;
export let AssignmentDetailClient: typeof import("@/app/(app)/dashboard/student/assignments/[id]/AssignmentDetailClient").AssignmentDetailClient;
export let FileUploader: typeof import("@/components/upload/FileUploader").FileUploader;
export let FullEditor: typeof import("@/components/editor/FullEditor").FullEditor;
export let pastedEditorImageFiles: typeof import("@/components/editor/useEditorImageUpload").pastedEditorImageFiles;
export let reviewControls: typeof import("@/components/admin/assignments/AssignmentReviewControls");
export let AssignmentTaskForm: typeof import("@/components/admin/assignments/AssignmentTaskForms").AssignmentTaskForm;
export let AssignmentRecurrenceForm: typeof import("@/components/admin/assignments/AssignmentTaskForms").AssignmentRecurrenceForm;
export let CalendarEventActions: typeof import("@/components/calendar/CalendarEventActions").CalendarEventActions;
export let LessonActions: typeof import("@/components/calendar/LessonActions").LessonActions;
export let DiggingBoard: typeof import("@/components/digging/DiggingBoard").DiggingBoard;
export let OverviewTab: typeof import("@/components/admin/OverviewTab").OverviewTab;
export let GuidePageViewers: typeof import("@/components/guide/GuidePageViewers").GuidePageViewers;
export let PasswordChangeControl: typeof import("@/components/auth/PasswordChangeControl").PasswordChangeControl;
export let PasswordChangeForm: typeof import("@/components/auth/PasswordChangeControl").PasswordChangeForm;
export let StudentPasswordResetControl: typeof import("@/components/admin/StudentPasswordResetControl").StudentPasswordResetControl;
export let StudentInviteControl: typeof import("@/components/admin/StudentInviteControl").StudentInviteControl;
export let StudentArchiveControl: typeof import("@/components/admin/StudentArchiveControl").StudentArchiveControl;
export let LessonGroupDialog: typeof import("@/components/admin-portal/LessonGroupDialog").LessonGroupDialog;
export let StudentDeleteControl: typeof import("@/components/admin/StudentDeleteControl").StudentDeleteControl;
export let ArchivedStudentsClient: typeof import("@/app/(app)/dashboard/admin/students/archived/ArchivedStudentsClient").ArchivedStudentsClient;
export let ArchivedRecordRow: typeof import("@/app/(app)/dashboard/admin/students/archived/[id]/ArchivedRecordRow").ArchivedRecordRow;
export let ArchivedStudentBanner: typeof import("@/app/(app)/dashboard/admin/students/archived/[id]/ArchivedStudentBanner").ArchivedStudentBanner;
export let flashNotice: typeof import("@/lib/flash-notice");
export let NewStudentPage: typeof import("@/app/(app)/dashboard/admin/students/new/NewStudentFormPage").NewStudentFormPage;
export let InviteSignup: typeof import("@/components/auth/InviteSignup").InviteSignup;
export let confirmActionModule: typeof import("@/components/ui/confirm-action");
export let CalendarFeedControl: typeof import("@/components/admin/CalendarFeedControl").CalendarFeedControl;
type GuideAccessActions = typeof import("@/lib/actions/guideAccess");
export const guideAccessDefaults: Pick<GuideAccessActions, "getStudentGuideAccess" | "getGuidePageViewers" | "saveStudentGuideAccess" | "setStudentGuideAccessPage"> = {
  getStudentGuideAccess: async () => ({ setting: "CLOSED", pageIds: [], pages: [] }),
  getGuidePageViewers: async () => null,
  saveStudentGuideAccess: async () => ({ ok: true }),
  setStudentGuideAccessPage: async () => ({ ok: true }),
};
export let ExternalCalendarConnection: typeof import("@/components/student-portal/ExternalCalendarConnection").ExternalCalendarConnection;
export let ExternalCalendarNotice: typeof import("@/components/student-portal/ExternalCalendarConnection").ExternalCalendarNotice;
export let AppSidebar: typeof import("@/components/app-shell/AppSidebar").AppSidebar;
export let PanelPreferencesProvider: typeof import("@/components/app-shell/PanelPreferencesProvider").PanelPreferencesProvider;
export let NoteLessonFrame: typeof import("@/components/notes/NoteLessonFrame").NoteLessonFrame;
type SaveInstructorMemoAction = typeof import("@/lib/actions/instructorMemos").saveInstructorMemoAction;
export let CommunityClient: typeof import("@/app/(app)/community/CommunityClient").default;
export let LoginForm: typeof import("@/components/auth/LoginForm").LoginForm;
const previousGlobals = new Map<string, PropertyDescriptor | undefined>();

export const routerReplacements: string[] = [];
export const routerPushes: string[] = [];
export let routerRefreshes = 0;
mock.module("next/navigation", { namedExports: {
  useRouter: () => ({ push(href: string) { routerPushes.push(href); }, refresh() { routerRefreshes += 1; }, replace(href: string) { routerReplacements.push(href); } }),
  // 관리자 학생 상세의 좁은 화면 편집 모드(`?edit=1`)처럼 주소 값을 읽는 화면용. 테스트 창의 현재 주소를 준다.
  useSearchParams: () => new URLSearchParams((globalThis.window as { location?: { search: string } } | undefined)?.location?.search ?? ""),
  usePathname: () => (globalThis.window as { location?: { pathname: string } } | undefined)?.location?.pathname ?? "/",
  // 서버 action의 redirect는 Next.js 이동 신호(digest NEXT_REDIRECT)로 온다. 실제처럼 이동 신호만 다시 던진다.
  unstable_rethrow: (error: unknown) => {
    const digest = (error as { digest?: unknown } | null)?.digest;
    if (typeof digest === "string" && digest.startsWith("NEXT_REDIRECT")) throw error;
  },
} });
mock.module("@/lib/actions/noteReferences", { namedExports: {
  listNoteReferences: async () => ({ status: "ok", data: { rows: [], next: null } }),
  readNoteReference: async () => ({ status: "denied" }),
} });
// Browser/provider loading is exercised separately; this boundary exposes v3's HTML media API.
const HtmlMediaBoundary = React.forwardRef<HTMLVideoElement, ReactPlayerProps>((props, ref) => (
  <video ref={ref} src={props.src} controls={props.controls} data-playing={props.playing ? "true" : "false"} onLoadedMetadata={props.onLoadedMetadata} onCanPlay={props.onCanPlay} onPlay={props.onPlay} onPause={props.onPause} onError={props.onError} />
));
HtmlMediaBoundary.displayName = "HtmlMediaBoundary";
mock.module("next/dynamic", {
  defaultExport: (loader?: () => unknown) => {
    if (loader?.toString().includes("FullEditor")) {
      return function DynamicFullEditor(props: React.ComponentProps<typeof FullEditor>) {
        return <FullEditor {...props} />;
      };
    }
    return HtmlMediaBoundary;
  },
});
mock.module("next/script", { defaultExport: function ScriptBoundary({ onReady }: { onReady?: () => void }) {
  const callback = useRef(onReady);
  useEffect(() => { callback.current?.(); }, []);
  return null;
} });
mock.module("@/lib/actions/assignments", { namedExports: {
  submitAssignment: (...args: Parameters<typeof portalMocks.saveAssignment>) => portalMocks.saveAssignment(...args),
  getMyAssignments: () => portalMocks.loadAssignments(),
  deleteMyAssignment: (...args: Parameters<typeof portalMocks.removeAssignment>) => portalMocks.removeAssignment(...args),
  updateMyFreeSubmission: (...args: Parameters<typeof portalMocks.editFreeSubmission>) => portalMocks.editFreeSubmission(...args),
} });
mock.module("@/lib/actions/assignmentTasks", { namedExports: {
  getMyAssignmentTasks: () => portalMocks.loadTasks(),
  submitAssignmentTask: (...args: Parameters<typeof portalMocks.saveTaskSubmission>) => portalMocks.saveTaskSubmission(...args),
  updateMyTaskSubmission: async () => ({ error: "테스트 미설정" }),
  createAssignmentTask: (...args: Parameters<typeof portalMocks.createTask>) => portalMocks.createTask(...args),
  updateAssignmentTask: (...args: Parameters<typeof portalMocks.updateTask>) => portalMocks.updateTask(...args),
  createAssignmentRecurrence: (...args: Parameters<typeof portalMocks.createRecurrence>) => portalMocks.createRecurrence(...args),
  updateAssignmentRecurrence: (...args: Parameters<typeof portalMocks.updateRecurrence>) => portalMocks.updateRecurrence(...args),
  setAssignmentRecurrencePaused: async () => ({ success: true }),
  deleteAssignmentRecurrence: async () => ({ success: true }),
  deleteAssignmentTask: async () => ({ success: true }),
} });
// 과제 글 계정 임시 저장(0035). 기본은 계정 사본이 없고 저장은 version을 하나씩 올린다.
type AccountDraftActions = typeof import("@/lib/actions/assignmentDrafts");
const discardAccountDraft: AccountDraftActions["discardMyAssignmentDraft"] = async () => ({ status: "discarded" });
mock.module("@/lib/actions/assignmentDrafts", { namedExports: {
  getMyAssignmentDraft: (...args: Parameters<typeof portalMocks.getAccountDraft>) => portalMocks.getAccountDraft(...args),
  saveMyAssignmentDraft: (...args: Parameters<typeof portalMocks.saveAccountDraft>) => portalMocks.saveAccountDraft(...args),
  discardMyAssignmentDraft: (...args: Parameters<typeof discardAccountDraft>) => discardAccountDraft(...args),
} });
mock.module("@/lib/actions/feedbacks", { namedExports: {
  createFeedback: (...args: Parameters<typeof portalMocks.saveFeedback>) => portalMocks.saveFeedback(...args),
  updateFeedback: (...args: Parameters<typeof portalMocks.editFeedback>) => portalMocks.editFeedback(...args),
  deleteFeedback: async () => {},
  getMyFeedbacksMap: async () => ({}),
  getFeedbacksByAssignment: async () => [],
} });
mock.module("@/lib/actions/assignment-review", { namedExports: {
  setAssignmentReviewed: (...args: Parameters<typeof portalMocks.markReviewed>) => portalMocks.markReviewed(...args),
} });
mock.module("@/lib/actions/comments", { namedExports: {
  updateComment: (...args: Parameters<typeof portalMocks.editComment>) => portalMocks.editComment(...args),
  createComment: (...args: Parameters<typeof portalMocks.saveComment>) => portalMocks.saveComment(...args),
  deleteComment: (...args: Parameters<typeof portalMocks.removeComment>) => portalMocks.removeComment(...args),
  getCommentsByPost: async () => [],
} });
mock.module("@/lib/actions/posts", { namedExports: {
  deletePost: (...args: Parameters<typeof portalMocks.trashPost>) => portalMocks.trashPost(...args),
  getCommunityPostPage: (...args: Parameters<typeof portalMocks.loadCommunityPage>) => portalMocks.loadCommunityPage(...args),
  togglePinPost: (...args: Parameters<typeof portalMocks.togglePin>) => portalMocks.togglePin(...args),
} });
export const noteViewCalls: string[] = [];
mock.module("@/lib/actions/noteViews", { namedExports: {
  recordNoteView: async (noteId: string) => { noteViewCalls.push(noteId); },
  getNoteViews: async () => ({}),
} });
export const postReadCalls: string[] = [];
export const postViewCalls: number[] = [];
mock.module("@/lib/actions/postReads", { namedExports: {
  clearCommunityUnread: async () => true,
  recordCommunityPostView: async (_postId: string, readAt: number) => { postViewCalls.push(readAt); return readAt; },
  recordPostRead: async (postId: string) => { postReadCalls.push(postId); },
  getPostReadSummary: async () => null,
  remindPostUnread: async (postId: string) => {
    remindCalls.push(postId);
    return { success: true, sentTo: 2, remindedAt: new Date() };
  },
} });
export const remindCalls: string[] = [];
export const noticeReadCalls: string[] = [];
mock.module("@/lib/actions/pushNotices", { namedExports: {
  markPushNoticeRead: async (noticeId: string) => { noticeReadCalls.push(noticeId); },
} });
mock.module("@/lib/actions/categories", { namedExports: { getCategories: async () => [] } });
mock.module("@/lib/actions/documentDrafts", { namedExports: { discardDocumentServerDraft: async () => ({ ok: true }) } });
mock.module("@/lib/actions/upload", { namedExports: {
  requestMediaUpload: (...args: Parameters<typeof portalMocks.requestUpload>) => portalMocks.requestUpload(...args),
  completeMediaUploadAction: (...args: Parameters<typeof portalMocks.completeUpload>) => portalMocks.completeUpload(...args),
  abandonMediaUpload: (...args: Parameters<typeof portalMocks.abandonUpload>) => portalMocks.abandonUpload(...args),
} });
mock.module("@/components/community/PostEditForm", { namedExports: { PostEditForm: () => null } });
mock.module("@/components/community/PostTrashActions", { namedExports: { PostTrashActions: () => null } });
mock.module("@/lib/actions/calendarEvents", { namedExports: {
  createCalendarEvent: (...args: Parameters<typeof portalMocks.saveEvent>) => portalMocks.saveEvent(...args),
  updateCalendarEventDetails: (...args: Parameters<typeof portalMocks.editEvent>) => portalMocks.editEvent(...args),
  deleteCalendarEvent: (...args: Parameters<typeof portalMocks.removeEvent>) => portalMocks.removeEvent(...args),
  moveCalendarEvent: async () => ({ ok: false, error: "테스트에서는 옮기지 않습니다." }),
} });
mock.module("@/lib/actions/lessons", { namedExports: {
  createLesson: (...args: Parameters<typeof portalMocks.saveLesson>) => portalMocks.saveLesson(...args),
  rescheduleLesson: (...args: Parameters<typeof portalMocks.moveLesson>) => portalMocks.moveLesson(...args),
  getLessonDeletion: (...args: Parameters<typeof portalMocks.lessonDeletion>) => portalMocks.lessonDeletion(...args),
  deleteLesson: (...args: Parameters<typeof portalMocks.removeLesson>) => portalMocks.removeLesson(...args),
  moveLesson: async () => ({ error: "테스트에서는 옮기지 않습니다." }),
} });
mock.module("@/lib/actions/curriculum", { namedExports: {
  toggleModuleComplete: (...args: Parameters<typeof portalMocks.toggleModule>) => portalMocks.toggleModule(...args),
  createModule: async () => ({ success: true }),
  updateModule: (...args: Parameters<typeof portalMocks.editModule>) => portalMocks.editModule(...args),
  deleteModule: async () => {},
} });
mock.module("@/lib/actions/calendarFeed", { namedExports: {
  issueStudentCalendarFeedUrl: (...args: Parameters<typeof portalMocks.issueFeedUrl>) => portalMocks.issueFeedUrl(...args),
  getStudentCalendarFeedIssuedAt: async () => null,
} });
mock.module("@/lib/actions/guideAccess", { namedExports: {
  getStudentGuideAccess: (...args: Parameters<GuideAccessActions["getStudentGuideAccess"]>) => portalMocks.guideAccessActions.getStudentGuideAccess(...args),
  getGuidePageViewers: (...args: Parameters<GuideAccessActions["getGuidePageViewers"]>) => portalMocks.guideAccessActions.getGuidePageViewers(...args),
  saveStudentGuideAccess: (...args: Parameters<GuideAccessActions["saveStudentGuideAccess"]>) => portalMocks.guideAccessActions.saveStudentGuideAccess(...args),
  setStudentGuideAccessPage: (...args: Parameters<GuideAccessActions["setStudentGuideAccessPage"]>) => portalMocks.guideAccessActions.setStudentGuideAccessPage(...args),
} });
mock.module("@/lib/actions/password", { namedExports: { changeOwnPassword: (...args: Parameters<typeof portalMocks.changePassword>) => portalMocks.changePassword(...args) } });
mock.module("@/lib/actions/students", { namedExports: {
  resetStudentPassword: (...args: Parameters<typeof portalMocks.resetPassword>) => portalMocks.resetPassword(...args),
  createStudent: (...args: Parameters<typeof portalMocks.createStudentAction>) => portalMocks.createStudentAction(...args),
  reissueStudentInvite: (...args: Parameters<typeof portalMocks.reissueInvite>) => portalMocks.reissueInvite(...args),
  getStudentAccountState: async () => ({ kind: "active" }),
  archiveStudent: (...args: Parameters<typeof portalMocks.archiveAction>) => portalMocks.archiveAction(...args),
  restoreStudent: (...args: Parameters<typeof portalMocks.restoreAction>) => portalMocks.restoreAction(...args),
  deleteStudent: (...args: Parameters<typeof portalMocks.deleteAction>) => portalMocks.deleteAction(...args),
} });
mock.module("@/lib/actions/lessonGroups", { namedExports: {
  getLessonGroups: async () => [],
  getStudentLessonGroup: async () => null,
  getMyHomeLessonGroup: async () => null,
  saveLessonGroupAction: (...args: Parameters<typeof portalMocks.saveGroup>) => portalMocks.saveGroup(...args),
  deleteLessonGroupAction: (...args: Parameters<typeof portalMocks.removeGroup>) => portalMocks.removeGroup(...args),
} });
mock.module("@/lib/actions/invite", { namedExports: {
  getInviteStatus: (...args: Parameters<typeof portalMocks.inviteStatus>) => portalMocks.inviteStatus(...args),
  completeInvite: (...args: Parameters<typeof portalMocks.completeInviteAction>) => portalMocks.completeInviteAction(...args),
} });
mock.module("@/lib/actions/digging", { namedExports: {
  getOrSeedColumns: async () => [],
  createDiggingTrack: (...args: Parameters<typeof portalMocks.saveTrack>) => portalMocks.saveTrack(...args),
  fetchLinkMeta: (...args: Parameters<typeof portalMocks.fetchMetadata>) => portalMocks.fetchMetadata(...args),
  updateDiggingTrackValue: (...args: Parameters<typeof portalMocks.saveTrackValue>) => portalMocks.saveTrackValue(...args),
  deleteDiggingTrack: (...args: [string]) => portalMocks.deleteTrack(...args),
  restoreDiggingTrack: (...args: [unknown]) => portalMocks.restoreTrack(...args),
  addDiggingColumn: async () => {},
  deleteDiggingColumn: async () => {},
} });
mock.module("@/lib/actions/externalCalendars", { namedExports: {
  connectExternalCalendar: (...args: Parameters<typeof portalMocks.connectCalendar>) => portalMocks.connectCalendar(...args),
  disconnectExternalCalendar: async () => {},
  getExternalCalendarConnectionSummary: async () => ({ connected: false }),
} });
mock.module("@/lib/actions/session", { namedExports: {
  loginWithCredentials: (...args: Parameters<typeof portalMocks.login>) => portalMocks.login(...args),
  logoutCurrentUser: () => portalMocks.logout(),
} });
mock.module("@/lib/actions/calendarSync", { namedExports: {
  syncAndGetExternalItems: async () => ({ items: [], localChanged: false }),
  getCalendarSyncTargetState: (...args: Parameters<typeof portalMocks.calendarSyncTarget>) => portalMocks.calendarSyncTarget(...args),
  listRemoteCalendars: async () => ({ calendars: [{ id: "cal-1", name: "레슨", readOnly: false }] }),
  saveCalendarMapping: (...args: Parameters<typeof portalMocks.saveCalendarMapping>) => portalMocks.saveCalendarMapping(...args),
  removeCalendarMapping: async () => ({ success: "해제했습니다." }),
  syncCalendarMappingNow: async () => ({ success: "동기화를 마쳤습니다." }),
} });
mock.module("@/lib/actions/unifiedItems", { namedExports: {
  getMyCalendarPage: (...args: Parameters<typeof portalMocks.myCalendarPage>) => portalMocks.myCalendarPage(...args),
  getWorkScheduleForStudent: (id: string) => portalMocks.loadStudentCalendarWindow(id),
  getUnifiedItemsForStudent: (...args: Parameters<typeof portalMocks.loadStudentCalendar>) => portalMocks.loadStudentCalendar(...args),
  getUnifiedItemsForAllStudents: (...args: Parameters<typeof portalMocks.loadAllStudentsCalendar>) => portalMocks.loadAllStudentsCalendar(...args),
  getUnifiedItemsWindowForStudent: (...args: Parameters<typeof portalMocks.loadStudentCalendarWindow>) => portalMocks.loadStudentCalendarWindow(...args),
  getExternalUnifiedItemsForStudent: async () => [],
  getExternalUnifiedItems: async () => [],
} });
mock.module("@/lib/actions/createMenu", { namedExports: {
  getCreateMenuTargets: async () => ({ students: [], groups: [] }),
} });
mock.module("@/lib/actions/push", { namedExports: {
  getPushSetup: async () => ({ configured: false }),
  savePushSubscription: async () => ({ ok: true }),
  removePushSubscription: async () => ({ ok: true }),
  setPushCategory: async () => ({ ok: true }),
  sendTestPush: async () => ({ ok: true }),
} });
mock.module("@/lib/actions/accountPrivacy", { namedExports: {
  deleteOwnAccount: async () => ({ ok: false, error: "테스트 미설정" }),
} });
mock.module("@/lib/actions/noteStudentAccess", { namedExports: {
  setNoteStudentReadOnly: async (_noteId: string, studentReadOnly: boolean) => ({ ok: true, studentReadOnly }),
} });
mock.module("@/lib/actions/instructorMemos", { namedExports: {
  saveInstructorMemoAction: (...args: Parameters<SaveInstructorMemoAction>) => portalMocks.saveInstructorMemoMock(...args),
  getInstructorMemo: async () => ({ memoId: null, contentHtml: "", version: 0, updatedAt: null }),
  getNoteMemoHead: async () => ({ date: "2026-12-17", createdAt: new Date("2026-12-17T00:00:00Z"), version: 1, groupId: null }),
  mergeLegacyNoteMemoAction: async () => ({ ok: false, error: "테스트 미설정" }),
  getInstructorMemoRevisions: async () => [],
  getRecentPaneMemoDates: async () => [],
} });
// Exercise the actual shell, calendar tabs and FullCalendar without unrelated editors/I/O.
// 일별 보기는 실제 화면 대신 받은 props만 기록한다(전체 학생 보기의 기간 추가 조회 연결 확인용).
type RecordedDailyListProps = {
  items?: UnifiedItem[];
  selectedDate?: string | null;
  onSelectedDateChange?: (dateKey: string) => void;
  onVisibleRangeChange?: (start: Date, end: Date) => void;
};
mock.module("@/components/student-portal/DailyListView", { namedExports: {
  DailyListView: (props: RecordedDailyListProps) => { portalMocks.lastDailyListProps = props; return null; },
} });
// 일정 상세의 실제 편집·선택 갱신은 실행하고 미리 읽는 노트 편집기만 제외한다.
mock.module("@/components/student-portal/UnifiedNoteDetail", { namedExports: {
  UnifiedNoteDetail: () => null,
} });
// 업무함은 받은 props만 기록한다(늦게 온 다음 레슨·수업 노트 링크를 합치는지 확인용).
type RecordedWorkQueueProps = { students?: { id: string; nextLessonDate: Date | null }[]; onOpenSchedule?: () => void; weekAside?: React.ReactNode };
mock.module("@/components/admin-portal/AdminWorkQueueSection", { namedExports: {
  AdminWorkQueueSection: (props: RecordedWorkQueueProps) => { portalMocks.lastWorkQueueProps = props; return null; },
} });
for (const [folder, name] of [
  ["admin-portal", "StudentManagementSection"],
  ["qna", "QnaSlideForm"],
]) {
  mock.module(`@/components/${folder}/${name}`, { namedExports: { [name]: () => null } });
}
// Mocks are scoped to each test process. A feature file binds the mutable callbacks
// it already owns, keeping its original test bodies and reset callbacks intact.
export const portalMocks: {
  saveComment: typeof import("@/lib/actions/comments").createComment;
  editComment: typeof import("@/lib/actions/comments").updateComment;
  removeComment: typeof import("@/lib/actions/comments").deleteComment;
  trashPost: typeof import("@/lib/actions/posts").deletePost;
  requestUpload: typeof import("@/lib/actions/upload").requestMediaUpload;
  completeUpload: typeof import("@/lib/actions/upload").completeMediaUploadAction;
  abandonUpload: typeof import("@/lib/actions/upload").abandonMediaUpload;
  saveAssignment: typeof import("@/lib/actions/assignments").submitAssignment;
  loadAssignments: typeof import("@/lib/actions/assignments").getMyAssignments;
  removeAssignment: typeof import("@/lib/actions/assignments").deleteMyAssignment;
  editFreeSubmission: typeof import("@/lib/actions/assignments").updateMyFreeSubmission;
  saveFeedback: typeof import("@/lib/actions/feedbacks").createFeedback;
  editFeedback: typeof import("@/lib/actions/feedbacks").updateFeedback;
  markReviewed: typeof import("@/lib/actions/assignment-review").setAssignmentReviewed;
  saveTaskSubmission: typeof import("@/lib/actions/assignmentTasks").submitAssignmentTask;
  createTask: typeof import("@/lib/actions/assignmentTasks").createAssignmentTask;
  updateTask: typeof import("@/lib/actions/assignmentTasks").updateAssignmentTask;
  updateRecurrence: typeof import("@/lib/actions/assignmentTasks").updateAssignmentRecurrence;
  createRecurrence: typeof import("@/lib/actions/assignmentTasks").createAssignmentRecurrence;
  loadTasks: typeof import("@/lib/actions/assignmentTasks").getMyAssignmentTasks;
  saveEvent: typeof import("@/lib/actions/calendarEvents").createCalendarEvent;
  editEvent: typeof import("@/lib/actions/calendarEvents").updateCalendarEventDetails;
  removeEvent: typeof import("@/lib/actions/calendarEvents").deleteCalendarEvent;
  saveLesson: typeof import("@/lib/actions/lessons").createLesson;
  moveLesson: typeof import("@/lib/actions/lessons").rescheduleLesson;
  lessonDeletion: typeof import("@/lib/actions/lessons").getLessonDeletion;
  removeLesson: typeof import("@/lib/actions/lessons").deleteLesson;
  saveTrack: typeof import("@/lib/actions/digging").createDiggingTrack;
  fetchMetadata: typeof import("@/lib/actions/digging").fetchLinkMeta;
  saveTrackValue: typeof import("@/lib/actions/digging").updateDiggingTrackValue;
  toggleModule: typeof import("@/lib/actions/curriculum").toggleModuleComplete;
  editModule: typeof import("@/lib/actions/curriculum").updateModule;
  changePassword: typeof import("@/lib/actions/password").changeOwnPassword;
  resetPassword: typeof import("@/lib/actions/students").resetStudentPassword;
  createStudentAction: typeof import("@/lib/actions/students").createStudent;
  reissueInvite: typeof import("@/lib/actions/students").reissueStudentInvite;
  archiveAction: typeof import("@/lib/actions/students").archiveStudent;
  restoreAction: typeof import("@/lib/actions/students").restoreStudent;
  saveGroup: typeof import("@/lib/actions/lessonGroups").saveLessonGroupAction;
  removeGroup: typeof import("@/lib/actions/lessonGroups").deleteLessonGroupAction;
  deleteAction: typeof import("@/lib/actions/students").deleteStudent;
  inviteStatus: typeof import("@/lib/actions/invite").getInviteStatus;
  completeInviteAction: typeof import("@/lib/actions/invite").completeInvite;
  issueFeedUrl: typeof import("@/lib/actions/calendarFeed").issueStudentCalendarFeedUrl;
  calendarSyncTarget: typeof import("@/lib/actions/calendarSync").getCalendarSyncTargetState;
  saveCalendarMapping: typeof import("@/lib/actions/calendarSync").saveCalendarMapping;
  guideAccessActions: typeof guideAccessDefaults;
  connectCalendar: typeof import("@/lib/actions/externalCalendars").connectExternalCalendar;
  saveInstructorMemoMock: SaveInstructorMemoAction;
  myCalendarPage: typeof import("@/lib/actions/unifiedItems").getMyCalendarPage;
  loadStudentCalendar: typeof import("@/lib/actions/unifiedItems").getUnifiedItemsForStudent;
  loadStudentCalendarWindow: typeof import("@/lib/actions/unifiedItems").getUnifiedItemsWindowForStudent;
  loadAllStudentsCalendar: typeof import("@/lib/actions/unifiedItems").getUnifiedItemsForAllStudents;
  login: typeof import("@/lib/actions/session").loginWithCredentials;
  logout: typeof import("@/lib/actions/session").logoutCurrentUser;
  loadCommunityPage: typeof import("@/lib/actions/posts").getCommunityPostPage;
  togglePin: typeof import("@/lib/actions/posts").togglePinPost;
  getAccountDraft: AccountDraftActions["getMyAssignmentDraft"];
  saveAccountDraft: AccountDraftActions["saveMyAssignmentDraft"];
  deleteTrack: (trackId: string) => Promise<unknown>;
  restoreTrack: (snapshot: unknown) => Promise<unknown>;
  lastDailyListProps: RecordedDailyListProps | null;
  lastWorkQueueProps: RecordedWorkQueueProps | null;
} = {
  saveComment: async () => ({}),
  editComment: async () => ({ success: true, contentHtml: "" }),
  removeComment: async () => ({ success: true }),
  trashPost: async () => ({ success: true }),
  requestUpload: async () => ({ success: false, error: "업로드 테스트 미설정" }),
  completeUpload: async () => ({ success: false, error: "업로드 테스트 미설정" }),
  abandonUpload: async () => {},
  saveAssignment: async () => ({}),
  loadAssignments: async () => [],
  removeAssignment: async () => ({ success: true }),
  editFreeSubmission: async () => ({ error: "테스트 미설정" }),
  saveFeedback: async () => ({}),
  editFeedback: async () => ({ success: true }),
  markReviewed: async () => ({ success: true, reviewedAt: null }),
  saveTaskSubmission: async () => ({}),
  createTask: async () => ({}),
  updateTask: async () => ({ error: "테스트 미설정" }),
  updateRecurrence: async () => ({ error: "테스트 미설정" }),
  createRecurrence: async () => ({ error: "테스트 미설정" }),
  loadTasks: async () => [],
  saveEvent: async () => ({}),
  editEvent: async () => ({}),
  removeEvent: async () => {},
  saveLesson: async () => ({}),
  moveLesson: async () => ({}),
  lessonDeletion: async (lessonId, studentId, scheduledAt) => ({ scheduledAt, targets: [{ lessonId, studentId }], names: ["민지"] }),
  removeLesson: async () => {},
  saveTrack: async (input) => ({ id: "track", createdAt: new Date(), linkUrl: input.linkUrl ?? null, values: input.values }),
  fetchMetadata: async () => ({}),
  saveTrackValue: async () => {},
  toggleModule: async () => {},
  editModule: async () => ({ success: true }),
  changePassword: async () => ({ success: true }),
  resetPassword: async () => "abcd-efgh-jkmn",
  createStudentAction: async () => ({}),
  reissueInvite: async () => ({ invitePath: "/invite#student-1.secret", email: "student@example.com", emailStatus: "sent" }),
  archiveAction: async () => ({ ok: false, error: "테스트 미설정" }),
  restoreAction: async () => ({ ok: false, error: "테스트 미설정" }),
  saveGroup: async () => ({ ok: true }),
  removeGroup: async () => ({ ok: true }),
  deleteAction: async () => ({ ok: false, error: "테스트 미설정" }),
  inviteStatus: async () => ({ status: "invalid" }),
  completeInviteAction: async () => ({ success: true }),
  issueFeedUrl: async () => "/api/calendar/feed?token=test",
  calendarSyncTarget: async () => ({ availability: { encryptionConfigured: true, googleConfigured: true }, connections: [], lessonCalendarProvider: null }),
  saveCalendarMapping: async () => ({ success: "캘린더를 연결하고 첫 동기화를 마쳤습니다." }),
  guideAccessActions: { ...guideAccessDefaults },
  connectCalendar: async () => ({}),
  saveInstructorMemoMock: async (_scope, input) => ({
    ok: true,
    memo: { memoId: "memo-1", contentHtml: input.contentHtml, version: input.baseVersion + 1, updatedAt: new Date() },
  }),
  myCalendarPage: async () => ({ items: [], truncated: false }),
  loadStudentCalendar: async () => [],
  loadStudentCalendarWindow: async () => ({
    items: [], start: "2025-11-14T00:00:00.000Z", end: "2027-11-14T23:59:59.999Z", truncated: true,
  }),
  loadAllStudentsCalendar: async () => ({
    items: [], start: "2026-01-01T00:00:00.000Z", end: "2026-04-30T23:59:59.999Z", truncated: false,
  }),
  login: async () => ({}),
  logout: async () => {},
  loadCommunityPage: async () => ({ posts: [], nextCursor: null }),
  togglePin: async () => ({ success: true }),
  getAccountDraft: async () => ({ ok: true, draft: null }),
  saveAccountDraft: async (_key, _payload, base) => ({ status: "saved", version: (base ?? 0) + 1, updatedAt: new Date() }),
  deleteTrack: async () => null,
  restoreTrack: async (snapshot) => snapshot,
  lastDailyListProps: null,
  lastWorkQueueProps: null,
};

type PortalMockBindings = {
  [Name in keyof typeof portalMocks]?: {
    get: () => (typeof portalMocks)[Name];
    set: (value: (typeof portalMocks)[Name]) => void;
  };
};

export function bindPortalMocks(bindings: PortalMockBindings) {
  for (const [name, descriptor] of Object.entries(bindings)) {
    Object.defineProperty(portalMocks, name, { ...descriptor, configurable: true, enumerable: true });
  }
}


before(async () => {
  browser = new Window({ url: "https://portal.test/dashboard/student" });
  const bindings = {
    window: browser,
    self: browser,
    document: browser.document,
    navigator: browser.navigator,
    localStorage: browser.localStorage,
    HTMLElement: browser.HTMLElement,
    HTMLInputElement: browser.HTMLInputElement,
    HTMLFormElement: browser.HTMLFormElement,
    HTMLTextAreaElement: browser.HTMLTextAreaElement,
    FormData: browser.FormData,
    XMLHttpRequest: browser.XMLHttpRequest,
    DOMParser: browser.DOMParser,
    Node: browser.Node,
    NodeFilter: browser.NodeFilter,
    Element: browser.Element,
    Event: browser.Event,
    CustomEvent: browser.CustomEvent,
    MutationObserver: browser.MutationObserver,
    ResizeObserver: browser.ResizeObserver,
    getComputedStyle: browser.getComputedStyle.bind(browser),
    requestAnimationFrame: browser.requestAnimationFrame.bind(browser),
    cancelAnimationFrame: browser.cancelAnimationFrame.bind(browser),
    IS_REACT_ACT_ENVIRONMENT: true,
    React,
  };
  for (const [name, value] of Object.entries(bindings)) {
    previousGlobals.set(name, Object.getOwnPropertyDescriptor(globalThis, name));
    Object.defineProperty(globalThis, name, { configurable: true, writable: true, value });
  }
  ({ createRoot } = await import("react-dom/client"));
  ({ renderToString } = await import("react-dom/server"));
  ({ PortalShell } = await import("@/components/ui/portal-shell"));
  ({ navigateWithinPage } = await import("@/components/app-shell/navigation"));
  ({ SlidePanel, SlidePanelDock } = await import("@/components/student-portal/SlidePanel"));
  ({ EventFormDialog } = await import("@/components/calendar/EventFormDialog"));
  ({ GroupCopyMoveDialog } = await import("@/components/calendar/GroupCopyMoveDialog"));
  ({ CalendarEventActions } = await import("@/components/calendar/CalendarEventActions"));
  ({ LessonActions } = await import("@/components/calendar/LessonActions"));
  ({ AddTrackDialog } = await import("@/components/digging/AddTrackDialog"));
  ({ LegacyDraftArchive } = await import("@/components/drafts/LegacyDraftArchive"));
  ({ DiggingBoard } = await import("@/components/digging/DiggingBoard"));
  ({ CurriculumView } = await import("@/components/student-portal/CurriculumView"));
  ({ Editor: TiptapEditor } = await import("@tiptap/core"));
  ({ default: StarterKit } = await import("@tiptap/starter-kit"));
  ({ BlockCommandMenu } = await import("@/components/editor/BlockCommandMenu"));
  ({ UnifiedCalendar } = await import("@/components/student-portal/UnifiedCalendar"));
  ({ CalendarQuickCreate } = await import("@/components/calendar/CalendarQuickCreate"));
  ({ renderCalendarEventContent } = await import("@/components/calendar/CalendarEventChip"));
  ({ VideoPlayer } = await import("@/components/player/VideoPlayer"));
  ({ TimelineFeedback } = await import("@/components/feedback/TimelineFeedback"));
  reviewControls = await import("@/components/admin/assignments/AssignmentReviewControls");
  ({ PostDetailClient } = await import("@/app/(app)/community/[postId]/PostDetailClient"));
  ({ PushNoticeCards } = await import("@/components/student-portal/today/PushNoticeCards"));
  navigationProgress = await import("@/components/app-shell/NavigationProgress");
  playerStore = await import("@/components/player/player-store");
  ({ PersistentPlayerHost } = await import("@/components/player/PersistentPlayerHost"));
  ({ MixsetFeedbackCard } = await import("@/components/community/MixsetFeedbackCard"));
  ({ AssignmentTaskForm, AssignmentRecurrenceForm } = await import("@/components/admin/assignments/AssignmentTaskForms"));
  ({ CommentForm } = await import("@/components/community/CommentForm"));
  ({ AssignmentView } = await import("@/components/student-portal/AssignmentView"));
  ({ AssignmentDetailClient } = await import("@/app/(app)/dashboard/student/assignments/[id]/AssignmentDetailClient"));
  ({ FileUploader } = await import("@/components/upload/FileUploader"));
  ({ FullEditor } = await import("@/components/editor/FullEditor"));
  ({ pastedEditorImageFiles } = await import("@/components/editor/useEditorImageUpload"));
  ({ CreateEntryDropdown } = await import("@/components/student-portal/CreateEntryDropdown"));
  ({ AdminPortalClient } = await import("@/components/admin-portal/AdminPortalClient"));
  ({ StudentPortalClient } = await import("@/components/student-portal/StudentPortalClient"));
  ({ LoginForm } = await import("@/components/auth/LoginForm"));
  ({ default: CommunityClient } = await import("@/app/(app)/community/CommunityClient"));
  ({ OverviewTab } = await import("@/components/admin/OverviewTab"));
  ({ GuidePageViewers } = await import("@/components/guide/GuidePageViewers"));
  ({ PasswordChangeControl, PasswordChangeForm } = await import("@/components/auth/PasswordChangeControl"));
  ({ StudentPasswordResetControl } = await import("@/components/admin/StudentPasswordResetControl"));
  ({ StudentInviteControl } = await import("@/components/admin/StudentInviteControl"));
  ({ StudentArchiveControl } = await import("@/components/admin/StudentArchiveControl"));
  ({ LessonGroupDialog } = await import("@/components/admin-portal/LessonGroupDialog"));
  ({ StudentDeleteControl } = await import("@/components/admin/StudentDeleteControl"));
  ({ ArchivedStudentsClient } = await import("@/app/(app)/dashboard/admin/students/archived/ArchivedStudentsClient"));
  ({ ArchivedRecordRow } = await import("@/app/(app)/dashboard/admin/students/archived/[id]/ArchivedRecordRow"));
  ({ ArchivedStudentBanner } = await import("@/app/(app)/dashboard/admin/students/archived/[id]/ArchivedStudentBanner"));
  flashNotice = await import("@/lib/flash-notice");
  ({ NewStudentFormPage: NewStudentPage } = await import("@/app/(app)/dashboard/admin/students/new/NewStudentFormPage"));
  ({ InviteSignup } = await import("@/components/auth/InviteSignup"));
  confirmActionModule = await import("@/components/ui/confirm-action");
  ({ CalendarFeedControl } = await import("@/components/admin/CalendarFeedControl"));
  ({ ExternalCalendarConnection, ExternalCalendarNotice } = await import("@/components/student-portal/ExternalCalendarConnection"));
  ({ AppSidebar } = await import("@/components/app-shell/AppSidebar"));
  ({ PanelPreferencesProvider } = await import("@/components/app-shell/PanelPreferencesProvider"));
  ({ NoteLessonFrame } = await import("@/components/notes/NoteLessonFrame"));
});

after(() => {
  browser.close();
  for (const [name, descriptor] of previousGlobals) {
    if (descriptor) Object.defineProperty(globalThis, name, descriptor);
    else Reflect.deleteProperty(globalThis, name);
  }
});

export async function settle() {
  await act(async () => { await new Promise((resolve) => setTimeout(resolve, 20)); });
}

export async function render(context: TestContext, element: React.ReactElement) {
  const container = browser.document.createElement("div");
  browser.document.body.append(container);
  const root = createRoot(container as unknown as Element);
  context.after(async () => {
    await act(async () => root.unmount());
    await settle();
    container.remove();
  });
  await act(async () => root.render(element));
  await settle();
  return root;
}

export function button(label: string) {
  const found = [...browser.document.querySelectorAll("button")]
    .find((element) => element.getAttribute("aria-label") === label || element.textContent === label);
  assert.ok(found, `button: ${label}`);
  return found;
}

export async function press(label: string) {
  await act(async () => {
    const element = button(label);
    element.dispatchEvent(new browser.MouseEvent("mousedown", { button: 0, bubbles: true }));
    element.focus();
    element.click();
  });
  await settle();
}

export async function escape() {
  await act(async () => {
    browser.document.dispatchEvent(new browser.KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
  });
  await settle();
}

export function feedbackField(name: "content" | "timeMarker") {
  const field = browser.document.querySelector(`input[name="${name}"], textarea[name="${name}"]`);
  assert.ok(field instanceof browser.HTMLInputElement || field instanceof browser.HTMLTextAreaElement);
  return field;
}

export async function fill(id: string, value: string) {
  const input = browser.document.getElementById(id) ?? browser.document.querySelector(`input[name="${id}"]`);
  assert.ok(input instanceof browser.HTMLInputElement || input instanceof browser.HTMLTextAreaElement);
  const setter = Object.getOwnPropertyDescriptor((input instanceof browser.HTMLTextAreaElement ? browser.HTMLTextAreaElement : browser.HTMLInputElement).prototype, "value")?.set;
  assert.ok(setter);
  await act(async () => {
    input.focus();
    setter.call(input, value);
    input.dispatchEvent(new browser.Event("input", { bubbles: true }));
    input.dispatchEvent(new browser.Event("change", { bubbles: true }));
  });
}

export function inputValue(name: string): string {
  const input = browser.document.querySelector(`input[name="${name}"], textarea[name="${name}"]`);
  assert.ok(input instanceof browser.HTMLInputElement || input instanceof browser.HTMLTextAreaElement);
  return input.value;
}
