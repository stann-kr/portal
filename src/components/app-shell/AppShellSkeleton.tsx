"use client";

import * as Dialog from "@radix-ui/react-dialog";
import { SectionRouteSkeleton } from "@/components/ui/section-route-skeleton";
import { APP_CONTENT_CLASS, AccountLayout, DesktopSidebar, ShellTopBar } from "./AppSidebar";
import { LoadingRoleProvider } from "./LoadingRole";
import { usePanelPreferences } from "./PanelPreferencesProvider";
import type { AppRole } from "./navigation";

/** 첫 진입에도 같은 메뉴와 본문을 배치하되 계정·열람 범위·건수는 서버 확인 뒤에만 보인다. */
export function AppShellSkeleton({ role, navRail, workTabsEnabled }: { role: AppRole; navRail?: boolean; workTabsEnabled?: boolean }) {
  const preferences = usePanelPreferences();
  const collapsed = navRail ?? preferences.navRail;
  return (
    <LoadingRoleProvider role={role}>
      <DesktopSidebar role={role} workTabsEnabled={workTabsEnabled} pending guideHidden={role === "student"} collapsed={collapsed}>
        <AccountLayout role={role} variant="desktop" collapsed={collapsed} />
      </DesktopSidebar>
      <Dialog.Root>
        <ShellTopBar role={role} pending />
      </Dialog.Root>
      <div className={APP_CONTENT_CLASS}>
        <SectionRouteSkeleton />
      </div>
    </LoadingRoleProvider>
  );
}
