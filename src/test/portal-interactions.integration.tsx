import assert from "node:assert/strict";
import { after, before, mock, test, type TestContext } from "node:test";
import { Window } from "happy-dom";
import React, { act, useEffect, useRef, useState, useTransition } from "react";
import type { Editor } from "@tiptap/core";
import * as Y from "yjs";
import type { ReactPlayerProps } from "react-player/types";
import { resolvePortalLocation } from "@/lib/portal-location";
import { resolveAllStudentsItemsQuery } from "@/lib/unified-items-query";
import { createDocumentDraftKey, serializeFormDraft } from "@/lib/form-draft";
import type { UnifiedItem } from "@/lib/utils/unifiedItemUtils";
let createRoot: typeof import("react-dom/client").createRoot;
let renderToString: typeof import("react-dom/server").renderToString;

let browser: Window;
let PortalShell: typeof import("@/components/ui/portal-shell").PortalShell;
let navigateWithinPage: typeof import("@/components/app-shell/navigation").navigateWithinPage;
let SlidePanel: typeof import("@/components/student-portal/SlidePanel").SlidePanel;
let SlidePanelDock: typeof import("@/components/student-portal/SlidePanel").SlidePanelDock;
let CreateEntryDropdown: typeof import("@/components/student-portal/CreateEntryDropdown").CreateEntryDropdown;
let AdminPortalClient: typeof import("@/components/admin-portal/AdminPortalClient").AdminPortalClient;
let StudentPortalClient: typeof import("@/components/student-portal/StudentPortalClient").StudentPortalClient;
let EventFormDialog: typeof import("@/components/calendar/EventFormDialog").EventFormDialog;
let GroupCopyMoveDialog: typeof import("@/components/calendar/GroupCopyMoveDialog").GroupCopyMoveDialog;
let AddTrackDialog: typeof import("@/components/digging/AddTrackDialog").AddTrackDialog;
let LegacyDraftArchive: typeof import("@/components/drafts/LegacyDraftArchive").LegacyDraftArchive;
let CurriculumView: typeof import("@/components/student-portal/CurriculumView").CurriculumView;
let TiptapEditor: typeof import("@tiptap/core").Editor;
let StarterKit: typeof import("@tiptap/starter-kit").default;
let BlockCommandMenu: typeof import("@/components/editor/BlockCommandMenu").BlockCommandMenu;
let UnifiedCalendar: typeof import("@/components/student-portal/UnifiedCalendar").UnifiedCalendar;
let CalendarQuickCreate: typeof import("@/components/calendar/CalendarQuickCreate").CalendarQuickCreate;
let renderCalendarEventContent: typeof import("@/components/calendar/CalendarEventChip").renderCalendarEventContent;
let VideoPlayer: typeof import("@/components/player/VideoPlayer").VideoPlayer;
type PlaybackController = import("@/components/player/VideoPlayer").PlaybackController;
let TimelineFeedback: typeof import("@/components/feedback/TimelineFeedback").TimelineFeedback;
let PostDetailClient: typeof import("@/app/(app)/community/[postId]/PostDetailClient").PostDetailClient;
let PushNoticeCards: typeof import("@/components/student-portal/today/PushNoticeCards").PushNoticeCards;
let navigationProgress: typeof import("@/components/app-shell/NavigationProgress");
let playerStore: typeof import("@/components/player/player-store");
let PersistentPlayerHost: typeof import("@/components/player/PersistentPlayerHost").PersistentPlayerHost;
let MixsetFeedbackCard: typeof import("@/components/community/MixsetFeedbackCard").MixsetFeedbackCard;
let CommentForm: typeof import("@/components/community/CommentForm").CommentForm;
let saveComment: typeof import("@/lib/actions/comments").createComment = async () => ({});
let removeComment: typeof import("@/lib/actions/comments").deleteComment = async () => ({ success: true });
let trashPost: typeof import("@/lib/actions/posts").deletePost = async () => ({ success: true });
let AssignmentView: typeof import("@/components/student-portal/AssignmentView").AssignmentView;
let AssignmentDetailClient: typeof import("@/app/(app)/dashboard/student/assignments/[id]/AssignmentDetailClient").AssignmentDetailClient;
let FileUploader: typeof import("@/components/upload/FileUploader").FileUploader;
let FullEditor: typeof import("@/components/editor/FullEditor").FullEditor;
let pastedEditorImageFiles: typeof import("@/components/editor/useEditorImageUpload").pastedEditorImageFiles;
let requestUpload: typeof import("@/lib/actions/upload").requestMediaUpload = async () => ({ success: false, error: "업로드 테스트 미설정" });
let completeUpload: typeof import("@/lib/actions/upload").completeMediaUploadAction = async () => ({ success: false, error: "업로드 테스트 미설정" });
let abandonUpload: typeof import("@/lib/actions/upload").abandonMediaUpload = async () => {};
let saveAssignment: typeof import("@/lib/actions/assignments").submitAssignment = async () => ({});
let loadAssignments: typeof import("@/lib/actions/assignments").getMyAssignments = async () => [];
let removeAssignment: typeof import("@/lib/actions/assignments").deleteMyAssignment = async () => ({ success: true });
let editFreeSubmission: typeof import("@/lib/actions/assignments").updateMyFreeSubmission = async () => ({ error: "테스트 미설정" });
let saveFeedback: typeof import("@/lib/actions/feedbacks").createFeedback = async () => ({});
let editFeedback: typeof import("@/lib/actions/feedbacks").updateFeedback = async () => ({ success: true });
let markReviewed: typeof import("@/lib/actions/assignment-review").setAssignmentReviewed = async () => ({ success: true, reviewedAt: null });
let reviewControls: typeof import("@/components/admin/assignments/AssignmentReviewControls");
let saveTaskSubmission: typeof import("@/lib/actions/assignmentTasks").submitAssignmentTask = async () => ({});
let createTask: typeof import("@/lib/actions/assignmentTasks").createAssignmentTask = async () => ({});
let updateTask: typeof import("@/lib/actions/assignmentTasks").updateAssignmentTask = async () => ({ error: "테스트 미설정" });
let AssignmentTaskForm: typeof import("@/components/admin/assignments/AssignmentTaskForms").AssignmentTaskForm;
let AssignmentRecurrenceForm: typeof import("@/components/admin/assignments/AssignmentTaskForms").AssignmentRecurrenceForm;
let updateRecurrence: typeof import("@/lib/actions/assignmentTasks").updateAssignmentRecurrence = async () => ({ error: "테스트 미설정" });
let createRecurrence: typeof import("@/lib/actions/assignmentTasks").createAssignmentRecurrence = async () => ({ error: "테스트 미설정" });
let loadTasks: typeof import("@/lib/actions/assignmentTasks").getMyAssignmentTasks = async () => [];
let saveEvent: typeof import("@/lib/actions/calendarEvents").createCalendarEvent = async () => ({});
let editEvent: typeof import("@/lib/actions/calendarEvents").updateCalendarEventDetails = async () => ({});
let removeEvent: typeof import("@/lib/actions/calendarEvents").deleteCalendarEvent = async () => {};
let CalendarEventActions: typeof import("@/components/calendar/CalendarEventActions").CalendarEventActions;
let LessonActions: typeof import("@/components/calendar/LessonActions").LessonActions;
let saveLesson: typeof import("@/lib/actions/lessons").createLesson = async () => ({});
let moveLesson: typeof import("@/lib/actions/lessons").rescheduleLesson = async () => ({});
let removeLesson: typeof import("@/lib/actions/lessons").deleteLesson = async () => {};
let saveTrack: typeof import("@/lib/actions/digging").createDiggingTrack = async (input) => ({ id: "track", createdAt: new Date(), linkUrl: input.linkUrl ?? null, values: input.values });
let fetchMetadata: typeof import("@/lib/actions/digging").fetchLinkMeta = async () => ({});
let saveTrackValue: typeof import("@/lib/actions/digging").updateDiggingTrackValue = async () => {};
let DiggingBoard: typeof import("@/components/digging/DiggingBoard").DiggingBoard;
let toggleModule: typeof import("@/lib/actions/curriculum").toggleModuleComplete = async () => {};
let editModule: typeof import("@/lib/actions/curriculum").updateModule = async () => ({ success: true });
let OverviewTab: typeof import("@/components/admin/OverviewTab").OverviewTab;
let GuidePageViewers: typeof import("@/components/guide/GuidePageViewers").GuidePageViewers;
let changePassword: typeof import("@/lib/actions/password").changeOwnPassword = async () => ({ success: true });
let PasswordChangeControl: typeof import("@/components/auth/PasswordChangeControl").PasswordChangeControl;
let PasswordChangeForm: typeof import("@/components/auth/PasswordChangeControl").PasswordChangeForm;
let resetPassword: typeof import("@/lib/actions/students").resetStudentPassword = async () => "abcd-efgh-jkmn";
let StudentPasswordResetControl: typeof import("@/components/admin/StudentPasswordResetControl").StudentPasswordResetControl;
let createStudentAction: typeof import("@/lib/actions/students").createStudent = async () => ({});
let reissueInvite: typeof import("@/lib/actions/students").reissueStudentInvite = async () => ({ invitePath: "/invite#student-1.secret", email: "student@example.com", emailStatus: "sent" });
let StudentInviteControl: typeof import("@/components/admin/StudentInviteControl").StudentInviteControl;
let archiveAction: typeof import("@/lib/actions/students").archiveStudent = async () => ({ ok: false, error: "테스트 미설정" });
let restoreAction: typeof import("@/lib/actions/students").restoreStudent = async () => ({ ok: false, error: "테스트 미설정" });
let StudentArchiveControl: typeof import("@/components/admin/StudentArchiveControl").StudentArchiveControl;
let LessonGroupDialog: typeof import("@/components/admin-portal/LessonGroupDialog").LessonGroupDialog;
let saveGroup: typeof import("@/lib/actions/lessonGroups").saveLessonGroupAction = async () => ({ ok: true });
let removeGroup: typeof import("@/lib/actions/lessonGroups").deleteLessonGroupAction = async () => ({ ok: true });
let deleteAction: typeof import("@/lib/actions/students").deleteStudent = async () => ({ ok: false, error: "테스트 미설정" });
let StudentDeleteControl: typeof import("@/components/admin/StudentDeleteControl").StudentDeleteControl;
let ArchivedStudentsClient: typeof import("@/app/(app)/dashboard/admin/students/archived/ArchivedStudentsClient").ArchivedStudentsClient;
let ArchivedRecordRow: typeof import("@/app/(app)/dashboard/admin/students/archived/[id]/ArchivedRecordRow").ArchivedRecordRow;
let ArchivedStudentBanner: typeof import("@/app/(app)/dashboard/admin/students/archived/[id]/ArchivedStudentBanner").ArchivedStudentBanner;
let flashNotice: typeof import("@/lib/flash-notice");
let NewStudentPage: typeof import("@/app/(app)/dashboard/admin/students/new/NewStudentFormPage").NewStudentFormPage;
let inviteStatus: typeof import("@/lib/actions/invite").getInviteStatus = async () => ({ status: "invalid" });
let completeInviteAction: typeof import("@/lib/actions/invite").completeInvite = async () => ({ success: true });
let InviteSignup: typeof import("@/components/auth/InviteSignup").InviteSignup;
let confirmActionModule: typeof import("@/components/ui/confirm-action");
let issueFeedUrl: typeof import("@/lib/actions/calendarFeed").issueStudentCalendarFeedUrl = async () => "/api/calendar/feed?token=test";
let CalendarFeedControl: typeof import("@/components/admin/CalendarFeedControl").CalendarFeedControl;
type GuideAccessActions = typeof import("@/lib/actions/guideAccess");
const guideAccessDefaults: Pick<GuideAccessActions, "getStudentGuideAccess" | "getGuidePageViewers" | "setStudentGuideAccessSetting" | "setStudentGuideAccessPage"> = {
  getStudentGuideAccess: async () => ({ setting: "CLOSED", pageIds: [], pages: [] }),
  getGuidePageViewers: async () => null,
  setStudentGuideAccessSetting: async () => ({ ok: true }),
  setStudentGuideAccessPage: async () => ({ ok: true }),
};
let guideAccessActions = { ...guideAccessDefaults };
let connectCalendar: typeof import("@/lib/actions/externalCalendars").connectExternalCalendar = async () => ({});
let ExternalCalendarConnection: typeof import("@/components/student-portal/ExternalCalendarConnection").ExternalCalendarConnection;
let AppSidebar: typeof import("@/components/app-shell/AppSidebar").AppSidebar;
let PanelPreferencesProvider: typeof import("@/components/app-shell/PanelPreferencesProvider").PanelPreferencesProvider;
let NoteLessonFrame: typeof import("@/components/notes/NoteLessonFrame").NoteLessonFrame;
type SaveInstructorMemoAction = typeof import("@/lib/actions/instructorMemos").saveInstructorMemoAction;
let saveInstructorMemoMock: SaveInstructorMemoAction = async (_scope, input) => ({
  ok: true,
  memo: { memoId: "memo-1", contentHtml: input.contentHtml, version: input.baseVersion + 1, updatedAt: new Date() },
});
let loadStudentCalendar: typeof import("@/lib/actions/unifiedItems").getUnifiedItemsForStudent = async () => [];
let loadStudentCalendarWindow: typeof import("@/lib/actions/unifiedItems").getUnifiedItemsWindowForStudent = async () => ({
  items: [], start: "2025-11-14T00:00:00.000Z", end: "2027-11-14T23:59:59.999Z", truncated: true,
});
let loadAllStudentsCalendar: typeof import("@/lib/actions/unifiedItems").getUnifiedItemsForAllStudents = async () => ({
  items: [], start: "2026-01-01T00:00:00.000Z", end: "2026-04-30T23:59:59.999Z", truncated: false,
});
let login: typeof import("@/lib/actions/session").loginWithCredentials = async () => ({});
let loadCommunityPage: typeof import("@/lib/actions/posts").getCommunityPostPage = async () => ({ posts: [], nextCursor: null });
let togglePin: typeof import("@/lib/actions/posts").togglePinPost = async () => ({ success: true });
let CommunityClient: typeof import("@/app/(app)/community/CommunityClient").default;
let LoginForm: typeof import("@/components/auth/LoginForm").LoginForm;
const previousGlobals = new Map<string, PropertyDescriptor | undefined>();

const routerReplacements: string[] = [];
const routerPushes: string[] = [];
let routerRefreshes = 0;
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
  submitAssignment: (...args: Parameters<typeof saveAssignment>) => saveAssignment(...args),
  getMyAssignments: () => loadAssignments(),
  deleteMyAssignment: (...args: Parameters<typeof removeAssignment>) => removeAssignment(...args),
  updateMyFreeSubmission: (...args: Parameters<typeof editFreeSubmission>) => editFreeSubmission(...args),
} });
mock.module("@/lib/actions/assignmentTasks", { namedExports: {
  getMyAssignmentTasks: () => loadTasks(),
  submitAssignmentTask: (...args: Parameters<typeof saveTaskSubmission>) => saveTaskSubmission(...args),
  updateMyTaskSubmission: async () => ({ error: "테스트 미설정" }),
  createAssignmentTask: (...args: Parameters<typeof createTask>) => createTask(...args),
  updateAssignmentTask: (...args: Parameters<typeof updateTask>) => updateTask(...args),
  createAssignmentRecurrence: (...args: Parameters<typeof createRecurrence>) => createRecurrence(...args),
  updateAssignmentRecurrence: (...args: Parameters<typeof updateRecurrence>) => updateRecurrence(...args),
  setAssignmentRecurrencePaused: async () => ({ success: true }),
  deleteAssignmentRecurrence: async () => ({ success: true }),
  deleteAssignmentTask: async () => ({ success: true }),
} });
// 과제 글 계정 임시 저장(0035). 기본은 계정 사본이 없고 저장은 version을 하나씩 올린다.
type AccountDraftActions = typeof import("@/lib/actions/assignmentDrafts");
let getAccountDraft: AccountDraftActions["getMyAssignmentDraft"] = async () => ({ ok: true, draft: null });
let saveAccountDraft: AccountDraftActions["saveMyAssignmentDraft"] = async (_key, _payload, base) => ({ status: "saved", version: (base ?? 0) + 1, updatedAt: new Date() });
const discardAccountDraft: AccountDraftActions["discardMyAssignmentDraft"] = async () => ({ status: "discarded" });
mock.module("@/lib/actions/assignmentDrafts", { namedExports: {
  getMyAssignmentDraft: (...args: Parameters<typeof getAccountDraft>) => getAccountDraft(...args),
  saveMyAssignmentDraft: (...args: Parameters<typeof saveAccountDraft>) => saveAccountDraft(...args),
  discardMyAssignmentDraft: (...args: Parameters<typeof discardAccountDraft>) => discardAccountDraft(...args),
} });
mock.module("@/lib/actions/feedbacks", { namedExports: {
  createFeedback: (...args: Parameters<typeof saveFeedback>) => saveFeedback(...args),
  updateFeedback: (...args: Parameters<typeof editFeedback>) => editFeedback(...args),
  deleteFeedback: async () => {},
  getMyFeedbacksMap: async () => ({}),
  getFeedbacksByAssignment: async () => [],
} });
mock.module("@/lib/actions/assignment-review", { namedExports: {
  setAssignmentReviewed: (...args: Parameters<typeof markReviewed>) => markReviewed(...args),
} });
mock.module("@/lib/actions/comments", { namedExports: {
  createComment: (...args: Parameters<typeof saveComment>) => saveComment(...args),
  deleteComment: (...args: Parameters<typeof removeComment>) => removeComment(...args),
  getCommentsByPost: async () => [],
} });
mock.module("@/lib/actions/posts", { namedExports: {
  deletePost: (...args: Parameters<typeof trashPost>) => trashPost(...args),
  getCommunityPostPage: (...args: Parameters<typeof loadCommunityPage>) => loadCommunityPage(...args),
  togglePinPost: (...args: Parameters<typeof togglePin>) => togglePin(...args),
} });
const postReadCalls: string[] = [];
mock.module("@/lib/actions/postReads", { namedExports: {
  recordPostRead: async (postId: string) => { postReadCalls.push(postId); },
  getPostReadSummary: async () => null,
  remindPostUnread: async (postId: string) => {
    remindCalls.push(postId);
    return { success: true, sentTo: 2, remindedAt: new Date() };
  },
} });
const remindCalls: string[] = [];
const noticeReadCalls: string[] = [];
mock.module("@/lib/actions/pushNotices", { namedExports: {
  markPushNoticeRead: async (noticeId: string) => { noticeReadCalls.push(noticeId); },
} });
mock.module("@/lib/actions/categories", { namedExports: { getCategories: async () => [] } });
mock.module("@/lib/actions/documentDrafts", { namedExports: { discardDocumentServerDraft: async () => ({ ok: true }) } });
mock.module("@/lib/actions/upload", { namedExports: {
  requestMediaUpload: (...args: Parameters<typeof requestUpload>) => requestUpload(...args),
  completeMediaUploadAction: (...args: Parameters<typeof completeUpload>) => completeUpload(...args),
  abandonMediaUpload: (...args: Parameters<typeof abandonUpload>) => abandonUpload(...args),
} });
mock.module("@/components/community/PostEditForm", { namedExports: { PostEditForm: () => null } });
mock.module("@/components/community/PostTrashActions", { namedExports: { PostTrashActions: () => null } });
mock.module("@/lib/actions/calendarEvents", { namedExports: {
  createCalendarEvent: (...args: Parameters<typeof saveEvent>) => saveEvent(...args),
  updateCalendarEventDetails: (...args: Parameters<typeof editEvent>) => editEvent(...args),
  deleteCalendarEvent: (...args: Parameters<typeof removeEvent>) => removeEvent(...args),
  moveCalendarEvent: async () => ({ ok: false, error: "테스트에서는 옮기지 않습니다." }),
} });
mock.module("@/lib/actions/lessons", { namedExports: {
  createLesson: (...args: Parameters<typeof saveLesson>) => saveLesson(...args),
  rescheduleLesson: (...args: Parameters<typeof moveLesson>) => moveLesson(...args),
  deleteLesson: (...args: Parameters<typeof removeLesson>) => removeLesson(...args),
  moveLesson: async () => ({ error: "테스트에서는 옮기지 않습니다." }),
} });
mock.module("@/lib/actions/curriculum", { namedExports: {
  toggleModuleComplete: (...args: Parameters<typeof toggleModule>) => toggleModule(...args),
  createModule: async () => ({ success: true }),
  updateModule: (...args: Parameters<typeof editModule>) => editModule(...args),
  deleteModule: async () => {},
} });
mock.module("@/lib/actions/calendarFeed", { namedExports: {
  issueStudentCalendarFeedUrl: (...args: Parameters<typeof issueFeedUrl>) => issueFeedUrl(...args),
  getStudentCalendarFeedIssuedAt: async () => null,
} });
mock.module("@/lib/actions/guideAccess", { namedExports: {
  getStudentGuideAccess: (...args: Parameters<GuideAccessActions["getStudentGuideAccess"]>) => guideAccessActions.getStudentGuideAccess(...args),
  getGuidePageViewers: (...args: Parameters<GuideAccessActions["getGuidePageViewers"]>) => guideAccessActions.getGuidePageViewers(...args),
  setStudentGuideAccessSetting: (...args: Parameters<GuideAccessActions["setStudentGuideAccessSetting"]>) => guideAccessActions.setStudentGuideAccessSetting(...args),
  setStudentGuideAccessPage: (...args: Parameters<GuideAccessActions["setStudentGuideAccessPage"]>) => guideAccessActions.setStudentGuideAccessPage(...args),
} });
mock.module("@/lib/actions/password", { namedExports: { changeOwnPassword: (...args: Parameters<typeof changePassword>) => changePassword(...args) } });
mock.module("@/lib/actions/students", { namedExports: {
  resetStudentPassword: (...args: Parameters<typeof resetPassword>) => resetPassword(...args),
  createStudent: (...args: Parameters<typeof createStudentAction>) => createStudentAction(...args),
  reissueStudentInvite: (...args: Parameters<typeof reissueInvite>) => reissueInvite(...args),
  getStudentAccountState: async () => ({ kind: "active" }),
  archiveStudent: (...args: Parameters<typeof archiveAction>) => archiveAction(...args),
  restoreStudent: (...args: Parameters<typeof restoreAction>) => restoreAction(...args),
  deleteStudent: (...args: Parameters<typeof deleteAction>) => deleteAction(...args),
} });
mock.module("@/lib/actions/lessonGroups", { namedExports: {
  getLessonGroups: async () => [],
  getStudentLessonGroup: async () => null,
  getMyHomeLessonGroup: async () => null,
  saveLessonGroupAction: (...args: Parameters<typeof saveGroup>) => saveGroup(...args),
  deleteLessonGroupAction: (...args: Parameters<typeof removeGroup>) => removeGroup(...args),
} });
mock.module("@/lib/actions/invite", { namedExports: {
  getInviteStatus: (...args: Parameters<typeof inviteStatus>) => inviteStatus(...args),
  completeInvite: (...args: Parameters<typeof completeInviteAction>) => completeInviteAction(...args),
} });
let deleteTrack: (trackId: string) => Promise<unknown> = async () => null;
let restoreTrack: (snapshot: unknown) => Promise<unknown> = async (snapshot) => snapshot;
mock.module("@/lib/actions/digging", { namedExports: {
  getOrSeedColumns: async () => [],
  createDiggingTrack: (...args: Parameters<typeof saveTrack>) => saveTrack(...args),
  fetchLinkMeta: (...args: Parameters<typeof fetchMetadata>) => fetchMetadata(...args),
  updateDiggingTrackValue: (...args: Parameters<typeof saveTrackValue>) => saveTrackValue(...args),
  deleteDiggingTrack: (...args: [string]) => deleteTrack(...args),
  restoreDiggingTrack: (...args: [unknown]) => restoreTrack(...args),
  addDiggingColumn: async () => {},
  deleteDiggingColumn: async () => {},
} });
mock.module("@/lib/actions/externalCalendars", { namedExports: {
  connectExternalCalendar: (...args: Parameters<typeof connectCalendar>) => connectCalendar(...args),
  disconnectExternalCalendar: async () => {},
  getExternalCalendarConnectionSummary: async () => ({ connected: false }),
} });
mock.module("@/lib/actions/session", { namedExports: {
  loginWithCredentials: (...args: Parameters<typeof login>) => login(...args),
  logoutCurrentUser: async () => {},
} });
mock.module("@/lib/actions/calendarSync", { namedExports: {
  syncAndGetExternalItems: async () => ({ items: [], localChanged: false }),
} });
mock.module("@/lib/actions/unifiedItems", { namedExports: {
  getUnifiedItemsForStudent: (...args: Parameters<typeof loadStudentCalendar>) => loadStudentCalendar(...args),
  getUnifiedItemsForAllStudents: (...args: Parameters<typeof loadAllStudentsCalendar>) => loadAllStudentsCalendar(...args),
  getUnifiedItemsWindowForStudent: (...args: Parameters<typeof loadStudentCalendarWindow>) => loadStudentCalendarWindow(...args),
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
  saveInstructorMemoAction: (...args: Parameters<SaveInstructorMemoAction>) => saveInstructorMemoMock(...args),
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
let lastDailyListProps: RecordedDailyListProps | null = null;
mock.module("@/components/student-portal/DailyListView", { namedExports: {
  DailyListView: (props: RecordedDailyListProps) => { lastDailyListProps = props; return null; },
} });
// 상세 패널은 노트 상세 코드를 한가할 때 미리 받는다(`preloadUnifiedNoteDetail`). 편집기를 불러오지 않게 빈 loader로 둔다.
mock.module("@/components/student-portal/UnifiedItemDetail", { namedExports: {
  UnifiedItemDetail: () => null,
  preloadUnifiedNoteDetail: async () => undefined,
} });
// 업무함은 받은 props만 기록한다(늦게 온 다음 레슨·수업 노트 링크를 합치는지 확인용).
type RecordedWorkQueueProps = { students?: { id: string; nextLessonDate: Date | null }[]; onOpenSchedule?: () => void };
let lastWorkQueueProps: RecordedWorkQueueProps | null = null;
mock.module("@/components/admin-portal/AdminWorkQueueSection", { namedExports: {
  AdminWorkQueueSection: (props: RecordedWorkQueueProps) => { lastWorkQueueProps = props; return null; },
} });
for (const [folder, name] of [
  ["admin-portal", "StudentManagementSection"],
  ["qna", "QnaSlideForm"],
]) {
  mock.module(`@/components/${folder}/${name}`, { namedExports: { [name]: () => null } });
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
  ({ ExternalCalendarConnection } = await import("@/components/student-portal/ExternalCalendarConnection"));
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

async function settle() {
  await act(async () => { await new Promise((resolve) => setTimeout(resolve, 20)); });
}

async function render(context: TestContext, element: React.ReactElement) {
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

function button(label: string) {
  const found = [...browser.document.querySelectorAll("button")]
    .find((element) => element.getAttribute("aria-label") === label || element.textContent === label);
  assert.ok(found, `button: ${label}`);
  return found;
}

async function press(label: string) {
  await act(async () => {
    const element = button(label);
    element.dispatchEvent(new browser.MouseEvent("mousedown", { button: 0, bubbles: true }));
    element.focus();
    element.click();
  });
  await settle();
}

async function escape() {
  await act(async () => {
    browser.document.dispatchEvent(new browser.KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
  });
  await settle();
}

function feedbackField(name: "content" | "timeMarker") {
  const field = browser.document.querySelector(`input[name="${name}"]`);
  assert.ok(field instanceof browser.HTMLInputElement);
  return field;
}

async function fill(id: string, value: string) {
  const input = browser.document.getElementById(id) ?? browser.document.querySelector(`input[name="${id}"]`);
  assert.ok(input instanceof browser.HTMLInputElement);
  const setter = Object.getOwnPropertyDescriptor(browser.HTMLInputElement.prototype, "value")?.set;
  assert.ok(setter);
  await act(async () => {
    input.focus();
    setter.call(input, value);
    input.dispatchEvent(new browser.Event("input", { bubbles: true }));
    input.dispatchEvent(new browser.Event("change", { bubbles: true }));
  });
}

function inputValue(name: string): string {
  const input = browser.document.querySelector(`input[name="${name}"]`);
  assert.ok(input instanceof browser.HTMLInputElement);
  return input.value;
}

function mockUploadTransport(context: TestContext) {
  const requests: UploadTransport[] = [];
  class UploadTransport {
    upload = { onprogress: null as ((event: { lengthComputable: boolean; loaded: number; total: number }) => void) | null };
    status = 200;
    onload: (() => void) | null = null;
    onerror: (() => void) | null = null;
    onabort: (() => void) | null = null;
    aborted = false;
    constructor() { requests.push(this); }
    open() {}
    setRequestHeader() {}
    send() {}
    abort() { this.aborted = true; this.onabort?.(); }
  }
  const original = globalThis.XMLHttpRequest;
  Object.defineProperty(globalThis, "XMLHttpRequest", { configurable: true, writable: true, value: UploadTransport });
  context.after(() => {
    globalThis.XMLHttpRequest = original;
    requestUpload = async () => ({ success: false, error: "업로드 테스트 미설정" });
    completeUpload = async () => ({ success: false, error: "업로드 테스트 미설정" });
    abandonUpload = async () => {};
  });
  return requests;
}

async function chooseUploadFile() {
  const input = browser.document.querySelector('input[type="file"]');
  assert.ok(input);
  Object.defineProperty(input, "files", { configurable: true, value: [new browser.File(["fixture"], "fixture.png", { type: "image/png" })] });
  await act(async () => input.dispatchEvent(new browser.Event("change", { bubbles: true })));
}

test("앱 내부 이동에서 본문과 loading이 모두 없을 때만 같은 자리의 대기 화면을 한 번 표시한다", async (context) => {
  const { RouteContentSlot } = await import("@/components/ui/route-content-slot");
  const originalObserver = globalThis.MutationObserver;
  let observed: { target: Node; options?: MutationObserverInit } | undefined;
  let deliverMutation: (() => void) | undefined;
  // Happy DOM의 observer 내부 콜백은 약한 참조라 전체 묶음에서 GC 뒤 유실될 수 있다.
  globalThis.MutationObserver = class implements MutationObserver {
    constructor(private readonly callback: MutationCallback) {}
    observe(target: Node, options?: MutationObserverInit) {
      observed = { target, options };
      deliverMutation = () => this.callback([], this);
    }
    disconnect() { deliverMutation = undefined; }
    takeRecords(): MutationRecord[] { return []; }
  };
  context.after(() => { globalThis.MutationObserver = originalObserver; });
  const slot = (children: React.ReactNode) => (
    <RouteContentSlot className="check-route-slot" fallback={<span role="status">대기</span>}>
      {children}
    </RouteContentSlot>
  );
  let show: (phase: "previous" | "empty" | "pending" | "next") => void = () => {};
  function Route() {
    const [phase, setPhase] = useState("previous");
    show = setPhase;
    if (phase === "empty") return null;
    if (phase === "pending") return <span role="status">경로 대기</span>;
    return <input defaultValue={phase} />;
  }
  const root = await render(context, slot(<Route />));
  const element = browser.document.querySelector(".check-route-slot")!;
  assert.equal(observed?.target, element);
  assert.deepEqual(observed?.options, { childList: true });
  const move = async (phase: Parameters<typeof show>[0]) => {
    await act(async () => show(phase));
    // 라우터 자식의 DOM 반영 뒤 브라우저의 변경 알림을 전달한다.
    await act(async () => {
      assert.ok(deliverMutation);
      deliverMutation();
    });
  };
  assert.equal(element.querySelector("[role=status]"), null);
  await move("empty");
  assert.equal(element.textContent, "대기", element.outerHTML);
  assert.equal(element.querySelectorAll("[role=status]").length, 1);
  await move("pending");
  assert.equal(element.textContent, "경로 대기");
  assert.equal(element.querySelectorAll("[role=status]").length, 1);
  await move("empty");
  assert.equal(element.textContent, "대기", element.outerHTML);
  await move("next");
  const input = element.querySelector("input")!;
  input.value = "저장 전";
  await act(async () => root.render(slot(<Route />)));
  assert.equal(element.querySelector("input"), input);
  assert.equal(input.value, "저장 전");
  assert.equal(element.querySelector("[data-route-gap]"), null);
});

test("FullEditor는 고른 이미지를 Worker 경로로 올린 뒤 본문에 업로드 주소로 넣고 형식·크기 문제를 알린다", { concurrency: false }, async (context) => {
  const imageId = "30000000-0000-4000-8000-000000000001";
  const changes: string[] = [];
  const requests: { purpose: string; mimeType: string; fileSize: number }[] = [];
  const puts: { url: string; method?: string; contentType?: string }[] = [];
  requestUpload = async (input) => {
    requests.push({ purpose: input.purpose, mimeType: input.mimeType, fileSize: input.fileSize });
    return { success: true, mediaObjectId: imageId, deliveryUrl: `/api/media/${imageId}`, uploadUrl: `/api/media/upload/${imageId}`, uploadContentType: input.mimeType };
  };
  completeUpload = async (id) => ({ success: true, mediaObjectId: id, deliveryUrl: `/api/media/${id}` });
  const originalFetch = globalThis.fetch;
  globalThis.fetch = (async (url: string, init?: RequestInit) => {
    puts.push({ url: String(url), method: init?.method, contentType: new Headers(init?.headers).get("content-type") ?? undefined });
    return new Response(null, { status: 200 });
  }) as typeof fetch;
  context.after(() => {
    globalThis.fetch = originalFetch;
    requestUpload = async () => ({ success: false, error: "업로드 테스트 미설정" });
    completeUpload = async () => ({ success: false, error: "업로드 테스트 미설정" });
  });

  await render(context, <FullEditor initialContent="<p>본문</p>" ariaLabel="본문" onChange={(html) => changes.push(html)} />);
  await act(async () => { await new Promise((resolve) => setTimeout(resolve, 0)); });
  const input = browser.document.querySelector('input[type="file"]');
  assert.ok(input, "이미지 파일 선택 입력이 있다");
  assert.equal(input.getAttribute("accept"), "image/gif,image/jpeg,image/png,image/webp");
  const choose = async (files: File[]) => {
    Object.defineProperty(input, "files", { configurable: true, value: files });
    await act(async () => {
      input.dispatchEvent(new browser.Event("change", { bubbles: true }));
      await new Promise((resolve) => setTimeout(resolve, 260));
    });
  };

  await choose([new browser.File(["png"], "무대 사진.png", { type: "image/png" }) as unknown as File]);
  assert.deepEqual(requests, [{ purpose: "DOCUMENT_IMAGE", mimeType: "image/png", fileSize: 3 }]);
  assert.deepEqual(puts, [{ url: `/api/media/upload/${imageId}`, method: "PUT", contentType: "image/png" }]);
  assert.match(changes.at(-1) ?? "", new RegExp(`<img[^>]+src="/api/media/${imageId}"[^>]*alt="무대 사진"|<img[^>]+alt="무대 사진"[^>]*src="/api/media/${imageId}"`, "u"));

  await choose([new browser.File(["<svg/>"], "vector.svg", { type: "image/svg+xml" }) as unknown as File]);
  assert.equal(requests.length, 1, "허용하지 않는 형식은 서버에 요청하지 않는다");
  assert.match(browser.document.querySelector('[role="status"]')?.textContent ?? "", /JPG, PNG, GIF, WebP/u);

  const oversized = new browser.File(["x"], "big.png", { type: "image/png" }) as unknown as File;
  Object.defineProperty(oversized, "size", { value: 10 * 1024 * 1024 + 1 });
  await choose([oversized]);
  assert.equal(requests.length, 1, "10MB를 넘는 이미지는 서버에 요청하지 않는다");
  assert.match(browser.document.querySelector('[role="status"]')?.textContent ?? "", /10MB/u);
});

test("편집기 Tab은 초점을 밖으로 보내지 않고 문단을 들여쓰며 Shift+Tab으로 내어쓴다", async (context) => {
  const changes: string[] = [];
  await render(context, <FullEditor variant="page" initialContent="<p>첫 줄</p><ul><li><p>항목 1</p></li><li><p>항목 2</p></li></ul>" ariaLabel="본문" onChange={(html) => changes.push(html)} />);
  await act(async () => { await new Promise((resolve) => setTimeout(resolve, 0)); });
  const view = browser.document.querySelector('[contenteditable="true"]')!;
  const press = async (key: string, shiftKey = false) => {
    const event = new browser.KeyboardEvent("keydown", { key, shiftKey, bubbles: true, cancelable: true });
    await act(async () => {
      view.dispatchEvent(event);
      // 본문 HTML은 입력을 조금 모았다가 넘긴다(deferred serializer).
      await new Promise((resolve) => setTimeout(resolve, 400));
    });
    return event;
  };
  const tab = await press("Tab");
  assert.equal(tab.defaultPrevented, true, "Tab이 브라우저 초점 이동으로 가지 않는다");
  assert.match(changes.at(-1) ?? "", /<p data-indent="1">첫 줄<\/p>/u);
  await press("Tab");
  assert.match(changes.at(-1) ?? "", /<p data-indent="2">첫 줄<\/p>/u);
  const back = await press("Tab", true);
  assert.equal(back.defaultPrevented, true);
  assert.match(changes.at(-1) ?? "", /<p data-indent="1">첫 줄<\/p>/u);
});

test("편집기 붙여넣기는 글과 함께 온 미리보기 그림을 올리지 않고 그림만 있을 때 올린다", () => {
  const image = new browser.File(["png"], "shot.png", { type: "image/png" }) as unknown as File;
  assert.equal(pastedEditorImageFiles({ types: ["text/html", "Files"], files: [image] }), null);
  assert.equal(pastedEditorImageFiles({ types: ["text/plain", "Files"], files: [image] }), null);
  assert.deepEqual(pastedEditorImageFiles({ types: ["Files"], files: [image] }), [image]);
  assert.equal(pastedEditorImageFiles({ types: ["Files"], files: [] }), null);
  assert.equal(pastedEditorImageFiles(null), null);
});

function mockEditorImageUpload(context: TestContext) {
  const releases: ((value: Awaited<ReturnType<typeof completeUpload>>) => void)[] = [];
  const abandoned: string[] = [];
  let issued = 0;
  requestUpload = async (input) => {
    issued += 1;
    const id = `30000000-0000-4000-8000-${String(issued).padStart(12, "0")}`;
    return { success: true, mediaObjectId: id, deliveryUrl: `/api/media/${id}`, uploadUrl: `/api/media/upload/${id}`, uploadContentType: input.mimeType };
  };
  completeUpload = async (id) => new Promise((resolve) => {
    releases.push(() => resolve({ success: true, mediaObjectId: id, deliveryUrl: `/api/media/${id}` }));
  });
  abandonUpload = async (id) => { abandoned.push(id); };
  const originalFetch = globalThis.fetch;
  globalThis.fetch = (async () => new Response(null, { status: 200 })) as typeof fetch;
  context.after(() => {
    globalThis.fetch = originalFetch;
    requestUpload = async () => ({ success: false, error: "업로드 테스트 미설정" });
    completeUpload = async () => ({ success: false, error: "업로드 테스트 미설정" });
    abandonUpload = async () => {};
  });
  return { releases, abandoned };
}

async function chooseEditorImage() {
  const input = browser.document.querySelector('input[type="file"]');
  assert.ok(input);
  Object.defineProperty(input, "files", { configurable: true, value: [new browser.File(["png"], "photo.png", { type: "image/png" })] });
  await act(async () => {
    input.dispatchEvent(new browser.Event("change", { bubbles: true }));
    await new Promise((resolve) => setTimeout(resolve, 10));
  });
}

const settleEditor = () => act(async () => { await new Promise((resolve) => setTimeout(resolve, 260)); });

test("FullEditor는 업로드 중 본문이 다른 초안으로 바뀌면 늦게 끝난 이미지를 넣지 않고 버린다", { concurrency: false }, async (context) => {
  const { releases, abandoned } = mockEditorImageUpload(context);
  const changes: string[] = [];
  const uploading: boolean[] = [];
  const screen = (version: number, content: string) => <FullEditor initialContent={content} contentVersion={version} ariaLabel="본문" onChange={(html) => changes.push(html)} onUploadingChange={(value) => uploading.push(value)} />;
  const root = await render(context, screen(0, "<p>초안 A</p>"));
  await settleEditor();
  await chooseEditorImage();
  assert.equal(uploading.at(-1), true, "올리는 동안 상위 form에 알린다");
  await act(async () => root.render(screen(1, "<p>복원한 초안 B</p>")));
  await act(async () => { releases[0]?.(undefined as never); await new Promise((resolve) => setTimeout(resolve, 10)); });
  await settleEditor();
  assert.deepEqual(abandoned, ["30000000-0000-4000-8000-000000000001"]);
  assert.equal(changes.some((html) => html.includes("<img")), false);
  assert.equal(uploading.at(-1), false);
});

test("FullEditor는 잠긴 동안 끝난 업로드를 잠금이 풀린 뒤 넣는다", { concurrency: false }, async (context) => {
  const { releases, abandoned } = mockEditorImageUpload(context);
  const changes: string[] = [];
  const uploading: boolean[] = [];
  const screen = (disabled: boolean) => <FullEditor initialContent="<p>본문</p>" ariaLabel="본문" disabled={disabled} onChange={(html) => changes.push(html)} onUploadingChange={(value) => uploading.push(value)} />;
  const root = await render(context, screen(false));
  await settleEditor();
  await chooseEditorImage();
  await act(async () => root.render(screen(true)));
  await act(async () => { releases[0]?.(undefined as never); await new Promise((resolve) => setTimeout(resolve, 10)); });
  await settleEditor();
  assert.equal(changes.some((html) => html.includes("<img")), false, "잠긴 동안에는 본문을 바꾸지 않는다");
  assert.equal(uploading.at(-1), true, "넣기를 기다리는 동안에도 제출을 막는다");
  await act(async () => root.render(screen(false)));
  await settleEditor();
  assert.match(changes.at(-1) ?? "", /<img[^>]+src="\/api\/media\/30000000-0000-4000-8000-000000000001"/u);
  assert.equal(uploading.at(-1), false);
  assert.deepEqual(abandoned, []);
});

test("공동 편집 FullEditor: 업로드 도중 다른 기기의 복원이 같은 문서에 들어와도 편집기는 그대로이고 업로드 결과가 문서에 들어간다", { concurrency: false }, async (context) => {
  const { releases, abandoned } = mockEditorImageUpload(context);
  const doc = new Y.Doc();
  const remote = new Y.Doc();
  const uploading: boolean[] = [];
  const collaboration = { doc, awareness: null, user: { name: "나", colorIndex: 0 } };
  await render(context, <FullEditor ariaLabel="본문" collaboration={collaboration} onUploadingChange={(value) => uploading.push(value)} />);
  await settleEditor();
  // 처음 내용: 다른 기기(room)에서 온 문단.
  remote.transact(() => {
    const paragraph = new Y.XmlElement("paragraph");
    paragraph.insert(0, [new Y.XmlText("복원 전 본문")]);
    remote.getXmlFragment("default").insert(0, [paragraph]);
  });
  await act(async () => { Y.applyUpdate(doc, Y.encodeStateAsUpdate(remote), "room"); });
  await settleEditor();
  const editorElement = browser.document.querySelector(".ProseMirror");
  assert.ok(editorElement);
  await chooseEditorImage();
  assert.equal(uploading.at(-1), true);
  // 업로드 중 복원: 같은 문서에 한 편집으로 들어온다(문단 내용이 바뀜).
  const before = Y.encodeStateVector(remote);
  remote.transact(() => {
    const fragment = remote.getXmlFragment("default");
    fragment.delete(0, fragment.length);
    const paragraph = new Y.XmlElement("paragraph");
    paragraph.insert(0, [new Y.XmlText("복원한 본문")]);
    fragment.insert(0, [paragraph]);
  });
  await act(async () => { Y.applyUpdate(doc, Y.encodeStateAsUpdate(remote, before), "room"); });
  await settleEditor();
  assert.equal(browser.document.querySelector(".ProseMirror"), editorElement, "편집기를 다시 만들지 않는다");
  await act(async () => { releases[0]?.(undefined as never); await new Promise((resolve) => setTimeout(resolve, 10)); });
  await settleEditor();
  const fragmentXml = doc.getXmlFragment("default").toString();
  assert.match(fragmentXml, /복원한 본문/u, fragmentXml);
  assert.match(fragmentXml, /<image[^>]+\/api\/media\/30000000-0000-4000-8000-000000000001/u, `업로드 결과가 문서에 들어간다: ${fragmentXml}`);
  assert.deepEqual(abandoned, []);
  assert.equal(uploading.at(-1), false);
});

test("공동 편집 FullEditor: 업로드 도중 읽기 권한으로 바뀌면 이미지를 버리지 않고 보류를 안내하며, 편집 권한이 돌아오면 같은 편집기에 넣는다", { concurrency: false }, async (context) => {
  const { releases, abandoned } = mockEditorImageUpload(context);
  const doc = new Y.Doc();
  const uploading: boolean[] = [];
  const collaboration = { doc, awareness: null, user: { name: "나", colorIndex: 0 } };
  const screen = (disabled: boolean) => (
    <FullEditor ariaLabel="본문" collaboration={collaboration} disabled={disabled} onUploadingChange={(value) => uploading.push(value)} />
  );
  const root = await render(context, screen(false));
  await settleEditor();
  const editorElement = browser.document.querySelector(".ProseMirror");
  await chooseEditorImage();
  await act(async () => root.render(screen(true)));
  await act(async () => { releases[0]?.(undefined as never); await new Promise((resolve) => setTimeout(resolve, 10)); });
  await settleEditor();
  assert.doesNotMatch(doc.getXmlFragment("default").toString(), /<image/u, "읽기 동안에는 문서를 바꾸지 않는다");
  const notice = browser.document.querySelector("[data-deferred-images]");
  assert.ok(notice, "보류 안내가 보인다");
  assert.match(notice.textContent ?? "", /아직 넣지 못했습니다/u);
  assert.equal(uploading.at(-1), true, "보류 중에는 이탈 보호·제출 차단을 유지한다");
  await act(async () => root.render(screen(false)));
  await settleEditor();
  assert.equal(browser.document.querySelector(".ProseMirror"), editorElement, "같은 편집기");
  assert.match(doc.getXmlFragment("default").toString(), /<image/u, "권한이 돌아오면 넣는다");
  assert.equal(browser.document.querySelector("[data-deferred-images]"), null);
  assert.deepEqual(abandoned, []);
  assert.equal(uploading.at(-1), false);
});

test("FullEditor는 빈 본문에 여러 장을 차례로 넣어도 앞 이미지를 바꾸지 않는다", { concurrency: false }, async (context) => {
  const { releases } = mockEditorImageUpload(context);
  const changes: string[] = [];
  await render(context, <FullEditor initialContent="" ariaLabel="본문" onChange={(html) => changes.push(html)} />);
  await settleEditor();
  const input = browser.document.querySelector('input[type="file"]');
  assert.ok(input);
  Object.defineProperty(input, "files", { configurable: true, value: [
    new browser.File(["a"], "first.png", { type: "image/png" }),
    new browser.File(["b"], "second.png", { type: "image/png" }),
  ] });
  await act(async () => {
    input.dispatchEvent(new browser.Event("change", { bubbles: true }));
    await new Promise((resolve) => setTimeout(resolve, 10));
  });
  await act(async () => { releases[0]?.(undefined as never); await new Promise((resolve) => setTimeout(resolve, 10)); });
  await act(async () => { releases[1]?.(undefined as never); await new Promise((resolve) => setTimeout(resolve, 10)); });
  await settleEditor();
  const html = changes.at(-1) ?? "";
  const sources = [...html.matchAll(/<img[^>]+src="([^"]+)"/gu)].map((match) => match[1]);
  assert.deepEqual(sources, [
    "/api/media/30000000-0000-4000-8000-000000000001",
    "/api/media/30000000-0000-4000-8000-000000000002",
  ]);
});

for (const waitingAt of ["intent", "complete"] as const) {
  test(`FileUploader는 ${waitingAt} 응답 대기 중 초안을 바꿨다가 돌아와도 이전 응답을 격리한다`, { concurrency: false }, async (context) => {
    const xhrs = mockUploadTransport(context);
    let releaseOldIntent!: (value: Awaited<ReturnType<typeof requestUpload>>) => void;
    let releaseOldComplete!: (value: Awaited<ReturnType<typeof completeUpload>>) => void;
    let releaseNewComplete!: (value: Awaited<ReturnType<typeof completeUpload>>) => void;
    const abandoned: string[] = [];
    const uploaded: string[] = [];
    const errors: string[] = [];
    const busy: boolean[] = [];
    const intent = (id: string) => ({ success: true as const, mediaObjectId: id, deliveryUrl: `/api/media/${id}`, uploadUrl: "https://upload.test/put", uploadContentType: "image/png" });
    let issued = 0;
    requestUpload = async () => {
      issued += 1;
      return issued === 1 && waitingAt === "intent" ? new Promise((resolve) => { releaseOldIntent = resolve; }) : intent(issued === 1 ? "old" : "new");
    };
    completeUpload = async (id) => new Promise((resolve) => { if (id === "old") releaseOldComplete = resolve; else releaseNewComplete = resolve; });
    abandonUpload = async (id) => { abandoned.push(id); };
    const screen = (operation: string) => <FileUploader purpose="QNA_ATTACHMENT" draftOperationId={operation} onUploadComplete={(upload) => uploaded.push(upload.mediaObjectId)} onError={(error) => errors.push(error)} onUploadingChange={(value) => busy.push(value)} />;
    const root = await render(context, screen("draft-a"));
    await chooseUploadFile();
    if (waitingAt === "complete") await act(async () => xhrs[0].onload?.());
    await act(async () => root.render(screen("draft-b")));
    await act(async () => root.render(screen("draft-a")));
    // 돌아온 직후 중단된 이전 요청 때문에 선택 버튼이 잠겨 보이면 안 된다.
    assert.equal(button("파일 선택").disabled, false);
    assert.notEqual(button("파일 선택").getAttribute("aria-busy"), "true");
    await chooseUploadFile();
    await act(async () => xhrs.at(-1)!.onload?.());
    assert.equal(button("업로드 중...").getAttribute("aria-busy"), "true");
    await act(async () => {
      if (waitingAt === "intent") releaseOldIntent(intent("old"));
      else releaseOldComplete({ success: true, mediaObjectId: "old", deliveryUrl: "/api/media/old" });
    });
    assert.deepEqual(abandoned, ["old"]);
    assert.deepEqual(uploaded, []);
    assert.deepEqual(errors, []);
    assert.equal(busy.at(-1), true, "이전 finally가 새 업로드의 busy를 해제하지 않는다");
    assert.equal(button("업로드 중...").getAttribute("aria-busy"), "true");
    assert.equal(xhrs.length, waitingAt === "intent" ? 1 : 2);
    await act(async () => releaseNewComplete({ success: true, mediaObjectId: "new", deliveryUrl: "/api/media/new" }));
    assert.deepEqual(uploaded, ["new"]);
    assert.equal(busy.at(-1), false);
    assert.equal(button("파일 선택").disabled, false);
  });
}

test("FileUploader는 목적 변경 시 PUT을 중단하고 늦은 진행·오류가 새 업로드를 바꾸지 않는다", { concurrency: false }, async (context) => {
  const xhrs = mockUploadTransport(context);
  const abandoned: string[] = [];
  const errors: string[] = [];
  const uploaded: string[] = [];
  let issued = 0;
  requestUpload = async () => ({ success: true, mediaObjectId: String(++issued), deliveryUrl: `/api/media/${issued}`, uploadUrl: "https://upload.test/put", uploadContentType: "image/png" });
  completeUpload = async (id) => ({ success: true, mediaObjectId: id, deliveryUrl: `/api/media/${id}` });
  abandonUpload = async (id) => { abandoned.push(id); };
  const screen = (purpose: "QNA_ATTACHMENT" | "COMMUNITY_POST_AUDIO") => <FileUploader purpose={purpose} draftOperationId="same-draft" onUploadComplete={(upload) => uploaded.push(upload.mediaObjectId)} onError={(error) => errors.push(error)} />;
  const root = await render(context, screen("QNA_ATTACHMENT"));
  await chooseUploadFile();
  await act(async () => root.render(screen("COMMUNITY_POST_AUDIO")));
  assert.equal(xhrs[0].aborted, true);
  await chooseUploadFile();
  await act(async () => {
    xhrs[1].upload.onprogress?.({ lengthComputable: true, loaded: 20, total: 100 });
    xhrs[0].upload.onprogress?.({ lengthComputable: true, loaded: 99, total: 100 });
    xhrs[0].onerror?.();
  });
  assert.equal(browser.document.querySelector('[role="progressbar"]')?.getAttribute("aria-valuenow"), "20");
  assert.deepEqual(errors, []);
  assert.deepEqual(abandoned, ["1"]);
  await act(async () => xhrs[1].onload?.());
  assert.deepEqual(uploaded, ["2"]);
  assert.equal(button("파일 선택").disabled, false);
});

test("FileUploader는 아직 반영되지 않은 전환 렌더 때문에 현재 업로드를 잃지 않는다", { concurrency: false }, async (context) => {
  const xhrs = mockUploadTransport(context);
  const uploaded: string[] = [];
  let releaseComplete!: (value: Awaited<ReturnType<typeof completeUpload>>) => void;
  requestUpload = async () => ({ success: true, mediaObjectId: "current", deliveryUrl: "/api/media/current", uploadUrl: "https://upload.test/put", uploadContentType: "image/png" });
  completeUpload = async () => new Promise((resolve) => { releaseComplete = resolve; });
  const suspended = new Promise<void>(() => {});
  function PendingRoute({ pending }: { pending: boolean }) {
    if (pending) throw suspended;
    return null;
  }
  const screen = (operation: string, pending: boolean) => <React.Suspense fallback={<p>전환 중</p>}>
    <FileUploader purpose="QNA_ATTACHMENT" draftOperationId={operation} onUploadComplete={(upload) => uploaded.push(upload.mediaObjectId)} />
    <PendingRoute pending={pending} />
  </React.Suspense>;
  const root = await render(context, screen("visible-draft", false));
  await chooseUploadFile();
  await act(async () => xhrs[0].onload?.());
  await act(async () => React.startTransition(() => root.render(screen("uncommitted-draft", true))));
  assert.equal(button("업로드 중...").getAttribute("aria-busy"), "true");
  await act(async () => releaseComplete({ success: true, mediaObjectId: "current", deliveryUrl: "/api/media/current" }));
  assert.deepEqual(uploaded, ["current"]);
  assert.equal(button("파일 선택").disabled, false);
});

test("FullEditor 고정 서식 줄은 compact에서 네 칸만 두고, none·bare에서는 없애며 마크다운 전환을 상태 줄이나 상위 자리로 옮긴다", { concurrency: false }, async (context) => {
  const changes: string[] = [];
  const toolbarLabels = () => [...browser.document.querySelectorAll('[role="toolbar"] button')].map((element) => element.getAttribute("aria-label"));
  const root = await render(context, <FullEditor initialContent="<p>본문</p>" ariaLabel="본문" toolbar="compact" onChange={(html) => changes.push(html)} />);
  await settleEditor();
  assert.equal(browser.document.querySelector('[role="toolbar"]')?.getAttribute("aria-label"), "서식");
  assert.deepEqual(toolbarLabels(), ["굵게", "기울임", "목록", "이미지"], "QnaNew 보드의 네 칸만 둔다");
  assert.ok(button("마크다운"), "마크다운 전환은 상태 줄로 옮긴다");
  await act(async () => button("목록").click());
  await settleEditor();
  assert.match(changes.at(-1) ?? "", /<ul/u, "목록 칸은 기존 글머리 목록 동작을 쓴다");

  await act(async () => root.render(<FullEditor initialContent="<p>본문</p>" ariaLabel="본문" toolbar="none" />));
  await settleEditor();
  assert.equal(browser.document.querySelector('[role="toolbar"]'), null, "none은 고정 줄을 그리지 않는다");
  assert.ok(button("마크다운"));
  assert.ok(browser.document.querySelector('input[type="file"]'), "`/` 메뉴의 이미지 올리기가 쓰는 파일 입력은 남는다");

  function BareHarness() {
    const [tools, setTools] = React.useState<HTMLElement | null>(null);
    return (
      <div>
        <FullEditor variant="bare" initialContent="<p>본문</p>" ariaLabel="본문" toolsContainer={tools} />
        <span data-testid="editor-tools" ref={setTools} />
      </div>
    );
  }
  await act(async () => root.render(<BareHarness />));
  await settleEditor();
  const tools = browser.document.querySelector('[data-testid="editor-tools"]');
  assert.equal(browser.document.querySelector('[role="toolbar"]'), null);
  assert.ok(tools?.querySelector('[role="status"]'), "이미지 업로드 상태는 상위 화면이 정한 자리에 둔다");
  assert.equal(tools?.querySelector("button")?.textContent, "마크다운");
});

test("FileUploader composer 버튼은 클립 아이콘과 '파일 첨부' 이름을 쓰고 업로드 진행을 버튼 아래 막대로 보인다", { concurrency: false }, async (context) => {
  const xhrs = mockUploadTransport(context);
  const uploaded: string[] = [];
  requestUpload = async () => ({ success: true, mediaObjectId: "composer", deliveryUrl: "/api/media/composer", uploadUrl: "https://upload.test/put", uploadContentType: "image/png" });
  completeUpload = async (id) => ({ success: true, mediaObjectId: id, deliveryUrl: `/api/media/${id}` });
  await render(context, <FileUploader purpose="QNA_ATTACHMENT" draftOperationId="composer-draft" label="파일 첨부" trigger="composer" onUploadComplete={(upload) => uploaded.push(upload.mediaObjectId)} />);
  assert.ok(button("파일 첨부").querySelector("svg"), "클립 아이콘이 있다");
  await chooseUploadFile();
  assert.equal(button("업로드 중...").getAttribute("aria-busy"), "true");
  await act(async () => xhrs[0].upload.onprogress?.({ lengthComputable: true, loaded: 40, total: 100 }));
  assert.equal(browser.document.querySelector('[role="progressbar"]')?.getAttribute("aria-valuenow"), "40");
  await act(async () => xhrs[0].onload?.());
  assert.deepEqual(uploaded, ["composer"]);
  assert.equal(button("파일 첨부").disabled, false);
});

test("portal sections follow the URL from sidebar navigation and keep each section's scroll", async (context) => {
  browser.history.replaceState({ marker: "keep" }, "", "?section=workspace");
  browser.localStorage.setItem("test:section", "community");
  const items = ["today", "workspace", "community"].map((id) => ({ id }));
  await render(context, (
    <PortalShell items={items} initialItem="today" storageKey="test:section" urlParamKey="section" ariaLabel="포탈">
      {(active) => <p data-testid="section">{active}</p>}
    </PortalShell>
  ));
  const section = () => browser.document.querySelector('[data-testid="section"]')?.textContent;
  assert.equal(section(), "workspace");
  const region = browser.document.querySelector('[role="region"]');
  assert.ok(region);
  await act(async () => {
    region.scrollTop = 180;
    region.dispatchEvent(new browser.Event("scroll"));
  });
  await act(async () => {
    assert.equal(navigateWithinPage(`${browser.location.pathname}?section=community`), true);
  });
  assert.equal(section(), "community");
  assert.equal(region.scrollTop, 0);
  assert.deepEqual(browser.history.state, { marker: "keep" });
  await act(async () => {
    browser.history.replaceState(browser.history.state, "", "?section=workspace");
    browser.dispatchEvent(new browser.PopStateEvent("popstate"));
  });
  assert.equal(section(), "workspace");
  assert.equal(region.scrollTop, 180);
  assert.equal(navigateWithinPage("/elsewhere-route?section=today"), false);
});

test("controlled panel restores its opener focus and preserves busy dismissal protection", async (context) => {
  function Panel() {
    const [open, setOpen] = useState(false);
    const [busy, setBusy] = useState(false);
    return <>
      <button onClick={() => setOpen(true)}>패널 열기</button>
      <SlidePanel open={open} onOpenChange={setOpen} title="상세" dismissible={!busy}>
        <button onClick={() => setBusy(!busy)}>{busy ? "저장 완료" : "저장 시작"}</button>
      </SlidePanel>
    </>;
  }
  await render(context, <Panel />);
  await press("패널 열기");
  assert.ok(browser.document.querySelector('[role="dialog"]')?.contains(browser.document.activeElement));
  await press("저장 시작");
  assert.equal(button("닫기").disabled, true);
  await escape();
  assert.ok(browser.document.querySelector('[role="dialog"]'));
  await press("저장 완료");
  await escape();
  assert.equal(browser.document.querySelector('[role="dialog"]'), null);
  assert.equal(browser.document.activeElement, button("패널 열기"));
});

test("docked panel keeps its presentation while busy when the dock is switched off, then follows the viewport", async (context) => {
  function Panel() {
    const [enabled, setEnabled] = useState(true);
    const [busy, setBusy] = useState(false);
    return (
      <SlidePanelDock enabled={enabled}>
        <button onClick={() => setEnabled(!enabled)}>폭 바꾸기</button>
        <SlidePanel open onOpenChange={() => {}} title="상세" dismissible={!busy} docked>
          <button onClick={() => setBusy(!busy)}>{busy ? "저장 완료" : "저장 시작"}</button>
        </SlidePanel>
      </SlidePanelDock>
    );
  }
  const docked = () => browser.document.querySelector('aside[aria-label="상세"]');
  await render(context, <Panel />);
  assert.ok(docked());
  await press("저장 시작");
  await press("폭 바꾸기");
  assert.ok(docked(), "저장 중에는 붙는 패널을 유지해 본문을 다시 마운트하지 않는다");
  assert.equal(browser.document.querySelector('[role="dialog"]'), null);
  await press("저장 완료");
  assert.equal(docked(), null, "작업이 끝나면 지금 폭에 맞는 모달로 옮긴다");
  assert.ok(browser.document.querySelector('[role="dialog"]'));
});

test("docked panel opens beside the page without a modal, keeps busy protection and returns focus only from inside", async (context) => {
  function Panel() {
    const [open, setOpen] = useState(false);
    const [busy, setBusy] = useState(false);
    return (
      <SlidePanelDock>
        <button onClick={() => setOpen(true)}>패널 열기</button>
        <button onClick={() => setOpen(false)}>바깥에서 닫기</button>
        <SlidePanel open={open} onOpenChange={setOpen} title="상세" dismissible={!busy} docked>
          <button onClick={() => setBusy(!busy)}>{busy ? "저장 완료" : "저장 시작"}</button>
        </SlidePanel>
      </SlidePanelDock>
    );
  }
  const panel = () => browser.document.querySelector('aside[aria-label="상세"]');
  const pressEscapeInside = async () => {
    await act(async () => {
      browser.document.activeElement?.dispatchEvent(new browser.KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true }));
    });
    await settle();
  };
  await render(context, <Panel />);
  await press("패널 열기");
  assert.ok(panel(), "넓은 화면 dock 안에서는 화면 옆 패널(complementary)로 연다");
  assert.equal(browser.document.querySelector('[role="dialog"]'), null, "모달 대화상자가 아니다");
  assert.equal(browser.document.querySelector(".portal-backdrop"), null, "뒤 화면을 어둡게 하지 않는다");
  assert.ok(panel()?.parentElement?.hasAttribute("data-slide-panel-dock"), "화면 내용 옆 패널 자리에 붙는다");
  assert.ok(panel()?.contains(browser.document.activeElement), "열면 초점이 패널로 옮겨진다");
  await press("저장 시작");
  assert.equal(button("닫기").disabled, true);
  await pressEscapeInside();
  assert.ok(panel(), "저장 중에는 Esc로 닫히지 않는다");
  await press("저장 완료");
  await pressEscapeInside();
  assert.equal(panel(), null, "초점이 패널 안에 있으면 Esc로 닫힌다");
  assert.equal(browser.document.activeElement, button("패널 열기"), "연 요소로 초점을 돌려준다");

  await press("패널 열기");
  assert.ok(panel()?.contains(browser.document.activeElement));
  await press("바깥에서 닫기");
  assert.equal(panel(), null);
  assert.equal(browser.document.activeElement, button("바깥에서 닫기"), "사용자가 패널 밖으로 옮긴 초점은 되돌리지 않는다");
});

test("creation menu hands keyboard focus to its dialog and returns it to the stable add button", async (context) => {
  await render(context, <CreateEntryDropdown studentId="student" diggingColumns={[]} spaceLabel="학생" noteCreateHref="/dashboard/student/notes/new" canCreateQna={false} canCreateDigging={false} />);
  await act(async () => {
    button("새로 만들기").focus();
    button("새로 만들기").dispatchEvent(new browser.KeyboardEvent("keydown", { key: "ArrowDown", bubbles: true }));
  });
  await settle();
  const item = browser.document.querySelector('[role="menuitem"]');
  assert.ok(item);
  assert.equal(browser.document.activeElement, item);
  assert.ok(item.hasAttribute("data-highlighted"));
  await act(async () => { item.dispatchEvent(new browser.KeyboardEvent("keydown", { key: "Enter", bubbles: true })); });
  await settle();
  assert.equal(browser.document.querySelector('[role="menu"]'), null);
  const content = browser.document.querySelector('[role="dialog"]');
  assert.ok(content);
  assert.ok(content.contains(browser.document.activeElement));
  await escape();
  assert.equal(browser.document.querySelector('[role="dialog"]'), null);
  assert.equal(browser.document.activeElement, button("새로 만들기"));
});

test("admin lesson booking from the calendar keeps the chosen time on failure and adds the lesson", async (context) => {
  const created: UnifiedItem[] = [];
  const requests: { studentId: string; scheduledAt: unknown }[] = [];
  saveLesson = async (studentId, _previous, data) => {
    requests.push({ studentId, scheduledAt: data.get("scheduledAt") });
    return { error: "유효하지 않은 날짜입니다." };
  };
  context.after(() => { saveLesson = async () => ({}); });
  await render(context, <CreateEntryDropdown studentId="student-1" diggingColumns={[]} spaceLabel="민지" defaultDate="2026-10-09T09:00"
    canCreateQna={false} canCreateEvent={false} canCreateDigging={false} canCreateLesson onSuccess={(item) => created.push(item)} />);
  // 관리자 일정 머리는 만들 수 있는 항목이 레슨 하나라 메뉴 없이 "레슨 예약" 버튼으로 바로 연다(AdminSchedule).
  assert.equal(browser.document.querySelector('[aria-haspopup="menu"]'), null);
  await press("레슨 예약");
  assert.ok(browser.document.querySelector('[role="dialog"]')?.contains(browser.document.activeElement));
  assert.equal(inputValue("scheduledAt"), "2026-10-09T09:00", "선택한 날짜와 기본 시각으로 시작한다");
  await fill("lesson-schedule-start", "2026-10-09T19:30");
  await press("레슨 저장");
  assert.equal(browser.document.querySelector('[role="alert"]')?.textContent, "유효하지 않은 날짜입니다.");
  assert.equal(inputValue("scheduledAt"), "2026-10-09T19:30");
  assert.deepEqual(requests[0], { studentId: "student-1", scheduledAt: "2026-10-09T19:30" });

  saveLesson = async () => ({ success: true, lesson: { id: "lesson-9", scheduledAt: "2026-10-09T10:30:00.000Z" } });
  await press("레슨 저장");
  assert.equal(browser.document.querySelector('[role="dialog"]'), null);
  assert.deepEqual(created.map((entry) => [entry.id, entry.subType, entry.source.entity, entry.space.studentId]), [["lesson-9", "LESSON", "LESSON", "student-1"]]);
});

test("admin lesson detail reschedules and deletes only after a cancel-first confirmation", async (context) => {
  const lesson: UnifiedItem = {
    id: "lesson-1", type: "EVENT", subType: "LESSON", title: "레슨", date: new Date("2026-10-09T10:00:00.000Z"), endDate: null, metadata: {},
    space: { studentId: "student-1", label: "민지" }, source: { kind: "PORTAL", entity: "LESSON", label: "포탈" },
  };
  const updates: UnifiedItem[] = [];
  const removals: string[] = [];
  moveLesson = async (lessonId, studentId, _previous, data) => {
    assert.deepEqual([lessonId, studentId], ["lesson-1", "student-1"]);
    return { success: true, lesson: { id: lessonId, scheduledAt: new Date(`${String(data.get("scheduledAt"))}:00+09:00`).toISOString() } };
  };
  removeLesson = async () => { throw new Error("offline"); };
  context.after(() => { moveLesson = async () => ({}); removeLesson = async () => {}; });
  await render(context, <LessonActions item={lesson} onUpdated={(next) => updates.push(next)} onDeleted={(removed) => removals.push(removed.id)} />);

  await press("레슨 시간 변경");
  assert.equal(inputValue("scheduledAt"), "2026-10-09T19:00");
  await fill("lesson-reschedule-lesson-1", "2026-10-10T20:00");
  await press("레슨 저장");
  assert.equal(updates[0]?.date.toISOString(), "2026-10-10T11:00:00.000Z");
  assert.equal(browser.document.querySelector('[role="status"]')?.textContent, "레슨 시간을 변경했습니다.");

  await press("레슨 삭제");
  assert.equal(browser.document.activeElement?.textContent, "취소");
  await press("삭제");
  assert.match(browser.document.querySelector('[role="alert"]')?.textContent ?? "", /삭제하지 못했습니다/u);
  removeLesson = async () => {};
  await press("삭제");
  assert.deepEqual(removals, ["lesson-1"]);
});

test("학생 상세 탭은 개요·노트·과제·디깅·Q&A 한 줄이고 하위 탭 줄이 없다(2026-12-17 평평한 메뉴)", async (context) => {
  const { StudentDetailTabs } = await import("@/components/admin/StudentDetailTabs");
  for (const activeTab of ["assignments", "digging"] as const) {
    await render(context, <StudentDetailTabs studentId="s-kim" activeTab={activeTab} counts={{ assignments: 2 }} />);
    const rows = [...browser.document.querySelectorAll('[aria-label="학생 상세"]')];
    const links = [...rows.at(-1)!.querySelectorAll("a")];
    assert.deepEqual(links.map((link) => link.textContent), ["개요", "노트", "과제, 피드백 대기 2건", "디깅", "Q&A"]);
    assert.deepEqual(links.map((link) => link.getAttribute("href")), [
      "/dashboard/admin/students/s-kim?tab=overview",
      "/dashboard/admin/students/s-kim/notes",
      "/dashboard/admin/students/s-kim?tab=assignments",
      "/dashboard/admin/students/s-kim?tab=digging",
      "/dashboard/admin/students/s-kim?tab=qna",
    ]);
    const current = links.filter((link) => link.hasAttribute("aria-current"));
    assert.equal(current.length, 1, activeTab);
    assert.equal(current[0]!.getAttribute("aria-current"), "page");
    assert.equal(current[0]!.getAttribute("href"), `/dashboard/admin/students/s-kim?tab=${activeTab}`);
    assert.equal(browser.document.querySelector('nav[aria-label$="하위 탭"]'), null);
  }
});

test("학생 상세 학생 고르기: 그룹 멤버를 그룹 이름 아래 묶고, 고르면 보고 있던 탭 그대로 그 학생 상세로 간다", async (context) => {
  const { StudentSwitcherMenu, StudentSwitcherSheet, buildStudentSwitcherSections } = await import("@/components/admin/StudentSwitcher");
  const students = [
    { id: "s-kim", name: "김학생" },
    { id: "s-park", name: "박학생" },
    { id: "s-lee", name: "이학생" },
    { id: "s-choi", name: "최학생" },
  ];
  const groups = [
    { id: "g-tue", name: "화요일반", memberIds: ["s-lee", "s-kim"] },
    // 수강 중인 멤버가 한 명뿐인 그룹은 묶지 않는다.
    { id: "g-solo", name: "혼자반", memberIds: ["s-choi"] },
  ];
  assert.deepEqual(
    buildStudentSwitcherSections(students, groups).map((section) => [section.label, section.students.map((student) => student.name)]),
    [["화요일반", ["김학생", "이학생"]], ["학생", ["박학생", "최학생"]]],
  );
  assert.deepEqual(buildStudentSwitcherSections(students, []).map((section) => section.label), [null], "그룹이 없으면 머리 없이 학생만");

  await render(context, <StudentSwitcherMenu studentId="s-kim" name="김학생" tab="assignments" students={students} groups={groups} />);
  const trigger = button("김학생, 다른 학생 고르기");
  await act(async () => {
    trigger.focus();
    trigger.dispatchEvent(new browser.KeyboardEvent("keydown", { key: "ArrowDown", bubbles: true }));
  });
  await settle();
  const menu = browser.document.querySelector('[role="menu"][aria-label="학생 고르기"]');
  assert.ok(menu);
  const options = [...menu.querySelectorAll("a")].filter((option) => option.getAttribute("role") === "menuitem");
  assert.deepEqual(options.map((option) => option.textContent), ["김학생", "이학생", "박학생", "최학생"]);
  assert.deepEqual(options.map((option) => option.getAttribute("href")), [
    "/dashboard/admin/students/s-kim?tab=assignments",
    "/dashboard/admin/students/s-lee?tab=assignments",
    "/dashboard/admin/students/s-park?tab=assignments",
    "/dashboard/admin/students/s-choi?tab=assignments",
  ]);
  assert.equal(options[0]!.getAttribute("aria-current"), "page");
  assert.match(menu.textContent ?? "", /^화요일반김학생이학생학생박학생최학생$/u);
  await escape();

  // 좁은 화면: 위쪽 막대 이름 버튼이 같은 목록을 아래 시트로 열고, 고르면 닫힌다.
  await render(context, <StudentSwitcherSheet studentId="s-park" name="박학생" tab="digging" students={students} groups={groups} />);
  await press("박학생, 다른 학생 고르기");
  const sheet = browser.document.querySelector('[role="dialog"]');
  assert.ok(sheet);
  assert.equal(sheet.querySelector("h2")?.textContent, "학생 고르기");
  const sheetLinks = [...(sheet.querySelector('nav[aria-label="학생 고르기"]')?.querySelectorAll("a") ?? [])];
  assert.equal(sheetLinks.find((link) => link.getAttribute("aria-current") === "page")?.textContent, "박학생");
  assert.equal(sheetLinks[1]!.getAttribute("href"), "/dashboard/admin/students/s-lee?tab=digging");
  assert.deepEqual([...sheet.querySelectorAll('[role="group"]')].map((group) => group.getAttribute("aria-label")), ["화요일반", "학생"]);
  await act(async () => {
    sheetLinks[1]!.addEventListener("click", (event) => event.preventDefault(), { once: true });
    sheetLinks[1]!.click();
  });
  await settle();
  assert.equal(browser.document.querySelector('[role="dialog"]'), null);
});

test("학생 허브 왼쪽 목록: 학생을 바꿔도 보고 있던 탭에 머물고, 고른 줄은 aria-current, 찾기로 거르며 학생 상세에만 둔다", async (context) => {
  const { StudentHubRail } = await import("@/components/admin/hub/StudentHubRail");
  const students = [
    { id: "s-kim", name: "김학생", pendingFeedbackCount: 1, openQnaCount: 0 },
    { id: "s-lee", name: "이학생", pendingFeedbackCount: 0, openQnaCount: 2 },
    { id: "s-park", name: "박학생", pendingFeedbackCount: 0, openQnaCount: 0 },
  ];
  const groups = [{ id: "g-tue", name: "화요 그룹", memberIds: ["s-kim", "s-lee"] }];
  const start = `${browser.location.pathname}${browser.location.search}`;
  context.after(() => browser.history.replaceState(null, "", start));
  const rail = () => browser.document.querySelector('aside[aria-label="학생 고르기"]');
  const links = () => [...(rail()?.querySelectorAll("a") ?? [])].map((link) => [link.textContent, link.getAttribute("href"), link.getAttribute("aria-current")]);
  const rerender = () => act(async () => root.render(<StudentHubRail students={students} groups={groups} archivedCount={2} />));

  // 학생 한 명의 디깅 탭: 다른 학생도 디깅 탭으로 간다.
  browser.history.replaceState(null, "", "/dashboard/admin/students/s-kim?tab=digging");
  const root = await render(context, <StudentHubRail students={students} groups={groups} archivedCount={2} />);
  assert.deepEqual(links(), [
    ["김학생, 피드백 1", "/dashboard/admin/students/s-kim?tab=digging", "page"],
    ["이학생, 질문 2", "/dashboard/admin/students/s-lee?tab=digging", null],
    ["박학생", "/dashboard/admin/students/s-park?tab=digging", null],
    ["수강생 추가", "/dashboard/admin/students/new", null],
    ["수강 종료한 학생2", "/dashboard/admin/students/archived", null],
  ]);
  assert.deepEqual([...rail()!.querySelectorAll('[role="group"]')].map((group) => group.querySelector("p")?.textContent), ["화요 그룹", "개인"]);
  assert.doesNotMatch(rail()!.textContent ?? "", /전체 학생/u);

  // 노트 탭은 학생 노트 주소로 바꾼다.
  browser.history.replaceState(null, "", "/dashboard/admin/students/s-lee/notes?q=eq");
  await rerender();
  assert.deepEqual(links()[2], ["박학생", "/dashboard/admin/students/s-park/notes", null]);
  assert.equal(links()[1]![2], "page");
  assert.equal(rail()!.querySelectorAll('[aria-current="page"]').length, 1);

  // 찾기: 맞는 학생만 남고 빈 그룹은 빠진다.
  const search = rail()!.querySelector('input[type="search"]') as unknown as HTMLInputElement;
  const setter = Object.getOwnPropertyDescriptor(browser.HTMLInputElement.prototype, "value")!.set!;
  await act(async () => {
    setter.call(search, "박");
    search.dispatchEvent(new browser.Event("input", { bubbles: true }) as unknown as Event);
  });
  await settle();
  assert.deepEqual(links().slice(0, 1).map((link) => link[0]), ["박학생"]);
  assert.deepEqual([...rail()!.querySelectorAll('[role="group"]')].map((group) => group.querySelector("p")?.textContent), ["개인"]);

  // 노트 작성과 모든 학생의 노트·과제·디깅(사이드바 항목)에는 목록을 두지 않는다.
  for (const url of ["/dashboard/admin/students/s-kim/notes/new", "/dashboard/admin/notes?student=", "/dashboard/admin/assignments", "/dashboard/admin/digging"]) {
    browser.history.replaceState(null, "", url);
    await rerender();
    assert.equal(rail(), null, url);
  }
});

test("학생 한 명 화면의 그룹레슨: 상세와 개요는 멤버 모두의 일정 안내·삭제 확인을 보이고, 레슨 예약·추가는 기본 이 학생만에서 그룹 전체를 보낸다", async (context) => {
  const tuesday = { id: "group-1", label: "화요일반", members: [{ id: "student-1", label: "김학생" }, { id: "student-2", label: "이학생" }] };
  const lesson: UnifiedItem = {
    id: "lesson-1", type: "EVENT", subType: "LESSON", title: "레슨", date: new Date("2026-11-25T10:00:00.000Z"), endDate: null,
    metadata: { memberGroupLesson: { groupName: "화요일반", partnerNames: ["이학생"] } },
    space: { studentId: "student-1", label: "김학생" }, source: { kind: "PORTAL", entity: "LESSON", label: "포탈" },
  };
  const updates: UnifiedItem[] = [];
  const requests: { studentId: string; scheduledAt: unknown; withGroup: unknown }[] = [];
  moveLesson = async (lessonId, _studentId, _previous, data) =>
    ({ success: true, lesson: { id: lessonId, scheduledAt: new Date(`${String(data.get("scheduledAt"))}:00+09:00`).toISOString() } });
  saveLesson = async (studentId, _previous, data) => {
    requests.push({ studentId, scheduledAt: data.get("scheduledAt"), withGroup: data.get("withGroup") });
    return { success: true, lesson: { id: `lesson-${requests.length + 1}`, scheduledAt: "2026-11-25T10:00:00.000Z" } };
  };
  context.after(() => { moveLesson = async () => ({}); saveLesson = async () => ({}); });

  // 일정 상세: 그룹 안내와 삭제 확인이 멤버 모두를 말하고, 시간을 바꿔도 그룹 표시가 남는다.
  const detail = await render(context, <LessonActions item={lesson} onUpdated={(next) => updates.push(next)} onDeleted={() => {}} />);
  assert.match(browser.document.body.textContent ?? "", /그룹레슨 · 화요일반: 김학생 · 이학생 모두의 일정과 구독 캘린더에 함께 반영됩니다\./u);
  await press("레슨 삭제");
  assert.equal(browser.document.querySelector('[role="group"] p')?.textContent, "이 그룹레슨을 삭제할까요? 김학생 · 이학생 모두의 일정과 구독 캘린더에서 사라집니다.");
  await press("취소");
  await press("레슨 시간 변경");
  await fill("lesson-reschedule-lesson-1", "2026-11-25T20:00");
  await press("레슨 저장");
  assert.deepEqual(updates[0]?.metadata.memberGroupLesson, { groupName: "화요일반", partnerNames: ["이학생"] });
  await act(async () => detail.unmount());

  // 레슨 예약 대화상자: 그룹 멤버면 "받는 학생"이 이 학생만으로 시작하고, 그룹 전체를 고르면 멤버를 알린 뒤 함께 보낸다.
  const created: UnifiedItem[] = [];
  const dropdown = (studentId: string, spaceLabel: string) => <CreateEntryDropdown studentId={studentId} diggingColumns={[]} spaceLabel={spaceLabel} defaultDate="2026-11-25T19:00"
    canCreateQna={false} canCreateEvent={false} canCreateDigging={false} canCreateLesson lessonGroupChoices={[tuesday]} onSuccess={(item) => created.push(item)} />;
  const booking = await render(context, dropdown("student-1", "김학생"));
  await press("레슨 예약");
  const radios = () => [...browser.document.querySelectorAll('[role="dialog"] [role="radiogroup"] [role="radio"]')]
    .map((radio) => [radio.textContent, radio.getAttribute("aria-checked")]);
  assert.equal(browser.document.getElementById(browser.document.querySelector('[role="dialog"] [role="radiogroup"]')?.getAttribute("aria-labelledby") ?? "")?.textContent, "받는 학생");
  assert.deepEqual(radios(), [["김학생만", "true"], ["화요일반 전체 (2명)", "false"]]);
  await press("화요일반 전체 (2명)");
  assert.deepEqual(radios(), [["김학생만", "false"], ["화요일반 전체 (2명)", "true"]]);
  assert.match(browser.document.querySelector('[role="dialog"]')?.textContent ?? "", /김학생 · 이학생에게 레슨이 하나씩 들어갑니다\./u);
  await press("레슨 저장");
  assert.deepEqual(requests.at(-1), { studentId: "student-1", scheduledAt: "2026-11-25T19:00", withGroup: "1" });
  assert.deepEqual(created.at(-1)?.metadata.memberGroupLesson, { groupName: "화요일반", partnerNames: ["이학생"] });
  // 다시 열면 이 학생만으로 돌아가고, 그대로 보내면 그룹 칸을 보내지 않는다.
  await press("레슨 예약");
  assert.deepEqual(radios(), [["김학생만", "true"], ["화요일반 전체 (2명)", "false"]]);
  await press("레슨 저장");
  assert.deepEqual(requests.at(-1), { studentId: "student-1", scheduledAt: "2026-11-25T19:00", withGroup: null });
  assert.equal(created.at(-1)?.metadata.memberGroupLesson, undefined);
  await act(async () => booking.unmount());
  // 그룹에 없는 학생에게는 "받는 학생"이 보이지 않는다.
  const solo = await render(context, dropdown("student-3", "박학생"));
  await press("레슨 예약");
  assert.equal(browser.document.querySelector('[role="dialog"] [role="radiogroup"]'), null);
  await escape();
  await act(async () => solo.unmount());

  // 캘린더 칸에서 바로 예약도 같은 선택을 쓴다.
  const quick = await render(context, <CalendarQuickCreate
    selection={{ startStr: "2026-11-25T19:00:00+09:00", endStr: "2026-11-25T20:00:00+09:00", allDay: false }}
    anchor={{ x: 200, y: 200 }}
    options={{ canCreateEvent: false, canCreateLesson: true, studentId: "student-1", spaceLabel: "김학생", groupChoices: [tuesday] }}
    onCreated={(item) => created.push(item)}
    onClose={() => {}}
  />);
  assert.deepEqual(radios(), [["김학생만", "true"], ["화요일반 전체 (2명)", "false"]]);
  await press("화요일반 전체 (2명)");
  await press("레슨 예약");
  assert.deepEqual(requests.at(-1), { studentId: "student-1", scheduledAt: "2026-11-25T19:00", withGroup: "1" });
  assert.deepEqual(created.at(-1)?.metadata.memberGroupLesson, { groupName: "화요일반", partnerNames: ["이학생"] });
  await act(async () => quick.unmount());

  // 학생 상세 개요: 그룹레슨 줄은 그룹을 표시하고 멤버 모두를 말하는 삭제 확인을, 레슨 추가는 기본 끈 체크를 둔다.
  await render(context, <OverviewTab
    studentId="student-1"
    studentName="김학생"
    referenceTime={new Date("2026-11-20T03:00:00.000Z")}
    modules={[]}
    lessons={[
      { id: "lesson-group", scheduledAt: new Date("2026-11-25T10:00:00.000Z") },
      { id: "lesson-solo", scheduledAt: new Date("2026-11-27T10:00:00.000Z") },
    ]}
    lessonGroup={{ id: "g-tue", name: "화요일반", partners: [{ id: "student-2", name: "이학생" }], sharedLessonStarts: [Date.parse("2026-11-25T10:00:00.000Z")] }}
    // 그룹레슨 날에 개인 노트만 있고 그룹 노트는 없다. 혼자 하는 레슨 날에는 개인 노트가 있다.
    lessonNoteIds={{ "student-1:2026-11-25": "personal-same-day", "student-1:2026-11-27": "solo-note" }}
  />);
  const rows = [...browser.document.querySelectorAll('[aria-labelledby$="-lessons-heading"] li')];
  assert.match(rows[0].textContent ?? "", /그룹레슨 · 화요일반/u);
  assert.doesNotMatch(rows[1].textContent ?? "", /그룹레슨/u);
  // 그룹레슨 줄은 그룹 노트를 기준으로 한다(캔버스 UxReview1120Policies ⑪): 개인 노트가 있어도 그룹 노트 새로 쓰기로 간다.
  const groupNoteLink = rows[0].querySelector('a[aria-label$="그룹레슨 수업 노트 쓰기"]');
  assert.ok(groupNoteLink instanceof browser.HTMLAnchorElement);
  assert.equal(groupNoteLink.textContent, "수업 노트");
  const groupHref = new URL(groupNoteLink.href);
  assert.equal(groupHref.pathname, "/dashboard/admin/students/student-1/notes/new");
  assert.equal(groupHref.searchParams.get("date"), "2026-11-25");
  assert.equal(groupHref.searchParams.get("space"), "group");
  const soloNoteLink = rows[1].querySelector('a[aria-label$=" 수업 노트 열기"]');
  assert.ok(soloNoteLink instanceof browser.HTMLAnchorElement);
  assert.equal(new URL(soloNoteLink.href).pathname, "/dashboard/notes/solo-note");
  const groupDelete = rows[0].querySelector('button[aria-label$="그룹레슨 삭제"]');
  assert.ok(groupDelete instanceof browser.HTMLButtonElement);
  await act(async () => groupDelete.click());
  await settle();
  assert.match(rows[0].textContent ?? "", /그룹레슨을 삭제할까요\? 김학생 · 이학생 모두의 일정과 구독 캘린더에서 사라집니다\./u);
  await press("레슨 추가");
  const withGroup = browser.document.querySelector('input[name="withGroup"]');
  assert.ok(withGroup instanceof browser.HTMLInputElement);
  assert.equal(withGroup.checked, false);
  assert.equal(withGroup.closest("label")?.textContent, "화요일반 이학생에게도 같은 시각 레슨 추가");
  await act(async () => withGroup.click());
  await fill("scheduledAt", "2026-12-02T19:00");
  await press("추가");
  assert.deepEqual(requests.at(-1), { studentId: "student-1", scheduledAt: "2026-12-02T19:00", withGroup: "1" });
  assert.equal(withGroup.checked, false, "추가한 뒤에는 기본(이 학생만)으로 돌아간다");
});

test("calendar preserves its date, view and filters across view tabs and admin sections", async (context) => {
  browser.history.replaceState({}, "", "/dashboard/admin?section=schedule&view=calendar&student=student");
  await render(context, <AdminPortalClient
    initialUnifiedItems={[]}
    adminId="admin" qnaThreads={[]} pendingAssignments={[]} referenceTime={new Date()}
    students={[{ id: "student", email: "student@example.test", displayName: "학생", createdAt: null, currentModule: null, nextLessonDate: null, pendingFeedbackCount: 0, openQnaCount: 0 }]}
  />);
  // 관리자 일정은 "월·주·일별·전체" 한 세그먼트에서 주 보기로 시작한다(AdminSchedule).
  const tabs = [...browser.document.querySelectorAll('[role="tablist"][aria-label="보기"] [role="tab"]')];
  assert.deepEqual(tabs.map((tab) => tab.textContent), ["월", "주", "일별", "전체"]);
  assert.equal(button("주").getAttribute("aria-selected"), "true");
  await press("월");
  assert.equal(button("월").getAttribute("aria-selected"), "true");
  const next = browser.document.querySelector('[data-calendar-title] ~ button[aria-label="다음 달"]');
  assert.ok(next instanceof browser.HTMLElement);
  const initialTitle = browser.document.querySelector("[data-calendar-title]")?.textContent;
  await act(async () => next.click());
  await settle();
  const nextTitle = browser.document.querySelector("[data-calendar-title]")?.textContent;
  assert.notEqual(nextTitle, initialTitle);
  assert.equal(browser.location.search.includes("view=calendar"), true);
  await press("노트 숨기기");
  await press("일별");
  assert.equal(button("일별").getAttribute("aria-selected"), "true");
  assert.equal(new URLSearchParams(browser.location.search).get("view"), "daily", "일별 보기도 주소의 view 값을 지킨다");
  // Keyboard arrow navigation moves focus without replacing a heavy view until activation.
  await act(async () => {
    button("일별").dispatchEvent(new browser.KeyboardEvent("keydown", { key: "ArrowLeft", bubbles: true }));
  });
  await settle();
  assert.equal(button("일별").getAttribute("aria-selected"), "true");
  await press("월");
  assert.equal(button("월").getAttribute("aria-selected"), "true");
  assert.equal(new URLSearchParams(browser.location.search).get("view"), "calendar");
  assert.equal(browser.document.querySelector("[data-calendar-title]")?.textContent, nextTitle);
  assert.equal(button("노트 표시하기").getAttribute("aria-pressed"), "false");
  await press("주");
  const weekTitle = browser.document.querySelector("[data-calendar-title]")?.textContent;
  assert.equal(button("주").getAttribute("aria-selected"), "true");
  assert.ok(browser.document.querySelector('[data-calendar-title] ~ button[aria-label="다음 주"]'));
  await act(async () => { navigateWithinPage("/dashboard/admin?section=work&student=student"); });
  await settle();
  await act(async () => { navigateWithinPage("/dashboard/admin?section=schedule&view=calendar&student=student"); });
  await settle();
  assert.equal(button("주").getAttribute("aria-selected"), "true");
  assert.equal(browser.document.querySelector("[data-calendar-title]")?.textContent, weekTitle);
  assert.equal(button("노트 표시하기").getAttribute("aria-pressed"), "false");
});

test("admin schedule deep link opens that student's lesson once and drops it for another student", async (context) => {
  browser.history.replaceState({}, "", "/dashboard/admin?section=schedule&view=calendar&student=student&date=2024-02-29&item=PORTAL%3ALESSON%3Alesson-1");
  const lesson: UnifiedItem = {
    id: "lesson-1", type: "EVENT", subType: "LESSON", title: "레슨", date: new Date("2024-02-29T10:00:00.000Z"), endDate: null, metadata: {},
    space: { studentId: "student", label: "학생" }, source: { kind: "PORTAL", entity: "LESSON", label: "포탈" },
  };
  loadStudentCalendar = async () => [lesson];
  context.after(() => { loadStudentCalendar = async () => []; });
  const roster = (id: string, displayName: string) => ({ id, email: `${id}@example.test`, displayName, createdAt: null, currentModule: null, nextLessonDate: null, pendingFeedbackCount: 0, openQnaCount: 0 });
  await render(context, <AdminPortalClient
    initialLocation={resolvePortalLocation("admin", { section: "schedule", view: "calendar" })}
    initialStudentId="student"
    initialCalendarDeepLink={{ date: "2024-02-29", itemKey: "PORTAL:LESSON:lesson-1" }}
    initialUnifiedItems={[lesson]}
    adminId="admin" qnaThreads={[]} pendingAssignments={[]} referenceTime={new Date("2024-02-01T00:00:00.000Z")}
    students={[roster("student", "학생"), roster("other", "다른학생")]}
  />);
  const calendarTitle = () => browser.document.querySelector("[data-calendar-title]")?.textContent ?? "";
  const deepLinkTitle = calendarTitle();
  assert.match(deepLinkTitle, /2월 25일/u, "알림의 레슨 날짜가 있는 주를 연다");
  // 이 파일은 상세 본문(UnifiedItemDetail)을 비워 두므로 열린 패널의 제목으로 확인한다.
  const openPanelTitle = () => browser.document.querySelector('[role="dialog"] h2')?.textContent ?? null;
  assert.equal(openPanelTitle(), "레슨", "옮긴 레슨 상세가 열려 있다");

  await act(async () => { navigateWithinPage("/dashboard/admin?section=schedule&view=calendar&student=other"); });
  await settle();
  await act(async () => { navigateWithinPage("/dashboard/admin?section=schedule&view=calendar&student=student"); });
  await settle();
  assert.equal(openPanelTitle(), null, "다른 학생을 거쳐 돌아오면 알림의 레슨을 다시 열지 않는다");
  assert.notEqual(calendarTitle(), deepLinkTitle, "알림의 날짜로 다시 가지 않는다");
});

test("예전 위쪽 막대 + 주소(create=)는 캘린더에서 만들기 창을 열지 않는다(서버가 create를 빼고 넘긴다)", async (context) => {
  browser.history.replaceState({}, "", "/dashboard/student?section=workspace&view=calendar&create=today");
  const student = await render(context, <StudentPortalClient
    initialLocation={resolvePortalLocation("student", { section: "workspace", view: "calendar" })}
    announcements={[]} unifiedItems={[]} curriculumModules={[]} assignments={[]}
    studentId="student" displayName="학생" spaceLabel="학생" externalCalendarConnection={{ connected: false }} referenceTime={new Date()}
  />);
  assert.equal(browser.document.querySelector('[role="dialog"]'), null);
  assert.ok(button("새로 만들기"), "만들기는 머리의 버튼(넓은 화면)과 셸의 + 만들기가 맡는다");
  await act(async () => student.unmount());
  await settle();

  browser.history.replaceState({}, "", "/dashboard/admin?section=work&student=student");
  await render(context, <AdminPortalClient
    initialUnifiedItems={[]}
    adminId="admin" qnaThreads={[]} pendingAssignments={[]} referenceTime={new Date()}
    students={[{ id: "student", email: "student@example.test", displayName: "학생", createdAt: null, currentModule: null, nextLessonDate: null, pendingFeedbackCount: 0, openQnaCount: 0 }]}
  />);
  await act(async () => { navigateWithinPage("/dashboard/admin?section=schedule&create=lesson&student=student"); });
  await settle();
  assert.equal(browser.document.querySelector('[role="dialog"]'), null);
});

test("student calendar docks item detail beside the calendar column instead of a modal", async (context) => {
  // 붙는 패널은 1280px(80rem) 이상에서만 쓴다. happy-dom 기본 폭(1024)에서는 넓은 화면을 흉내 낸다.
  const originalMatchMedia = browser.matchMedia.bind(browser);
  browser.matchMedia = ((query: string) => (query === "(min-width: 80rem)"
    ? { ...originalMatchMedia(query), matches: true, media: query, addEventListener() {}, removeEventListener() {} }
    : originalMatchMedia(query))) as typeof browser.matchMedia;
  context.after(() => { browser.matchMedia = originalMatchMedia; });
  browser.history.replaceState({}, "", "/dashboard/student?section=workspace&view=calendar");
  await render(context, <StudentPortalClient
    initialLocation={resolvePortalLocation("student", { section: "workspace", view: "calendar" })}
    announcements={[]} curriculumModules={[]} assignments={[]}
    unifiedItems={[{
      id: "practice", type: "EVENT", subType: "PRACTICE", title: "리듬 연습", date: new Date(), metadata: {},
      space: { studentId: "student", label: "학생" }, source: { kind: "PORTAL", entity: "CALENDAR_EVENT", label: "포탈" },
    }]}
    studentId="student" displayName="학생" spaceLabel="학생" externalCalendarConnection={{ connected: false }} referenceTime={new Date()}
  />);
  const chip = browser.document.querySelector(".fc-daygrid-event");
  assert.ok(chip instanceof browser.HTMLElement);
  await act(async () => { chip.click(); });
  await settle();
  const panel = browser.document.querySelector("aside[data-slide-panel]");
  assert.ok(panel, "넓은 화면 캘린더는 항목 상세를 옆 패널로 연다");
  assert.equal(browser.document.querySelector('[role="dialog"]'), null);
  assert.equal(browser.document.querySelector(".portal-backdrop"), null);
  const row = panel.parentElement?.parentElement;
  assert.ok(panel.parentElement?.hasAttribute("data-slide-panel-dock"));
  const segment = browser.document.querySelector('[role="tablist"][aria-label="보기"]');
  assert.ok(segment && row?.contains(segment), "캘린더 머리·달력과 같은 줄에 붙는다");
  assert.ok(panel.contains(browser.document.activeElement));
  await act(async () => {
    browser.document.activeElement?.dispatchEvent(new browser.KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true }));
  });
  await settle();
  assert.equal(browser.document.querySelector("aside[data-slide-panel]"), null);
  assert.equal(browser.document.activeElement, chip);
});

test("calendar menu without a view ignores a stale assignments tab while an explicit view still opens it", async (context) => {
  const props = {
    announcements: [], unifiedItems: [], curriculumModules: [], assignments: [],
    studentId: "student", displayName: "학생", spaceLabel: "학생", externalCalendarConnection: { connected: false }, referenceTime: new Date(),
  };
  const headings = () => [...browser.document.querySelectorAll("h1")].map((heading) => heading.textContent);
  context.after(() => browser.localStorage.removeItem("studentPortal:calendarTab"));
  browser.localStorage.setItem("studentPortal:calendarTab", "assignments");
  browser.history.replaceState({}, "", "/dashboard/student?section=workspace");
  const calendar = await render(context, <StudentPortalClient initialLocation={resolvePortalLocation("student", { section: "workspace" })} {...props} />);
  assert.equal(button("월").getAttribute("aria-selected"), "true", "사이드바 캘린더는 예전 기기 저장값(과제)이 있어도 캘린더를 연다");
  assert.equal(new URLSearchParams(browser.location.search).get("view"), "calendar");
  assert.ok(!headings().includes("과제"));
  await act(async () => calendar.unmount());
  await settle();

  browser.history.replaceState({}, "", "/dashboard/student?section=workspace&view=assignments");
  await render(context, <StudentPortalClient initialLocation={resolvePortalLocation("student", { section: "workspace", view: "assignments" })} {...props} />);
  assert.ok(headings().includes("과제"), "주소에 과제 보기가 있으면 그대로 연다");
  assert.equal(browser.document.querySelector('[role="tablist"][aria-label="보기"]'), null);
});

test("월·주 tabs control the always-mounted calendar panel without remounting the calendar", async (context) => {
  browser.history.replaceState({}, "", "/dashboard/student?section=workspace&view=calendar");
  await render(context, <StudentPortalClient
    initialLocation={resolvePortalLocation("student", { section: "workspace", view: "calendar" })}
    announcements={[]} unifiedItems={[]} curriculumModules={[]} assignments={[]}
    studentId="student" displayName="학생" spaceLabel="학생" externalCalendarConnection={{ connected: false }} referenceTime={new Date()}
  />);
  const controlled = (label: string) => browser.document.getElementById(button(label).getAttribute("aria-controls") ?? "");
  const panel = controlled("월");
  assert.ok(panel, "활성 월 탭이 실제 패널을 가리킨다");
  assert.equal(panel.getAttribute("role"), "tabpanel");
  assert.equal(panel.getAttribute("aria-labelledby"), button("월").id);
  const calendarRoot = panel.querySelector(".fc");
  assert.ok(calendarRoot, "월 패널 안에 달력이 있다");
  assert.equal(controlled("주"), panel, "월이 활성일 때도 주 탭이 같은 패널을 가리킨다");
  await press("주");
  assert.equal(controlled("주"), panel, "주 탭도 같은 자리의 패널을 가리킨다");
  assert.equal(controlled("월"), panel, "주가 활성일 때도 월 탭이 같은 패널을 가리킨다");
  assert.equal(panel.getAttribute("aria-labelledby"), button("주").id, "패널 이름은 활성 탭을 따른다");
  assert.equal(panel.querySelector(".fc"), calendarRoot, "보기를 바꿔도 달력을 다시 마운트하지 않는다");
  await press("일별");
  assert.ok(panel.hasAttribute("hidden"), "다른 보기에서는 달력 패널을 숨긴다");
  assert.equal(panel.querySelector(".fc"), calendarRoot);
});

test("portal deep links render their section, view and selected student before hydration", async (context) => {
  const document = browser.document;
  const markup = document.createElement("div");
  markup.innerHTML = renderToString(<StudentPortalClient
    initialLocation={resolvePortalLocation("student", { section: "workspace", view: "curriculum" })}
    announcements={[]} unifiedItems={[]} curriculumModules={[]} assignments={[]}
    studentId="student" displayName="학생" spaceLabel="학생" externalCalendarConnection={{ connected: false }} referenceTime={new Date()}
  />);
  // 구역 이동은 사이드바가 맡고, 화면은 주소의 보기를 제목으로 바로 그린다.
  // 커리큘럼은 숨겨져 있어(src/lib/curriculum-visibility.ts) 예전 커리큘럼 주소도 캘린더로 그린다.
  assert.equal(markup.querySelector("h1")?.textContent, "캘린더");
  assert.doesNotMatch(markup.textContent ?? "", /커리큘럼/u);

  const students = ["first", "requested"].map((id) => ({ id, email: `${id}@example.test`, displayName: id, createdAt: null, currentModule: null, nextLessonDate: null, pendingFeedbackCount: 0, openQnaCount: 0 }));
  const admin = <AdminPortalClient
    initialLocation={resolvePortalLocation("admin", { section: "schedule", view: "all", type: "NOTE" })}
    initialStudentId="requested" students={students} initialUnifiedItems={[]}
    adminId="admin" qnaThreads={[]} pendingAssignments={[]} referenceTime={new Date()}
  />;
  markup.innerHTML = renderToString(admin);
  assert.equal(markup.querySelector("h1")?.textContent, "일정");
  assert.equal(markup.querySelector('[role="tab"][aria-selected="true"]')?.textContent, "전체");
  // happy-dom은 파싱한 select의 value를 selected 속성과 다르게 고를 때가 있어 서버가 표시한 option을 직접 본다.
  assert.equal(markup.querySelector("select option[selected]")?.getAttribute("value"), "requested");
  assert.equal(markup.querySelector("select option")?.textContent, "전체 학생", "학생 선택 맨 위에 전체 학생을 둔다");
  const loads: string[] = [];
  loadStudentCalendar = async (id) => { loads.push(id); return []; };
  context.after(() => { loadStudentCalendar = async () => []; });
  browser.history.replaceState({}, "", "/dashboard/admin?section=schedule&view=all&type=NOTE&student=requested");
  await render(context, admin);
  assert.equal(document.querySelector("select")?.value, "requested");
  assert.deepEqual(loads, [], "the server-loaded student is not fetched a second time on mount");
  assert.deepEqual(resolvePortalLocation("admin", { section: "workspace", view: "curriculum", type: "invalid", preset: "invalid" }), {
    section: "work", view: "calendar", type: null, preset: null,
  });
});

test("전체 보기는 검색 → 유형 → 정렬 한 벌로 이동하고 마지막 유형 해제는 알린 뒤 선택과 주소를 유지한다", async (context) => {
  const { AllItemsView } = await import("@/components/student-portal/AllItemsView");
  let cleared = 0;
  await render(context, <AllItemsView items={[]} returnTo="/dashboard/student" showSpaceContext={false} initialType="NOTE" onInitialTypeCleared={() => { cleared++; }} />);
  const controls = [...browser.document.querySelectorAll('input[type="search"], [aria-label="유형"] button, select')];
  assert.equal(controls[0]?.tagName, "INPUT");
  assert.equal(controls.at(-1)?.tagName, "SELECT");
  assert.ok(controls.slice(1, -1).every((item) => item.tagName === "BUTTON"));
  const active = browser.document.querySelector('[aria-label="유형"] button[aria-pressed="true"]') as unknown as HTMLButtonElement;
  const description = active.getAttribute("aria-describedby");
  assert.match(browser.document.getElementById(description!)?.textContent ?? "", /최소 한 유형/u);
  await act(async () => { active.click(); });
  assert.equal(cleared, 0);
  assert.equal(active.getAttribute("aria-pressed"), "true");
  assert.match(browser.document.querySelector('[role="status"]')?.textContent ?? "", /최소 한 유형/u);
  const other = browser.document.querySelector('[aria-label="유형"] button[aria-pressed="false"]') as unknown as HTMLButtonElement;
  await act(async () => { other.click(); });
  assert.equal(cleared, 1);
  assert.equal(active.hasAttribute("aria-describedby"), false);
  assert.equal(other.getAttribute("aria-pressed"), "true");
  assert.equal(browser.document.querySelector('[role="status"]')?.textContent, "");
});

test("노트는 제목 폭이 부족하면 같은 정렬·열람값을 가진 목록으로 접고 학생에게는 열람을 보내지 않는다", async (context) => {
  const { NotesDatabase } = await import("@/components/notes/NotesDatabase");
  const { AllNotesTable } = await import("@/components/notes/AllNotesTable");
  const { toNotesDatabaseRow } = await import("@/lib/notes-database");
  const rows = ["하우스", "가사"].map((title, index) => toNotesDatabaseRow({
    id: `note-${index}`, title, contentHtml: "<p>긴 미리보기</p>", authorName: "강사", noteDate: null,
    groupName: index ? "토요일" : null, createdAt: new Date(), updatedAt: new Date(),
  }));
  const adminRows = rows.map((row) => ({ ...row, viewedLabel: row.groupName ? "한 시간 전" : null }));
  const props = {
    returnTo: "/notes", searchAction: "/notes", returnFallback: "/notes", composerPath: "/notes/new",
    totalCount: 2, emptyMessage: "비어 있음", query: "",
  };
  const root = await render(context, <NotesDatabase {...props} studentLabel="김학생" ownerId="admin-notes" rows={adminRows} />);
  const tableFrame = () => browser.document.querySelector("table")?.parentElement;
  const compact = () => browser.document.querySelector('ul[aria-label="노트 목록"]');
  assert.ok(tableFrame()?.classList.contains("@min-[760px]:block"));
  assert.ok(compact()?.parentElement?.classList.contains("@min-[760px]:hidden"));
  const sort = browser.document.querySelector('select[id$="-sort-mobile"]');
  assert.ok(sort instanceof browser.HTMLSelectElement);
  await act(async () => {
    sort.value = "title:asc";
    sort.dispatchEvent(new browser.Event("change", { bubbles: true }));
  });
  const first = compact()?.querySelector("a");
  assert.match(first?.textContent ?? "", /가사.*그룹.*김학생.*한 시간 전 열람/u);
  assert.doesNotMatch(first?.textContent ?? "", /긴 미리보기/u);
  assert.equal(browser.document.querySelector("tbody a")?.getAttribute("href"), first?.getAttribute("href"));
  assert.equal(browser.document.querySelector('th[aria-sort="ascending"]')?.textContent, "제목");
  await press("목록");
  await press("표");
  assert.equal(browser.document.querySelector("tbody a")?.getAttribute("href"), first?.getAttribute("href"));
  await act(async () => root.render(<NotesDatabase key="student" {...props} ownerId="student-notes" rows={rows} />));
  assert.ok(tableFrame()?.classList.contains("@min-[640px]:block"));
  assert.doesNotMatch(browser.document.body.textContent ?? "", /열람|학생 안 봄/u);
  await press("새 노트");
  const title = browser.document.querySelector('input[aria-label="새 노트 제목"]')!;
  const open = button("작성");
  assert.ok(browser.document.activeElement === title, "제목에 첫 초점을 둔다");
  assert.equal(open.classList.contains("sr-only"), false);
  assert.equal(open.closest("form")?.querySelectorAll('button[type="submit"]').length, 1);
  const enter = new browser.KeyboardEvent("keydown", { key: "Enter", isComposing: true, cancelable: true, bubbles: true });
  await act(async () => { title.dispatchEvent(enter); });
  assert.equal(enter.defaultPrevented, true);
  await act(async () => { open.focus(); });
  assert.ok(browser.document.activeElement === open, "빈 제목으로도 작성 버튼에 Tab 이동할 수 있다");
  await act(async () => { open.dispatchEvent(new browser.KeyboardEvent("keydown", { key: "Escape", bubbles: true })); });
  assert.ok(browser.document.activeElement === button("새 노트"), "Esc로 접으면 연 버튼으로 돌아간다");
  await act(async () => root.render(<AllNotesTable rows={adminRows.map((row) => ({ ...row, studentLabel: "김학생", kindLabel: "레슨" }))} returnTo="/notes" />));
  assert.ok(tableFrame()?.classList.contains("@min-[750px]:block"));
  assert.ok(compact()?.classList.contains("@min-[750px]:hidden"));
  assert.match(compact()?.querySelectorAll("a")[1]?.getAttribute("aria-label") ?? "", /가사.*김학생.*학생 열람 한 시간 전/u);
});

test("calendar chips leave the week-view selection preview to FullCalendar and survive missing item metadata", () => {
  type ContentArg = Parameters<typeof renderCalendarEventContent>[0];
  const arg = (overrides: { view: string; isMirror?: boolean; extendedProps?: Record<string, unknown>; allDay?: boolean }) => ({
    view: { type: overrides.view },
    isMirror: overrides.isMirror ?? false,
    event: { title: "리듬 연습", allDay: overrides.allDay ?? false, extendedProps: overrides.extendedProps ?? {} },
  }) as unknown as ContentArg;
  assert.equal(renderCalendarEventContent(arg({ view: "timeGridWeek", isMirror: true })), true, "the slot selection preview has no item data");
  const dragged = renderCalendarEventContent(arg({ view: "timeGridWeek", isMirror: true, extendedProps: { itemType: "EVENT", timeLabel: "14:00", movable: true } }));
  assert.notEqual(dragged, true, "a dragged item keeps its chip");
  const markup = browser.document.createElement("div");
  markup.innerHTML = renderToString(<>{dragged}</>);
  assert.match(markup.textContent ?? "", /14:00리듬 연습/u);
  assert.ok(markup.querySelector(".calendar-chip-dot"), "a known item type keeps its type dot");
  markup.innerHTML = renderToString(<>{renderCalendarEventContent(arg({ view: "dayGridMonth", extendedProps: { itemType: "UNKNOWN" } }))}</>);
  assert.equal(markup.querySelector(".calendar-chip-dot"), null);
  assert.equal(markup.querySelector("svg"), null);
  assert.match(markup.textContent ?? "", /리듬 연습/u);
});

test("calendar views share one 월·주·일별·전체 segment on the server and leave no separate list view", () => {
  const markup = browser.document.createElement("div");
  markup.innerHTML = renderToString(<StudentPortalClient
    initialLocation={resolvePortalLocation("student", { section: "workspace", view: "calendar" })}
    deepLink={{ initialOpenTaskId: null, calendarDate: "2024-02-13", calendarItemKey: null }}
    announcements={[]} unifiedItems={[]} curriculumModules={[]} assignments={[]}
    studentId="student" displayName="학생" spaceLabel="학생" externalCalendarConnection={{ connected: false }} referenceTime={new Date()}
  />);
  const tabs = [...markup.querySelectorAll('[role="tablist"][aria-label="보기"] [role="tab"]')];
  assert.deepEqual(tabs.map((tab) => tab.textContent), ["월", "주", "일별", "전체"]);
  assert.equal(markup.querySelector('[role="tab"][aria-selected="true"]')?.textContent, "월", "학생 캘린더는 월 보기로 시작한다");
  assert.equal(markup.querySelector('[aria-label="달력 보기"]'), null, "달력 안의 월/주/목록 전환은 세그먼트로 합쳤다");
  assert.equal(markup.querySelector(".fc-list"), null);
  assert.equal(markup.querySelector("[data-calendar-title]")?.textContent, "2024년 2월", "달력이 준비되기 전에도 주소가 지정한 기간을 표시한다");
  assert.ok([...markup.querySelectorAll("button")].some((element) => element.textContent?.includes("새로 만들기")));
});

test("월의 점 달력에서 고른 날짜와 항목은 주·일별을 거쳐도 유지된다", async (context) => {
  browser.history.replaceState({}, "", "/dashboard/student?section=workspace&view=calendar");
  const event: UnifiedItem = {
    id: "selected-day", type: "EVENT", subType: "PRACTICE", title: "두 번째 주 연습",
    date: new Date("2024-02-13T18:00:00+09:00"), metadata: {},
    space: { studentId: "student", label: "학생" },
    source: { kind: "PORTAL", entity: "CALENDAR_EVENT", label: "포탈" },
  };
  await render(context, <StudentPortalClient
    initialLocation={resolvePortalLocation("student", { section: "workspace", view: "calendar" })}
    deepLink={{ initialOpenTaskId: null, calendarDate: "2024-02-01", calendarItemKey: null }}
    announcements={[]} unifiedItems={[event]} curriculumModules={[]} assignments={[]}
    studentId="student" displayName="학생" spaceLabel="학생" externalCalendarConnection={{ connected: false }} referenceTime={new Date()}
  />);
  const chosen = "2월 13일, 항목 1개";
  await press(chosen);
  const agenda = browser.document.querySelector('[aria-labelledby="mobile-month-agenda"]');
  assert.match(agenda?.querySelector("li button")?.getAttribute("aria-label") ?? "", /두 번째 주 연습.*연습.*18:00/u);
  await press("2월 13일 (화)에 추가");
  assert.match(browser.document.querySelector(".calendar-quick-create h2")?.textContent ?? "", /2024년 2월 13일/u);
  await press("빠른 만들기 닫기");
  assert.equal(browser.document.activeElement, button("2월 13일 (화)에 추가"));
  await press("주");
  assert.match(browser.document.querySelector("[data-calendar-title]")?.textContent ?? "", /2월 11일/u);
  await press("일별");
  assert.equal(lastDailyListProps?.selectedDate, "2024-02-13");
  await press("월");
  assert.equal(button(chosen).getAttribute("aria-pressed"), "true");
  await press("일별");
  await act(async () => lastDailyListProps?.onSelectedDateChange?.("2024-03-02"));
  await press("월");
  assert.equal(button("3월 2일").getAttribute("aria-pressed"), "true");
  assert.equal(browser.document.querySelector("[data-calendar-title]")?.textContent, "2024년 3월");
});

test("주간 겹침 목록은 현재 학생·시각·유형·제목을 읽고 선택한 항목만 상세로 연다", async (context) => {
  const prototype = browser.HTMLElement.prototype;
  const rect = prototype.getBoundingClientRect;
  context.mock.method(prototype, "getBoundingClientRect", function (this: typeof prototype) {
    return this.classList.contains("fc-timegrid-col-events") ? new browser.DOMRect(0, 0, 60, 0) : rect.call(this);
  });
  const items: UnifiedItem[] = ["민지", "준호"].map((label, index) => ({
    id: `practice-${index}`, type: "EVENT", subType: "PRACTICE", title: `${label} 연습`,
    date: new Date("2024-02-13T18:00:00+09:00"), endDate: new Date("2024-02-13T19:00:00+09:00"), metadata: {},
    space: { studentId: `student-${index}`, label },
    source: { kind: "PORTAL", entity: "CALENDAR_EVENT", label: "포탈" },
  }));
  const calendar = (rows: UnifiedItem[]) => <UnifiedCalendar items={rows} selectedDate="2024-02-13" view="timeGridWeek"
    showSpaceContext showStudentChip returnTo="/dashboard/admin" />;
  const root = await render(context, calendar(items));
  const group = browser.document.querySelector(".calendar-overlap");
  assert.ok(group instanceof browser.HTMLElement);
  assert.equal(group.getAttribute("aria-haspopup"), "dialog");
  assert.equal(group.tabIndex, 0);
  assert.match(group.textContent ?? "", /겹친 일정 2개/u);
  assert.equal(group.classList.contains("fc-event-draggable"), false);
  await act(async () => group.click());
  await settle();
  const entries = [...browser.document.querySelectorAll('[role="dialog"] li button')];
  assert.equal(entries.length, 2);
  const choice = entries[1];
  assert.ok(choice instanceof browser.HTMLButtonElement);
  assert.match(choice.getAttribute("aria-label") ?? "", /준호 연습.*연습.*18:00–19:00.*준호 학생/u);
  await act(async () => choice.click());
  await settle();
  assert.equal(browser.document.querySelector('[role="dialog"] h2')?.textContent, "준호 연습");
  await escape();
  assert.equal(browser.document.activeElement, group);
  await act(async () => group.click());
  await settle();
  await act(async () => root.render(calendar([{ ...items[0], title: "바뀐 연습" }])));
  const updated = browser.document.querySelector('[role="dialog"]');
  assert.match(updated?.textContent ?? "", /바뀐 연습/u);
  assert.doesNotMatch(updated?.textContent ?? "", /준호 연습/u, "현재 목록에서 사라진 항목은 열린 묶음에도 남기지 않는다");
});

test("calendar detail returns focus to the month chip that opened it", async (context) => {
  await render(context, <UnifiedCalendar returnTo="/dashboard/student" showSpaceContext={false} items={[{
    id: "practice", type: "EVENT", subType: "PRACTICE", title: "리듬 연습", date: new Date(), metadata: {},
    space: { studentId: "student", label: "학생" }, source: { kind: "PORTAL", entity: "CALENDAR_EVENT", label: "포탈" },
  }]} />);
  const chip = browser.document.querySelector(".fc-daygrid-event");
  assert.ok(chip instanceof browser.HTMLElement);
  assert.match(chip.textContent ?? "", /리듬 연습/u);
  await act(async () => { chip.click(); });
  await settle();
  const panel = browser.document.querySelector('[role="dialog"]');
  assert.ok(panel);
  assert.match(panel.textContent ?? "", /일정/u, "panel header shows the type");
  await escape();
  assert.equal(browser.document.querySelector('[role="dialog"]'), null);
  assert.equal(browser.document.activeElement, chip);
});

test("wide calendar opens item detail beside the grid, switches items in place and returns focus to the chip", async (context) => {
  const item = (id: string, title: string): UnifiedItem => ({
    id, type: "EVENT", subType: "PRACTICE", title, date: new Date(), metadata: {},
    space: { studentId: "student", label: "학생" }, source: { kind: "PORTAL", entity: "CALENDAR_EVENT", label: "포탈" },
  });
  await render(context, <SlidePanelDock className="flex">
    <div><UnifiedCalendar returnTo="/dashboard/student" showSpaceContext={false} items={[item("practice", "리듬 연습"), item("gig", "합주")]} /></div>
  </SlidePanelDock>);
  const chip = (title: string) => {
    const found = [...browser.document.querySelectorAll(".fc-daygrid-event")].find((element) => element.textContent?.includes(title));
    assert.ok(found instanceof browser.HTMLElement, `chip: ${title}`);
    return found;
  };
  const first = chip("리듬 연습");
  await act(async () => { first.click(); });
  await settle();
  let panel = browser.document.querySelector("aside[data-slide-panel]");
  assert.ok(panel, "항목 상세가 캘린더 옆 패널로 열린다");
  assert.equal(panel.getAttribute("aria-label"), "리듬 연습");
  assert.equal(browser.document.querySelector('[role="dialog"]'), null, "모달이 아니라 캘린더를 계속 조작할 수 있다");
  assert.match(panel.textContent ?? "", /일정/u, "panel header shows the type");
  assert.ok(panel.contains(browser.document.activeElement), "열면 초점이 패널로 옮겨진다");
  assert.ok(first.classList.contains("calendar-event-selected"), "연 항목을 캘린더에서 표시한다");

  const second = chip("합주");
  await act(async () => { second.click(); });
  await settle();
  panel = browser.document.querySelector("aside[data-slide-panel]");
  assert.equal(panel?.getAttribute("aria-label"), "합주", "패널을 닫지 않고 다른 항목으로 바꾼다");
  assert.ok(panel?.contains(browser.document.activeElement));
  await act(async () => {
    browser.document.activeElement?.dispatchEvent(new browser.KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true }));
  });
  await settle();
  assert.equal(browser.document.querySelector("aside[data-slide-panel]"), null);
  assert.equal(browser.document.activeElement, chip("합주"), "마지막으로 연 칩으로 초점을 돌려준다");
});

test("빠른 만들기는 화면을 돌리면 같은 입력·날짜를 유지하고 가용 영역에 맞게 떠 있는 창과 시트를 전환한다", async (context) => {
  const original = { width: browser.innerWidth, height: browser.innerHeight };
  const resize = async (width: number, height: number) => {
    await act(async () => browser.happyDOM.setViewport({ width, height }));
    await settle();
  };
  context.after(() => resize(original.width, original.height));
  await resize(1440, 1040);
  await render(context, <CalendarQuickCreate
    selection={{ startStr: "2026-10-27T14:00:00+09:00", endStr: "2026-10-27T15:00:00+09:00", allDay: false }}
    anchor={{ x: 1430, y: 1010 }}
    options={{ canCreateEvent: true, canCreateLesson: false, studentId: "student", spaceLabel: "학생" }}
    onCreated={() => {}} onClose={() => {}}
  />);
  const panel = () => {
    const element = browser.document.querySelector(".calendar-quick-create");
    assert.ok(element instanceof browser.HTMLElement);
    return element;
  };
  const title = () => {
    const input = panel().querySelector('input[aria-label="일정 제목"]');
    assert.ok(input instanceof browser.HTMLInputElement);
    return input;
  };
  const setter = Object.getOwnPropertyDescriptor(browser.HTMLInputElement.prototype, "value")?.set;
  await act(async () => {
    setter?.call(title(), "레슨 정리");
    title().dispatchEvent(new browser.Event("input", { bubbles: true }));
  });
  assert.equal(panel().style.left, "1128px");
  await resize(820, 240);
  assert.equal(panel().style.left, "508px", "오른쪽 12px를 남긴다");
  assert.equal(panel().style.maxHeight, "216px");
  assert.ok(Number.parseFloat(panel().style.top) <= 228);
  await resize(390, 844);
  assert.equal(panel().getAttribute("aria-modal"), "true");
  assert.equal(panel().style.left, "");
  assert.equal(panel().style.top, "");
  assert.match(panel().querySelector("h2")?.textContent ?? "", /10월 27일.*에 만들기/u);
  assert.equal(title().value, "레슨 정리");
  await resize(1180, 820);
  assert.equal(panel().hasAttribute("aria-modal"), false);
  assert.equal(panel().style.left, "868px");
  assert.equal(title().value, "레슨 정리");
  assert.equal(browser.document.activeElement, title());
  assert.deepEqual([...panel().querySelectorAll('input[type="datetime-local"]')].map((input) => input.getAttribute("value")),
    ["2026-10-27T14:00", "2026-10-27T15:00"]);
});

test("빠른 만들기 시트는 Tab 양방향을 가두고 Esc로 닫으면 연 버튼으로 돌아간다", async (context) => {
  const original = { width: browser.innerWidth, height: browser.innerHeight };
  browser.happyDOM.setViewport({ width: 390, height: 844 });
  context.after(async () => { await act(async () => browser.happyDOM.setViewport(original)); });
  function QuickSheet() {
    const [open, setOpen] = useState(false);
    return <>
      <button type="button" onClick={() => setOpen(true)}>오늘 만들기</button>
      {open ? <CalendarQuickCreate
        selection={{ startStr: "2026-10-27", endStr: "2026-10-28", allDay: true }} anchor={null}
        options={{ buildNoteHref: () => "/notes/new", canCreateEvent: true, canCreateLesson: false, studentId: "student", spaceLabel: "학생" }}
        onCreated={() => {}} onClose={() => setOpen(false)}
      /> : null}
    </>;
  }
  await render(context, <QuickSheet />);
  const opener = button("오늘 만들기");
  await press("오늘 만들기");
  assert.equal(browser.document.activeElement?.getAttribute("aria-label"), "노트 제목");
  const close = button("빠른 만들기 닫기");
  const submit = button("노트 쓰기");
  const tab = async (shiftKey: boolean) => {
    await act(async () => {
      browser.document.activeElement?.dispatchEvent(new browser.KeyboardEvent("keydown", { key: "Tab", shiftKey, bubbles: true, cancelable: true }));
    });
  };
  close.focus();
  await tab(true);
  assert.equal(browser.document.activeElement, submit);
  await tab(false);
  assert.equal(browser.document.activeElement, close);
  opener.focus();
  assert.ok(browser.document.activeElement?.closest('[role="dialog"]'), "배경에 초점을 보낼 수 없다");
  await escape();
  assert.equal(browser.document.querySelector('[role="dialog"]'), null);
  assert.equal(browser.document.activeElement, opener);
});

test("시트에서 저장 중 회전해도 빠른 만들기를 닫지 않고 실패 후 제목을 유지한다", async (context) => {
  const original = { width: browser.innerWidth, height: browser.innerHeight };
  const result = Promise.withResolvers<Awaited<ReturnType<typeof saveEvent>>>();
  saveEvent = async () => result.promise;
  browser.happyDOM.setViewport({ width: 390, height: 844 });
  context.after(async () => {
    await act(async () => {
      result.resolve({ error: "정리" });
      browser.happyDOM.setViewport(original);
    });
    saveEvent = async () => ({});
  });
  let closes = 0;
  await render(context, <CalendarQuickCreate
    selection={{ startStr: "2026-10-27T14:00:00+09:00", endStr: "2026-10-27T15:00:00+09:00", allDay: false }}
    anchor={null} options={{ canCreateEvent: true, canCreateLesson: false, studentId: "student", spaceLabel: "학생" }}
    onCreated={() => {}} onClose={() => { closes += 1; }}
  />);
  const title = browser.document.querySelector('input[aria-label="일정 제목"]');
  assert.ok(title instanceof browser.HTMLInputElement);
  const setter = Object.getOwnPropertyDescriptor(browser.HTMLInputElement.prototype, "value")?.set;
  await act(async () => {
    setter?.call(title, "저녁 연습");
    title.dispatchEvent(new browser.Event("input", { bubbles: true }));
  });
  await press("일정 만들기");
  assert.equal(button("빠른 만들기 닫기").disabled, true);
  await escape();
  await act(async () => browser.happyDOM.setViewport({ width: 820, height: 1180 }));
  await settle();
  await act(async () => {
    browser.document.activeElement?.dispatchEvent(new browser.KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
    result.resolve({ error: "종료를 확인해 주세요." });
  });
  await settle();
  assert.equal(closes, 0);
  assert.equal(browser.document.querySelector('[role="alert"]')?.textContent, "종료를 확인해 주세요.");
  const restored = browser.document.querySelector('input[aria-label="일정 제목"]');
  assert.ok(restored instanceof browser.HTMLInputElement);
  assert.equal(restored.value, "저녁 연습");
  assert.equal(button("일정 만들기").disabled, false);
});

test("calendar quick create works from the keyboard and keeps a typed title on outside clicks", async (context) => {
  const created: UnifiedItem[] = [];
  let closes = 0;
  const submitted: FormData[] = [];
  saveEvent = async (_previous, formData) => {
    submitted.push(formData);
    return { id: "quick-event", event: {
      id: "quick-event", title: String(formData.get("title")), eventType: "PRACTICE",
      startTime: "2026-10-27T00:00:00.000Z", endTime: "2026-10-27T01:00:00.000Z", description: null,
    } };
  };
  context.after(() => { saveEvent = async () => ({}); });
  await render(context, <CalendarQuickCreate
    selection={{ startStr: "2026-10-27", endStr: "2026-10-28", allDay: true }}
    anchor={null}
    options={{ buildNoteHref: (date, title) => `/notes/new?date=${date}&title=${title}`, canCreateEvent: true, canCreateLesson: false, studentId: "student", spaceLabel: "학생" }}
    onCreated={(item) => created.push(item)}
    onClose={() => { closes += 1; }}
  />);
  const dialog = browser.document.querySelector('[role="dialog"]');
  assert.ok(dialog);
  assert.equal(browser.document.activeElement?.getAttribute("aria-label"), "노트 제목", "the title field takes focus first");
  assert.equal(button("노트").getAttribute("aria-checked"), "true", "a day cell starts with a note");
  assert.deepEqual([button("노트").tabIndex, button("일정").tabIndex], [0, -1], "only the chosen kind is a tab stop");
  await act(async () => {
    button("노트").focus();
    button("노트").dispatchEvent(new browser.KeyboardEvent("keydown", { key: "ArrowRight", bubbles: true }));
  });
  assert.equal(button("일정").getAttribute("aria-checked"), "true", "arrow keys move the choice");
  assert.equal(browser.document.activeElement, button("일정"));
  await act(async () => {
    button("일정").dispatchEvent(new browser.KeyboardEvent("keydown", { key: "ArrowRight", bubbles: true }));
  });
  assert.equal(button("노트").getAttribute("aria-checked"), "true", "the choice wraps around");
  await press("일정");
  assert.equal(button("일정").getAttribute("aria-checked"), "true");

  const title = browser.document.querySelector('input[aria-label="일정 제목"]');
  assert.ok(title instanceof browser.HTMLInputElement);
  const setter = Object.getOwnPropertyDescriptor(browser.HTMLInputElement.prototype, "value")?.set;
  await act(async () => {
    setter?.call(title, "리듬 연습");
    title.dispatchEvent(new browser.Event("input", { bubbles: true }));
  });
  await act(async () => {
    browser.document.body.dispatchEvent(new browser.PointerEvent("pointerdown", { bubbles: true }));
  });
  assert.equal(closes, 0, "an outside click does not discard a typed title");

  await act(async () => {
    title.form?.dispatchEvent(new browser.Event("submit", { bubbles: true, cancelable: true }));
  });
  await settle();
  assert.equal(submitted.length, 1);
  assert.equal(submitted[0].get("title"), "리듬 연습");
  assert.equal(submitted[0].get("startTime"), "2026-10-27T09:00");
  assert.equal(submitted[0].get("endTime"), "2026-10-27T10:00");
  assert.deepEqual(created.map((item) => [item.title, item.source.entity]), [["리듬 연습", "CALENDAR_EVENT"]]);
  assert.equal(closes, 1);
});

test("calendar quick create follows a new selection while open and keeps the typed title", async (context) => {
  const options = { buildNoteHref: () => "/notes/new", canCreateEvent: true, canCreateLesson: false, studentId: "student", spaceLabel: "학생" };
  const container = browser.document.createElement("div");
  browser.document.body.append(container);
  const root = createRoot(container as unknown as Element);
  context.after(async () => {
    await act(async () => root.unmount());
    container.remove();
  });
  const view = (startStr: string, endStr: string) => <CalendarQuickCreate
    selection={{ startStr, endStr, allDay: false }} anchor={null} options={options} onCreated={() => {}} onClose={() => {}}
  />;
  await act(async () => root.render(view("2026-10-27T14:00:00+09:00", "2026-10-27T15:00:00+09:00")));
  const title = browser.document.querySelector('input[aria-label="일정 제목"]');
  assert.ok(title instanceof browser.HTMLInputElement);
  const setter = Object.getOwnPropertyDescriptor(browser.HTMLInputElement.prototype, "value")?.set;
  await act(async () => {
    setter?.call(title, "합주");
    title.dispatchEvent(new browser.Event("input", { bubbles: true }));
  });
  await act(async () => root.render(view("2026-10-28T10:00:00+09:00", "2026-10-28T11:30:00+09:00")));
  const times = [...browser.document.querySelectorAll('[role="dialog"] input[type="datetime-local"]')]
    .map((input) => (input as unknown as { value: string }).value);
  assert.deepEqual(times, ["2026-10-28T10:00", "2026-10-28T11:30"], "the form moves with the header");
  assert.match(browser.document.querySelector('[role="dialog"]')?.textContent ?? "", /10월 28일/u);
  assert.equal((browser.document.querySelector('input[aria-label="일정 제목"]') as unknown as { value: string } | null)?.value, "합주");
});

test("calendar quick create closes with Escape and on an outside click while empty", async (context) => {
  let closes = 0;
  await render(context, <CalendarQuickCreate
    selection={{ startStr: "2026-10-27T14:00:00+09:00", endStr: "2026-10-27T15:00:00+09:00", allDay: false }}
    anchor={{ x: 200, y: 200 }}
    options={{ canCreateEvent: false, canCreateLesson: true, studentId: "student", spaceLabel: "학생" }}
    onCreated={() => {}}
    onClose={() => { closes += 1; }}
  />);
  assert.equal(browser.document.querySelector('[role="radiogroup"]'), null, "a single choice needs no switch");
  assert.match(browser.document.querySelector('[role="dialog"]')?.textContent ?? "", /14:00–15:00/u);
  await act(async () => {
    browser.document.querySelector('[role="dialog"]')?.dispatchEvent(new browser.KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
  });
  assert.equal(closes, 1);
  await act(async () => {
    browser.document.body.dispatchEvent(new browser.PointerEvent("pointerdown", { bubbles: true }));
  });
  assert.equal(closes, 2);
});

test("student portal reflects new server records and removals without a full reload", async (context) => {
  browser.history.replaceState({}, "", "/dashboard/student?section=today");
  // 홈 "오늘 할 것"은 기다리는 제출을 두지 않는다(캔버스 Simplify1216 ④). 서버 항목 반영은 최근 노트 줄로 본다.
  const item: UnifiedItem = { id: "before", type: "NOTE", title: "믹스셋", date: new Date(), metadata: {},
    space: { studentId: "student", label: "학생" }, source: { kind: "PORTAL", entity: "PRIVATE_NOTE", label: "포탈" } };
  const portal = (items: UnifiedItem[]) => <StudentPortalClient
    initialLocation={resolvePortalLocation("student", { section: "today" })}
    announcements={[]} unifiedItems={items} curriculumModules={[]} assignments={[]}
    studentId="student" displayName="학생" spaceLabel="학생" externalCalendarConnection={{ connected: false }} referenceTime={new Date()}
  />;
  const assignmentLink = (id: string) => browser.document.querySelector(`a[href="/dashboard/notes/${id}?returnTo=%2Fdashboard%2Fstudent%3Fsection%3Dtoday"]`);
  const root = await render(context, portal([item]));
  assert.ok(assignmentLink("before"));
  await act(async () => root.render(portal([{ ...item, id: "after" }])));
  assert.ok(assignmentLink("after"));
  assert.equal(assignmentLink("before"), null);
  await act(async () => root.render(portal([])));
  assert.equal(assignmentLink("after"), null);
});

test("event save protects every dismissal path while pending and keeps input after an error", async (context) => {
  const pending = Promise.withResolvers<Awaited<ReturnType<typeof saveEvent>>>();
  saveEvent = async () => pending.promise;
  context.after(() => { pending.resolve({ error: "정리" }); saveEvent = async () => ({}); });
  function EventHarness() {
    const [open, setOpen] = useState(true);
    return <EventFormDialog open={open} onOpenChange={setOpen} defaultStart="2026-10-02T15:00" />;
  }
  await render(context, <EventHarness />);
  await fill("event-title", "리듬 연습");
  await press("저장");
  assert.equal(button("닫기").disabled, true);
  assert.equal(button("취소").disabled, true);
  await escape();
  await act(async () => browser.document.body.dispatchEvent(new browser.PointerEvent("pointerdown", { bubbles: true, pointerType: "mouse" })));
  assert.ok(browser.document.querySelector('[role="dialog"]'));
  await act(async () => pending.resolve({ error: "종료 시간을 확인해 주세요." }));
  await settle();
  assert.equal(browser.document.querySelector('[role="alert"]')?.textContent, "종료 시간을 확인해 주세요.");
  assert.equal((browser.document.getElementById("event-title") as unknown as HTMLInputElement).value, "리듬 연습");
  assert.equal(button("닫기").disabled, false);
  await escape();
  assert.equal(browser.document.querySelector('[role="dialog"]'), null);
});

test("own calendar event edit keeps input on failure and delete confirms before removing", async (context) => {
  const item: UnifiedItem = {
    id: "event-1", type: "EVENT", subType: "PRACTICE", title: "리듬 연습", description: "기존 메모",
    date: new Date("2026-10-09T01:00:00.000Z"), endDate: new Date("2026-10-09T02:00:00.000Z"), metadata: {},
    space: { studentId: "student", label: "학생" }, source: { kind: "PORTAL", entity: "CALENDAR_EVENT", label: "포탈" },
  };
  const updates: UnifiedItem[] = [];
  const removals: UnifiedItem[] = [];
  const busy: boolean[] = [];
  const submitted: FormData[] = [];
  editEvent = async (_previous, data) => { submitted.push(data); return { error: "종료 시간은 시작 시간 이후여야 합니다." }; };
  removeEvent = async () => { throw new Error("offline"); };
  context.after(() => { editEvent = async () => ({}); removeEvent = async () => {}; });
  await render(context, <CalendarEventActions item={item} onUpdated={(next) => updates.push(next)} onDeleted={(removed) => removals.push(removed)} onBusyChange={(value) => busy.push(value)} />);

  await press("일정 수정");
  assert.equal((browser.document.getElementById("event-edit-event-1-title") as unknown as HTMLInputElement).value, "리듬 연습");
  assert.equal((browser.document.getElementById("event-edit-event-1-start") as unknown as HTMLInputElement).value, "2026-10-09T10:00");
  await fill("event-edit-event-1-title", "리듬 연습 2");
  await press("저장");
  assert.equal(browser.document.querySelector('[role="alert"]')?.textContent, "종료 시간은 시작 시간 이후여야 합니다.");
  assert.equal((browser.document.getElementById("event-edit-event-1-title") as unknown as HTMLInputElement).value, "리듬 연습 2");
  assert.equal(submitted[0]?.get("eventId"), "event-1");
  assert.equal(submitted[0]?.get("title"), "리듬 연습 2");
  assert.deepEqual(
    ["title", "eventType", "startTime", "endTime", "description"].map((field) => submitted[0]?.get(`opened.${field}`)),
    ["리듬 연습", "PRACTICE", "2026-10-09T10:00", "2026-10-09T11:00", "기존 메모"],
    "the form sends the values it opened with so the server saves only edited fields",
  );
  assert.equal(updates.length, 0);
  assert.ok(busy.includes(true), "save locks the surrounding panel");
  // 취소하고 다시 열면 새로 연 폼에는 지난 저장 오류가 없다.
  await press("취소");
  await press("일정 수정");
  assert.equal(browser.document.querySelector('[role="alert"]'), null, "reopened edit form starts without the old error");
  await fill("event-edit-event-1-title", "리듬 연습 2");

  editEvent = async (_previous, data) => ({ id: "event-1", event: {
    id: "event-1", title: String(data.get("title")), eventType: "PRACTICE",
    startTime: "2026-10-09T01:00:00.000Z", endTime: "2026-10-09T02:00:00.000Z", description: "기존 메모",
  } });
  await press("저장");
  assert.equal(updates[0]?.title, "리듬 연습 2");
  assert.equal(browser.document.querySelector('[role="status"]')?.textContent, "일정을 저장했습니다.");
  assert.equal(busy.at(-1), false);

  await press("일정 삭제");
  assert.equal(browser.document.activeElement?.textContent, "취소", "irreversible delete starts on cancel");
  await press("삭제");
  assert.match(browser.document.querySelector('[role="alert"]')?.textContent ?? "", /삭제하지 못했습니다/u);
  assert.equal(removals.length, 0);
  await press("취소");
  await press("일정 삭제");
  assert.equal(browser.document.querySelector('[role="alert"]'), null, "reopened delete confirm starts without the old error");
  removeEvent = async () => {};
  await press("삭제");
  assert.deepEqual(removals.map((removed) => removed.id), ["event-1"]);
});

test("admin sees only delete on a student's calendar event and deletes it for that student", async (context) => {
  const item: UnifiedItem = {
    id: "event-9", type: "EVENT", subType: "NOTE", title: "합주", date: new Date("2026-11-18T05:00:00.000Z"), metadata: {},
    space: { studentId: "student-7", label: "김학생" }, source: { kind: "PORTAL", entity: "CALENDAR_EVENT", label: "포탈" },
  };
  const removals: UnifiedItem[] = [];
  const calls: unknown[][] = [];
  removeEvent = async (...args) => { calls.push(args); };
  context.after(() => { removeEvent = async () => {}; });
  await render(context, <CalendarEventActions item={item} onUpdated={() => undefined} onDeleted={(removed) => removals.push(removed)} studentOwner={{ id: "student-7", name: "김학생" }} />);
  assert.equal([...browser.document.querySelectorAll("button")].some((node) => node.textContent === "일정 수정"), false, "admin cannot edit a student's event");
  await press("일정 삭제");
  assert.equal(
    browser.document.querySelector('[role="group"] p')?.textContent?.trim(),
    "김학생의 이 일정을 삭제할까요? 연결된 캘린더에서도 지워지고 복구할 수 없습니다.",
  );
  assert.equal(browser.document.activeElement?.textContent, "취소");
  await press("삭제");
  assert.deepEqual(calls, [["event-9", "student-7"]]);
  assert.deepEqual(removals.map((removed) => removed.id), ["event-9"]);
});

test("track metadata cannot overwrite newer typing and track save locks custom controls and dismissal", async (context) => {
  const metadata = Promise.withResolvers<Awaited<ReturnType<typeof fetchMetadata>>>();
  const pending = Promise.withResolvers<Awaited<ReturnType<typeof saveTrack>>>();
  fetchMetadata = async () => metadata.promise;
  saveTrack = async () => pending.promise;
  context.after(() => { metadata.resolve({}); pending.resolve({ id: "cleanup", createdAt: new Date(), linkUrl: null, values: {} }); fetchMetadata = async () => ({}); });
  function TrackHarness() {
    const [open, setOpen] = useState(true);
    return <AddTrackDialog open={open} onOpenChange={setOpen} onSuccess={() => {}} columns={[
      { id: "link", name: "링크", columnType: "link", options: null },
      { id: "title", name: "트랙명", columnType: "text", options: null },
      { id: "rating", name: "평가", columnType: "rating", options: null },
      { id: "key", name: "키", columnType: "camelot_key", options: null },
    ]} />;
  }
  await render(context, <TrackHarness />);
  await fill("digging-link", "https://example.test/track");
  await fill("digging-column-title", "직접 입력한 트랙명");
  await act(async () => metadata.resolve({ title: "늦게 도착한 제목" }));
  assert.equal((browser.document.getElementById("digging-column-title") as unknown as HTMLInputElement).value, "직접 입력한 트랙명");
  await press("추가");
  assert.equal(button("5점").disabled, true);
  assert.equal(button("키").disabled, true);
  assert.equal(button("닫기").disabled, true);
  await escape();
  assert.ok(browser.document.querySelector('[role="dialog"]'));
  await act(async () => pending.reject(new Error("offline")));
  await settle();
  assert.ok(browser.document.querySelector('[role="alert"]'));
  assert.equal((browser.document.getElementById("digging-column-title") as unknown as HTMLInputElement).value, "직접 입력한 트랙명");
  assert.equal(button("닫기").disabled, false);
});

test("Escape inside the open Camelot picker closes only the picker, then the next Escape closes the track dialog", async (context) => {
  const closes: boolean[] = [];
  function TrackHarness() {
    const [open, setOpen] = useState(true);
    return <AddTrackDialog open={open} onOpenChange={(next) => { closes.push(next); setOpen(next); }} onSuccess={() => {}} columns={[
      { id: "title", name: "트랙명", columnType: "text", options: null },
      { id: "key", name: "키", columnType: "camelot_key", options: null },
    ]} />;
  }
  await render(context, <TrackHarness />);
  const pressEscapeFromFocus = async () => {
    const target = browser.document.activeElement;
    assert.ok(target);
    await act(async () => {
      target.dispatchEvent(new browser.KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true }));
    });
    await settle();
  };
  const picker = () => browser.document.querySelector('[role="group"][aria-label="키 고르기"]');

  await press("키");
  assert.ok(picker(), "picker opens inside the dialog");
  const keyChoice = button("8A");
  await act(async () => keyChoice.focus());
  await pressEscapeFromFocus();
  assert.equal(picker(), null, "Escape closes the picker");
  assert.ok(browser.document.querySelector('[role="dialog"]'), "the dialog stays open");
  assert.deepEqual(closes, []);
  assert.equal(browser.document.activeElement, button("키"), "focus returns to the picker trigger");

  await pressEscapeFromFocus();
  assert.deepEqual(closes, [false], "with the picker closed, Escape dismisses the dialog");
});

test("Escape while the Camelot picker is open but focus stayed elsewhere in the dialog closes only the picker (Safari·Firefox click does not focus the trigger)", async (context) => {
  const closes: boolean[] = [];
  function TrackHarness() {
    const [open, setOpen] = useState(true);
    return <AddTrackDialog open={open} onOpenChange={(next) => { closes.push(next); setOpen(next); }} onSuccess={() => {}} columns={[
      { id: "title", name: "트랙명", columnType: "text", options: null },
      { id: "key", name: "키", columnType: "camelot_key", options: null },
    ]} />;
  }
  await render(context, <TrackHarness />);
  const picker = () => browser.document.querySelector('[role="group"][aria-label="키 고르기"]');
  await press("키");
  assert.ok(picker());
  const otherField = browser.document.querySelector('[role="dialog"] input');
  assert.ok(otherField instanceof browser.HTMLInputElement);
  await act(async () => otherField.focus());
  assert.equal(browser.document.activeElement, otherField, "focus is outside the picker");
  await act(async () => {
    otherField.dispatchEvent(new browser.KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true }));
  });
  await settle();
  assert.equal(picker(), null, "Escape closes the picker");
  assert.deepEqual(closes, [], "the dialog stays open");
  assert.equal(browser.document.activeElement, otherField, "focus stays where it was");

  await act(async () => {
    otherField.dispatchEvent(new browser.KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true }));
  });
  await settle();
  assert.deepEqual(closes, [false], "with the picker closed, Escape dismisses the dialog");
});

test("Escape while the Camelot picker is open and focus fell to the page body closes only the picker, not the dialog", async (context) => {
  const closes: boolean[] = [];
  function TrackHarness() {
    const [open, setOpen] = useState(true);
    return <AddTrackDialog open={open} onOpenChange={(next) => { closes.push(next); setOpen(next); }} onSuccess={() => {}} columns={[
      { id: "title", name: "트랙명", columnType: "text", options: null },
      { id: "key", name: "키", columnType: "camelot_key", options: null },
    ]} />;
  }
  await render(context, <TrackHarness />);
  const picker = () => browser.document.querySelector('[role="group"][aria-label="키 고르기"]');
  await press("키");
  assert.ok(picker());
  // 초점을 가진 요소가 사라지거나 blur되면 초점은 body로 빠진다. 이때도 열린 키판이 Esc를 먼저 받는다.
  await act(async () => (browser.document.activeElement as unknown as HTMLElement | null)?.blur());
  assert.equal(browser.document.activeElement, browser.document.body, "focus is on the page body");
  const escapeFromBody = async () => {
    await act(async () => {
      browser.document.body.dispatchEvent(new browser.KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true }));
    });
    await settle();
  };
  await escapeFromBody();
  assert.equal(picker(), null, "Escape closes the picker");
  assert.deepEqual(closes, [], "the dialog stays open");

  await escapeFromBody();
  assert.deepEqual(closes, [false], "with the picker closed, Escape dismisses the dialog");
});

test("digging table key picker floats on the viewport so the scroll box does not clip it, and the scroll box contains its absolute children", async (context) => {
  await render(context, <DiggingBoard
    initialColumns={[
      { id: "title", name: "트랙명", columnType: "text", options: null, isDefault: true, sortOrder: 0 },
      { id: "key", name: "키", columnType: "camelot_key", options: null, isDefault: false, sortOrder: 1 },
    ]}
    initialTracks={[{ id: "track-1", linkUrl: null, createdAt: new Date("2026-10-09T01:00:00.000Z"), values: { title: "Intro", key: "" } }]}
  />);
  const scrollBox = browser.document.querySelector("table")?.parentElement;
  assert.ok(scrollBox);
  assert.ok(scrollBox.classList.contains("overflow-x-auto"));
  assert.ok(scrollBox.classList.contains("relative"), "sr-only text in the header cannot widen the page");
  const trigger = browser.document.querySelector('table button[aria-label="키"]');
  assert.ok(trigger instanceof browser.HTMLButtonElement);
  await act(async () => trigger.click());
  const panel = browser.document.querySelector('table [role="group"][aria-label="키 고르기"]');
  assert.ok(panel instanceof browser.HTMLElement);
  assert.ok(panel.classList.contains("fixed"), "the table picker is positioned on the viewport");
  assert.equal(panel.classList.contains("absolute"), false);
  assert.match(panel.style.top, /px$/u);
  assert.match(panel.style.left, /px$/u);
  await act(async () => {
    browser.document.body.dispatchEvent(new browser.KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
  });
  assert.equal(browser.document.querySelector('[role="group"][aria-label="키 고르기"]'), null, "Escape from outside closes it");
});

test("digging key cell sends the value picked while an earlier save is still pending, even when it equals the last saved one", async (context) => {
  const saves: unknown[] = [];
  const first = Promise.withResolvers<void>();
  saveTrackValue = async (_trackId, _columnId, value) => {
    saves.push(value);
    if (saves.length === 1) await first.promise;
  };
  context.after(() => { first.resolve(); saveTrackValue = async () => {}; });
  await render(context, <DiggingBoard
    initialColumns={[
      { id: "title", name: "트랙명", columnType: "text", options: null, isDefault: true, sortOrder: 0 },
      { id: "key", name: "키", columnType: "camelot_key", options: null, isDefault: false, sortOrder: 1 },
    ]}
    initialTracks={[{ id: "track-1", linkUrl: null, createdAt: new Date("2026-10-09T01:00:00.000Z"), values: { title: "Intro", key: "8A" } }]}
  />);
  const trigger = () => {
    const element = browser.document.querySelector('table button[aria-label="키"]');
    assert.ok(element instanceof browser.HTMLButtonElement);
    return element;
  };
  const pick = async (key: string) => {
    await act(async () => trigger().click());
    const choice = [...browser.document.querySelectorAll('table [role="group"][aria-label="키 고르기"] button')].find((item) => item.textContent === key);
    assert.ok(choice instanceof browser.HTMLButtonElement, `${key} 버튼`);
    await act(async () => choice.click());
    await settle();
  };

  await pick("9A");
  assert.deepEqual(saves, ["9A"]);
  // 9A 저장 응답 전에 원래 값 8A로 되돌린다. 서버에는 9A가 들어가므로 8A도 보내야 한다.
  await pick("8A");
  await act(async () => first.resolve());
  await settle();
  assert.deepEqual(saves, ["9A", "8A"], "되돌린 값도 저장한다");
  assert.match(trigger().textContent ?? "", /8A/u);
});

test("digging board saves only changed cells, clears numbers and ratings without coercing to zero", async (context) => {
  const saves: [string, string, unknown][] = [];
  saveTrackValue = async (trackId, columnId, value) => { saves.push([trackId, columnId, value]); };
  context.after(() => { saveTrackValue = async () => {}; });
  await render(context, <DiggingBoard
    initialColumns={[
      { id: "title", name: "트랙명", columnType: "text", options: null, isDefault: true, sortOrder: 0 },
      { id: "bpm", name: "BPM", columnType: "number", options: null, isDefault: false, sortOrder: 1 },
      { id: "rating", name: "별점", columnType: "rating", options: null, isDefault: true, sortOrder: 2 },
    ]}
    initialTracks={[{ id: "track-1", linkUrl: null, createdAt: new Date("2026-10-09T01:00:00.000Z"), values: { title: "Intro", bpm: 124, rating: 3 } }]}
  />);
  const desktopInput = (label: string) => {
    const input = browser.document.querySelector(`table input[aria-label="${label}"]`);
    assert.ok(input instanceof browser.HTMLInputElement);
    return input;
  };
  const blur = async (input: ReturnType<typeof desktopInput>) => act(async () => {
    input.dispatchEvent(new browser.FocusEvent("focusout", { bubbles: true }));
    input.dispatchEvent(new browser.FocusEvent("blur"));
  });

  await blur(desktopInput("트랙명"));
  await settle();
  assert.deepEqual(saves, [], "focus leaving an unchanged cell does not save");

  const setter = Object.getOwnPropertyDescriptor(browser.HTMLInputElement.prototype, "value")?.set;
  assert.ok(setter);
  const bpm = desktopInput("BPM");
  await act(async () => {
    setter.call(bpm, "");
    bpm.dispatchEvent(new browser.Event("input", { bubbles: true }));
  });
  const cardBpm = browser.document.querySelector('article input[aria-label="BPM"]');
  assert.ok(cardBpm instanceof browser.HTMLInputElement);
  assert.equal(cardBpm.value, "", "저장 전 입력도 회전한 카드에서 같은 값이다");
  await blur(bpm);
  await settle();
  assert.deepEqual(saves.at(-1), ["track-1", "bpm", ""], "clearing a number stores empty, not 0");

  const ratingGroup = browser.document.querySelector('table [role="radiogroup"][aria-label="별점"]');
  assert.ok(ratingGroup);
  const selectedStar = [...ratingGroup.querySelectorAll("button")].find((star) => star.getAttribute("aria-checked") === "true");
  assert.ok(selectedStar);
  await act(async () => selectedStar.click());
  await settle();
  assert.deepEqual(saves.at(-1), ["track-1", "rating", ""], "pressing the selected star clears the rating");
  const cardStars = browser.document.querySelectorAll('article [role="radio"]');
  assert.equal(cardStars.length, 5);
  assert.ok([...cardStars].every((star) => star.classList.contains("w-11") && star.getAttribute("aria-checked") === "false"));
  assert.ok(browser.document.querySelector("table")?.parentElement?.classList.contains("@min-[860px]:fine-hover:block"));
  await act(async () => (cardStars[4] as unknown as HTMLButtonElement).click());
  await settle();
  assert.equal(ratingGroup.querySelector('[aria-checked="true"]')?.getAttribute("aria-label"), "5점 (다시 누르면 지우기)");
  assert.deepEqual(saves.at(-1), ["track-1", "rating", 5]);
  saveTrackValue = async () => { throw new Error("저장 거부"); };
  await act(async () => (cardStars[0] as unknown as HTMLButtonElement).click());
  await settle();
  for (const view of ["article", "table"]) {
    assert.match(browser.document.querySelector(`${view} [role="alert"]`)?.textContent ?? "", /별점을 저장하지 못했습니다/u);
    assert.match(browser.document.querySelector(`${view} [aria-checked="true"]`)?.getAttribute("aria-label") ?? "", /^5점/u);
  }
});

test("digging board opens the inline add row from its link prompt and the read-only board has no edit controls", async (context) => {
  const columns = [
    { id: "title", name: "트랙명", columnType: "text" as const, options: null, isDefault: true, sortOrder: 0 },
    { id: "rating", name: "별점", columnType: "rating" as const, options: null, isDefault: true, sortOrder: 1 },
    { id: "link", name: "링크", columnType: "link" as const, options: null, isDefault: true, sortOrder: 2 },
  ];
  const tracks = [{ id: "track-1", linkUrl: null, createdAt: new Date("2026-10-09T01:00:00.000Z"), values: { title: "Intro", rating: 3 } }];
  const root = await render(context, <DiggingBoard initialColumns={columns} initialTracks={tracks} />);
  assert.equal(browser.document.querySelector('table input[aria-label="링크"]'), null, "the add row starts as a single prompt");
  await press("링크를 붙여넣어 트랙 추가");
  const link = browser.document.querySelector('table input[aria-label="링크"]');
  assert.ok(link instanceof browser.HTMLInputElement);
  assert.equal(browser.document.activeElement, link, "the link cell takes focus");
  assert.ok(button("디깅 트랙 추가"));
  await act(async () => { link.dispatchEvent(new browser.KeyboardEvent("keydown", { key: "Escape", bubbles: true })); });
  assert.equal(browser.document.querySelector('table input[aria-label="링크"]'), null);
  assert.equal(browser.document.activeElement, button("링크를 붙여넣어 트랙 추가"), "Escape returns to the prompt");

  await act(async () => root.render(<DiggingBoard key="readonly" initialColumns={columns} initialTracks={tracks} readonly />));
  assert.equal(browser.document.querySelectorAll("table input, table textarea, table select").length, 0);
  assert.equal([...browser.document.querySelectorAll("button")].some((element) => {
    const name = element.getAttribute("aria-label") ?? element.textContent ?? "";
    return name === "링크를 붙여넣어 트랙 추가" || /트랙 삭제$/u.test(name);
  }), false);
  assert.ok(browser.document.querySelector('table [role="img"][aria-label="별점 3점"]'), "read-only stars read as one rating");
  assert.match(browser.document.querySelector("table tbody")?.textContent ?? "", /2026년 10월 9일 \(.\) · 1곡/u);
});

test("digging board add row: Enter right after pasting a link fills title·artist first, blank Enter adds nothing, Korean composition Enter does not submit", async (context) => {
  const saved: Parameters<typeof saveTrack>[0][] = [];
  saveTrack = async (input) => { saved.push(input); return { id: `t-${saved.length}`, createdAt: new Date(), linkUrl: input.linkUrl ?? null, values: input.values }; };
  fetchMetadata = async () => ({ title: "Midnight Drive", artist: "Lane 8" });
  context.after(() => { fetchMetadata = async () => ({}); saveTrack = async (input) => ({ id: "track", createdAt: new Date(), linkUrl: input.linkUrl ?? null, values: input.values }); });
  const columns = [
    { id: "title", name: "트랙명", columnType: "text" as const, options: null, isDefault: true, sortOrder: 0 },
    { id: "artist", name: "아티스트", columnType: "text" as const, options: null, isDefault: true, sortOrder: 1 },
    { id: "link", name: "링크", columnType: "link" as const, options: null, isDefault: true, sortOrder: 2 },
  ];
  await render(context, <DiggingBoard initialColumns={columns} initialTracks={[]} />);
  assert.ok(button("첫 트랙 추가"));
  assert.equal(browser.document.querySelector('input[type="search"]'), null);
  assert.equal(browser.document.getElementById("digging-date-from"), null);
  await press("링크를 붙여넣어 트랙 추가");
  const link = () => browser.document.querySelector('table input[aria-label="링크"]') as unknown as HTMLInputElement;
  const keydown = async (target: HTMLElement, init: { key: string; isComposing?: boolean }) => {
    await act(async () => { target.dispatchEvent(new browser.KeyboardEvent("keydown", { bubbles: true, cancelable: true, ...init }) as unknown as Event); });
    await settle();
  };

  await keydown(link(), { key: "Enter" });
  assert.equal(saved.length, 0, "blank Enter adds nothing");
  assert.match(browser.document.body.textContent ?? "", /링크를 붙여 넣거나 칸을 하나 이상 채워 주세요/u);

  const setter = Object.getOwnPropertyDescriptor(browser.HTMLInputElement.prototype, "value")?.set;
  await act(async () => { setter?.call(link(), "https://soundcloud.com/lane8/midnight-drive"); link().dispatchEvent(new browser.Event("input", { bubbles: true }) as unknown as Event); });
  await keydown(link(), { key: "Enter", isComposing: true });
  assert.equal(saved.length, 0, "Enter while composing Korean does not submit");

  await keydown(link(), { key: "Enter" });
  assert.equal(saved.length, 1);
  assert.deepEqual(saved[0].values, { title: "Midnight Drive", artist: "Lane 8", link: "https://soundcloud.com/lane8/midnight-drive" });
  assert.doesNotMatch(browser.document.body.textContent ?? "", /칸을 하나 이상 채워 주세요/u);
  const searches = browser.document.querySelectorAll('input[type="search"]');
  assert.equal(searches.length, 1, "트랙을 추가하면 검색 입력 한 벌만 나타난다");
  await fill("digging-date-from", "2099-01-01");
  await act(async () => {
    setter?.call(searches[0], "없는 제목");
    searches[0]!.dispatchEvent(new browser.Event("input", { bubbles: true }));
  });
  await press("필터 초기화");
  assert.ok(browser.document.activeElement === searches[0], "초기화한 뒤 검색 칸으로 돌아간다");
  assert.equal((searches[0] as unknown as HTMLInputElement).value, "");
  assert.equal((browser.document.getElementById("digging-date-from") as unknown as HTMLInputElement).value, "");
});

test("이전 초안 보관함은 실시간 편집으로 옮겨 간 문서 종류의 기기 초안만 보이고, 지금 폼이 쓰는 댓글 초안은 옛 초안으로 보이지 않는다", async (context) => {
  browser.localStorage.clear();
  context.after(() => browser.localStorage.clear());
  browser.localStorage.setItem(
    createDocumentDraftKey("note", "student-archive", "note-1"),
    serializeFormDraft({ title: "옛 노트 초안", contentHtml: "<p>옛 노트 본문</p>" }),
  );
  browser.localStorage.setItem(
    createDocumentDraftKey("community-comment", "student-archive", "post-1"),
    serializeFormDraft({ content: "지금 쓰는 댓글" }),
  );
  await render(context, <LegacyDraftArchive actorId="student-archive" serverDrafts={[]} />);
  await settle();
  const text = browser.document.body.textContent ?? "";
  assert.match(text, /계정 메뉴의 ‘이 기기의 초안’/u);
  assert.match(text, /옛 노트 초안/u, "실시간 편집으로 옮겨 간 노트의 기기 초안은 보관함에 보인다");
  assert.doesNotMatch(text, /지금 쓰는 댓글/u, "댓글 폼이 지금 되살리는 초안은 보관함에 보이지 않는다");
});

test("curriculum rolls back failed optimistic completion and allows a successful retry", async (context) => {
  const pending = Promise.withResolvers<void>();
  toggleModule = async () => pending.promise;
  context.after(() => { pending.resolve(); toggleModule = async () => {}; });
  await render(context, <CurriculumView initialModules={[{ id: "module", weekNum: 1, title: "비트 매칭", description: null, isCompleted: false }]} />);
  assert.equal(button("완료 표시: 비트 매칭").getAttribute("aria-pressed"), "false");
  await press("완료 표시: 비트 매칭");
  assert.equal(browser.document.querySelector('[role="progressbar"]')?.getAttribute("aria-valuenow"), "100");
  assert.equal(button("완료 취소: 비트 매칭").disabled, true);
  await act(async () => pending.reject(new Error("offline")));
  await settle();
  assert.equal(browser.document.querySelector('[role="progressbar"]')?.getAttribute("aria-valuenow"), "0");
  assert.equal(button("완료 표시: 비트 매칭").getAttribute("aria-pressed"), "false");
  assert.ok(browser.document.querySelector('[role="alert"]'));
  toggleModule = async () => {};
  await press("완료 표시: 비트 매칭");
  assert.equal(button("완료 취소: 비트 매칭").getAttribute("aria-pressed"), "true");
  assert.equal(browser.document.querySelector('[role="alert"]'), null);
});

test("editor command popup stays in its dialog and Escape closes only the popup", async (context) => {
  const ready = { editor: null as Editor | null };
  function EditorBody() {
    const host = useRef<HTMLDivElement>(null);
    const [editor, setEditor] = useState<Editor | null>(null);
    useEffect(() => {
      const value = new TiptapEditor({ element: host.current!, extensions: [StarterKit], content: "<p></p>", injectCSS: false });
      ready.editor = value;
      setEditor(value);
      return () => value.destroy();
    }, []);
    return <><div ref={host} />{editor && <BlockCommandMenu editor={editor} />}</>;
  }
  function Harness() {
    const [open, setOpen] = useState(true);
    return <SlidePanel open={open} onOpenChange={setOpen} title="작성"><EditorBody /></SlidePanel>;
  }
  await render(context, <Harness />);
  assert.ok(ready.editor);
  const editor = ready.editor;
  const panel = browser.document.querySelector('[role="dialog"]');
  assert.ok(panel);
  // DOM tests supply geometry; actual clipping and hit testing are checked in the browser.
  context.mock.method(panel, "getBoundingClientRect", () => new browser.DOMRect(360, 0, 640, 768));
  context.mock.method(editor.view, "coordsAtPos", () => ({ left: 420, right: 420, top: 160, bottom: 180 }));
  await act(async () => { editor.view.dom.focus(); editor.commands.insertContent("/"); });
  const menu = browser.document.querySelector('[role="listbox"]');
  assert.ok(menu);
  assert.ok(panel.contains(menu));
  assert.equal(editor.view.dom.getAttribute("aria-controls"), menu.id);
  await act(async () => {
    editor.view.dom.dispatchEvent(new browser.KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true }) as unknown as Event);
  });
  assert.equal(browser.document.querySelector('[role="listbox"]'), null);
  assert.ok(browser.document.querySelector('[role="dialog"]'));
  assert.equal(editor.view.dom.getAttribute("aria-controls"), null);
  await act(async () => { editor.view.dispatch(editor.state.tr); });
  assert.equal(browser.document.querySelector('[role="listbox"]'), null, "a selection refresh must not reopen the dismissed command menu");
  await act(async () => { editor.commands.insertContent("h"); });
  assert.ok(browser.document.querySelector('[role="listbox"]'), "typing a new query opens the command menu again");
  await act(async () => {
    editor.view.dom.dispatchEvent(new browser.KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true }) as unknown as Event);
  });
  await escape();
  assert.equal(browser.document.querySelector('[role="dialog"]'), null);
});

test("편집기 / 메뉴는 한글 조합 중인 키 입력을 입력기에 넘기고 조합이 끝난 뒤의 키에만 반응한다", async (context) => {
  const ready = { editor: null as Editor | null };
  function EditorBody() {
    const host = useRef<HTMLDivElement>(null);
    const [editor, setEditor] = useState<Editor | null>(null);
    useEffect(() => {
      const value = new TiptapEditor({ element: host.current!, extensions: [StarterKit], content: "<p></p>", injectCSS: false });
      ready.editor = value;
      setEditor(value);
      return () => value.destroy();
    }, []);
    return <><div ref={host} />{editor && <BlockCommandMenu editor={editor} />}</>;
  }
  function Harness() {
    const [open, setOpen] = useState(true);
    return <SlidePanel open={open} onOpenChange={setOpen} title="작성"><EditorBody /></SlidePanel>;
  }
  await render(context, <Harness />);
  assert.ok(ready.editor);
  const editor = ready.editor;
  const panel = browser.document.querySelector('[role="dialog"]');
  assert.ok(panel);
  // DOM tests supply geometry; the real input method order is checked in the browser.
  context.mock.method(panel, "getBoundingClientRect", () => new browser.DOMRect(360, 0, 640, 768));
  context.mock.method(editor.view, "coordsAtPos", () => ({ left: 420, right: 420, top: 160, bottom: 180 }));
  await act(async () => { editor.view.dom.focus(); editor.commands.insertContent("/제목"); });
  const activeRow = () => [...browser.document.querySelectorAll('[role="listbox"] [role="option"]')]
    .findIndex((option) => option.getAttribute("aria-selected") === "true");
  const key = async (name: string, isComposing: boolean) => {
    const event = new browser.KeyboardEvent("keydown", { key: name, bubbles: true, cancelable: true, isComposing });
    await act(async () => { editor.view.dom.dispatchEvent(event as unknown as Event); });
    return event.defaultPrevented;
  };
  const composition = (type: "compositionstart" | "compositionend") =>
    act(async () => { editor.view.dom.dispatchEvent(new browser.Event(type, { bubbles: true }) as unknown as Event); });
  assert.equal(activeRow(), 0);

  // macOS Chrome은 조합 중 Enter를 keydown(조합 중) → 확정 → keydown 순서로 두 번 보낸다.
  // 첫 keydown에 블록을 넣으면 확정되는 글자가 그 블록에 한 번 더 들어가고, 둘째 keydown이 줄을 하나 더 만든다.
  await composition("compositionstart");
  assert.equal(await key("ArrowDown", true), false);
  assert.equal(activeRow(), 0, "조합 중 화살표는 줄을 옮기지 않는다");
  assert.equal(await key("Escape", true), false);
  assert.ok(browser.document.querySelector('[role="listbox"]'), "조합 중 Esc는 메뉴를 닫지 않는다");
  assert.ok(browser.document.querySelector('[role="dialog"]'), "메뉴가 열린 동안 조합 중 Esc가 바깥 패널을 닫지 않는다");
  assert.equal(await key("Enter", true), false);
  assert.ok(browser.document.querySelector('[role="listbox"]'), "조합 중 Enter는 블록을 넣지 않는다");
  assert.equal(editor.getText(), "/제목");
  await composition("compositionend");

  assert.equal(await key("ArrowDown", false), true);
  assert.equal(activeRow(), 1);
  assert.equal(await key("ArrowUp", false), true);
  assert.equal(activeRow(), 0);
  assert.equal(await key("Enter", false), true);
  assert.equal(browser.document.querySelector('[role="listbox"]'), null);
  const blocks = editor.getJSON().content ?? [];
  // 제목 뒤 빈 문단은 StarterKit의 TrailingNode가 문서 끝에 두는 것이다.
  assert.deepEqual(blocks.map((node) => node.type), ["heading", "paragraph"], "조합이 끝난 뒤의 Enter 한 번이 맨 위 블록을 넣는다");
  assert.equal(blocks[0]?.attrs?.level, 1);
  assert.equal(editor.state.doc.textContent, "", "확정된 검색어가 넣은 블록에 남지 않는다");
});

test("media source and queued or repeated feedback seeks use the HTML media contract", async (context) => {
  const url = "https://www.youtube.com/watch?v=aqz-KE-bpKQ";
  const root = await render(context, <VideoPlayer url={url} seekRequest={{ seconds: 90 }} />);
  const video = browser.document.querySelector("video");
  assert.ok(video);
  assert.equal(video.src, url);
  assert.equal(video.controls, true);
  assert.equal(video.currentTime, 0, "seek waits until metadata is ready");
  await act(async () => { video.dispatchEvent(new browser.Event("loadedmetadata")); });
  assert.equal(video.currentTime, 90);
  video.currentTime = 105;
  await act(async () => { root.render(<VideoPlayer url={url} seekRequest={{ seconds: 90 }} />); });
  assert.equal(video.currentTime, 90, "the same timestamp can be requested again");
  await act(async () => { video.dispatchEvent(new browser.Event("error")); });
  assert.match(browser.document.querySelector('[role="alert"]')?.textContent ?? "", /원본 링크/);
  assert.equal(browser.document.querySelector('a[target="_blank"]')?.getAttribute("href"), url);
});

test("media players expose the playback position only while ready and release the reader", async (context) => {
  const readers: (null | (() => Promise<number | null>))[] = [];
  const track = (reader: (() => Promise<number | null>) | null) => { readers.push(reader); };
  const url = "https://www.youtube.com/watch?v=aqz-KE-bpKQ";
  const root = await render(context, <VideoPlayer url={url} onPositionReaderChange={track} />);
  const reader = readers.at(-1);
  assert.ok(reader);
  assert.equal(await reader(), null, "metadata 전에는 위치를 추정하지 않는다");
  const video = browser.document.querySelector("video");
  assert.ok(video);
  await act(async () => { video.dispatchEvent(new browser.Event("loadedmetadata")); });
  video.currentTime = 2715.4;
  assert.equal(await reader(), 2715.4);
  await act(async () => root.render(<div />));
  assert.equal(readers.at(-1), null, "unmount 뒤에는 오래된 player를 읽지 않는다");
});

test("SoundCloud queues seconds as widget milliseconds and releases its listeners", async (context) => {
  const listeners = new Map<string, () => void>();
  const seeks: number[] = [];
  let plays = 0;
  let pauses = 0;
  let widgetFrame: HTMLIFrameElement;
  const widget = { bind: (event: string, callback: () => void) => listeners.set(event, callback), unbind: (event: string) => {
    assert.ok(widgetFrame.isConnected, "SDK teardown must run before the iframe is detached");
    listeners.delete(event);
  }, seekTo: (value: number) => seeks.push(value), play: () => { plays++; }, pause: () => { pauses++; },
  getPosition: (callback: (milliseconds: number) => void) => callback(125_500) };
  Object.defineProperty(browser, "SC", { configurable: true, value: { Widget: Object.assign((frame: HTMLIFrameElement) => { widgetFrame = frame; return widget; }, { Events: { READY: "ready", ERROR: "error" } }) } });
  context.after(() => Reflect.deleteProperty(browser, "SC"));
  const url = "https://soundcloud.com/artist/mix";
  let positionReader: (() => Promise<number | null>) | null = null;
  const trackReader = (reader: (() => Promise<number | null>) | null) => { positionReader = reader; };
  const root = await render(context, <VideoPlayer url={url} seekRequest={{ seconds: 90 }} onPositionReaderChange={trackReader} />);
  const iframe = browser.document.querySelector("iframe");
  assert.ok(iframe);
  assert.equal(new URL(iframe.src).searchParams.get("url"), url);
  assert.deepEqual(seeks, []);
  const ready = listeners.get("ready");
  assert.ok(ready);
  assert.equal(await positionReader!(), null, "widget READY 전에는 위치를 읽지 않는다");
  await act(async () => ready());
  assert.deepEqual(seeks, [90000]);
  assert.equal(await positionReader!(), 125.5, "widget milliseconds를 초로 바꾼다");
  await act(async () => root.render(<VideoPlayer url={url} seekRequest={{ seconds: 90 }} onPositionReaderChange={trackReader} />));
  assert.deepEqual(seeks, [90000, 90000]);
  assert.equal(plays, 2);
  await act(async () => root.render(<div />));
  assert.equal(listeners.size, 0);
  assert.equal(pauses, 1);
  await act(async () => ready());
  assert.equal(seeks.length, 2);
});

test("과제의 재생 실패는 지원되는 원본 시점만 열고 재시도 후 실제 READY에서만 내장 재생을 되살린다", async (context) => {
  const listeners = new Map<string, () => void>();
  const seeks: number[] = [];
  const widget = {
    bind: (event: string, callback: () => void) => listeners.set(event, callback),
    unbind: (event: string) => listeners.delete(event),
    seekTo: (at: number) => seeks.push(at),
    play() {}, pause() {},
  };
  Object.defineProperty(browser, "SC", { configurable: true, value: { Widget: Object.assign(() => widget, { Events: { READY: "ready", ERROR: "error" } }) } });
  const opened: string[] = [];
  const originalOpen = browser.open;
  browser.open = (url) => { opened.push(String(url)); return null; };
  context.after(() => { Reflect.deleteProperty(browser, "SC"); browser.open = originalOpen; });
  const detail = (url: string) => (
    <AssignmentDetailClient
      assignmentId="test-player" actorId="student-player" mediaUrl={url} textHtml={null} savedAt={new Date()}
      analysis={null} task={null} feedbackList={[{ id: "fb", content: "이 부분", timeMarker: 75, createdAt: null }]}
      isAdmin={false} title="피드백 시점" submittedLabel="제출" submittedLabelShort="제출"
      breadcrumb={{ href: "/dashboard/student", label: "과제" }} returnTo="/dashboard/student"
    />
  );
  const root = await render(context, detail("https://soundcloud.com/artist/track"));
  const clock = () => browser.document.querySelector('button[aria-label*="위치"]') as unknown as HTMLButtonElement;
  await act(async () => { listeners.get("error")!(); });
  assert.match(browser.document.querySelector('[role="alert"]')?.textContent ?? "", /재생할 수 없습니다/u);
  assert.ok(clock().getAttribute("aria-label")?.includes("SoundCloud에서 열기"));
  await act(async () => { clock().click(); });
  assert.deepEqual(opened, ["https://soundcloud.com/artist/track#t=1:15"]);
  await press("플레이어 다시 불러오기");
  assert.ok(clock().getAttribute("aria-label")?.includes("SoundCloud에서 열기"));
  await act(async () => { listeners.get("ready")!(); });
  assert.ok(clock().getAttribute("aria-label")?.includes("위치로 이동"));
  await act(async () => { clock().click(); });
  assert.deepEqual(seeks, [75_000]);
  await act(async () => root.render(detail("https://example.test/audio")));
  const video = browser.document.querySelector("video")!;
  await act(async () => { video.dispatchEvent(new browser.Event("error")); });
  assert.equal(clock().disabled, true);
  assert.match(browser.document.body.textContent ?? "", /지금은 시점으로 이동할 수 없습니다/u);
  await act(async () => { clock().click(); });
  assert.equal(opened.length, 1);
});

test("준비 전에 멈춘 플레이어는 준비가 끝나도 예약된 재생을 시작하지 않는다", async (context) => {
  let controller: PlaybackController | null = null;
  const trackController = (next: PlaybackController | null) => { controller = next; };
  const playing: boolean[] = [];
  const trackPlaying = (next: boolean) => { playing.push(next); };
  const mediaUrl = "https://www.youtube.com/watch?v=aqz-KE-bpKQ";
  const root = await render(context, <VideoPlayer url={mediaUrl} onControllerChange={trackController} onPlayingChange={trackPlaying} />);
  const video = browser.document.querySelector("video");
  assert.ok(video);
  await act(async () => { controller!.seek(30); controller!.pause(); });
  await act(async () => { video.dispatchEvent(new browser.Event("loadedmetadata")); });
  assert.equal(video.currentTime, 30, "옮길 위치는 그대로 적용한다");
  assert.equal(playing.at(-1), false, "멈춘 뒤에는 metadata가 와도 재생하지 않는다");
  await act(async () => { controller!.seek(45); });
  assert.equal(playing.at(-1), true, "준비된 뒤의 위치 이동은 그 위치부터 재생한다");
  await act(async () => root.render(<div />));

  const listeners = new Map<string, () => void>();
  const seeks: number[] = [];
  let plays = 0;
  const widget = { bind: (event: string, callback: () => void) => listeners.set(event, callback), unbind: (event: string) => { listeners.delete(event); },
    seekTo: (value: number) => seeks.push(value), play: () => { plays++; }, pause: () => {}, getPosition: () => {}, getDuration: () => {} };
  Object.defineProperty(browser, "SC", { configurable: true, value: { Widget: Object.assign(() => widget, { Events: { READY: "ready", ERROR: "error" } }) } });
  context.after(() => Reflect.deleteProperty(browser, "SC"));
  await act(async () => root.render(<VideoPlayer url="https://soundcloud.com/artist/mix" onControllerChange={trackController} />));
  const ready = listeners.get("ready");
  assert.ok(ready);
  await act(async () => { controller!.seek(30); controller!.pause(); });
  await act(async () => ready());
  assert.deepEqual(seeks, [30000]);
  assert.equal(plays, 0, "멈춘 뒤에는 widget READY가 와도 재생하지 않는다");
});

test("feedback failure keeps the time and text; only a confirmed save clears them", async (context) => {
  let refreshes = 0;
  const operationIds: unknown[] = [];
  saveFeedback = async (_id, _previous, data) => { operationIds.push(data.get("operationId")); return { error: "내용을 확인해 주세요." }; };
  context.after(() => { saveFeedback = async () => ({}); });
  const screen = () => <TimelineFeedback assignmentId="assignment" actorId="admin-1" feedbackList={[]} isAdmin onRefresh={() => { refreshes++; }} />;
  const root = await render(context, screen());
  await fill(feedbackField("timeMarker").id, "01:30");
  await fill(feedbackField("content").id, "전환 지점에서 저음을 천천히 교환해 주세요.");
  await press("추가");
  assert.equal(feedbackField("timeMarker").value, "01:30");
  assert.match(feedbackField("content").value, /저음을/);
  assert.equal(refreshes, 0);
  assert.ok(operationIds[0]);
  await act(async () => root.render(<div />));
  await act(async () => root.render(screen()));
  await settle();
  saveFeedback = async (_id, _previous, data) => { operationIds.push(data.get("operationId")); throw new Error("response lost"); };
  await press("추가");
  saveFeedback = async (_id, _previous, data) => { operationIds.push(data.get("operationId")); return { success: true }; };
  await press("추가");
  assert.deepEqual(operationIds, [operationIds[0], operationIds[0], operationIds[0]], "실패·remount 후 재시도는 같은 제출이다");
  assert.equal(feedbackField("content").value, "");
  assert.equal(refreshes, 1);
  await fill(feedbackField("timeMarker").id, "01:30");
  await fill(feedbackField("content").id, "전환 지점에서 저음을 천천히 교환해 주세요.");
  await press("추가");
  assert.notEqual(operationIds[3], operationIds[0], "성공 뒤 의도적인 새 피드백은 새 제출이다");
});

test("feedback time can be filled from the current playback position", async (context) => {
  let position: number | null = null;
  await render(context, <TimelineFeedback assignmentId="position" actorId="admin-1" feedbackList={[]} isAdmin readPlaybackPosition={async () => position} />);
  await press("현재 위치");
  assert.match(browser.document.querySelector('[role="alert"]')?.textContent ?? "", /재생 위치를 읽지 못했습니다/u);
  assert.equal(inputValue("timeMarker"), "");
  position = 2715.9;
  await press("현재 위치");
  assert.equal(inputValue("timeMarker"), "45:15", "초 단위 내림으로 MM:SS를 채운다");
  assert.equal(browser.document.activeElement, feedbackField("content"), "이어서 피드백 내용을 입력한다");
  assert.equal(browser.document.querySelector('[role="alert"]'), null);
});

test("과제 믹스를 들으며 시점만 찍어 두고, 나중에 고른 시점으로 피드백을 쓰면 그 시점이 목록에서 빠진다", async (context) => {
  browser.localStorage.clear();
  let position: number | null = 83.7;
  const seeks: number[] = [];
  saveFeedback = async () => ({ success: true });
  context.after(() => { saveFeedback = async () => ({}); });
  const screen = () => (
    <TimelineFeedback
      assignmentId="marks"
      actorId="admin-1"
      feedbackList={[]}
      isAdmin
      onSeek={(seconds) => { seeks.push(seconds); }}
      readPlaybackPosition={async () => position}
    />
  );
  const root = await render(context, screen());
  await press("시점 찍어 두기");
  position = 30;
  // 입력 칸에 있어도 Option+M으로 찍는다.
  await act(async () => {
    feedbackField("content").dispatchEvent(
      new browser.KeyboardEvent("keydown", { code: "KeyM", key: "µ", altKey: true, bubbles: true }),
    );
  });
  await settle();
  await press("시점 찍어 두기");
  const chips = () => [...browser.document.querySelectorAll('ul[aria-label="찍어 둔 시점"] li button:first-child')].map((element) => element.textContent);
  assert.deepEqual(chips(), ["00:30", "01:23"], "같은 시점은 한 번만, 시간순으로 남는다");
  assert.equal(inputValue("timeMarker"), "", "찍어 두기는 작성 중인 시점을 바꾸지 않는다");

  // 다시 열어도 이 기기에 남아 있다.
  await act(async () => root.render(<div />));
  await act(async () => root.render(screen()));
  await settle();
  assert.deepEqual(chips(), ["00:30", "01:23"]);

  await press("01:23 시점으로 피드백 쓰기");
  assert.equal(inputValue("timeMarker"), "01:23");
  assert.deepEqual(seeks, [83], "고른 시점부터 다시 들을 수 있다");
  assert.equal(browser.document.activeElement, feedbackField("content"));
  await fill(feedbackField("content").id, "여기서 하이를 너무 빨리 열었어요.");
  await press("추가");
  assert.deepEqual(chips(), ["00:30"], "쓴 시점은 목록에서 빠진다");
  await press("00:30 찍어 둔 시점 지우기");
  assert.equal(browser.document.querySelector('ul[aria-label="찍어 둔 시점"]'), null);
});

test("post readers: a student opening someone else's post records a read, the admin sees who read it", async (context) => {
  postReadCalls.length = 0;
  const post = {
    id: "read-post", authorId: "student-2", title: "연습실", contentHtml: "<p>본문</p>",
    category: "general", boardType: "GENERAL" as const, isPinned: false, mediaUrl: null,
    mediaObjectId: null, createdAt: new Date(), updatedAt: new Date(), deletedAt: null,
    restoreLocked: false, version: 1, authorName: "학생2",
  };
  const root = await render(context, <PostDetailClient postId={post.id} post={post} initialCommentList={[]} currentUserId="student-1" isAdmin={false} returnTo="/community" />);
  await settle();
  assert.deepEqual(postReadCalls, ["read-post"]);
  assert.equal(browser.document.querySelector('[aria-controls="post-readers"]'), null, "학생에게는 읽음 표시가 없다");

  await act(async () => root.render(<div />));
  await act(async () => root.render(<PostDetailClient postId={post.id} post={post} initialCommentList={[]} currentUserId="student-2" isAdmin={false} returnTo="/community" />));
  await settle();
  assert.deepEqual(postReadCalls, ["read-post"], "글쓴이가 연 것은 남기지 않는다");

  const summary = {
    readers: [{ id: "student-1", name: "학생1", firstReadAt: new Date("2026-10-26T05:58:00Z") }],
    unread: [{ id: "student-3", name: "학생3", pushOff: false }],
    canRemind: false,
    lastRemindedAt: null,
  };
  await act(async () => root.render(<div />));
  await act(async () => root.render(<PostDetailClient postId={post.id} post={post} initialCommentList={[]} currentUserId="admin-1" isAdmin readSummary={summary} returnTo="/community" />));
  await settle();
  assert.deepEqual(postReadCalls, ["read-post"], "관리자가 연 것은 남기지 않는다");
  const toggle = browser.document.querySelector('[aria-controls="post-readers"]') as InstanceType<typeof browser.HTMLButtonElement> | null;
  assert.ok(toggle);
  assert.equal(toggle.textContent?.replace(/\s+/gu, " ").trim(), "읽음 1/2");
  assert.equal(toggle.getAttribute("aria-expanded"), "false");
  assert.equal(browser.document.getElementById("post-readers"), null);
  await act(async () => toggle.click());
  assert.equal(toggle.getAttribute("aria-expanded"), "true");
  const panel = browser.document.getElementById("post-readers");
  assert.match(panel?.textContent ?? "", /학생1.*10\.26 14:58/u);
  assert.match(panel?.textContent ?? "", /아직 안 읽음\s*1\s*학생3/u);
});

test("post readers: an announcement shows push-off students and reminds unread students once per 10 minutes", async (context) => {
  remindCalls.length = 0;
  const post = {
    id: "remind-post", authorId: "admin-1", title: "11월 레슨 일정", contentHtml: "<p>본문</p>",
    category: "", boardType: "ANNOUNCEMENT" as const, isPinned: false, mediaUrl: null,
    mediaObjectId: null, createdAt: new Date(), updatedAt: new Date(), deletedAt: null,
    restoreLocked: false, version: 1, authorName: "Stann",
  };
  const summary = {
    readers: [{ id: "student-1", name: "학생1", firstReadAt: new Date("2026-11-23T09:31:00Z") }],
    unread: [{ id: "student-2", name: "학생2", pushOff: true }, { id: "student-3", name: "학생3", pushOff: false }],
    canRemind: true,
    lastRemindedAt: null,
  };
  await render(context, <PostDetailClient postId={post.id} post={post} initialCommentList={[]} currentUserId="admin-1" isAdmin readSummary={summary} returnTo="/community" />);
  await settle();
  const toggle = browser.document.querySelector('[aria-controls="post-readers"]') as InstanceType<typeof browser.HTMLButtonElement> | null;
  await act(async () => toggle?.click());
  const panel = () => browser.document.getElementById("post-readers");
  assert.match(panel()?.textContent ?? "", /학생2\s*알림 꺼짐,\s*학생3/u);
  const remind = [...panel()!.querySelectorAll("button")].find((button) => button.textContent?.includes("다시 알리기"));
  assert.equal(remind?.textContent?.trim(), "안 읽은 2명에게 다시 알리기");
  await act(async () => remind!.click());
  await settle();
  assert.deepEqual(remindCalls, ["remind-post"]);
  assert.match(panel()?.textContent ?? "", /다시 알림 보냄 · \d{2}:\d{2} — 10분 뒤 다시 보낼 수 있습니다/u);
  assert.equal([...panel()!.querySelectorAll("button")].some((button) => button.textContent?.includes("다시 알리기")), false, "10분 동안은 다시 누를 수 없다");
});

test("student home notices: confirm hides the card, an opened push shows 확인됨 and clears ?notice=", async (context) => {
  noticeReadCalls.length = 0;
  const notices = [
    { id: "notice-new", body: "내일 레슨은 30분 늦게 7시 30분에 시작해요.", createdAt: new Date("2026-11-23T09:30:00Z") },
    { id: "notice-old", body: "B룸 공사로 A룸에서 해요.", createdAt: new Date("2026-11-18T01:00:00Z") },
  ];
  browser.history.replaceState(null, "", "/dashboard/student?section=today&notice=notice-old");
  await render(context, <PushNoticeCards notices={notices} openedNoticeId="notice-old" />);
  await settle();
  const cards = () => [...browser.document.querySelectorAll('section[aria-label="Stann의 알림"]')];
  assert.equal(cards().length, 2);
  assert.match(cards()[0]?.textContent ?? "", /Stann의 알림 · 11\.23 18:30/u);
  assert.match(cards()[1]?.textContent ?? "", /확인됨/u);
  assert.equal(browser.location.search, "?section=today", "주소의 notice만 지운다");
  assert.deepEqual(noticeReadCalls, ["notice-old"]);

  const confirm = cards()[0]?.querySelector("button");
  assert.equal(confirm?.textContent?.startsWith("확인"), true);
  await act(async () => confirm!.click());
  assert.deepEqual(noticeReadCalls, ["notice-old", "notice-new"]);
  assert.equal(cards().length, 1, "확인한 카드는 바로 사라진다");
});

test("community comment failure and remount preserve the author's draft", async (context) => {
  browser.localStorage.clear();
  const operationIds: unknown[] = [];
  saveComment = async (_id, _previous, data) => { operationIds.push(data.get("operationId")); return { error: "댓글을 저장하지 못했습니다." }; };
  context.after(() => { saveComment = async () => ({}); });
  const post = {
    id: "draft-post", authorId: "student-1", title: "레슨 이야기", contentHtml: "<p>본문</p>",
    category: "general", boardType: "GENERAL" as const, isPinned: false, mediaUrl: null,
    mediaObjectId: null, createdAt: new Date(), updatedAt: new Date(), deletedAt: null,
    restoreLocked: false, version: 1, authorName: "학생",
  };
  const screen = (actorId: string) => <PostDetailClient postId={post.id} post={post} initialCommentList={[]} currentUserId={actorId} isAdmin={false} returnTo="/community" />;
  const root = await render(context, screen("student-1"));
  await fill("content", "이 부분을 다음 레슨에서 다시 연습하고 싶어요.");
  await press("등록");
  assert.equal(inputValue("content"), "이 부분을 다음 레슨에서 다시 연습하고 싶어요.");
  await act(async () => root.render(<div />));
  await act(async () => root.render(screen("student-2")));
  await settle();
  assert.equal(inputValue("content"), "");
  await act(async () => root.render(<div />));
  await act(async () => root.render(screen("student-1")));
  await settle();
  assert.match(inputValue("content"), /다음 레슨/);
  saveComment = async (_id, _previous, data) => { operationIds.push(data.get("operationId")); throw new Error("offline"); };
  await press("등록");
  assert.match(inputValue("content"), /다음 레슨/);
  assert.match(browser.document.querySelector('[role="alert"]')?.textContent ?? "", /저장 결과/);
  saveComment = async (_id, _previous, data) => { operationIds.push(data.get("operationId")); return { success: true, commentId: "confirmed-comment" }; };
  await press("등록");
  assert.ok(operationIds[0]);
  assert.deepEqual(operationIds, [operationIds[0], operationIds[0], operationIds[0]]);
  assert.equal(inputValue("content"), "");
  await act(async () => root.render(<div />));
  await act(async () => root.render(screen("student-1")));
  await settle();
  assert.equal(inputValue("content"), "");
  await fill("content", "이 부분을 다음 레슨에서 다시 연습하고 싶어요.");
  await press("등록");
  assert.notEqual(operationIds[3], operationIds[0]);
});

test("feedback draft survives leaving the assignment before submitting", async (context) => {
  browser.localStorage.clear();
  const screen = (actorId = "admin-1", assignmentId = "feedback-draft-assignment") => <TimelineFeedback assignmentId={assignmentId} actorId={actorId} feedbackList={[]} isAdmin />;
  const root = await render(context, screen());
  await fill(feedbackField("timeMarker").id, "01:30");
  await fill(feedbackField("content").id, "다음 전환에서는 저음을 천천히 바꿔주세요.");
  await act(async () => root.render(<div />));
  await act(async () => root.render(screen("admin-2")));
  await settle();
  assert.equal(inputValue("content"), "");
  await act(async () => root.render(screen("admin-1", "other-assignment")));
  await settle();
  assert.equal(inputValue("content"), "");
  await act(async () => root.render(screen()));
  await settle();
  assert.equal(feedbackField("timeMarker").value, "01:30");
  assert.match(feedbackField("content").value, /저음을/);
  saveFeedback = async () => ({ success: true });
  context.after(() => { saveFeedback = async () => ({}); });
  await press("추가");
  await act(async () => root.render(<div />));
  await act(async () => root.render(screen()));
  await settle();
  assert.equal(inputValue("content"), "");
  assert.equal(inputValue("timeMarker"), "");
});

test("게시물 삭제는 응답 유실 재시도와 복원 후 새 삭제 의도를 구분한다", async (context) => {
  browser.localStorage.clear();
  const deletePost = async () => {
    await press("게시물 삭제");
    await press("휴지통 이동 확인");
  };
  const requests: Parameters<typeof trashPost>[] = [];
  trashPost = async (...args) => { requests.push(args); throw new Error("response lost"); };
  context.after(() => { trashPost = async () => ({ success: true }); });
  const post = {
    id: "delete-retry-post", authorId: "student-1", title: "레슨 이야기", contentHtml: "<p>본문</p>",
    category: "general", boardType: "GENERAL" as const, isPinned: false, mediaUrl: null,
    mediaObjectId: null, createdAt: new Date(), updatedAt: new Date(), deletedAt: null,
    restoreLocked: false, version: 1, authorName: "학생",
  };
  const screen = (version: number, deletedAt: Date | null = null) => <PostDetailClient postId={post.id} post={{ ...post, version, deletedAt }} initialCommentList={[]} currentUserId="student-1" isAdmin={false} returnTo="/community" />;
  const root = await render(context, screen(1));
  await deletePost();
  assert.match(browser.document.querySelector('[role="alert"]')?.textContent ?? "", /휴지통으로 이동하지 못했습니다/u);
  await deletePost();
  assert.equal(requests[0][1], requests[1][1]);
  await act(async () => root.render(screen(2, new Date())));
  await act(async () => root.render(screen(3)));
  await deletePost();
  assert.notEqual(requests[1][1], requests[2][1]);
  assert.deepEqual(requests.map((args) => args[2]), [1, 1, 3]);

  // 서버가 돌려준 충돌 안내는 production에서도 그대로 보여 준다.
  trashPost = async () => ({ success: false, error: "다른 화면에서 이 게시물이 먼저 변경되었습니다. 현재 초안은 유지됩니다." });
  await deletePost();
  assert.match(browser.document.querySelector('[role="alert"]')?.textContent ?? "", /먼저 변경되었습니다/u);
});

test("답글을 쓰는 사이 원 댓글이 지워지면 입력을 그 자리에 남기고, 쓴 글을 새 댓글 입력으로 옮기거나 버린다", async (context) => {
  browser.localStorage.clear();
  saveComment = async () => ({ error: "원 댓글이 삭제되어 답글을 달 수 없습니다. 댓글 목록을 새로 확인해 주세요.", replyRootMissing: true });
  context.after(() => { saveComment = async () => ({}); });
  const post = {
    id: "orphan-post", authorId: "student-1", title: "연습실 같이 쓰실 분", contentHtml: "<p>본문</p>",
    category: "general", boardType: "GENERAL" as const, isPinned: false, mediaUrl: null,
    mediaObjectId: null, createdAt: new Date(), updatedAt: new Date(), deletedAt: null,
    restoreLocked: false, version: 1, authorName: "학생",
  };
  const at = (minute: number) => new Date(Date.UTC(2026, 10, 20, 6, minute));
  const row = (id: string, authorId: string, authorName: string, text: string, minute: number) => (
    { id, postId: post.id, authorId, contentHtml: `<p>${text}</p>`, createdAt: at(minute), updatedAt: null, timeMarkerSeconds: null, timeMarkerEndSeconds: null, parentId: null, authorName, authorRole: "student" }
  );
  const first = row("o-root", "student-2", "이학생", "저 갈게요", 1);
  const second = row("o-other", "student-3", "박학생", "녹음은요?", 2);
  const third = row("o-third", "student-3", "박학생", "몇 시예요?", 3);
  const detail = (list: (typeof first)[]) => (
    <PostDetailClient postId={post.id} post={post} initialCommentList={list} currentUserId="student-1" isAdmin={false} returnTo="/community" />
  );
  const root = await render(context, detail([first, second, third]));
  const replyInput = () => {
    const input = browser.document.querySelector('form input[name="content"]:not([placeholder="댓글을 입력하세요..."])');
    return input instanceof browser.HTMLInputElement ? input : null;
  };
  const mainInput = () => {
    const input = browser.document.querySelector('input[placeholder="댓글을 입력하세요..."]');
    assert.ok(input instanceof browser.HTMLInputElement);
    return input;
  };
  const alertText = () => browser.document.querySelector('[role="alert"]')?.textContent ?? "";

  // 등록했는데 원 댓글이 이미 지워졌으면, 입력은 그대로 두고 등록 대신 버리기·새 댓글로 남기기를 둔다.
  await press("이학생 댓글에 답글");
  await fill(replyInput()!.id, "저도 갈게요");
  const refreshesBefore = routerRefreshes;
  await press("등록");
  assert.equal(alertText(), "원 댓글이 삭제되어 답글을 달 수 없습니다. 쓴 글은 새 댓글로 남길 수 있습니다.");
  assert.equal(routerRefreshes, refreshesBefore + 1, "댓글 목록을 다시 받는다");
  assert.equal(replyInput()!.value, "저도 갈게요");
  assert.equal([...browser.document.querySelectorAll("button")].some((element) => element.textContent === "등록" && element.closest("form") === replyInput()!.form), false);

  // 새 목록에서 원 댓글이 사라져도 입력은 원래 자리("삭제된 댓글입니다" 아래)에 남는다.
  await act(async () => root.render(detail([second, third])));
  await settle();
  const items = [...browser.document.querySelectorAll('section[aria-labelledby="comments-title"] > ol > li')];
  assert.match(items[0]?.textContent ?? "", /삭제된 댓글입니다/u, "지워진 원 댓글 자리는 작성 순서 그대로");
  assert.equal(replyInput()!.value, "저도 갈게요", "쓴 글은 그대로다");
  assert.equal(browser.document.querySelector(`label[for="${replyInput()!.id}"]`)?.textContent, "삭제된 댓글에 쓰던 답글");

  await press("새 댓글로 남기기");
  assert.equal(replyInput(), null, "답글 입력은 닫힌다");
  assert.equal(mainInput().value, "저도 갈게요", "쓴 글이 아래 댓글 입력으로 옮겨진다");
  assert.equal(browser.document.activeElement, mainInput(), "초점도 댓글 입력으로 간다");
  assert.doesNotMatch(browser.document.body.textContent ?? "", /삭제된 댓글입니다/u, "답글이 없던 지워진 자리는 닫으면 사라진다");

  // 목록에서 원 댓글이 사라진 것을 먼저 알게 된 경우. 댓글 입력에 쓰던 글이 있으면 한 칸 띄워 뒤에 붙인다.
  await press("박학생 댓글에 답글");
  await fill(replyInput()!.id, "녹음 공유해요");
  const typing = replyInput()!;
  typing.focus();
  await act(async () => root.render(detail([third])));
  await settle();
  // DOM 노드끼리 assert.equal로 견주면 실패할 때 차이를 그리느라 멈추므로 같은 노드인지만 본다.
  assert.ok(replyInput() === typing, "쓰던 입력을 다시 만들지 않는다(초점·한글 조합이 끊기지 않는다)");
  assert.ok(browser.document.activeElement === typing, "쓰던 입력의 초점이 그대로다");
  assert.equal(alertText(), "원 댓글이 삭제되어 답글을 달 수 없습니다. 쓴 글은 새 댓글로 남길 수 있습니다.");
  await press("새 댓글로 남기기");
  assert.equal(mainInput().value, "저도 갈게요 녹음 공유해요");

  // 버리면 답글 초안도 지우고, 연 버튼이 사라졌으니 댓글 제목으로 초점이 간다.
  await press("박학생 댓글에 답글");
  await fill(replyInput()!.id, "지울 글");
  await act(async () => root.render(detail([])));
  await settle();
  await press("버리기");
  assert.equal(replyInput(), null);
  assert.equal(browser.document.activeElement?.id, "comments-title");
  await act(async () => root.render(detail([third])));
  await settle();
  await press("박학생 댓글에 답글");
  assert.equal(replyInput()!.value, "", "버린 답글은 초안에도 남지 않는다");
});

test("failed comment deletion keeps the conversation and unfinished reply visible", async (context) => {
  browser.localStorage.clear();
  removeComment = async () => { throw new Error("offline"); };
  context.after(() => { removeComment = async () => ({ success: true }); });
  const post = {
    id: "delete-post", authorId: "student-1", title: "레슨 이야기", contentHtml: "<p>본문</p>",
    category: "general", boardType: "GENERAL" as const, isPinned: false, mediaUrl: null,
    mediaObjectId: null, createdAt: new Date(), updatedAt: new Date(), deletedAt: null,
    restoreLocked: false, version: 1, authorName: "학생",
  };
  const comment = { id: "comment-1", postId: post.id, authorId: "student-1", contentHtml: "<p>기존 대화</p>", createdAt: new Date(), updatedAt: null, timeMarkerSeconds: null, timeMarkerEndSeconds: null, parentId: null, authorName: "학생", authorRole: "student" };
  await render(context, <PostDetailClient postId={post.id} post={post} initialCommentList={[comment]} currentUserId="student-1" isAdmin={false} returnTo="/community" />);
  await fill("content", "아직 작성 중인 답글");
  await press("학생 댓글 삭제");
  assert.equal(browser.document.activeElement?.textContent, "취소", "확인은 취소에서 시작한다");
  await press("댓글 삭제 확인");
  assert.match(browser.document.querySelector('[role="alert"]')?.textContent ?? "", /댓글을 삭제하지 못했습니다/);
  assert.equal(browser.document.activeElement?.getAttribute("aria-label"), "학생 댓글 삭제", "실패 뒤 확인을 연 버튼으로 돌아간다");
  assert.match(browser.document.body.textContent, /기존 대화/);
  assert.equal(inputValue("content"), "아직 작성 중인 답글");

  // 화면을 열어 둔 사이 게시물이 휴지통으로 갔으면 서버가 돌려준 이유를 보인다. 지금 화면은 action의 revalidatePath가
  // 같은 응답에 담아 보내므로 client가 따로 다시 받지 않는다(두 번 그리지 않는다).
  const refreshesBefore = routerRefreshes;
  removeComment = async () => ({ error: "휴지통으로 옮겨진 게시물의 댓글은 삭제할 수 없습니다." });
  await press("학생 댓글 삭제");
  await press("댓글 삭제 확인");
  assert.match(browser.document.querySelector('[role="alert"]')?.textContent ?? "", /휴지통으로 옮겨진 게시물/u);
  assert.equal(routerRefreshes, refreshesBefore);
  assert.equal(inputValue("content"), "아직 작성 중인 답글");
});

test("댓글 답글은 원 댓글 묶음 아래 한 입력에서 쓰고, 지워진 원 댓글 자리 아래 답글은 남되 새 답글은 받지 않는다", async (context) => {
  browser.localStorage.clear();
  const submissions: { postId: string; parentId: unknown; content: unknown }[] = [];
  saveComment = async (postId, _previous, data) => {
    submissions.push({ postId, parentId: data.get("parentId"), content: data.get("content") });
    return { success: true, commentId: "reply-new" };
  };
  context.after(() => { saveComment = async () => ({}); });
  const post = {
    id: "reply-post", authorId: "student-1", title: "연습실 같이 쓰실 분", contentHtml: "<p>본문</p>",
    category: "general", boardType: "GENERAL" as const, isPinned: false, mediaUrl: null,
    mediaObjectId: null, createdAt: new Date(), updatedAt: new Date(), deletedAt: null,
    restoreLocked: false, version: 1, authorName: "학생",
  };
  const at = (minute: number) => new Date(Date.UTC(2026, 9, 26, 6, minute));
  const row = (id: string, authorId: string, authorName: string, text: string, minute: number, parentId: string | null) => (
    { id, postId: post.id, authorId, contentHtml: `<p>${text}</p>`, createdAt: at(minute), updatedAt: null, timeMarkerSeconds: null, timeMarkerEndSeconds: null, parentId, authorName, authorRole: authorName === "Stann" ? "admin" : "student" }
  );
  const comments = [
    row("c-root", "student-2", "이학생", "저 갈게요", 1, null),
    row("c-gone-reply", "student-3", "박학생", "헤드폰 챙길게요", 2, "c-gone"),
    row("c-reply", "student-1", "학생", "좋아요", 3, "c-root"),
    row("c-other", "student-3", "박학생", "녹음은요?", 4, null),
  ];
  const detail = (list: typeof comments) => (
    <PostDetailClient postId={post.id} post={post} initialCommentList={list} currentUserId="student-1" isAdmin={false} returnTo="/community" />
  );
  const root = await render(context, detail(comments));
  const section = browser.document.querySelector('section[aria-labelledby="comments-title"]');
  assert.ok(section);
  assert.match(section.querySelector("h2")?.textContent ?? "", /댓글\s*4/u, "답글을 포함해 보이는 글 수");
  const groups = [...section.querySelectorAll(":scope > ol > li")];
  assert.deepEqual(
    groups.map((group) => group.textContent?.includes("삭제된 댓글입니다") ? "deleted" : group.querySelector("p span")?.textContent),
    ["이학생", "deleted", "박학생"],
    "지워진 원 댓글 묶음은 첫 답글 시각 자리에 놓인다",
  );
  const replies = section.querySelector('ol[aria-label="이학생 댓글의 답글"]');
  assert.match(replies?.textContent ?? "", /좋아요/u, "답글은 원 댓글 아래 묶음에 들어간다");
  const deletedGroup = groups[1]!;
  assert.match(deletedGroup.textContent ?? "", /헤드폰 챙길게요/u, "원 댓글이 지워져도 답글은 남는다");
  assert.equal([...deletedGroup.querySelectorAll("button")].filter((element) => element.textContent === "답글").length, 0, "지워진 묶음에는 새 답글을 달 수 없다");

  const replyInput = () => {
    const input = browser.document.querySelector('input[placeholder="답글을 입력하세요..."]');
    return input instanceof browser.HTMLInputElement ? input : null;
  };
  assert.equal(replyInput(), null, "답글 입력은 누르기 전에는 없다");
  await press("이학생 댓글에 답글");
  assert.equal(button("이학생 댓글에 답글").getAttribute("aria-expanded"), "true");
  assert.ok(replyInput());
  assert.equal(replyInput()!.value, "");
  assert.equal(browser.document.activeElement, replyInput(), "열면 답글 입력으로 초점이 간다");
  assert.equal(browser.document.querySelector(`label[for="${replyInput()!.id}"]`)?.textContent, "이학생 댓글에 답글");
  await press("학생 답글에 답글");
  assert.equal(replyInput()!.value, "@학생 ", "답글의 답글은 같은 묶음 입력에 @이름이 들어간다");
  assert.equal(browser.document.querySelectorAll('input[placeholder="답글을 입력하세요..."]').length, 1, "답글 입력은 하나만 열린다");
  assert.equal(button("등록").disabled, true, "미리 넣은 @이름만으로는 등록하지 않는다");
  await press("이학생 댓글에 답글");
  assert.equal(replyInput()!.value, "", "원 댓글의 답글로 바꾸면 앞서 넣은 @이름만 있던 입력을 비운다");
  await press("학생 답글에 답글");
  assert.equal(replyInput()!.value, "@학생 ");

  await fill(replyInput()!.id, "@학생 순서 바꿔도 될까요?");
  await act(async () => {
    replyInput()!.dispatchEvent(new browser.KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
  });
  await settle();
  assert.equal(replyInput(), null, "Esc로 닫는다");
  assert.equal(browser.document.activeElement?.getAttribute("aria-label"), "학생 답글에 답글", "닫으면 연 버튼으로 돌아간다");
  await press("이학생 댓글에 답글");
  assert.equal(replyInput()!.value, "@학생 순서 바꿔도 될까요?", "닫아도 묶음별 초안은 남는다");
  const rootInput = browser.document.querySelector('input[placeholder="댓글을 입력하세요..."]');
  assert.ok(rootInput instanceof browser.HTMLInputElement);
  assert.equal(rootInput.value, "", "원 댓글 입력과 초안을 나눠 쓴다");

  await press("등록");
  assert.deepEqual(submissions, [{ postId: post.id, parentId: "c-root", content: "@학생 순서 바꿔도 될까요?" }]);
  assert.equal(replyInput(), null, "등록하면 닫힌다");
  assert.equal(routerRefreshes > 0, true);
  await press("이학생 댓글에 답글");
  assert.equal(replyInput()!.value, "", "등록한 답글 초안은 지운다");

  // 답글이 있는 원 댓글 삭제 확인은 답글이 남는다고 알린다. 내 답글 삭제 확인은 답글 문구를 쓴다.
  await press("학생 답글 삭제");
  assert.match(browser.document.body.textContent ?? "", /이 답글을 삭제할까요\?/u);
  // 지우고 새 목록이 오면 초점은 지운 자리 다음 댓글로 간다(문서 처음으로 빠지지 않는다).
  await press("답글 삭제 확인");
  const remaining = comments.filter((comment) => comment.id !== "c-reply");
  await act(async () => root.render(detail(remaining)));
  await settle();
  assert.equal(browser.document.activeElement?.id, "comment-c-gone-reply", "지운 답글 다음 댓글로 초점이 간다");

  // 답글 등록을 기다리는 사이 다른 묶음의 답글 입력을 열면, 앞 답글 저장이 끝나도 새 입력과 초점은 그대로다.
  let finishSave: (value: Awaited<ReturnType<typeof saveComment>>) => void = () => {};
  saveComment = () => new Promise((resolve) => { finishSave = resolve; });
  await press("이학생 댓글에 답글");
  await fill(replyInput()!.id, "먼저 쓴 답글");
  await press("등록");
  await press("박학생 댓글에 답글");
  const otherLabel = () => browser.document.querySelector(`label[for="${replyInput()?.id}"]`)?.textContent;
  assert.equal(otherLabel(), "박학생 댓글에 답글");
  await act(async () => { finishSave({ success: true, commentId: "reply-late" }); });
  await settle();
  assert.ok(replyInput(), "앞 답글 저장이 끝나도 새로 연 입력은 닫히지 않는다");
  assert.equal(otherLabel(), "박학생 댓글에 답글");
  assert.equal(browser.document.activeElement, replyInput(), "초점도 새로 연 입력에 남는다");
});

function mixsetPost(id: string, media: { mediaUrl: string | null; mediaObjectId: string | null }, boardType: "FEEDBACK" | "GENERAL" = "FEEDBACK") {
  return {
    id, authorId: "student-1", title: "금요일 믹스셋", contentHtml: "<p>본문</p>",
    category: "general", boardType, isPinned: false, ...media,
    createdAt: new Date(), updatedAt: new Date(), deletedAt: null as Date | null,
    restoreLocked: false, version: 1, authorName: "학생",
  };
}

function mixsetComment(id: string, postId: string, text: string, timeMarkerSeconds: number | null, timeMarkerEndSeconds: number | null = null) {
  return { id, postId, authorId: "student-2", contentHtml: `<p>${text}</p>`, createdAt: new Date(), updatedAt: null, timeMarkerSeconds, timeMarkerEndSeconds, parentId: null as string | null, authorName: "다른 학생", authorRole: "student" as string | null };
}

test("믹스셋 링크 상세는 본문 위에 플레이어를 두고 댓글 시점을 누를 때마다 그 위치로 이동한다", async (context) => {
  browser.localStorage.clear();
  const post = mixsetPost("mixset-link", { mediaUrl: "https://www.youtube.com/watch?v=aqz-KE-bpKQ", mediaObjectId: null });
  const comments = [mixsetComment("c-1", post.id, "여기 전환이 좋아요", 754), mixsetComment("c-2", post.id, "전체적으로 좋았어요", null)];
  await render(context, <PostDetailClient postId={post.id} post={post} initialCommentList={comments} currentUserId="student-1" isAdmin={false} returnTo="/community" />);
  const region = browser.document.querySelector('section[aria-label="믹스셋 재생"]');
  assert.ok(region);
  const video = region.querySelector("video");
  assert.ok(video);
  assert.ok(region.compareDocumentPosition(browser.document.querySelector(".pb-5.leading-7")!) & browser.Node.DOCUMENT_POSITION_FOLLOWING, "플레이어는 본문 위에 놓인다");
  const chips = [...browser.document.querySelectorAll("button")].filter((element) => element.getAttribute("aria-label")?.endsWith("위치로 이동"));
  assert.deepEqual(chips.map((element) => element.textContent), ["12:34"], "시점 없는 댓글에는 시점 표시가 없다");
  const seekStatus = region.querySelector('[role="status"]');
  assert.ok(seekStatus, "이동 안내 영역은 첫 안내 전부터 있다");
  assert.equal(seekStatus.textContent, "");
  await act(async () => { video.dispatchEvent(new browser.Event("loadedmetadata")); });
  await press("12:34 위치로 이동");
  assert.equal(video.currentTime, 754);
  assert.match(seekStatus.textContent ?? "", /12:34 위치부터 재생/u);
  const firstAnnouncement = seekStatus.firstElementChild;
  assert.ok(firstAnnouncement);
  video.currentTime = 800;
  await press("12:34 위치로 이동");
  assert.equal(video.currentTime, 754, "같은 시점을 다시 눌러도 다시 이동한다");
  assert.equal(region.querySelector('[role="status"]'), seekStatus, "안내 영역은 다시 만들지 않는다");
  assert.match(seekStatus.textContent ?? "", /12:34 위치부터 재생/u);
  assert.notEqual(seekStatus.firstElementChild, firstAnnouncement, "같은 시점을 다시 눌러도 새 안내 노드로 다시 읽힌다");
});

test("믹스셋 오디오 상세는 metadata 뒤에 시점으로 이동해 재생하고 현재 위치로 댓글 시점을 채운다", async (context) => {
  browser.localStorage.clear();
  const post = mixsetPost("mixset-audio", { mediaUrl: "/api/media/audio-1", mediaObjectId: "audio-1" });
  playerStore.resetPlayerForTests();
  context.after(() => playerStore.resetPlayerForTests());
  await render(context, <PostDetailClient postId={post.id} post={post} initialCommentList={[mixsetComment("c-1", post.id, "드롭", 3930)]} currentUserId="student-1" isAdmin={false} returnTo="/community" />);
  // 업로드 오디오는 파형 플레이어가 앱 공용 오디오 요소(문서에 붙이지 않음)를 조작해 화면을 떠나도 이어 간다.
  const slider = browser.document.querySelector('section[aria-label="믹스셋 재생"] [role="slider"]');
  assert.ok(slider, "파형은 재생 위치 slider다");
  assert.equal(slider.getAttribute("aria-valuetext"), "0초");
  assert.equal(browser.document.querySelector("audio"), null, "문서 안에 두 번째 오디오 요소를 만들지 않는다");
  const positionStatus = browser.document.querySelector('form [role="status"]');
  assert.ok(positionStatus, "현재 위치 안내 영역은 첫 안내 전부터 있다");
  assert.equal(positionStatus.textContent, "");
  await press("현재 위치");
  assert.equal(browser.document.querySelector('form [role="status"]'), positionStatus, "안내 영역은 다시 만들지 않는다");
  assert.match(positionStatus.textContent ?? "", /재생 위치를 읽지 못했습니다/u);
  assert.equal(inputValue("timeMarker"), "");
  await press("1:05:30 위치로 이동");
  const audio = playerStore.getSharedAudio();
  assert.ok(audio);
  assert.equal(audio.getAttribute("preload"), "metadata");
  assert.equal(audio.currentTime, 0, "metadata 전에는 이동을 미룬다");
  await act(async () => { audio.dispatchEvent(new browser.Event("loadedmetadata") as unknown as Event); });
  assert.equal(audio.currentTime, 3930);
  assert.equal(audio.paused, false, "이동한 위치부터 재생한다");
  audio.currentTime = 754.9;
  await press("현재 위치");
  assert.equal(inputValue("timeMarker"), "12:34", "초 단위 내림으로 채운다");
  assert.equal(browser.document.activeElement?.getAttribute("name"), "content", "이어서 댓글 내용을 입력한다");
  await press("시점 비우기");
  assert.equal(inputValue("timeMarker"), "");
});

test("믹스셋 파형은 시점 댓글 아이콘·말풍선으로 댓글을 찾고, 재생 중에 떠나면 미니 플레이어가 이어 가다 돌아오면 다시 화면이 맡는다", async (context) => {
  browser.localStorage.clear();
  playerStore.resetPlayerForTests();
  context.after(() => playerStore.resetPlayerForTests());
  const peaks = { version: 1, duration: 3500, peaks: Array.from({ length: 1000 }, (_, index) => (index % 10) / 10) };
  const originalFetch = globalThis.fetch;
  globalThis.fetch = (async (input: RequestInfo | URL) => (
    String(input).endsWith("/peaks") ? new Response(JSON.stringify(peaks), { status: 200 }) : new Response(null, { status: 404 })
  )) as typeof fetch;
  context.after(() => { globalThis.fetch = originalFetch; });
  const post = mixsetPost("mixset-wave", { mediaUrl: "/api/media/audio-2", mediaObjectId: "audio-2" });
  const comments = [
    { ...mixsetComment("c-stann", post.id, "여기 전환에서 킥이 겹쳐요.", 845), authorName: "Stann" },
    mixsetComment("c-student", post.id, "드롭", 280),
  ];
  const detail = <PostDetailClient postId={post.id} post={post} initialCommentList={comments} currentUserId="student-1" isAdmin={false} returnTo="/community" />;
  const root = await render(context, <>{detail}<PersistentPlayerHost /></>);
  const region = browser.document.querySelector('section[aria-label="믹스셋 재생"]');
  assert.ok(region);
  assert.ok(region.querySelectorAll(".waveform-bars--rest > span").length >= 16, "저장된 파형을 막대로 그린다");
  assert.equal(region.querySelector('[role="slider"]')?.getAttribute("aria-valuemax"), "3500");
  const stannMarker = button("Stann 14:05 댓글");
  assert.equal(stannMarker.textContent, "S");
  assert.match(stannMarker.className, /bg-primary/u, "Stann 댓글은 먹색");
  assert.match(button("다른 학생 04:40 댓글").className, /bg-selected/u);
  await press("Stann 14:05 댓글");
  await press("Stann 14:05 댓글로 이동");
  assert.equal(browser.document.activeElement?.id, "comment-c-stann", "말풍선을 누르면 그 댓글로 간다");

  // 재생 중에 화면을 떠나면 하단 미니 플레이어가 같은 오디오 요소로 이어 간다.
  await press("재생");
  const audio = playerStore.getSharedAudio();
  assert.ok(audio);
  await act(async () => { audio.dispatchEvent(new browser.Event("loadedmetadata") as unknown as Event); audio.dispatchEvent(new browser.Event("play") as unknown as Event); });
  assert.equal(browser.document.querySelector('section[aria-label="이어 듣기 플레이어"]'), null, "게시물 화면이 맡는 동안 미니 플레이어는 없다");
  await act(async () => root.render(<><div /><PersistentPlayerHost /></>));
  await settle();
  const bar = browser.document.querySelector('section[aria-label="이어 듣기 플레이어"]');
  assert.ok(bar, "떠나면 미니 플레이어가 보인다");
  assert.equal(audio.paused, false, "소리는 끊기지 않는다");
  assert.equal(bar.querySelector("a")?.getAttribute("href"), `/community/${post.id}?returnTo=%2Fcommunity`);
  assert.equal(browser.document.documentElement.dataset.miniPlayer, "on", "화면 끝 내용이 가려지지 않게 여백을 둔다");
  audio.currentTime = 754;
  await act(async () => { audio.dispatchEvent(new browser.Event("timeupdate") as unknown as Event); });

  // 돌아오면 미니 플레이어가 사라지고 화면 파형이 같은 위치를 보인다.
  await act(async () => root.render(<>{detail}<PersistentPlayerHost /></>));
  await settle();
  assert.equal(browser.document.querySelector('section[aria-label="이어 듣기 플레이어"]'), null);
  assert.equal(browser.document.querySelector('section[aria-label="믹스셋 재생"] [role="slider"]')?.getAttribute("aria-valuetext"), "12분 34초");
  assert.equal(button("일시정지").getAttribute("aria-label"), "일시정지");

  // 멈춘 채로 떠나면 미니 플레이어 없이 끝낸다.
  await press("일시정지");
  await act(async () => { audio.dispatchEvent(new browser.Event("pause") as unknown as Event); });
  await act(async () => root.render(<><div /><PersistentPlayerHost /></>));
  await settle();
  assert.equal(browser.document.querySelector('section[aria-label="이어 듣기 플레이어"]'), null);
  assert.equal(browser.document.documentElement.dataset.miniPlayer, undefined);
});

test("믹스셋 파형: 이 화면이 맡은 곡을 멈춘 채 파형을 화살표로 옮기면 위치만 옮기고 재생하지 않는다", async (context) => {
  browser.localStorage.clear();
  playerStore.resetPlayerForTests();
  context.after(() => playerStore.resetPlayerForTests());
  const originalFetch = globalThis.fetch;
  globalThis.fetch = (async () => new Response(null, { status: 404 })) as typeof fetch;
  context.after(() => { globalThis.fetch = originalFetch; });
  const post = mixsetPost("mixset-seek", { mediaUrl: "/api/media/audio-seek", mediaObjectId: null });
  await render(context, <PostDetailClient postId={post.id} post={post} initialCommentList={[]} currentUserId="student-1" isAdmin={false} returnTo="/community" />);
  await press("재생");
  const audio = playerStore.getSharedAudio();
  assert.ok(audio);
  await act(async () => { audio.dispatchEvent(new browser.Event("loadedmetadata") as unknown as Event); audio.dispatchEvent(new browser.Event("play") as unknown as Event); });
  await press("일시정지");
  await act(async () => { audio.dispatchEvent(new browser.Event("pause") as unknown as Event); });
  assert.equal(audio.paused, true);

  const slider = browser.document.querySelector('section[aria-label="믹스셋 재생"] [role="slider"]');
  assert.ok(slider);
  await act(async () => {
    slider.dispatchEvent(new browser.KeyboardEvent("keydown", { key: "ArrowRight", bubbles: true, cancelable: true }));
  });
  await settle();
  assert.equal(audio.paused, true, "멈춘 채 옮기면 재생하지 않는다");
  assert.equal(playerStore.getPlayerState().playing, false);
  assert.equal(playerStore.getPlayerState().position, 5, "위치는 5초 옮긴다");
});

test("미니 플레이어는 공용 오디오가 재생하지 못하면 알리고, 다시 시작하면 지운다", async (context) => {
  playerStore.resetPlayerForTests();
  context.after(() => playerStore.resetPlayerForTests());
  await render(context, <PersistentPlayerHost />);
  const track = { key: "broken-audio", kind: "audio" as const, url: "/api/media/broken", title: "깨진 오디오", subtitle: "", href: "/community/broken-audio", mediaObjectId: null };
  await act(async () => playerStore.startTrack(track));
  const audio = playerStore.getSharedAudio();
  assert.ok(audio);
  const bar = () => browser.document.querySelector('section[aria-label="이어 듣기 플레이어"]');
  assert.ok(bar());
  assert.equal(bar()?.querySelector('[role="alert"]'), null);
  await act(async () => { audio.dispatchEvent(new browser.Event("error") as unknown as Event); });
  assert.equal(bar()?.querySelector('[role="alert"]')?.textContent, "오디오를 재생하지 못했습니다");
  assert.equal(playerStore.getPlayerState().playing, false);
  await act(async () => playerStore.startTrack(track));
  assert.equal(bar()?.querySelector('[role="alert"]'), null, "다시 시작하면 지운다");
});

test("댓글 시점 칸은 매체가 있는 믹스셋에만 보이고 시점·작업 식별자·초안을 함께 다룬다", async (context) => {
  browser.localStorage.clear();
  const submissions: { content: unknown; timeMarker: unknown; operationId: unknown }[] = [];
  saveComment = async (_id, _previous, data) => {
    submissions.push({ content: data.get("content"), timeMarker: data.get("timeMarker"), operationId: data.get("operationId") });
    return { error: "댓글을 저장하지 못했습니다." };
  };
  context.after(() => { saveComment = async () => ({}); });
  const screen = (post: ReturnType<typeof mixsetPost>) => <PostDetailClient postId={post.id} post={post} initialCommentList={[]} currentUserId="student-1" isAdmin={false} returnTo="/community" />;
  const root = await render(context, screen(mixsetPost("general-post", { mediaUrl: null, mediaObjectId: null }, "GENERAL")));
  assert.equal(browser.document.querySelector('input[name="timeMarker"]'), null, "일반 게시물에는 시점 칸이 없다");
  assert.equal(browser.document.querySelector('section[aria-label="믹스셋 재생"]'), null);
  await act(async () => root.render(screen(mixsetPost("no-media", { mediaUrl: null, mediaObjectId: null }))));
  await settle();
  assert.equal(browser.document.querySelector('input[name="timeMarker"]'), null, "매체 없는 믹스셋에도 시점 칸이 없다");

  const post = mixsetPost("with-media", { mediaUrl: "https://youtu.be/aqz-KE-bpKQ", mediaObjectId: null });
  await act(async () => root.render(screen(post)));
  await settle();
  const timeInput = browser.document.querySelector('input[name="timeMarker"]');
  assert.ok(timeInput instanceof browser.HTMLInputElement);
  assert.equal(browser.document.querySelector(`label[for="${timeInput.id}"]`)?.textContent, "시점");
  await fill("content", "브레이크 다음이 좋아요");
  await fill("timeMarker", "abc");
  await press("등록");
  assert.equal(submissions.length, 0, "형식이 틀린 시점은 보내지 않는다");
  assert.equal(timeInput.getAttribute("aria-invalid"), "true");
  assert.match(browser.document.querySelector('[role="alert"]')?.textContent ?? "", /재생 시점은/u);
  await fill("timeMarker", "1:05:30");
  assert.equal(timeInput.getAttribute("aria-invalid"), null);
  await press("등록");
  await fill("timeMarker", "1:05:31");
  await press("등록");
  assert.deepEqual(submissions.map(({ content, timeMarker }) => [content, timeMarker]), [["브레이크 다음이 좋아요", "1:05:30"], ["브레이크 다음이 좋아요", "1:05:31"]]);
  assert.notEqual(submissions[0].operationId, submissions[1].operationId, "시점이 바뀌면 다른 제출이다");

  // 이탈 뒤 돌아오면 시점까지 초안으로 복원하고, 확인된 저장 뒤에는 둘 다 비운다.
  await act(async () => root.render(<div />));
  await act(async () => root.render(screen(post)));
  await settle();
  assert.equal(inputValue("timeMarker"), "1:05:31");
  assert.equal(inputValue("content"), "브레이크 다음이 좋아요");
  saveComment = async (_id, _previous, data) => {
    submissions.push({ content: data.get("content"), timeMarker: data.get("timeMarker"), operationId: data.get("operationId") });
    return { success: true, commentId: "saved-comment" };
  };
  await press("등록");
  assert.equal(submissions.at(-1)?.operationId, submissions[1].operationId, "복원한 초안의 재시도는 같은 제출이다");
  assert.equal(inputValue("timeMarker"), "");
  assert.equal(inputValue("content"), "");
  await act(async () => root.render(<div />));
  await act(async () => root.render(screen(post)));
  await settle();
  assert.equal(inputValue("timeMarker"), "");
  assert.equal(inputValue("content"), "");
});

test("늦게 끝난 현재 위치 읽기는 그 사이 직접 입력한 시점이나 저장 뒤 비운 칸을 덮지 않는다", async (context) => {
  browser.localStorage.clear();
  const reads: ((seconds: number | null) => void)[] = [];
  const readPlaybackPosition = () => new Promise<number | null>((resolve) => { reads.push(resolve); });
  saveComment = async () => ({ success: true, commentId: "late-read-comment" });
  context.after(() => { saveComment = async () => ({}); });
  const screen = () => <CommentForm postId="late-read-post" actorId="student-1" onSaved={() => {}} allowTimeMarker readPlaybackPosition={readPlaybackPosition} />;
  const root = await render(context, screen());

  // 읽기가 끝나기 전에 직접 입력하면 입력값이 이긴다.
  await press("현재 위치");
  assert.equal(reads.length, 1);
  await fill("timeMarker", "2:00");
  await act(async () => { reads[0](754); });
  await settle();
  assert.equal(inputValue("timeMarker"), "2:00", "늦게 도착한 12:34로 덮지 않는다");
  assert.equal(browser.document.querySelector('form [role="status"]')?.textContent, "", "늦은 읽기 결과를 안내하지 않는다");
  await act(async () => root.render(<div />));
  await act(async () => root.render(screen()));
  await settle();
  assert.equal(inputValue("timeMarker"), "2:00", "초안도 직접 입력한 시점을 유지한다");

  // 저장이 확인되어 칸을 비운 뒤 도착한 읽기 결과도 버린다.
  await fill("content", "브레이크 다음이 좋아요");
  await press("현재 위치");
  assert.equal(reads.length, 2);
  await press("등록");
  assert.equal(inputValue("content"), "");
  assert.equal(inputValue("timeMarker"), "");
  await act(async () => { reads[1](754); });
  await settle();
  assert.equal(inputValue("timeMarker"), "", "저장 뒤 비운 칸을 다시 채우지 않는다");
  await act(async () => root.render(<div />));
  await act(async () => root.render(screen()));
  await settle();
  assert.equal(inputValue("timeMarker"), "", "초안에도 늦은 읽기 결과를 남기지 않는다");
});

test("문서 편집 서식 줄: 편집기가 늦게 그려져도 초점이 들어오면 키보드 높이를 따라가고, 초점이 나가면 지운다", async (context) => {
  const viewport = Object.assign(new browser.EventTarget(), { height: browser.innerHeight, offsetTop: 0 });
  const original = Object.getOwnPropertyDescriptor(browser, "visualViewport");
  Object.defineProperty(browser, "visualViewport", { configurable: true, value: viewport });
  context.after(() => {
    if (original) Object.defineProperty(browser, "visualViewport", original);
    else delete (browser as unknown as { visualViewport?: unknown }).visualViewport;
  });
  const root = browser.document.documentElement;
  await render(context, <FullEditor variant="page" initialContent="<p>짧은 노트</p>" ariaLabel="본문" onChange={() => {}} />);
  await act(async () => { await new Promise((resolve) => setTimeout(resolve, 0)); });
  const editable = browser.document.querySelector('[contenteditable="true"]');
  assert.ok(editable, "편집 영역이 있다");
  await act(async () => { editable.dispatchEvent(new browser.FocusEvent("focusin", { bubbles: true })); });
  assert.equal(root.dataset.editorDock, "", "편집 중 표시(본문 아래 여백)");
  assert.equal(root.style.getPropertyValue("--keyboard-inset"), "0px");
  viewport.height = browser.innerHeight - 300;
  await act(async () => { viewport.dispatchEvent(new browser.Event("resize")); });
  assert.equal(root.style.getPropertyValue("--keyboard-inset"), "300px", "키보드가 가린 높이만큼 올린다");
  await act(async () => { editable.dispatchEvent(new browser.FocusEvent("focusout", { bubbles: true })); });
  assert.equal(root.dataset.editorDock, undefined);
  assert.equal(root.style.getPropertyValue("--keyboard-inset"), "");
});

test("위쪽 이동 막대는 주소가 먼저 바뀌어도 불러오는 중 스켈레톤이 사라질 때까지 남는다", async (context) => {
  const { NavigationProgress, startNavigationProgress } = navigationProgress;
  const originalUrl = browser.location.href;
  context.after(() => browser.history.replaceState(null, "", originalUrl));
  const screen = (skeleton: boolean) => (
    <>
      <NavigationProgress />
      {skeleton ? <div className="skeleton-region" role="status" aria-busy="true" /> : <p>내용</p>}
    </>
  );
  const root = await render(context, screen(false));
  const bar = () => browser.document.querySelector(".portal-nav-progress");
  await act(async () => { startNavigationProgress(); });
  // loading.tsx 화면: 클릭 직후 주소가 바뀌고 스켈레톤이 보인다.
  browser.history.pushState(null, "", "/dashboard/guide");
  await act(async () => root.render(screen(true)));
  await act(async () => { await new Promise((resolve) => setTimeout(resolve, 160)); });
  assert.ok(bar(), "주소가 바뀌었어도 스켈레톤이 있는 동안 막대가 보인다");
  await act(async () => root.render(screen(false)));
  await act(async () => { await new Promise((resolve) => setTimeout(resolve, 0)); });
  assert.equal(bar(), null, "내용이 그려지면 막대가 사라진다");

  // 이동 중 뒤로가기: 출발 주소로 돌아오면 막대를 바로 끈다(15초 포기까지 남지 않는다).
  await act(async () => { startNavigationProgress(); });
  await act(async () => { await new Promise((resolve) => setTimeout(resolve, 160)); });
  assert.ok(bar(), "이동을 기다리는 동안 막대가 보인다");
  await act(async () => { browser.dispatchEvent(new browser.Event("popstate")); });
  assert.equal(bar(), null, "뒤로·앞으로를 누르면 막대가 꺼진다");
});

test("믹스셋 목록 줄은 링크 플레이어를 누른 줄에만 열고, 오디오 줄은 하단 미니 플레이어(공용 곡)로 재생하며 매체 없음 줄은 그대로 둔다", async (context) => {
  playerStore.resetPlayerForTests();
  context.after(() => playerStore.resetPlayerForTests());
  const base = { contentHtml: "<p>미리보기</p>", authorName: "학생", createdAt: new Date() };
  await render(context, <ul>
    <MixsetFeedbackCard post={{ ...base, id: "link", title: "링크 믹스셋", mediaUrl: "https://www.youtube.com/watch?v=aqz-KE-bpKQ", mediaObjectId: null }} />
    <MixsetFeedbackCard post={{ ...base, id: "audio", title: "오디오 믹스셋", mediaUrl: "/api/media/audio-1", mediaObjectId: "audio-1" }} />
    <MixsetFeedbackCard post={{ ...base, id: "none", title: "빈 믹스셋", mediaUrl: null, mediaObjectId: null }} />
  </ul>);
  assert.equal(browser.document.querySelectorAll("video, iframe").length, 0, "목록을 열 때 외부 플레이어를 만들지 않는다");
  assert.equal(browser.document.querySelectorAll("audio").length, 0, "목록 줄은 자체 오디오 요소를 두지 않는다");
  assert.equal(button("오디오 믹스셋 재생").getAttribute("aria-pressed"), "false");
  await press("오디오 믹스셋 재생");
  const shared = playerStore.getPlayerState();
  assert.equal(shared.track?.key, "audio", "누르면 공용 곡(미니 플레이어)으로 시작한다");
  assert.equal(shared.track?.url, "/api/media/audio-1");
  assert.equal(shared.track?.mediaObjectId, "audio-1");
  assert.equal(shared.owner, "persistent");
  const toggle = button("링크 믹스셋 플레이어");
  assert.equal(toggle.getAttribute("aria-expanded"), "false");
  await press("링크 믹스셋 플레이어");
  assert.equal(toggle.getAttribute("aria-expanded"), "true");
  const panel = browser.document.getElementById(toggle.getAttribute("aria-controls") ?? "");
  assert.ok(panel?.querySelector("video"));
  assert.equal(browser.document.querySelectorAll("video").length, 1);
  await press("링크 믹스셋 플레이어");
  assert.equal(toggle.getAttribute("aria-expanded"), "false");
  assert.equal(browser.document.querySelectorAll("video").length, 0);
  assert.match(browser.document.body.textContent ?? "", /재생할 매체 없음/u);
  assert.equal((browser.document.body.textContent?.match(/재생할 매체 없음/gu) ?? []).length, 1);
});

test("믹스셋 링크 줄과 하단 미니 플레이어(YouTube)는 실제 재생을 시작한 쪽만 소리를 내고 나머지 iframe을 멈춘다", async (context) => {
  playerStore.resetPlayerForTests();
  context.after(() => playerStore.resetPlayerForTests());
  // 휴대폰 폭: 작은 창은 화면 밖에 있으므로 focus·보조기기에서 빠진다.
  const originalMatchMedia = browser.matchMedia.bind(browser);
  browser.matchMedia = ((query: string) => (query === "(max-width: 767.98px)"
    ? { matches: true, media: query, addEventListener() {}, removeEventListener() {} }
    : originalMatchMedia(query))) as typeof browser.matchMedia;
  context.after(() => { browser.matchMedia = originalMatchMedia; });
  const base = { contentHtml: "<p>미리보기</p>", authorName: "학생", createdAt: new Date() };
  await render(context, <>
    <ul>
      <MixsetFeedbackCard post={{ ...base, id: "row-a", title: "줄 A", mediaUrl: "https://www.youtube.com/watch?v=aaaaaaaaaaa", mediaObjectId: null }} />
      <MixsetFeedbackCard post={{ ...base, id: "row-b", title: "줄 B", mediaUrl: "https://www.youtube.com/watch?v=bbbbbbbbbbb", mediaObjectId: null }} />
    </ul>
    <PersistentPlayerHost />
  </>);
  const fire = async (video: unknown, type: "play" | "pause" | "loadedmetadata") => {
    assert.ok(video);
    await act(async () => { (video as EventTarget).dispatchEvent(new browser.Event(type) as unknown as Event); });
    await settle();
  };
  const miniVideo = () => browser.document.querySelector('[aria-label="YouTube 작은 창"] video');
  const rowVideo = (title: string) => browser.document.getElementById(button(`${title} 플레이어`).getAttribute("aria-controls") ?? "")?.querySelector("video");

  // 게시물 화면을 떠나 미니 플레이어가 YouTube를 이어 재생하는 상태.
  await act(async () => playerStore.startTrack({ key: "post-yt", kind: "youtube", url: "https://www.youtube.com/watch?v=ccccccccccc", title: "이어 듣기", subtitle: "학생", href: "/community/post-yt", mediaObjectId: null }));
  await settle();
  // metadata가 오면 넘겨받은 위치(resume)로 옮겨 재생한다.
  await fire(miniVideo(), "loadedmetadata");
  await fire(miniVideo(), "play");
  assert.equal(miniVideo()?.getAttribute("data-playing"), "true");
  assert.ok(button("일시정지"));
  const smallWindow = browser.document.querySelector('[aria-label="YouTube 작은 창"]');
  assert.ok(smallWindow?.hasAttribute("inert"), "휴대폰에서 화면 밖 작은 창은 Tab으로 들어가지 않는다");
  assert.equal(smallWindow?.getAttribute("aria-hidden"), "true");

  // 줄 A를 열기만 하고(자동 재생이 막힘) 재생이 시작되지 않으면 미니 플레이어는 그대로다.
  await press("줄 A 플레이어");
  assert.equal(miniVideo()?.getAttribute("data-playing"), "true", "실제 재생 전에는 미니 플레이어를 멈추지 않는다");
  await fire(rowVideo("줄 A"), "play");
  assert.equal(miniVideo()?.getAttribute("data-playing"), "false", "줄 A가 재생을 시작하면 미니 플레이어 iframe이 실제로 멈춘다");
  assert.ok(button("재생"), "미니 버튼도 재생으로 바뀐다");

  // 멈춘 채 위치만 옮기면(키보드 화살표) 재생이 시작되지 않는다.
  await act(async () => { playerStore.dispatchPlayer({ type: "progress", key: "post-yt", duration: 600 }); });
  await settle();
  const slider = browser.document.querySelector('section[aria-label="이어 듣기 플레이어"] [role="slider"]');
  assert.ok(slider);
  await act(async () => { slider.dispatchEvent(new browser.KeyboardEvent("keydown", { key: "ArrowRight", bubbles: true })); });
  await settle();
  assert.ok(Number(slider.getAttribute("aria-valuenow")) > 0, "위치는 옮긴다");
  assert.equal(miniVideo()?.getAttribute("data-playing"), "false", "멈춘 채 옮기면 재생을 시작하지 않는다");
  assert.equal(playerStore.getPlayerState().playing, false);

  await press("줄 B 플레이어");
  await fire(rowVideo("줄 B"), "play");
  assert.equal(rowVideo("줄 A")?.getAttribute("data-playing"), "false", "줄 B가 시작하면 줄 A가 멈춘다");
  assert.equal(rowVideo("줄 B")?.getAttribute("data-playing"), "true");

  await press("재생");
  assert.equal(miniVideo()?.getAttribute("data-playing"), "true");
  assert.equal(rowVideo("줄 B")?.getAttribute("data-playing"), "false", "미니 플레이어가 다시 재생하면 줄 B가 멈춘다");
});

test("여러 학생 과제 내기는 고른 학생·작성 정보를 이 기기에 보관해, 일부 실패 뒤 새로고침해 다시 내도 같은 학생·operationId로 보낸다", async (context) => {
  browser.localStorage.clear();
  const sent: { operationId: string; alsoStudentIds: string[]; title: string }[] = [];
  let reply: Awaited<ReturnType<typeof createTask>> = { error: "학생 2 과제를 저장하지 못했습니다. 다시 내 주세요." };
  createTask = async (_studentId, _previous, data) => {
    sent.push({ operationId: String(data.get("operationId")), alsoStudentIds: data.getAll("alsoStudentId").map(String), title: String(data.get("title")) });
    return reply;
  };
  context.after(() => { createTask = async () => ({}); });
  const options = [{ id: "s-1", name: "학생 1" }, { id: "s-2", name: "학생 2" }, { id: "s-3", name: "학생 3" }];
  const form = () => <AssignmentTaskForm actorId="admin-multi" studentId="s-1" studentOptions={options as never} onDone={() => {}} onCancel={() => {}} />;
  const root = await render(context, form());
  await settle();
  await fill("task-new-title", "킥 정리");
  await fill("task-new-due-date", "2026-12-01");
  await act(async () => { (browser.document.getElementById("task-new-also-s-2") as unknown as HTMLInputElement).click(); });
  await settle();
  await press("2명에게 과제 내기");
  await settle();
  assert.equal(sent.length, 1);
  assert.deepEqual(sent[0]?.alsoStudentIds, ["s-2"]);
  assert.match(browser.document.querySelector('[role="alert"]')?.textContent ?? "", /다시 내 주세요/u);

  // 새로고침: 폼을 다시 그리면 보관본에서 제목·학생·작성 정보를 되살린다.
  await act(async () => root.render(<></>));
  await settle();
  await act(async () => root.render(form()));
  await settle();
  assert.equal(inputValue("title"), "킥 정리");
  assert.equal((browser.document.getElementById("task-new-also-s-2") as unknown as HTMLInputElement).checked, true, "고른 학생이 남는다");
  assert.equal((browser.document.getElementById("task-new-also-s-3") as unknown as HTMLInputElement).checked, false);
  reply = { success: true };
  await press("2명에게 과제 내기");
  await settle();
  assert.equal(sent.length, 2);
  assert.deepEqual(sent[1], sent[0], "같은 학생·같은 operationId로 다시 보내 학생별로 한 번만 저장된다");
});

test("보관해 둔 \"다른 학생에게도 내기\"에서 그 뒤 고를 수 없게 된 학생은 되살리지 않는다", async (context) => {
  browser.localStorage.clear();
  createTask = async () => ({ error: "다시 내 주세요." });
  context.after(() => { createTask = async () => ({}); });
  const form = (options: { id: string; name: string }[]) => <AssignmentTaskForm actorId="admin-archived" studentId="s-1" studentOptions={options as never} onDone={() => {}} onCancel={() => {}} />;
  const root = await render(context, form([{ id: "s-1", name: "학생 1" }, { id: "s-2", name: "학생 2" }, { id: "s-3", name: "학생 3" }]));
  await settle();
  await fill("task-new-title", "킥 정리");
  await act(async () => { (browser.document.getElementById("task-new-also-s-2") as unknown as HTMLInputElement).click(); });
  await settle();
  assert.ok(button("2명에게 과제 내기"));

  // 학생 2가 수강 종료돼 목록에서 빠진 뒤 다시 연다.
  await act(async () => root.render(<></>));
  await settle();
  await act(async () => root.render(form([{ id: "s-1", name: "학생 1" }, { id: "s-3", name: "학생 3" }])));
  await settle();
  assert.equal(inputValue("title"), "킥 정리", "나머지 작성 내용은 되살린다");
  assert.ok(button("과제 내기"), "고를 수 없는 학생은 인원에 세지 않는다");
});

test("그룹 멤버 학생의 과제 내기는 \"받는 학생\"으로 그룹 멤버를 한 번에 고른다", async (context) => {
  browser.localStorage.clear();
  const sent: string[][] = [];
  createTask = async (_studentId, _previous, data) => {
    sent.push(data.getAll("alsoStudentId").map(String));
    return { success: true };
  };
  context.after(() => { createTask = async () => ({}); });
  const options = [{ id: "s-1", name: "김학생" }, { id: "s-2", name: "이학생" }, { id: "s-3", name: "박학생" }];
  await render(context, <AssignmentTaskForm actorId="admin-group" studentId="s-1" studentOptions={options as never} lessonGroup={{ name: "화요일반", memberIds: ["s-1", "s-2"] }} onDone={() => {}} onCancel={() => {}} />);
  await settle();
  const radio = (label: string) => [...browser.document.querySelectorAll('[role="radio"]')].find((element) => element.textContent === label) as unknown as HTMLElement;
  assert.equal(radio("김학생만").getAttribute("aria-checked"), "true");
  assert.match(browser.document.body.textContent ?? "", /받는 학생 · 김학생 \(1명\)/u);
  await act(async () => { radio("화요일반 전체 (2명)").click(); });
  await settle();
  assert.equal(radio("화요일반 전체 (2명)").getAttribute("aria-checked"), "true");
  assert.equal((browser.document.getElementById("task-new-also-s-2") as unknown as HTMLInputElement).checked, true);
  assert.equal((browser.document.getElementById("task-new-also-s-3") as unknown as HTMLInputElement).checked, false);
  assert.match(browser.document.body.textContent ?? "", /김학생 · 이학생에게 각각 들어갑니다/u);
  assert.ok(browser.document.body.textContent?.includes("받는 학생 · 화요일반 (2명)"));
  await fill("task-new-title", "8마디 전환");
  await fill("task-new-due-date", "2026-12-01");
  await press("2명에게 과제 내기");
  await settle();
  assert.deepEqual(sent, [["s-2"]]);
});

test("과제 내기는 마감 날짜를 정하거나 \"마감 없음\"을 골라야 하고, 마감 없음은 마감 칸을 비활성으로 두어 보내지 않는다", async (context) => {
  browser.localStorage.clear();
  const sent: { noDue: unknown; dueDate: unknown; dueTime: unknown }[] = [];
  createTask = async (_studentId, _previous, data) => {
    sent.push({ noDue: data.get("noDue"), dueDate: data.get("dueDate"), dueTime: data.get("dueTime") });
    return { success: true };
  };
  context.after(() => { createTask = async () => ({}); });
  await render(context, <AssignmentTaskForm actorId="admin-nodue" studentId="s-1" onDone={() => {}} onCancel={() => {}} />);
  await settle();
  await fill("task-new-title", "자유 연습");
  const dueDate = () => browser.document.getElementById("task-new-due-date") as unknown as HTMLInputElement;
  assert.equal(dueDate().required, true, "마감 없음을 고르지 않으면 날짜가 필요하다");
  await act(async () => { (browser.document.getElementById("task-new-no-due") as unknown as HTMLInputElement).click(); });
  await settle();
  assert.equal(dueDate().disabled, true);
  assert.equal(dueDate().required, false);
  assert.equal((browser.document.getElementById("task-new-due-time") as unknown as HTMLInputElement).disabled, true);
  await press("과제 내기");
  await settle();
  assert.deepEqual(sent, [{ noDue: "1", dueDate: null, dueTime: null }]);
});

test("정기 과제의 \"마감 없음\"은 마감 시각 칸을 비우고 비활성으로 두며 noDue만 보낸다", async (context) => {
  browser.localStorage.clear();
  const sent: { noDue: unknown; dueTime: unknown }[] = [];
  createRecurrence = async (_studentId, _previous, data) => {
    sent.push({ noDue: data.get("noDue"), dueTime: data.get("dueTime") });
    return { success: true };
  };
  context.after(() => { createRecurrence = async () => ({ error: "테스트 미설정" }); });
  await render(context, <AssignmentRecurrenceForm actorId="admin-nodue-rule" studentId="s-1" referenceTime={new Date("2026-11-27T00:00:00.000Z")} onDone={() => {}} onCancel={() => {}} />);
  await settle();
  const dateGrid = browser.document.querySelector('input[name="startDate"]')?.parentElement?.parentElement;
  assert.ok(dateGrid?.classList.contains("@min-[348px]:grid-cols-2"));
  assert.ok(dateGrid?.classList.contains("@min-[528px]:grid-cols-3"));
  assert.deepEqual([...dateGrid!.querySelectorAll("input, select")].map((field) => field.getAttribute("name")),
    ["intervalWeeks", "startDate", "dueTime", "endDate", "maxOccurrences"]);
  const weekdays = [...browser.document.querySelectorAll('input[name="weekdays"]')];
  assert.deepEqual(weekdays.map((day) => day.getAttribute("value")), ["1", "2", "3", "4", "5", "6", "0"]);
  assert.ok(weekdays[0]?.parentElement?.parentElement?.classList.contains("@min-[344px]:flex"));
  await fill("recurrence-new-title", "매일 기록");
  await act(async () => { (browser.document.querySelector('input[name="weekdays"][value="1"]') as unknown as HTMLInputElement).click(); });
  await act(async () => { (browser.document.getElementById("recurrence-new-no-due") as unknown as HTMLInputElement).click(); });
  await settle();
  const dueTime = browser.document.getElementById("recurrence-new-due-time") as unknown as HTMLInputElement;
  assert.equal(dueTime.disabled, true);
  assert.equal(dueTime.value, "");
  assert.match(browser.document.body.textContent ?? "", /마감 없이 열려 있습니다/u);
  await press("정기 과제 만들기");
  await settle();
  assert.deepEqual(sent, [{ noDue: "1", dueTime: null }]);
});

test("과제 고치기는 고치던 내용을 이 기기에 보관해 다시 열면 되살리고 고치기 시작한 version으로 보낸다. 그 사이 과제가 바뀌었으면 되살리기만 하고 저장을 막는다", async (context) => {
  browser.localStorage.clear();
  const sent: { version: string; title: string }[] = [];
  updateTask = async (_studentId, _taskId, _previous, data) => {
    sent.push({ version: String(data.get("version")), title: String(data.get("title")) });
    return { success: true, id: "t-1" };
  };
  context.after(() => { updateTask = async () => ({ error: "테스트 미설정" }); });
  const task = (version: number, title: string) => ({
    id: "t-1", title, descriptionHtml: "<p>원래 설명</p>", submissionFormat: "MIX", dueAt: null,
    occurrenceDate: null, recurrenceId: null, version, createdAt: new Date("2026-11-01T00:00:00Z"), submission: null,
  });
  let cancelled = 0;
  const recoveryNotice = () =>
    Array.from(browser.document.querySelectorAll('[role="status"]'))
      .map((element) => element.textContent ?? "")
      .find((text) => /복구 가능한 작성본/u.test(text)) ?? null;
  const form = (version: number, title: string) => (
    <AssignmentTaskForm key={`t-1:${version}`} actorId="admin-edit" studentId="s-1" task={task(version, title) as never} onDone={() => {}} onCancel={() => { cancelled += 1; }} />
  );
  const root = await render(context, form(3, "킥 정리"));
  await settle();
  await fill("task-edit-t-1-title", "킥 정리 고침");
  await settle();

  // 저장하지 않고 화면을 떠났다가 다시 연다(새로고침·앱 안 이동).
  await act(async () => root.render(<></>));
  await settle();
  await act(async () => root.render(form(3, "킥 정리")));
  await settle();
  assert.equal(inputValue("title"), "킥 정리 고침", "고치던 제목이 되살아난다");
  // 되살린 값을 곧바로 다시 보관하지 않는다: 보관 지연(0.5초)이 지나도 되살렸다는 안내가 남는다.
  await act(async () => { await new Promise((resolve) => setTimeout(resolve, 700)); });
  assert.ok(
    Array.from(browser.document.querySelectorAll('[role="status"]')).some((element) => /저장되지 않은 작성 내용을 복원했습니다/u.test(element.textContent ?? "")),
    "되살린 뒤 '복원했습니다' 안내가 남는다",
  );
  // 되살린 뒤 고치면 다시 보관한다.
  await fill("task-edit-t-1-title", "킥 정리 고침 2");
  await act(async () => { await new Promise((resolve) => setTimeout(resolve, 700)); });
  assert.match(browser.localStorage.getItem(createDocumentDraftKey("assignment-feedback", "admin-edit", "assignment-task-edit:t-1")) ?? "", /킥 정리 고침 2/u, "되살린 뒤 고친 내용도 보관된다");
  await fill("task-edit-t-1-title", "킥 정리 고침");
  await settle();
  await press("저장");
  assert.deepEqual(sent, [{ version: "3", title: "킥 정리 고침" }]);

  // 저장한 뒤에는 보관본이 없다.
  await act(async () => root.render(<></>));
  await settle();
  await act(async () => root.render(form(4, "킥 정리 고침")));
  await settle();
  assert.equal(inputValue("title"), "킥 정리 고침");
  assert.equal(browser.document.querySelector('[role="alert"]'), null);
  assert.equal(recoveryNotice(), null, "닫혔다 다시 연 뒤 저장해도 앞 단계 내용이 복구본으로 남지 않는다");

  // 고치던 중 다른 곳에서 과제가 바뀌면(version 4 → 5) 고치던 내용은 되살리되 저장은 막는다.
  await fill("task-edit-t-1-title", "이 기기에서 고치던 제목");
  await settle();
  await act(async () => root.render(<></>));
  await settle();
  await act(async () => root.render(form(5, "다른 기기에서 바꾼 제목")));
  await settle();
  assert.equal(inputValue("title"), "이 기기에서 고치던 제목", "고치던 내용을 잃지 않는다");
  assert.match(browser.document.querySelector('[role="alert"]')?.textContent ?? "", /다른 곳에서 바뀌어 이대로는 저장할 수 없습니다/u);
  assert.equal(button("저장").hasAttribute("disabled"), true);
  await act(async () => { (button("저장").closest("form") as unknown as HTMLFormElement).requestSubmit(); });
  await settle();
  assert.equal(sent.length, 1, "바뀐 과제를 모르고 덮어쓰지 않는다");

  // 취소하면 보관본을 버리고, 다시 열면 지금 과제에서 시작한다.
  await press("취소");
  assert.equal(cancelled, 1);
  await act(async () => root.render(<></>));
  await settle();
  await act(async () => root.render(form(5, "다른 기기에서 바꾼 제목")));
  await settle();
  assert.equal(inputValue("title"), "다른 기기에서 바꾼 제목");
  assert.equal(browser.document.querySelector('[role="alert"]'), null);
  assert.equal(recoveryNotice(), null, "취소 뒤 다시 열어도 복구본이 남지 않는다");
});

test("정기 과제를 고치는 동안 그 줄의 멈추기·삭제는 막는다", async (context) => {
  browser.localStorage.clear();
  const { AdminAssignmentsPanel } = await import("@/components/admin/assignments/AdminAssignmentsPanel");
  const rule = {
    id: "r-9", title: "주간 믹스", descriptionHtml: "<p>매주 연습</p>", submissionFormat: "MIX", weekdays: 0b0000010, intervalWeeks: 1,
    startDate: "2026-11-02", dueTime: "21:00", endDate: null, maxOccurrences: null, active: true, version: 2, pausedAt: null,
  };
  await render(context, <AdminAssignmentsPanel actorId="admin-p" studentId="s-1" tasks={[]} recurrences={[rule] as never} referenceTime={new Date("2026-11-13T03:00:00Z")} returnTo="/dashboard/admin" />);
  assert.equal(button("멈추기").disabled, false);
  await press("주간 믹스 정기 과제 고치기");
  assert.equal(button("멈추기").disabled, true, "고치는 동안 멈추기를 막는다");
  assert.equal(button("주간 믹스 정기 과제 삭제").disabled, true, "고치는 동안 삭제를 막는다");
});

test("정기 과제 고치기도 고치던 내용을 이 기기에 보관해 되살리고, 그 사이 규칙이 바뀌었으면 저장을 막는다", async (context) => {
  browser.localStorage.clear();
  const sent: { version: string; title: string }[] = [];
  updateRecurrence = async (_studentId, _recurrenceId, _previous, data) => {
    sent.push({ version: String(data.get("version")), title: String(data.get("title")) });
    return { success: true, id: "r-1" };
  };
  context.after(() => { updateRecurrence = async () => ({ error: "테스트 미설정" }); });
  const recurrence = (version: number, title: string) => ({
    id: "r-1", title, descriptionHtml: "<p>매주 연습</p>", submissionFormat: "MIX", weekdays: 0b0000010, intervalWeeks: 1,
    startDate: "2026-11-02", dueTime: "21:00", endDate: null, maxOccurrences: null, active: true, version,
  });
  const form = (version: number, title: string) => (
    <AssignmentRecurrenceForm key={`r-1:${version}`} actorId="admin-edit" studentId="s-1" recurrence={recurrence(version, title) as never} referenceTime={new Date("2026-11-13T03:00:00Z")} onDone={() => {}} onCancel={() => {}} />
  );
  const root = await render(context, form(2, "주간 믹스"));
  await settle();
  await fill("recurrence-edit-r-1-title", "주간 믹스 고침");
  await settle();
  await act(async () => root.render(<></>));
  await settle();

  // 그 사이 다른 곳에서 규칙이 바뀌었다(version 2 → 3).
  await act(async () => root.render(form(3, "다른 기기에서 바꾼 규칙")));
  await settle();
  assert.equal(inputValue("title"), "주간 믹스 고침", "고치던 내용을 잃지 않는다");
  assert.match(browser.document.querySelector('[role="alert"]')?.textContent ?? "", /다른 곳에서 바뀌어 이대로는 저장할 수 없습니다/u);
  assert.equal(button("저장").hasAttribute("disabled"), true);
  await act(async () => { (button("저장").closest("form") as unknown as HTMLFormElement).requestSubmit(); });
  await settle();
  assert.equal(sent.length, 0, "바뀐 규칙을 모르고 덮어쓰지 않는다");

  // 바뀐 것이 없었다면(같은 version) 고치기 시작한 version으로 보낸다.
  await act(async () => root.render(<></>));
  await settle();
  await act(async () => root.render(form(2, "주간 믹스")));
  await settle();
  assert.equal(inputValue("title"), "주간 믹스 고침");
  await press("저장");
  assert.deepEqual(sent, [{ version: "2", title: "주간 믹스 고침" }]);
});

test("자유 제출은 빈 폼의 두 입력에 오류를 연결하고 링크로 돌아가며 공백만 입력하면 오류를 유지한다", async (context) => {
  browser.localStorage.clear();
  await render(context, <AssignmentView actorId="student-empty" initialAssignments={[]} />);
  await settle();
  assert.match(browser.document.body.textContent ?? "", /배정된 과제가 없습니다/u);
  assert.equal(browser.document.getElementById("assignment-heading")?.textContent, "자유 제출");
  await press("제출");
  const link = browser.document.getElementById("assignment-media-url")!;
  const text = browser.document.getElementById("assignment-text")!;
  assert.ok(browser.document.activeElement === link, "링크에 초점을 둔다");
  for (const field of [link, text]) {
    assert.equal(field.getAttribute("aria-invalid"), "true");
    assert.ok(field.getAttribute("aria-describedby")?.includes("assignment-empty-error"));
  }
  const setText = async (value: string) => {
    const setter = Object.getOwnPropertyDescriptor(browser.HTMLTextAreaElement.prototype, "value")?.set;
    await act(async () => {
      setter?.call(text, value);
      text.dispatchEvent(new browser.Event("input", { bubbles: true }));
    });
  };
  await setText("  ");
  assert.ok(browser.document.getElementById("assignment-empty-error"));
  await setText("연습 기록");
  assert.equal(browser.document.getElementById("assignment-empty-error"), null);
  assert.equal(link.hasAttribute("aria-invalid"), false);
  assert.equal(text.getAttribute("aria-describedby"), "assignment-text-help");
  await setText("");
});

test("assignment errors retain the URL and a failed refresh retries without resubmission", async (context) => {
  let submissions = 0;
  saveAssignment = async () => ({ error: "지원하지 않는 링크입니다." });
  context.after(() => { saveAssignment = async () => ({}); loadAssignments = async () => []; });
  await render(context, <AssignmentView actorId="student-1" initialAssignments={[]} />);
  await fill("assignment-media-url", "https://example.test/mix");
  await press("제출");
  assert.equal((browser.document.getElementById("assignment-media-url") as unknown as HTMLInputElement).value, "https://example.test/mix");
  saveAssignment = async () => { submissions++; return { success: true, id: "saved" }; };
  loadAssignments = async () => { throw new Error("offline"); };
  await fill("assignment-media-url", "https://youtu.be/aqz-KE-bpKQ");
  await press("제출");
  assert.equal((browser.document.getElementById("assignment-media-url") as unknown as HTMLInputElement).value, "");
  assert.match(browser.document.querySelector('[role="alert"]')?.textContent ?? "", /제출은 완료/);
  loadAssignments = async () => [];
  await press("목록 다시 불러오기");
  assert.equal(submissions, 1);
  assert.equal(browser.document.querySelector('[role="alert"]'), null);
});

test("a free submission sends text without a link, refuses an empty form locally, and clears after success", async (context) => {
  const submissions: { mediaUrl: string; text: string }[] = [];
  saveAssignment = async (_previous, data) => {
    submissions.push({ mediaUrl: String(data.get("mediaUrl")), text: String(data.get("text")) });
    return { success: true, id: "free-text" };
  };
  context.after(() => { saveAssignment = async () => ({}); loadAssignments = async () => []; });
  await render(context, <AssignmentView actorId="student-free" initialAssignments={[]} />);
  const textarea = browser.document.getElementById("assignment-text");
  assert.ok(textarea instanceof browser.HTMLTextAreaElement);
  assert.equal(browser.document.querySelector('label[for="assignment-text"]')?.textContent, "글 (선택)");
  await act(async () => { (textarea.form as unknown as HTMLFormElement).requestSubmit(); });
  await settle();
  assert.match(browser.document.querySelector('[role="alert"]')?.textContent ?? "", /링크나 글 중 하나 이상/u);
  assert.deepEqual(submissions, [], "빈 폼은 서버로 보내지 않는다");
  const setter = Object.getOwnPropertyDescriptor(browser.HTMLTextAreaElement.prototype, "value")?.set;
  await act(async () => {
    textarea.focus();
    setter?.call(textarea, "오늘 연습 기록");
    textarea.dispatchEvent(new browser.Event("input", { bubbles: true }));
  });
  await settle();
  assert.equal(browser.document.querySelector('[role="alert"]'), null, "입력하면 안내를 지운다");
  await act(async () => { (textarea.form as unknown as HTMLFormElement).requestSubmit(); });
  await settle();
  assert.deepEqual(submissions, [{ mediaUrl: "", text: "오늘 연습 기록" }]);
  assert.equal((browser.document.getElementById("assignment-text") as unknown as HTMLTextAreaElement).value, "");
  assert.match(browser.document.querySelector('[role="status"]')?.textContent ?? "", /제출했습니다/u);
});

test("a free submission resends the same operation id after a lost response and a new one after the text changes", async (context) => {
  const sent: { operationId: string; text: string }[] = [];
  let lose = true;
  saveAssignment = async (_previous, data) => {
    sent.push({ operationId: String(data.get("operationId") ?? ""), text: String(data.get("text")) });
    if (lose) throw new Error("connection lost");
    return { success: true, id: "free-retry" };
  };
  context.after(() => { saveAssignment = async () => ({}); loadAssignments = async () => []; });
  await render(context, <AssignmentView actorId="student-free-retry" initialAssignments={[]} />);
  const textarea = () => {
    const element = browser.document.getElementById("assignment-text");
    assert.ok(element instanceof browser.HTMLTextAreaElement);
    return element;
  };
  const setter = Object.getOwnPropertyDescriptor(browser.HTMLTextAreaElement.prototype, "value")?.set;
  const type = async (value: string) => {
    await act(async () => {
      textarea().focus();
      setter?.call(textarea(), value);
      textarea().dispatchEvent(new browser.Event("input", { bubbles: true }));
    });
    await settle();
  };
  const submit = async () => {
    await act(async () => { (textarea().form as unknown as HTMLFormElement).requestSubmit(); });
    await settle();
  };

  await type("오늘 연습 기록");
  await submit();
  assert.match(browser.document.querySelector('[role="alert"]')?.textContent ?? "", /제출 결과를 확인하지 못했습니다/u);
  assert.equal(textarea().value, "오늘 연습 기록", "입력은 그대로 남는다");
  await submit();
  assert.equal(sent.length, 2);
  assert.match(sent[0]!.operationId, /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/u, "작업 ID를 보낸다");
  assert.equal(sent[1]!.operationId, sent[0]!.operationId, "같은 내용을 다시 보내면 같은 작업 ID다");

  // 내용을 고치면 다른 제출이다.
  await type("오늘 연습 기록, 한 줄 더");
  lose = false;
  await submit();
  assert.equal(sent.length, 3);
  assert.notEqual(sent[2]!.operationId, sent[0]!.operationId);
  assert.match(sent[2]!.operationId, /^[0-9a-f-]{36}$/u);
});

test("a task submission Stann acknowledged shows 'Stann 확인함' and stays editable, while one with feedback is locked", async (context) => {
  const base = {
    title: "연습 일지", descriptionHtml: "<p>이번 주 연습</p>", submissionFormat: "TEXT" as const,
    dueAt: new Date(Date.now() + 86_400_000), occurrenceDate: null, recurrenceId: null, closedAt: null, version: 1, createdAt: new Date(),
  };
  const submission = (id: string, reviewedAt: Date | null) => ({ id, mediaUrl: null, textHtml: "<p>기록</p>", analysisJson: null, submittedAt: new Date(), updatedAt: null, reviewedAt, feedbackCount: 0 });
  await render(context, <AssignmentView actorId="student-ack" initialAssignments={[
    { id: "free-ack", taskId: null, taskTitle: null, mediaUrl: "https://youtu.be/aqz-KE-bpKQ", hasText: false, submittedAt: new Date(), reviewedAt: new Date(), feedbackCount: 0 },
  ]} initialTasks={[
    { ...base, id: "task-ack", submission: submission("sub-ack", new Date()) },
    { ...base, id: "task-open", title: "열린 과제", submission: submission("sub-open", null) },
    { ...base, id: "task-fb", title: "피드백 받은 과제", submission: { ...submission("sub-fb", null), feedbackCount: 1 } },
  ]} />);
  const rowText = (title: string) => [...browser.document.querySelectorAll("li")].find((li) => li.textContent?.includes(title))?.textContent ?? "";
  const ackRow = rowText("연습 일지");
  assert.match(ackRow, /Stann 확인함/u);
  assert.match(ackRow, /제출 수정/u, "확인함만 있는 제출은 고칠 수 있다(고치면 다시 피드백 대기)");
  assert.doesNotMatch(rowText("피드백 받은 과제"), /제출 수정/u, "피드백이 달린 제출은 잠긴다");
  const openRow = rowText("열린 과제");
  assert.match(openRow, /피드백 대기/u);
  assert.match(openRow, /제출 수정/u);
  assert.match(rowText("YouTube 링크"), /Stann 확인함/u, "자유 제출 목록도 확인함을 보인다");
});

test("a received text task submits only the text field, keeps the draft on failure, and refreshes the task list", async (context) => {
  const task = {
    id: "task-text", title: "연습 일지", descriptionHtml: "<p>이번 주 연습</p>", submissionFormat: "TEXT" as const,
    dueAt: new Date(Date.now() + 86_400_000), occurrenceDate: null, recurrenceId: null, closedAt: null, version: 1, createdAt: new Date(), submission: null,
  };
  const submissions: { taskId: string; text: string; mediaUrl: unknown }[] = [];
  saveTaskSubmission = async (taskId, _previous, data) => {
    submissions.push({ taskId, text: String(data.get("text")), mediaUrl: data.get("mediaUrl") });
    return submissions.length === 1 ? { error: "제출하지 못했습니다." } : { success: true, id: "submission-1" };
  };
  let taskLoads = 0;
  loadTasks = async () => {
    taskLoads++;
    return [{ ...task, submission: { id: "submission-1", mediaUrl: null, textHtml: "<p>BPM 맞추기</p>", analysisJson: null, submittedAt: new Date(), updatedAt: null, reviewedAt: null, feedbackCount: 0 } }];
  };
  context.after(() => { saveTaskSubmission = async () => ({}); loadTasks = async () => []; });
  await render(context, <AssignmentView actorId="student-task" initialAssignments={[]} initialTasks={[task]} />);
  assert.match(browser.document.body.textContent ?? "", /받은 과제/);
  assert.match(browser.document.body.textContent ?? "", /미제출/);
  await press("제출하기");
  assert.equal(browser.document.querySelector('input[name="mediaUrl"][type="url"]:not(#assignment-media-url)'), null, "글 과제는 링크 칸이 없다");
  const textarea = browser.document.getElementById("task-task-text-text");
  assert.ok(textarea instanceof browser.HTMLTextAreaElement);
  const setter = Object.getOwnPropertyDescriptor(browser.HTMLTextAreaElement.prototype, "value")?.set;
  await act(async () => {
    textarea.focus();
    setter?.call(textarea, "BPM 맞추기");
    textarea.dispatchEvent(new browser.Event("input", { bubbles: true }));
  });
  await settle();
  await act(async () => { (textarea.form as unknown as HTMLFormElement).requestSubmit(); });
  await settle();
  assert.match(browser.document.querySelector('[role="alert"]')?.textContent ?? "", /제출하지 못했습니다/);
  assert.equal((browser.document.getElementById("task-task-text-text") as unknown as HTMLTextAreaElement).value, "BPM 맞추기", "실패하면 쓴 글을 지우지 않는다");
  await act(async () => { (textarea.form as unknown as HTMLFormElement).requestSubmit(); });
  await settle();
  assert.deepEqual(submissions.map(({ taskId, text, mediaUrl }) => [taskId, text, mediaUrl]), [["task-text", "BPM 맞추기", null], ["task-text", "BPM 맞추기", null]]);
  assert.equal(taskLoads, 1);
  assert.match(browser.document.body.textContent ?? "", /피드백 대기/);
  assert.equal(browser.document.getElementById("task-task-text-text"), null, "제출 뒤 폼을 닫는다");
});

test("과제 목록은 계정에 임시 저장한 글을 \"작성 중\"·\"고치는 중\"과 이어 쓰기로 보인다", async (context) => {
  const draftAt = new Date("2026-11-23T12:40:00Z");
  const base = {
    descriptionHtml: "", occurrenceDate: null, recurrenceId: null, closedAt: null, version: 1, createdAt: new Date(),
    dueAt: new Date(Date.now() + 86_400_000),
  };
  const tasks = [
    { ...base, id: "draft-open", title: "연습 일지", submissionFormat: "TEXT" as const, submission: null, draftSavedAt: draftAt },
    { ...base, id: "draft-analysis", title: "믹스 분석", submissionFormat: "ANALYSIS" as const, submission: null, draftSavedAt: draftAt },
    {
      ...base, id: "draft-edit", title: "제출한 과제", submissionFormat: "TEXT" as const, draftSavedAt: draftAt,
      submission: { id: "sub-1", mediaUrl: null, textHtml: "<p>낸 글</p>", analysisJson: null, submittedAt: new Date(), updatedAt: null, reviewedAt: null, feedbackCount: 0 },
    },
    { ...base, id: "draft-none", title: "새 과제", submissionFormat: "TEXT" as const, submission: null, draftSavedAt: null },
  ];
  await render(context, <AssignmentView actorId="student-draft-list" initialAssignments={[]} initialTasks={tasks} />);
  const row = (id: string) => browser.document.getElementById(`task-row-${id}`);
  const rowText = (id: string) => row(id)?.textContent?.replace(/\s+/gu, " ") ?? "";
  assert.match(rowText("draft-open"), /작성 중 11\.23 21:40/u);
  assert.ok([...row("draft-open")!.querySelectorAll("button")].some((element) => element.textContent === "이어 쓰기"));
  assert.ok([...row("draft-analysis")!.querySelectorAll("a")].some((element) => element.textContent === "이어 쓰기"), "분석 쓰기 → 이어 쓰기");
  assert.match(rowText("draft-edit"), /고치는 중 11\.23 21:40/u);
  assert.ok([...row("draft-edit")!.querySelectorAll("button")].some((element) => element.textContent === "제출 수정"));
  assert.doesNotMatch(rowText("draft-none"), /작성 중|고치는 중/u);
  assert.ok([...row("draft-none")!.querySelectorAll("button")].some((element) => element.textContent === "제출하기"));
  const time = [...row("draft-open")!.querySelectorAll(".font-mono")].find((element) => element.textContent === "11.23 21:40");
  assert.ok(time, "시각은 Mono");
});

test("다른 기기에서 쓴 계정 사본은 이 기기에 올리지 않은 입력이 없으면 조용히 불러오고, 고친 글은 계정에 올린다", async (context) => {
  browser.localStorage.clear();
  context.after(() => browser.localStorage.clear());
  const saves: { key: string; payload: string; base: number | null }[] = [];
  getAccountDraft = async (key) => ({
    ok: true,
    draft: key === "task-submission:account-load"
      ? { payloadJson: JSON.stringify({ mediaUrl: "", text: "노트북에서 쓴 글" }), version: 3, updatedAt: new Date("2026-11-23T12:40:00Z") }
      : null,
  });
  saveAccountDraft = async (key, payload, base) => {
    saves.push({ key, payload, base });
    return { status: "saved", version: (base ?? 0) + 1, updatedAt: new Date("2026-11-23T12:45:00Z") };
  };
  context.after(() => {
    getAccountDraft = async () => ({ ok: true, draft: null });
    saveAccountDraft = async (_key, _payload, base) => ({ status: "saved", version: (base ?? 0) + 1, updatedAt: new Date() });
  });
  const task = {
    id: "account-load", title: "연습 일지", descriptionHtml: "", submissionFormat: "TEXT" as const,
    dueAt: null, occurrenceDate: null, recurrenceId: null, closedAt: null, version: 1, createdAt: new Date(), submission: null, draftSavedAt: new Date("2026-11-23T12:40:00Z"),
  };
  await render(context, <AssignmentView actorId="student-account-load" initialAssignments={[]} initialTasks={[task]} />);
  await press("이어 쓰기");
  await settle();
  const textarea = browser.document.getElementById("task-account-load-text") as unknown as HTMLTextAreaElement;
  assert.equal(textarea.value, "노트북에서 쓴 글");
  const status = () => browser.document.querySelector('[aria-label="임시 저장 상태"]')?.textContent?.replace(/\s+/gu, " ") ?? "";
  assert.match(status(), /다른 기기에서 쓴 내용을 불러왔습니다 ?· ?21:40/u);
  assert.equal(browser.document.querySelector('form [role="status"] button') === null, true, "고르는 줄이 없다");
  assert.equal(saves.length, 0, "불러온 글은 다시 올리지 않는다");

  const setter = Object.getOwnPropertyDescriptor(browser.HTMLTextAreaElement.prototype, "value")?.set;
  await act(async () => {
    textarea.focus();
    setter?.call(textarea, "노트북에서 쓴 글 + 폰에서 이어 씀");
    textarea.dispatchEvent(new browser.Event("input", { bubbles: true }) as unknown as Event);
  });
  await settle();
  assert.match(status(), /임시 저장 중/u);
  await act(async () => { await new Promise((resolve) => setTimeout(resolve, 1_600)); });
  await settle();
  assert.deepEqual(saves, [{ key: "task-submission:account-load", payload: JSON.stringify({ mediaUrl: "", text: "노트북에서 쓴 글 + 폰에서 이어 씀" }), base: 3 }]);
  assert.match(status(), /임시 저장됨 · 다른 기기에서도 이어 쓸 수 있어요 ?· ?21:45/u);
});

test("이 기기에도 올리지 않은 다른 입력이 있으면 고를 때까지 올리지 않고, 고르지 않은 쪽은 되살릴 수 있다", async (context) => {
  browser.localStorage.clear();
  context.after(() => browser.localStorage.clear());
  const saves: { payload: string; base: number | null }[] = [];
  const remote = { payloadJson: JSON.stringify({ mediaUrl: "", text: "노트북에서 쓴 다른 글이 아주 길게 이어지는 경우에도 앞부분만 보입니다 끝" }), version: 2, updatedAt: new Date("2026-11-23T12:40:00Z") };
  getAccountDraft = async (key) => ({ ok: true, draft: key.startsWith("task-submission:conflict-") ? remote : null });
  saveAccountDraft = async (key, payload, base) => {
    if (key.startsWith("task-submission:")) saves.push({ payload, base });
    return { status: "saved", version: (base ?? 0) + 1, updatedAt: new Date("2026-11-23T12:50:00Z") };
  };
  context.after(() => {
    getAccountDraft = async () => ({ ok: true, draft: null });
    saveAccountDraft = async (_key, _payload, base) => ({ status: "saved", version: (base ?? 0) + 1, updatedAt: new Date() });
  });
  const task = (id: string) => ({
    id, title: "연습 일지", descriptionHtml: "", submissionFormat: "TEXT" as const,
    dueAt: null, occurrenceDate: null, recurrenceId: null, closedAt: null, version: 1, createdAt: new Date(), submission: null, draftSavedAt: null,
  });
  const textOf = (id: string) => (browser.document.getElementById(`task-${id}-text`) as unknown as HTMLTextAreaElement | null)?.value;
  const conflictRow = () => [...browser.document.querySelectorAll('form [role="status"]')]
    .find((element) => element.textContent?.includes("이 기기의 내용과 다릅니다"));

  // ① 그 내용으로 이어 쓰기: 이 기기 글은 보관본으로 남아 되살릴 수 있다.
  browser.localStorage.setItem(
    createDocumentDraftKey("assignment-feedback", "student-conflict", "task-submission:conflict-a"),
    serializeFormDraft({ mediaUrl: "", text: "폰에서 쓰던 글" }),
  );
  const root = await render(context, <AssignmentView actorId="student-conflict" initialAssignments={[]} initialTasks={[task("conflict-a")]} />);
  await press("제출하기");
  await settle();
  assert.equal(textOf("conflict-a"), "폰에서 쓰던 글");
  const row = conflictRow();
  assert.ok(row, "고르는 줄");
  assert.match(row.textContent ?? "", /다른 기기에서 21:40에 쓴 내용이 있어요\. 이 기기의 내용과 다릅니다\./u);
  assert.match(row.textContent ?? "", /“노트북에서 쓴 다른 글이 아주 길게 이어지는 경우에도 앞부분만 보입니다…”/u);
  assert.equal(row.querySelector(".font-mono")?.textContent, "21:40");
  assert.equal(saves.length, 0, "고를 때까지 올리지 않는다");
  await press("그 내용으로 이어 쓰기");
  assert.equal(textOf("conflict-a"), JSON.parse(remote.payloadJson).text);
  assert.equal(conflictRow() === undefined, true, "고른 뒤에는 고르는 줄이 없다");
  assert.match(browser.document.body.textContent ?? "", /고르지 않은 이 기기에서 쓰던 내용/u);
  assert.equal(saves.length, 0, "계정 사본을 고르면 올릴 것이 없다");
  await press("되살리기");
  assert.equal(textOf("conflict-a"), "폰에서 쓰던 글");
  assert.match(browser.document.body.textContent ?? "", /고르지 않은 이 기기에서 쓰던 내용/u, "바꾼 쪽(계정 글)을 다시 보관한다");

  // ② 이 기기 내용 유지: 계정 사본 version을 기준으로 이 기기 글을 올리고, 덮인 계정 글은 보관본으로 남는다.
  await act(async () => root.render(<div />));
  saves.length = 0;
  browser.localStorage.setItem(
    createDocumentDraftKey("assignment-feedback", "student-conflict", "task-submission:conflict-b"),
    serializeFormDraft({ mediaUrl: "", text: "폰에서 쓰던 글 B" }),
  );
  await act(async () => root.render(<AssignmentView actorId="student-conflict" initialAssignments={[]} initialTasks={[task("conflict-b")]} />));
  await settle();
  await press("제출하기");
  await settle();
  assert.ok(conflictRow());
  await press("이 기기 내용 유지");
  await settle();
  assert.equal(textOf("conflict-b"), "폰에서 쓰던 글 B");
  assert.deepEqual(saves, [{ payload: JSON.stringify({ mediaUrl: "", text: "폰에서 쓰던 글 B" }), base: 2 }]);
  assert.match(browser.document.body.textContent ?? "", /고르지 않은 다른 기기에서 쓴 내용/u);
  await press("되살리기");
  assert.equal(textOf("conflict-b"), JSON.parse(remote.payloadJson).text);
});

test("failed login keeps the email and return target and moves focus to the password", async (context) => {
  const submitted: { email: string; callbackUrl: string }[] = [];
  login = async (_previous, data) => {
    submitted.push({ email: String(data.get("email")), callbackUrl: String(data.get("callbackUrl")) });
    return { error: "이메일 또는 비밀번호가 올바르지 않습니다.", email: String(data.get("email")) };
  };
  context.after(() => { login = async () => ({}); });
  await render(context, <LoginForm callbackUrl="https://portal.test/dashboard/qna/thread-1" />);
  await fill("email", "student@example.com");
  await fill("password", "wrong-password");
  await press("로그인");
  assert.deepEqual(submitted, [{ email: "student@example.com", callbackUrl: "https://portal.test/dashboard/qna/thread-1" }]);
  assert.equal(inputValue("email"), "student@example.com");
  assert.match(browser.document.querySelector('[role="alert"]')?.textContent ?? "", /올바르지 않습니다/u);
  assert.equal(browser.document.activeElement, browser.document.getElementById("password"));
});

test("community shows the server-loaded list first and explains a board without channels", async (context) => {
  const requests: string[] = [];
  loadCommunityPage = async ({ boardType, category }) => {
    requests.push(boardType === "GENERAL" ? `GENERAL:${category}` : boardType);
    return { posts: [], nextCursor: null };
  };
  context.after(() => { loadCommunityPage = async () => ({ posts: [], nextCursor: null }); });
  const category = { id: "category-1", slug: "general", name: "자유", description: null, sortOrder: 0, createdAt: null };
  const post = {
    id: "post-1", authorId: "student-1", category: "general", boardType: "GENERAL" as const, isPinned: false,
    mediaUrl: null, mediaObjectId: null, title: "레슨 후기", contentHtml: "<p>오늘 배운 것</p>",
    createdAt: new Date(), updatedAt: new Date(), deletedAt: null, version: 1,
    authorName: "학생", commentCount: 2, readCount: null,
  };
  const previousUrl = browser.location.href;
  context.after(() => browser.history.replaceState({}, "", previousUrl));
  browser.history.replaceState({}, "", "/community?boardType=GENERAL&category=general");
  const root = await render(context, <CommunityClient isAdmin={false} initial={{ boardType: "GENERAL", category: "general", categories: [category], posts: [post], nextCursor: null }} />);
  assert.match(browser.document.body.textContent ?? "", /레슨 후기/u);
  assert.doesNotMatch(browser.document.body.textContent ?? "", /아직 게시물이 없습니다/u);
  assert.equal(requests.length, 0, "server list is not fetched again on mount");
  assert.match(browser.document.body.textContent ?? "", /댓글 2/u, "the list row shows the comment count");
  // 게시판과 자유 게시판 채널은 한 줄(nav)에 있다. 채널 칩 줄을 따로 두지 않는다.
  assert.equal(browser.document.querySelector('[role="group"][aria-label="채널"]'), null);
  assert.equal(
    [...browser.document.querySelectorAll('nav[aria-label="게시판"] a')].find((anchor) => anchor.textContent === "#자유")?.getAttribute("aria-current"),
    "page",
  );

  // 게시판 탭은 주소를 가진 링크다. 같은 화면에서 주소만 바꾸고 목록을 다시 읽는다.
  const openBoard = async (label: string) => {
    const tab = [...browser.document.querySelectorAll('nav[aria-label="게시판"] a')].find((anchor) => anchor.textContent === label);
    assert.ok(tab, `board tab: ${label}`);
    await act(async () => { tab.dispatchEvent(new browser.MouseEvent("click", { button: 0, bubbles: true, cancelable: true })); });
    await settle();
  };
  await openBoard("믹스셋");
  assert.deepEqual(requests, ["FEEDBACK"]);
  assert.equal(new URL(browser.location.href).searchParams.get("boardType"), "FEEDBACK");
  assert.equal([...browser.document.querySelectorAll('nav[aria-label="게시판"] a')].find((anchor) => anchor.textContent === "믹스셋")?.getAttribute("aria-current"), "page");
  assert.match(browser.document.body.textContent ?? "", /공유된 믹스셋이 없습니다/u);

  // 응답 전에 이미 받은 목록으로 돌아오면 취소된 요청 때문에 skeleton에 머물지 않는다.
  const pendingAnnouncements = Promise.withResolvers<Awaited<ReturnType<typeof loadCommunityPage>>>();
  loadCommunityPage = async ({ boardType }) => { requests.push(boardType); return pendingAnnouncements.promise; };
  await openBoard("공지");
  assert.ok(browser.document.querySelector('[aria-label="게시물을 불러오는 중"]'));
  await openBoard("믹스셋");
  assert.equal(browser.document.querySelector('[aria-label="게시물을 불러오는 중"]'), null);
  assert.match(browser.document.body.textContent ?? "", /공유된 믹스셋이 없습니다/u);
  pendingAnnouncements.resolve({ posts: [], nextCursor: null });
  await settle();
  assert.match(browser.document.body.textContent ?? "", /공유된 믹스셋이 없습니다/u);

  browser.history.replaceState({}, "", "/community");
  await act(async () => root.render(<CommunityClient key="empty" isAdmin initial={{ boardType: "GENERAL", category: "", categories: [], posts: [], nextCursor: null }} />));
  await settle();
  assert.ok([...browser.document.querySelectorAll("a")].some((anchor) => anchor.getAttribute("href") === "/dashboard/admin/categories" && anchor.textContent === "채널 추가하기"));
  assert.equal([...browser.document.querySelectorAll("a")].some((anchor) => anchor.textContent === "새 글"), false);
});

test("공지 고정을 바꾸면 목록을 다시 받아 표시와 version이 맞고, 이어서 다시 바꿔도 충돌하지 않는다", async (context) => {
  const pinCalls: unknown[][] = [];
  const announcement = (isPinned: boolean, version: number) => ({
    id: "notice-1", authorId: "admin-1", category: "", boardType: "ANNOUNCEMENT" as const, isPinned,
    mediaUrl: null, mediaObjectId: null, title: "휴강 안내", contentHtml: "<p>다음 주는 쉽니다</p>",
    createdAt: new Date(), updatedAt: new Date(), deletedAt: null, version, authorName: "Stann", commentCount: 0, readCount: null,
  });
  // 서버는 고정을 바꿀 때마다 version을 올린다.
  let stored = announcement(false, 1);
  togglePin = async (...args) => {
    pinCalls.push(args);
    if (args[3] !== stored.version) return { success: false, error: "다른 화면에서 이 게시물이 먼저 변경되었습니다." };
    stored = announcement(args[1], stored.version + 1);
    return { success: true };
  };
  loadCommunityPage = async () => ({ posts: [stored], nextCursor: null });
  context.after(() => {
    togglePin = async () => ({ success: true });
    loadCommunityPage = async () => ({ posts: [], nextCursor: null });
  });
  const previousUrl = browser.location.href;
  context.after(() => browser.history.replaceState({}, "", previousUrl));
  browser.history.replaceState({}, "", "/community?boardType=ANNOUNCEMENT");
  await render(context, <CommunityClient isAdmin initial={{ boardType: "ANNOUNCEMENT", category: "", categories: [], posts: [stored], nextCursor: null }} />);

  await press("고정: 휴강 안내");
  assert.ok(button("고정 해제: 휴강 안내"), "고정한 뒤에는 고정 해제로 보인다");
  await press("고정 해제: 휴강 안내");
  assert.ok(button("고정: 휴강 안내"));
  assert.deepEqual(pinCalls.map((args) => [args[1], args[3]]), [[true, 1], [false, 2]], "두 번째 변경은 새 version으로 보낸다");
  assert.equal(browser.document.querySelector('[role="alert"]'), null);
});

test("community load-more appends the next page once and stops at the last page", async (context) => {
  const cursors: (string | null | undefined)[] = [];
  const makePost = (index: number) => ({
    id: `post-${index}`, authorId: "student-1", category: "general", boardType: "GENERAL" as const, isPinned: false,
    mediaUrl: null, mediaObjectId: null, title: `기록 ${index}`, contentHtml: "<p>본문</p>",
    createdAt: new Date(), updatedAt: new Date(), deletedAt: null, version: 1, authorName: "학생", commentCount: 0, readCount: null,
  });
  loadCommunityPage = async ({ cursor }) => {
    cursors.push(cursor);
    // 같은 게시물이 다시 와도 한 번만 보인다.
    return { posts: [makePost(2), makePost(3)], nextCursor: null };
  };
  context.after(() => { loadCommunityPage = async () => ({ posts: [], nextCursor: null }); });
  const previousUrl = browser.location.href;
  context.after(() => browser.history.replaceState({}, "", previousUrl));
  browser.history.replaceState({}, "", "/community?boardType=GENERAL&category=general");
  const category = { id: "category-1", slug: "general", name: "자유", description: null, sortOrder: 0, createdAt: null };
  await render(context, <CommunityClient isAdmin={false} initial={{ boardType: "GENERAL", category: "general", categories: [category], posts: [makePost(1), makePost(2)], nextCursor: "cursor-1" }} />);
  assert.match(browser.document.getElementById("community-list-count")?.textContent ?? "", /2개/u);
  await press("게시물 더 보기");
  assert.deepEqual(cursors, ["cursor-1"]);
  const titles = [...browser.document.querySelectorAll("a")].map((anchor) => anchor.textContent ?? "").filter((text) => text.includes("기록"));
  assert.equal(titles.length, 3, "post-2 is not duplicated");
  assert.equal(browser.document.getElementById("community-list-count"), null, "no more button after the last page");
});

test("a submission without feedback is deleted only after a cancel-first confirmation", async (context) => {
  const requests: string[] = [];
  removeAssignment = async (assignmentId) => {
    requests.push(assignmentId);
    return requests.length === 1
      ? { success: false, error: "피드백이 등록된 제출은 삭제할 수 없습니다. 필요하면 Stann에게 문의해 주세요." }
      : { success: true };
  };
  context.after(() => { removeAssignment = async () => ({ success: true }); routerReplacements.length = 0; });
  const listHref = "/dashboard/student?section=workspace&view=assignments";
  // 목록 행은 상세(타임라인 피드백) 화면으로 이동하고, 삭제는 상세 화면에서 한다.
  const root = await render(context, <AssignmentView actorId="student-1" initialAssignments={[{ id: "mistake", taskId: null, taskTitle: null, mediaUrl: "https://youtu.be/aqz-KE-bpKQ", hasText: false, submittedAt: new Date(), reviewedAt: null, feedbackCount: 0 }]} />);
  const listItem = [...browser.document.querySelectorAll("a")].find((element) => element.textContent?.includes("YouTube 링크"));
  assert.equal(listItem?.getAttribute("href"), `/dashboard/student/assignments/mistake?returnTo=${encodeURIComponent(listHref)}`);
  const detail = (feedbackList: { id: string; timeMarker: number; content: string; createdAt: Date | null }[], reviewedAt: Date | null = null) => (
    <AssignmentDetailClient
      assignmentId="mistake" actorId="student-1" mediaUrl="https://youtu.be/aqz-KE-bpKQ" textHtml={null} analysis={null} task={null} feedbackList={feedbackList} reviewedAt={reviewedAt}
      isAdmin={false} deleteReturnTo={listHref} title="YouTube 링크" submittedLabel="2026년 10월 18일 19:05 제출"
      submittedLabelShort="10월 18일 19:05 제출" breadcrumb={{ href: listHref, label: "과제" }} returnTo={listHref}
    />
  );
  await act(async () => root.render(detail([{ id: "reviewed", timeMarker: 90, content: "전환을 늦춰 보세요.", createdAt: null }])));
  assert.equal([...browser.document.querySelectorAll("button")].some((element) => element.textContent === "제출 삭제"), false, "a reviewed submission offers no deletion");
  await act(async () => root.render(detail([], new Date())));
  assert.equal([...browser.document.querySelectorAll("button")].some((element) => element.textContent === "제출 삭제"), false, "a submission Stann acknowledged offers no deletion");
  await act(async () => root.render(detail([])));
  await press("제출 삭제");
  assert.equal(browser.document.activeElement?.textContent, "취소", "focus starts on the safe choice");
  assert.deepEqual(requests, []);
  await press("취소");
  assert.equal(browser.document.activeElement?.textContent, "제출 삭제", "cancel returns focus to the trigger");
  assert.equal(browser.document.querySelector('[aria-label="제출 삭제 확인"]'), null);
  await press("제출 삭제");
  await press("삭제");
  assert.match(browser.document.querySelector('[role="alert"]')?.textContent ?? "", /피드백이 등록된 제출/u);
  assert.ok(browser.document.querySelector('[aria-label="제출 삭제 확인"]'), "the confirmation stays open after a refusal");
  assert.deepEqual(routerReplacements, []);
  await press("삭제");
  assert.deepEqual(requests, ["mistake", "mistake"]);
  assert.deepEqual(routerReplacements, [listHref], "a confirmed deletion returns to the list, which reloads without the submission");
});

test("a free submission without feedback is edited in place from the detail view with its current link and text", async (context) => {
  const requests: { id: string; mediaUrl: string; text: string }[] = [];
  editFreeSubmission = async (assignmentId, _previous, data) => {
    requests.push({ id: assignmentId, mediaUrl: String(data.get("mediaUrl")), text: String(data.get("text")) });
    return { success: true, id: assignmentId };
  };
  context.after(() => { editFreeSubmission = async () => ({ error: "테스트 미설정" }); });
  const listHref = "/dashboard/student?section=workspace&view=assignments";
  const detail = (feedbackList: { id: string; timeMarker: number | null; content: string; createdAt: Date | null }[], task: null | { id: string; title: string; descriptionHtml: string; formatLabel: string; dueLabel: string | null; late: boolean } = null, reviewedAt: Date | null = null) => (
    <AssignmentDetailClient
      assignmentId="free-1" actorId="student-edit" mediaUrl={null} textHtml={"<p>첫 문단</p><p>둘째 &lt;문단&gt;</p>"} analysis={null} task={task} feedbackList={feedbackList} reviewedAt={reviewedAt}
      isAdmin={false} deleteReturnTo={listHref} title="글 제출" submittedLabel="2026년 10월 18일 19:05 제출"
      submittedLabelShort="10월 18일 19:05 제출" breadcrumb={{ href: listHref, label: "과제" }} returnTo={listHref}
    />
  );
  const root = await render(context, detail([{ id: "reviewed", timeMarker: null, content: "좋아요", createdAt: null }]));
  const hasEditButton = () => [...browser.document.querySelectorAll("button")].some((element) => element.textContent === "제출 수정");
  assert.equal(hasEditButton(), false, "피드백이 달린 제출은 고칠 수 없다");
  await act(async () => root.render(detail([], { id: "task-1", title: "글 과제", descriptionHtml: "", formatLabel: "글", dueLabel: null, late: false })));
  const taskEditLink = () => [...browser.document.querySelectorAll("a")].find((element) => element.textContent === "제출 수정");
  assert.equal(hasEditButton(), false, "과제 제출은 이 화면이 아니라 과제 목록의 제출 폼에서 고친다");
  assert.equal(taskEditLink()?.getAttribute("href"), "/dashboard/student?section=workspace&view=assignments&task=task-1", "과제 제출의 제출 수정은 그 과제 폼을 펼친 목록으로 간다");
  await act(async () => root.render(detail([], null, new Date())));
  assert.ok(hasEditButton(), "Stann이 확인한 자유 제출도 고칠 수 있다");
  assert.match(browser.document.body.textContent ?? "", /고치면 다시 피드백 대기로 돌아갑니다/u);
  await act(async () => root.render(detail([], { id: "task-1", title: "글 과제", descriptionHtml: "", formatLabel: "글", dueLabel: null, late: false }, new Date())));
  assert.ok(taskEditLink(), "확인한 과제 제출도 고칠 수 있다");
  assert.match(browser.document.body.textContent ?? "", /고치면 다시 피드백 대기로 돌아갑니다/u);
  await act(async () => root.render(detail([{ id: "reviewed", timeMarker: null, content: "좋아요", createdAt: null }], { id: "task-1", title: "글 과제", descriptionHtml: "", formatLabel: "글", dueLabel: null, late: false })));
  assert.equal(taskEditLink(), undefined, "피드백이 달린 과제 제출은 고칠 수 없다");
  await act(async () => root.render(detail([])));
  await press("제출 수정");
  await settle();
  const textarea = browser.document.getElementById("free-submission-free-1-text") as unknown as HTMLTextAreaElement;
  assert.equal(textarea.value, "첫 문단\n\n둘째 <문단>");
  assert.equal((browser.document.getElementById("free-submission-free-1-media-url") as unknown as HTMLInputElement).value, "");
  await press("수정 저장");
  await settle();
  assert.deepEqual(requests, [{ id: "free-1", mediaUrl: "", text: "첫 문단\n\n둘째 <문단>" }]);
  assert.equal(browser.document.getElementById("free-submission-free-1-text"), null, "저장 뒤 폼을 닫는다");
  assert.ok(hasEditButton());
});

test("admin module edit keeps input on refusal and returns focus to the row after saving", async (context) => {
  const requests: [string, string, string | null, string | null][] = [];
  editModule = async (moduleId, studentId, _previous, data) => {
    requests.push([moduleId, studentId, data.get("weekNum") as string | null, data.get("title") as string | null]);
    return requests.length === 1 ? { error: "주차는 1부터 520 사이의 정수로 입력해 주세요." } : { success: true };
  };
  context.after(() => { editModule = async () => ({ success: true }); });
  await render(context, <OverviewTab studentId="student-1" showCurriculum lessons={[]} modules={[{ id: "module-1", weekNum: 1, title: "비트 매칭", isCompleted: true }]} />);
  await press("비트 매칭 모듈 수정");
  assert.equal(browser.document.activeElement, browser.document.getElementById("module-edit-module-1-title"));
  await fill("module-edit-module-1-title", "EQ 전환");
  await press("저장");
  assert.match(browser.document.querySelector('[role="alert"]')?.textContent ?? "", /주차는/u);
  assert.equal((browser.document.getElementById("module-edit-module-1-title") as unknown as HTMLInputElement).value, "EQ 전환");
  await press("저장");
  await act(async () => { await new Promise((resolve) => browser.requestAnimationFrame(() => resolve(undefined))); });
  assert.deepEqual(requests, [["module-1", "student-1", "1", "EQ 전환"], ["module-1", "student-1", "1", "EQ 전환"]]);
  assert.equal(browser.document.getElementById("module-edit-module-1-title"), null);
  assert.equal(browser.document.activeElement, browser.document.getElementById("module-edit-trigger-module-1"));
});

test("password change keeps typed values on a refused field and confirms success without leaving secrets", async (context) => {
  const submitted: string[] = [];
  changePassword = async (_previous, data) => {
    submitted.push(String(data.get("currentPassword")));
    return submitted.length === 1
      ? { error: "현재 비밀번호가 올바르지 않습니다.", field: "currentPassword" }
      : { success: true };
  };
  context.after(() => { changePassword = async () => ({ success: true }); });
  await render(context, <PasswordChangeControl />);
  await press("비밀번호 변경");
  const inputs = () => [...browser.document.querySelectorAll('[role="dialog"] input[type="password"]')]
    .filter((element) => element instanceof browser.HTMLInputElement) as InstanceType<typeof browser.HTMLInputElement>[];
  assert.equal(inputs().length, 3);
  const setter = Object.getOwnPropertyDescriptor(browser.HTMLInputElement.prototype, "value")?.set;
  for (const [index, value] of ["wrong-password", "second-password", "second-password"].entries()) {
    await act(async () => {
      setter?.call(inputs()[index], value);
      inputs()[index].dispatchEvent(new browser.Event("input", { bubbles: true }));
    });
  }
  const submit = () => browser.document.querySelector('[role="dialog"] button[type="submit"]') as InstanceType<typeof browser.HTMLButtonElement>;
  await act(async () => submit().click());
  await settle();
  assert.match(browser.document.querySelector('[role="dialog"] [role="alert"]')?.textContent ?? "", /현재 비밀번호가 올바르지 않습니다/u);
  assert.equal(browser.document.activeElement, inputs()[0]);
  assert.equal(inputs()[0].getAttribute("aria-invalid"), "true");
  assert.deepEqual(inputs().map((input) => input.value), ["wrong-password", "second-password", "second-password"]);

  await act(async () => {
    setter?.call(inputs()[0], "first-password");
    inputs()[0].dispatchEvent(new browser.Event("input", { bubbles: true }));
  });
  await act(async () => submit().click());
  await settle();
  assert.deepEqual(submitted, ["wrong-password", "first-password"]);
  assert.match(browser.document.querySelector('[role="dialog"] [role="status"]')?.textContent ?? "", /비밀번호를 변경했습니다/u);
  assert.equal(inputs().length, 0, "the success view no longer holds the typed passwords");
});

test("required password change asks for the temporary password and enters the portal once saved", async (context) => {
  const submitted: string[][] = [];
  changePassword = async (_previous, data) => {
    submitted.push(["currentPassword", "newPassword", "confirmPassword"].map((name) => String(data.get(name))));
    return { success: true };
  };
  context.after(() => { changePassword = async () => ({ success: true }); });
  let entered = 0;
  await render(context, <PasswordChangeForm variant="required" accountEmail="student@example.test" onDone={() => { entered += 1; }} />);
  const labels = [...browser.document.querySelectorAll("label")].map((label) => label.textContent);
  assert.deepEqual(labels, ["임시 비밀번호", "새 비밀번호", "새 비밀번호 확인"]);
  // 암호 관리자가 새 비밀번호를 이 계정으로 저장하도록 보이지 않는 사용자 이름 칸을 둔다.
  const username = browser.document.querySelector('form input[autocomplete="username"]');
  assert.ok(username instanceof browser.HTMLInputElement);
  assert.equal(username.value, "student@example.test");
  assert.equal(username.hidden, true);
  for (const [name, value] of [["currentPassword", "abcd-efgh-jkmn"], ["newPassword", "my-new-password"], ["confirmPassword", "my-new-password"]]) {
    await fill(name, value);
  }
  await press("새 비밀번호 저장");
  assert.deepEqual(submitted, [["abcd-efgh-jkmn", "my-new-password", "my-new-password"]]);
  assert.match(browser.document.querySelector('[role="status"]')?.textContent ?? "", /새 비밀번호를 저장했습니다\. 포탈로 이동합니다/u);
  assert.equal(browser.document.querySelectorAll('input[type="password"]').length, 0);
  assert.equal(entered, 1, "the saved login opens the portal without another click");
  await settle();
  assert.equal(entered, 1, "re-renders never navigate twice");
});

test("student password reset confirms first and shows the temporary password only once", async (context) => {
  const issued: string[] = [];
  resetPassword = async (studentId) => { issued.push(studentId); return `temp-${issued.length}`; };
  context.after(() => { resetPassword = async () => "abcd-efgh-jkmn"; });

  const root = await render(context, <StudentPasswordResetControl studentId="student-1" />);
  await press("임시 비밀번호 발급");
  assert.deepEqual(issued, [], "issuing expires the student's password, so it never runs on the first click");
  assert.equal(browser.document.activeElement?.textContent, "취소");
  assert.match(browser.document.body.textContent ?? "", /모든 기기의 로그인이 즉시 만료됩니다/u);
  await press("임시 비밀번호 발급 확인");
  assert.deepEqual(issued, ["student-1"]);
  assert.equal(browser.document.querySelector("code")?.textContent, "temp-1");
  button("임시 비밀번호 다시 발급");

  await act(async () => root.render(<StudentPasswordResetControl key="pending" studentId="student-2" changePending />));
  assert.equal(browser.document.querySelector("code"), null, "a reloaded screen never shows an earlier temporary password");
  assert.match(browser.document.body.textContent ?? "", /학생이 아직 바꾸지 않았습니다/u);
  await press("임시 비밀번호 다시 발급");
  await press("임시 비밀번호 발급 확인");
  assert.deepEqual(issued, ["student-1", "student-2"]);
  assert.equal(browser.document.querySelector("code")?.textContent, "temp-2");
});

test("creating a student shows the signup link once and starts a fresh form for the next student", async (context) => {
  const submitted: string[][] = [];
  createStudentAction = async (_previous, data) => {
    submitted.push([String(data.get("displayName")), String(data.get("email")), String(data.get("password"))]);
    return { created: { studentId: "student-9", displayName: "민지", email: "minji@example.com", invitePath: "/invite#student-9.secret-value", emailStatus: "sent" } };
  };
  context.after(() => { createStudentAction = async () => ({}); });
  await render(context, <NewStudentPage />);
  assert.equal(browser.document.querySelector('input[name="password"]'), null, "the admin never sets the student's password");
  await fill("displayName", "민지");
  await fill("email", "minji@example.com");
  await press("계정 만들고 초대");
  assert.deepEqual(submitted, [["민지", "minji@example.com", "null"]]);
  assert.equal(browser.document.querySelector("code")?.textContent, "https://portal.test/invite#student-9.secret-value");
  assert.match(browser.document.body.textContent ?? "", /minji@example\.com로 가입 링크를 보냈습니다/u, "메일을 보냈다고 알리고 링크도 남긴다");
  assert.equal(browser.document.activeElement?.id, "created-student-heading");
  const detail = [...browser.document.querySelectorAll("a")].find((link) => link.textContent === "학생 상세로 이동");
  assert.equal(detail?.getAttribute("href"), "/dashboard/admin/students/student-9?tab=overview");
  await press("다른 수강생 추가");
  assert.equal(browser.document.querySelector("code"), null, "the link is not shown again");
  assert.equal((browser.document.getElementById("displayName") as InstanceType<typeof browser.HTMLInputElement> | null)?.value, "");
});

test("signup link checks the token, lets the student set a password and enters the portal once", async (context) => {
  const statusCalls: string[] = [];
  const submitted: string[][] = [];
  inviteStatus = async (token) => { statusCalls.push(token); return { status: "valid", displayName: "민지", email: "minji@example.com" }; };
  completeInviteAction = async (_previous, data) => {
    submitted.push(["token", "newPassword", "confirmPassword"].map((name) => String(data.get(name))));
    return submitted.length === 1 ? { error: "비밀번호 확인이 일치하지 않습니다.", field: "confirmPassword" } : { success: true };
  };
  context.after(() => {
    inviteStatus = async () => ({ status: "invalid" });
    completeInviteAction = async () => ({ success: true });
  });
  let entered = 0;
  await render(context, <InviteSignup readToken={() => "student-9.secret-value"} onSignedIn={() => { entered += 1; }} />);
  assert.deepEqual(statusCalls, ["student-9.secret-value"]);
  assert.match(browser.document.querySelector("h1")?.textContent ?? "", /민지님, 환영합니다/u);
  assert.match(browser.document.body.textContent ?? "", /minji@example\.com/u);
  const passwordInputs = () => [...browser.document.querySelectorAll('input[type="password"]')] as InstanceType<typeof browser.HTMLInputElement>[];
  await fill(passwordInputs()[0].id, "minji-pass-1");
  await fill(passwordInputs()[1].id, "different-1");
  await press("가입 완료");
  assert.equal(browser.document.activeElement, passwordInputs()[1]);
  assert.equal(passwordInputs()[1].getAttribute("aria-invalid"), "true");
  await fill(passwordInputs()[1].id, "minji-pass-1");
  await press("가입 완료");
  assert.deepEqual(submitted.at(-1), ["student-9.secret-value", "minji-pass-1", "minji-pass-1"]);
  assert.match(browser.document.querySelector('[role="status"]')?.textContent ?? "", /가입을 마쳤습니다/u);
  assert.equal(entered, 1);
  await settle();
  assert.equal(entered, 1);
});

test("signup link explains an expired or missing token without showing the form", async (context) => {
  inviteStatus = async () => ({ status: "expired" });
  context.after(() => { inviteStatus = async () => ({ status: "invalid" }); });
  const root = await render(context, <InviteSignup readToken={() => "student-9.old"} onSignedIn={() => undefined} />);
  assert.equal(browser.document.querySelector("h1")?.textContent, "가입 링크가 만료됐습니다");
  assert.equal(browser.document.querySelector('input[type="password"]'), null);
  assert.equal(browser.document.activeElement, browser.document.querySelector("h1"));
  await act(async () => root.render(<InviteSignup key="missing" readToken={() => ""} onSignedIn={() => undefined} />));
  await settle();
  assert.equal(browser.document.querySelector("h1")?.textContent, "가입 링크를 열 수 없습니다");
});

test("signup link reissue confirms first while a link is live and shows the new link once", async (context) => {
  const issued: string[] = [];
  reissueInvite = async (studentId) => { issued.push(studentId); return { invitePath: `/invite#${studentId}.new-${issued.length}`, email: "student@example.com", emailStatus: issued.length === 1 ? "sent" : "failed" }; };
  context.after(() => { reissueInvite = async () => ({ invitePath: "/invite#student-1.secret", email: "student@example.com", emailStatus: "sent" }); });
  const root = await render(context, <StudentInviteControl studentId="student-live" expiresAt={new Date("2026-10-21T03:00:00.000Z")} expired={false} />);
  assert.match(browser.document.body.textContent ?? "", /10월 21일/u);
  await press("가입 링크 다시 발급");
  assert.deepEqual(issued, [], "a live link is not broken on the first click");
  assert.equal(browser.document.activeElement?.textContent, "취소");
  await press("가입 링크 다시 발급 확인");
  assert.equal(browser.document.querySelector("code")?.textContent, "https://portal.test/invite#student-live.new-1");
  assert.match(browser.document.body.textContent ?? "", /student@example\.com로 가입 링크를 보냈습니다/u);

  await act(async () => root.render(<StudentInviteControl key="expired" studentId="student-old" expiresAt={new Date("2026-10-01T03:00:00.000Z")} expired />));
  assert.match(browser.document.body.textContent ?? "", /가입 링크가 만료됐습니다/u);
  await press("가입 링크 다시 발급");
  assert.deepEqual(issued, ["student-live", "student-old"], "an expired link has nothing to break, so it is issued directly");
  assert.match(browser.document.body.textContent ?? "", /메일을 보내지 못했습니다\. 아래 링크를 학생에게 직접 전달해 주세요/u, "a failed email still leaves the link to hand over");
});

test("confirm panel starts on cancel, closes on Escape, and stays open only while the confirmed action runs", async (context) => {
  const { ConfirmPanel, useConfirmAction } = confirmActionModule;
  let runs = 0;
  let release: () => void = () => undefined;
  function Harness() {
    const confirm = useConfirmAction();
    const [isPending, startTransition] = useTransition();
    return <div>
      <button type="button" aria-expanded={confirm.isOpen} onClick={(event) => confirm.request(event.currentTarget)}>위험 작업</button>
      {confirm.isOpen ? <ConfirmPanel confirm={confirm} message="되돌릴 수 없습니다." confirmLabel="작업 확인" pendingLabel="처리 중..." pending={isPending}
        onConfirm={() => startTransition(async () => {
          runs += 1;
          await new Promise<void>((resolve) => { release = resolve; });
        })} /> : null}
    </div>;
  }
  await render(context, <Harness />);
  const panel = () => browser.document.querySelector('[role="group"][aria-labelledby]');

  await press("위험 작업");
  assert.equal(browser.document.activeElement?.textContent, "취소");
  assert.equal(button("위험 작업").getAttribute("aria-expanded"), "true");
  await act(async () => {
    browser.document.activeElement?.dispatchEvent(new browser.KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
  });
  assert.equal(panel(), null);
  assert.equal(browser.document.activeElement, button("위험 작업"), "Esc returns focus to the trigger");
  assert.equal(runs, 0);

  await press("위험 작업");
  await press("작업 확인");
  assert.equal(runs, 1);
  assert.ok(panel(), "the confirmation stays visible while the action is pending");
  assert.equal(button("처리 중...").disabled, true);
  assert.equal(button("취소").disabled, true);
  await act(async () => release());
  await settle();
  assert.equal(panel(), null);
  assert.equal(browser.document.activeElement, button("위험 작업"));
});

test("calendar feed replacement asks before expiring the student's existing subscription", async (context) => {
  const issued: string[] = [];
  issueFeedUrl = async (studentId) => { issued.push(studentId); return `/api/calendar/feed?token=token-${issued.length}`; };
  context.after(() => { issueFeedUrl = async () => "/api/calendar/feed?token=test"; });

  const first = await render(context, <CalendarFeedControl studentId="new-student" issuedAt={null} />);
  assert.match(browser.document.body.textContent ?? "", /캘린더 구독발급 전/u);
  await press("구독 URL 발급");
  assert.deepEqual(issued, ["new-student"], "a first URL has no subscription to break");
  assert.equal(browser.document.querySelector("code")?.textContent, "https://portal.test/api/calendar/feed?token=token-1");
  await press("구독 URL 다시 발급");
  assert.deepEqual(issued, ["new-student"], "replacing the URL just issued also asks first");
  await press("취소");

  await act(async () => first.render(<CalendarFeedControl key="subscribed" studentId="subscribed-student" issuedAt={new Date("2026-10-01T01:30:00.000Z")} />));
  assert.match(browser.document.body.textContent ?? "", /10월 1일 발급 · 사용 중/u);
  assert.equal(browser.document.querySelector("code"), null, "a reloaded screen never shows the earlier URL");
  await press("구독 URL 다시 발급");
  assert.deepEqual(issued, ["new-student"]);
  assert.equal(browser.document.activeElement?.textContent, "취소");
  await press("구독 URL 다시 발급 확인");
  assert.deepEqual(issued, ["new-student", "subscribed-student"]);
  assert.equal(browser.document.querySelector("code")?.textContent, "https://portal.test/api/calendar/feed?token=token-2");
});

test("admin overview guide section saves each choice at once, in click order, and falls back to the saved value on failure", async (context) => {
  const calls: string[] = [];
  let failNext = false;
  guideAccessActions = {
    ...guideAccessDefaults,
    getStudentGuideAccess: async () => {
      calls.push("read");
      return { setting: "SELECTED", pageIds: ["guide-1"], pages: [{ id: "guide-1", title: "장비 소개" }, { id: "guide-2", title: "음원 관리" }] };
    },
    setStudentGuideAccessSetting: async (studentId, setting) => {
      calls.push(`setting:${studentId}:${setting}`);
      return { ok: true };
    },
    setStudentGuideAccessPage: async (studentId, pageId, open) => {
      calls.push(`page:${studentId}:${pageId}:${open}`);
      if (!failNext) return { ok: true };
      failNext = false;
      return { ok: false, error: "가이드 페이지를 찾을 수 없습니다. 이미 삭제되었을 수 있습니다." };
    },
  };
  context.after(() => { guideAccessActions = { ...guideAccessDefaults }; });

  await render(context, <OverviewTab
    studentId="student-1"
    modules={[]}
    lessons={[]}
    guideAccess={{ setting: "CLOSED", pageIds: [], pages: [{ id: "guide-1", title: "장비 소개" }, { id: "guide-2", title: "음원 관리" }] }}
  />);
  const section = browser.document.querySelector('[aria-labelledby$="-guide-access-heading"]');
  assert.ok(section, "the guide section sits in the overview");
  const text = () => section.textContent ?? "";
  const group = section.querySelector('[role="radiogroup"]');
  assert.equal(browser.document.getElementById(group?.getAttribute("aria-labelledby") ?? "")?.textContent, "가이드 열람");
  const checked = () => [...section.querySelectorAll('[role="radio"]')].filter((radio) => radio.getAttribute("aria-checked") === "true").map((radio) => radio.textContent);
  const boxes = () => [...section.querySelectorAll('input[type="checkbox"]')] as unknown as HTMLInputElement[];
  assert.deepEqual(checked(), ["닫힘"]);
  assert.match(text(), /열람닫힘/u);
  assert.match(text(), /닫힘이면 학생 메뉴에 가이드가 보이지 않습니다\./u);
  assert.equal(boxes().length, 0, "the page list only opens for 선택");
  assert.doesNotMatch(text(), /저장됨/u);

  await press("전체");
  await settle();
  assert.deepEqual(calls, ["setting:student-1:ALL"]);
  assert.match(text(), /열람전체 · 2개 페이지/u);
  assert.match(text(), /나중에 만든 페이지도 함께 열립니다\./u);
  assert.match(section.querySelector('[role="status"]')?.textContent ?? "", /저장됨/u);

  await press("선택");
  await settle();
  assert.match(text(), /열람선택 · 2개 중 0개/u);
  assert.match(text(), /고른 페이지가 없으면 학생에게는 닫힘과 같습니다\./u);
  assert.equal(section.querySelector("legend")?.textContent, "열어 줄 페이지");
  assert.deepEqual(boxes().map((box) => [box.parentElement?.textContent, box.checked]), [["장비 소개", false], ["음원 관리", false]]);

  await act(async () => { boxes()[1].click(); });
  await settle();
  assert.deepEqual(calls.slice(1), ["setting:student-1:SELECTED", "page:student-1:guide-2:true"]);
  assert.match(text(), /열람선택 · 2개 중 1개/u);
  assert.doesNotMatch(text(), /닫힘과 같습니다/u);

  // 저장이 실패하면 서버에 저장된 값을 다시 읽어 화면을 맞추고 이유를 알린다.
  failNext = true;
  await act(async () => { boxes()[1].click(); });
  await settle();
  assert.deepEqual(calls.slice(3), ["page:student-1:guide-2:false", "read"]);
  assert.deepEqual(boxes().map((box) => box.checked), [true, false], "the screen follows what the server holds");
  assert.match(section.querySelector('[role="alert"]')?.textContent ?? "", /가이드 페이지를 찾을 수 없습니다/u);
  assert.doesNotMatch(section.querySelector('[role="status"]')?.textContent ?? "", /저장됨/u);
});

test("admin overview guide section keeps a failure and re-reads when the next choice is saved during the re-read", async (context) => {
  const calls: string[] = [];
  let holdNextRead = false;
  let releaseRead: (() => void) | null = null;
  const pages = [{ id: "guide-1", title: "장비 소개" }, { id: "guide-2", title: "음원 관리" }];
  // 서버: '선택'으로 바꾸는 저장은 실패해 닫힘이 남고, 페이지 체크 저장은 성공한다.
  const serverPageIds = new Set<string>();
  guideAccessActions = {
    ...guideAccessDefaults,
    getStudentGuideAccess: async () => {
      calls.push("read");
      if (holdNextRead) {
        holdNextRead = false;
        await new Promise<void>((resolve) => { releaseRead = resolve; });
      }
      return { setting: "CLOSED", pageIds: [...serverPageIds], pages };
    },
    setStudentGuideAccessSetting: async (studentId, setting) => {
      calls.push(`setting:${studentId}:${setting}`);
      return { ok: false, error: "가이드 열람 설정을 저장하지 못했습니다. 다시 시도해 주세요." };
    },
    setStudentGuideAccessPage: async (studentId, pageId, open) => {
      calls.push(`page:${studentId}:${pageId}:${open}`);
      if (open) serverPageIds.add(pageId);
      else serverPageIds.delete(pageId);
      return { ok: true };
    },
  };
  context.after(() => { guideAccessActions = { ...guideAccessDefaults }; });

  await render(context, <OverviewTab studentId="student-1" modules={[]} lessons={[]} guideAccess={{ setting: "CLOSED", pageIds: [], pages }} />);
  const section = browser.document.querySelector('[aria-labelledby$="-guide-access-heading"]');
  assert.ok(section);
  const checked = () => [...section.querySelectorAll('[role="radio"]')].filter((radio) => radio.getAttribute("aria-checked") === "true").map((radio) => radio.textContent);
  const boxes = () => [...section.querySelectorAll('input[type="checkbox"]')] as unknown as HTMLInputElement[];

  // '선택' 저장이 실패해 서버 값을 다시 읽는 동안, 화면에 먼저 나타난 페이지를 체크한다.
  holdNextRead = true;
  await press("선택");
  await settle();
  assert.deepEqual(calls, ["setting:student-1:SELECTED", "read"]);
  await act(async () => { boxes()[0].click(); });
  await settle();
  assert.equal(section.querySelector('[role="status"]')?.textContent, "저장 중…");

  releaseRead!();
  await settle();
  assert.deepEqual(calls, ["setting:student-1:SELECTED", "read", "page:student-1:guide-1:true", "read"], "the later save ends with another re-read");
  assert.deepEqual(checked(), ["닫힘"], "the screen follows what the server holds");
  assert.match(section.querySelector('[role="alert"]')?.textContent ?? "", /가이드 열람 설정을 저장하지 못했습니다/u, "the first failure is still reported");
  assert.doesNotMatch(section.querySelector('[role="status"]')?.textContent ?? "", /저장됨/u);
});

test("guide page viewers panel opens selected students in click order, sends ALL and CLOSED students to the detail page, and follows the server on failure", async (context) => {
  const calls: string[] = [];
  let failNext = false;
  const server = new Map<string, { setting: "CLOSED" | "ALL" | "SELECTED"; open: boolean; openCount: number }>([
    ["student-a", { setting: "ALL", open: true, openCount: 3 }],
    ["student-b", { setting: "SELECTED", open: true, openCount: 2 }],
    ["student-c", { setting: "SELECTED", open: false, openCount: 0 }],
    ["student-d", { setting: "CLOSED", open: false, openCount: 0 }],
  ]);
  const names: Record<string, string> = { "student-a": "학생 A", "student-b": "학생 B", "student-c": "학생 C", "student-d": "학생 D" };
  const snapshot = () => ({
    pageId: "guide-1",
    totalPages: 3,
    students: [...server].map(([studentId, value]) => ({
      studentId, name: names[studentId]!, setting: value.setting, canView: value.open, openCount: value.openCount,
    })),
  });
  guideAccessActions = {
    ...guideAccessDefaults,
    getGuidePageViewers: async (pageId) => { calls.push(`read:${pageId}`); return snapshot(); },
    setStudentGuideAccessPage: async (studentId, pageId, open) => {
      calls.push(`page:${studentId}:${pageId}:${open}`);
      if (failNext) {
        failNext = false;
        return { ok: false, error: "가이드 페이지를 찾을 수 없습니다. 이미 삭제되었을 수 있습니다." };
      }
      const current = server.get(studentId)!;
      server.set(studentId, { ...current, open, openCount: current.openCount + (open ? 1 : -1) });
      return { ok: true };
    },
  };
  context.after(() => { guideAccessActions = { ...guideAccessDefaults }; });

  await render(context, <GuidePageViewers pageTitle="장비 소개" initial={snapshot()} />);
  assert.equal(button("열람 학생 2명").getAttribute("aria-haspopup"), "dialog");
  await press("열람 학생 2명");
  assert.deepEqual(calls, ["read:guide-1"], "the panel reads the latest list when it opens");
  const dialog = browser.document.querySelector('[role="dialog"]');
  assert.ok(dialog);
  assert.equal(dialog.querySelector("h2")?.textContent, "이 페이지를 볼 수 있는 학생");
  assert.equal(dialog.querySelector("p")?.textContent, "장비 소개 · 학생 4명 중 2명");
  assert.equal(dialog.querySelector("legend")?.textContent, "선택 학생 · 체크하면 이 페이지가 열립니다");
  const rows = () => [...dialog.querySelectorAll("label")].map((row) => [row.textContent, (row.querySelector("input") as unknown as HTMLInputElement).checked]);
  assert.deepEqual(rows(), [["학생 B3개 중 2개 열림", true], ["학생 C3개 중 0개 열림 · 닫힘과 같음", false]]);
  const others = [...dialog.querySelectorAll("li")];
  assert.deepEqual(others.map((row) => row.textContent), ["✓학생 A전체학생 상세 →", "–학생 D닫힘학생 상세 →"]);
  assert.deepEqual(
    others.map((row) => [row.querySelector("a")?.getAttribute("href"), row.querySelector("a")?.getAttribute("aria-label")]),
    [["/dashboard/admin/students/student-a?tab=overview", "학생 A 학생 상세"], ["/dashboard/admin/students/student-d?tab=overview", "학생 D 학생 상세"]],
  );
  assert.equal(dialog.querySelectorAll('input[type="checkbox"]').length, 2, "ALL and CLOSED students have no checkbox here");

  await act(async () => { (dialog.querySelectorAll('input[type="checkbox"]')[1] as unknown as HTMLInputElement).click(); });
  await settle();
  assert.deepEqual(calls.slice(1), ["page:student-c:guide-1:true"]);
  assert.deepEqual(rows()[1], ["학생 C3개 중 1개 열림", true]);
  assert.equal(dialog.querySelector("p")?.textContent, "장비 소개 · 학생 4명 중 3명");
  assert.equal(dialog.querySelector('[role="status"]')?.textContent, "저장됨");
  assert.equal(button("열람 학생 3명").getAttribute("aria-expanded"), "true");

  // 저장이 실패하면 서버에 저장된 값을 다시 읽어 화면을 맞추고 이유를 알린다.
  failNext = true;
  await act(async () => { (dialog.querySelectorAll('input[type="checkbox"]')[0] as unknown as HTMLInputElement).click(); });
  await settle();
  assert.deepEqual(calls.slice(2), ["page:student-b:guide-1:false", "read:guide-1"]);
  assert.deepEqual(rows()[0], ["학생 B3개 중 2개 열림", true], "the panel follows what the server holds");
  assert.match(dialog.querySelector('[role="alert"]')?.textContent ?? "", /가이드 페이지를 찾을 수 없습니다/u);
  assert.equal(dialog.querySelector('[role="status"]')?.textContent, "");

  await escape();
  assert.equal(browser.document.querySelector('[role="dialog"]'), null);
  assert.equal(browser.document.activeElement?.textContent, "열람 학생 3명", "closing returns focus to the header button");
});

test("guide page viewers panel still reports a failed save when another student is checked while it re-reads", async (context) => {
  const calls: string[] = [];
  let failNext = false;
  let holdNextRead = false;
  let releaseRead: (() => void) | null = null;
  const server = new Map<string, { open: boolean; openCount: number }>([
    ["student-b", { open: true, openCount: 2 }],
    ["student-c", { open: false, openCount: 0 }],
  ]);
  const names: Record<string, string> = { "student-b": "학생 B", "student-c": "학생 C" };
  const snapshot = () => ({
    pageId: "guide-1",
    totalPages: 3,
    students: [...server].map(([studentId, value]) => ({
      studentId, name: names[studentId]!, setting: "SELECTED" as const, canView: value.open, openCount: value.openCount,
    })),
  });
  guideAccessActions = {
    ...guideAccessDefaults,
    getGuidePageViewers: async (pageId) => {
      calls.push(`read:${pageId}`);
      if (holdNextRead) {
        holdNextRead = false;
        await new Promise<void>((resolve) => { releaseRead = resolve; });
      }
      return snapshot();
    },
    setStudentGuideAccessPage: async (studentId, pageId, open) => {
      calls.push(`page:${studentId}:${pageId}:${open}`);
      if (failNext) {
        failNext = false;
        return { ok: false, error: "가이드 페이지를 찾을 수 없습니다. 이미 삭제되었을 수 있습니다." };
      }
      const current = server.get(studentId)!;
      server.set(studentId, { open, openCount: current.openCount + (open ? 1 : -1) });
      return { ok: true };
    },
  };
  context.after(() => { guideAccessActions = { ...guideAccessDefaults }; });

  await render(context, <GuidePageViewers pageTitle="장비 소개" initial={snapshot()} />);
  await press("열람 학생 1명");
  const dialog = browser.document.querySelector('[role="dialog"]');
  assert.ok(dialog);
  const boxes = () => [...dialog.querySelectorAll('input[type="checkbox"]')] as unknown as HTMLInputElement[];

  // 학생 B 저장이 실패해 서버 값을 다시 읽는 동안 학생 C를 체크한다.
  failNext = true;
  holdNextRead = true;
  await act(async () => { boxes()[0].click(); });
  await settle();
  await act(async () => { boxes()[1].click(); });
  await settle();
  assert.deepEqual(calls.slice(1), ["page:student-b:guide-1:false", "read:guide-1"], "the next save waits for the re-read");
  assert.equal(dialog.querySelector('[role="status"]')?.textContent, "저장 중…");

  releaseRead!();
  await settle();
  assert.deepEqual(calls.slice(1), [
    "page:student-b:guide-1:false",
    "read:guide-1",
    "page:student-c:guide-1:true",
    "read:guide-1",
  ]);
  assert.match(dialog.querySelector('[role="alert"]')?.textContent ?? "", /가이드 페이지를 찾을 수 없습니다/u, "B's failure is still reported");
  assert.equal(dialog.querySelector('[role="status"]')?.textContent, "");
  assert.deepEqual(boxes().map((box) => box.checked), [true, true], "the panel follows what the server holds");
});

test("guide page viewers panel says when there are no students yet", async (context) => {
  guideAccessActions = { ...guideAccessDefaults, getGuidePageViewers: async () => ({ pageId: "guide-1", totalPages: 1, students: [] }) };
  context.after(() => { guideAccessActions = { ...guideAccessDefaults }; });
  await render(context, <GuidePageViewers pageTitle="장비 소개" initial={{ pageId: "guide-1", totalPages: 1, students: [] }} />);
  await press("열람 학생 0명");
  const dialog = browser.document.querySelector('[role="dialog"]');
  assert.equal(dialog?.querySelector("p")?.textContent, "장비 소개");
  assert.match(dialog?.textContent ?? "", /아직 학생이 없습니다\./u);
  assert.equal(dialog?.querySelector("fieldset"), null);
});

test("admin overview shows the curriculum ledger with its progress count only when the switch is on", async (context) => {
  await render(context, <OverviewTab
    studentId="student-1"
    showCurriculum
    modules={[
      { id: "module-1", weekNum: 1, title: "장비와 신호 흐름", isCompleted: true },
      { id: "module-2", weekNum: 2, title: "BPM 매칭", isCompleted: false },
    ]}
    lessons={[]}
  />);
  const heading = browser.document.querySelector('[id$="-curriculum-heading"]');
  assert.match(heading?.textContent ?? "", /커리큘럼\s*1 \/ 2/u);
});

test("admin overview gathers account rows first, keeps each issue button in order, and orders lessons next → later → past", async (context) => {
  const referenceTime = new Date("2026-10-26T03:00:00.000Z");
  await render(context, <OverviewTab
    studentId="student-1"
    referenceTime={referenceTime}
    modules={[
      { id: "module-1", weekNum: 1, title: "장비와 신호 흐름", isCompleted: true },
      { id: "module-2", weekNum: 2, title: "BPM 매칭", isCompleted: false },
    ]}
    lessons={[
      { id: "lesson-past", scheduledAt: new Date("2026-10-21T10:00:00.000Z") },
      { id: "lesson-later", scheduledAt: new Date("2026-11-04T10:00:00.000Z") },
      { id: "lesson-next", scheduledAt: new Date("2026-10-28T10:00:00.000Z") },
    ]}
    calendarFeedIssuedAt={new Date("2026-10-14T01:00:00.000Z")}
    account={{ kind: "temporary" }}
  />);
  // 커리큘럼은 숨김 스위치가 꺼져 있으면 그리지 않는다. 켠 상태는 아래 테스트가 확인한다.
  assert.equal(browser.document.querySelector('[id$="-curriculum-heading"]'), null);
  assert.doesNotMatch(browser.document.body.textContent ?? "", /커리큘럼|모듈 추가|장비와 신호 흐름/u);
  const lessonRows = [...browser.document.querySelectorAll('[aria-labelledby$="-lessons-heading"] li')].map((row) => row.textContent ?? "");
  assert.deepEqual(lessonRows.map((text) => text.slice(0, 15)), ["10.28 (수) 19:00", "11.04 (수) 19:00", "10.21 (수) 19:00"]);
  assert.match(lessonRows[0], /다음 레슨/u);
  assert.match(lessonRows[2], /지난 레슨/u);
});

test("admin overview mixes connected calendar events into upcoming lessons without a delete button", async (context) => {
  const referenceTime = new Date("2026-10-26T03:00:00.000Z");
  await render(context, <OverviewTab
    studentId="student-1"
    referenceTime={referenceTime}
    modules={[]}
    lessons={[
      { id: "lesson-past", scheduledAt: new Date("2026-10-21T10:00:00.000Z") },
      { id: "lesson-later", scheduledAt: new Date("2026-11-04T10:00:00.000Z") },
    ]}
    connectedLessons={[
      { id: "GOOGLE:a", title: "정기 수업", scheduledAt: new Date("2026-10-31T05:00:00.000Z"), sourceLabel: "Google Calendar" },
    ]}
  />);
  const rows = [...browser.document.querySelectorAll('[aria-labelledby$="-lessons-heading"] li')];
  assert.deepEqual(rows.map((row) => (row.textContent ?? "").slice(0, 15)), ["10.31 (토) 14:00", "11.04 (수) 19:00", "10.21 (수) 19:00"]);
  assert.match(rows[0].textContent ?? "", /다음 레슨 · 정기 수업 · Google Calendar/u);
  assert.equal(rows[0].querySelector("button"), null);
  assert.ok(rows[1].querySelector('button[aria-label$="레슨 삭제"]'));
});

test("admin overview account rows keep their order", async (context) => {
  const referenceTime = new Date("2026-10-26T03:00:00.000Z");
  await render(context, <OverviewTab
    studentId="student-1"
    referenceTime={referenceTime}
    modules={[]}
    lessons={[]}
    calendarFeedIssuedAt={new Date("2026-10-14T01:00:00.000Z")}
    account={{ kind: "temporary" }}
  />);

  const account = browser.document.querySelector('[aria-labelledby$="-account-heading"] > div:last-of-type');
  assert.ok(account);
  const order = (element: { className: string }) => element.className.split(/\s+/u).find((name) => /^order-\d$/u.test(name));
  const children = [...account.children];
  const rowFor = (label: string) => children.find((child) => child.tagName === "P" && child.textContent?.startsWith(label));
  assert.equal(order(rowFor("가입")!), "order-1");
  assert.match(rowFor("가입")?.textContent ?? "", /임시 비밀번호를 학생이 아직 바꾸지 않았습니다/u);
  assert.equal(order(rowFor("캘린더 구독")!), "order-2");
  assert.match(rowFor("캘린더 구독")?.textContent ?? "", /10월 14일 발급 · 사용 중/u);
  const actionOrder = children.filter((child) => child.querySelector("button")).map((child) => [child.querySelector("button")?.textContent, order(child)]);
  assert.deepEqual(actionOrder, [["구독 URL 다시 발급", "order-3"], ["임시 비밀번호 다시 발급", "order-4"]], "tab order follows the visual button order");

  await press("레슨 추가");
  assert.equal(browser.document.activeElement, browser.document.querySelector('input[name="scheduledAt"]'), "the revealed form takes focus");
  await act(async () => {
    browser.document.activeElement?.dispatchEvent(new browser.KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
  });
  await act(async () => { await new Promise((resolve) => browser.requestAnimationFrame(() => resolve(undefined))); });
  assert.equal(browser.document.querySelector('input[name="scheduledAt"]'), null);
  assert.equal(browser.document.activeElement, button("레슨 추가"), "Esc returns focus to the add button");
});

test("public lesson calendar keeps a refused address for correction and sends only the address", async (context) => {
  const submitted: [string, string | null][] = [];
  connectCalendar = async (_previous, data) => {
    submitted.push([String(data.get("url")), data.get("provider") as string | null]);
    return submitted.length === 1
      ? { error: "Google 또는 iCloud의 전용 공개 레슨 캘린더 주소만 사용할 수 있습니다." }
      : { success: "공개 레슨 캘린더를 연결했습니다." };
  };
  context.after(() => { connectCalendar = async () => ({}); });
  await render(context, <ExternalCalendarConnection connection={{ connected: false }} />);
  assert.equal(browser.document.querySelector("select"), null, "the provider follows the pasted address");
  const privateUrl = "https://example.com/calendar.ics";
  await fill("external-calendar-url", privateUrl);
  await press("연결");
  assert.match(browser.document.getElementById("external-calendar-error")?.textContent ?? "", /전용 공개 레슨 캘린더 주소/u);
  assert.equal(inputValue("url"), privateUrl, "the refused address stays for correction");
  const publicUrl = "https://calendar.google.com/calendar/ical/abc/public/basic.ics";
  await fill("external-calendar-url", publicUrl);
  await press("연결");
  assert.deepEqual(submitted, [[privateUrl, null], [publicUrl, null]]);
  assert.equal(inputValue("url"), "");
});

test("과제 확인함: 상세 머리는 피드백 대기·확인함·피드백 완료에 맞는 버튼만 두고, 학생 안내와 다음 항목 막대를 보인다", async (context) => {
  const { AssignmentReviewStatusRow, AssignmentAcknowledgedNotice, QueueNextBar } = reviewControls;
  const calls: [string, boolean][] = [];
  markReviewed = async (id, reviewed) => {
    calls.push([id, reviewed]);
    return reviewed ? { success: false, error: "피드백이 달린 제출은 확인함으로 표시하지 않습니다." } : { success: true, reviewedAt: null };
  };
  context.after(() => { markReviewed = async () => ({ success: true, reviewedAt: null }); });
  const reviewedAt = new Date("2026-11-08T23:20:00.000Z"); // KST 11월 9일 08:20

  const pending = await render(context, <AssignmentReviewStatusRow assignmentId="a1" feedbackCount={0} reviewedAt={null} />);
  assert.match(browser.document.body.textContent ?? "", /피드백 대기/u);
  await press("확인함으로 표시");
  await settle();
  assert.deepEqual(calls, [["a1", true]]);
  assert.match(browser.document.querySelector('[role="alert"]')?.textContent ?? "", /피드백이 달린 제출/u, "실패 이유를 알린다");

  await act(async () => pending.render(<AssignmentReviewStatusRow assignmentId="a1" feedbackCount={0} reviewedAt={reviewedAt} />));
  assert.match(browser.document.body.textContent ?? "", /확인함 · 11월 9일 08:20/u);
  assert.equal([...browser.document.querySelectorAll("button")].some((node) => node.textContent?.includes("확인함으로 표시")), false);
  await press("확인 취소");
  await settle();
  assert.deepEqual(calls.at(-1), ["a1", false]);

  await act(async () => pending.render(<AssignmentReviewStatusRow assignmentId="a1" feedbackCount={2} reviewedAt={reviewedAt} />));
  assert.match(browser.document.body.textContent ?? "", /피드백 완료 · 2/u);
  assert.equal(browser.document.querySelectorAll("button").length, 0, "피드백이 있으면 확인 버튼을 두지 않는다");

  await act(async () => pending.render(<>
    <AssignmentAcknowledgedNotice reviewedAt={reviewedAt} />
    <QueueNextBar queueNext={{ remaining: 3, queueHref: "/dashboard/admin?section=work", next: { href: "/dashboard/student/assignments/a2?from=work", label: "이학생 · 하우스 롱셋" } }} />
    <QueueNextBar queueNext={{ remaining: 0, queueHref: "/dashboard/admin?section=work", next: null }} />
  </>));
  const text = browser.document.body.textContent ?? "";
  assert.match(text, /Stann이 확인했습니다 · 11월 9일/u);
  assert.match(text, /따로 남긴 피드백은 없습니다\. 제출을 고치면 다시 피드백 대기로 돌아갑니다\./u);
  assert.match(text, /남은 피드백 대기 3건/u);
  const links = [...browser.document.querySelectorAll("a")].map((link) => [link.textContent, link.getAttribute("href")]);
  assert.deepEqual(links, [
    ["다음: 이학생 · 하우스 롱셋", "/dashboard/student/assignments/a2?from=work"],
    ["업무함으로 →", "/dashboard/admin?section=work"],
  ]);
  assert.match(text, /피드백 대기를 모두 처리했습니다/u);
});

test("피드백 고치기: 관리자는 그 자리에서 내용·시점을 고치고, 취소하면 원래 줄로 돌아가며 실패는 입력을 남긴 채 알린다", async (context) => {
  const sent: unknown[][] = [];
  let reply: Awaited<ReturnType<typeof editFeedback>> = { success: false, error: "다른 화면에서 이 피드백이 먼저 바뀌었습니다. 새로고침한 뒤 다시 고쳐 주세요." };
  editFeedback = async (...args) => { sent.push(args); return reply; };
  context.after(() => { editFeedback = async () => ({ success: true }); });
  browser.localStorage.clear();
  const list = [{ id: "fb-1", timeMarker: 90, content: "처음 내용", createdAt: null }];
  await render(context, <TimelineFeedback assignmentId="edit-assignment" actorId="admin-edit" feedbackList={list} isAdmin />);

  await press("01:30 피드백 고치기");
  await settle();
  const form = browser.document.querySelector('form[aria-label="01:30 피드백 고치기"]');
  assert.ok(form, "고치기 줄이 열린다");
  const [timeInput, contentInput] = [...form.querySelectorAll("input")] as unknown as HTMLInputElement[];
  assert.equal(timeInput?.value, "01:30");
  assert.equal(contentInput?.value, "처음 내용");
  const setValue = (input: HTMLInputElement, value: string) => {
    const setter = Object.getOwnPropertyDescriptor(browser.HTMLInputElement.prototype, "value")?.set;
    setter?.call(input, value);
    input.dispatchEvent(new browser.Event("input", { bubbles: true }) as unknown as Event);
  };
  await act(async () => {
    setValue(timeInput!, "03:12");
    setValue(contentInput!, "하이햇 패턴이 바뀌는 지점에서 볼륨이 튐");
  });
  await press("저장");
  await settle();
  assert.deepEqual(sent, [["fb-1", { timeMarker: "03:12", content: "하이햇 패턴이 바뀌는 지점에서 볼륨이 튐" }, { content: "처음 내용", timeMarker: 90, timeMarkerEnd: null }]]);
  assert.match(browser.document.querySelector('[role="alert"]')?.textContent ?? "", /먼저 바뀌었습니다/u);
  const kept = browser.document.querySelectorAll('form[aria-label="01:30 피드백 고치기"] input')[1] as unknown as HTMLInputElement | undefined;
  assert.equal(kept?.value, "하이햇 패턴이 바뀌는 지점에서 볼륨이 튐", "실패해도 쓴 내용은 남는다");

  await press("취소");
  await settle();
  assert.equal(browser.document.querySelector('form[aria-label="01:30 피드백 고치기"]'), null);
  assert.match(browser.document.body.textContent ?? "", /처음 내용/u);

  reply = { success: true };
  await press("01:30 피드백 고치기");
  await settle();
  await press("저장");
  await settle();
  assert.equal(browser.document.querySelector('form[aria-label="01:30 피드백 고치기"]'), null, "저장하면 고치기 줄을 닫는다");
});

test("피드백 고치기: 고치는 사이 화면 값이 바뀌어도, 예전 보관본을 되살려도 시작한 값을 기준(expected)으로 보내 덮지 않는다", async (context) => {
  const sent: unknown[][] = [];
  editFeedback = async (...args) => { sent.push(args); return { success: false, error: "다른 화면에서 이 피드백이 먼저 바뀌었습니다. 새로고침한 뒤 다시 고쳐 주세요." }; };
  context.after(() => { editFeedback = async () => ({ success: true }); });
  browser.localStorage.clear();
  const listA = [{ id: "fb-cas", timeMarker: 90, content: "A 내용", createdAt: null }];
  const listB = [{ id: "fb-cas", timeMarker: 120, content: "B 내용", createdAt: null }];
  const setValue = (input: HTMLInputElement, value: string) => {
    const setter = Object.getOwnPropertyDescriptor(browser.HTMLInputElement.prototype, "value")?.set;
    setter?.call(input, value);
    input.dispatchEvent(new browser.Event("input", { bubbles: true }) as unknown as Event);
  };
  const root = await render(context, <TimelineFeedback assignmentId="cas-assignment" actorId="admin-cas" feedbackList={listA} isAdmin />);

  await press("01:30 피드백 고치기");
  await settle();
  const contentInput = browser.document.querySelectorAll('form[aria-label="01:30 피드백 고치기"] input')[1] as unknown as HTMLInputElement;
  assert.equal(contentInput.value, "A 내용");
  await act(async () => { setValue(contentInput, "A를 고친 내용"); });
  await settle();

  // 고치는 중에 다른 화면의 저장으로 props가 B로 새로 고쳐진다.
  await act(async () => root.render(<TimelineFeedback assignmentId="cas-assignment" actorId="admin-cas" feedbackList={listB} isAdmin />));
  await settle();
  assert.ok(browser.document.querySelector("form"), "고치기 줄은 그대로 열려 있다");
  await press("저장");
  await settle();
  assert.deepEqual(sent.at(-1), ["fb-cas", { timeMarker: "01:30", content: "A를 고친 내용" }, { content: "A 내용", timeMarker: 90, timeMarkerEnd: null }], "기준값은 시작한 A다(B가 아니다)");
  assert.match(browser.document.querySelector('[role="alert"]')?.textContent ?? "", /먼저 바뀌었습니다/u, "서버가 충돌로 거절한다");

  // 화면을 닫았다 B 값으로 다시 열어 이 기기의 예전 보관본(A 기준)을 되살려도 기준값은 A다.
  await act(async () => root.render(<></>));
  await settle();
  await act(async () => root.render(<TimelineFeedback assignmentId="cas-assignment" actorId="admin-cas" feedbackList={listB} isAdmin />));
  await settle();
  await press("02:00 피드백 고치기");
  await settle();
  const restored = browser.document.querySelectorAll('form[aria-label="02:00 피드백 고치기"] input')[1] as unknown as HTMLInputElement;
  assert.equal(restored.value, "A를 고친 내용", "보관본을 되살린다");
  await press("저장");
  await settle();
  assert.deepEqual(sent.at(-1)?.[2], { content: "A 내용", timeMarker: 90, timeMarkerEnd: null }, "되살린 보관본은 자기 기준값(A)으로 보내 충돌이 난다");
  assert.equal(sent.length, 2);
});

test("피드백 고치기: 기준값 없는 예전 보관본은 바로 저장하지 못하고, 지금 값과 비교해 '이 내용으로 바꾸기'를 고른 뒤에만 지금 값을 기준으로 보낸다", async (context) => {
  const sent: unknown[][] = [];
  editFeedback = async (...args) => { sent.push(args); return { success: true }; };
  context.after(() => { editFeedback = async () => ({ success: true }); });
  browser.localStorage.clear();
  // 기준값(expected)을 남기기 전 버전이 A를 고치던 보관본. 그 사이 서버 값은 B로 바뀌었다.
  browser.localStorage.setItem(
    createDocumentDraftKey("assignment-feedback", "admin-legacy", "edit:fb-legacy"),
    serializeFormDraft({ timeMarker: "01:30", content: "A를 고친 예전 내용" }),
  );
  const listB = [{ id: "fb-legacy", timeMarker: 120, content: "B 내용", createdAt: null }];
  await render(context, <TimelineFeedback assignmentId="legacy-assignment" actorId="admin-legacy" feedbackList={listB} isAdmin />);
  await press("02:00 피드백 고치기");
  await settle();

  const form = browser.document.querySelector('form[aria-label="02:00 피드백 고치기"]');
  assert.ok(form);
  const recovered = form.querySelector('section[aria-label="이전에 고치던 내용"]');
  assert.ok(recovered, "예전 보관본은 따로 보인다");
  assert.match(recovered.textContent ?? "", /지금 값02:00B 내용/u, "지금 값을 보인다");
  assert.match(recovered.textContent ?? "", /고치던 내용01:30A를 고친 예전 내용/u, "고치던 내용을 나란히 보인다");
  const inputs = [...form.querySelectorAll("input")] as unknown as HTMLInputElement[];
  assert.equal(inputs[1]?.value, "B 내용", "입력 칸은 지금 값 그대로다");
  const save = button("저장");
  assert.equal(save.hasAttribute("disabled"), true, "고르기 전에는 저장할 수 없다");
  await act(async () => { form.dispatchEvent(new browser.Event("submit", { bubbles: true, cancelable: true })); });
  await settle();
  assert.equal(sent.length, 0, "submit을 보내도 저장하지 않는다");

  await press("이 내용으로 바꾸기");
  await settle();
  assert.equal(form.querySelector('section[aria-label="이전에 고치던 내용"]'), null);
  const applied = [...form.querySelectorAll("input")] as unknown as HTMLInputElement[];
  assert.equal(applied[0]?.value, "01:30");
  assert.equal(applied[1]?.value, "A를 고친 예전 내용");
  await press("저장");
  await settle();
  assert.deepEqual(sent, [["fb-legacy", { timeMarker: "01:30", content: "A를 고친 예전 내용" }, { content: "B 내용", timeMarker: 120, timeMarkerEnd: null }]], "비교하고 고른 뒤에야 지금 값(B)을 기준으로 보낸다");
});

test("피드백 고치기: Esc는 줄만 닫고 고치던 내용은 이 기기에 남기며, 한글 조합 중 Esc는 무시한다", async (context) => {
  editFeedback = async () => ({ success: true });
  browser.localStorage.clear();
  const list = [{ id: "fb-esc", timeMarker: 90, content: "처음 내용", createdAt: null }];
  await render(context, <TimelineFeedback assignmentId="esc-assignment" actorId="admin-esc" feedbackList={list} isAdmin />);
  const setValue = (input: HTMLInputElement, value: string) => {
    const setter = Object.getOwnPropertyDescriptor(browser.HTMLInputElement.prototype, "value")?.set;
    setter?.call(input, value);
    input.dispatchEvent(new browser.Event("input", { bubbles: true }) as unknown as Event);
  };
  const escape = async (input: HTMLInputElement, isComposing: boolean) => {
    await act(async () => {
      input.dispatchEvent(new browser.KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true, isComposing }) as unknown as Event);
    });
    await settle();
  };
  const formSelector = 'form[aria-label="01:30 피드백 고치기"]';

  await press("01:30 피드백 고치기");
  await settle();
  const contentInput = browser.document.querySelectorAll(`${formSelector} input`)[1] as unknown as HTMLInputElement;
  await act(async () => { setValue(contentInput, "고치던 내용"); });
  await settle();

  await escape(contentInput, true);
  assert.ok(browser.document.querySelector(formSelector), "조합 중 Esc는 줄을 닫지 않는다");

  await escape(contentInput, false);
  assert.equal(browser.document.querySelector(formSelector), null, "Esc는 줄을 닫는다");

  await press("01:30 피드백 고치기");
  await settle();
  const reopened = browser.document.querySelectorAll(`${formSelector} input`)[1] as unknown as HTMLInputElement;
  assert.equal(reopened.value, "고치던 내용", "다시 열면 고치던 내용이 되살아난다");

  // 취소는 보관본까지 버린다.
  await press("취소");
  await settle();
  await press("01:30 피드백 고치기");
  await settle();
  assert.equal((browser.document.querySelectorAll(`${formSelector} input`)[1] as unknown as HTMLInputElement).value, "처음 내용");
});

test("피드백 고치기: 기준값 없는 예전 보관본을 버리면 지금 값에서 다시 고친다", async (context) => {
  const sent: unknown[][] = [];
  editFeedback = async (...args) => { sent.push(args); return { success: true }; };
  context.after(() => { editFeedback = async () => ({ success: true }); });
  browser.localStorage.clear();
  const key = createDocumentDraftKey("assignment-feedback", "admin-legacy-2", "edit:fb-legacy-2");
  browser.localStorage.setItem(key, serializeFormDraft({ timeMarker: "01:30", content: "예전 내용" }));
  await render(context, <TimelineFeedback assignmentId="legacy-assignment-2" actorId="admin-legacy-2" feedbackList={[{ id: "fb-legacy-2", timeMarker: 120, content: "B 내용", createdAt: null }]} isAdmin />);
  await press("02:00 피드백 고치기");
  await settle();
  await press("버리기");
  await settle();
  const form = browser.document.querySelector('form[aria-label="02:00 피드백 고치기"]');
  assert.ok(form);
  assert.equal(form.querySelector('section[aria-label="이전에 고치던 내용"]'), null);
  assert.equal(browser.localStorage.getItem(key), null, "버린 보관본은 이 기기에서도 지운다");
  assert.equal(button("저장").hasAttribute("disabled"), false);
  assert.equal(sent.length, 0);
});

test("학생 상세 레슨 행은 그 날짜 노트가 있으면 노트 열기, 없으면 날짜를 채운 새 노트로 간다", async (context) => {
  await render(context, <OverviewTab
    studentId="student-1"
    referenceTime={new Date("2026-11-09T00:00:00.000Z")}
    modules={[]}
    lessons={[
      { id: "lesson-a", scheduledAt: new Date("2026-11-12T10:00:00.000Z") },
      { id: "lesson-b", scheduledAt: new Date("2026-11-19T10:00:00.000Z") },
    ]}
    lessonNoteIds={{ "student-1:2026-11-12": "note-1" }}
  />);
  const links = [...browser.document.querySelectorAll('[aria-labelledby$="-lessons-heading"] li a')]
    .map((link) => [link.textContent, link.getAttribute("href")]);
  assert.deepEqual(links, [
    ["노트 열기", "/dashboard/notes/note-1?returnTo=%2Fdashboard%2Fadmin%2Fstudents%2Fstudent-1%3Ftab%3Doverview"],
    ["수업 노트", "/dashboard/admin/students/student-1/notes/new?date=2026-11-19&returnTo=%2Fdashboard%2Fadmin%2Fstudents%2Fstudent-1%3Ftab%3Doverview"],
  ]);
});

test("admin schedule opens 전체 학생 by default with student chips, an all-notes link and a required student for booking", async (context) => {
  const students = [
    { id: "student-1", email: "minji@example.test", displayName: "민지", createdAt: null, currentModule: null, nextLessonDate: null, pendingFeedbackCount: 0, openQnaCount: 0 },
    { id: "student-2", email: "junho@example.test", displayName: "준호", createdAt: null, currentModule: null, nextLessonDate: null, pendingFeedbackCount: 0, openQnaCount: 0 },
  ];
  // 자정 직전에 돌리면 1시간짜리 일정이 다음 날로 넘어가 달력 칸 두 곳에 그려진다. 낮 시각으로 고정한다.
  const today = new Date();
  today.setHours(12, 0, 0, 0);
  const items: UnifiedItem[] = [
    { id: "lesson-1", type: "EVENT", subType: "LESSON", title: "레슨", date: today, endDate: null, metadata: {},
      space: { studentId: "student-1", label: "민지" }, source: { kind: "PORTAL", entity: "LESSON", label: "포탈" } },
    { id: "practice-2", type: "EVENT", subType: "PRACTICE", title: "리듬 연습", date: today, endDate: null, metadata: {},
      space: { studentId: "student-2", label: "준호" }, source: { kind: "PORTAL", entity: "CALENDAR_EVENT", label: "포탈" } },
  ];
  const allLoads: unknown[] = [];
  const studentLoads: string[] = [];
  const lessonRequests: string[] = [];
  // 기간 없이 부르면 서버처럼 오늘을 덮는 기간을 돌려준다(보이는 기간이 덮이면 더 읽지 않는다).
  const dayMs = 24 * 60 * 60 * 1000;
  loadAllStudentsCalendar = async (input) => {
    allLoads.push(input);
    return {
      items,
      start: input?.start ?? new Date(today.getTime() - 120 * dayMs).toISOString(),
      end: input?.end ?? new Date(today.getTime() + 120 * dayMs).toISOString(),
      truncated: false,
    };
  };
  loadStudentCalendar = async (id) => { studentLoads.push(id); return []; };
  saveLesson = async (studentId) => {
    lessonRequests.push(studentId);
    return { success: true, lesson: { id: "lesson-new", scheduledAt: today.toISOString() } };
  };
  context.after(() => {
    loadAllStudentsCalendar = async () => ({ items: [], start: "2026-01-01T00:00:00.000Z", end: "2026-04-30T23:59:59.999Z", truncated: false });
    loadStudentCalendar = async () => [];
    saveLesson = async () => ({});
  });
  browser.history.replaceState({}, "", "/dashboard/admin?section=schedule&view=calendar");
  await render(context, <AdminPortalClient
    initialLocation={resolvePortalLocation("admin", { section: "schedule", view: "calendar" })}
    initialUnifiedItems={items} students={students}
    adminId="admin" qnaThreads={[]} pendingAssignments={[]} referenceTime={today}
  />);

  const studentSelect = browser.document.getElementById("calendar-student-filter");
  assert.ok(studentSelect instanceof browser.HTMLSelectElement);
  assert.equal(studentSelect.value, "all", "학생 선택의 기본은 전체 학생");
  assert.equal(studentSelect.options[0]?.textContent, "전체 학생", "전체 학생은 맨 위에 있다");
  assert.equal(new URLSearchParams(browser.location.search).get("student"), "all", "주소로 전체 선택을 유지·공유한다");
  assert.deepEqual(allLoads, [], "서버가 읽은 기간 안이면 다시 읽지 않는다");
  const chips = [...browser.document.querySelectorAll(".fc [data-student-chip]")].map((chip) => chip.textContent);
  assert.deepEqual(chips.sort(), ["민지", "준호"], "달력 항목마다 학생 이름 칩이 붙는다");
  const notesLink = [...browser.document.querySelectorAll("a")].find((link) => link.textContent === "전체 노트 보기 →");
  assert.equal(notesLink?.getAttribute("href"), "/dashboard/admin/notes");
  assert.match(browser.document.body.textContent ?? "", /외부 캘린더 제외/u);

  // 레슨 예약은 학생을 먼저 고른다. 고르지 않으면 저장하지 않는다.
  await press("레슨 예약");
  const lessonStudent = browser.document.getElementById("lesson-schedule-student");
  assert.ok(lessonStudent instanceof browser.HTMLSelectElement, "레슨 예약 대화상자에 학생 선택이 있다");
  assert.equal(lessonStudent.required, true);
  const dialogForm = lessonStudent.form;
  assert.ok(dialogForm);
  await act(async () => {
    dialogForm.dispatchEvent(new browser.Event("submit", { bubbles: true, cancelable: true }));
  });
  await settle();
  assert.deepEqual(lessonRequests, [], "학생 없이 저장하지 않는다");
  await act(async () => {
    lessonStudent.value = "student-2";
    lessonStudent.dispatchEvent(new browser.Event("change", { bubbles: true }));
  });
  await press("레슨 저장");
  assert.deepEqual(lessonRequests, ["student-2"], "고른 학생으로 예약한다");

  // 학생 한 명을 고르면 그 학생만 읽고, 다시 전체로 돌아오면 전체를 읽는다.
  await act(async () => {
    studentSelect.value = "student-1";
    studentSelect.dispatchEvent(new browser.Event("change", { bubbles: true }));
  });
  await settle();
  assert.deepEqual(studentLoads, ["student-1"]);
  assert.equal(new URLSearchParams(browser.location.search).get("student"), "student-1");
  assert.equal(browser.document.querySelectorAll(".fc [data-student-chip]").length, 0, "학생 한 명 보기에는 칩을 붙이지 않는다");
  const select = browser.document.getElementById("calendar-student-filter");
  assert.ok(select instanceof browser.HTMLSelectElement);
  await act(async () => {
    select.value = "all";
    select.dispatchEvent(new browser.Event("change", { bubbles: true }));
  });
  await settle();
  assert.equal(allLoads.length, 1);
  assert.equal(new URLSearchParams(browser.location.search).get("student"), "all");
  assert.equal(browser.document.querySelectorAll(".fc [data-student-chip]").length, 2);
});

test("calendar quick create in 전체 학생 requires a student before a note or lesson", async (context) => {
  const lessonRequests: string[] = [];
  const created: UnifiedItem[] = [];
  const noteTargets: string[] = [];
  saveLesson = async (studentId) => {
    lessonRequests.push(studentId);
    return { success: true, lesson: { id: "lesson-q", scheduledAt: "2026-10-27T01:00:00.000Z" } };
  };
  context.after(() => { saveLesson = async () => ({}); });
  await render(context, <CalendarQuickCreate
    selection={{ startStr: "2026-10-27T10:00:00+09:00", endStr: "2026-10-27T11:00:00+09:00", allDay: false }}
    anchor={null}
    options={{
      buildNoteHref: (date, _title, studentId) => { noteTargets.push(studentId); return `/notes/new?date=${date}`; },
      canCreateEvent: false, canCreateLesson: true, studentId: "", spaceLabel: "전체 학생",
      studentChoices: [{ id: "student-1", label: "민지" }, { id: "student-2", label: "준호" }],
    }}
    onCreated={(item) => created.push(item)}
    onClose={() => undefined}
  />);
  const select = browser.document.querySelector('[role="dialog"] select');
  assert.ok(select instanceof browser.HTMLSelectElement);
  assert.equal(browser.document.activeElement, select, "학생 선택이 먼저 초점을 받는다");
  await press("레슨");
  const form = select.form;
  assert.ok(form);
  await act(async () => {
    form.dispatchEvent(new browser.Event("submit", { bubbles: true, cancelable: true }));
  });
  await settle();
  assert.equal(browser.document.querySelector('[role="dialog"] [role="alert"]')?.textContent, "학생을 골라 주세요.");
  assert.deepEqual(lessonRequests, []);
  await act(async () => {
    select.value = "student-1";
    select.dispatchEvent(new browser.Event("change", { bubbles: true }));
  });
  await act(async () => {
    form.dispatchEvent(new browser.Event("submit", { bubbles: true, cancelable: true }));
  });
  await settle();
  assert.deepEqual(lessonRequests, ["student-1"]);
  assert.deepEqual(created.map((item) => [item.id, item.space.studentId, item.space.label]), [["lesson-q", "student-1", "민지"]]);
  assert.deepEqual(noteTargets, []);
});

test("관리자 홈을 업무함으로 열면 일정 데이터를 읽지 않다가 일정 구역을 처음 열 때 한 번 읽고, 늦게 온 iCal 다음 레슨과 수업 노트 링크를 업무함에 합친다", async (context) => {
  const referenceTime = new Date();
  const students = [
    { id: "student-1", email: "minji@example.test", displayName: "민지", createdAt: null, currentModule: null, nextLessonDate: null, pendingFeedbackCount: 0, openQnaCount: 0 },
  ];
  const loads: unknown[] = [];
  loadAllStudentsCalendar = async (input) => {
    loads.push(input);
    // 연말의 달력 격자에는 다음 해도 들어간다. 실제 action과 같은 KST 기준 기간을 돌려준다.
    const { start, end } = resolveAllStudentsItemsQuery(input, referenceTime);
    return { items: [], start: start.toISOString(), end: end.toISOString(), truncated: false };
  };
  context.after(() => {
    loadAllStudentsCalendar = async () => ({ items: [], start: "2026-01-01T00:00:00.000Z", end: "2026-04-30T23:59:59.999Z", truncated: false });
    lastWorkQueueProps = null;
  });
  const lessonAt = new Date(referenceTime.getTime() + 2 * 86_400_000);
  let resolveLate: (value: { nextLessonDates: Record<string, Date> }) => void = () => undefined;
  const lateRoster = new Promise<{ nextLessonDates: Record<string, Date> }>((resolve) => {
    resolveLate = resolve;
  });
  browser.history.replaceState({}, "", "/dashboard/admin?section=work");
  await render(context, <AdminPortalClient
    initialLocation={resolvePortalLocation("admin", { section: "work" })}
    students={students} lateRoster={lateRoster}
    adminId="admin" qnaThreads={[]} pendingAssignments={[]} referenceTime={referenceTime}
  />);
  await settle();
  assert.equal(loads.length, 0, "업무함으로 열면 일정 데이터를 읽지 않는다");
  assert.equal(browser.document.querySelector('[role="tablist"][aria-label="보기"]'), null, "일정 구역은 처음 열기 전에는 그리지 않는다");
  const recordedNextLesson = () => lastWorkQueueProps?.students?.[0]?.nextLessonDate ?? null;
  assert.equal(recordedNextLesson(), null);

  // 바깥 iCal 다음 레슨이 늦게 도착하면 업무함 학생 목록에 합친다(오늘이면 오늘 레슨, 아니면 이번 주 레슨).
  await act(async () => {
    resolveLate({ nextLessonDates: { "student-1": lessonAt } });
    await lateRoster;
  });
  await settle();
  assert.equal(recordedNextLesson()?.getTime(), lessonAt.getTime(), "늦게 온 다음 레슨을 합친다");

  // 일정 구역을 처음 열 때 한 번 읽고, 다시 오가도 더 읽지 않는다.
  await act(async () => { navigateWithinPage("/dashboard/admin?section=schedule&student=all"); });
  await settle();
  assert.equal(loads.length, 1, "일정 구역을 처음 열 때 전체 학생 일정을 한 번 읽는다");
  assert.ok(browser.document.querySelector('[role="tablist"][aria-label="보기"]'));
  await act(async () => { navigateWithinPage("/dashboard/admin?section=work&student=all"); });
  await settle();
  await act(async () => { navigateWithinPage("/dashboard/admin?section=schedule&student=all"); });
  await settle();
  assert.equal(loads.length, 1, "한 번 읽은 일정은 구역을 오가도 다시 읽지 않는다");
});

test("전체 학생 일별 보기도 읽지 않은 주로 옮기면 그 기간을 더 읽는다", async (context) => {
  const students = [
    { id: "student-1", email: "minji@example.test", displayName: "민지", createdAt: null, currentModule: null, nextLessonDate: null, pendingFeedbackCount: 0, openQnaCount: 0 },
  ];
  const loads: unknown[] = [];
  loadAllStudentsCalendar = async (input) => {
    loads.push(input);
    return { items: [], start: "2025-08-01T00:00:00.000Z", end: "2025-11-30T23:59:59.999Z", truncated: false };
  };
  context.after(() => {
    loadAllStudentsCalendar = async () => ({ items: [], start: "2026-01-01T00:00:00.000Z", end: "2026-04-30T23:59:59.999Z", truncated: false });
    lastDailyListProps = null;
  });
  browser.history.replaceState({}, "", "/dashboard/admin?section=schedule&view=daily&student=all");
  await render(context, <AdminPortalClient
    initialLocation={resolvePortalLocation("admin", { section: "schedule", view: "daily", student: "all" })}
    initialUnifiedItems={[]} students={students}
    adminId="admin" qnaThreads={[]} pendingAssignments={[]} referenceTime={new Date()}
  />);
  assert.equal(typeof lastDailyListProps?.onVisibleRangeChange, "function", "일별 보기에 기간 알림을 연결한다");
  await act(async () => {
    lastDailyListProps?.onVisibleRangeChange?.(new Date("2025-09-07T00:00:00+09:00"), new Date("2025-09-13T23:59:59.999+09:00"));
  });
  await settle();
  assert.ok(loads.length >= 1, "읽지 않은 주로 옮기면 전체 학생 일정을 더 읽는다");
});

test("전체 학생 기간 읽기 오류는 그 기간을 다시 읽어 성공하거나 읽은 기간으로 옮기면 사라지고, 다시 시도는 보던 기간을 읽는다", async (context) => {
  const students = [
    { id: "student-1", email: "minji@example.test", displayName: "민지", createdAt: null, currentModule: null, nextLessonDate: null, pendingFeedbackCount: 0, openQnaCount: 0 },
  ];
  const loads: ({ start?: string; end?: string } | undefined)[] = [];
  let failNext = false;
  loadAllStudentsCalendar = async (input) => {
    loads.push(input);
    if (failNext) {
      failNext = false;
      throw new Error("network");
    }
    return { items: [], start: input?.start ?? "2026-01-01T00:00:00.000Z", end: input?.end ?? "2026-12-31T23:59:59.999Z", truncated: false };
  };
  context.after(() => {
    loadAllStudentsCalendar = async () => ({ items: [], start: "2026-01-01T00:00:00.000Z", end: "2026-04-30T23:59:59.999Z", truncated: false });
    lastDailyListProps = null;
  });
  const referenceTime = new Date("2026-11-14T03:00:00.000Z");
  browser.history.replaceState({}, "", "/dashboard/admin?section=schedule&view=daily&student=all");
  await render(context, <AdminPortalClient
    initialLocation={resolvePortalLocation("admin", { section: "schedule", view: "daily", student: "all" })}
    initialUnifiedItems={[]} students={students}
    initialAllStudentsWindow={{ start: "2026-08-01T00:00:00.000Z", end: "2027-01-31T23:59:59.999Z", truncated: false }}
    adminId="admin" qnaThreads={[]} pendingAssignments={[]} referenceTime={referenceTime}
  />);
  const old = [new Date("2025-09-07T00:00:00+09:00"), new Date("2025-09-13T23:59:59.999+09:00")] as const;
  const current = [new Date("2026-11-08T00:00:00+09:00"), new Date("2026-11-14T23:59:59.999+09:00")] as const;
  const showRange = async (range: readonly [Date, Date]) => {
    await act(async () => lastDailyListProps?.onVisibleRangeChange?.(range[0], range[1]));
    await settle();
  };
  const errorShown = () => /이 기간의 전체 학생 일정을 불러오지 못했습니다/u.test(browser.document.body.textContent ?? "");

  failNext = true;
  await showRange(old);
  assert.equal(errorShown(), true, "읽지 못한 기간은 알린다");
  await showRange(current);
  assert.equal(errorShown(), false, "이미 읽은 기간으로 옮기면 오류 줄이 사라진다");
  await showRange(old);
  assert.equal(errorShown(), false, "실패한 기간으로 돌아와 다시 읽어 성공하면 오류 줄이 없다");

  const older = [new Date("2025-03-02T00:00:00+09:00"), new Date("2025-03-08T23:59:59.999+09:00")] as const;
  failNext = true;
  await showRange(older);
  assert.equal(errorShown(), true);
  const before = loads.length;
  await press("다시 시도");
  await settle();
  assert.equal(errorShown(), false, "다시 시도로 그 기간을 읽으면 오류 줄이 사라진다");
  const retried = loads.slice(before);
  assert.ok(retried.length >= 1 && retried.every((input) => input?.start !== undefined), "다시 시도는 전체를 처음부터 읽지 않고 보던 기간을 읽는다");
  assert.ok(retried.some((input) => new Date(input!.start!) <= older[0] && new Date(input!.end!) >= older[1]), "보던 기간을 덮는 범위를 읽는다");
});

test("전체 학생 기간을 다시 읽으면 그 기간에서 지워지거나 옮겨진 항목을 지우고 기간 밖 항목은 둔다", async (context) => {
  const students = [
    { id: "student-1", email: "minji@example.test", displayName: "민지", createdAt: null, currentModule: null, nextLessonDate: null, pendingFeedbackCount: 0, openQnaCount: 0 },
  ];
  const item = (id: string, iso: string, title = id): UnifiedItem => ({
    id, type: "EVENT", subType: "PRACTICE", title, date: new Date(iso), endDate: null, metadata: {},
    space: { studentId: "student-1", label: "민지" }, source: { kind: "PORTAL", entity: "CALENDAR_EVENT", label: "포탈" },
  });
  const firstWindow = { start: "2026-01-01T00:00:00.000Z", end: "2026-04-30T23:59:59.999Z" };
  const laterWindow = { start: "2025-07-31T15:00:00.000Z", end: "2025-11-30T14:59:59.999Z" };
  const deleted = item("deleted", "2026-02-10T01:00:00.000Z");
  const kept = item("kept", "2026-02-11T01:00:00.000Z");
  const staleLater = item("stale-later", "2025-09-10T01:00:00.000Z");
  const outside = item("outside", "2025-06-01T01:00:00.000Z");
  const freshLater = item("fresh-later", "2025-09-09T01:00:00.000Z");
  let firstWindowItems = [deleted, kept];
  let firstWindowTruncated = false;
  loadAllStudentsCalendar = async (input) => {
    if (input?.start && input.start < "2026") return { items: [freshLater], ...laterWindow, truncated: false };
    return { items: firstWindowItems, ...firstWindow, truncated: firstWindowTruncated };
  };
  context.after(() => {
    loadAllStudentsCalendar = async () => ({ items: [], start: "2026-01-01T00:00:00.000Z", end: "2026-04-30T23:59:59.999Z", truncated: false });
    lastDailyListProps = null;
  });
  browser.history.replaceState({}, "", "/dashboard/admin?section=schedule&view=daily&student=all");
  await render(context, <AdminPortalClient
    initialLocation={resolvePortalLocation("admin", { section: "schedule", view: "daily", student: "all" })}
    initialUnifiedItems={[deleted, kept, staleLater, outside]} students={students}
    initialAllStudentsWindow={{ ...firstWindow, truncated: false }}
    adminId="admin" qnaThreads={[]} pendingAssignments={[]} referenceTime={new Date("2026-02-01T00:00:00.000Z")}
  />);
  const shownIds = () => (lastDailyListProps?.items ?? []).map((shown) => shown.id).sort();

  // 읽지 않은 기간으로 옮기면 그 기간 응답으로 교체한다: 응답에 없는 stale-later는 지우고 다른 기간 항목은 둔다.
  await act(async () => {
    lastDailyListProps?.onVisibleRangeChange?.(new Date("2025-09-07T00:00:00+09:00"), new Date("2025-09-13T23:59:59.999+09:00"));
  });
  await settle();
  assert.deepEqual(shownIds(), ["deleted", "fresh-later", "kept", "outside"]);

  // 응답이 상한에 걸려 잘렸으면 빠진 항목을 지우지 않는다.
  firstWindowItems = [kept];
  firstWindowTruncated = true;
  const pageShow = new browser.Event("pageshow");
  Object.defineProperty(pageShow, "persisted", { value: true });
  await act(async () => {
    browser.dispatchEvent(pageShow);
  });
  await settle();
  assert.deepEqual(shownIds(), ["deleted", "fresh-later", "kept", "outside"], "잘린 응답은 병합만 한다");

  // 돌아와 읽은 기간을 다시 받으면 다른 곳에서 지운 항목이 사라지고, 옮겨진 항목은 새 시각으로 바뀐다.
  firstWindowItems = [item("kept", "2026-03-01T01:00:00.000Z", "옮긴 일정")];
  firstWindowTruncated = false;
  const again = new browser.Event("pageshow");
  Object.defineProperty(again, "persisted", { value: true });
  await act(async () => {
    browser.dispatchEvent(again);
  });
  await settle();
  assert.deepEqual(shownIds(), ["fresh-later", "kept", "outside"], "기간 안에서 응답에 없는 항목만 지운다");
  assert.equal(lastDailyListProps?.items?.find((shown) => shown.id === "kept")?.title, "옮긴 일정");
});

test("학생 한 명 일정도 돌아와 다시 읽으면 다른 곳에서 지운 항목을 지우고, 잘린 응답이면 병합만 한다", async (context) => {
  const students = [
    { id: "student-1", email: "minji@example.test", displayName: "민지", createdAt: null, currentModule: null, nextLessonDate: null, pendingFeedbackCount: 0, openQnaCount: 0 },
  ];
  const item = (id: string, iso: string): UnifiedItem => ({
    id, type: "EVENT", subType: "PRACTICE", title: id, date: new Date(iso), endDate: null, metadata: {},
    space: { studentId: "student-1", label: "민지" }, source: { kind: "PORTAL", entity: "CALENDAR_EVENT", label: "포탈" },
  });
  const deleted = item("deleted", "2026-02-10T01:00:00.000Z");
  const kept = item("kept", "2026-02-11T01:00:00.000Z");
  const window = { start: "2025-02-01T00:00:00.000Z", end: "2027-02-01T23:59:59.999Z" };
  let truncated = true;
  const requested: string[] = [];
  loadStudentCalendarWindow = async (studentId) => {
    requested.push(studentId);
    return { items: [kept], ...window, truncated };
  };
  context.after(() => {
    loadStudentCalendarWindow = async () => ({ items: [], start: "2025-11-14T00:00:00.000Z", end: "2027-11-14T23:59:59.999Z", truncated: true });
    lastDailyListProps = null;
  });
  browser.history.replaceState({}, "", "/dashboard/admin?section=schedule&view=daily&student=student-1");
  await render(context, <AdminPortalClient
    initialLocation={resolvePortalLocation("admin", { section: "schedule", view: "daily", student: "student-1" })}
    initialStudentId="student-1"
    initialUnifiedItems={[deleted, kept]} students={students}
    adminId="admin" qnaThreads={[]} pendingAssignments={[]} referenceTime={new Date("2026-02-01T00:00:00.000Z")}
  />);
  const shownIds = () => (lastDailyListProps?.items ?? []).map((shown) => shown.id).sort();
  const returnToPage = async () => {
    const pageShow = new browser.Event("pageshow");
    Object.defineProperty(pageShow, "persisted", { value: true });
    await act(async () => { browser.dispatchEvent(pageShow); });
    await settle();
  };
  assert.deepEqual(shownIds(), ["deleted", "kept"]);

  await returnToPage();
  assert.deepEqual(requested, ["student-1"], "보고 있는 학생만 다시 읽는다");
  assert.deepEqual(shownIds(), ["deleted", "kept"], "잘린 응답은 병합만 한다");

  truncated = false;
  await returnToPage();
  assert.deepEqual(shownIds(), ["kept"], "읽은 기간 안에서 응답에 없는 항목은 지운다");
});

test("그룹 해제는 창 안 확인을 거치고, 쓰이는 그룹 노트가 남아 막히면 그 개수를 알리며, 저장·해제 결과는 목록 위 한 줄로 남긴다", async (context) => {
  const removals: string[] = [];
  removeGroup = async (groupId) => {
    removals.push(groupId);
    return removals.length === 1
      ? { ok: false, error: "그룹 노트 3개가 아직 쓰이고 있어 해제할 수 없습니다. 그룹 노트를 휴지통에 넣은 뒤 해제해 주세요(휴지통 노트는 그대로 보존됩니다)." }
      : { ok: true };
  };
  saveGroup = async () => ({ ok: true, id: "group-1" });
  context.after(() => {
    removeGroup = async () => ({ ok: true });
    saveGroup = async () => ({ ok: true });
  });
  const group = { id: "group-1", name: "화요일반", memberIds: ["student-1", "student-2"] };
  const students = [{ id: "student-1", label: "김학생" }, { id: "student-2", label: "이학생" }];
  function GroupScreen() {
    const [open, setOpen] = useState(true);
    const [notice, setNotice] = useState<string | null>(null);
    const noticeRef = useRef<HTMLParagraphElement>(null);
    return (
      <div>
        <p ref={noticeRef} role="status" tabIndex={-1} data-testid="group-notice">{notice ?? ""}</p>
        <button type="button" onClick={() => setOpen(true)}>그룹 다시 열기</button>
        {open ? (
          <LessonGroupDialog
            open
            onOpenChange={setOpen}
            group={group}
            groups={[group]}
            students={students}
            onDone={setNotice}
            focusAfterDissolve={() => noticeRef.current?.focus()}
          />
        ) : null}
      </div>
    );
  }
  await render(context, <GroupScreen />);
  const dialog = () => browser.document.querySelector('[role="dialog"]');
  const notice = () => browser.document.querySelector('[data-testid="group-notice"]');

  // 저장은 바로 하고 결과를 목록 위에 남긴다.
  await press("저장");
  assert.equal(dialog(), null);
  assert.equal(notice()?.textContent, "화요일반을 저장했습니다.");
  await press("그룹 다시 열기");

  // "그룹 해제"는 바로 실행하지 않고 창 안에 확인을 펼친다. 초점은 확인의 취소에서 시작한다.
  await press("그룹 해제");
  assert.equal(removals.length, 0);
  assert.equal(button("그룹 해제").getAttribute("aria-expanded"), "true");
  const panel = () => dialog()?.querySelector('[role="group"]');
  assert.equal(
    panel()?.querySelector("p")?.textContent,
    "화요일반을 해제할까요? 멤버의 레슨·과제·노트는 학생별로 그대로 남고, 그룹 캘린더 연결(Google·iCloud)은 풀립니다. 휴지통의 그룹 노트는 30일 보존 기간 동안 그룹 휴지통에 남습니다.",
  );
  assert.equal(browser.document.activeElement?.textContent, "취소");
  assert.ok(panel()?.contains(browser.document.activeElement));

  // 확인에서 누른 Esc는 창이 아니라 확인만 닫는다.
  await act(async () => {
    // 브라우저의 keydown처럼 취소할 수 있는 이벤트로 보낸다(창은 취소된 Esc를 무시한다).
    browser.document.activeElement?.dispatchEvent(new browser.KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true }));
  });
  await settle();
  assert.ok(dialog(), "창은 열려 있다");
  assert.equal(panel(), null);
  assert.equal(browser.document.activeElement?.textContent, "그룹 해제");

  // 휴지통 밖 그룹 노트가 남아 막히면 개수를 알리고 창은 그대로 둔다(휴지통 노트는 해제를 막지 않는다, 0039).
  await press("그룹 해제");
  await press("해제");
  assert.deepEqual(removals, ["group-1"]);
  assert.equal(
    dialog()?.querySelector('[role="alert"]')?.textContent,
    "그룹 노트 3개가 아직 쓰이고 있어 해제할 수 없습니다. 그룹 노트를 휴지통에 넣은 뒤 해제해 주세요(휴지통 노트는 그대로 보존됩니다).",
  );
  assert.equal(panel(), null, "확인은 닫힌다");

  // 해제하면 창을 닫고, 사라질 그룹 줄 대신 결과 줄로 초점을 옮긴다.
  await press("그룹 해제");
  await press("해제");
  await settle();
  assert.deepEqual(removals, ["group-1", "group-1"]);
  assert.equal(dialog(), null);
  assert.equal(notice()?.textContent, "화요일반을 해제했습니다.");
  assert.equal(browser.document.activeElement, notice());
});

test("수강 종료는 취소 우선 확인을 거치고, 성공하면 이동한 학생 목록에 결과 안내를 한 번 남긴다", async (context) => {
  const archived: string[] = [];
  let outcome: "error" | "redirect" | "throw" = "error";
  archiveAction = async (studentId) => {
    archived.push(studentId);
    if (outcome === "redirect") {
      throw Object.assign(new Error("NEXT_REDIRECT"), { digest: "NEXT_REDIRECT;push;/dashboard/admin?section=students;303;" });
    }
    if (outcome === "throw") throw new Error("network");
    return { ok: false, error: "이미 수강을 종료했거나 찾을 수 없는 학생입니다. 학생 목록을 새로 고쳐 주세요." };
  };
  context.after(() => {
    archiveAction = async () => ({ ok: false, error: "테스트 미설정" });
    flashNotice.clearFlashNotice(flashNotice.STUDENT_LIST_NOTICE_KEY);
  });
  const confirmButton = () => {
    const found = browser.document.querySelector('[role="group"] button[aria-describedby]');
    assert.ok(found instanceof browser.HTMLButtonElement, "확인 영역의 수강 종료 버튼");
    return found;
  };
  const confirmArchive = async () => {
    await press("수강 종료");
    await act(async () => confirmButton().click());
    await settle();
  };
  const alertText = () => browser.document.querySelector('[role="alert"]')?.textContent ?? null;
  const notice = () => flashNotice.peekFlashNotice(flashNotice.STUDENT_LIST_NOTICE_KEY);

  await render(context, <StudentArchiveControl studentId="student-1" studentName="김학생" />);
  assert.match(browser.document.body.textContent ?? "", /기록은 남고 언제든 복원할 수 있습니다/u);
  await press("수강 종료");
  assert.deepEqual(archived, [], "첫 누름은 확인만 연다");
  assert.equal(browser.document.activeElement?.textContent, "취소");
  assert.match(browser.document.body.textContent ?? "", /김학생의 수강을 종료할까요\? 모든 기기에서 로그아웃되고/u);
  assert.equal(button("수강 종료").getAttribute("aria-expanded"), "true");
  await press("취소");
  assert.equal(browser.document.querySelector('[role="group"]'), null);
  assert.equal(browser.document.activeElement?.textContent, "수강 종료", "닫으면 연 버튼으로 초점이 돌아온다");

  await confirmArchive();
  assert.deepEqual(archived, ["student-1"]);
  assert.match(alertText() ?? "", /이미 수강을 종료했거나/u, "서버가 거절한 이유를 보인다");
  assert.equal(notice(), null, "실패하면 목록 안내를 남기지 않는다");

  outcome = "throw";
  await confirmArchive();
  assert.match(alertText() ?? "", /수강을 종료하지 못했습니다/u);
  assert.equal(notice(), null);

  outcome = "redirect";
  await confirmArchive();
  assert.equal(alertText(), null, "redirect는 실패가 아니라 이동이다");
  assert.equal(notice(), "김학생의 수강을 종료했습니다.", "이동한 학생 목록이 처음 그릴 때 읽는다");
});

test("예정 레슨이 남은 학생의 수강 종료 확인은 '예정 레슨 N개도 지우기'를 켠 채 열고, 고른 대로 보내고 결과를 안내한다", async (context) => {
  const calls: [string, boolean | undefined][] = [];
  archiveAction = async (studentId, deleteUpcomingLessons) => {
    calls.push([studentId, deleteUpcomingLessons]);
    throw Object.assign(new Error("NEXT_REDIRECT"), { digest: "NEXT_REDIRECT;push;/dashboard/admin?section=students;303;" });
  };
  context.after(() => {
    archiveAction = async () => ({ ok: false, error: "테스트 미설정" });
    flashNotice.clearFlashNotice(flashNotice.STUDENT_LIST_NOTICE_KEY);
  });
  const checkbox = () => {
    const found = browser.document.querySelector('[role="group"] input[type="checkbox"]');
    assert.ok(found instanceof browser.HTMLInputElement, "확인 안의 예정 레슨 지우기 칸");
    return found;
  };
  const confirmButton = () => {
    const found = browser.document.querySelector('[role="group"] button[aria-describedby]');
    assert.ok(found instanceof browser.HTMLButtonElement);
    return found;
  };
  const notice = () => flashNotice.peekFlashNotice(flashNotice.STUDENT_LIST_NOTICE_KEY);

  await render(
    context,
    <StudentArchiveControl
      studentId="student-1"
      studentName="김학생"
      upcomingLessons={{
        count: 4,
        preview: [
          { key: "l-1", label: "11.25 (화) 19:00", group: true },
          { key: "l-2", label: "12.02 (화) 19:00", group: false },
          { key: "l-3", label: "12.09 (화) 19:00", group: false },
        ],
        hasGroupLesson: true,
      }}
    />,
  );
  assert.equal(browser.document.querySelector('input[type="checkbox"]'), null, "확인을 열기 전에는 없다");
  await press("수강 종료");
  assert.equal(checkbox().checked, true, "기본은 켬");
  assert.equal(browser.document.activeElement?.textContent, "취소", "초점은 여전히 취소");
  const label = checkbox().closest("label")?.textContent ?? "";
  assert.match(label, /^예정 레슨 4개도 지우기/u);
  assert.match(label, /11\.25 \(화\) 19:00 그룹레슨 · 12\.02 \(화\) 19:00 · 12\.09 \(화\) 19:00 외 1개\. 학생 일정과 구독 캘린더에서도 사라집니다\. 그룹레슨은 김학생 몫만 지웁니다\./u);

  await act(async () => confirmButton().click());
  await settle();
  assert.deepEqual(calls, [["student-1", true]]);
  assert.equal(notice(), "김학생의 수강을 종료했습니다. 예정 레슨 4개를 지웠습니다.");

  // 끄고 종료하면 레슨은 남기고, 다시 열면 기본(켬)으로 돌아온다.
  flashNotice.clearFlashNotice(flashNotice.STUDENT_LIST_NOTICE_KEY);
  assert.equal(browser.document.querySelector('[role="group"]'), null, "보낸 뒤 확인은 닫힌다");
  await press("수강 종료");
  await act(async () => checkbox().click());
  assert.equal(checkbox().checked, false);
  await press("취소");
  await press("수강 종료");
  assert.equal(checkbox().checked, true, "확인을 다시 열면 켬으로 돌아온다");
  await act(async () => checkbox().click());
  await act(async () => confirmButton().click());
  await settle();
  assert.deepEqual(calls[1], ["student-1", false]);
  assert.equal(notice(), "김학생의 수강을 종료했습니다. 예정 레슨 4개는 남겨 두었고 복원하면 다시 보입니다.");
});

test("학생 삭제는 삭제할 수 있는 가입 전 학생에게만 보이고, 위험 색 확인을 거쳐 이동한 목록에 결과 안내를 남긴다", async (context) => {
  const deleted: string[] = [];
  let outcome: "error" | "redirect" = "error";
  deleteAction = async (studentId) => {
    deleted.push(studentId);
    if (outcome === "redirect") {
      throw Object.assign(new Error("NEXT_REDIRECT"), { digest: "NEXT_REDIRECT;push;/dashboard/admin?section=students;303;" });
    }
    return { ok: false, error: "가입했거나 기록이 생겨 삭제하지 않았습니다. 수강 종료를 쓰세요." };
  };
  context.after(() => {
    deleteAction = async () => ({ ok: false, error: "테스트 미설정" });
    flashNotice.clearFlashNotice(flashNotice.STUDENT_LIST_NOTICE_KEY);
  });
  const text = () => browser.document.body.textContent ?? "";
  const notice = () => flashNotice.peekFlashNotice(flashNotice.STUDENT_LIST_NOTICE_KEY);

  // 가입한 학생은 아무것도 그리지 않고, 가입 전인데 지울 수 없으면 버튼 대신 이유만 보인다.
  const renderOnly = async (deletion: Parameters<typeof StudentDeleteControl>[0]["deletion"]) => {
    const root = await render(context, <StudentDeleteControl studentId="student-1" studentName="김학생" deletion={deletion} />);
    const seen = { text: text(), hasButton: browser.document.querySelector("button") !== null };
    await act(async () => root.unmount());
    return seen;
  };
  assert.deepEqual(await renderOnly({ kind: "signed-up" }), { text: "", hasButton: false });
  const records = await renderOnly({ kind: "has-records" });
  assert.equal(records.hasButton, false);
  assert.match(records.text, /기록이 있어 삭제할 수 없습니다\. 기록을 남기려면 수강 종료를 쓰세요/u);
  const group = await renderOnly({ kind: "in-group", groupName: "화요반" });
  assert.equal(group.hasButton, false);
  assert.match(group.text, /그룹 '화요반'에 속해 있어 삭제할 수 없습니다\. 그룹에서 뺀 뒤 삭제하세요/u);

  await render(context, <StudentDeleteControl studentId="student-1" studentName="김학생" deletion={{ kind: "deletable" }} />);
  assert.match(text(), /가입 전이고 기록이 없어 삭제할 수 있습니다\. 삭제하면 되돌릴 수 없습니다/u);
  await press("학생 삭제");
  assert.deepEqual(deleted, [], "첫 누름은 확인만 연다");
  assert.equal(browser.document.activeElement?.textContent, "취소");
  const panel = browser.document.querySelector('[role="group"]');
  assert.ok(panel?.className.includes("bg-destructive-muted"), "되돌릴 수 없는 일이라 위험 면");
  assert.match(text(), /김학생을 삭제할까요\? 계정과 가입 링크, 발급한 캘린더 구독 URL과 가이드 공개 설정이 함께 지워지고 되돌릴 수 없습니다/u);
  await press("취소");
  assert.equal(browser.document.activeElement?.textContent, "학생 삭제", "닫으면 연 버튼으로 초점이 돌아온다");

  await press("학생 삭제");
  await act(async () => button("삭제").click());
  await settle();
  assert.deepEqual(deleted, ["student-1"]);
  assert.match(browser.document.querySelector('[role="alert"]')?.textContent ?? "", /가입했거나 기록이 생겨 삭제하지 않았습니다/u);
  assert.equal(notice(), null, "실패하면 목록 안내를 남기지 않는다");

  outcome = "redirect";
  await press("학생 삭제");
  await act(async () => button("삭제").click());
  await settle();
  assert.equal(browser.document.querySelector('[role="alert"]'), null, "redirect는 실패가 아니라 이동이다");
  assert.equal(notice(), "김학생을 삭제했습니다.");
});

test("수강 종료한 학생은 확인 없이 바로 복원하고, 사라진 버튼 대신 결과 안내로 초점을 옮긴다", async (context) => {
  const restored: string[] = [];
  restoreAction = async (studentId) => {
    restored.push(studentId);
    return studentId === "student-2"
      ? { ok: true, name: "정학생" }
      : { ok: false, error: "이미 복원했거나 찾을 수 없는 학생입니다. 목록을 새로 고쳐 주세요." };
  };
  context.after(() => { restoreAction = async () => ({ ok: false, error: "테스트 미설정" }); });

  await render(context, <ArchivedStudentsClient students={[
    { id: "student-2", name: "정학생", email: "jung@example.com", archivedLabel: "11.18" },
    { id: "student-3", name: "student3@example.com", email: "student3@example.com", archivedLabel: "11.02" },
  ]} />);
  assert.match(browser.document.body.textContent ?? "", /2명 · 로그인할 수 없고 학생 목록·선택지에 보이지 않습니다/u);
  assert.equal(
    [...browser.document.querySelectorAll("a")].find((link) => link.textContent === "← 학생")?.getAttribute("href"),
    "/dashboard/admin?section=students",
  );
  await press("정학생 복원");
  assert.deepEqual(restored, ["student-2"], "확인 없이 바로 복원한다");
  const message = browser.document.querySelector('[aria-live="polite"] p');
  assert.equal(message?.textContent, "정학생을 복원했습니다. 다시 로그인할 수 있습니다.");
  assert.equal(browser.document.activeElement, message, "누른 행이 목록에서 빠지므로 결과 안내로 초점을 옮긴다");

  await press("student3@example.com 복원");
  assert.equal(browser.document.querySelector('[aria-live="polite"] p'), null);
  assert.match(browser.document.querySelector('[role="alert"]')?.textContent ?? "", /이미 복원했거나/u);
});

test("수강 종료한 학생 이름은 보기 전용 상세로 가고, 상세는 줄을 그 자리에서 펼치며 복원하면 학생 상세로 옮긴다", async (context) => {
  await render(context, <ArchivedStudentsClient students={[
    { id: "student-2", name: "정학생", email: "jung@example.com", archivedLabel: "11.18" },
  ]} />);
  const detailLinks = [...browser.document.querySelectorAll('a[href="/dashboard/admin/students/archived/student-2"]')];
  assert.equal(detailLinks.length, 2, "휴대폰 줄과 넓은 화면 이름이 같은 상세로 간다");
  for (const link of detailLinks) {
    assert.equal(link.querySelector("button"), null, "링크 안에 복원 버튼을 넣지 않는다");
    assert.match(link.textContent ?? "", /정학생/u);
  }
  await act(async () => browser.document.body.replaceChildren());

  const restored: string[] = [];
  restoreAction = async (studentId) => {
    restored.push(studentId);
    return restored.length === 1
      ? { ok: false, error: "이미 복원했거나 찾을 수 없는 학생입니다. 목록을 새로 고쳐 주세요." }
      : { ok: true, name: "정학생" };
  };
  context.after(() => { restoreAction = async () => ({ ok: false, error: "테스트 미설정" }); });
  routerReplacements.length = 0;
  await render(context, (
    <div>
      <ArchivedStudentBanner studentId="student-2" name="정학생" archivedLabel="11.18" />
      <ul>
        <ArchivedRecordRow title="15번째 수업" meta="11.11"><p>트랙 07</p></ArchivedRecordRow>
      </ul>
    </div>
  ));
  const note = browser.document.querySelector('[role="note"]');
  assert.equal(note?.textContent?.replace(/\s+/gu, " ").trim(), "수강 종료 · 보기 전용 · 11.18 종료. 로그인할 수 없고 고칠 수 없습니다.복원");
  assert.equal(browser.document.querySelectorAll("textarea, input, [contenteditable]").length, 0, "고칠 칸이 없다");

  const row = browser.document.querySelector("li > button[aria-expanded]");
  assert.ok(row instanceof browser.HTMLButtonElement);
  assert.equal(row.textContent, "15번째 수업11.11");
  assert.equal(row.getAttribute("aria-expanded"), "false");
  assert.equal(browser.document.body.textContent?.includes("트랙 07"), false);
  await act(async () => row.click());
  assert.equal(row.getAttribute("aria-expanded"), "true");
  const body = browser.document.getElementById(row.getAttribute("aria-controls") ?? "");
  assert.ok(body instanceof browser.HTMLElement);
  assert.equal(body.hidden, false);
  assert.equal(body.textContent, "트랙 07");
  await act(async () => row.click());
  assert.equal(body.hidden, true, "다시 누르면 접는다");

  await press("정학생 복원");
  await settle();
  assert.match(browser.document.querySelector('[role="alert"]')?.textContent ?? "", /이미 복원했거나/u);
  assert.deepEqual(routerReplacements, []);
  await press("정학생 복원");
  await settle();
  assert.deepEqual(restored, ["student-2", "student-2"]);
  assert.deepEqual(routerReplacements, ["/dashboard/admin/students/student-2"], "복원하면 다시 고칠 수 있는 학생 상세로 옮긴다");
});

// ── 코드 리뷰 2차 후속 화면(캔버스 "코드 리뷰 2차 후속" ①~⑤) ──

test("따로 내려받는 화면 조각은 내려받기에 실패하면 그 자리에 안내와 다시 시도를 보이고, 그리다 난 오류는 위로 넘긴다", async (context) => {
  const { retryableLazy, LazyLoadFailed } = await import("@/components/ui/retryable-lazy");
  context.mock.method(console, "error", () => {});
  let attempts = 0;
  const Piece = retryableLazy<{ label: string }>(
    async () => {
      attempts += 1;
      if (attempts === 1) throw new Error("Loading chunk failed");
      return function Loaded({ label }: { label: string }) { return <p>{label}</p>; };
    },
    {
      loading: <p>불러오는 중</p>,
      failed: (retry) => <LazyLoadFailed message="전체 내용을 불러오지 못했습니다." onRetry={retry} />,
    },
  );
  await render(context, <div><p>둘레 화면</p><Piece label="노트 본문" /></div>);
  const alert = browser.document.querySelector('[role="alert"]');
  assert.match(alert?.textContent ?? "", /전체 내용을 불러오지 못했습니다\./u);
  assert.match(browser.document.body.textContent ?? "", /둘레 화면/u, "둘레 화면은 그대로 남는다");
  await press("다시 시도");
  await settle();
  assert.equal(attempts, 2, "다시 시도는 그 조각만 다시 내려받는다");
  assert.equal(browser.document.querySelector('[role="alert"]'), null);
  assert.match(browser.document.body.textContent ?? "", /노트 본문/u);

  // 불러오는 중·실패 자리는 그 조각이 받을 props를 받아, 이미 아는 제목을 먼저 보일 수 있다.
  let titledAttempts = 0;
  const Titled = retryableLazy<{ title: string }>(
    async () => {
      titledAttempts += 1;
      if (titledAttempts === 1) throw new Error("Loading chunk failed");
      return function Loaded({ title }: { title: string }) { return <article>{title} 본문</article>; };
    },
    {
      loading: ({ title }) => <p>{title} 불러오는 중</p>,
      failed: (retry, { title }) => <div data-titled-failed><h2>{title}</h2><LazyLoadFailed message="전체 내용을 불러오지 못했습니다." onRetry={retry} /></div>,
    },
  );
  await render(context, <Titled title="11월 2주차 레슨 노트" />);
  assert.equal(browser.document.querySelector("[data-titled-failed] h2")?.textContent, "11월 2주차 레슨 노트", "실패 자리에 제목이 남는다");
  await press("다시 시도");
  await settle();
  assert.equal(browser.document.querySelector("article")?.textContent, "11월 2주차 레슨 노트 본문");

  // 내려받은 조각이 그려지다 던진 오류는 이 자리에서 삼키지 않는다(route 오류 화면이 맡는다).
  const Broken = retryableLazy<object>(
    async () => function Throws(): React.ReactElement { throw new Error("render failed"); },
    { loading: null, failed: () => <p>내려받기 실패 안내</p> },
  );
  class Outer extends React.Component<{ children: React.ReactNode }, { message: string | null }> {
    state: { message: string | null } = { message: null };
    static getDerivedStateFromError(error: unknown) { return { message: error instanceof Error ? error.message : "unknown" }; }
    render() { return this.state.message ? <p data-outer-error>{this.state.message}</p> : this.props.children; }
  }
  await render(context, <Outer><Broken /></Outer>);
  assert.equal(browser.document.querySelector("[data-outer-error]")?.textContent, "render failed");
  assert.doesNotMatch(browser.document.body.textContent ?? "", /내려받기 실패 안내/u);
});

test("컬럼 관리 창의 첫 포커스는 넓은 화면에서 새 컬럼 이름 칸, 좁은 화면에서 창 제목이다", async (context) => {
  const { ColumnManager } = await import("@/components/digging/ColumnManager");
  const originalMatchMedia = browser.matchMedia.bind(browser);
  let wide = true;
  browser.matchMedia = ((query: string) => (query === "(min-width: 768px)"
    ? { matches: wide, media: query, addEventListener() {}, removeEventListener() {} }
    : originalMatchMedia(query))) as typeof browser.matchMedia;
  context.after(() => { browser.matchMedia = originalMatchMedia; });
  const columns = [
    { id: "title", name: "트랙명", columnType: "text" as const, options: null, isDefault: true, sortOrder: 0 },
    { id: "mood", name: "분위기", columnType: "text" as const, options: null, isDefault: false, sortOrder: 1 },
  ];
  const screen = (open: boolean) => <ColumnManager open={open} onOpenChange={() => {}} columns={columns} onSuccess={() => {}} />;
  const root = await render(context, screen(true));
  assert.equal(browser.document.activeElement, browser.document.getElementById("digging-new-column-name"), "넓은 화면은 이름 칸에서 시작한다");

  await act(async () => root.render(screen(false)));
  await settle();
  wide = false;
  await act(async () => root.render(screen(true)));
  await settle();
  const title = [...browser.document.querySelectorAll('[role="dialog"] h2')].find((element) => element.textContent === "컬럼 관리");
  assert.ok(title);
  assert.equal(browser.document.activeElement, title, "좁은 화면은 키보드가 올라오지 않게 창 제목에서 시작한다");
});

test("컬럼이 상한에 닿으면 추가를 막고 이유를 보인다", async (context) => {
  const { ColumnManager } = await import("@/components/digging/ColumnManager");
  const { DIGGING_COLUMNS_MAX_COUNT } = await import("@/lib/digging-contract");
  const columns = Array.from({ length: DIGGING_COLUMNS_MAX_COUNT }, (_, index) => ({ id: `c-${index}`, name: `열 ${index}`, columnType: "text" as const, isDefault: index === 0 }));
  await render(context, <ColumnManager open onOpenChange={() => {}} columns={columns} onSuccess={() => {}} />);
  await fill("digging-new-column-name", "새 열");
  const add = button("추가");
  assert.equal(add.disabled, true, "상한이면 이름을 넣어도 추가할 수 없다");
  assert.match(browser.document.getElementById(add.getAttribute("aria-describedby") ?? "")?.textContent ?? "", new RegExp(`최대 ${DIGGING_COLUMNS_MAX_COUNT}개`, "u"));
});

test("댓글 칸은 5,000자에서 멈추고 4,500자부터 글자 수를 보이며, 잘린 붙여넣기는 따로 알린다", async (context) => {
  browser.localStorage.clear();
  await render(context, <PostDetailClient postId="limit-post" post={mixsetPost("limit-post", { mediaUrl: null, mediaObjectId: null }, "GENERAL")} initialCommentList={[]} currentUserId="student-limit" isAdmin={false} returnTo="/community" />);
  const input = browser.document.querySelector('input[name="content"]');
  assert.ok(input instanceof browser.HTMLInputElement);
  const lengthLine = () => {
    const ids = (input.getAttribute("aria-describedby") ?? "").split(" ").filter(Boolean);
    return ids.map((id) => browser.document.getElementById(id)).find((element) => element?.getAttribute("role") === "status") ?? null;
  };
  await fill("content", "가".repeat(4_499));
  assert.equal(lengthLine(), null, "4,500자 전에는 글자 수를 보이지 않는다");
  assert.doesNotMatch(browser.document.body.textContent ?? "", /\/ 5,000/u);

  await fill("content", "가".repeat(4_812));
  assert.equal(lengthLine()?.textContent, "4,812 / 5,000");
  assert.doesNotMatch(lengthLine()?.className ?? "", /text-destructive/u);

  await fill("content", "가".repeat(5_000));
  assert.equal(lengthLine()?.textContent, "5,000 / 5,000 · 더 입력할 수 없습니다.");
  assert.match(lengthLine()?.className ?? "", /text-destructive/u);

  await fill("content", "가".repeat(5_001));
  assert.equal(input.value.length, 5_000, "한 글자 더 쳐도 늘지 않는다");
  assert.equal(lengthLine()?.textContent, "5,000 / 5,000 · 더 입력할 수 없습니다.");

  await fill("content", "나".repeat(5_300));
  assert.equal(input.value, "나".repeat(5_000), "붙여넣은 글은 앞에서부터 5,000자까지만 들어간다");
  assert.equal(lengthLine()?.textContent, "5,000 / 5,000 · 5,000자까지만 들어갔습니다.");

  await fill("content", "나".repeat(4_600));
  assert.equal(lengthLine()?.textContent, "4,600 / 5,000", "줄이면 평소 글자 수로 돌아온다");
});

const PASTED_PNG = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==";

async function pasteIntoEditor(html: string) {
  const dom = browser.document.querySelector(".ProseMirror") as unknown as { editor?: Editor } | null;
  assert.ok(dom?.editor, "편집기가 준비됐다");
  const editor = dom.editor;
  await act(async () => {
    editor.commands.focus("end");
    editor.view.pasteHTML(html, new browser.Event("paste") as unknown as ClipboardEvent);
    await new Promise((resolve) => setTimeout(resolve, 10));
  });
}

test("FullEditor는 붙여넣은 글 속 data 이미지를 본문에 넣지 않고 파일로 올려 넣는다", { concurrency: false }, async (context) => {
  const { releases } = mockEditorImageUpload(context);
  const changes: string[] = [];
  await render(context, <FullEditor initialContent="<p>본문</p>" ariaLabel="본문" onChange={(html) => changes.push(html)} />);
  await settleEditor();
  await pasteIntoEditor(`<p>붙여넣은 글</p><img src="${PASTED_PNG}" alt="그림">`);
  await settleEditor();
  assert.ok(changes.at(-1)?.includes("붙여넣은 글"), "글은 바로 들어간다");
  assert.equal(changes.some((html) => html.includes("data:image")), false, "data 이미지는 본문에 들어가지 않는다");
  assert.match(browser.document.body.textContent ?? "", /이미지 1장 올리는 중…/u);
  await act(async () => { releases[0]?.(undefined as never); await new Promise((resolve) => setTimeout(resolve, 10)); });
  await settleEditor();
  assert.match(changes.at(-1) ?? "", /<img[^>]+src="\/api\/media\/30000000-0000-4000-8000-000000000001"/u, "올라간 이미지를 본문에 넣는다");
  assert.equal(changes.some((html) => html.includes("data:image")), false);
  assert.doesNotMatch(browser.document.body.textContent ?? "", /올리는 중/u);

  // 글을 쓰는 도중에 들어온 이미지는 선택된 채로 남지 않는다. 이어서 친 글자가 이미지를 지우면 안 된다.
  const editor = (browser.document.querySelector(".ProseMirror") as unknown as { editor: Editor }).editor;
  assert.equal(editor.state.selection.toJSON().type, "text", "커서는 이미지 뒤에 놓인다");
  await act(async () => {
    const { from, to } = editor.state.selection;
    editor.view.dispatch(editor.state.tr.insertText("이어 쓴 글", from, to));
    await new Promise((resolve) => setTimeout(resolve, 10));
  });
  await settleEditor();
  const continued = changes.at(-1) ?? "";
  assert.match(continued, /<img[^>]+src="\/api\/media\/30000000-0000-4000-8000-000000000001"/u, "이어 써도 이미지는 남는다");
  assert.ok(continued.indexOf("붙여넣은 글") < continued.indexOf("<img") && continued.indexOf("<img") < continued.indexOf("이어 쓴 글"), "붙여넣은 글, 이미지, 이어 쓴 글 순서다");
});

test("FullEditor는 고른 이미지를 넣은 뒤 커서를 이미지 뒤에 둬, 이어서 친 글자가 이미지를 지우지 않는다", { concurrency: false }, async (context) => {
  const { releases } = mockEditorImageUpload(context);
  const changes: string[] = [];
  await render(context, <FullEditor initialContent="<p>본문</p>" ariaLabel="본문" onChange={(html) => changes.push(html)} />);
  await settleEditor();
  const editor = (browser.document.querySelector(".ProseMirror") as unknown as { editor: Editor }).editor;
  await act(async () => { editor.commands.focus("end"); });
  await chooseEditorImage();
  await act(async () => { releases[0]?.(undefined as never); await new Promise((resolve) => setTimeout(resolve, 10)); });
  await settleEditor();
  const image = /<img[^>]+src="\/api\/media\/30000000-0000-4000-8000-000000000001"/u;
  assert.match(changes.at(-1) ?? "", image, "올라간 이미지를 본문에 넣는다");
  // 올리는 동안에도 글을 계속 쓴다. 이미지가 선택된 채로 들어오면 다음 글자가 이미지를 지운다.
  assert.equal(editor.state.selection.toJSON().type, "text", "커서는 이미지 뒤에 놓인다");
  await act(async () => {
    const { from, to } = editor.state.selection;
    editor.view.dispatch(editor.state.tr.insertText("이어 쓴 글", from, to));
    await new Promise((resolve) => setTimeout(resolve, 10));
  });
  await settleEditor();
  const continued = changes.at(-1) ?? "";
  assert.match(continued, image, "이어 써도 이미지는 남는다");
  assert.ok(continued.indexOf("본문") < continued.indexOf("<img") && continued.indexOf("<img") < continued.indexOf("이어 쓴 글"), "본문, 이미지, 이어 쓴 글 순서다");
});

test("FullEditor는 주소로 넣은 이미지·영상 뒤에 커서를 둬, 이어서 친 글자가 그 블록을 지우지 않는다", { concurrency: false }, async (context) => {
  const changes: string[] = [];
  await render(context, <FullEditor initialContent="<p>본문</p>" ariaLabel="본문" onChange={(html) => changes.push(html)} />);
  await settleEditor();
  const editor = (browser.document.querySelector(".ProseMirror") as unknown as { editor: Editor }).editor;
  const insertByUrl = async (toolbarLabel: string, url: string) => {
    await act(async () => { editor.commands.focus("end"); });
    await press(toolbarLabel);
    const input = browser.document.querySelector('[data-editor-insert-panel] input[type="url"]');
    assert.ok(input instanceof browser.HTMLInputElement);
    const setter = Object.getOwnPropertyDescriptor(browser.HTMLInputElement.prototype, "value")?.set;
    assert.ok(setter);
    await act(async () => {
      setter.call(input, url);
      input.dispatchEvent(new browser.Event("input", { bubbles: true }));
      input.dispatchEvent(new browser.Event("change", { bubbles: true }));
    });
    await press("삽입");
    await settleEditor();
  };
  const typeText = async (text: string) => {
    await act(async () => {
      const { from, to } = editor.state.selection;
      editor.view.dispatch(editor.state.tr.insertText(text, from, to));
      await new Promise((resolve) => setTimeout(resolve, 10));
    });
    await settleEditor();
  };

  await insertByUrl("이미지 주소로 넣기", "https://example.com/board.png");
  assert.equal(editor.state.selection.toJSON().type, "text", "커서는 이미지 뒤에 놓인다");
  await typeText("이미지 설명");
  assert.match(changes.at(-1) ?? "", /<img[^>]+src="https:\/\/example\.com\/board\.png"/u, "이어 써도 이미지는 남는다");

  await insertByUrl("유튜브 동영상 삽입", "https://www.youtube.com/watch?v=aqz-KE-bpKQ");
  assert.equal(editor.state.selection.toJSON().type, "text", "커서는 영상 뒤에 놓인다");
  await typeText("영상 설명");
  const html = changes.at(-1) ?? "";
  assert.match(html, /aqz-KE-bpKQ/u, "이어 써도 영상은 남는다");
  assert.ok(html.indexOf("board.png") < html.indexOf("이미지 설명") && html.indexOf("이미지 설명") < html.indexOf("aqz-KE-bpKQ") && html.indexOf("aqz-KE-bpKQ") < html.indexOf("영상 설명"), "넣은 순서대로 이어진다");
});

test("FullEditor는 붙여넣은 data 이미지 여러 장을 붙여넣은 순서대로 넣는다", { concurrency: false }, async (context) => {
  const { releases } = mockEditorImageUpload(context);
  const changes: string[] = [];
  await render(context, <FullEditor initialContent="<p>본문</p>" ariaLabel="본문" onChange={(html) => changes.push(html)} />);
  await settleEditor();
  await pasteIntoEditor(`<p>붙여넣은 글</p><img src="${PASTED_PNG}"><img src="${PASTED_PNG}">`);
  await settleEditor();
  for (const index of [0, 1]) {
    await act(async () => { releases[index]?.(undefined as never); await new Promise((resolve) => setTimeout(resolve, 10)); });
    await settleEditor();
  }
  const html = changes.at(-1) ?? "";
  const first = html.indexOf("/api/media/30000000-0000-4000-8000-000000000001");
  const second = html.indexOf("/api/media/30000000-0000-4000-8000-000000000002");
  assert.ok(first !== -1 && second !== -1, "두 장 모두 본문에 들어간다");
  assert.ok(first < second, "먼저 붙여넣은 이미지가 앞에 온다");
});

test("FullEditor는 붙여넣은 data 이미지를 넣지 못하면 몇 장을 왜 못 넣었는지 알린다", { concurrency: false }, async (context) => {
  mockEditorImageUpload(context);
  requestUpload = async () => ({ success: false, error: "저장 공간 오류" });
  const changes: string[] = [];
  await render(context, <FullEditor initialContent="<p>본문</p>" ariaLabel="본문" onChange={(html) => changes.push(html)} />);
  await settleEditor();
  await pasteIntoEditor(`<p>첫 글</p><img src="${PASTED_PNG}"><img src="${PASTED_PNG}">`);
  await settleEditor();
  assert.match(browser.document.body.textContent ?? "", /붙여넣은 이미지 2장을 올리지 못해 뺐습니다\. 이미지 버튼으로 다시 넣어 주세요\./u);
  assert.equal(changes.some((html) => html.includes("<img")), false, "올리지 못한 이미지는 본문에 없다");
  await press("닫기");
  assert.doesNotMatch(browser.document.body.textContent ?? "", /붙여넣은 이미지/u);

  // 형식이 맞지 않는 이미지는 올리지 않고 장수와 까닭을 알린다.
  await pasteIntoEditor('<p>둘째 글</p><img src="data:image/bmp;base64,Qk0=">');
  await settleEditor();
  assert.match(browser.document.body.textContent ?? "", /붙여넣은 이미지 1장을 넣지 못했습니다\./u);
  assert.equal(changes.some((html) => html.includes("data:image")), false);
  assert.ok(changes.at(-1)?.includes("둘째 글"));
});

test("제출 수정은 저장된 제출보다 오래된 이 기기 초안을 지우고 알리며, 더 새 초안은 그대로 복원한다", async (context) => {
  browser.localStorage.clear();
  editFreeSubmission = async () => ({ error: "테스트 미설정" });
  const listHref = "/dashboard/student?section=workspace&view=assignments";
  const savedAt = new Date("2026-11-14T03:00:00.000Z");
  const detail = (assignmentId: string, actorId: string) => (
    <AssignmentDetailClient
      key={`${assignmentId}:${actorId}`}
      assignmentId={assignmentId} actorId={actorId} mediaUrl={null} textHtml="<p>다른 기기에서 고친 글</p>" savedAt={savedAt} analysis={null} task={null} feedbackList={[]}
      isAdmin={false} deleteReturnTo={listHref} title="글 제출" submittedLabel="2026년 11월 14일 12:00 제출"
      submittedLabelShort="11월 14일 12:00 제출" breadcrumb={{ href: listHref, label: "과제" }} returnTo={listHref}
    />
  );
  const staleKey = createDocumentDraftKey("assignment-feedback", "student-stale", "free-submission:free-stale");
  browser.localStorage.setItem(staleKey, serializeFormDraft({ mediaUrl: "", text: "이 기기의 옛 초안" }, savedAt.getTime() - 60_000));
  const root = await render(context, detail("free-stale", "student-stale"));
  await press("제출 수정");
  await settle();
  const textarea = () => browser.document.getElementById("free-submission-free-stale-text") as unknown as HTMLTextAreaElement;
  assert.equal(textarea().value, "다른 기기에서 고친 글", "저장된 제출을 보인다");
  assert.match(browser.document.body.textContent ?? "", /다른 기기에서 고친 내용이 있습니다\. 이 기기에 남아 있던 이전 작성 내용은 지웠습니다\./u);
  assert.equal(browser.localStorage.getItem(staleKey), null, "오래된 초안은 남기지 않는다");
  assert.doesNotMatch(browser.document.body.textContent ?? "", /복구 가능한 작성본/u);

  // 다시 쓰기 시작하면 안내를 거두고 평소 임시 저장 문구로 돌아간다.
  const setter = Object.getOwnPropertyDescriptor(browser.HTMLTextAreaElement.prototype, "value")?.set;
  await act(async () => {
    textarea().focus();
    setter?.call(textarea(), "다른 기기에서 고친 글에 이어 씀");
    textarea().dispatchEvent(new browser.Event("input", { bubbles: true }) as unknown as Event);
  });
  await settle();
  assert.doesNotMatch(browser.document.body.textContent ?? "", /이전 작성 내용은 지웠습니다/u);
  await press("닫기");

  // 이 기기 초안이 더 새것이면 지금처럼 복원한다.
  const freshKey = createDocumentDraftKey("assignment-feedback", "student-fresh", "free-submission:free-fresh");
  browser.localStorage.setItem(freshKey, serializeFormDraft({ mediaUrl: "", text: "방금 쓰던 초안" }, savedAt.getTime() + 60_000));
  await act(async () => root.render(detail("free-fresh", "student-fresh")));
  await settle();
  await press("제출 수정");
  await settle();
  assert.equal((browser.document.getElementById("free-submission-free-fresh-text") as unknown as HTMLTextAreaElement).value, "방금 쓰던 초안");
  assert.match(browser.document.body.textContent ?? "", /저장되지 않은 작성 내용을 복원했습니다/u);
  assert.doesNotMatch(browser.document.body.textContent ?? "", /이전 작성 내용은 지웠습니다/u);
  assert.notEqual(browser.localStorage.getItem(freshKey), null);
});

test("제출 폼 링크 칸의 Enter는 제출하지 않고 글 칸으로 넘어간다", async (context) => {
  browser.localStorage.clear();
  editFreeSubmission = async () => ({ error: "테스트 미설정" });
  const listHref = "/dashboard/student?section=workspace&view=assignments";
  await render(context, (
    <AssignmentDetailClient
      assignmentId="free-enter" actorId="student-enter" mediaUrl="https://youtu.be/dQw4w9WgXcQ" textHtml={null} savedAt={new Date("2026-11-14T03:00:00.000Z")}
      analysis={null} task={null} feedbackList={[]} isAdmin={false} deleteReturnTo={listHref} title="링크 제출"
      submittedLabel="2026년 11월 14일 12:00 제출" submittedLabelShort="11월 14일 12:00 제출" breadcrumb={{ href: listHref, label: "과제" }} returnTo={listHref}
    />
  ));
  const media = browser.document.querySelector('[class*="@min-[720px]:grid-cols-"]');
  assert.ok(media?.parentElement?.classList.contains("@container"));
  assert.ok(media?.firstElementChild?.classList.contains("md:@min-[720px]:sticky"));
  assert.equal(media?.firstElementChild?.classList.contains("md:sticky"), false, "한 열에 독립적인 고정 규칙을 두지 않는다");
  assert.ok(media?.classList.contains("md:@min-[720px]:gap-7"));
  assert.ok(media?.classList.contains("md:@min-[900px]:gap-10"));
  await press("제출 수정");
  await settle();
  const link = browser.document.getElementById("free-submission-free-enter-media-url") as unknown as HTMLInputElement;
  assert.ok(link, "링크 칸");
  link.focus();
  const enter = new browser.KeyboardEvent("keydown", { key: "Enter", bubbles: true, cancelable: true });
  await act(async () => { link.dispatchEvent(enter as unknown as Event); });
  assert.equal(enter.defaultPrevented, true, "Enter로 암묵 제출하지 않는다");
  assert.equal(browser.document.activeElement?.id, "free-submission-free-enter-text", "글 칸으로 넘어간다");
  assert.equal(link.getAttribute("enterkeyhint"), "next");
});

test("받은 과제 제출 수정도 다른 기기에서 제출한 뒤 남은 이 기기 초안을 지우고 알린다", async (context) => {
  browser.localStorage.clear();
  const submittedAt = new Date("2026-11-14T03:00:00.000Z");
  const task = {
    id: "task-stale", title: "연습 일지", descriptionHtml: "<p>이번 주 연습</p>", submissionFormat: "TEXT" as const,
    dueAt: new Date(Date.now() + 86_400_000), occurrenceDate: null, recurrenceId: null, closedAt: null, version: 1, createdAt: new Date(),
    submission: { id: "submission-stale", mediaUrl: null, textHtml: "<p>다른 기기에서 낸 글</p>", analysisJson: null, submittedAt, updatedAt: null, reviewedAt: null, feedbackCount: 0 },
  };
  const key = createDocumentDraftKey("assignment-feedback", "student-task-stale", "task-submission:task-stale");
  browser.localStorage.setItem(key, serializeFormDraft({ mediaUrl: "", text: "내기 전에 이 기기에서 쓰던 글" }, submittedAt.getTime() - 3_600_000));
  await render(context, <AssignmentView actorId="student-task-stale" initialAssignments={[]} initialTasks={[task]} />);
  await press("제출 수정");
  await settle();
  const textarea = browser.document.getElementById("task-task-stale-text");
  assert.ok(textarea instanceof browser.HTMLTextAreaElement);
  assert.equal(textarea.value, "다른 기기에서 낸 글");
  assert.match(browser.document.body.textContent ?? "", /다른 기기에서 고친 내용이 있습니다\. 이 기기에 남아 있던 이전 작성 내용은 지웠습니다\./u);
  assert.equal(browser.localStorage.getItem(key), null);
});

test("관리자가 그룹 사본을 옮기기 전 확인 창은 취소·Esc면 제자리로, 확인이면 한 번만 옮긴다", { concurrency: false }, async (context) => {
  const calls: string[] = [];
  function Harness() {
    const [open, setOpen] = useState(true);
    return (
      <>
        <button type="button" onClick={() => setOpen(true)}>다시 끌기</button>
        <GroupCopyMoveDialog
          studentName="김학생"
          open={open}
          onCancel={() => { calls.push("cancel"); setOpen(false); }}
          onConfirm={() => { calls.push("confirm"); setOpen(false); }}
        />
      </>
    );
  }
  await render(context, <Harness />);
  const dialog = () => browser.document.querySelector('[role="dialog"]');
  assert.ok(dialog(), "끌어 놓으면 저장 전에 확인 창이 열린다");
  assert.match(dialog()!.textContent ?? "", /이 학생 일정만 옮길까요\?/u);
  assert.match(dialog()!.textContent ?? "", /김학생 일정만 그룹 일정에서 떼어지고, 다른 멤버 일정과 그룹 원본은 그대로입니다/u);
  assert.equal(browser.document.activeElement?.textContent, "취소", "취소에 먼저 초점이 간다");

  await press("취소");
  assert.deepEqual(calls, ["cancel"]);
  assert.equal(dialog(), null);

  await press("다시 끌기");
  await escape();
  assert.deepEqual(calls, ["cancel", "cancel"], "Esc도 취소(제자리)다");

  await press("다시 끌기");
  await press("이 학생 일정만 옮기기");
  assert.deepEqual(calls, ["cancel", "cancel", "confirm"], "확인은 취소를 함께 부르지 않는다");
  assert.equal(dialog(), null);
});

test("digging board deletes a track at once and the undo toast puts it back at the same place", async (context) => {
  const tracks = [
    { id: "track-1", linkUrl: null, createdAt: new Date("2026-10-09T02:00:00.000Z"), values: { title: "Intro" } },
    { id: "track-2", linkUrl: null, createdAt: new Date("2026-10-09T01:00:00.000Z"), values: { title: "Peak" } },
  ];
  const deleted: string[] = [];
  const restored: unknown[] = [];
  deleteTrack = async (trackId) => { deleted.push(trackId); return tracks.find((track) => track.id === trackId) ?? null; };
  restoreTrack = async (snapshot) => { restored.push(snapshot); return snapshot; };
  context.after(() => {
    deleteTrack = async () => null;
    restoreTrack = async (snapshot) => snapshot;
  });
  await render(context, <DiggingBoard
    initialColumns={[{ id: "title", name: "트랙명", columnType: "text", options: null, isDefault: true, sortOrder: 0 }]}
    initialTracks={tracks}
  />);
  const titles = () => [...browser.document.querySelectorAll('table input[aria-label="트랙명"]')].map((input) => (input instanceof browser.HTMLInputElement ? input.value : ""));
  assert.deepEqual(titles(), ["Intro", "Peak"]);
  const remove = browser.document.querySelector('table button[aria-label="‘Intro’ 트랙 삭제"]');
  assert.ok(remove instanceof browser.HTMLButtonElement);
  await act(async () => remove.click());
  await settle();
  // 확인 없이 바로 지운다.
  assert.deepEqual(deleted, ["track-1"]);
  assert.deepEqual(titles(), ["Peak"]);
  assert.match(browser.document.body.textContent ?? "", /‘Intro’ 트랙을 삭제했습니다\./u);
  const undo = [...browser.document.querySelectorAll("button")].find((element) => element.textContent === "되돌리기");
  assert.ok(undo instanceof browser.HTMLButtonElement);
  await act(async () => undo.click());
  await settle();
  assert.equal(restored.length, 1);
  assert.deepEqual(titles(), ["Intro", "Peak"], "원래 자리로 돌아온다");
});

test("좁은 화면의 상단 막대에서 주 노트로 돌아오고 다른 경로에는 지난 노트의 안내가 남지 않는다", async (context) => {
  const { NoteReferenceButton } = await import("@/components/notes/NoteReferencePicker");
  browser.happyDOM.setURL("https://portal.test/dashboard/admin/students/qa-student/notes/new");
  const shell = (groupId: string | null, notes = true) => (
    <AppSidebar role="admin" displayName="Stann" ownerId="admin-1" canDeleteAccount={false} pendingPage={null}>
      {notes ? <NoteReferenceButton
        source={{ kind: "new", studentId: "qa-student", groupId }}
        scopeKey={groupId ?? "personal"}
      /> : <div>업무함 본문</div>}
    </AppSidebar>
  );
  const root = await render(context, shell(null));
  const heading = () => browser.document.getElementById("note-reference-heading");
  const primary = () => browser.document.querySelector(".pane-primary");
  await press("옆에 열기");
  assert.ok(primary()?.hasAttribute("inert"));
  assert.equal(browser.document.activeElement, heading());
  const topBarReturn = browser.document.querySelector("header button");
  assert.ok(topBarReturn instanceof browser.HTMLButtonElement);
  assert.equal(topBarReturn.textContent?.trim(), "편집 노트 보기");
  await act(async () => topBarReturn.click());
  assert.equal(primary()?.hasAttribute("inert"), false);
  assert.equal(browser.document.activeElement?.textContent?.trim(), "옆 노트 보기");
  assert.equal(browser.document.activeElement?.getAttribute("aria-expanded"), "false");

  await press("옆 노트 보기");
  await act(async () => root.render(shell("qa-group")));
  assert.match(browser.document.body.textContent ?? "", /노트의 저장 위치가 바뀌어 지난 노트를 닫았습니다/u);
  browser.happyDOM.setURL("https://portal.test/dashboard/admin?section=work");
  await act(async () => root.render(shell(null, false)));
  assert.doesNotMatch(browser.document.body.textContent ?? "", /노트의 저장 위치가 바뀌어 지난 노트를 닫았습니다/u);
});

test("옆 날짜 메모의 저장을 먼저 시도하고 날짜·앱 이동은 취소할 수 있다", async (context) => {
  const { NoteDateMemoButton } = await import("@/components/notes/NoteDateMemoButton");
  const { useProgressRouter } = await import("@/components/app-shell/NavigationProgress");
  browser.happyDOM.setURL("https://portal.test/dashboard/notes/qa-side");
  const previousSave = saveInstructorMemoMock;
  let release: (() => void) | undefined;
  let called = 0;
  saveInstructorMemoMock = async (_scope, payload) => {
    called += 1;
    await new Promise<void>((resolve) => { release = resolve; });
    return { ok: true, memo: { memoId: "side", contentHtml: payload.contentHtml, version: 1, updatedAt: new Date() } };
  };
  context.after(() => { saveInstructorMemoMock = previousSave; release?.(); });
  function MoveButton() {
    const router = useProgressRouter();
    return <button type="button" onClick={() => router.replace("/dashboard/admin/notes")}>다른 화면으로</button>;
  }
  await render(context, <AppSidebar role="admin" displayName="Stann" ownerId="qa-side-admin" canDeleteAccount={false} pendingPage={null}>
    <input aria-label="주 노트 입력" defaultValue="유지할 입력" />
    <MoveButton />
    <NoteDateMemoButton studentId="side-student" noteId="qa-side" config={{
      groupId: null, defaultDate: "2026-12-17", legacyMemo: null, members: [{ studentId: "side-student", name: "메모 학생" }],
    }} />
  </AppSidebar>);
  const noteInput = browser.document.querySelector('input[aria-label="주 노트 입력"]');
  await press("날짜 메모 옆에 열기");
  const section = browser.document.getElementById("note-reference-pane");
  const editor = section?.querySelector(".ProseMirror") as (HTMLElement & { editor?: Editor }) | null;
  assert.ok(editor?.editor);
  await act(async () => {
    editor.editor!.commands.setContent("<p>보조 칸 저장 대기</p>", { emitUpdate: true });
  });
  await press("다음 날");
  assert.equal(called, 1, "날짜를 바꾸기 전에 현재 편집기의 저장을 먼저 시도한다");
  assert.match(browser.document.querySelector('[role="dialog"]')?.textContent ?? "", /저장 중인 작업/u);
  assert.equal(browser.document.activeElement?.textContent, "취소");
  await press("취소");
  assert.equal(section?.querySelector("time")?.getAttribute("datetime"), "2026-12-17");

  const before = routerReplacements.length;
  await press("편집 노트 보기");
  await press("다른 화면으로");
  assert.equal(routerReplacements.length, before);
  assert.equal(called, 1, "저장 중에는 동일 요청을 다시 보내지 않는다");
  assert.strictEqual(browser.document.querySelector('input[aria-label="주 노트 입력"]'), noteInput);
  await act(async () => { release?.(); });
  await press("저장하고 이동");
  assert.deepEqual(routerReplacements.slice(before), ["/dashboard/admin/notes"]);
  assert.equal(browser.document.querySelector('[role="dialog"]'), null);
});

test("같은 날짜를 옆에 열어도 수업 도구의 메모 묶음과 학생 전체 탭을 열 수 있다", async (context) => {
  const { NoteDateMemoButton } = await import("@/components/notes/NoteDateMemoButton");
  browser.happyDOM.setURL("https://portal.test/dashboard/notes/memo-bundle");
  const memo = {
    groupId: null,
    initialHead: { date: "2026-12-17", createdAt: new Date("2026-12-17T00:00:00Z"), version: 1, groupId: null },
    legacyMemo: null, members: [{ studentId: "bundle-student", name: "메모 학생" }],
  };
  await render(context, <AppSidebar role="admin" displayName="Stann" ownerId="bundle-admin" canDeleteAccount={false} pendingPage={null}>
    <NoteLessonFrame noteId="memo-bundle" actorId="bundle-admin" instructor={{ studentId: "bundle-student", memo }}>
      {(toolsButton) => <div>
        {toolsButton("sm")}
        <NoteDateMemoButton config={memo} noteId="memo-bundle" studentId="bundle-student" />
      </div>}
    </NoteLessonFrame>
  </AppSidebar>);
  await press("날짜 메모 옆에 열기");
  const side = browser.document.getElementById("note-reference-pane");
  const originalEditor = side?.querySelector(".ProseMirror");
  assert.ok(originalEditor);
  await press("편집 노트 보기");
  await press("수업 도구");
  const toolMemo = [...browser.document.querySelectorAll("aside button")].find((item) => item.textContent?.includes("비공개 메모"));
  assert.ok(toolMemo instanceof browser.HTMLButtonElement);
  const openBundle = async () => {
    await act(async () => toolMemo.click());
    await settle();
    assert.equal(toolMemo.getAttribute("aria-expanded"), "true");
  };
  await openBundle();
  const bundle = browser.document.getElementById(toolMemo.getAttribute("aria-controls")!);
  assert.equal(bundle?.querySelector(".ProseMirror"), null);
  assert.match(bundle?.textContent ?? "", /편집 중인 곳으로/u);
  await press("편집 중인 곳으로");
  assert.equal(side?.hasAttribute("hidden"), false);
  assert.strictEqual(side?.querySelector(".ProseMirror"), originalEditor);
  await press("편집 노트 보기");
  await press("수업 도구");
  await press("학생 전체");
  assert.ok(bundle?.querySelector(".ProseMirror"));
  await act(async () => toolMemo.click());
  await settle();
  await openBundle();
  assert.equal(bundle?.querySelector('button[aria-pressed="true"]')?.textContent, "학생 전체");
  assert.strictEqual(side?.querySelector(".ProseMirror"), originalEditor);
});

test("충돌한 옆 메모는 닫기와 교체 전에 취소할 수 있고 초안을 보관한 뒤 이동한다", async (context) => {
  const { NoteDateMemoButton } = await import("@/components/notes/NoteDateMemoButton");
  const { NoteReferenceButton } = await import("@/components/notes/NoteReferencePicker");
  const draftKey = createDocumentDraftKey("instructor-memo", "conflict-admin", "date:conflict-student:2026-12-17");
  browser.happyDOM.setURL("https://portal.test/dashboard/notes/conflict-side");
  const previousSave = saveInstructorMemoMock;
  saveInstructorMemoMock = async () => ({
    ok: false, error: "충돌", conflict: { memoId: "side", contentHtml: "<p>다른 기기</p>", version: 1, updatedAt: null },
  });
  context.after(() => { saveInstructorMemoMock = previousSave; });
  await render(context, <AppSidebar role="admin" displayName="Stann" ownerId="conflict-admin" canDeleteAccount={false} pendingPage={null}>
    <NoteReferenceButton source={{ kind: "note", noteId: "conflict-side" }} scopeKey="conflict-side" />
    <NoteDateMemoButton studentId="conflict-student" noteId="conflict-side" config={{
      groupId: null, defaultDate: "2026-12-17", legacyMemo: null, members: [{ studentId: "conflict-student", name: "메모 학생" }],
    }} />
  </AppSidebar>);
  await press("날짜 메모 옆에 열기");
  const editor = browser.document.querySelector("#note-reference-pane .ProseMirror") as (HTMLElement & { editor?: Editor }) | null;
  assert.ok(editor?.editor);
  await act(async () => { editor.editor!.commands.setContent("<p>내 초안 그대로</p>", { emitUpdate: true }); });
  const beforeUnload = new browser.Event("beforeunload", { cancelable: true });
  await act(async () => browser.dispatchEvent(beforeUnload));
  assert.equal(beforeUnload.defaultPrevented, true);
  await press("날짜 메모 닫기");
  assert.equal(browser.document.activeElement?.textContent, "취소");
  await press("취소");
  assert.strictEqual(browser.document.querySelector("#note-reference-pane .ProseMirror"), editor);
  await press("편집 노트 보기");
  await press("옆에 열기");
  await press("저장하고 이동");
  assert.match(browser.document.querySelector('[role="dialog"]')?.textContent ?? "", /이 기기에 초안을 남기고/u);

  const storage = browser.localStorage;
  const raw = Object.getOwnPropertyDescriptor(browser, "localStorage");
  Object.defineProperty(browser, "localStorage", { configurable: true, get: () => { throw new Error("storage blocked"); } });
  try {
    await press("저장하지 않고 이동");
    assert.match(browser.document.querySelector('[role="dialog"]')?.textContent ?? "", /초안을 보관하지 못했습니다/u);
    assert.strictEqual(browser.document.querySelector("#note-reference-pane .ProseMirror"), editor);
  } finally {
    if (raw) Object.defineProperty(browser, "localStorage", raw);
    else Reflect.deleteProperty(browser, "localStorage");
  }
  await press("저장하지 않고 이동");
  assert.equal(browser.document.querySelector('[role="dialog"]'), null);
  assert.equal(browser.document.querySelector("#note-reference-pane .ProseMirror"), null);
  assert.match(storage.getItem(draftKey) ?? "", /내 초안 그대로/u);
  assert.equal(browser.document.querySelector("#note-reference-heading")?.textContent?.trim(), "지난 노트");
});

test("링크 확인 중 알림을 보관하고 Navigation API 없는 뒤로에서 실제 출발 노트로 돌려보낸다", async (context) => {
  const { NoteDateMemoButton } = await import("@/components/notes/NoteDateMemoButton");
  const { NavigationProgress } = await import("@/components/app-shell/NavigationProgress");
  const { ServiceWorkerNavigation } = await import("@/components/push/ServiceWorkerNavigation");
  const { useLogoutSubmit } = await import("@/components/auth/useLogoutSubmit");
  const worker = new browser.EventTarget();
  const priorWorker = Object.getOwnPropertyDescriptor(browser.navigator, "serviceWorker");
  Object.defineProperty(browser.navigator, "serviceWorker", { configurable: true, value: worker });
  const previousSave = saveInstructorMemoMock;
  let finishSave: (() => void) | undefined;
  saveInstructorMemoMock = async (_scope, input) => {
    await new Promise<void>((resolve) => { finishSave = resolve; });
    return { ok: true, memo: { memoId: "side-nav", contentHtml: input.contentHtml, version: 1, updatedAt: null } };
  };
  context.after(() => {
    finishSave?.();
    saveInstructorMemoMock = previousSave;
    if (priorWorker) Object.defineProperty(browser.navigator, "serviceWorker", priorWorker);
    else Reflect.deleteProperty(browser.navigator, "serviceWorker");
  });
  browser.happyDOM.setURL("https://portal.test/dashboard/admin");
  let linksFollowed = 0;
  function LogoutProbe() {
    const logout = useLogoutSubmit("navigation-admin");
    return <button type="button" onClick={logout.start}>이 계정 로그아웃</button>;
  }
  const view = (showNote: boolean) => <>
    <NavigationProgress />
    <ServiceWorkerNavigation />
    <AppSidebar role="admin" displayName="Stann" ownerId="navigation-admin" canDeleteAccount={false} pendingPage={null}>
      <a href="/dashboard/admin/notes" data-review-link onClick={(event) => { event.preventDefault(); linksFollowed += 1; }}>노트 목록 링크</a>
      <LogoutProbe />
      {showNote ? <NoteDateMemoButton studentId="navigation-student" noteId="review-navigation" config={{
        groupId: null, defaultDate: "2026-12-17", legacyMemo: null, members: [{ studentId: "navigation-student", name: "메모 학생" }],
      }} /> : null}
    </AppSidebar>
  </>;
  const root = await render(context, view(false));
  browser.happyDOM.setURL("https://portal.test/dashboard/notes/review-navigation");
  await act(async () => root.render(view(true)));
  await press("날짜 메모 옆에 열기");
  const menuEditor = browser.document.querySelector("#note-reference-pane .ProseMirror") as (HTMLElement & { editor?: Editor }) | null;
  assert.ok(menuEditor?.editor);
  await act(async () => { menuEditor.editor!.commands.setContent("<p>보존할 옆 메모</p>", { emitUpdate: true }); });
  await press("편집 노트 보기");
  const link = browser.document.querySelector("[data-review-link]");
  assert.ok(link instanceof browser.HTMLAnchorElement);
  await act(async () => link.click());
  assert.equal(linksFollowed, 0, "링크의 실제 클릭 핸들러보다 앞에서 보류한다");
  assert.ok(browser.document.querySelector('[role="dialog"]'));

  let acknowledgement: unknown;
  const message = new browser.MessageEvent("message", { data: { type: "portal:navigate", url: "/dashboard/admin/notes" } });
  Object.defineProperty(message, "ports", { value: [{ postMessage: (value: unknown) => { acknowledgement = value; } }] });
  await act(async () => worker.dispatchEvent(message));
  assert.equal(acknowledgement, "navigated");
  const before = routerPushes.length;
  await press("취소");
  assert.equal(routerPushes.length, before, "알림 이동은 확인하던 링크를 취소해도 몰래 실행하지 않는다");
  assert.ok(button("알림 화면 열기"));
  await press("알림 화면 열기");
  assert.ok(browser.document.querySelector('[role="dialog"]'));
  assert.equal(routerPushes.length, before);
  await press("취소");

  await press("이 계정 로그아웃");
  assert.ok(button("저장하고 로그아웃"));
  await press("취소");

  browser.happyDOM.setURL("https://portal.test/dashboard/admin");
  // The app can render the traversal destination before the browser emits popstate.
  await act(async () => root.render(view(false)));
  const back = new browser.PopStateEvent("popstate");
  Object.defineProperty(back, "isTrusted", { value: true });
  await act(async () => browser.dispatchEvent(back));
  assert.strictEqual(browser.document.querySelector("#note-reference-pane .ProseMirror"), menuEditor);
  await press("메모 작업으로 돌아가기");
  assert.deepEqual(routerPushes.slice(before), ["https://portal.test/dashboard/notes/review-navigation"]);

  browser.happyDOM.setURL("https://portal.test/dashboard/notes/review-navigation");
  await act(async () => root.render(view(true)));
  await act(async () => link.click());
  assert.equal(linksFollowed, 0);
  await act(async () => { finishSave?.(); });
  await press("저장하고 이동");
  assert.equal(linksFollowed, 1, "승인한 링크를 한 번만 재실행한다");
});

test("두 칸 구분기의 방향키와 Home·End는 실제 접근성 값을 바꾼다", async (context) => {
  const { NoteReferenceButton } = await import("@/components/notes/NoteReferencePicker");
  const previous = globalThis.ResizeObserver;
  globalThis.ResizeObserver = class {
    constructor(private readonly notify: () => void) {}
    observe(target: HTMLElement) {
      if (!target.matches(".pane-breakpoint")) return;
      target.style.display = "block";
      Object.defineProperty(target.closest(".app-content"), "clientWidth", { configurable: true, value: 1040 });
      this.notify();
    }
    disconnect() {}
    unobserve() {}
  } as unknown as typeof ResizeObserver;
  context.after(() => { globalThis.ResizeObserver = previous; });
  await render(context, <AppSidebar role="admin" displayName="Stann" ownerId="divider-admin" canDeleteAccount={false} pendingPage={null}>
    <NoteReferenceButton source={{ kind: "note", noteId: "separator-note" }} scopeKey="separator-note" />
  </AppSidebar>);
  await press("옆에 열기");
  const separator = browser.document.querySelector('[role="separator"]');
  assert.ok(separator instanceof browser.HTMLElement);
  const keyboard = (key: string) => act(async () => { separator.dispatchEvent(new browser.KeyboardEvent("keydown", { key, bubbles: true, cancelable: true })); });
  const ratio = () => Number(separator.getAttribute("aria-valuenow"));
  await keyboard("Home");
  const minimum = ratio();
  assert.equal(minimum, Number(separator.getAttribute("aria-valuemin")));
  await keyboard("ArrowRight");
  assert.ok(ratio() > minimum);
  await keyboard("ArrowLeft");
  assert.equal(ratio(), minimum);
  await keyboard("End");
  assert.equal(ratio(), Number(separator.getAttribute("aria-valuemax")));
});

test("왼쪽 아이콘 레일 접기: 같은 버튼으로 초점을 유지하며 전환하고, 툴팁(Esc)·업무 건수·가이드 숨김·모바일 서랍 분리를 지킨다", async (context) => {
  browser.happyDOM.setURL("https://portal.test/dashboard/admin?section=work");
  browser.document.cookie = "portal-nav-rail=; Max-Age=0; Path=/";
  const adminRoot = await render(context, (
    <PanelPreferencesProvider initial={{ navRail: false, toolsFolded: false }}>
      <AppSidebar
        role="admin"
        displayName="Stann"
        ownerId="admin-1"
        canDeleteAccount={false}
        workCount={3}
        pendingPage={<div>loading</div>}
      >
        <div>본문</div>
      </AppSidebar>
    </PanelPreferencesProvider>
  ));

  const aside = browser.document.querySelector('aside[aria-label="사이드바"]');
  assert.ok(aside instanceof browser.HTMLElement);
  assert.equal(aside.getAttribute("data-nav-rail"), "expanded");

  const toggle = aside.querySelector('[data-panel-toggle="left"]');
  assert.ok(toggle instanceof browser.HTMLButtonElement);
  assert.equal(toggle.getAttribute("aria-label"), "메뉴 접기");
  assert.equal(toggle.getAttribute("aria-expanded"), "true");
  const navId = toggle.getAttribute("aria-controls");
  assert.ok(navId && aside.querySelector("nav")?.id === navId, "aria-controls가 주요 메뉴 nav를 가리킨다");

  // 접기 전환 후 같은 버튼 DOM 요소와 초점이 유지된다.
  await act(async () => {
    toggle.focus();
    toggle.click();
  });
  await settle();
  assert.equal(aside.querySelector('[data-panel-toggle="left"]'), toggle, "전환 뒤에도 같은 button 요소");
  assert.equal(browser.document.activeElement, toggle, "전환 뒤에도 같은 초점 유지");
  assert.equal(aside.getAttribute("data-nav-rail"), "collapsed");
  assert.equal(toggle.getAttribute("aria-label"), "메뉴 펼치기");
  assert.equal(toggle.getAttribute("aria-expanded"), "false");
  assert.match(browser.document.cookie, /portal-nav-rail=1/u);

  // 레일 상태에서 로고·만들기 +·메뉴 링크(sr-only·활성·업무 건수)·계정이 모두 44×44로 유지된다.
  const createTrigger = aside.querySelector("[data-create-menu-trigger]");
  assert.ok(createTrigger?.className.includes("size-11"));
  const activeLink = aside.querySelector('a[aria-current="page"]');
  assert.ok(activeLink instanceof browser.HTMLAnchorElement);
  assert.ok(activeLink.className.includes("size-11"));
  assert.match(activeLink.querySelector("span.sr-only")?.textContent ?? "", /업무함/u);
  const badge = activeLink.querySelector('[role="img"]');
  assert.equal(badge?.textContent, "3");
  assert.match(badge?.getAttribute("aria-label") ?? "", /3/u);
  const accountBtn = aside.querySelector('button[aria-label="계정 메뉴"]');
  assert.ok(accountBtn?.className.includes("size-11"));

  // 레일 항목 focus 시 툴팁이 뜨고 Esc로 닫힌다.
  await act(async () => { activeLink.focus(); });
  await settle();
  assert.match(browser.document.querySelector('[role="tooltip"][data-rail-tooltip]')?.textContent ?? "", /업무함/u);
  await escape();
  assert.equal(browser.document.querySelector('[role="tooltip"][data-rail-tooltip]'), null, "Esc로 툴팁 닫힘");

  // 모바일 서랍 열기/닫기가 데스크톱 레일 선호를 바꾸지 않는다.
  const mobileMenuOpen = browser.document.querySelector('button[aria-label="메뉴 열기"]');
  assert.ok(mobileMenuOpen instanceof browser.HTMLButtonElement);
  await act(async () => { mobileMenuOpen.click(); });
  await settle();
  const mobileMenuClose = browser.document.querySelector('button[aria-label="메뉴 닫기"]');
  assert.ok(mobileMenuClose instanceof browser.HTMLButtonElement);
  await act(async () => { mobileMenuClose.click(); });
  await settle();
  assert.equal(aside.getAttribute("data-nav-rail"), "collapsed", "서랍 닫기가 데스크톱 선호를 바꾸지 않는다");
  assert.match(browser.document.cookie, /portal-nav-rail=1/u);

  // 학생 가이드 비공개는 레일에서도 유지된다.
  await act(async () => adminRoot.unmount());
  await settle();
  await render(context, (
    <PanelPreferencesProvider initial={{ navRail: true, toolsFolded: false }}>
      <AppSidebar
        role="student"
        displayName="민지"
        ownerId="student-1"
        canDeleteAccount={false}
        guideHidden
        pendingPage={<div>loading</div>}
      >
        <div>학생 본문</div>
      </AppSidebar>
    </PanelPreferencesProvider>
  ));
  assert.equal(browser.document.querySelector('aside a[href="/dashboard/guide"]'), null, "가이드 비공개 유지");
});

test("오른쪽 수업 도구 접기: 언마운트 없이 hidden/inert 전환·초점/스크롤/타이머/탭/메모 실패 상태 유지·닫힌 메모 시점 삽입 차단·서랍 분리", async (context) => {
  browser.document.cookie = "portal-tools-fold=; Max-Age=0; Path=/";
  browser.localStorage.clear();

  // matchMedia 제어(xl 이상 ↔ xl 미만)
  const originalMatchMedia = browser.matchMedia;
  let xlMatches = true;
  const mediaListeners = new Set<() => void>();
  browser.matchMedia = ((query: string) => ({
    matches: query.includes("80rem") ? xlMatches : false,
    media: query,
    onchange: null,
    addEventListener: (_type: string, listener: () => void) => { mediaListeners.add(listener); },
    removeEventListener: (_type: string, listener: () => void) => { mediaListeners.delete(listener); },
    addListener: () => {},
    removeListener: () => {},
    dispatchEvent: () => true,
  })) as unknown as typeof browser.matchMedia;
  const setXl = async (next: boolean) => {
    xlMatches = next;
    await act(async () => { for (const listener of mediaListeners) listener(); });
    await settle();
  };
  const previousSaveMemo = saveInstructorMemoMock;
  saveInstructorMemoMock = async () => ({ ok: false, error: "저장 실패 테스트" });
  context.after(() => {
    browser.matchMedia = originalMatchMedia;
    saveInstructorMemoMock = previousSaveMemo;
  });

  await render(context, (
    <PanelPreferencesProvider initial={{ navRail: false, toolsFolded: false }}>
      <NoteLessonFrame
        noteId="note-fold-1"
        actorId="admin-1"
        instructor={{
          studentId: "student-1",
          memo: {
            groupId: null,
            members: [{ studentId: "student-1", name: "김학생" }],
            initialHead: { date: "2026-12-17", createdAt: new Date("2026-12-17T00:00:00Z"), version: 1, groupId: null },
            legacyMemo: null,
          },
        }}
      >
        {(toolsButton) => (
          <div>
            <div>{toolsButton("sm")}</div>
            <div data-lesson-target="note">
              <FullEditor initialContent="<p>공유 본문</p>" onChange={() => {}} ariaLabel="노트 본문" toolbar="none" />
            </div>
          </div>
        )}
      </NoteLessonFrame>
    </PanelPreferencesProvider>
  ));

  const aside = browser.document.querySelector('aside[data-tools-fold]');
  assert.ok(aside instanceof browser.HTMLElement);
  const headerToggle = browser.document.querySelector('[data-lesson-tools-toggle]');
  assert.ok(headerToggle instanceof browser.HTMLButtonElement);
  assert.equal(headerToggle.getAttribute("aria-expanded"), "true");
  assert.equal(headerToggle.getAttribute("aria-controls"), aside.id);
  assert.equal(aside.hidden, false);

  const clickContaining = async (needle: string) => {
    const found = [...aside.querySelectorAll("button")].find((el) => el.textContent?.includes(needle));
    assert.ok(found instanceof browser.HTMLButtonElement, `button containing: ${needle}`);
    await act(async () => { found.click(); });
    await settle();
  };

  // 타이머 시작 + 구간 시작점 + 비공개 메모 열기·학생 전체 범위 선택·편집
  await clickContaining("믹스 타이머");
  await clickContaining("믹스 시작");
  await clickContaining("구간 찍기");
  await clickContaining("비공개 메모");
  await act(async () => { await new Promise((resolve) => setTimeout(resolve, 40)); });
  await settle();
  const studentScopeBtn = [...aside.querySelectorAll("button")].find((el) => el.textContent === "학생 전체");
  assert.ok(studentScopeBtn instanceof browser.HTMLButtonElement, "학생 전체 메모 버튼");
  await act(async () => { studentScopeBtn.click(); });
  await act(async () => { await new Promise((resolve) => setTimeout(resolve, 40)); });
  await settle();

  // 학생 메모에 비밀 내용 입력(200ms 편집기 반영 + 1.5s 자동 저장 뒤 저장 실패 예정)
  const memoPm = aside.querySelector('[data-lesson-target="memo"] .ProseMirror') as (HTMLElement & { editor?: Editor }) | null;
  assert.ok(memoPm?.editor, "메모 편집기 마운트");
  await act(async () => {
    memoPm.focus();
    memoPm.dispatchEvent(new browser.FocusEvent("focusin", { bubbles: true }) as unknown as Event);
    memoPm.editor!.commands.setContent("<p>비밀 메모 원문</p>", { emitUpdate: true });
  });
  await act(async () => { await new Promise((resolve) => setTimeout(resolve, 260)); });
  await settle();

  // 내부 입력에 초점 + 스크롤 위치 기록 후 패널 안 '수업 도구 접기' 클릭
  const nextTitleInput = aside.querySelector('input[placeholder="비워도 됩니다"]');
  assert.ok(nextTitleInput instanceof browser.HTMLInputElement);
  aside.scrollTop = 140;
  await act(async () => {
    aside.dispatchEvent(new browser.Event("scroll"));
    nextTitleInput.focus();
  });
  const foldBtn = aside.querySelector('button[aria-label="수업 도구 접기"]');
  assert.ok(foldBtn instanceof browser.HTMLButtonElement);
  await act(async () => { foldBtn.click(); });
  await settle();

  // 접힌 상태: 동일 aside DOM 유지, hidden/inert, xl:flex 없음, 쿠키 저장, 초점은 머리줄 키로 복귀
  assert.equal(browser.document.querySelector('aside[data-tools-fold]'), aside, "언마운트 금지: 같은 aside DOM");
  assert.equal(aside.hidden, true);
  assert.equal(aside.hasAttribute("inert"), true);
  assert.doesNotMatch(aside.className, /\bxl:flex\b/u, "xl:flex가 hidden을 덮지 않는다");
  assert.equal(headerToggle.getAttribute("aria-expanded"), "false");
  assert.equal(browser.document.activeElement, headerToggle, "접기 전 내부 초점은 열기 키로");
  assert.match(browser.document.cookie, /portal-tools-fold=1/u);
  assert.equal(browser.document.querySelector('[data-lesson-tools-status="timer"]')?.textContent, "타이머 실행 중");

  // 접힌 상태에서 메모 자동 저장이 실패하면 머리줄 키 옆에 '메모 저장 실패'만 표시(비밀 내용 비노출)
  await act(async () => { await new Promise((resolve) => setTimeout(resolve, 1800)); });
  await settle();
  const statusContainer = headerToggle.parentElement!;
  assert.match(statusContainer.textContent ?? "", /타이머 실행 중/u);
  assert.match(statusContainer.textContent ?? "", /메모 저장 실패/u);
  assert.doesNotMatch(statusContainer.textContent ?? "", /비밀 메모 원문/u, "비밀 내용은 머리줄에 노출하지 않는다");

  // 닫힌 메모가 마지막 대상일 때 Alt+T를 눌러도 닫힌 메모나 공유 노트에 시점을 넣지 않는다.
  const notePm = browser.document.querySelector('[data-lesson-target="note"] .ProseMirror') as (HTMLElement & { editor?: Editor }) | null;
  assert.ok(notePm?.editor);
  const memoBefore = memoPm.editor!.getText();
  const noteBefore = notePm.editor!.getText();
  await act(async () => {
    headerToggle.dispatchEvent(new browser.KeyboardEvent("keydown", { code: "KeyT", altKey: true, bubbles: true, cancelable: true }));
  });
  await settle();
  assert.equal(memoPm.editor!.getText(), memoBefore, "닫힌 메모로 시점 삽입 금지");
  assert.equal(notePm.editor!.getText(), noteBefore, "공유 노트로 잘못 fallback하지 않는다");

  // 다시 열기: 같은 aside·편집기·스크롤·타이머·구간·탭·마지막 초점 복원
  await act(async () => { headerToggle.click(); });
  await settle();
  assert.equal(browser.document.querySelector('aside[data-tools-fold]'), aside);
  assert.equal(aside.hidden, false);
  assert.equal(aside.hasAttribute("inert"), false);
  assert.equal(aside.scrollTop, 140, "스크롤 위치 복원");
  assert.equal(browser.document.activeElement, nextTitleInput, "다시 열 때 마지막 유효한 조작으로 초점 복귀");
  assert.equal([...aside.querySelectorAll("button")].find((el) => el.textContent === "학생 전체")?.getAttribute("aria-pressed"), "true", "메모 범위 선택 유지");
  assert.match(aside.textContent ?? "", /구간 끝/u, "구간 시작점 유지");
  assert.match(aside.textContent ?? "", /일시정지/u, "타이머 계속 실행");

  // 중간·좁은 화면(< xl) 서랍 열기/닫기(Esc)는 데스크톱 쿠키 선호를 바꾸지 않고 배경을 차단한다.
  await setXl(false);
  assert.equal(aside.hidden, true, "좁은 화면 진입 시 서랍은 닫힘");
  assert.match(browser.document.cookie, /portal-tools-fold=0/u);
  await act(async () => { headerToggle.click(); });
  await settle();
  assert.equal(aside.hidden, false);
  assert.ok(browser.document.querySelector('[data-lesson-drawer-backdrop]'), "서랍 배경 가림막");
  const noteColumn = browser.document.querySelector('[data-lesson-target="note"]')?.closest('[inert]');
  assert.ok(noteColumn, "서랍 열림 중 배경 입력 차단");
  await act(async () => {
    aside.dispatchEvent(new browser.KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true }));
  });
  await settle();
  assert.equal(aside.hidden, true, "Esc로 서랍 닫힘");
  assert.equal(browser.document.activeElement, headerToggle, "서랍 닫기 후 열기 키로 초점 복귀");
  assert.match(browser.document.cookie, /portal-tools-fold=0/u, "서랍 닫기가 데스크톱 쿠키를 바꾸지 않는다");

  // 하단 라이브 막대 '빠른 도구 접기' — 막대가 숨겨지고 초점은 머리줄 수업 도구 버튼으로 복귀한다.
  const foldBar = browser.document.querySelector('button[aria-label="빠른 도구 접기"]');
  assert.ok(foldBar instanceof browser.HTMLButtonElement);
  await act(async () => {
    foldBar.focus();
    foldBar.click();
  });
  await settle();
  assert.match(browser.document.querySelector(".lesson-live-bar")?.className ?? "", /\bhidden\b/u);
  assert.equal(browser.document.activeElement, headerToggle, "빠른 도구 접기 후 머리줄 수업 도구 버튼으로 초점 복귀");
});

test("비밀 메모에서 시작한 구간은 접기·공유 노트 초점 이동·다른 메모 탭 전환 뒤에도 공유 본문이나 다른 메모로 넘어가지 않는다", async (context) => {
  browser.document.cookie = "portal-tools-fold=; Max-Age=0; Path=/";
  browser.localStorage.clear();

  const originalMatchMedia = browser.matchMedia;
  browser.matchMedia = ((query: string) => ({
    matches: query.includes("80rem"),
    media: query,
    onchange: null,
    addEventListener: () => {},
    removeEventListener: () => {},
    addListener: () => {},
    removeListener: () => {},
    dispatchEvent: () => true,
  })) as unknown as typeof browser.matchMedia;
  context.after(() => {
    browser.matchMedia = originalMatchMedia;
  });

  await render(context, (
    <PanelPreferencesProvider initial={{ navRail: false, toolsFolded: false }}>
      <NoteLessonFrame
        noteId="note-range-privacy-1"
        actorId="admin-1"
        instructor={{
          studentId: "student-1",
          memo: {
            groupId: null,
            members: [{ studentId: "student-1", name: "김학생" }],
            initialHead: { date: "2026-12-17", createdAt: new Date("2026-12-17T00:00:00Z"), version: 1, groupId: null },
            legacyMemo: null,
          },
        }}
      >
        {(toolsButton) => (
          <div>
            <div>{toolsButton("sm")}</div>
            <div data-lesson-target="note">
              <FullEditor initialContent="<p>공유 본문</p>" onChange={() => {}} ariaLabel="노트 본문" toolbar="none" />
            </div>
          </div>
        )}
      </NoteLessonFrame>
    </PanelPreferencesProvider>
  ));

  const aside = browser.document.querySelector("aside[data-tools-fold]");
  assert.ok(aside instanceof browser.HTMLElement);
  const headerToggle = browser.document.querySelector("[data-lesson-tools-toggle]");
  assert.ok(headerToggle instanceof browser.HTMLButtonElement);
  const notePm = browser.document.querySelector('[data-lesson-target="note"] .ProseMirror') as (HTMLElement & { editor?: Editor }) | null;
  assert.ok(notePm?.editor);

  const clickContaining = async (needle: string) => {
    const found = [...aside.querySelectorAll("button")].find((el) => el.textContent?.includes(needle));
    assert.ok(found instanceof browser.HTMLButtonElement, `button containing: ${needle}`);
    await act(async () => { found.click(); });
    await settle();
  };

  // 타이머·메모 열고 '학생 전체' 범위 편집기에 초점 둔 뒤 Alt+R로 구간 시작
  await clickContaining("믹스 타이머");
  await clickContaining("비공개 메모");
  await act(async () => { await new Promise((resolve) => setTimeout(resolve, 40)); });
  await settle();
  const studentScopeBtn = [...aside.querySelectorAll("button")].find((el) => el.textContent === "학생 전체");
  const dateScopeBtn = [...aside.querySelectorAll("button")].find((el) => el.textContent === "날짜별");
  assert.ok(studentScopeBtn instanceof browser.HTMLButtonElement);
  assert.ok(dateScopeBtn instanceof browser.HTMLButtonElement);
  await act(async () => { studentScopeBtn.click(); });
  await act(async () => { await new Promise((resolve) => setTimeout(resolve, 40)); });
  await settle();

  const studentMemoPm = aside.querySelector('[data-lesson-target="memo"] .ProseMirror') as (HTMLElement & { editor?: Editor }) | null;
  assert.ok(studentMemoPm?.editor);
  await act(async () => {
    studentMemoPm.focus();
    studentMemoPm.dispatchEvent(new browser.FocusEvent("focusin", { bubbles: true }) as unknown as Event);
  });
  await settle();
  await act(async () => {
    studentMemoPm.dispatchEvent(new browser.KeyboardEvent("keydown", { code: "KeyR", altKey: true, bubbles: true, cancelable: true }) as unknown as Event);
  });
  await settle();
  assert.match(aside.textContent ?? "", /구간 끝/u, "메모 대상 구간 시작");

  // 1.1초 경과시켜 구간 끝 > 시작 조건을 만든 뒤 패널 접기 → 공유 본문에 초점 → Alt+R
  await act(async () => { await new Promise((resolve) => setTimeout(resolve, 1100)); });
  const foldBtn = aside.querySelector('button[aria-label="수업 도구 접기"]');
  assert.ok(foldBtn instanceof browser.HTMLButtonElement);
  await act(async () => { foldBtn.click(); });
  await settle();
  assert.equal(aside.hidden, true);

  const noteBefore = notePm.editor!.getText();
  const studentMemoBefore = studentMemoPm.editor!.getText();
  await act(async () => {
    notePm.focus();
    notePm.dispatchEvent(new browser.FocusEvent("focusin", { bubbles: true }) as unknown as Event);
  });
  await act(async () => {
    notePm.dispatchEvent(new browser.KeyboardEvent("keydown", { code: "KeyR", altKey: true, bubbles: true, cancelable: true }) as unknown as Event);
  });
  await settle();
  assert.equal(notePm.editor!.getText(), noteBefore, "접힌 메모에서 시작한 구간이 공유 본문으로 넘어가지 않는다");
  assert.equal(studentMemoPm.editor!.getText(), studentMemoBefore, "닫힌 메모에도 기록하지 않는다");

  // 다시 열고 다른 메모 범위('날짜별')로 바꾼 뒤 Alt+R → 다른 메모 범위에도 들어가지 않는다
  await act(async () => { headerToggle.click(); });
  await settle();
  await act(async () => { dateScopeBtn.click(); });
  await act(async () => { await new Promise((resolve) => setTimeout(resolve, 40)); });
  await settle();
  const dateMemoPm = aside.querySelector('[data-lesson-target="memo"] .ProseMirror') as (HTMLElement & { editor?: Editor }) | null;
  assert.ok(dateMemoPm?.editor);
  const otherMemoBefore = dateMemoPm.editor!.getText();
  await act(async () => {
    dateMemoPm.focus();
    dateMemoPm.dispatchEvent(new browser.FocusEvent("focusin", { bubbles: true }) as unknown as Event);
    dateMemoPm.dispatchEvent(new browser.KeyboardEvent("keydown", { code: "KeyR", altKey: true, bubbles: true, cancelable: true }) as unknown as Event);
  });
  await settle();
  assert.equal(dateMemoPm.editor!.getText(), otherMemoBefore, "다른 메모 범위로 구간이 넘어가지 않는다");
  assert.equal(notePm.editor!.getText(), noteBefore, "공유 본문에도 들어가지 않는다");

  // 원래 메모 범위('학생 전체')로 돌아와 Alt+R → 원래 메모에만 구간 완료
  await act(async () => { studentScopeBtn.click(); });
  await act(async () => { await new Promise((resolve) => setTimeout(resolve, 40)); });
  await settle();
  const restoredStudentMemoPm = aside.querySelector('[data-lesson-target="memo"] .ProseMirror') as (HTMLElement & { editor?: Editor }) | null;
  assert.ok(restoredStudentMemoPm?.editor);
  await act(async () => {
    restoredStudentMemoPm.dispatchEvent(new browser.KeyboardEvent("keydown", { code: "KeyR", altKey: true, bubbles: true, cancelable: true }) as unknown as Event);
  });
  await settle();
  assert.match(restoredStudentMemoPm.editor!.getText(), /\[00:00~00:0\d\]/u, "원래 메모 범위에서만 구간이 완료된다");
  assert.equal(notePm.editor!.getText(), noteBefore, "공유 본문은 그대로 유지된다");

  // 기존 단일 시점(Alt+T) 회귀: 공유 본문에 초점이 있으면 공유 본문에 정상 삽입
  await act(async () => {
    notePm.focus();
    notePm.dispatchEvent(new browser.FocusEvent("focusin", { bubbles: true }) as unknown as Event);
  });
  await settle();
  await act(async () => {
    notePm.dispatchEvent(new browser.KeyboardEvent("keydown", { code: "KeyT", altKey: true, bubbles: true, cancelable: true }) as unknown as Event);
  });
  await settle();
  assert.match(notePm.editor!.getText(), /\[00:0\d\]/u, "공유 본문 단일 시점 정상 삽입");
});

test("1280px 미만 수업 도구 서랍: 공유 노트 시점 삽입·초점 유지, 양방향 Tab 순환, 바깥 셸 inert, Esc·배경 클릭 복귀", async (context) => {
  browser.document.cookie = "portal-tools-fold=; Max-Age=0; Path=/";
  browser.document.cookie = "portal-nav-rail=; Max-Age=0; Path=/";
  browser.localStorage.clear();

  const originalMatchMedia = browser.matchMedia;
  browser.matchMedia = ((query: string) => ({
    matches: false,
    media: query,
    onchange: null,
    addEventListener: () => {},
    removeEventListener: () => {},
    addListener: () => {},
    removeListener: () => {},
    dispatchEvent: () => true,
  })) as unknown as typeof browser.matchMedia;
  context.after(() => {
    browser.matchMedia = originalMatchMedia;
  });

  await render(context, (
    <PanelPreferencesProvider initial={{ navRail: false, toolsFolded: false }}>
      <AppSidebar
        role="admin"
        displayName="Stann"
        ownerId="admin-1"
        canDeleteAccount={false}
        pendingPage={<div>loading</div>}
      >
        <NoteLessonFrame
          noteId="note-drawer-1"
          actorId="admin-1"
          instructor={{
            studentId: "student-1",
            memo: {
              groupId: null,
              members: [{ studentId: "student-1", name: "김학생" }],
              initialHead: { date: "2026-12-17", createdAt: new Date("2026-12-17T00:00:00Z"), version: 1, groupId: null },
              legacyMemo: null,
            },
          }}
        >
          {(toolsButton) => (
            <div>
              <div>{toolsButton("sm")}</div>
              <div data-lesson-target="note">
                <FullEditor initialContent="<p>공유 본문</p>" onChange={() => {}} ariaLabel="노트 본문" toolbar="none" />
              </div>
            </div>
          )}
        </NoteLessonFrame>
      </AppSidebar>
    </PanelPreferencesProvider>
  ));

  const sidebar = browser.document.querySelector('aside[aria-label="사이드바"]');
  const aside = browser.document.querySelector("aside[data-tools-fold]");
  const headerToggle = browser.document.querySelector("[data-lesson-tools-toggle]");
  const notePm = browser.document.querySelector('[data-lesson-target="note"] .ProseMirror') as (HTMLElement & { editor?: Editor }) | null;
  assert.ok(sidebar instanceof browser.HTMLElement);
  assert.ok(aside instanceof browser.HTMLElement);
  assert.ok(headerToggle instanceof browser.HTMLButtonElement);
  assert.ok(notePm?.editor);

  // 공유 본문에 커서를 둔 뒤 서랍 열기
  await act(async () => {
    notePm.focus();
    notePm.dispatchEvent(new browser.FocusEvent("focusin", { bubbles: true }) as unknown as Event);
    headerToggle.click();
  });
  await settle();

  // 모달 역할·바깥 셸(사이드바 포함) inert·데스크톱 접기 버튼 미노출 확인
  assert.equal(aside.getAttribute("role"), "dialog");
  assert.equal(aside.getAttribute("aria-modal"), "true");
  assert.equal(sidebar.inert, true, "서랍 열림 중 바깥 사이드바까지 inert로 차단");
  assert.equal(aside.querySelector('[data-panel-toggle="right"]'), null, "1280px 미만 서랍에 숨긴 데스크톱 접기 버튼이 없어야 한다");
  const closeBtn = aside.querySelector('button[aria-label="수업 도구 닫기"]');
  assert.ok(closeBtn instanceof browser.HTMLButtonElement);
  assert.equal(browser.document.activeElement, closeBtn, "서랍 첫 열기 시 표시된 첫 버튼(닫기)에 초점");

  // 첫 버튼에서 Shift+Tab → 서랍 안 마지막 버튼으로 역방향 순환
  await act(async () => {
    closeBtn.dispatchEvent(new browser.KeyboardEvent("keydown", { key: "Tab", shiftKey: true, bubbles: true, cancelable: true }));
  });
  const lastInside = browser.document.activeElement;
  assert.ok(lastInside instanceof browser.HTMLElement && aside.contains(lastInside) && lastInside !== closeBtn, "Shift+Tab이 서랍 밖으로 나가지 않고 마지막 항목으로 순환");

  // 마지막 항목에서 Tab → 첫 버튼('수업 도구 닫기')으로 순방향 순환
  await act(async () => {
    lastInside.dispatchEvent(new browser.KeyboardEvent("keydown", { key: "Tab", bubbles: true, cancelable: true }));
  });
  assert.equal(browser.document.activeElement, closeBtn, "Tab이 마지막 항목에서 첫 버튼으로 순환");

  // 서랍이 열린 상태(본문 열 inert)에서도 공유 노트로 시점 찍기·다음 곡으로가 성공하고 초점은 서랍 안에 머문다
  const timerToggle = [...aside.querySelectorAll("button")].find((el) => el.textContent?.includes("믹스 타이머"));
  assert.ok(timerToggle instanceof browser.HTMLButtonElement);
  await act(async () => { timerToggle.click(); });
  await settle();
  const stampBtn = [...aside.querySelectorAll("button")].find((el) => el.textContent?.trim() === "시점 찍기");
  assert.ok(stampBtn instanceof browser.HTMLButtonElement);
  await act(async () => {
    stampBtn.focus();
    stampBtn.click();
  });
  await settle();
  assert.match(notePm.editor!.getText(), /\[00:0\d\]/u, "서랍 열린 상태에서도 공유 노트에 시점 삽입 성공");
  assert.doesNotMatch(aside.textContent ?? "", /준비되지 않았습니다/u);
  assert.ok(aside.contains(browser.document.activeElement), "서랍 열린 동안 본문으로 초점을 빼앗기지 않는다");

  const nextTrackBtn = [...aside.querySelectorAll("button")].find((el) => el.textContent?.includes("첫 곡 시작"));
  assert.ok(nextTrackBtn instanceof browser.HTMLButtonElement);
  await act(async () => {
    nextTrackBtn.focus();
    nextTrackBtn.click();
  });
  await settle();
  assert.match(notePm.editor!.getText(), /트랙 01/u, "서랍 열린 상태에서 세트 도구(다음 곡으로)도 정상 삽입");
  assert.ok(aside.contains(browser.document.activeElement), "세트 도구 삽입 후에도 서랍 내부 초점 유지");

  // 배경 클릭으로 닫기 → 바깥 inert 해제 및 열기 버튼 초점 복귀
  const backdrop = browser.document.querySelector("[data-lesson-drawer-backdrop]");
  assert.ok(backdrop instanceof browser.HTMLElement);
  await act(async () => { backdrop.click(); });
  await settle();
  assert.equal(aside.hidden, true);
  assert.equal(sidebar.inert, false, "서랍 닫힘 뒤 바깥 사이드바 inert 해제");
  assert.equal(browser.document.activeElement, headerToggle, "배경 클릭 닫기 후 열기 버튼으로 초점 복귀");
});

test("레일 툴팁 hover 이동·터치 후 키보드 복귀·Esc 후 hover 해제 유지 및 메모 저장 중 접힌 상태 이탈 보호", async (context) => {
  browser.document.cookie = "portal-nav-rail=1; Path=/";
  browser.document.cookie = "portal-tools-fold=0; Path=/";
  browser.localStorage.clear();

  const originalMatchMedia = browser.matchMedia;
  browser.matchMedia = ((query: string) => ({
    matches: query.includes("80rem"),
    media: query,
    onchange: null,
    addEventListener: () => {},
    removeEventListener: () => {},
    addListener: () => {},
    removeListener: () => {},
    dispatchEvent: () => true,
  })) as unknown as typeof browser.matchMedia;

  let resolveSave: ((value: { ok: true; memo: { memoId: string; contentHtml: string; version: number; updatedAt: Date } }) => void) | null = null;
  const previousSaveMemo = saveInstructorMemoMock;
  saveInstructorMemoMock = () => new Promise((resolve) => {
    resolveSave = resolve;
  });
  context.after(() => {
    browser.matchMedia = originalMatchMedia;
    saveInstructorMemoMock = previousSaveMemo;
  });

  await render(context, (
    <PanelPreferencesProvider initial={{ navRail: true, toolsFolded: false }}>
      <AppSidebar
        role="admin"
        displayName="Stann"
        ownerId="admin-1"
        canDeleteAccount={false}
        pendingPage={<div>loading</div>}
      >
        <NoteLessonFrame
          noteId="note-leave-guard-1"
          actorId="admin-1"
          instructor={{
            studentId: "student-1",
            memo: {
              groupId: null,
              members: [{ studentId: "student-1", name: "김학생" }],
              initialHead: { date: "2026-12-17", createdAt: new Date("2026-12-17T00:00:00Z"), version: 1, groupId: null },
              legacyMemo: null,
            },
          }}
        >
          {(toolsButton) => (
            <div>
              <a href="/dashboard/admin/notes" data-test-leave-link="">목록으로 이동</a>
              <div>{toolsButton("sm")}</div>
              <div data-lesson-target="note">
                <FullEditor initialContent="<p>공유 본문</p>" onChange={() => {}} ariaLabel="노트 본문" toolbar="none" />
              </div>
            </div>
          )}
        </NoteLessonFrame>
      </AppSidebar>
    </PanelPreferencesProvider>
  ));

  // 1) 레일 툴팁: 터치 후 키보드 복귀 시 열림, 트리거→툴팁 이동 시 유지, Esc 후 pointerleave에서 재열림 없음
  const railLink = browser.document.querySelector('aside[data-nav-rail="collapsed"] nav a');
  assert.ok(railLink instanceof browser.HTMLAnchorElement);
  const triggerSpan = railLink.parentElement!;

  // 터치 탭 직후는 물론 다음 이벤트 루프에 늦게 오는 focus도 키 입력 없이는 툴팁을 열지 않고,
  // 이후 포인터 이동 없이 키보드(Tab) 탐색으로 돌아오면 열린다.
  await act(async () => {
    triggerSpan.dispatchEvent(new browser.PointerEvent("pointerdown", { pointerType: "touch", bubbles: true }));
    railLink.focus();
  });
  await settle();
  assert.equal(browser.document.querySelector('[role="tooltip"][data-rail-tooltip]'), null, "터치 탭 직후 focus는 툴팁을 열지 않는다");
  await act(async () => { railLink.blur(); });
  await act(async () => { await new Promise((resolve) => setTimeout(resolve, 30)); });
  await act(async () => { railLink.focus(); });
  await settle();
  assert.equal(browser.document.querySelector('[role="tooltip"][data-rail-tooltip]'), null, "터치 뒤 키 입력 없이 늦게 온 focus도 툴팁을 열지 않는다");
  await act(async () => { railLink.blur(); });
  await act(async () => {
    browser.dispatchEvent(new browser.KeyboardEvent("keydown", { key: "Tab", bubbles: true }));
    railLink.focus();
  });
  await settle();
  assert.match(browser.document.querySelector('[role="tooltip"][data-rail-tooltip]')?.textContent ?? "", /업무함/u, "터치 후 키보드(Tab) 복귀 시 툴팁이 열린다");

  // hover + focus 상태에서 Esc로 닫은 뒤 pointerout이 와도 툴팁이 다시 뜨지 않는다.
  await act(async () => {
    triggerSpan.dispatchEvent(new browser.PointerEvent("pointerover", { pointerType: "mouse", bubbles: true }));
  });
  await settle();
  await escape();
  assert.equal(browser.document.querySelector('[role="tooltip"][data-rail-tooltip]'), null, "Esc로 닫힘");
  await act(async () => {
    triggerSpan.dispatchEvent(new browser.PointerEvent("pointerout", { pointerType: "mouse", bubbles: true }));
  });
  await act(async () => { await new Promise((resolve) => setTimeout(resolve, 160)); });
  assert.equal(browser.document.querySelector('[role="tooltip"][data-rail-tooltip]'), null, "Esc 후 hover 종료 시 다시 뜨지 않는다");
  await act(async () => { railLink.blur(); });
  await settle();

  // 트리거에서 툴팁으로 포인터를 옮기면 툴팁이 유지된다.
  await act(async () => {
    triggerSpan.dispatchEvent(new browser.PointerEvent("pointerover", { pointerType: "mouse", bubbles: true }));
  });
  await settle();
  const tooltip = browser.document.querySelector('[role="tooltip"][data-rail-tooltip]');
  assert.ok(tooltip instanceof browser.HTMLElement);
  await act(async () => {
    triggerSpan.dispatchEvent(new browser.PointerEvent("pointerout", { pointerType: "mouse", bubbles: true }));
    tooltip.dispatchEvent(new browser.PointerEvent("pointerover", { pointerType: "mouse", bubbles: true }));
  });
  await act(async () => { await new Promise((resolve) => setTimeout(resolve, 160)); });
  assert.ok(browser.document.querySelector('[role="tooltip"][data-rail-tooltip]'), "트리거→툴팁 포인터 이동 중 유지");

  // 2) 메모 저장 응답 보류 중 패널을 접은 상태에서 내부 링크 이탈 차단
  const aside = browser.document.querySelector("aside[data-tools-fold]");
  assert.ok(aside instanceof browser.HTMLElement);
  const memoToggle = [...aside.querySelectorAll("button")].find((el) => el.textContent?.includes("비공개 메모"));
  assert.ok(memoToggle instanceof browser.HTMLButtonElement);
  await act(async () => { memoToggle.click(); });
  await act(async () => { await new Promise((resolve) => setTimeout(resolve, 40)); });
  await settle();
  const memoPm = aside.querySelector('[data-lesson-target="memo"] .ProseMirror') as (HTMLElement & { editor?: Editor }) | null;
  assert.ok(memoPm?.editor);
  await act(async () => {
    memoPm.editor!.commands.setContent("<p>저장 대기 중 메모</p>", { emitUpdate: true });
  });
  // FullEditor 디바운스(200ms) 반영 후 자동 저장 타이머(1500ms)가 시작되도록 나눠 기다린다.
  await act(async () => { await new Promise((resolve) => setTimeout(resolve, 260)); });
  await settle();
  await act(async () => { await new Promise((resolve) => setTimeout(resolve, 1750)); });
  await settle();
  assert.ok(resolveSave, "메모 저장 요청이 진행 중이어야 한다");

  // 패널을 접은 채 내부 링크 클릭과 beforeunload가 차단되는지 확인
  const foldBtn = aside.querySelector('button[aria-label="수업 도구 접기"]');
  assert.ok(foldBtn instanceof browser.HTMLButtonElement);
  await act(async () => { foldBtn.click(); });
  await settle();
  assert.equal(aside.hidden, true);

  const leaveLink = browser.document.querySelector("[data-test-leave-link]");
  assert.ok(leaveLink instanceof browser.HTMLAnchorElement);
  const blockedClick = new browser.MouseEvent("click", { bubbles: true, cancelable: true });
  leaveLink.dispatchEvent(blockedClick);
  assert.equal(blockedClick.defaultPrevented, true, "접힌 채 메모 저장 중 내부 링크 이탈 차단");

  const unloadEvent = new browser.Event("beforeunload", { cancelable: true });
  browser.dispatchEvent(unloadEvent);
  assert.equal(unloadEvent.defaultPrevented, true, "접힌 채 메모 저장 중 beforeunload 차단");

  // 저장이 끝나면 내부 링크 이탈 차단이 풀린다
  await act(async () => {
    resolveSave?.({ ok: true, memo: { memoId: "memo-1", contentHtml: "<p>저장 대기 중 메모</p>", version: 1, updatedAt: new Date("2026-12-17T12:00:00Z") } });
  });
  await settle();
  const allowedClick = new browser.MouseEvent("click", { bubbles: true, cancelable: true });
  leaveLink.dispatchEvent(allowedClick);
  assert.equal(allowedClick.defaultPrevented, false, "저장 완료 후 내부 링크 이탈 허용");
});

test("재검토 P2: 1280→1024 모달 전환 시 서랍 초기 초점 부여 및 그룹 노트 구간 대상·안내 문구 일치", async (context) => {
  browser.document.cookie = "portal-tools-fold=0; Path=/";
  browser.localStorage.clear();

  const originalMatchMedia = browser.matchMedia;
  let xlMatches = false;
  const mediaListeners = new Set<() => void>();
  browser.matchMedia = ((query: string) => ({
    matches: query.includes("80rem") ? xlMatches : false,
    media: query,
    onchange: null,
    addEventListener: (_type: string, listener: () => void) => { mediaListeners.add(listener); },
    removeEventListener: (_type: string, listener: () => void) => { mediaListeners.delete(listener); },
    addListener: () => {},
    removeListener: () => {},
    dispatchEvent: () => true,
  })) as unknown as typeof browser.matchMedia;
  const setXl = async (next: boolean) => {
    xlMatches = next;
    await act(async () => { for (const listener of mediaListeners) listener(); });
    await settle();
  };
  context.after(() => {
    browser.matchMedia = originalMatchMedia;
  });

  await render(context, (
    <PanelPreferencesProvider initial={{ navRail: false, toolsFolded: false }}>
      <AppSidebar
        role="admin"
        displayName="Stann"
        ownerId="admin-1"
        canDeleteAccount={false}
        pendingPage={<div>loading</div>}
      >
        <NoteLessonFrame
          noteId={null}
          actorId="admin-1"
          instructor={{
            studentId: "student-a",
            groupName: "주말 그룹",
            memo: {
              groupId: "group-1",
              defaultDate: "2026-12-17",
              members: [
                { studentId: "student-a", name: "학생A" },
                { studentId: "student-b", name: "학생B" },
              ],
              legacyMemo: null,
            },
          }}
        >
          {(toolsButton) => (
            <div>
              <div>{toolsButton("sm")}</div>
              <div data-lesson-target="note">
                <FullEditor initialContent="<p>그룹 공유 본문</p>" onChange={() => {}} ariaLabel="노트 본문" toolbar="none" />
              </div>
            </div>
          )}
        </NoteLessonFrame>
      </AppSidebar>
    </PanelPreferencesProvider>
  ));

  const sidebar = browser.document.querySelector('aside[aria-label="사이드바"]');
  const aside = browser.document.querySelector("aside[data-tools-fold]");
  const headerToggle = browser.document.querySelector("[data-lesson-tools-toggle]");
  assert.ok(sidebar instanceof browser.HTMLElement);
  assert.ok(aside instanceof browser.HTMLElement);
  assert.ok(headerToggle instanceof browser.HTMLButtonElement);

  // P2-1: 1024px에서 서랍 열기 → 1280px로 넓혀 데스크톱 '수업 도구 접기' 버튼에 초점 → 1024px로 줄여 모달 서랍 복귀
  await act(async () => { headerToggle.click(); });
  await settle();
  await setXl(true);
  const desktopFoldBtn = aside.querySelector('[data-panel-toggle="right"]');
  assert.ok(desktopFoldBtn instanceof browser.HTMLButtonElement, "1280px 이상에서 데스크톱 접기 버튼 표시");
  await act(async () => { desktopFoldBtn.focus(); });
  assert.equal(browser.document.activeElement, desktopFoldBtn);

  // 1024px로 줄이면 panelVisible은 계속 true지만 drawerActive가 false→true로 바뀌며 서랍에 초기 초점이 들어가야 한다.
  await setXl(false);
  assert.equal(aside.getAttribute("role"), "dialog");
  assert.equal(sidebar.inert, true, "모달 복귀 시 바깥 사이드바 inert");
  const closeBtn = aside.querySelector('button[aria-label="수업 도구 닫기"]');
  assert.ok(closeBtn instanceof browser.HTMLButtonElement);
  assert.equal(browser.document.activeElement, closeBtn, "1280→1024 모달 전환 시 서랍 첫 표시 버튼에 초점");

  // P2-2: 그룹 노트에서 학생A 메모 편집 후 학생B로 선택만 바꾸고 편집기에 들어가지 않은 채 Alt+R → 학생B에 쓰지 않는다
  await setXl(true);
  const clickContaining = async (needle: string) => {
    const found = [...aside.querySelectorAll("button")].find((el) => el.textContent?.includes(needle));
    assert.ok(found instanceof browser.HTMLButtonElement, `button containing: ${needle}`);
    await act(async () => { found.click(); });
    await settle();
  };
  await clickContaining("믹스 타이머");
  await clickContaining("비공개 메모");
  await act(async () => { await new Promise((resolve) => setTimeout(resolve, 40)); });
  await settle();
  const memberSelect = aside.querySelector("select");
  assert.ok(memberSelect instanceof browser.HTMLSelectElement);

  // 학생A 날짜별 메모 편집기에 실제 초점
  const memoPmA = aside.querySelector('[data-memo-scope="date:student-a:2026-12-17"] [data-lesson-target="memo"] .ProseMirror') as (HTMLElement & { editor?: Editor }) | null;
  assert.ok(memoPmA?.editor);
  await act(async () => {
    memoPmA.focus();
    memoPmA.dispatchEvent(new browser.FocusEvent("focusin", { bubbles: true }) as unknown as Event);
  });
  await settle();

  // 학생B 선택만 바꾸고(학생B 편집기에 초점 두지 않음) Alt+R 두 번 → 학생B 메모에 들어가지 않는다
  await act(async () => {
    memberSelect.value = "student-b";
    memberSelect.dispatchEvent(new browser.Event("change", { bubbles: true }));
  });
  await act(async () => { await new Promise((resolve) => setTimeout(resolve, 40)); });
  await settle();
  const memoPmB = aside.querySelector('[data-memo-scope="date:student-b:2026-12-17"] [data-lesson-target="memo"] .ProseMirror') as (HTMLElement & { editor?: Editor }) | null;
  assert.ok(memoPmB?.editor);
  const memoBBefore = memoPmB.editor!.getText();
  await act(async () => {
    memberSelect.dispatchEvent(new browser.KeyboardEvent("keydown", { code: "KeyR", altKey: true, bubbles: true, cancelable: true }));
  });
  await settle();
  await act(async () => { await new Promise((resolve) => setTimeout(resolve, 1100)); });
  await act(async () => {
    memberSelect.dispatchEvent(new browser.KeyboardEvent("keydown", { code: "KeyR", altKey: true, bubbles: true, cancelable: true }));
  });
  await settle();
  assert.equal(memoPmB.editor!.getText(), memoBBefore, "선택만 바꾼 학생B 메모로 구간이 시작·저장되지 않는다");
  assert.match(aside.textContent ?? "", /마지막으로 편집한 메모가 열려 있지 않아/u);

  // 학생A로 돌아와 구간 시작 후 공유 본문으로 초점을 옮기면, 하단 안내 문구가 실제 구간 끝 대상(학생A 날짜별 메모)을 정확히 표시한다
  await act(async () => {
    memberSelect.value = "student-a";
    memberSelect.dispatchEvent(new browser.Event("change", { bubbles: true }));
  });
  await act(async () => { await new Promise((resolve) => setTimeout(resolve, 40)); });
  await settle();
  const restoredMemoPmA = aside.querySelector('[data-memo-scope="date:student-a:2026-12-17"] [data-lesson-target="memo"] .ProseMirror') as (HTMLElement & { editor?: Editor }) | null;
  assert.ok(restoredMemoPmA?.editor);
  await act(async () => {
    restoredMemoPmA.focus();
    restoredMemoPmA.dispatchEvent(new browser.FocusEvent("focusin", { bubbles: true }) as unknown as Event);
  });
  await settle();
  await act(async () => {
    restoredMemoPmA.dispatchEvent(new browser.KeyboardEvent("keydown", { code: "KeyR", altKey: true, bubbles: true, cancelable: true }) as unknown as Event);
  });
  await settle();
  const notePm = browser.document.querySelector('[data-lesson-target="note"] .ProseMirror') as (HTMLElement & { editor?: Editor }) | null;
  assert.ok(notePm?.editor);
  await act(async () => {
    notePm.focus();
    notePm.dispatchEvent(new browser.FocusEvent("focusin", { bubbles: true }) as unknown as Event);
  });
  await settle();
  assert.match(aside.textContent ?? "", /학생A 2026-12-17 날짜별 메모 구간을 재는 중/u, "진행 중 배너가 실제 구간 대상 표시");
  assert.match(
    aside.textContent ?? "",
    /시점 찍기\(⌥T\)는 노트에, 진행 중인 구간 끝\(⌥R\)은 학생A 2026-12-17 날짜별 메모에 넣습니다/u,
    "하단 안내 문구가 시점(노트)과 진행 중인 구간 끝(학생A 날짜별 메모)을 구분해 정확히 표시",
  );
});

test("숨은 작업 닫기는 해당 탭의 저장만 확인하고 로그아웃은 열려 있는 작업을 함께 확인한다", async (context) => {
  const { PaneHost } = await import("@/components/app-shell/panes/PaneHost");
  const { PaneGuards } = await import("@/components/app-shell/panes/pane-guards");
  const { deferPaneNavigation } = await import("@/components/app-shell/panes/pane-navigation");
  const saves: string[] = [];
  let closed = false;
  let notified = 0;
  function WorkChecks() {
    const guards = React.useContext(PaneGuards);
    useEffect(() => {
      if (!guards) return;
      const a = guards.register({
        side: "work-1", kind: "note", label: "숨은 수업 노트", blocked: () => true,
        save: async () => { saves.push("work-1"); return false; },
      });
      const b = guards.register({
        side: "work-2", kind: "note", label: "다른 수업 노트", blocked: () => true,
        save: async () => { saves.push("work-2"); return false; },
      });
      return () => { a(); b(); };
    }, [guards]);
    return <>
      <button onClick={() => {
        if (!deferPaneNavigation("tab", () => { closed = true; }, undefined, undefined, "work-1")) closed = true;
      }}>숨은 작업 닫기</button>
      <button onClick={() => deferPaneNavigation("logout", () => {})}>로그아웃 검사</button>
    </>;
  }
  await render(context,
    <PaneHost className="app-content" actorId="work-leave-admin" enabled workTabsEnabled pathname="/dashboard/admin">
      <WorkChecks />
    </PaneHost>,
  );
  await press("숨은 작업 닫기");
  const dialog = () => browser.document.querySelector('[role="dialog"]');
  assert.match(dialog()?.textContent ?? "", /숨은 수업 노트/u);
  assert.doesNotMatch(dialog()?.textContent ?? "", /다른 수업 노트/u);
  assert.deepEqual(saves, ["work-1"]);
  assert.equal(closed, false);
  await act(async () => {
    assert.equal(deferPaneNavigation("notification", () => { notified += 1; }, undefined, "/community/next#comment-1"), true);
  });
  assert.equal(notified, 0);
  await press("취소");
  await press("알림 화면 열기");
  assert.equal(notified, 1);
  await press("로그아웃 검사");
  assert.match(dialog()?.textContent ?? "", /숨은 수업 노트/u);
  assert.match(dialog()?.textContent ?? "", /다른 수업 노트/u);
  assert.deepEqual(saves, ["work-1", "work-1", "work-2"]);
});

test("가이드 장이 바뀌면 열람 인원과 삭제 확인은 새 장에서 시작하며 숨은 장의 포털은 닫힌다", async (context) => {
  const { GuideReadingScreen } = await import("@/components/guide/GuideReadingScreen");
  const { TabLocationContext } = await import("@/components/app-shell/tabs/tab-location");
  const viewers = (id: string, count: number) => ({
    pageId: id, totalPages: 2,
    students: Array.from({ length: count }, (_, index) => ({
      studentId: `student-${index}`, name: `학생 ${index}`, setting: "ALL" as const, canView: true, openCount: 2,
    })),
  });
  const view = (id: string, count: number, active = true, visible = active) => (
    <TabLocationContext.Provider value={{ tabId: "work-1", href: `/dashboard/guide/${id}`, active, visible, isCurrent: () => active, rename: () => {} }}>
      <GuideReadingScreen isAdmin article={{
        version: 1, updated: "오늘", viewers: viewers(id, count),
        reader: { page: { id, title: id, contentHtml: "<p>가이드 본문</p>" }, blockIds: [], questions: [], canAsk: false,
          actorId: "admin-1", showStudentNames: true, isAdmin: true },
      }} />
    </TabLocationContext.Provider>
  );
  const root = await render(context, view("guide-1", 2));
  await press("삭제");
  assert.ok(browser.document.body.textContent?.includes("‘guide-1’ 페이지를 휴지통으로 옮길까요?"));
  await act(async () => root.render(view("guide-2", 1)));
  assert.equal(browser.document.body.textContent?.includes("페이지를 휴지통으로 옮길까요?"), false);
  await press("열람 학생 1명");
  assert.ok(browser.document.querySelector('[role="dialog"]'));
  await act(async () => root.render(view("guide-2", 1, false)));
  assert.equal(browser.document.querySelector('[role="dialog"]'), null);
  await act(async () => root.render(view("guide-2", 1)));
  assert.equal(browser.document.querySelector('[role="dialog"]'), null);
  await act(async () => root.render(view("guide-2", 1, false, true)));
  await press("열람 학생 1명");
  assert.ok(browser.document.querySelector('[role="dialog"]'), "보이는 비활성 가이드에서도 첫 클릭에 열린다");
  await act(async () => root.render(view("guide-2", 1, false, false)));
  assert.equal(browser.document.querySelector('[role="dialog"]'), null);
});

test("초안 관리자 개별 삭제는 해당 작업만 확인하고 모두 삭제는 작업 탭과 보조 메모를 확인한다", async (context) => {
  const { PaneHost } = await import("@/components/app-shell/panes/PaneHost");
  const { PaneGuards } = await import("@/components/app-shell/panes/pane-guards");
  const { LocalDraftManager } = await import("@/components/auth/LocalDraftManager");
  const actorId = "draft-guard-admin";
  const note = createDocumentDraftKey("instructor-memo", actorId, "work-note");
  const reference = createDocumentDraftKey("instructor-memo", actorId, "reference-note");
  const storage = browser.localStorage;
  storage.setItem(note, serializeFormDraft({ contentHtml: "<p>작업 메모 초안</p>" }));
  storage.setItem(reference, serializeFormDraft({ contentHtml: "<p>보조 메모 초안</p>" }));
  context.after(() => { storage.removeItem(note); storage.removeItem(reference); });
  function Checks() {
    const guards = React.useContext(PaneGuards);
    useEffect(() => {
      if (!guards) return;
      const work = guards.register({ side: "work-1", label: "수업 도구 메모", draftKey: note, blocked: () => true, save: async () => false });
      const auxiliary = guards.register({ side: "reference", label: "옆 날짜 메모", draftKey: reference, blocked: () => true, save: async () => false });
      return () => { work(); auxiliary(); };
    }, [guards]);
    return <LocalDraftManager ownerId={actorId} />;
  }
  await render(context, <PaneHost className="app-content" actorId={actorId} enabled workTabsEnabled pathname="/dashboard/admin"><Checks /></PaneHost>);
  await press("이 기기의 초안 관리");
  await act(async () => {
    const row = [...browser.document.querySelectorAll("[aria-label='로컬 초안 목록'] li")].find((item) => item.textContent?.includes("작업 메모 초안"));
    row?.querySelector("button")?.click();
  });
  await press("삭제 확인");
  const guard = () => [...browser.document.querySelectorAll('[role="dialog"]')].find((node) => node.textContent?.includes("저장 중인 작업"));
  assert.match(guard()?.textContent ?? "", /수업 도구 메모/u);
  assert.doesNotMatch(guard()?.textContent ?? "", /옆 날짜 메모/u);
  assert.ok(storage.getItem(note));
  await act(async () => guard()?.querySelector("button")?.click());
  await press("모두 삭제");
  await press("모두 삭제 확인");
  assert.match(guard()?.textContent ?? "", /수업 도구 메모/u);
  assert.match(guard()?.textContent ?? "", /옆 날짜 메모/u);
  assert.ok(storage.getItem(note));
  assert.ok(storage.getItem(reference));
});

test("일반 분할은 초점 칸만 교체하고 좁아져도 상대 작업과 입력을 유지한다", async (context) => {
  const { PaneHost } = await import("@/components/app-shell/panes/PaneHost");
  const { RouteEntry } = await import("@/components/app-shell/tabs/RouteEntry");
  const { WorkPage } = await import("@/components/app-shell/tabs/WorkPage");
  const { useTabRefresh } = await import("@/components/app-shell/tabs/tab-location");
  const previousHref = browser.location.href;
  const adminFlag = process.env.WORK_ADMIN_ENABLED;
  process.env.WORK_ADMIN_ENABLED = "1";
  const size = Object.getOwnPropertyDescriptor(browser.HTMLElement.prototype, "clientWidth");
  const resize = Object.getOwnPropertyDescriptor(globalThis, "ResizeObserver");
  let width = 1200;
  let measure = () => {};
  Object.defineProperty(browser.HTMLElement.prototype, "clientWidth", { configurable: true, get: () => width });
  Object.defineProperty(globalThis, "ResizeObserver", { configurable: true, writable: true, value: class {
    constructor(private readonly notify: () => void) {}
    observe(target: HTMLElement) {
      if (target.matches(".app-content, .pane-breakpoint")) { measure = this.notify; measure(); }
    }
    disconnect() {}
  } });
  context.after(() => {
    browser.history.replaceState(null, "", previousHref);
    if (adminFlag === undefined) delete process.env.WORK_ADMIN_ENABLED;
    else process.env.WORK_ADMIN_ENABLED = adminFlag;
    if (size) Object.defineProperty(browser.HTMLElement.prototype, "clientWidth", size);
    else Reflect.deleteProperty(browser.HTMLElement.prototype, "clientWidth");
    if (resize) Object.defineProperty(globalThis, "ResizeObserver", resize);
  });
  const readAt = Date.now();
  const post = "/community/article-one";
  function PageBody({ title, discussion }: { title: string; discussion: boolean }) {
    const refresh = useTabRefresh();
    return <article><h1>{title}</h1><input aria-label={`${title} 입력`} />
      {discussion ? <><a href={post}>열려 있는 글</a><button type="button" onClick={refresh}>변이 갱신 요청</button></> : null}
    </article>;
  }
  type Skeleton = "post" | "qna-thread" | "community" | "all-notes";
  function screen(pathname: string, title: string, skeleton: Skeleton, ready: boolean) {
    const route = { kind: "page", pathname, title, actorId: "work-split-admin", readAt, skeleton,
      body: <PageBody title={title} discussion={skeleton === "qna-thread"} /> } satisfies React.ComponentProps<typeof RouteEntry>["route"];
    return <><navigationProgress.NavigationProgress /><PaneHost className="app-content" enabled workTabsEnabled workSplitEnabled adminWorkspaceEnabled pathname={pathname} actorId="work-split-admin">
      {!ready ? <span role="status">작업을 읽는 중</span> : skeleton === "all-notes" ?
        <WorkPage {...route} feature="admin" role="admin">{route.body}</WorkPage> : <RouteEntry route={route} />}
    </PaneHost></>;
  }
  const thread = "/dashboard/qna/thread-one";
  browser.history.replaceState(null, "", post);
  const root = await render(context, screen(post, "첫 글", "post", true));
  const commit = async (pathname: string, title: string, skeleton: Skeleton, ready = true) => {
    browser.history.replaceState(null, "", pathname);
    await act(async () => root.render(screen(pathname, title, skeleton, ready)));
    await settle();
  };
  const position = (title: string) => (browser.document.querySelector(`.work-tab-screen[aria-label="${title}"]`) as unknown as HTMLElement | null)?.dataset.workPosition;
  await commit(thread, "첫 대화", "qna-thread");
  await act(async () => {
    const trigger = browser.document.querySelector('.work-tabs-desktop button[aria-label="첫 글 작업 메뉴"]')!;
    assert.ok(trigger instanceof browser.HTMLElement);
    trigger.focus();
    trigger.dispatchEvent(new browser.KeyboardEvent("keydown", { key: "ArrowDown", bubbles: true }));
  });
  await settle();
  await act(async () => {
    const command = [...browser.document.querySelectorAll('[role="menuitem"]')].find((node) => node.textContent === "옆에 열기");
    assert.ok(command instanceof browser.HTMLElement);
    command.click();
  });
  assert.equal(routerReplacements.at(-1), post);
  await commit(post, "첫 글", "post");
  assert.equal(position("첫 대화"), "left");
  assert.equal(position("첫 글"), "right");
  const input = browser.document.querySelector('input[aria-label="첫 대화 입력"]');
  assert.ok(input instanceof browser.HTMLInputElement);
  await act(async () => { input.value = "등록 전 답글"; });
  await commit(thread, "첫 대화", "qna-thread", false);
  assert.ok(browser.document.querySelector("[data-work-split]"));
  assert.equal(input.closest("[hidden]"), null, "이미 보이는 상대 칸을 다시 확인하는 중에도 작성 폼을 숨기지 않는다");
  await commit(thread, "첫 대화", "qna-thread");
  await commit(post, "첫 글", "post");
  await commit("/community", "목록", "community");
  assert.equal(position("목록"), "right");
  assert.equal(position("첫 대화"), "left");
  await act(async () => { width = 960; measure(); });
  assert.equal(browser.document.querySelector("[data-work-split]"), null);
  assert.ok(input.closest("[hidden]"));
  await act(async () => { width = 1200; measure(); });
  assert.equal(position("첫 대화"), "left");
  assert.equal(input.value, "등록 전 답글");
  const beforeRefresh = routerRefreshes;
  await press("변이 갱신 요청");
  assert.equal(routerRefreshes, beforeRefresh, "현재 URL이 목록일 때는 다른 칸의 변이를 목록에 재조회하지 않는다");
  await commit(thread, "첫 대화", "qna-thread");
  assert.equal(routerRefreshes, beforeRefresh + 1, "초점 전환 뒤 대기하던 해당 칸의 변이를 한 번 반영한다");
  await commit("/community", "목록", "community");
  await act(async () => {
    const link = browser.document.querySelector(`.work-tab-screen a[href="${post}"]`);
    assert.ok(link instanceof browser.HTMLAnchorElement);
    link.click();
  });
  assert.equal(routerReplacements.at(-1), post);
  await commit(post, "첫 글", "post");
  assert.equal(position("첫 글"), "left", "비활성 칸에서 이미 열린 글을 누르면 누른 칸만 바뀐다");
  assert.equal(position("목록"), "right");
  await commit("/dashboard/admin/notes", "전체 노트", "all-notes");
  assert.equal(position("전체 노트"), "left");
  assert.equal(position("목록"), "right");
});

test("빈 작업 막대를 그리지 않고 정원 초과 뒤 탭을 닫으면 대기 중 화면을 연다", async (context) => {
  const { PaneHost } = await import("@/components/app-shell/panes/PaneHost");
  const { RouteEntry } = await import("@/components/app-shell/tabs/RouteEntry");
  const previous = browser.location.href;
  context.after(() => browser.history.replaceState(null, "", previous));
  function screen(pathname: string, index?: number) {
    return <><navigationProgress.NavigationProgress /><PaneHost className="app-content" enabled workTabsEnabled actorId="capacity-admin" pathname={pathname}>
      {index === undefined ? <h1>업무함</h1> : <RouteEntry route={{ kind: "page", pathname, title: `작업 ${index}`, actorId: "capacity-admin", readAt: 1, skeleton: "post", body: <h1>{`본문 ${index}`}</h1> }} />}
    </PaneHost></>;
  }
  browser.history.replaceState(null, "", "/dashboard/admin");
  const root = await render(context, screen("/dashboard/admin"));
  assert.equal(browser.document.querySelector(".work-bar, [data-work-mobile-trigger]"), null);
  for (let index = 1; index <= 7; index += 1) {
    const pathname = `/community/working-${index}`;
    browser.history.replaceState(null, "", pathname);
    await act(async () => root.render(screen(pathname, index)));
    await settle();
  }
  assert.match(browser.document.body.textContent ?? "", /작업을 하나 정리하면/u);
  const close = browser.document.querySelector('.work-tabs-desktop button[aria-label="작업 1 탭 닫기"]');
  assert.ok(close instanceof browser.HTMLButtonElement);
  await act(async () => close.click());
  await settle();
  assert.equal(browser.document.querySelector(".work-tab-screen:not([hidden]) h1")?.textContent, "본문 7");
  assert.doesNotMatch(browser.document.body.textContent ?? "", /작업을 하나 정리하면/u);
  assert.equal(browser.document.querySelector(".work-split-key"), null);
  await press("새 작업 탭");
  const dialog = browser.document.querySelector('[role="dialog"]');
  assert.ok(dialog);
  const launch = [...dialog.querySelectorAll("button")].find((button) => button.textContent === "1:1 질문 열기");
  assert.ok(launch instanceof browser.HTMLButtonElement);
  await act(async () => launch.click());
  assert.equal(browser.document.querySelector('[role="dialog"]'), null);
  assert.equal(routerPushes.at(-1), "/dashboard/qna");
});

test("숨은 새 노트의 첫 저장은 그 탭만 정식 ID로 맞추고 같은 편집기를 유지한다", async (context) => {
  const { PaneHost } = await import("@/components/app-shell/panes/PaneHost");
  const { RouteEntry } = await import("@/components/app-shell/tabs/RouteEntry");
  const { useTabLocation } = await import("@/components/app-shell/tabs/tab-location");
  const previous = browser.location.href;
  context.after(() => browser.history.replaceState(null, "", previous));
  const compose = "/dashboard/admin/students/student-a/notes/new";
  const guide = "/dashboard/guide";
  const note = "/dashboard/notes/derived-note";
  let acknowledge: (() => void) | undefined;
  function Draft() {
    const tab = useTabLocation();
    React.useLayoutEffect(() => {
      acknowledge = () => tab?.promoteNote?.("derived-note", note, false);
    }, [tab]);
    return <input aria-label="새 노트 입력" />;
  }
  function screen(pathname: string) {
    const creating = pathname === compose;
    return <><navigationProgress.NavigationProgress /><PaneHost className="app-content" enabled workTabsEnabled workDocumentsEnabled pathname={pathname} actorId="work-author">
      <RouteEntry route={{ kind: "page", pathname, title: creating ? "새 노트" : "가이드", actorId: "work-author",
        readAt: 1, skeleton: creating ? "new-note" : "guide-page", body: creating ? <Draft /> : <h1>가이드</h1> }} />
    </PaneHost></>;
  }
  browser.history.replaceState(null, "", compose);
  const root = await render(context, screen(compose));
  await settle();
  const input = browser.document.querySelector('[aria-label="새 노트 입력"]');
  assert.ok(input instanceof browser.HTMLInputElement);
  input.value = "첫 저장 이후에도 남는 입력";
  browser.history.replaceState(null, "", guide);
  await act(async () => root.render(screen(guide)));
  await settle();
  assert.ok(input.closest("[hidden]"));
  assert.ok(acknowledge);
  await act(async () => acknowledge?.());
  assert.equal(browser.location.pathname, guide);
  assert.equal(browser.document.querySelector('[aria-label="새 노트 입력"]'), input);
  assert.equal(input.value, "첫 저장 이후에도 남는 입력");
  await press("새 노트");
  assert.equal(routerReplacements.at(-1), note);
});

test("작업 본문의 모바일 머리줄 등록은 셸을 반복 갱신하지 않는다", async (context) => {
  const { MobileTopBar } = await import("@/components/app-shell/AppSidebar");
  const { RouteEntry } = await import("@/components/app-shell/tabs/RouteEntry");
  const previous = browser.location.href;
  context.after(() => browser.history.replaceState(null, "", previous));
  const pathname = "/community/header-post";
  browser.history.replaceState(null, "", pathname);
  let renders = 0;
  function Body() {
    renders += 1;
    return <><MobileTopBar title="작업 머리줄" actions={<button type="button">본문 동작</button>} /><h1>작업 본문</h1></>;
  }
  await render(context, <AppSidebar role="admin" displayName="Stann" ownerId="header-admin" canDeleteAccount={false} pendingPage={null} workTabsEnabled workSplitEnabled>
    <RouteEntry route={{ kind: "page", pathname, readAt: 1, title: "작업", actorId: "header-admin", body: <Body />, skeleton: "post" }} />
  </AppSidebar>);
  assert.ok(browser.document.querySelector(".work-tab-screen h1"));
  assert.ok(renders > 0 && renders < 5, `본문 렌더 횟수 ${renders}`);
});

test("실제 새 노트 폼의 모바일 조작을 올려도 편집 본문을 다시 마운트하지 않는다", async (context) => {
  const { NoteFullForm } = await import("@/components/notes/NoteFullForm");
  const { RouteEntry } = await import("@/components/app-shell/tabs/RouteEntry");
  const oldAddress = browser.location.href;
  context.after(() => browser.history.replaceState(null, "", oldAddress));
  const pathname = "/dashboard/admin/students/student-header/notes/new";
  browser.history.replaceState(null, "", pathname);
  const actorId = "admin-new-header";
  await render(context, (
    <AppSidebar role="admin" displayName="Stann" ownerId={actorId} canDeleteAccount={false} pendingPage={null} workTabsEnabled workDocumentsEnabled>
      <RouteEntry route={{ kind: "page", pathname, readAt: 1, actorId, title: "새 노트", skeleton: "new-note",
        body: <NoteFullForm actorId={actorId} studentId="student-header" returnTo="/dashboard/admin/notes"
          defaultDate="2026-12-18" action={async () => ({})} viewerIsAdmin
          instructor={{ studentId: "student-header", memo: { groupId: null, members: [{ studentId: "student-header", name: "학생" }],
            legacyMemo: null, defaultDate: "2026-12-18" } }} /> }} />
    </AppSidebar>
  ));
  await settle();
  const form = browser.document.querySelector(".work-tab-screen:not([hidden]) form");
  assert.ok(form);
  assert.match(browser.document.querySelector("header")?.textContent ?? "", /새 노트/u);
  await settle();
  assert.equal(browser.document.querySelector(".work-tab-screen:not([hidden]) form"), form);
});

test("작업 탭에서 주 노트를 닫아도 남은 노트를 선택하지 않고 다음 단독 노트를 주 노트로 연다", async (context) => {
  const { PaneHost } = await import("@/components/app-shell/panes/PaneHost");
  const { RouteEntry } = await import("@/components/app-shell/tabs/RouteEntry");
  const { useTabLocation } = await import("@/components/app-shell/tabs/tab-location");
  const oldAddress = browser.location.href;
  context.after(() => browser.history.replaceState(null, "", oldAddress));
  function Lesson() {
    return <p>{useTabLocation()?.noteLesson?.selected ? "주 수업" : "별도 노트"}</p>;
  }
  const paths = ["first", "second", "third"].map((id) => `/dashboard/admin/students/${id}/notes/new`);
  let menu: import("@/components/app-shell/tabs/WorkTabBar").WorkMenuActions | null = null;
  const setMenu = (actions: typeof menu) => { menu = actions; };
  function screen(index: number) {
    const pathname = paths[index]!;
    return <><navigationProgress.NavigationProgress /><PaneHost className="app-content" enabled workTabsEnabled workDocumentsEnabled pathname={pathname} actorId="lesson-admin" onWorkMenu={setMenu}>
      <RouteEntry route={{ kind: "page", pathname, title: `수업 ${index + 1}`, actorId: "lesson-admin", readAt: 1,
        skeleton: "new-note", body: <Lesson /> }} />
    </PaneHost></>;
  }
  browser.history.replaceState(null, "", paths[0]!);
  const root = await render(context, screen(0));
  const commit = async (index: number) => {
    browser.history.replaceState(null, "", paths[index]!);
    await act(async () => root.render(screen(index)));
    await settle();
  };
  const lesson = () => browser.document.querySelector(".work-tab-screen:not([hidden]) p")?.textContent;
  assert.equal(lesson(), "주 수업");
  await commit(1);
  assert.equal(lesson(), "별도 노트");
  await press("수업 1 탭 닫기");
  assert.equal(lesson(), "별도 노트");
  assert.equal(browser.document.querySelector(".work-bar"), null);
  const getMenu = () => menu;
  assert.equal(getMenu()?.single?.title, "수업 2");
  await act(async () => getMenu()?.single?.close());
  await settle();
  await commit(2);
  assert.equal(lesson(), "주 수업");
});

test("같은 학생의 하루 메모에서 날짜를 바꾸면 작업 제목과 브라우저 제목도 바뀐다", async (context) => {
  const { PaneHost } = await import("@/components/app-shell/panes/PaneHost");
  const { RouteEntry } = await import("@/components/app-shell/tabs/RouteEntry");
  const oldAddress = browser.location.href;
  context.after(() => browser.history.replaceState(null, "", oldAddress));
  function screen(date: string) {
    const pathname = `/dashboard/admin/memos/day/2026-12-${date}/student-a`;
    browser.history.replaceState(null, "", pathname);
    const title = `학생 · 12월 ${date}일`;
    return <PaneHost className="app-content" enabled workTabsEnabled workMemosEnabled pathname={pathname} actorId="memo-author">
      <RouteEntry route={{ kind: "page", pathname, title, actorId: "memo-author", readAt: 1, skeleton: "memos", body: <h1>{title}</h1> }} />
    </PaneHost>;
  }
  const root = await render(context, screen("18"));
  const original = browser.document.querySelector(".work-tab-screen");
  assert.match(browser.document.title, /18일/u);
  await act(async () => root.render(screen("17")));
  await settle();
  assert.equal(browser.document.querySelector(".work-tab-screen"), original);
  assert.equal(original?.getAttribute("aria-label"), "학생 · 12월 17일");
  assert.match(browser.document.title, /17일/u);
});

test("개인 또는 기본 날짜 요청은 그룹·다른 날짜 새 노트에 인용을 전달하지 않는다", async (context) => {
  const { PaneHost } = await import("@/components/app-shell/panes/PaneHost");
  const { RouteEntry } = await import("@/components/app-shell/tabs/RouteEntry");
  const oldAddress = browser.location.href;
  context.after(() => browser.history.replaceState(null, "", oldAddress));
  const compose = "/dashboard/admin/students/student-a/notes/new";
  const guide = "/dashboard/guide";
  function screen(pathname: string, title: string, body: React.ReactNode) {
    return <><navigationProgress.NavigationProgress /><PaneHost className="app-content" enabled workTabsEnabled workDocumentsEnabled pathname={pathname} actorId="quote-admin">
      <RouteEntry route={{ kind: "page", pathname, title, actorId: "quote-admin", readAt: 1, skeleton: "new-note", body }} />
    </PaneHost></>;
  }
  const draft = `${compose}?space=group&date=2026-12-18`;
  browser.history.replaceState(null, "", draft);
  const root = await render(context, screen(compose, "그룹 작성본", <h1>그룹 입력</h1>));
  browser.history.replaceState(null, "", guide);
  const requests = [
    ["개인 인용", "?date=2026-12-18&guideQuote=personal", draft],
    ["날짜 없는 인용", "?space=group&guideQuote=default-date", draft],
    ["같은 그룹 날짜 인용", "?space=group&date=2026-12-18&guideQuote=same", draft + "&guideQuote=same"],
  ] as const;
  const guideBody = <>{requests.map(([title, query]) => <a key={title} href={compose + query}>{title}</a>)}</>;
  for (const [title, , expected] of requests) {
    browser.history.replaceState(null, "", guide);
    await act(async () => root.render(screen(guide, "가이드", guideBody)));
    await settle();
    const link = [...browser.document.querySelectorAll(".work-tab-screen a")].find((a) => a.textContent === title);
    assert.ok(link instanceof browser.HTMLAnchorElement);
    await act(async () => link.click());
    assert.equal(routerReplacements.at(-1), expected);
    browser.history.replaceState(null, "", expected);
    await act(async () => root.render(screen(compose, "그룹 작성본", <h1>그룹 입력</h1>)));
    await settle();
    assert.equal(browser.document.body.textContent?.includes("탭에서 날짜와 저장 위치를 확인해 주세요."), expected === draft);
  }
});

test("승격된 지난 노트가 권한 확인용 출발값을 떼고 같은 탭에 정식 주소를 남긴다", async (context) => {
  const { PaneHost } = await import("@/components/app-shell/panes/PaneHost");
  const { RouteEntry } = await import("@/components/app-shell/tabs/RouteEntry");
  const oldAddress = browser.location.href;
  context.after(() => browser.history.replaceState(null, "", oldAddress));
  const destination = "/dashboard/notes/validated-target";
  const snapshot = destination + "/snapshot";
  const source = "fromStudent=student-a&fromGroup=group-a";
  const remaining = "?returnTo=%2Fdashboard%2Fadmin%2Fnotes#mark";
  const actorId = "admin-reference";
  function screen(pathname: string) {
    return <PaneHost className="app-content" enabled workTabsEnabled workDocumentsEnabled pathname={pathname} actorId={actorId}>
      <RouteEntry route={pathname === snapshot
        ? { kind: "page", pathname, title: "지난 노트", actorId, readAt: 1, skeleton: "note", body: <p>저장본</p> }
        : { kind: "note", pathname, actorId, readAt: 2, referenceSearch: source, data: {
          note: { id: "validated-target", title: "지난 노트", contentHtml: "<p>본문</p>", noteDate: null, version: 1 },
          actorId, action: async () => ({}), updatedLabel: "", authorName: "관리자", historyHref: destination + "/history",
          parent: { href: "/dashboard/admin/notes", label: "노트", backLabel: "노트로" }, canTrash: true,
        } }} />
    </PaneHost>;
  }
  browser.history.replaceState(null, "", snapshot + "?" + source);
  const root = await render(context, screen(snapshot));
  const tabId = browser.document.querySelector(".work-tab-screen")?.id;
  browser.history.replaceState(null, "", destination + "?" + source + "&" + remaining.slice(1));
  await act(async () => root.render(screen(destination)));
  await settle();
  assert.equal(browser.location.pathname + browser.location.search + browser.location.hash, destination + remaining);
  assert.equal(browser.document.querySelector(".work-tab-screen")?.id, tabId);
});

test("다른 칸에서 완료한 새 게시물은 작성 폼을 내리고 그 작업에 실제 게시물 제목을 남긴다", async (context) => {
  const { PaneHost } = await import("@/components/app-shell/panes/PaneHost");
  const { RouteEntry } = await import("@/components/app-shell/tabs/RouteEntry");
  const { useTabLocation } = await import("@/components/app-shell/tabs/tab-location");
  const oldAddress = browser.location.href;
  context.after(() => browser.history.replaceState(null, "", oldAddress));
  const compose = "/community/new", guide = "/dashboard/guide", post = "/community/published-post";
  let complete: (() => void) | undefined;
  function Composer() {
    const tab = useTabLocation();
    React.useLayoutEffect(() => { complete = () => tab?.finishDraft?.(post, "제출한 제목"); }, [tab]);
    return <form aria-label="작성 중인 게시물" />;
  }
  function screen(pathname: string) {
    browser.history.replaceState(null, "", pathname);
    const title = pathname === compose ? "새 게시물" : pathname === guide ? "가이드" : "서버에서 받은 제목";
    const body = pathname === compose ? <Composer /> : <h1>{title}</h1>;
    return <><navigationProgress.NavigationProgress /><PaneHost className="app-content" enabled workTabsEnabled workDocumentsEnabled pathname={pathname} actorId="post-admin">
      <RouteEntry route={{ kind: "page", pathname, title, actorId: "post-admin", readAt: 1, skeleton: "post", body }} />
    </PaneHost></>;
  }
  const root = await render(context, screen(compose));
  const form = browser.document.querySelector('form[aria-label="작성 중인 게시물"]');
  assert.ok(form);
  await act(async () => root.render(screen(guide)));
  await settle();
  assert.ok(complete);
  await act(async () => complete?.());
  assert.equal(browser.location.pathname, guide);
  assert.equal(form.isConnected, false);
  await press("제출한 제목 다시 불러오기");
  assert.equal(routerReplacements.at(-1), post);
  await act(async () => root.render(screen(post)));
  await settle();
  assert.match(browser.document.title, /서버에서 받은 제목/u);
  assert.ok(browser.document.querySelector('.work-tab-screen[aria-label="서버에서 받은 제목"] h1'));
});

test("공용 제출 화면은 원문 HTML을 정화하고 재생할 때에만 다른 플레이어를 멈춘다", async (context) => {
  const back = "/dashboard/admin/assignments";
  playerStore.resetPlayerForTests();
  context.after(() => playerStore.resetPlayerForTests());
  let stopped = 0;
  playerStore.claimLocalPlayback({ pause: () => { stopped += 1; } });
  const malicious = '<p>저장된 글</p><img src="javascript:alert(1)" onerror="alert(1)"><script>alert(2)</script>';
  await render(context, <AssignmentDetailClient assignmentId="stage4-submission" actorId="admin-1"
    mediaUrl="/api/media/stage4-audio" textHtml={malicious} analysis={null}
    task={{ id: "stage4-task", title: "과제", descriptionHtml: malicious, formatLabel: "글", dueLabel: null, late: false }}
    feedbackList={[{ id: "stage4-feedback", timeMarker: null, content: '<img src=x onerror="alert(3)">피드백', createdAt: null }]}
    isAdmin title="학생 제출" submittedLabel="제출" submittedLabelShort="제출" breadcrumb={{ href: back, label: "과제" }} returnTo={back} />);
  assert.equal(browser.document.querySelectorAll('script, [onerror], [src^="javascript:"]').length, 0);
  assert.match(browser.document.body.textContent ?? "", /<img src=x onerror="alert\(3\)">피드백/u);
  assert.equal(stopped, 0);
  const video = browser.document.querySelector("video");
  assert.ok(video);
  await act(async () => { video.dispatchEvent(new browser.Event("play")); });
  assert.equal(stopped, 1);
});

test("열린 일정 패널과 함께 자료를 분할하면 미리보기가 새 작업의 초점을 빼앗지 않는다", async (context) => {
  const { TabLocationContext } = await import("@/components/app-shell/tabs/tab-location");
  function screen(split: boolean) {
    return <>
      <TabLocationContext.Provider value={{ tabId: "work-40", href: "/dashboard/admin?section=schedule",
        active: !split, visible: true, split, isCurrent: () => !split, rename: () => {} }}>
        <SlidePanelDock data-work-calendar-dock="">
          <SlidePanel open docked contentKey="note-one" title="일정 미리보기" onOpenChange={() => {}}>저장본</SlidePanel>
        </SlidePanelDock>
      </TabLocationContext.Provider>
      <button type="button">옆에 연 노트</button>
    </>;
  }
  const root = await render(context, screen(false));
  assert.equal(browser.document.activeElement?.getAttribute("aria-label"), "일정 미리보기");
  const preview = browser.document.querySelector('[data-slide-panel="docked"]');
  await act(async () => {
    button("옆에 연 노트").focus();
    root.render(screen(true));
  });
  await settle();
  assert.equal(browser.document.activeElement?.textContent, "옆에 연 노트");
  assert.equal(browser.document.querySelector('[data-slide-panel="docked"]') === preview, true);
});

test("관리자 작업은 같은 경로에서도 업무함·일정을 분리하고 수강 종료한 학생과 그 제출을 내린다", async (context) => {
  const { PaneHost } = await import("@/components/app-shell/panes/PaneHost");
  const { RouteEntry } = await import("@/components/app-shell/tabs/RouteEntry");
  const oldAddress = browser.location.href;
  context.after(() => browser.history.replaceState(null, "", oldAddress));
  const actorId = "roster-admin";
  const admin = "/dashboard/admin";
  const student = (id: string) => `${admin}/students/${id}`;
  const submission = "/dashboard/student/assignments/submission-one";
  const schedule = `${admin}?section=schedule&student=two&view=daily`;
  function screen(href: string, title: string, at: number, activeStudentIds?: string[], studentId?: string) {
    const url = new URL(href, oldAddress);
    browser.history.replaceState(null, "", url.href);
    url.searchParams.sort();
    return <PaneHost className="app-content" enabled workTabsEnabled workDocumentsEnabled workMemosEnabled adminWorkspaceEnabled pathname={url.pathname}
      search={url.searchParams.toString()} actorId={actorId}>
      <RouteEntry route={{ kind: "page", pathname: url.pathname, search: url.searchParams.toString(), title, actorId, readAt: at,
        activeStudentIds, studentId, skeleton: "students", body: <h1>{title}</h1> }} />
    </PaneHost>;
  }
  const root = await render(context, screen(admin, "업무함", 1, ["one", "two"]));
  const commit = async (...args: Parameters<typeof screen>) => {
    await act(async () => root.render(screen(...args)));
    await settle();
  };
  await commit(student("one"), "첫 학생의 비공개 기록", 2);
  await commit(submission, "첫 학생의 제출", 3, undefined, "one");
  await commit(student("two"), "둘째 학생의 비공개 기록", 4);
  const original = browser.document.querySelector('.work-tab-screen[aria-label="둘째 학생의 비공개 기록"]');
  assert.ok(original);

  await commit(schedule, "일정", 5, ["two"]);
  assert.equal(browser.document.querySelector(".work-tab-screen:not([hidden]) h1")?.textContent, "일정");
  assert.equal(browser.document.querySelector('.work-tab-screen[aria-label="둘째 학생의 비공개 기록"]'), original);
  assert.equal(browser.document.querySelectorAll('.work-tab-screen[aria-label^="첫 학생"]').length, 0);
  assert.equal(browser.document.querySelectorAll('.work-tab-screen[aria-label="접근할 수 없는 작업"]').length, 2);
  assert.ok(browser.document.querySelector('.work-tab-screen[aria-label="업무함"]'));

  await commit(admin, "업무함", 1, ["one"]);
  assert.equal(browser.document.querySelector(".work-tab-screen:not([hidden]) h1")?.textContent, "업무함");
  assert.equal(browser.document.querySelector('.work-tab-screen[aria-label="둘째 학생의 비공개 기록"]'), original);
  assert.equal(browser.document.querySelectorAll('.work-tab-screen[aria-label="일정"]').length, 1);
});


test("나란한 제출의 피드백 위치 버튼·레이블·입력이 각각 자기 폼을 가리킨다", async (context) => {
  const { TimelineFeedback } = await import("@/components/feedback/TimelineFeedback");
  const { TabLocationContext } = await import("@/components/app-shell/tabs/tab-location");
  await render(context, <>{[20, 55].map((position) =>
    <section key={position} aria-label={String(position)}>
      <TabLocationContext.Provider value={{ tabId: `work-${position}`, href: "/", active: position === 20,
        visible: true, isCurrent: () => position === 20, rename: () => {} }}>
        <TimelineFeedback assignmentId={`submission-${position}`} actorId="admin-1" feedbackList={[]} isAdmin
          readPlaybackPosition={async () => position} />
      </TabLocationContext.Provider>
    </section>,
  )}</>);
  const [first, second] = [...browser.document.querySelectorAll('section[aria-label="20"], section[aria-label="55"]')].map((section) => {
    const input = section.querySelector('input[name="content"]');
    const marker = section.querySelector('input[name="timeMarker"]');
    assert.ok(input instanceof browser.HTMLInputElement && marker instanceof browser.HTMLInputElement);
    const button = [...section.querySelectorAll("button")].find((item) => item.textContent === "현재 위치")!;
    const label = section.querySelector(`label[for="${input.id}"]`);
    assert.ok(label instanceof browser.HTMLLabelElement);
    assert.equal(label.control, input);
    assert.ok(button);
    return { input, marker, button };
  });
  assert.ok(first && second);
  assert.notEqual(first.input.id, second.input.id);
  await fill(first.input.id, "첫째 학생 피드백");
  await act(async () => {
    second.button.focus();
    second.button.click();
  });
  await settle();
  assert.equal(second.marker.value, "00:55", `시점 버튼 사용 가능: ${!second.button.disabled}`);
  assert.ok(browser.document.activeElement === second.input, `두 번째 입력에 초점: ${browser.document.activeElement?.tagName}`);
  assert.equal(first.marker.value, "");
  assert.equal(second.input.value, "");
  assert.equal(first.input.value, "첫째 학생 피드백");
});

test("나란한 비활성 학생 칸에서 발급한 일회성 구독 주소는 화면에서 사라질 때까지만 표시한다", async (context) => {
  const { TabLocationContext } = await import("@/components/app-shell/tabs/tab-location");
  const { CalendarFeedControl } = await import("@/components/admin/CalendarFeedControl");
  const original = issueFeedUrl;
  context.after(() => { issueFeedUrl = original; });
  let answer: ((url: string) => void) | undefined;
  issueFeedUrl = () => new Promise((resolve) => { answer = resolve; });
  const screen = (active: boolean, visible: boolean, visit: number, studentId = "student") => (
    <TabLocationContext.Provider value={{ tabId: "work-1", href: "/", active, visible, visit, isCurrent: () => active, rename: () => {} }}>
      <CalendarFeedControl key={studentId} studentId={studentId} />
    </TabLocationContext.Provider>
  );
  const root = await render(context, screen(false, true, 1));
  await press("구독 URL 발급");
  await act(async () => root.render(screen(true, true, 2)));
  await act(async () => answer?.("/calendar/one-time-fixture"));
  await settle();
  const exists = () => Boolean(browser.document.querySelector('a[href="/calendar/one-time-fixture"]'));
  assert.equal(exists(), true);
  await act(async () => root.render(screen(false, true, 2)));
  assert.equal(exists(), true);
  await press("구독 URL 다시 발급");
  const confirming = () => [...browser.document.querySelectorAll("button")].some((button) => button.textContent === "구독 URL 다시 발급 확인");
  assert.equal(confirming(), true);
  await act(async () => root.render(screen(false, false, 2)));
  assert.equal(confirming(), false);
  await act(async () => root.render(screen(true, true, 3)));
  assert.equal(exists(), false);
  assert.equal(confirming(), false);

  await act(async () => root.render(screen(true, true, 3, "other")));
  await press("구독 URL 발급");
  await act(async () => root.render(screen(false, false, 3, "other")));
  await act(async () => root.render(screen(true, true, 4, "other")));
  await act(async () => answer?.("/calendar/one-time-fixture"));
  await settle();
  assert.equal(exists(), false, "숨었다 돌아온 뒤 도착한 원문은 복원하지 않는다");
});

test("보이는 비활성 일정 칸은 초점을 옮기기 전에도 새 기간을 읽고 숨은 칸의 기간 요청은 미룬다", async (context) => {
  const { TabLocationContext } = await import("@/components/app-shell/tabs/tab-location");
  const original = loadAllStudentsCalendar;
  const previousAddress = browser.location.href;
  const href = "/dashboard/admin?section=schedule&view=calendar&student=all";
  browser.history.replaceState({}, "", href);
  const ranges: string[] = [];
  loadAllStudentsCalendar = async (range) => {
    if (range?.start) ranges.push(range.start);
    return { items: [], start: range?.start ?? "2026-01-01T00:00:00Z", end: range?.end ?? "2026-04-30T23:59:59Z", truncated: false };
  };
  context.after(() => { loadAllStudentsCalendar = original; browser.history.replaceState({}, "", previousAddress); });
  const screen = (visible: boolean) => (
    <TabLocationContext.Provider value={{ tabId: "work-1", href, visible, active: false, split: true, isCurrent: () => false, rename: () => {} }}>
      <AdminPortalClient initialLocation={resolvePortalLocation("admin", { section: "schedule", view: "calendar" })}
        referenceTime={new Date("2026-03-10T00:00:00Z")} initialCalendarDeepLink={{ date: "2026-03-10", itemKey: null }}
        initialStudentId="all" initialUnifiedItems={[]} initialAllStudentsWindow={{ start: "2026-01-01T00:00:00Z", end: "2026-04-30T23:59:59Z", truncated: false }}
        adminId="admin" qnaThreads={[]} pendingAssignments={[]} students={[{ id: "one", email: "one@example.test", displayName: "학생", createdAt: null, currentModule: null, nextLessonDate: null, pendingFeedbackCount: 0, openQnaCount: 0 }]} />
    </TabLocationContext.Provider>
  );
  const root = await render(context, screen(true));
  for (let step = 0; step < 12; step += 1) await press("다음 주");
  assert.ok(ranges.length > 0);
  await act(async () => root.render(screen(false)));
  const visibleRequests = ranges.length;
  for (let step = 0; step < 24; step += 1) await press("다음 주");
  assert.equal(ranges.length, visibleRequests);
  await act(async () => root.render(screen(true)));
  await settle();
  assert.ok(ranges.length > visibleRequests);
});

test("권한이 회수되면 하루 메모와 개인 노트와 새 노트의 원문 대신 접근 불가 상태를 남기고 미저장 입력은 기기에 보관한다", async (context) => {
  const { PaneHost } = await import("@/components/app-shell/panes/PaneHost");
  const { RouteEntry } = await import("@/components/app-shell/tabs/RouteEntry");
  const { usePaneLeaveCheck } = await import("@/components/app-shell/panes/pane-guards");
  const oldAddress = browser.location.href;
  context.after(() => browser.history.replaceState(null, "", oldAddress));
  const preserved: string[] = [];
  const saved: string[] = [];
  const routes = [
    "/dashboard/admin/students/one/notes/new",
    "/dashboard/admin/memos/day/2026-12-18/one",
    "/dashboard/notes/private-one",
  ];
  function Draft({ title }: { title: string }) {
    usePaneLeaveCheck({ label: title, blocked: () => true, save: async () => { saved.push(title); },
      mayPreserveDraft: () => true, preserveDraft: () => { preserved.push(title); return true; } });
    return <textarea value={`비공개 입력 ${title}`} readOnly />;
  }
  function screen(pathname: string, readAt: number, title: string, activeStudentIds?: string[], studentId?: string) {
    browser.history.replaceState(null, "", pathname);
    return <PaneHost enabled className="app-content" actorId="admin" pathname={pathname}
      workTabsEnabled workDocumentsEnabled workMemosEnabled adminWorkspaceEnabled>
      <RouteEntry route={{ kind: "page", pathname, actorId: "admin", readAt, title,
        activeStudentIds, studentId, skeleton: "students", body: title.startsWith("초안 ") ? <Draft title={title} /> : <h1>{title}</h1> }} />
    </PaneHost>;
  }
  const root = await render(context, screen("/dashboard/admin", 1, "업무함", ["one", "two"]));
  const commit = async (...args: Parameters<typeof screen>) => {
    await act(async () => root.render(screen(...args)));
    await settle();
  };
  for (const [index, route] of routes.entries()) await commit(route, index + 2, `초안 ${index}`, undefined, index === 2 ? "one" : undefined);
  await commit("/dashboard/admin/memos/day/2026-12-18/two", 5, "초안 다른 학생");
  assert.equal(browser.document.querySelectorAll(".work-tab-screen textarea").length, 4);
  await commit("/dashboard/admin/students/archived/one", 6, "수강 종료 기록");
  assert.deepEqual(preserved.sort(), ["초안 0", "초안 1", "초안 2"]);
  assert.deepEqual(saved, []);
  assert.equal(browser.document.querySelectorAll('.work-tab-screen[aria-label="접근할 수 없는 작업"]').length, 3);
  assert.equal(browser.document.querySelector(".work-tab-screen textarea")?.textContent, "비공개 입력 초안 다른 학생");
  await commit(routes[2]!, 4, "초안 2", undefined, "one");
  assert.match(browser.document.querySelector(".work-tab-screen:not([hidden])")?.textContent ?? "", /접근할 수 없는 작업/u);
  assert.equal(browser.document.querySelectorAll(".work-tab-screen textarea").length, 1);
});

test("비활성 학생 칸에서 같은 상세의 필터를 바꾸면 미저장 입력의 이탈 확인을 띄우지 않는다", async (context) => {
  const { PaneHost } = await import("@/components/app-shell/panes/PaneHost");
  const { RouteEntry } = await import("@/components/app-shell/tabs/RouteEntry");
  const { usePaneLeaveCheck } = await import("@/components/app-shell/panes/pane-guards");
  const { deferPaneNavigation } = await import("@/components/app-shell/panes/pane-navigation");
  const previousHref = browser.location.href;
  const size = Object.getOwnPropertyDescriptor(browser.HTMLElement.prototype, "clientWidth");
  const resize = Object.getOwnPropertyDescriptor(globalThis, "ResizeObserver");
  Object.defineProperty(browser.HTMLElement.prototype, "clientWidth", { configurable: true, get: () => 1200 });
  Object.defineProperty(globalThis, "ResizeObserver", { configurable: true, writable: true, value: class {
    constructor(private readonly notify: () => void) {}
    observe(target: HTMLElement) { if (target.matches(".app-content, .pane-breakpoint")) this.notify(); }
    disconnect() {}
  } });
  context.after(() => {
    browser.history.replaceState(null, "", previousHref);
    if (size) Object.defineProperty(browser.HTMLElement.prototype, "clientWidth", size);
    else Reflect.deleteProperty(browser.HTMLElement.prototype, "clientWidth");
    if (resize) Object.defineProperty(globalThis, "ResizeObserver", resize);
  });
  const first = "/dashboard/admin/students/first";
  const second = "/dashboard/admin/students/second";
  let saves = 0;
  function Draft({ name }: { name: string }) {
    usePaneLeaveCheck({ label: name, blocked: () => name === "첫째", save: async () => { saves += 1; } });
    return <h1>{name}</h1>;
  }
  function screen(pathname: string, title: string) {
    browser.history.replaceState(null, "", `${pathname}?tab=qna&status=open`);
    return <><navigationProgress.NavigationProgress /><PaneHost className="app-content" enabled workTabsEnabled workSplitEnabled adminWorkspaceEnabled
      pathname={pathname} actorId="work-split-admin" search="tab=qna&status=open">
      <RouteEntry route={{ kind: "page", pathname, title, actorId: "work-split-admin", readAt: 1, search: "status=open&tab=qna",
        skeleton: "student-detail", body: <Draft name={title} /> }} />
    </PaneHost></>;
  }
  const root = await render(context, screen(first, "첫째"));
  const commit = async (pathname: string, title: string) => {
    await act(async () => root.render(screen(pathname, title)));
    await settle();
  };
  await commit(second, "둘째");
  await act(async () => {
    const trigger = browser.document.querySelector('.work-tabs-desktop button[aria-label="첫째 작업 메뉴"]');
    assert.ok(trigger instanceof browser.HTMLElement);
    trigger.focus();
    trigger.dispatchEvent(new browser.KeyboardEvent("keydown", { key: "ArrowDown", bubbles: true }));
  });
  await settle();
  await act(async () => {
    const command = [...browser.document.querySelectorAll('[role="menuitem"]')].find((node) => node.textContent === "옆에 열기");
    assert.ok(command instanceof browser.HTMLElement);
    command.click();
  });
  await commit(first, "첫째");
  await commit(second, "둘째");
  const firstPane = browser.document.querySelector('.work-tab-screen:not([hidden])[aria-label="첫째"]') as unknown as HTMLElement | null;
  const scope = firstPane?.dataset.workSurface;
  assert.ok(scope?.startsWith("work-"));
  let intercepted = true;
  await act(async () => {
    intercepted = deferPaneNavigation("route", () => {}, undefined, `${first}?tab=qna&status=closed`, scope as `work-${number}`);
  });
  assert.equal(intercepted, false);
  assert.equal(saves, 0);
});

test("두 학생의 디깅 날짜 앵커는 각 작업 칸에 속한다", async (context) => {
  const { TabLocationContext } = await import("@/components/app-shell/tabs/tab-location");
  const { DiggingFeedbackList } = await import("@/components/digging/DiggingFeedbackPanel");
  const feedbacks = [{ dugOn: "2026-12-18", body: "합성 피드백", createdAt: new Date(), updatedAt: new Date() }];
  const screen = (active: boolean, tabId: `work-${number}`) => (
    <TabLocationContext.Provider value={{ tabId, href: "/dashboard/admin/students/test?tab=digging#digging-day-2026-12-18",
      active, visible: true, visit: 1, isCurrent: () => active, rename: () => {} }}>
      <DiggingFeedbackList feedbacks={feedbacks} />
    </TabLocationContext.Provider>
  );
  await render(context, <div>{screen(false, "work-1")}{screen(true, "work-2")}</div>);
  assert.equal(browser.document.querySelectorAll('[id="digging-day-2026-12-18"]').length, 0);
  assert.equal(browser.document.querySelectorAll('[data-work-anchor="digging-day-2026-12-18"]').length, 2);
});

test("새로고침은 경로 descriptor만 복원하고 보이는 분할 상대를 정식 라우트로 확인한다", async (context) => {
  const { PaneHost } = await import("@/components/app-shell/panes/PaneHost");
  const { RouteEntry, WorkRouteUnavailable } = await import("@/components/app-shell/tabs/RouteEntry");
  const { bindWorkSessionOwner, saveWorkSession, WORK_SESSION_KEY, WORK_OWNER_KEY, WORK_RESUME_KEY, WORK_RESUME_OPT_IN } = await import("@/components/app-shell/tabs/tab-session");
  const previous = browser.location.href;
  const storageKeys = [WORK_SESSION_KEY, WORK_OWNER_KEY, WORK_RESUME_KEY, WORK_RESUME_OPT_IN];
  const storageValues = [browser.sessionStorage, browser.localStorage].map((storage) => [storage, storageKeys.map((key) => storage.getItem(key))] as const);
  const timing = Object.getOwnPropertyDescriptor(browser.performance, "getEntriesByType");
  Object.defineProperty(browser.performance, "getEntriesByType", { configurable: true, value: () => [{ type: "reload" }] });
  const size = Object.getOwnPropertyDescriptor(browser.HTMLElement.prototype, "clientWidth");
  const resize = Object.getOwnPropertyDescriptor(globalThis, "ResizeObserver");
  Object.defineProperty(browser.HTMLElement.prototype, "clientWidth", { configurable: true, get: () => 1200 });
  Object.defineProperty(globalThis, "ResizeObserver", { configurable: true, writable: true, value: class {
    constructor(private readonly notify: () => void) {}
    observe(target: HTMLElement) { if (target.matches(".app-content, .pane-breakpoint")) this.notify(); }
    disconnect() {}
  } });
  context.after(() => {
    browser.history.replaceState(null, "", previous);
    for (const [storage, values] of storageValues) for (const [index, key] of storageKeys.entries()) {
      if (values[index] === null) storage.removeItem(key); else storage.setItem(key, values[index]!);
    }
    if (timing) Object.defineProperty(browser.performance, "getEntriesByType", timing); else Reflect.deleteProperty(browser.performance, "getEntriesByType");
    if (size) Object.defineProperty(browser.HTMLElement.prototype, "clientWidth", size); else Reflect.deleteProperty(browser.HTMLElement.prototype, "clientWidth");
    if (resize) Object.defineProperty(globalThis, "ResizeObserver", resize); else Reflect.deleteProperty(globalThis, "ResizeObserver");
  });
  const actorId = "restore-admin";
  const post = "/community/active-post", student = "/dashboard/admin/students/active-student?tab=overview", denied = "/dashboard/notes/denied-note";
  bindWorkSessionOwner(actorId, "admin");
  saveWorkSession({ version: 1, actorId, role: "admin", touchedAt: Date.now(), tabs: [
    { href: student, pinned: true }, { href: post, pinned: false }, { href: denied, pinned: false },
  ], active: 1, pair: [0, 1], ratio: 56 }, actorId, false);
  const mounted: string[] = [];
  function Body({ title }: { title: string }) {
    useEffect(() => { mounted.push(title); }, [title]);
    return <h1>{title}</h1>;
  }
  function screen(href: string, title?: string) {
    browser.history.replaceState(null, "", href);
    const url = new URL(browser.location.href);
    return <><navigationProgress.NavigationProgress /><PaneHost className="app-content" enabled workTabsEnabled workSplitEnabled workDocumentsEnabled workMemosEnabled adminWorkspaceEnabled
      actorId={actorId} pathname={url.pathname} search={url.search.slice(1)}>
      {title ? <RouteEntry route={{ kind: "page", actorId, pathname: url.pathname, search: url.searchParams.toString(), skeleton: "post", readAt: 1, title, body: <Body title={title} /> }} /> : <WorkRouteUnavailable />}
    </PaneHost></>;
  }
  const root = await render(context, screen(post, "서버 게시물"));
  await settle();
  assert.deepEqual(mounted, ["서버 게시물"]);
  assert.equal(routerReplacements.at(-1), student);
  assert.ok(browser.document.querySelector('.work-tabs-desktop [title="학생 상세"]'));
  assert.ok(browser.document.querySelector('.work-tabs-desktop [title="노트"]'));
  const commit = async (href: string, title?: string) => { await act(async () => root.render(screen(href, title))); await settle(); };
  await commit(student, "서버 학생");
  assert.equal(routerReplacements.at(-1), post);
  await commit(post, "서버 게시물");
  assert.deepEqual(mounted, ["서버 게시물", "서버 학생"]);
  assert.ok(browser.document.querySelector('[data-work-split]'));
  assert.equal(browser.document.querySelectorAll('.work-tab-screen:not([hidden]) h1').length, 2);
  await act(async () => {
    const tab = browser.document.querySelector('.work-tabs-desktop [title="노트"]');
    assert.ok(tab instanceof browser.HTMLElement); tab.click();
  });
  assert.equal(routerReplacements.at(-1), denied);
  await commit(denied);
  assert.match(browser.document.querySelector('.work-tab-screen:not([hidden])[aria-label="접근할 수 없는 작업"]')?.textContent ?? "", /접근할 수 없는 작업/u);
  assert.deepEqual(mounted, ["서버 게시물", "서버 학생"]);
});

test("재방문은 체크한 계정에만 선택 제안하며 붙여 넣은 정식 링크를 우선한다", async (context) => {
  const { PaneHost } = await import("@/components/app-shell/panes/PaneHost");
  const { RouteEntry } = await import("@/components/app-shell/tabs/RouteEntry");
  const { bindWorkSessionOwner, saveWorkSession, setResumeEnabled, WORK_SESSION_KEY, WORK_OWNER_KEY, WORK_RESUME_KEY, WORK_RESUME_OPT_IN } = await import("@/components/app-shell/tabs/tab-session");
  const old = browser.location.href;
  const keys = [WORK_SESSION_KEY, WORK_OWNER_KEY, WORK_RESUME_KEY, WORK_RESUME_OPT_IN];
  const values = [browser.sessionStorage, browser.localStorage].map((storage) => [storage, keys.map((key) => storage.getItem(key))] as const);
  const timing = Object.getOwnPropertyDescriptor(browser.performance, "getEntriesByType");
  Object.defineProperty(browser.performance, "getEntriesByType", { configurable: true, value: () => [{ type: "navigate" }] });
  context.after(() => {
    browser.history.replaceState(null, "", old);
    for (const [storage, previous] of values) for (const [index, key] of keys.entries()) {
      if (previous[index] === null) storage.removeItem(key); else storage.setItem(key, previous[index]!);
    }
    if (timing) Object.defineProperty(browser.performance, "getEntriesByType", timing); else Reflect.deleteProperty(browser.performance, "getEntriesByType");
  });
  const actorId = "recent-admin";
  bindWorkSessionOwner(actorId, "admin");
  setResumeEnabled(actorId, true);
  saveWorkSession({ version: 1, actorId, role: "admin", touchedAt: Date.now(), tabs: [{ href: "/dashboard/guide/old", pinned: false }], active: 0, pair: null, ratio: 50 }, actorId, true);
  const pathname = "/community/direct-post";
  browser.history.replaceState(null, "", pathname);
  await render(context, <><navigationProgress.NavigationProgress /><PaneHost className="app-content" enabled workTabsEnabled workSplitEnabled workDocumentsEnabled workMemosEnabled adminWorkspaceEnabled pathname={pathname} actorId={actorId}>
    <RouteEntry route={{ kind: "page", actorId, pathname, title: "직접 링크", skeleton: "post", readAt: 1, body: <h1>직접 링크 본문</h1> }} />
  </PaneHost></>);
  assert.ok(browser.document.querySelector('.work-tab-screen[data-work-active][aria-label="직접 링크"]'));
  assert.equal(browser.document.querySelector(".work-bar, [data-work-tabs], [data-work-mobile-trigger]"), null);
  assert.equal(browser.document.querySelector('.work-tabs-desktop [title="가이드"]'), null);
  const before = routerReplacements.length;
  await press("이전 작업 탭 1개 다시 열기");
  await settle();
  assert.equal(routerReplacements.length, before);
  assert.equal(browser.location.pathname, pathname);
  assert.ok(browser.document.querySelector('.work-tabs-desktop [title="가이드"]'));
  assert.match(browser.document.querySelector('.work-tab-screen:not([hidden]) h1')?.textContent ?? "", /직접 링크 본문/u);
});

test("그룹으로 첫 저장한 노트는 대표 학생 종료 후에도 그룹 노트 작업을 유지한다", async (context) => {
  const { PaneHost } = await import("@/components/app-shell/panes/PaneHost");
  const { RouteEntry } = await import("@/components/app-shell/tabs/RouteEntry");
  const { useTabLocation } = await import("@/components/app-shell/tabs/tab-location");
  const old = browser.location.href;
  context.after(() => browser.history.replaceState(null, "", old));
  const actorId = "group-admin", compose = "/dashboard/admin/students/one/notes/new", note = "/dashboard/notes/group-saved", roster = "/dashboard/admin";
  let promote: (() => void) | undefined;
  function Draft() {
    const tab = useTabLocation();
    React.useLayoutEffect(() => { promote = () => tab?.promoteNote?.("group-saved", note, true); }, [tab]);
    return <input aria-label="그룹 노트 입력" />;
  }
  function screen(pathname: string) {
    browser.history.replaceState(null, "", pathname);
    const composing = pathname === compose;
    return <PaneHost className="app-content" enabled workTabsEnabled workDocumentsEnabled workMemosEnabled adminWorkspaceEnabled pathname={pathname} actorId={actorId}>
      <RouteEntry route={{ kind: "page", actorId, pathname, readAt: composing ? 1 : 2, skeleton: "new-note", title: composing ? "그룹 작성" : "업무함",
        activeStudentIds: composing ? undefined : ["two"], body: composing ? <Draft /> : <h1>업무함</h1> }} />
    </PaneHost>;
  }
  const root = await render(context, screen(compose));
  await act(async () => promote?.());
  await act(async () => root.render(screen(roster)));
  await settle();
  assert.ok(browser.document.querySelector('.work-tabs-desktop [title="그룹 작성"]'));
  assert.equal(browser.document.querySelectorAll('.work-tabs-desktop [data-work-select]').length, 2);
  assert.ok(browser.document.querySelector('.work-tab-screen[data-work-active][aria-label="업무함"]'));
  assert.ok(browser.document.querySelector('.work-tab-screen input[aria-label="그룹 노트 입력"]'));
});

test("bfcache 복귀는 서버 계정 확인이 끝날 때까지 이전 작업 화면을 즉시 가린다", async (context) => {
  const { LocalDraftAccountBoundary } = await import("@/components/auth/LocalDraftAccountBoundary");
  const { WORK_SESSION_KEY, WORK_OWNER_KEY, WORK_RESUME_KEY, WORK_RESUME_OPT_IN } = await import("@/components/app-shell/tabs/tab-session");
  const oldFetch = globalThis.fetch;
  const keys = [WORK_SESSION_KEY, WORK_OWNER_KEY, WORK_RESUME_KEY, WORK_RESUME_OPT_IN];
  const values = [browser.sessionStorage, browser.localStorage].map((storage) => [storage, keys.map((key) => storage.getItem(key))] as const);
  let rejectAccount: ((reason: Error) => void) | undefined;
  let requests = 0;
  globalThis.fetch = ((input: RequestInfo | URL, options?: RequestInit) => {
    assert.equal(String(input), "/api/auth/session");
    assert.equal(options?.cache, "no-store");
    requests += 1;
    return new Promise<Response>((_, reject) => { rejectAccount = reject; });
  }) as typeof fetch;
  context.after(() => {
    globalThis.fetch = oldFetch;
    for (const [storage, previous] of values) for (const [index, key] of keys.entries()) {
      if (previous[index] === null) storage.removeItem(key); else storage.setItem(key, previous[index]!);
    }
  });
  await render(context, <><LocalDraftAccountBoundary ownerId="frozen-admin" role="admin" /><p>이전 작업 원문</p></>);
  const dispatch = (type: "pagehide" | "pageshow") => {
    const event = new browser.Event(type);
    Object.defineProperty(event, "persisted", { value: true });
    browser.dispatchEvent(event);
  };
  await act(async () => dispatch("pagehide"));
  assert.equal(browser.document.documentElement.getAttribute("data-work-account-check"), "checking");
  await act(async () => dispatch("pageshow"));
  assert.equal(requests, 1);
  assert.equal(browser.document.documentElement.getAttribute("data-work-account-check"), "checking");
  await act(async () => rejectAccount?.(new Error("offline")));
  assert.equal(browser.document.documentElement.getAttribute("data-work-account-check"), "retry");
});

test("복원 대상에서 삭제된 게시물과 질문은 관리자 직접 접근 권한이 있어도 본문을 열지 않는다", async (context) => {
  const { PaneHost } = await import("@/components/app-shell/panes/PaneHost");
  const { RouteEntry } = await import("@/components/app-shell/tabs/RouteEntry");
  const { bindWorkSessionOwner, saveWorkSession, WORK_SESSION_KEY, WORK_OWNER_KEY, WORK_RESUME_KEY, WORK_RESUME_OPT_IN } = await import("@/components/app-shell/tabs/tab-session");
  const old = browser.location.href;
  const keys = [WORK_SESSION_KEY, WORK_OWNER_KEY, WORK_RESUME_KEY, WORK_RESUME_OPT_IN];
  const values = [browser.sessionStorage, browser.localStorage].map((storage) => [storage, keys.map((key) => storage.getItem(key))] as const);
  const timing = Object.getOwnPropertyDescriptor(browser.performance, "getEntriesByType");
  Object.defineProperty(browser.performance, "getEntriesByType", { configurable: true, value: () => [{ type: "reload" }] });
  context.after(() => {
    browser.history.replaceState(null, "", old);
    for (const [storage, previous] of values) for (const [index, key] of keys.entries()) {
      if (previous[index] === null) storage.removeItem(key); else storage.setItem(key, previous[index]!);
    }
    if (timing) Object.defineProperty(browser.performance, "getEntriesByType", timing); else Reflect.deleteProperty(browser.performance, "getEntriesByType");
  });
  const actorId = "deleted-restore-admin", post = "/community/deleted-post", question = "/dashboard/qna/deleted-thread";
  bindWorkSessionOwner(actorId, "admin");
  saveWorkSession({ version: 1, actorId, role: "admin", touchedAt: Date.now(), tabs: [{ href: post, pinned: false }, { href: question, pinned: false }], active: 0, pair: null, ratio: 50 }, actorId, false);
  const mounted: string[] = [];
  function Deleted({ title }: { title: string }) {
    useEffect(() => { mounted.push(title); }, [title]);
    return <h1>{title}</h1>;
  }
  function screen(pathname: string, readAt = 1) {
    browser.history.replaceState(null, "", pathname);
    const title = pathname === post ? "삭제 게시물 원문" : "삭제 질문 원문";
    return <><navigationProgress.NavigationProgress /><PaneHost className="app-content" enabled workTabsEnabled workDocumentsEnabled workMemosEnabled adminWorkspaceEnabled actorId={actorId} pathname={pathname}>
      <RouteEntry route={{ kind: "page", actorId, pathname, title, skeleton: "post", readAt, restoreUnavailable: true, body: <Deleted title={title} /> }} />
    </PaneHost></>;
  }
  const root = await render(context, screen(post));
  await settle();
  assert.deepEqual(mounted, []);
  assert.match(browser.document.querySelector('.work-tab-screen:not([hidden])')?.textContent ?? "", /접근할 수 없는 작업/u);
  await act(async () => {
    const tab = browser.document.querySelector('.work-tabs-desktop [title="질문 대화"]');
    assert.ok(tab instanceof browser.HTMLElement); tab.click();
  });
  assert.equal(routerReplacements.at(-1), question);
  await act(async () => root.render(screen(question)));
  await settle();
  assert.match(browser.document.querySelector('.work-tab-screen:not([hidden])')?.textContent ?? "", /접근할 수 없는 작업/u);
  await act(async () => root.render(screen(question, 2)));
  await settle();
  assert.deepEqual(mounted, []);
  assert.equal(browser.document.querySelector('.work-tabs-desktop [title="삭제 질문 원문"]'), null);
});

async function restoredWorkspaceFixture(context: TestContext, paths: string[], active: number, pair: [number, number] | null = null, width = 1200, recent = false) {
  const { PaneHost } = await import("@/components/app-shell/panes/PaneHost");
  const { RouteEntry } = await import("@/components/app-shell/tabs/RouteEntry");
  const { bindWorkSessionOwner, saveWorkSession, setResumeEnabled, WORK_SESSION_KEY, WORK_OWNER_KEY, WORK_RESUME_KEY, WORK_RESUME_OPT_IN } = await import("@/components/app-shell/tabs/tab-session");
  const old = browser.location.href;
  const keys = [WORK_SESSION_KEY, WORK_OWNER_KEY, WORK_RESUME_KEY, WORK_RESUME_OPT_IN];
  const values = [browser.sessionStorage, browser.localStorage].map((storage) => [storage, keys.map((key) => storage.getItem(key))] as const);
  const timing = Object.getOwnPropertyDescriptor(browser.performance, "getEntriesByType");
  const size = Object.getOwnPropertyDescriptor(browser.HTMLElement.prototype, "clientWidth");
  const resize = Object.getOwnPropertyDescriptor(globalThis, "ResizeObserver");
  const observers = new Set<() => void>();
  Object.defineProperty(browser.performance, "getEntriesByType", { configurable: true, value: () => [{ type: recent ? "navigate" : "reload" }] });
  Object.defineProperty(browser.HTMLElement.prototype, "clientWidth", { configurable: true, get: () => width });
  Object.defineProperty(globalThis, "ResizeObserver", { configurable: true, writable: true, value: class {
    constructor(private readonly notify: () => void) {}
    observe(target: HTMLElement) { if (target.matches(".app-content, .pane-breakpoint")) { observers.add(this.notify); this.notify(); } }
    disconnect() { observers.delete(this.notify); }
  } });
  context.after(() => {
    browser.history.replaceState(null, "", old);
    for (const [storage, previous] of values) for (const [index, key] of keys.entries()) {
      if (previous[index] === null) storage.removeItem(key); else storage.setItem(key, previous[index]!);
    }
    if (timing) Object.defineProperty(browser.performance, "getEntriesByType", timing); else Reflect.deleteProperty(browser.performance, "getEntriesByType");
    if (size) Object.defineProperty(browser.HTMLElement.prototype, "clientWidth", size); else Reflect.deleteProperty(browser.HTMLElement.prototype, "clientWidth");
    if (resize) Object.defineProperty(globalThis, "ResizeObserver", resize); else Reflect.deleteProperty(globalThis, "ResizeObserver");
  });
  const actorId = "review-restore-admin";
  bindWorkSessionOwner(actorId, "admin");
  if (recent) setResumeEnabled(actorId, true);
  saveWorkSession({ version: 1, actorId, role: "admin", touchedAt: Date.now(), tabs: paths.map((href) => ({ href, pinned: false })), active, pair, ratio: 50 }, actorId, recent);
  let menu: import("@/components/app-shell/tabs/WorkTabBar").WorkMenuActions | null = null;
  const setMenu = (actions: typeof menu) => { menu = actions; };
  function screen(href: string, title: string, readAt = 1, activeStudentIds?: string[], standalone = false) {
    const communityHref = "/community";
    browser.history.replaceState(null, "", href);
    const url = new URL(browser.location.href);
    return <><navigationProgress.NavigationProgress /><PaneHost className="app-content" enabled workTabsEnabled workSplitEnabled workDocumentsEnabled workMemosEnabled adminWorkspaceEnabled actorId={actorId} onWorkMenu={setMenu} pathname={url.pathname} search={url.search.slice(1)}>
      {standalone ? <><h1>{title}</h1><a href="/dashboard/admin/memos">메모 열기</a><a data-work-launch="" href="/dashboard/admin">업무함 열기</a></> : <RouteEntry route={{ kind: "page", actorId, pathname: url.pathname, search: url.searchParams.toString(), title, skeleton: "post", readAt, activeStudentIds, body: <><h1>{title}</h1><input aria-label="작업 입력" /><a href="/dashboard/admin/memos">메모 열기</a><a href={communityHref}>커뮤니티 열기</a></> }} />}
    </PaneHost></>;
  }
  return {
    screen,
    menu: () => menu,
    recent: () => JSON.parse(browser.localStorage.getItem(WORK_RESUME_KEY) ?? "null"),
    resize: async (next: number) => { width = next; await act(async () => { for (const notify of observers) notify(); }); await settle(); },
  };
}

async function chooseRestoredWork(title: string) {
  await act(async () => {
    const tab = browser.document.querySelector(`.work-tabs-desktop [data-work-select][title="${title}"]`);
    assert.ok(tab instanceof browser.HTMLElement); tab.click();
  });
  await settle();
}

for (const existingDestination of [true, false]) {
  test(`복원 redirect는 ${existingDestination ? "기존 목적지 탭" : "새 정식 목적지 탭"}을 연결하고 닫아도 화면이 남는다`, async (context) => {
    const guide = "/dashboard/guide/p1", home = "/dashboard/admin", draft = "/dashboard/admin/students/x/notes/new", student = "/dashboard/admin/students/x";
    const origin = existingDestination ? draft : student;
    const destination = existingDestination ? home : "/dashboard/admin/students/archived/x";
    const paths = existingDestination ? [home, origin, student, guide] : [origin, draft, guide];
    const fixture = await restoredWorkspaceFixture(context, paths, paths.length - 1);
    const root = await render(context, fixture.screen(guide, "가이드"));
    await chooseRestoredWork(existingDestination ? "새 노트" : "학생 상세");
    assert.equal(routerReplacements.at(-1), origin);
    // Next has already committed the redirect; a same-address replace cannot remount RouteEntry.
    const title = existingDestination ? "업무함" : "수강 종료 기록";
    await act(async () => root.render(fixture.screen(destination, title, 2, existingDestination ? [] : undefined)));
    await settle();
    assert.equal(browser.document.querySelector('.work-tab-screen:not([hidden]) h1')?.textContent, title);
    assert.equal(browser.document.querySelector(`.work-tabs-desktop [title="${existingDestination ? "새 노트" : "학생 상세"}"]`), null);
    assert.equal(browser.document.querySelectorAll(`.work-tabs-desktop [title="${title}"]`).length, 1);
    assert.ok(browser.document.querySelector('.work-tabs-desktop [title="접근할 수 없는 작업"]'), "목적지의 최신 학생 권한 정보도 적용한다");
    const before = routerReplacements.length;
    await chooseRestoredWork(title);
    assert.equal(routerReplacements.length, before, "현재 정식 목적지는 다시 조회할 필요가 없다");
    await act(async () => {
      const close = browser.document.querySelector(`.work-tabs-desktop button[aria-label="${title} 탭 닫기"]`);
      assert.ok(close instanceof browser.HTMLElement); close.click();
    });
    assert.equal(routerReplacements.at(-1), guide);
    await act(async () => root.render(fixture.screen(guide, "가이드", 3)));
    await settle();
    assert.equal(browser.document.querySelector('.work-tab-screen:not([hidden]) h1')?.textContent, "가이드");
  });
}

test("활성 학생 상세의 새로고침 redirect도 정식 보관 화면을 유지한다", async (context) => {
  const original = "/dashboard/admin/students/x", archive = "/dashboard/admin/students/archived/x", guide = "/dashboard/guide/p1";
  const fixture = await restoredWorkspaceFixture(context, [guide, original], 1);
  await render(context, fixture.screen(archive, "수강 종료 기록"));
  await settle();
  assert.equal(browser.document.querySelector('.work-tab-screen:not([hidden]) h1')?.textContent, "수강 종료 기록");
  assert.equal(browser.document.querySelector('.work-tabs-desktop [title="학생 상세"]'), null);
  assert.ok(browser.document.querySelector('.work-tabs-desktop [title="가이드"]'));
});

test("좁은 화면의 복원 작업을 편집한 뒤 폭을 넓혀도 활성 주소가 자동 왕복하지 않는다", async (context) => {
  const guide = "/dashboard/guide/p1", post = "/community/p1";
  const fixture = await restoredWorkspaceFixture(context, [guide, post], 1, [0, 1], 390);
  const root = await render(context, fixture.screen(post, "게시물"));
  await settle();
  const input = browser.document.querySelector('.work-tab-screen:not([hidden]) input');
  assert.ok(input instanceof browser.HTMLInputElement);
  await act(async () => { input.focus(); input.value = "보존할 입력"; input.dispatchEvent(new browser.Event("input", { bubbles: true })); });
  const before = routerReplacements.length;
  await fixture.resize(1200);
  assert.equal(routerReplacements.length, before);
  assert.equal(browser.document.querySelector('.work-tab-screen:not([hidden]) input'), input);
  assert.equal(input.value, "보존할 입력");
  assert.ok(browser.document.querySelector('[data-work-split]'));
  await press("다시 불러오기");
  assert.equal(routerReplacements.at(-1), guide);
  await act(async () => root.render(fixture.screen(guide, "가이드", 2)));
  await settle();
  assert.equal(browser.document.querySelectorAll('.work-tab-screen:not([hidden]) h1').length, 2);
  assert.equal(input.value, "보존할 입력");
});

test("재방문 제안을 거절하면 현재 작업을 최근 배치로 저장하고 포커스 표시를 제공한다", async (context) => {
  const fixture = await restoredWorkspaceFixture(context, ["/dashboard/guide/p1"], 0, null, 1200, true);
  await render(context, fixture.screen("/community/current", "현재 게시물"));
  await settle();
  const buttons = [...browser.document.querySelectorAll("button")].filter((button) => ["이전 작업 탭 1개 다시 열기", "지금은 열지 않기"].includes(button.textContent ?? ""));
  assert.equal(buttons.length, 2);
  assert.equal(browser.document.querySelector(".work-bar, [data-work-tabs], [data-work-mobile-trigger]"), null);
  const hasFocusStyle = buttons.every((button) => button.classList.contains("focus-visible:ring-2"));
  await press("지금은 열지 않기");
  await settle();
  assert.deepEqual(fixture.recent()?.tabs, [{ href: "/community/current", pinned: false }]);
  assert.ok(hasFocusStyle);
});

test("복원 요청이 출발 업무함으로 돌아와도 최신 명단으로 이전 작업을 정리한다", async (context) => {
  const home = "/dashboard/admin", draft = "/dashboard/admin/students/x/notes/new";
  const fixture = await restoredWorkspaceFixture(context, [draft, home], 1);
  const root = await render(context, fixture.screen(home, "업무함", 1, ["x"]));
  await chooseRestoredWork("새 노트");
  assert.equal(routerReplacements.at(-1), draft);
  await act(async () => root.render(fixture.screen(home, "업무함", 2, [])));
  await settle();
  assert.equal(browser.document.querySelector('.work-tab-screen:not([hidden]) h1')?.textContent, "업무함");
  assert.equal(browser.document.querySelector('.work-tabs-desktop [title="새 노트"]'), null);
  assert.equal(browser.document.querySelectorAll(".work-tab-screen").length, 1);
  assert.equal(browser.document.querySelector(".work-bar"), null);
});

test("일반 작업 클릭은 현재 탭을 이동하고 수정키와 +는 명시적으로 새 작업을 연다", async (context) => {
  const { PaneHost } = await import("@/components/app-shell/panes/PaneHost");
  const { RouteEntry } = await import("@/components/app-shell/tabs/RouteEntry");
  const { deferPaneNavigation } = await import("@/components/app-shell/panes/pane-navigation");
  const { PaneGuards } = await import("@/components/app-shell/panes/pane-guards");
  const { useTabLocation } = await import("@/components/app-shell/tabs/tab-location");
  const old = browser.location.href;
  context.after(() => browser.history.replaceState(null, "", old));
  const guide = "/dashboard/guide/p1", post = "/community/p1", thread = "/dashboard/qna/q1", next = "/community/p2";
  const actorId = "navigation-policy-admin";
  let dirty = false, maySave = false;
  const saves: string[] = [];
  const mounts: string[] = [];
  const names: Record<string, string> = { [guide]: "가이드", [post]: "게시물", [thread]: "질문", [next]: "둘째 글" };
  function Body({ pathname }: { pathname: string }) {
    const tabId = useTabLocation()?.tabId;
    const guards = React.useContext(PaneGuards);
    useEffect(() => { mounts.push(pathname); }, [pathname]);
    useEffect(() => tabId ? guards?.register({ side: tabId, kind: "note", label: "현재 작업 입력", blocked: () => pathname === post && dirty,
      save: async () => { saves.push(pathname); if (maySave) dirty = false; return maySave; }, mayPreserveDraft: () => true, preserveDraft: async () => { dirty = false; return true; } }) : undefined, [guards, tabId, pathname]);
    return <><h1>{names[pathname]}</h1><input aria-label="작업 내용" /><a href={guide} onClick={(event) => event.preventDefault()}>가이드 링크</a>
      <a href={post} onClick={(event) => event.preventDefault()}>글 링크</a><a href={thread} onClick={(event) => event.preventDefault()}>질문 링크</a><a href={next} onClick={(event) => event.preventDefault()}>둘째 글 링크</a></>;
  }
  const screen = (pathname: string, readAt: number) => {
    browser.history.replaceState(null, "", pathname);
    return <><navigationProgress.NavigationProgress /><PaneHost className="app-content" enabled workTabsEnabled workSplitEnabled workDocumentsEnabled workMemosEnabled adminWorkspaceEnabled actorId={actorId} pathname={pathname}>
      <RouteEntry route={{ kind: "page", actorId, pathname, title: names[pathname] ?? "목록", skeleton: "post", readAt, body: <Body pathname={pathname} /> }} />
    </PaneHost></>;
  };
  const root = await render(context, screen(guide, 1));
  const count = () => browser.document.querySelectorAll(".work-tab-screen").length;
  const active = () => browser.document.querySelector(".work-tab-screen[data-work-active]")?.getAttribute("data-work-surface");
  const click = async (href: string, options: ConstructorParameters<typeof browser.MouseEvent>[1] = {}) => {
    const link = browser.document.querySelector(`.work-tab-screen:not([hidden]) a[href="${href}"]`);
    assert.ok(link instanceof browser.HTMLAnchorElement);
    await act(async () => { link.dispatchEvent(new browser.MouseEvent("click", { bubbles: true, cancelable: true, button: 0, ...options })); });
    await settle();
  };
  const commit = async (href: string, readAt: number) => { await act(async () => root.render(screen(href, readAt))); await settle(); };
  const id = active();
  await click(post);
  await commit(post, 2);
  assert.equal(count(), 1); assert.equal(active(), id);
  assert.deepEqual(mounts, [guide, post]);
  assert.equal(browser.document.querySelector(".work-bar, [data-work-tabs], [data-work-mobile-trigger]"), null);
  await act(async () => { assert.equal(deferPaneNavigation("traverse", () => {}, undefined, guide), false); });
  await commit(guide, 3);
  assert.equal(count(), 1); assert.equal(active(), id);
  await act(async () => { assert.equal(deferPaneNavigation("traverse", () => {}, undefined, post), false); });
  await commit(post, 4);
  assert.equal(count(), 1); assert.equal(active(), id);
  // Safari without the Navigation API reports the actual destination after traversal.
  for (const [href, readAt] of [[guide, 5], [post, 6]] as const) {
    browser.history.replaceState(null, "", href);
    await act(async () => { deferPaneNavigation("popstate", () => {}); });
    await commit(href, readAt);
    assert.equal(count(), 1); assert.equal(active(), id);
    assert.equal(browser.document.querySelector(".work-bar, [data-work-tabs]"), null);
  }
  const input = browser.document.querySelector('.work-tab-screen:not([hidden]) input');
  assert.ok(input instanceof browser.HTMLInputElement); input.value = "보존할 입력";
  dirty = true;
  let traversed = false;
  await act(async () => { assert.equal(deferPaneNavigation("traverse", () => { traversed = true; }, undefined, guide), true); });
  assert.match(browser.document.querySelector('[role="dialog"]')?.textContent ?? "", /현재 작업 입력/u);
  await press("취소");
  assert.equal(traversed, false);
  assert.equal(input.value, "보존할 입력"); assert.equal(active(), id); assert.equal(count(), 1);
  await click(thread); // ordinary departure is blocked by this tab's unsaved input
  assert.match(browser.document.querySelector('[role="dialog"]')?.textContent ?? "", /현재 작업 입력/u);
  assert.match(browser.document.querySelector('[role="dialog"]')?.textContent ?? "", /보관할 수 있으면 이동하고/u);
  assert.ok(Array.from(browser.document.querySelectorAll("button")).some((button) => button.textContent?.trim() === "이 기기에 남기고 이동"));
  await press("취소");
  assert.equal(input.value, "보존할 입력"); assert.equal(count(), 1);
  const before = routerReplacements.length;
  await click(thread, { metaKey: true });
  assert.ok(browser.document.querySelector(".work-bar"));
  assert.equal((browser.document.querySelector('button[aria-label="탭 안 뒤로"]') as unknown as HTMLButtonElement).disabled, false);
  assert.equal((browser.document.querySelector('button[aria-label="탭 안 앞으로"]') as unknown as HTMLButtonElement).disabled, true);
  assert.equal(count(), 2); assert.equal(active(), id); assert.equal(routerReplacements.length, before);
  assert.equal(browser.document.querySelector('.work-tab-screen[aria-label="질문"] h1'), null);
  assert.equal(input.value, "보존할 입력");
  await click(next, { ctrlKey: true, shiftKey: true });
  assert.equal(routerPushes.at(-1), next);
  await commit(next, 7);
  assert.equal(count(), 3); assert.notEqual(active(), id);
  await click(post); // an already open resource selects its original tab without losing input
  assert.equal(routerReplacements.at(-1), post);
  await commit(post, 8);
  assert.equal(active(), id); assert.equal(count(), 3);
  assert.equal(browser.document.querySelector('.work-tab-screen:not([hidden]) input'), input);
  assert.equal(input.value, "보존할 입력");
  await click(guide, { button: 1 });
  await click(guide, { shiftKey: true });
  assert.equal(count(), 3);
  maySave = true;
  await click(guide);
  await press("저장하고 이동");
  await commit(guide, 9);
  assert.equal(active(), id); assert.equal(count(), 3); assert.ok(saves.length >= 2);
  await press("새 작업 탭");
  await press("커뮤니티 열기");
  assert.equal(routerPushes.at(-1), "/community");
  await commit("/community", 10);
  assert.equal(count(), 4);
});

test("분할 비활성 칸의 일반 링크는 그 탭만 교체하고 미지원 수정키는 가로채지 않는다", async (context) => {
  const guide = "/dashboard/guide/p1", post = "/community/p1", thread = "/dashboard/qna/q1";
  const fixture = await restoredWorkspaceFixture(context, [guide, post], 1, [0, 1], 1200);
  const root = await render(context, fixture.screen(post, "게시물"));
  await act(async () => root.render(fixture.screen(guide, "가이드", 2))); await settle();
  await act(async () => root.render(fixture.screen(post, "게시물", 3))); await settle();
  const source = browser.document.querySelector('.work-tab-screen[aria-label="가이드"]');
  const destination = browser.document.querySelector('.work-tab-screen[aria-label="게시물"]');
  assert.ok(source instanceof browser.HTMLElement && destination instanceof browser.HTMLElement);
  const sourceId = source.dataset.workSurface;
  const targetId = destination.dataset.workSurface;
  const input = destination.querySelector("input");
  assert.ok(input instanceof browser.HTMLInputElement); input.value = "다른 칸 보존";
  const unsupported = browser.document.createElement("a"); unsupported.href = "/account/password"; unsupported.textContent = "비밀번호 변경";
  source.append(unsupported);
  const down = new browser.MouseEvent("mousedown", { bubbles: true, cancelable: true, ctrlKey: true });
  unsupported.dispatchEvent(down);
  assert.equal(down.defaultPrevented, false);
  const modifier = new browser.MouseEvent("click", { bubbles: true, cancelable: true, ctrlKey: true });
  await act(async () => unsupported.dispatchEvent(modifier));
  assert.equal(modifier.defaultPrevented, false);
  assert.equal(browser.document.querySelectorAll('.work-tabs-desktop [data-work-select]').length, 2);
  const link = browser.document.createElement("a"); link.href = thread; link.textContent = "질문 열기";
  link.addEventListener("click", (event) => event.preventDefault()); source.append(link);
  await act(async () => link.click());
  await act(async () => root.render(fixture.screen(thread, "질문", 4))); await settle();
  const replaced = browser.document.querySelector('.work-tab-screen[aria-label="질문"]');
  assert.ok(replaced instanceof browser.HTMLElement); assert.equal(replaced.dataset.workSurface, sourceId);
  assert.equal(destination.dataset.workSurface, targetId); assert.equal(input.value, "다른 칸 보존");
  assert.equal(browser.document.querySelectorAll('.work-tabs-desktop [data-work-select]').length, 2);
  assert.equal(browser.document.querySelectorAll('.work-tab-screen:not([hidden]) h1').length, 2);
});

for (const terminal of ["404", "error", "return"] as const) {
  test(`일반 이동 ${terminal} 복귀 뒤 옆에 열기는 원래 작업의 새 입력과 분할을 보존한다`, async (context) => {
    const { PaneHost } = await import("@/components/app-shell/panes/PaneHost");
    const { RouteEntry, WorkRouteUnavailable, WorkRouteError } = await import("@/components/app-shell/tabs/RouteEntry");
    const { PaneGuards } = await import("@/components/app-shell/panes/pane-guards");
    const { usePaneControls } = await import("@/components/app-shell/panes/pane-controls");
    const { useTabLocation } = await import("@/components/app-shell/tabs/tab-location");
    const { guardAppNavigation } = await import("@/components/app-shell/panes/pane-navigation");
    const note = "/dashboard/notes/source", missing = "/dashboard/notes/missing", guide = "/dashboard/guide/p1";
    await restoredWorkspaceFixture(context, [note], 0);
    const actorId = "review-restore-admin";
    let dirty = false, saves = 0;
    function Body({ pathname }: { pathname: string }) {
      const tabId = useTabLocation()?.tabId;
      const guards = React.useContext(PaneGuards);
      const controls = usePaneControls();
      useEffect(() => tabId ? guards?.register({ side: tabId, kind: "note", label: "원본 입력", blocked: () => pathname === note && dirty,
        save: async () => { saves++; return false; } }) : undefined, [guards, pathname, tabId]);
      return <><h1>{pathname === note ? "원본 노트" : "가이드"}</h1><input aria-label="원본 입력" />
        {pathname === note ? <button onClick={() => controls?.openWorkBeside?.(guide, tabId)}>가이드 옆에 열기</button> : null}</>;
    }
    const screen = (pathname: string, readAt: number) => {
      browser.history.replaceState(null, "", pathname);
      return <><navigationProgress.NavigationProgress /><PaneHost className="app-content" enabled workTabsEnabled workSplitEnabled workDocumentsEnabled workMemosEnabled adminWorkspaceEnabled actorId={actorId} pathname={pathname}>
        {pathname === missing ? <>{terminal === "404" ? <WorkRouteUnavailable /> : <WorkRouteError />}<h1>화면 없음</h1></> :
          <RouteEntry route={{ kind: "page", actorId, pathname, title: pathname === note ? "원본 노트" : "가이드", skeleton: "post", readAt, body: <Body pathname={pathname} /> }} />}
      </PaneHost></>;
    };
    const root = await render(context, screen(note, 1));
    const input = browser.document.querySelector('.work-tab-screen:not([hidden]) input');
    assert.ok(input instanceof browser.HTMLInputElement);
    const sourceId = browser.document.querySelector('.work-tab-screen[data-work-active]')?.getAttribute('data-work-surface');
    await act(async () => guardAppNavigation(missing, () => {}));
    if (terminal !== "return") { await act(async () => root.render(screen(missing, 2))); await settle(); }
    await act(async () => root.render(screen(note, 3))); await settle();
    assert.equal(browser.document.querySelector('.work-tab-screen:not([hidden]) input'), input);
    dirty = true; input.value = "복귀 후 미전송 입력";
    await press("가이드 옆에 열기");
    assert.equal(routerPushes.at(-1), guide);
    await act(async () => root.render(screen(guide, 4))); await settle();
    assert.equal(browser.document.querySelectorAll('.work-tabs-desktop [data-work-select]').length, 2);
    assert.ok(browser.document.querySelector('[data-work-split]'));
    assert.equal(browser.document.querySelector(`.work-tab-screen[data-work-surface="${sourceId}"] input`), input);
    assert.equal(input.value, "복귀 후 미전송 입력");
    assert.equal(input.closest("[hidden]"), null);
    assert.equal(saves, 0);
  });
}

test("문서 작업 스위치 0인 분할에서 일반 노트 링크는 두 문서 칸을 만들지 않는다", async (context) => {
  const { PaneHost } = await import("@/components/app-shell/panes/PaneHost");
  const { RouteEntry } = await import("@/components/app-shell/tabs/RouteEntry");
  const { usePaneControls } = await import("@/components/app-shell/panes/pane-controls");
  function GuideOpen() { const controls = usePaneControls(); return <button onClick={() => controls?.openWorkBeside?.(note)}>첫 노트 옆에 열기</button>; }
  const guide = "/dashboard/guide/p1", note = "/dashboard/notes/n1", next = "/dashboard/notes/n2";
  const old = browser.location.href;
  const size = Object.getOwnPropertyDescriptor(browser.HTMLElement.prototype, "clientWidth");
  const resize = Object.getOwnPropertyDescriptor(globalThis, "ResizeObserver");
  Object.defineProperty(browser.HTMLElement.prototype, "clientWidth", { configurable: true, get: () => 1200 });
  Object.defineProperty(globalThis, "ResizeObserver", { configurable: true, writable: true, value: class {
    constructor(private readonly notify: () => void) {}
    observe(target: HTMLElement) { if (target.matches(".app-content, .pane-breakpoint")) this.notify(); }
    disconnect() {}
  } });
  context.after(() => {
    browser.history.replaceState(null, "", old);
    if (size) Object.defineProperty(browser.HTMLElement.prototype, "clientWidth", size); else Reflect.deleteProperty(browser.HTMLElement.prototype, "clientWidth");
    if (resize) Object.defineProperty(globalThis, "ResizeObserver", resize); else Reflect.deleteProperty(globalThis, "ResizeObserver");
  });
  const actorId = "review-rollback-admin";
  const screen = (pathname: string, readAt: number) => {
    browser.history.replaceState(null, "", pathname);
    const title = pathname === guide ? "가이드" : pathname === note ? "첫 노트" : "둘째 노트";
    return <><navigationProgress.NavigationProgress /><PaneHost className="app-content" enabled workTabsEnabled workSplitEnabled noteEditingEnabled workDocumentsEnabled={false} actorId={actorId} pathname={pathname}>
      <RouteEntry route={{ kind: "page", actorId, pathname, title, skeleton: "post", readAt, body: <><h1>{title}</h1><input aria-label={title} />{pathname === guide ? <GuideOpen /> : null}</> }} />
    </PaneHost></>;
  };
  const root = await render(context, screen(guide, 1));
  await settle();
  await press("첫 노트 옆에 열기");
  assert.equal(routerPushes.at(-1), note);
  await act(async () => root.render(screen(note, 2))); await settle();
  assert.ok(browser.document.querySelector('[data-work-split]'));
  const source = browser.document.querySelector('.work-tab-screen[aria-label="가이드"]');
  assert.ok(source instanceof browser.HTMLElement);
  const before = source.dataset.workSurface;
  const link = browser.document.createElement("a"); link.href = next;
  link.addEventListener("click", (event) => event.preventDefault()); source.append(link);
  await act(async () => link.click());
  await act(async () => root.render(screen(next, 4))); await settle();
  assert.equal(Boolean(browser.document.querySelector('[data-work-split]')), false);
  assert.equal(browser.document.querySelectorAll('.work-tab-screen:not([hidden]) h1').length, 1);
  assert.equal(browser.document.querySelector('.work-tab-screen:not([hidden]) h1')?.textContent, "둘째 노트");
  assert.equal(browser.document.querySelector('.work-tab-screen[data-work-active]')?.getAttribute('data-work-surface'), before);
  assert.ok(browser.document.querySelector('.work-tab-screen[hidden][aria-label="첫 노트"]'));
});

test("탭 없는 업무함도 서버 작업 화면의 주소와 일정 이동을 유지한다", async (context) => {
  const { StandaloneWorkHomeContext } = await import("@/components/app-shell/tabs/RouteEntry");
  const old = browser.location.href;
  context.after(() => browser.history.replaceState(null, "", old));
  browser.history.replaceState(null, "", "/dashboard/admin");
  await render(context, <><navigationProgress.NavigationProgress /><StandaloneWorkHomeContext.Provider value={true}>
    <AdminPortalClient
      initialLocation={resolvePortalLocation("admin", {})}
      adminId="admin" qnaThreads={[]} pendingAssignments={[]} referenceTime={new Date()}
      students={[{ id: "student", email: "student@example.test", displayName: "학생", createdAt: null, currentModule: null, nextLessonDate: null, pendingFeedbackCount: 0, openQnaCount: 0 }]}
    />
  </StandaloneWorkHomeContext.Provider></>);
  await settle();
  assert.equal(browser.location.pathname + browser.location.search, "/dashboard/admin");
  assert.ok(button("외부 구독 일정 불러오기"));
  assert.ok(lastWorkQueueProps?.onOpenSchedule);
  await act(async () => lastWorkQueueProps?.onOpenSchedule?.());
  assert.equal(routerPushes.at(-1), "/dashboard/admin?section=schedule");
});

test("한 작업의 선택기·고정·닫기는 기존 계정 메뉴에서 접근하고 작업 막대는 숨긴다", async (context) => {
  const { RouteEntry } = await import("@/components/app-shell/tabs/RouteEntry");
  const old = browser.location.href;
  const channel = Object.getOwnPropertyDescriptor(globalThis, "BroadcastChannel");
  // Like the theme-menu harness, model a browser without cross-tab theme
  // broadcasting so Node does not retain the module's page-lifetime channel.
  Object.defineProperty(globalThis, "BroadcastChannel", { configurable: true, writable: true, value: undefined });
  context.after(() => {
    browser.history.replaceState(null, "", old);
    if (channel) Object.defineProperty(globalThis, "BroadcastChannel", channel);
    else Reflect.deleteProperty(globalThis, "BroadcastChannel");
  });
  const pathname = "/community/one-work", actorId = "single-menu-admin";
  browser.history.replaceState(null, "", pathname);
  const screen = (path: string, title: string) => <><navigationProgress.NavigationProgress />
    <AppSidebar role="admin" displayName="관리자" ownerId={actorId} canDeleteAccount={false} pendingPage={null}
      workTabsEnabled workDocumentsEnabled workMemosEnabled workSplitEnabled adminWorkspaceEnabled>
      <RouteEntry route={{ kind: "page", pathname: path, actorId, title, skeleton: "post", readAt: 1, body: <h1>{title}</h1> }} />
    </AppSidebar></>;
  const root = await render(context, screen(pathname, "게시물"));
  const openAccount = async () => {
    const trigger = browser.document.querySelector('aside button[aria-label="계정 메뉴"]');
    assert.ok(trigger instanceof browser.HTMLElement);
    await act(async () => {
      trigger.focus();
      trigger.dispatchEvent(new browser.KeyboardEvent("keydown", { key: "ArrowDown", bubbles: true }));
    });
    await settle();
  };
  const choose = async (title: string) => {
    const item = [...browser.document.querySelectorAll('[role="menuitem"]')].find(node => node.textContent?.trim() === title);
    assert.ok(item instanceof browser.HTMLElement, title);
    await act(async () => item.click());
    await settle();
  };
  assert.equal(browser.document.querySelector(".work-bar, [data-work-tabs], [data-work-mobile-trigger]"), null);
  await openAccount();
  await choose("새 작업 탭");
  assert.ok(browser.document.querySelector(".work-picker"));
  await press("작업 선택 닫기");
  await openAccount();
  await choose("현재 작업 고정");
  await openAccount();
  assert.ok([...browser.document.querySelectorAll('[role="menuitem"]')].some(node => node.textContent?.trim() === "고정 해제 후 작업 닫기"));
  await choose("고정 해제 후 작업 닫기");
  assert.equal(routerReplacements.at(-1), "/dashboard/admin");
  browser.history.replaceState(null, "", "/dashboard/admin");
  await act(async () => root.render(screen("/dashboard/admin", "업무함"))); await settle();
  assert.equal(browser.document.querySelector(".work-tab-screen"), null);
  assert.equal(browser.document.querySelector(".work-bar, [data-work-tabs], [data-work-mobile-trigger]"), null);
});

test("빈 작업은 막대와 모바일 키 및 sticky 오프셋 없이 복원·새 열기·마지막 닫기를 처리한다", async (context) => {
  const home = "/dashboard/admin", memo = "/dashboard/admin/memos", unsupported = "/dashboard/settings";
  const fixture = await restoredWorkspaceFixture(context, [memo], 0, null, 1200, true);
  const assertHidden = () => {
    assert.equal(browser.document.querySelector(".work-bar, [data-work-mobile-trigger], [data-work-tabs]"), null);
    assert.equal(browser.document.querySelector('button[aria-label="새 작업 탭"], button[aria-label="전체 작업"]'), null);
    assert.equal(browser.document.querySelector("[data-work-split]"), null);
  };
  const first = renderToString(fixture.screen(unsupported, "설정", 1, undefined, true));
  assert.doesNotMatch(first, /data-work-tab-bar|data-work-mobile-trigger|data-work-tabs=/u);
  const root = await render(context, fixture.screen(unsupported, "설정", 1, undefined, true));
  await settle();
  assertHidden();
  assert.match(browser.document.body.textContent ?? "", /이전 작업 탭 1개 다시 열기/u);
  await press("지금은 열지 않기");
  assertHidden();
  await act(async () => {
    const link = browser.document.querySelector('a[href="/dashboard/admin/memos"]');
    assert.ok(link instanceof browser.HTMLAnchorElement);
    link.dispatchEvent(new browser.MouseEvent("click", { bubbles: true, cancelable: true, button: 0, metaKey: true }));
  });
  await settle();
  assert.equal(browser.document.querySelectorAll(".work-tab-screen").length, 1);
  assertHidden();
  await act(async () => fixture.menu()?.open());
  await press("메모판");
  await act(async () => root.render(fixture.screen(memo, "메모", 2))); await settle();
  assert.ok(browser.document.querySelector('.work-tab-screen:not([hidden])[aria-label="메모"]'));
  const input = browser.document.querySelector('.work-tab-screen:not([hidden]) input');
  assert.ok(input instanceof browser.HTMLInputElement);
  input.focus();
  input.value = "입력 보존";
  await act(async () => {
    const link = browser.document.querySelector('.work-tab-screen:not([hidden]) a[href="/community"]');
    assert.ok(link instanceof browser.HTMLAnchorElement);
    const down = new browser.MouseEvent("mousedown", { bubbles: true, cancelable: true, button: 0, metaKey: true });
    link.dispatchEvent(down);
    assert.equal(down.defaultPrevented, true);
    link.dispatchEvent(new browser.MouseEvent("click", { bubbles: true, cancelable: true, button: 0, metaKey: true }));
  });
  await settle();
  assert.equal(browser.document.querySelectorAll(".work-tabs-desktop [data-work-select]").length, 2);
  assert.ok(browser.document.querySelector("[data-work-tabs]"));
  assert.ok(browser.document.querySelector("[data-work-mobile-trigger]"));
  assert.equal(browser.document.activeElement, input);
  await act(async () => {
    const close = browser.document.querySelector('.work-bar button[aria-label="커뮤니티 탭 닫기"]');
    assert.ok(close instanceof browser.HTMLElement); close.focus(); close.click();
  });
  await settle();
  assertHidden();
  assert.equal(browser.document.querySelector('.work-tab-screen:not([hidden]) input'), input);
  assert.equal(input.value, "입력 보존");
  assert.equal(browser.document.activeElement, input.closest(".work-tab-screen"));
  assert.equal(fixture.menu()?.single?.title, "메모");
  await act(async () => fixture.menu()?.single?.close()); await settle();
  assertHidden();
  assert.equal(routerReplacements.at(-1), home);
  await act(async () => root.render(fixture.screen(home, "업무함", 3))); await settle();
  assertHidden();
  assert.equal(browser.document.querySelector(".work-tab-route:not([hidden]) h1")?.textContent, "업무함");
  await act(async () => {
    const link = browser.document.querySelector('.work-tab-route:not([hidden]) a[href="/dashboard/admin/memos"]');
    assert.ok(link instanceof browser.HTMLAnchorElement);
    link.dispatchEvent(new browser.MouseEvent("click", { bubbles: true, cancelable: true, button: 0, metaKey: true, shiftKey: true }));
  });
  await settle();
  await act(async () => root.render(fixture.screen(memo, "메모", 4))); await settle();
  assert.equal(browser.document.querySelectorAll(".work-tab-screen").length, 1);
  assertHidden();
  await act(async () => root.render(fixture.screen(home, "업무함", 5))); await settle();
  await press("메모 탭 닫기");
  assertHidden();
  await act(async () => fixture.menu()?.single?.close()); await settle();
  assertHidden();
  assert.equal(browser.document.querySelector(".work-tab-route:not([hidden]) h1")?.textContent, "업무함");

  // A background launch from the plain inbox also registers that current
  // screen again, even when the last closed tab was the inbox itself.
  await act(async () => {
    const link = browser.document.querySelector('.work-tab-route:not([hidden]) a[href="/dashboard/admin/memos"]');
    assert.ok(link instanceof browser.HTMLAnchorElement);
    link.dispatchEvent(new browser.MouseEvent("click", { bubbles: true, cancelable: true, button: 0, metaKey: true }));
  });
  await settle();
  assert.equal(browser.document.querySelectorAll(".work-tabs-desktop [data-work-select]").length, 2);
  assert.ok(browser.document.querySelector('.work-tab-screen:not([hidden])[aria-label="업무함"]'));
  await press("메모판 탭 닫기");
  assertHidden();
  await act(async () => fixture.menu()?.single?.close()); await settle();
  assertHidden();

  // A background launch outside tab-supported routes must retire the plain
  // inbox presentation even before the new descriptor has fetched its body.
  await act(async () => root.render(fixture.screen(unsupported, "설정", 6, undefined, true))); await settle();
  assertHidden();
  await act(async () => {
    const link = browser.document.querySelector('a[href="/dashboard/admin/memos"]');
    assert.ok(link instanceof browser.HTMLAnchorElement);
    link.dispatchEvent(new browser.MouseEvent("click", { bubbles: true, cancelable: true, button: 0, metaKey: true }));
  });
  await settle();
  assert.equal(browser.document.querySelectorAll(".work-tab-screen").length, 1);
  assertHidden();
  await act(async () => {
    const link = browser.document.querySelector('a[data-work-launch][href="/dashboard/admin"]');
    assert.ok(link instanceof browser.HTMLAnchorElement);
    link.dispatchEvent(new browser.MouseEvent("click", { bubbles: true, cancelable: true, button: 0 }));
  });
  await act(async () => root.render(fixture.screen(home, "업무함", 7))); await settle();
  assert.equal(browser.document.querySelectorAll(".work-tabs-desktop [data-work-select]").length, 2);
  assert.ok(browser.document.querySelector('.work-tab-screen:not([hidden])[aria-label="업무함"]'));
  assert.equal(browser.document.querySelector(".work-tab-route:not([hidden])"), null);
});

test("작업 탭 포인터 끌기는 5px에서 시작하고 칸 배치·교체·해제·취소 중 입력과 탭을 보존한다", async (context) => {
  const { installWorkDragGeometry, workPointer } = await import("./work-tab-drag-fixture");
  const guide = "/dashboard/guide/p1", post = "/community/p1", note = "/dashboard/notes/n1";
  const fixture = await restoredWorkspaceFixture(context, [guide, post, note], 2);
  context.after(installWorkDragGeometry(browser));
  const root = await render(context, fixture.screen(note, "노트"));
  await act(async () => root.render(fixture.screen(guide, "가이드", 2))); await settle();
  await act(async () => root.render(fixture.screen(post, "게시물", 3))); await settle();
  await act(async () => root.render(fixture.screen(note, "노트", 4))); await settle();
  const tab = (title: string) => {
    const el = browser.document.querySelector(`.work-tabs-desktop [data-work-select][title="${title}"]`);
    assert.ok(el instanceof browser.HTMLElement, title);
    return el;
  };
  const body = (title: string) => {
    const el = browser.document.querySelector(`.work-tab-screen[aria-label="${title}"]`);
    assert.ok(el instanceof browser.HTMLElement, title);
    return el;
  };
  const noteBody = body("노트"), guideBody = body("가이드"), postBody = body("게시물");
  const input = noteBody.querySelector("input");
  assert.ok(input instanceof browser.HTMLInputElement);
  input.value = "지키는 한글 입력";
  input.focus();
  const begin = async (element: InstanceType<typeof browser.HTMLElement>) => {
    const rect = element.getBoundingClientRect();
    const x = rect.left + 10, y = rect.top + 10;
    await act(async () => workPointer(browser, element, "pointerdown", x, y));
    await act(async () => workPointer(browser, browser, "pointermove", x + 3, y));
    assert.equal(Boolean(browser.document.querySelector("[data-work-drag-ghost]")), false);
    await act(async () => workPointer(browser, browser, "pointermove", x + 5, y));
    assert.ok(browser.document.querySelector("[data-work-drag-ghost]"));
  };
  const hover = async (x: number, y: number) => act(async () => workPointer(browser, browser, "pointermove", x, y));
  const drop = async (x: number, y: number) => act(async () => workPointer(browser, browser, "pointerup", x, y));
  const visiblePair = () => Array.from(browser.document.querySelectorAll(".work-tab-screen:not([hidden])")).map((el) => [el.getAttribute("aria-label"), el.getAttribute("data-work-position")] as const);
  const count = () => browser.document.querySelectorAll(".work-tabs-desktop [data-work-select]").length;
  const before = routerReplacements.length;

  await begin(tab("가이드"));
  await hover(240, 500);
  assert.equal(browser.document.querySelector("[data-work-drop-preview]")?.getAttribute("data-work-drop-preview"), "left");
  assert.equal(browser.document.activeElement, input);
  assert.equal(input.value, "지키는 한글 입력");
  assert.equal(Boolean(browser.document.querySelector("[data-work-split]")), false);
  const click = new browser.MouseEvent("click", { bubbles: true, cancelable: true, detail: 1 });
  await act(async () => {
    workPointer(browser, browser, "pointerup", 240, 500);
    // The browser dispatches its release click before the next animation frame.
    tab("가이드").dispatchEvent(click);
  });
  assert.equal(click.defaultPrevented, true, "끌기 뒤 생성된 클릭은 탭을 다시 선택하지 않는다");
  assert.equal(Boolean(browser.document.querySelector("[data-work-drag-ghost]")), false);
  assert.equal(body("가이드"), guideBody);
  assert.equal(body("노트"), noteBody);
  assert.deepEqual(new Map(visiblePair()), new Map([["가이드", "left"], ["노트", "right"]]));
  assert.equal(routerReplacements.length, before);

  await begin(tab("게시물"));
  await hover(240, 500); await drop(240, 500);
  assert.deepEqual(new Map(visiblePair()), new Map([["게시물", "left"], ["노트", "right"]]));
  assert.ok(guideBody.hidden);
  assert.equal(body("게시물"), postBody);
  assert.equal(count(), 3);
  const orderBefore = Array.from(browser.document.querySelectorAll(".work-tabs-desktop [data-work-select]")).map((el) => el.getAttribute("title"));
  await begin(tab("가이드"));
  const to = tab("노트").getBoundingClientRect();
  await hover(to.left + 10, 20);
  assert.equal(browser.document.querySelector("[data-work-drop-preview]")?.getAttribute("data-work-drop-preview"), "order");
  await drop(to.left + 10, 20);
  const orderAfter = Array.from(browser.document.querySelectorAll(".work-tabs-desktop [data-work-select]")).map((el) => el.getAttribute("title"));
  assert.notDeepEqual(orderAfter, orderBefore);
  assert.deepEqual(new Map(visiblePair()), new Map([["게시물", "left"], ["노트", "right"]]));

  assert.equal(browser.document.querySelector(".work-pane-heading, [data-work-drag-origin=pane]"), null);
  assert.equal(noteBody.getAttribute("data-work-active"), "");
  await begin(tab("가이드"));
  await hover(1000, 20);
  assert.equal(browser.document.querySelector("[data-work-drop-preview]"), null);
  await drop(1000, 20);
  assert.deepEqual(new Map(visiblePair()), new Map([["게시물", "left"], ["노트", "right"]]));
  assert.equal(routerReplacements.length, before);
  for (const x of [90, 1350, 40]) {
    await begin(tab("노트"));
    await hover(x, 20);
    assert.equal(browser.document.querySelector("[data-work-drop-preview]"), null);
    await drop(x, 20);
    assert.deepEqual(new Map(visiblePair()), new Map([["게시물", "left"], ["노트", "right"]]));
    assert.equal(routerReplacements.length, before);
  }
  await begin(tab("노트"));
  await hover(1000, 20);
  const preview = browser.document.querySelector('[data-work-drop-preview="bar"]');
  assert.equal(preview?.textContent, "한 화면으로");
  assert.ok(preview instanceof browser.HTMLElement);
  assert.equal(preview.style.left, "692px");
  assert.equal(preview.style.width, "616px");
  await drop(1000, 20);
  assert.equal(routerReplacements.at(-1), post);
  await act(async () => root.render(fixture.screen(post, "게시물", 5))); await settle();
  assert.equal(Boolean(browser.document.querySelector("[data-work-split]")), false);
  assert.ok(noteBody.hidden);
  assert.equal(noteBody.querySelector("input"), input);
  assert.equal(count(), 3);

  const afterDetach = routerReplacements.length;
  await begin(tab("노트")); await hover(1000, 20);
  assert.equal(browser.document.querySelector("[data-work-drop-preview]"), null);
  await drop(1000, 20);
  assert.equal(routerReplacements.length, afterDetach);
  assert.equal(Boolean(browser.document.querySelector("[data-work-split]")), false);
  assert.equal(count(), 3);
  assert.equal(body("노트"), noteBody);

  await begin(tab("노트")); await hover(740, 500);
  assert.equal(browser.document.querySelector("[data-work-drop-preview]")?.getAttribute("data-work-drop-preview"), "center");
  await drop(740, 500);
  assert.equal(routerReplacements.at(-1), note);
  await act(async () => root.render(fixture.screen(note, "노트", 6))); await settle();
  assert.equal(body("노트"), noteBody);
  assert.equal(input.value, "지키는 한글 입력");

  await begin(tab("가이드")); await hover(1100, 500);
  await act(async () => browser.dispatchEvent(new browser.KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true })));
  assert.equal(Boolean(browser.document.querySelector("[data-work-drag-ghost]")), false);
  await drop(1100, 500);
  assert.equal(Boolean(browser.document.querySelector("[data-work-split]")), false);
  await begin(tab("가이드")); await hover(-2, 500);
  assert.equal(Boolean(browser.document.querySelector("[data-work-drag-ghost]")), false);
  await drop(1100, 500);
  assert.equal(Boolean(browser.document.querySelector("[data-work-split]")), false);

  await fixture.resize(960);
  await begin(tab("가이드")); await hover(1000, 500);
  assert.equal(Boolean(browser.document.querySelector("[data-work-drop-preview]")), false);
  await drop(1000, 500);
  assert.equal(Boolean(browser.document.querySelector("[data-work-split]")), false);
  await act(async () => workPointer(browser, tab("가이드"), "pointerdown", 160, 20, "touch"));
  await act(async () => workPointer(browser, browser, "pointermove", 240, 400, "touch"));
  assert.equal(Boolean(browser.document.querySelector("[data-work-drag-ghost]")), false);
  assert.equal(input.value, "지키는 한글 입력");
});

test("끌기 미리보기는 가능 영역만 표시하고 취소·제거 후 다음 클릭을 가로채지 않는다", async (context) => {
  const { WorkTabDrag } = await import("@/components/app-shell/tabs/WorkTabDrag");
  const { registerTab, workDropLayout, workDropReason } = await import("@/components/app-shell/tabs/tab-state");
  type Tabs<T> = import("@/components/app-shell/tabs/tab-state").Tabs<T>;
  const { installWorkDragGeometry, workPointer } = await import("./work-tab-drag-fixture");
  context.after(installWorkDragGeometry(browser));
  const single = registerTab<number>({ tabs: [], active: null, visit: 0 },
    { id: "work-1", resource: "note:a", href: "/dashboard/notes/a", title: "노트 A", entry: 1 });
  const two = registerTab(single, { id: "work-2", resource: "note:b", href: "/dashboard/notes/b", title: "노트 B", entry: 2 });
  const drops: string[] = [];
  let clicks = 0;
  const screen = (state: Tabs<number>, documents: boolean) => <div className="app-content">
    <div className="work-bar" data-work-tab-bar="drag-check">
      <nav className="work-tabs-desktop">{state.tabs.map((tab) => <div key={tab.id} data-work-tab-item={tab.id}>
        <button type="button" data-work-drag-owner="drag-check" data-work-drag-tab={tab.id} data-work-drag-origin="bar">{tab.title}</button>
      </div>)}</nav>
    </div>
    <div className="pane-primary"><div data-work-drop-body="drag-check"><button type="button" onClick={() => { clicks++; }}>다음 작업</button></div></div>
    <WorkTabDrag owner="drag-check" tabs={state.tabs} canSplit
      canDrop={(id, zone) => Boolean(workDropLayout(state, null, id, zone, documents))}
      dropReason={(id, zone) => workDropReason(state, null, id, zone, documents)}
      drop={(id, zone) => drops.push(`${id}:${zone}`)} move={() => {}} />
  </div>;
  const root = await render(context, screen(single, true));
  const begin = async (id = "work-1") => {
    const source = browser.document.querySelector(`[data-work-drag-tab="${id}"]`);
    assert.ok(source instanceof browser.HTMLElement);
    const rect = source.getBoundingClientRect();
    await act(async () => workPointer(browser, source, "pointerdown", rect.left + 8, rect.top + 8));
    await act(async () => workPointer(browser, browser, "pointermove", 740, 500));
    assert.ok(browser.document.querySelector("[data-work-drag-ghost]"));
  };
  const syntheticClick = async () => {
    const button = Array.from(browser.document.querySelectorAll("button")).find((el) => el.textContent === "다음 작업");
    assert.ok(button);
    const event = new browser.MouseEvent("click", { bubbles: true, cancelable: true, detail: 1 });
    await act(async () => button.dispatchEvent(event));
    return event.defaultPrevented;
  };
  const zones = () => Array.from(browser.document.querySelectorAll("[data-work-drop-zone]")).map((zone) => zone.getAttribute("data-work-drop-zone"));
  await begin();
  assert.deepEqual(zones(), []);
  assert.equal(Boolean(browser.document.querySelector("[data-work-drop-preview]")), false);
  assert.match(browser.document.querySelector("[data-work-drop-reason]")?.textContent ?? "", /다른 작업 탭/u);
  await act(async () => browser.dispatchEvent(new browser.KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true })));
  assert.equal(Boolean(browser.document.querySelector("[data-work-drag-ghost]")), false);
  assert.equal(await syntheticClick(), false);
  assert.equal(clicks, 1);
  await act(async () => workPointer(browser, browser, "pointerup", 740, 500));
  await act(async () => { await new Promise<void>((resolve) => browser.requestAnimationFrame(() => resolve())); });
  assert.equal(await syntheticClick(), false);
  assert.equal(clicks, 2);

  await act(async () => root.render(screen(two, false))); await settle();
  await begin();
  assert.deepEqual(zones(), ["center"]);
  assert.equal(browser.document.querySelector("[data-work-drop-preview]")?.getAttribute("data-work-drop-preview"), "center");
  await act(async () => workPointer(browser, browser, "pointermove", 240, 500));
  assert.deepEqual(zones(), ["center"]);
  assert.equal(Boolean(browser.document.querySelector("[data-work-drop-preview]")), false);
  assert.match(browser.document.querySelector("[data-work-drop-reason]")?.textContent ?? "", /두 노트/u);
  await act(async () => workPointer(browser, browser, "pointerup", 240, 500));
  assert.deepEqual(drops, []);

  await begin();
  await act(async () => workPointer(browser, browser, "pointercancel", 740, 500));
  assert.equal(await syntheticClick(), false);
  assert.equal(clicks, 3);
  await begin();
  await act(async () => browser.dispatchEvent(new browser.Event("blur")));
  assert.equal(await syntheticClick(), false);
  assert.equal(clicks, 4);

  await begin();
  const remaining = { ...two, tabs: two.tabs.filter((tab) => tab.id !== "work-1") };
  await act(async () => root.render(screen(remaining, false)));
  assert.equal(Boolean(browser.document.querySelector("[data-work-drag-ghost]")), false);
  assert.deepEqual(zones(), []);
  assert.equal(await syntheticClick(), false);
  assert.equal(clicks, 5);
  await act(async () => workPointer(browser, browser, "pointerup", 740, 500));
  assert.deepEqual(drops, []);
});
