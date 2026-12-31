"use client";

import { useCommunityMember } from "@/components/app-shell/CommunityMember";
import { useRef, useState } from "react";
import Link from "@/components/ui/app-link";
import * as DropdownMenu from "@radix-ui/react-dropdown-menu";
import { AlertCircle, Bell, CalendarSync, Ellipsis, Eye, FileText, KeyRound, LogOut, Pin, Plus, SlidersVertical, Trash2, UserRound, X } from "lucide-react";
import { AccountDeletionControl } from "@/components/auth/AccountDeletionControl";
import { LocalDraftManager, type AccountDialogHandle } from "@/components/auth/LocalDraftManager";
import { useOpenNickname } from "@/components/auth/NicknameProvider";
import { PasswordChangeControl } from "@/components/auth/PasswordChangeControl";
import { useLogoutSubmit } from "@/components/auth/useLogoutSubmit";
import { NotificationSettingsControl } from "@/components/push/NotificationSettingsControl";
import { ExternalCalendarDialog } from "@/components/student-portal/ExternalCalendarConnection";
import { ThemeModeMenuGroup } from "@/components/theme/ThemeModeMenuGroup";
import { ButtonSpinner } from "@/components/ui/button";
import { useStudentView } from "@/components/student-view/StudentViewContext";
import { StudentViewPicker, type StudentViewPickerHandle } from "@/components/student-view/StudentViewPicker";
import { cn } from "@/lib/utils";
import { ADMIN_OPERATIONS_HREF } from "./navigation";
import { RailTooltip } from "./RailTooltip";
import type { WorkMenuActions } from "./tabs/WorkTabBar";

type MenuChoice = "nickname" | "studentView" | "calendar" | "drafts" | "notifications" | "password" | "delete" | "logout";

// 데스크톱 36px 행, 메뉴 서랍(좁은 화면)에서는 누르는 곳 44px.
const ITEM_CLASS =
  "flex h-11 w-full cursor-default select-none items-center gap-2.5 rounded-md px-2.5 text-ui text-foreground outline-none data-[disabled]:opacity-50 data-[highlighted]:bg-plate-hi md:fine-hover:h-9";

/**
 * 사이드바 아래 계정 줄의 … 메뉴(AccountDialogs·NotificationSettings 보드): 맨 위 화면 모드(시스템·라이트·다크), (Stann) 운영 도구(Simplify1216 ①),
 * (학생) 캘린더 연결(레슨 캘린더 가져오기, IA-05), 초안(이전 초안 보관함은 그 대화상자 안 링크, IA-07), 알림 설정, 비밀번호 변경, (학생) 계정 삭제, 로그아웃.
 * 메뉴의 focus scope가 끝난 뒤 고른 대화상자를 연다. 대화상자는 메뉴 밖에 두어 메뉴가 닫혀도 남는다.
 */
