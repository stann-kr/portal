import { Suspense, type ReactNode } from "react";
import { redirectPage } from "@/components/student-view/redirect-page";
import { cookies, headers } from "next/headers";
import { LOADING_ROLE_HEADER } from "@/lib/loading-role";
import { readStudentViewSignal } from "@/lib/student-view";
import { LoadingRoleProvider } from "./LoadingRole";
import { SectionRouteSkeleton } from "@/components/ui/section-route-skeleton";
import { LocalDraftAccountBoundary } from "@/components/auth/LocalDraftAccountBoundary";
import { LiveAnnouncer } from "@/components/ui/live-announcer";
import { createDb, createDbContext } from "@/db/client";
import { isAccountDeletionEnabled } from "@/lib/account-privacy-rollout";
import { isAdminWorkspaceEnabled, isWorkDocumentsEnabled, isWorkMemosEnabled, isWorkSplitEnabled, isWorkTabsEnabled } from "@/lib/work-tabs-rollout";
import { isNotePaneEditingEnabled } from "@/lib/note-pane-rollout";
import { getPortalSession, resolveStudentView } from "@/lib/auth-guard";
import { StudentViewBand } from "@/components/student-view/StudentViewBand";
import { StudentViewProvider } from "@/components/student-view/StudentViewContext";
import { StudentViewEnded } from "@/components/student-view/StudentViewEnded";
import { resolveGuideViewerAccess } from "@/lib/guide-access";
import { CommunityUnreadProvider } from "@/components/community/CommunityUnread";
import { getCategories } from "@/lib/actions/categories";
import { queryCommunityUnread } from "@/lib/community-unread";
import { queryAdminWorkCount } from "@/lib/student-roster";
import { AppShellSkeleton } from "./AppShellSkeleton";
import { NicknameProvider } from "@/components/auth/NicknameProvider";
import { CommunityMember } from "./CommunityMember";
import { AppSidebar } from "./AppSidebar";
import { PanelPreferencesProvider } from "./PanelPreferencesProvider";
import { readPanelPreferences } from "./panel-preferences";

/**
 * 로그인한 화면의 공통 골격: 왼쪽 사이드바(좁은 화면은 위쪽 막대와 메뉴 서랍)와 그 옆의 화면 영역.
 * 화면 영역이 자체 스크롤을 가져 사이드바는 고정된 채로 남는다.
 *
 * 계정 확인(DB profile 대조)과 업무 건수를 기다리는 동안 첫 진입·새로고침 화면이 비지 않도록
 * 그 기다림을 Suspense 안에 두고, 사이드바 자리와 주소에 맞는 본문 스켈레톤을 먼저 보낸다.
 * fallback은 children을 그리지 않는다. children은 AppSidebar 안 한 자리에만 있어 경계가 풀릴 때
 * 화면이 다른 위치로 옮겨 다시 mount되는 일이 없다. 화면 이동(같은 layout 유지)과 router.refresh는
 * 이미 보인 경계를 fallback으로 되돌리지 않으므로 이 스켈레톤은 첫 진입에만 보인다.
 */
export async function AppShell({ children }: { children: ReactNode }) {
  const [headerStore, cookieStore] = await Promise.all([headers(), cookies()]);
  const loadingRole = headerStore.get(LOADING_ROLE_HEADER) === "admin" ? "admin" : "student";
  const previewing = readStudentViewSignal(headerStore).kind !== "none";
  const initialPreferences = readPanelPreferences(cookieStore);
  return (
    <PanelPreferencesProvider initial={initialPreferences}>
      <div className="app-shell flex min-h-[100dvh] flex-col bg-background text-foreground md:flex-row">
        <CommunityMember value={headerStore.get(LOADING_ROLE_HEADER) === "community"}>
          <Suspense fallback={<AppShellSkeleton role={loadingRole} workTabsEnabled={!previewing && isWorkTabsEnabled(loadingRole)} />}>
            <AuthenticatedShell>{children}</AuthenticatedShell>
          </Suspense>
        </CommunityMember>
      </div>
    </PanelPreferencesProvider>
  );
}

