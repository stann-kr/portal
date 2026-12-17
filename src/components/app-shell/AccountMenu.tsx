"use client";

import { useRef, useState } from "react";
import Link from "next/link";
import * as DropdownMenu from "@radix-ui/react-dropdown-menu";
import { AlertCircle, Archive, Bell, Ellipsis, FileText, KeyRound, LogOut, SlidersVertical, Trash2, X } from "lucide-react";
import { AccountDeletionControl } from "@/components/auth/AccountDeletionControl";
import { LocalDraftManager, type AccountDialogHandle } from "@/components/auth/LocalDraftManager";
import { PasswordChangeControl } from "@/components/auth/PasswordChangeControl";
import { useLogoutSubmit } from "@/components/auth/useLogoutSubmit";
import { NotificationSettingsControl } from "@/components/push/NotificationSettingsControl";
import { ThemeModeMenuGroup } from "@/components/theme/ThemeModeMenuGroup";
import { ButtonSpinner } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { ADMIN_OPERATIONS_HREF } from "./navigation";

type MenuChoice = "drafts" | "notifications" | "password" | "delete" | "logout";

// 데스크톱 36px 행, 메뉴 서랍(좁은 화면)에서는 누르는 곳 44px.
const ITEM_CLASS =
  "flex h-11 w-full cursor-default select-none items-center gap-2.5 rounded-md px-2.5 text-ui text-foreground outline-none data-[highlighted]:bg-plate-hi md:fine-hover:h-9";

/**
 * 사이드바 아래 계정 줄의 … 메뉴(AccountDialogs·NotificationSettings 보드): 맨 위 화면 모드(시스템·라이트·다크), (Stann) 운영 도구(Simplify1216 ①), 이 기기의 초안, 이전 초안 보관함, 알림 설정, 비밀번호 변경, (학생) 계정 삭제, 로그아웃.
 * 메뉴의 focus scope가 끝난 뒤 고른 대화상자를 연다. 대화상자는 메뉴 밖에 두어 메뉴가 닫혀도 남는다.
 */