export function AccountMenu({
  ownerId,
  accountEmail = null,
  canDeleteAccount,
  isAdmin,
  size = "md",
  avatarInitial,
  tooltipLabel,
  workMenu,
  currentLocation = null,
}: {
  ownerId: string;
  /** 비밀번호 변경 form의 암호 관리자용 사용자 이름. */
  accountEmail?: string | null;
  canDeleteAccount: boolean;
  /** 알림 설정의 "받는 알림" 안내를 역할에 맞춘다. */
  isAdmin: boolean;
  /** md: 데스크톱 32×32, touch: 모바일 서랍 44×44, rail: 아이콘 레일 44×44 */
  size?: "md" | "touch" | "rail";
  /** 레일 모드에서 버튼 안에 표시할 계정 이니셜. */
  avatarInitial?: string;
  /** 레일 모드 툴팁 이름(기본 "계정 메뉴"). */
  tooltipLabel?: string;
  workMenu?: WorkMenuActions | null;
  /** 계정 메뉴에서 연 화면(운영 도구·캘린더 동기화)에 있으면 계정 키에 현재 위치를 표시한다. */
  currentLocation?: string | null;
}) {
  const [open, setOpen] = useState(false);
  const member = useCommunityMember();
  const triggerRef = useRef<HTMLButtonElement>(null);
  const pendingChoice = useRef<MenuChoice | null>(null);
  const pendingWork = useRef<(() => void) | null>(null);
  const calendarRef = useRef<AccountDialogHandle>(null);
  const draftsRef = useRef<AccountDialogHandle>(null);
  const passwordRef = useRef<AccountDialogHandle>(null);
  const notificationsRef = useRef<AccountDialogHandle>(null);
  const deleteRef = useRef<AccountDialogHandle>(null);
  const studentViewRef = useRef<StudentViewPickerHandle>(null);
  // 학생 시선 탭: 학생에게 보이는 항목은 그대로 두되 누를 수 없고, 로그아웃은 실제로 로그인한 관리자를 끝낸다.
  const view = useStudentView();
  const openNickname = useOpenNickname();
  // 다른 탭의 서버 초안 저장을 잠그고 폐기 요청을 먼저 보낸 뒤(최대 3초) 로컬 초안을 지우고 로그아웃한다.
  // 기다리는 동안 한 번만 보내고(pending), 실패하면 다시 고를 수 있게 풀고 오류를 보인다.
  const logout = useLogoutSubmit(view?.adminId ?? ownerId);

  const choose = (choice: MenuChoice) => {
    pendingChoice.current = choice;
    setOpen(false);
  };

  const chooseWork = (action: () => void) => {
    pendingWork.current = action;
    setOpen(false);
  };

  const handleCloseAutoFocus = (event: Event) => {
    const action = pendingWork.current;
    pendingWork.current = null;
    if (action) {
      event.preventDefault();
      triggerRef.current?.focus({ preventScroll: true });
      action();
      return;
    }
    const choice = pendingChoice.current;
    pendingChoice.current = null;
    if (!choice) return;
    event.preventDefault();
    triggerRef.current?.focus({ preventScroll: true });
    if (choice === "studentView") studentViewRef.current?.open({ direct: true });
    if (choice === "calendar") calendarRef.current?.open();
    if (choice === "drafts") draftsRef.current?.open();
    if (choice === "notifications") notificationsRef.current?.open();
    if (choice === "nickname") openNickname?.();
    if (choice === "password") passwordRef.current?.open();
    if (choice === "delete") deleteRef.current?.open();
    if (choice === "logout") logout.start();
  };

  return (
    <>
      <DropdownMenu.Root open={open} onOpenChange={setOpen}>
        <RailTooltip enabled={size === "rail"} suppressed={open} label={tooltipLabel ?? "계정 메뉴"}>
          <DropdownMenu.Trigger asChild>
            <button
              ref={triggerRef}
              type="button"
              aria-label={logout.pending ? "계정 메뉴, 로그아웃 중" : currentLocation ? `계정 메뉴, 현재 ${currentLocation}` : "계정 메뉴"}
              aria-busy={logout.pending || undefined}
              className={cn(
                "relative flex shrink-0 items-center justify-center text-muted-foreground transition-colors hover:bg-plate-key hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring data-[state=open]:bg-selected data-[state=open]:text-foreground",
                // 현재 위치: 사이드바 현재 메뉴와 같은 키 바탕 + 빨간 점(빨강은 현재 위치에만).
                currentLocation && "bg-muted text-foreground after:absolute after:right-1 after:top-1 after:size-1.5 after:rounded-full after:bg-highlight",
                size === "touch"
                  ? "size-11 rounded-touch"
                  : size === "rail"
                    ? "size-11"
                    : "size-11 rounded-md fine-hover:size-8",
              )}
            >
              {/* 메뉴가 닫힌 뒤에도 로그아웃을 기다리는 중임을 같은 자리의 회전 표시로 보인다. */}
              {logout.pending ? (
                <ButtonSpinner className={size === "md" ? "size-4" : "size-[18px]"} />
              ) : size === "rail" && avatarInitial ? (
                <span
                  aria-hidden="true"
                  className="flex size-7 shrink-0 items-center justify-center rounded-full bg-selected text-xs font-semibold text-secondary-foreground"
                >
                  {avatarInitial}
                </span>
              ) : (
                <Ellipsis className={size === "md" ? "size-4" : "size-[18px]"} aria-hidden="true" />
              )}
            </button>
          </DropdownMenu.Trigger>
        </RailTooltip>
        <DropdownMenu.Portal>
          <DropdownMenu.Content
            side={size === "rail" ? "right" : "top"}
            align={size === "touch" || size === "rail" ? "end" : "start"}
            sideOffset={size === "rail" ? 8 : 6}
            collisionPadding={12}
            onCloseAutoFocus={handleCloseAutoFocus}
            style={{ zIndex: "var(--z-dropdown)" }}
            className="portal-menu max-h-[var(--radix-dropdown-menu-content-available-height)] w-56 overflow-y-auto overscroll-contain bg-surface-elevated p-1 shadow-floating"
          >
            <ThemeModeMenuGroup size={size} />
            <DropdownMenu.Separator className="mx-0 my-1 h-1" />
            {workMenu && !workMenu.barShown ? <>
              <DropdownMenu.Item className={ITEM_CLASS} onSelect={() => chooseWork(workMenu.open)}>
                <Plus className="size-4 text-secondary-foreground" aria-hidden="true" />
                새 작업 탭
              </DropdownMenu.Item>
              {workMenu.single ? <>
                <DropdownMenu.Item className={ITEM_CLASS} onSelect={() => chooseWork(workMenu.single!.pin)}>
                  <Pin className="size-4 text-secondary-foreground" aria-hidden="true" />
                  {workMenu.single.pinned ? "현재 작업 고정 해제" : "현재 작업 고정"}
                </DropdownMenu.Item>
                <DropdownMenu.Item className={ITEM_CLASS} onSelect={() => chooseWork(workMenu.single!.close)}>
                  <X className="size-4 text-secondary-foreground" aria-hidden="true" />
                  {workMenu.single.pinned ? "고정 해제 후 작업 닫기" : "현재 작업 닫기"}
                </DropdownMenu.Item>
              </> : null}
              <DropdownMenu.Separator className="mx-0 my-1 h-1" />
            </> : null}
            {isAdmin ? (
              <DropdownMenu.Item className={ITEM_CLASS} onSelect={() => choose("studentView")}>
                <Eye className="size-4 text-secondary-foreground" strokeWidth={1.6} aria-hidden="true" />
                학생 시선으로 보기
              </DropdownMenu.Item>
            ) : null}
            {isAdmin ? (
              <DropdownMenu.Item asChild className={ITEM_CLASS}>
                <Link href={ADMIN_OPERATIONS_HREF} aria-current={currentLocation === "운영 도구" ? "page" : undefined}>
                  <SlidersVertical className="size-4 text-secondary-foreground" strokeWidth={1.6} aria-hidden="true" />
                  운영 도구
                </Link>
              </DropdownMenu.Item>
            ) : null}
            {isAdmin || member ? null : (
              <DropdownMenu.Item disabled={view !== null} className={ITEM_CLASS} onSelect={() => choose("calendar")}>
                <CalendarSync className="size-4 text-secondary-foreground" strokeWidth={1.6} aria-hidden="true" />
                캘린더 연결
              </DropdownMenu.Item>
            )}
            <DropdownMenu.Item disabled={view !== null} className={ITEM_CLASS} onSelect={() => choose("drafts")}>
              <FileText className="size-4 text-secondary-foreground" strokeWidth={1.6} aria-hidden="true" />
              초안
            </DropdownMenu.Item>
            <DropdownMenu.Item disabled={view !== null} className={ITEM_CLASS} onSelect={() => choose("notifications")}>
              <Bell className="size-4 text-secondary-foreground" strokeWidth={1.6} aria-hidden="true" />
              알림 설정
            </DropdownMenu.Item>
            {!isAdmin && openNickname ? (
              <DropdownMenu.Item className={ITEM_CLASS} onSelect={() => choose("nickname")}>
                <UserRound className="size-4 text-secondary-foreground" strokeWidth={1.6} aria-hidden="true" />
                활동명
              </DropdownMenu.Item>
            ) : null}
            <DropdownMenu.Item disabled={view !== null} className={ITEM_CLASS} onSelect={() => choose("password")}>
              <KeyRound className="size-4 text-secondary-foreground" strokeWidth={1.6} aria-hidden="true" />
              비밀번호 변경
            </DropdownMenu.Item>
            {canDeleteAccount ? (
              <DropdownMenu.Item className={cn(ITEM_CLASS, "text-destructive")} onSelect={() => choose("delete")}>
                <Trash2 className="size-4" strokeWidth={1.6} aria-hidden="true" />
                계정 삭제
              </DropdownMenu.Item>
            ) : null}
            <DropdownMenu.Separator className="mx-0 my-1 h-1" />
            <DropdownMenu.Item className={ITEM_CLASS} disabled={logout.pending} onSelect={() => choose("logout")}>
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

      {isAdmin ? <StudentViewPicker controlRef={studentViewRef} /> : null}
      {/* 알림 설정은 붙는 순간 이 기기의 구독 주인을 확인해 해제할 수 있다. 학생 시선 탭에는 대화상자를 두지 않는다. */}
      {view ? null : <>
        {isAdmin || member ? null : <ExternalCalendarDialog controlRef={calendarRef} />}
        <LocalDraftManager ownerId={ownerId} controlRef={draftsRef} hideTrigger />
        <NotificationSettingsControl controlRef={notificationsRef} ownerId={ownerId} isAdmin={isAdmin} />
        <PasswordChangeControl controlRef={passwordRef} hideTrigger accountEmail={accountEmail} />
      </>}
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
