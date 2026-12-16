"use client";

import * as Dialog from "@radix-ui/react-dialog";
import { SectionRouteSkeleton } from "@/components/ui/section-route-skeleton";
import { AccountLayout, DesktopSidebar, SectionTabs, ShellTopBar } from "./AppSidebar";
import { LoadingRoleProvider } from "./LoadingRole";
import type { AppRole } from "./navigation";

/** 첫 진입에도 같은 메뉴와 본문을 배치하되 계정·열람 범위·건수는 서버 확인 뒤에만 보인다. */
export function AppShellSkeleton({ role }: { role: AppRole }) {
  return (
    <LoadingRoleProvider role={role}>
      <DesktopSidebar role={role} pending guideHidden={role === "student"}>
        <AccountLayout role={role} variant="desktop" />
      </DesktopSidebar>
      <Dialog.Root>
        <ShellTopBar role={role} pending />
      </Dialog.Root>
      <div className="app-content min-w-0 flex-1">
        <SectionTabs role={role} pending />
        <SectionRouteSkeleton />
      </div>
    </LoadingRoleProvider>
  );
}