export function AccountMenu({
  ownerId,
  accountEmail = null,
  canDeleteAccount,
  isAdmin,
  size = "md",
}: {
  ownerId: string;
  /** 비밀번호 변경 form의 암호 관리자용 사용자 이름. */
  accountEmail?: string | null;
  canDeleteAccount: boolean;
  /** 알림 설정의 "받는 알림" 안내를 역할에 맞춘다. */
  isAdmin: boolean;
  /** md: 데스크톱 32×32, touch: 모바일 서랍 44×44 */
  size?: "md" | "touch";
}) {
  const [open, setOpen] = useState(false);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const pendingChoice = useRef<MenuChoice | null>(null);
  const draftsRef = useRef<AccountDialogHandle>(null);
  const passwordRef = useRef<AccountDialogHandle>(null);
  const notificationsRef = useRef<AccountDialogHandle>(null);
  const deleteRef = useRef<AccountDialogHandle>(null);
  // 다른 탭의 서버 초안 저장을 잠그고 폐기 요청을 먼저 보낸 뒤(최대 3초) 로컬 초안을 지우고 로그아웃한다.
  // 기다리는 동안 한 번만 보내고(pending), 실패하면 다시 고를 수 있게 풀고 오류를 보인다.
  const logout = useLogoutSubmit(ownerId);

  const choose = (choice: MenuChoice) => {
    pendingChoice.current = choice;
    setOpen(false);
  };

  const handleCloseAutoFocus = (event: Event) => {
    const choice = pendingChoice.current;
    pendingChoice.current = null;
    if (!choice) return;
    event.preventDefault();
    triggerRef.current?.focus({ preventScroll: true });
    if (choice === "drafts") draftsRef.current?.open();
    if (choice === "notifications") notificationsRef.current?.open();
    if (choice === "password") passwordRef.current?.open();
    if (choice === "delete") deleteRef.current?.open();
    if (choice === "logout") logout.start();
  };

  return (
    <>
      <DropdownMenu.Root open={open} onOpenChange={setOpen}>
        <DropdownMenu.Trigger asChild>
          <button
            ref={triggerRef}
            type="button"
            aria-label={logout.pending ? "계정 메뉴, 로그아웃 중" : "계정 메뉴"}
            aria-busy={logout.pending || undefined}
            className={cn(
              "flex shrink-0 items-center justify-center text-muted-foreground transition-colors hover:bg-selected hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring data-[state=open]:bg-selected data-[state=open]:text-foreground",
              size === "touch" ? "size-11 rounded-touch" : "size-11 rounded-md fine-hover:size-8",
            )}
          >
            {/* 메뉴가 닫힌 뒤에도 로그아웃을 기다리는 중임을 같은 자리의 회전 표시로 보인다. */}
            {logout.pending ? (
              <ButtonSpinner className={size === "touch" ? "size-[18px]" : "size-4"} />
            ) : (
              <Ellipsis className={size === "touch" ? "size-[18px]" : "size-4"} aria-hidden="true" />
            )}
          </button>
        </DropdownMenu.Trigger>
        <DropdownMenu.Portal>
          <DropdownMenu.Content
            side="top"
            align={size === "touch" ? "end" : "start"}
            sideOffset={6}
            collisionPadding={12}
            onCloseAutoFocus={handleCloseAutoFocus}
            style={{ zIndex: "var(--z-dropdown)" }}
            className="portal-menu max-h-[var(--radix-dropdown-menu-content-available-height)] w-56 overflow-y-auto overscroll-contain rounded-lg border border-border bg-background p-1 shadow-floating"
          >
            <ThemeModeMenuGroup size={size} />
            <DropdownMenu.Separator className="mx-0 my-1 h-px bg-muted" />
            {isAdmin ? (
              <DropdownMenu.Item asChild className={ITEM_CLASS}>
                <Link href={ADMIN_OPERATIONS_HREF}>
                  <SlidersVertical className="size-4 text-secondary-foreground" strokeWidth={1.6} aria-hidden="true" />
                  운영 도구
                </Link>
              </DropdownMenu.Item>
            ) : null}
            <DropdownMenu.Item className={ITEM_CLASS} onSelect={() => choose("drafts")}>
              <FileText className="size-4 text-secondary-foreground" strokeWidth={1.6} aria-hidden="true" />
              이 기기의 초안
            </DropdownMenu.Item>
            <DropdownMenu.Item asChild className={ITEM_CLASS}>
              <Link href="/dashboard/drafts">
                <Archive className="size-4 text-secondary-foreground" strokeWidth={1.6} aria-hidden="true" />
                이전 초안 보관함
              </Link>
            </DropdownMenu.Item>
            <DropdownMenu.Item className={ITEM_CLASS} onSelect={() => choose("notifications")}>
              <Bell className="size-4 text-secondary-foreground" strokeWidth={1.6} aria-hidden="true" />
              알림 설정
            </DropdownMenu.Item>
            <DropdownMenu.Item className={ITEM_CLASS} onSelect={() => choose("password")}>
              <KeyRound className="size-4 text-secondary-foreground" strokeWidth={1.6} aria-hidden="true" />
              비밀번호 변경
            </DropdownMenu.Item>
            {canDeleteAccount ? (
              <DropdownMenu.Item className={cn(ITEM_CLASS, "text-destructive")} onSelect={() => choose("delete")}>
                <Trash2 className="size-4" strokeWidth={1.6} aria-hidden="true" />
                계정 삭제
              </DropdownMenu.Item>
            ) : null}
            <DropdownMenu.Separator className="mx-0 my-1 h-px bg-muted" />
            <DropdownMenu.Item className={cn(ITEM_CLASS, "data-[disabled]:opacity-50")} disabled={logout.pending} onSelect={() => choose("logout")}>
              {logout.pending ? (
                <ButtonSpinner className="size-4 text-secondary-foreground" />
              ) : (
                <LogOut className="size-4 text-secondary-foreground" strokeWidth={1.6} aria-hidden="true" />
              )}
              {logout.pending ? "로그아웃 중" : "로그아웃"}
            </DropdownMenu.Item>
          </DropdownMenu.Content>
        </DropdownMenu.Portal>
      </DropdownMenu.Root>

      <LocalDraftManager ownerId={ownerId} controlRef={draftsRef} hideTrigger />
      <NotificationSettingsControl controlRef={notificationsRef} ownerId={ownerId} isAdmin={isAdmin} />
      <PasswordChangeControl controlRef={passwordRef} hideTrigger accountEmail={accountEmail} />
      {canDeleteAccount ? <AccountDeletionControl ownerId={ownerId} controlRef={deleteRef} hideTrigger /> : null}
      {logout.error ? (
        <div
          role="alert"
          style={{ zIndex: "var(--z-toast)" }}
          className="fixed inset-x-4 bottom-4 flex items-start gap-2 rounded-md bg-destructive-muted px-3 py-2.5 text-ui text-destructive shadow-floating md:inset-x-auto md:left-4 md:max-w-xs"
        >
          <AlertCircle className="mt-0.5 size-4 shrink-0" strokeWidth={1.6} aria-hidden="true" />
          <span className="min-w-0 flex-1">{logout.error}</span>
          <button
            type="button"
            aria-label="로그아웃 오류 닫기"
            onClick={logout.clearError}
            className="-my-1 -mr-1 flex size-11 shrink-0 items-center justify-center rounded-md hover:bg-destructive/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring md:size-7"
          >
            <X className="size-4" strokeWidth={1.6} aria-hidden="true" />
          </button>
        </div>
      ) : null}
    </>
  );
}