async function AuthenticatedShell({ children }: { children: ReactNode }) {
  const view = await resolveStudentView();
  // 볼 학생이 없으면 관리자 화면으로 되돌리지 않고 안내로 끝낸다.
  if (view.kind === "ended") return <StudentViewEnded />;
  const session = await getPortalSession();
  const ownerId = session?.user?.id;
  // proxy가 JWT 없는 요청을 먼저 로그인으로 보낸다. 여기는 지워졌거나 비활성인 profile의 마지막 방어선이다.
  if (!session?.user || !ownerId) return redirectPage("/login");

  const role = session.user.role === "admin" ? "admin" : "student";
  const displayName = session.user.nickname || session.user.name || (role === "admin" ? "Stann" : "학생");
  // 업무함 숫자는 Stann에게만 서버에서 센다. 세지 못해도 화면은 그대로 열고 숫자만 숨긴다.
  const [workCount, unread, channels] = await Promise.all([
    role === "admin" ? queryAdminWorkCount(createDb(), ownerId).catch(() => null) : null,
    queryCommunityUnread(createDb(), ownerId, session.studentView).catch(() => []),
    getCategories().then((rows) => rows.map(({ slug, name }) => ({ slug, name }))).catch(() => []),
  ]);
  // 가이드가 열리지 않은 학생은 메뉴에서 가이드를 뺀다. 확인하지 못하면 숨긴다(열람 자체는 가이드 화면이 다시 판정한다).
  const guideHidden = role === "student"
    ? await resolveGuideViewerAccess(createDbContext(), { id: ownerId, isAdmin: false }).then((access) => access.kind === "closed", () => true)
    : false;

  // 학생 시선 탭: 작업 탭·나란히 보기 없이 한 화면만 두고, 계정 경계·초안 정리·작업 배치는 띄우지 않는다.
  const admin = view.kind === "student" ? view.admin : null;
  const tabs = admin === null;
  const shell = (
    <CommunityMember value={Boolean(session.membership)} key={session.membership ?? role}>
      <CommunityUnreadProvider key={ownerId} initial={unread}>
        {admin ? null : <LocalDraftAccountBoundary ownerId={ownerId} role={role} workTabsEnabled={isWorkTabsEnabled(role)} />}
        <LiveAnnouncer />
        <AppSidebar
          role={role}
          workTabsEnabled={tabs && isWorkTabsEnabled(role)}
          workSplitEnabled={tabs && isWorkSplitEnabled(role)}
          workDocumentsEnabled={tabs && isWorkDocumentsEnabled(role)}
          // 관리자 전용 기능은 학생 응답에 이름도 싣지 않는다.
          {...(role === "admin" ? {
            workMemosEnabled: isWorkMemosEnabled(role),
            adminWorkspaceEnabled: isAdminWorkspaceEnabled(role),
            noteEditingEnabled: isNotePaneEditingEnabled(),
          } : {})}
          displayName={displayName}
          ownerId={ownerId}
          accountEmail={session.user.email ?? null}
          canDeleteAccount={!admin && role === "student" && isAccountDeletionEnabled()}
          channels={channels}
          workCount={workCount}
          guideHidden={guideHidden}
          pendingPage={<LoadingRoleProvider role={role}><SectionRouteSkeleton /></LoadingRoleProvider>}
        >
          <LoadingRoleProvider role={role}>{children}</LoadingRoleProvider>
        </AppSidebar>
      </CommunityUnreadProvider>
    </CommunityMember>
  );
  if (!admin && role === "student") {
    return <NicknameProvider key={ownerId} ownerId={ownerId} nickname={session.user.nickname ?? null}>{shell}</NicknameProvider>;
  }
  if (!admin) return shell;
  return (
    <StudentViewProvider view={{ studentId: ownerId, studentName: displayName, adminId: admin.user.id }}>
      <StudentViewBand />
      {shell}
    </StudentViewProvider>
  );
}
