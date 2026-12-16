"use client";

import { PortalLogoMark } from "@/components/brand/PortalLogoMark";
import { PortalWordmark } from "@/components/brand/PortalWordmark";
import { createContext, useContext, useLayoutEffect, useState, type ReactNode } from "react";
import Link, { useLinkStatus } from "next/link";
import { usePathname } from "next/navigation";
import * as Dialog from "@radix-ui/react-dialog";
import { Bell, ChevronLeft, Eye, History, Menu, Plus, X, type LucideIcon } from "lucide-react";
import { communityHeaderActions, resolveCommunityBoardType } from "@/lib/community-location";
import { normalizeDocumentSearchQuery } from "@/lib/document-search-query";
import { LessonToolsButton } from "@/components/notes/LessonToolsButton";
import { resolveRouteSkeletonKind } from "@/components/ui/route-skeleton-kind";
import { LayoutLink } from "@/components/ui/layout-link";
import { RouteContentSlot } from "@/components/ui/route-content-slot";
import { SkeletonBar, SkeletonText } from "@/components/ui/skeleton";
import { ButtonSpinner } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { SUB_TAB_ROW_CLASS, subTabClass } from "@/components/ui/sub-tabs";
import { AccountMenu } from "./AccountMenu";
import { CreateMenu, CreateMenuPlaceholder } from "./CreateMenu";
import { useLayoutLocation } from "./LoadingRole";
import {
  visibleNavItems,
  WORK_BADGE_NAV_ID,
  formatWorkBadge,
  navigateWithinPage,
  resolveActiveNavItem,
  resolveMobileTopBar,
  resolveSectionTabs,
  type AppRole,
  type MobileTopBarConfig,
} from "./navigation";

type TopBarOverride = Partial<Omit<MobileTopBarConfig, "action">> & {
  /** 주소 기본 행동을 바꾼다. null이면 이 화면에서는 오른쪽 + 행동을 숨긴다. */
  action?: MobileTopBarConfig["action"] | null;
  /** 위쪽 막대 오른쪽에 화면이 직접 두는 조작(더 보기 메뉴·저장 상태 등). */
  actions?: ReactNode;
  /** 제목 자리를 비우고 오른쪽 조작만 둘 때(노트 편집처럼) true. */
  hideTitle?: boolean;
  /** 제목 글자 대신 둘 조작(학생 상세의 학생 고르기처럼). */
  titleSlot?: ReactNode;
};

const TopBarContext = createContext<((override: TopBarOverride | null) => void) | null>(null);

/**
 * 화면이 좁은 화면 위쪽 막대의 제목·뒤로·오른쪽 조작을 덮어쓴다. 넓은 화면에서는 아무것도 그리지 않는다.
 * 서버 렌더링 때는 주소에서 정한 기본값이 보이고, 연결된 뒤 이 값으로 바뀐다.
 */
export function MobileTopBar(props: TopBarOverride) {
  const setOverride = useContext(TopBarContext);
  const { title, back, action, actions, hideTitle, titleSlot } = props;
  const backHref = back?.href;
  const backLabel = back?.label;
  const actionHref = action?.href;
  const actionLabel = action?.label;
  const actionHidden = action === null;
  useLayoutEffect(() => {
    if (!setOverride) return;
    setOverride({
      title,
      back: backHref && backLabel ? { href: backHref, label: backLabel } : undefined,
      action: actionHidden ? null : actionHref && actionLabel ? { href: actionHref, label: actionLabel } : undefined,
      actions,
      hideTitle,
      titleSlot,
    });
  }, [setOverride, title, backHref, backLabel, actionHidden, actionHref, actionLabel, actions, hideTitle, titleSlot]);
  useLayoutEffect(() => () => setOverride?.(null), [setOverride]);
  return null;
}

function handleWithinPageClick(event: React.MouseEvent<HTMLAnchorElement>, href: string, onNavigate?: () => void) {
  onNavigate?.();
  if (event.defaultPrevented || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
  if (navigateWithinPage(href)) event.preventDefault();
}

/** 메뉴 아이콘. 그 메뉴로 이동을 기다리는 동안 같은 자리에 회전 표시를 둔다. */
function NavIcon({ Icon, className }: { Icon: LucideIcon; className: string }) {
  const { pending } = useLinkStatus();
  if (pending) return <ButtonSpinner className={className} />;
  return <Icon className={cn("shrink-0", className)} strokeWidth={1.6} aria-hidden="true" />;
}

function SidebarNav({
  pending,
  role,
  variant,
  workCount,
  guideHidden,
  onNavigate,
}: {
  role: AppRole;
  pending?: boolean;
  variant: "desktop" | "drawer";
  workCount?: number | null;
  guideHidden?: boolean;
  onNavigate?: () => void;
}) {
  const location = useLayoutLocation(role);
  const activeId = resolveActiveNavItem(role, location);
  const workBadge = role === "admin" ? formatWorkBadge(workCount) : null;

  return (
    <nav aria-label="주요 메뉴" className={cn("flex min-h-0 flex-col gap-0.5 overflow-y-auto overscroll-contain touch:gap-2", variant === "drawer" && "mt-3")}>
      {visibleNavItems(role, { guideHidden: !pending && guideHidden }).map(({ id, label, href, Icon, hint }) => {
        const active = id === activeId;
        const size = variant === "desktop" ? "h-11 gap-2.5 px-2 text-sm fine-hover:h-8" : "h-11 gap-3 px-3 text-md";
        // 가이드의 열람 대상이 정해지기 전에는 이름·링크 없이 한 줄만 둔다.
        if (pending && guideHidden && id === "guide") {
          return <span key={id} className={cn("flex shrink-0 items-center", size)}><SkeletonBar className="h-3 w-[4.5rem]" /></span>;
        }
        return (
          <Link
            key={id}
            prefetch={pending ? false : undefined}
            href={href}
            aria-current={active ? "page" : undefined}
            onClick={(event) => handleWithinPageClick(event, href, onNavigate)}
            className={cn(
              "flex shrink-0 items-center transition-colors duration-[var(--duration-fast)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring motion-reduce:transition-none",
              size,
              // 현재 메뉴: 키 바탕 + 왼쪽 2px 빨강 막대(캔버스 FamilyLook1217, 빨강은 현재 위치에만). 서랍 메뉴도 같다.
              active
                ? "relative bg-muted font-medium text-foreground before:absolute before:inset-y-0 before:left-0 before:w-0.5 before:bg-highlight"
                : "text-secondary-foreground hover:bg-muted hover:text-foreground",
            )}
          >
            <NavIcon Icon={Icon} className={variant === "desktop" ? "size-4" : "size-[18px]"} />
            <span className="flex-1 truncate">{label}</span>
            {hint ? (
              <span className={cn("shrink-0 truncate text-xs font-normal", active ? "text-secondary-foreground" : "text-muted-foreground")}>
                <span className="sr-only">: </span>{hint}
              </span>
            ) : null}
            {id === WORK_BADGE_NAV_ID && workBadge ? (
              <span
                role="img"
                aria-label={workBadge.label}
                className="inline-flex h-5 min-w-5 shrink-0 items-center justify-center rounded-full bg-foreground px-1.5 font-mono text-[11px] font-normal text-background"
              >
                {workBadge.text}
              </span>
            ) : null}
          </Link>
        );
      })}
    </nav>
  );
}

function AccountRow({
  role,
  displayName,
  ownerId,
  accountEmail,
  canDeleteAccount,
  variant,
}: {
  role: AppRole;
  displayName: string;
  ownerId: string;
  accountEmail: string | null;
  canDeleteAccount: boolean;
  variant: "desktop" | "drawer";
}) {
  const initial = Array.from(displayName.trim())[0] ?? (role === "admin" ? "S" : "학");
  return (
    <AccountLayout variant={variant} role={role} initial={initial} displayName={displayName}>
      <AccountMenu ownerId={ownerId} accountEmail={accountEmail} canDeleteAccount={canDeleteAccount} isAdmin={role === "admin"} size={variant === "desktop" ? "md" : "touch"} />
    </AccountLayout>
  );
}

export function AccountLayout({ variant, role, initial, displayName, children }: {
  variant: "desktop" | "drawer";
  role: AppRole;
  initial?: ReactNode;
  displayName?: ReactNode;
  children?: ReactNode;
}) {
  return (
    <div
      className={cn(
        "mt-auto flex shrink-0 items-center",
        variant === "desktop" ? "gap-2.5 border-t border-border p-2" : "gap-3 border-t border-muted pl-2 pt-3",
      )}
    >
      <span
        aria-hidden="true"
        className={cn(
          "flex shrink-0 items-center justify-center rounded-full bg-selected font-semibold text-secondary-foreground",
          variant === "desktop" ? "size-7 text-xs" : "size-8 text-ui",
        )}
      >
        {initial}
      </span>
      <span className="flex min-w-0 flex-1 flex-col">
        <span className={cn("truncate font-medium", variant === "desktop" ? "text-ui" : "text-sm")}>{displayName ?? <SkeletonText className="w-16" />}</span>
        {role === "admin" ? null : <span className="text-xs text-muted-foreground">학생</span>}
      </span>
      {children ?? <span className="inline-flex size-11 items-center justify-center fine-hover:size-8"><SkeletonBar className="h-2 w-4" /></span>}
    </div>
  );
}

function Brand({ size, role, onNavigate, pending }: { pending?: boolean; size: "desktop" | "drawer"; role: AppRole; onNavigate?: () => void }) {
  return (
    <Link
      // 역할별 첫 화면으로 바로 간다("/"는 proxy redirect를 한 번 더 거친다).
      prefetch={pending ? false : undefined}
      href={role === "admin" ? "/dashboard/admin" : "/dashboard/student"}
      onClick={onNavigate}
      className={cn(
        "flex items-center gap-2.5 rounded-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
        size === "desktop" ? "shrink-0 px-2 py-1 touch:min-h-11" : "h-[3.25rem] pl-2",
      )}
    >
      <PortalLogoMark size={size === "desktop" ? 24 : 28} className="shrink-0" />
      <PortalWordmark className={size === "desktop" ? "text-sm" : "text-md"} />
    </Link>
  );
}

export const TOPBAR_BUTTON =
  "flex size-11 shrink-0 items-center justify-center rounded-touch text-foreground hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring";

export function CommunityNoticeButton({ onOpen }: { onOpen?: () => void }) {
  return (
    <button type="button" className={TOPBAR_BUTTON} aria-label="알림 보내기" onClick={onOpen}>
      <Bell className="size-5" strokeWidth={1.6} aria-hidden="true" />
    </button>
  );
}

/**
 * 로그인한 모든 화면의 골격(Sidebar·MobileSpec·MobileMenu 보드). 넓은 화면은 240px 사이드바,
 * 좁은 화면은 52px 위쪽 막대와 왼쪽에서 열리는 280px 메뉴 서랍이다.
 */
export function AppSidebar({
  role,
  displayName,
  ownerId,
  accountEmail = null,
  canDeleteAccount,
  workCount = null,
  guideHidden = false,
  pendingPage,
  children,
}: {
  role: AppRole;
  displayName: string;
  ownerId: string;
  /** 로그인 이메일. 비밀번호 변경 form이 암호 관리자에 사용자 이름으로 넘긴다(화면에는 보이지 않는다). */
  accountEmail?: string | null;
  canDeleteAccount: boolean;
  /** 가이드가 열리지 않은 학생이면 메뉴에서 "가이드"를 뺀다. */
  guideHidden?: boolean;
  /** Stann 업무함 처리할 일 수(검토 대기 제출 + 답변 대기 질문). 학생은 null. */
  workCount?: number | null;
  pendingPage: ReactNode;
  children: ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const [override, setOverride] = useState<TopBarOverride | null>(null);
  const pathname = usePathname();

  // 경로가 바뀌면(메뉴 링크로 이동하면) 모바일 메뉴를 닫는다. 렌더 중 이전 경로와 비교해 바로 맞춘다.
  const [openedPathname, setOpenedPathname] = useState(pathname);
  if (openedPathname !== pathname) {
    setOpenedPathname(pathname);
    setOpen(false);
  }

  return (
    <TopBarContext.Provider value={setOverride}>
      <DesktopSidebar
        role={role}
        guideHidden={guideHidden}
        workCount={workCount}
        create={<CreateMenu role={role} ownerId={ownerId} displayName={displayName} variant="sidebar" />}
      >
        <AccountRow role={role} displayName={displayName} ownerId={ownerId} accountEmail={accountEmail} canDeleteAccount={canDeleteAccount} variant="desktop" />
      </DesktopSidebar>

      <Dialog.Root open={open} onOpenChange={setOpen}>
        <ShellTopBar
          role={role}
          override={override}
          create={<CreateMenu role={role} ownerId={ownerId} displayName={displayName} variant="topbar" />}
        />
        <Dialog.Portal>
          <Dialog.Overlay className="portal-backdrop fixed inset-0 z-40 bg-scrim" />
          <Dialog.Content
            aria-describedby={undefined}
            className="portal-drawer fixed inset-y-0 left-0 z-50 flex w-[calc(17.5rem+env(safe-area-inset-left))] max-w-[85vw] flex-col bg-sidebar pl-[calc(0.75rem+env(safe-area-inset-left))] pr-3 pb-[calc(2.125rem+env(safe-area-inset-bottom))] pt-[calc(0.25rem+env(safe-area-inset-top))] shadow-drawer focus:outline-none"
          >
            <Dialog.Title className="sr-only">메뉴</Dialog.Title>
            <div className="flex items-center justify-between">
              <Brand size="drawer" role={role} onNavigate={() => setOpen(false)} />
              <Dialog.Close
                aria-label="메뉴 닫기"
                className="-mr-1 flex size-11 items-center justify-center rounded-touch text-secondary-foreground hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <X className="size-[18px]" strokeWidth={1.6} aria-hidden="true" />
              </Dialog.Close>
            </div>
            <SidebarNav role={role} variant="drawer" workCount={workCount} guideHidden={guideHidden} onNavigate={() => setOpen(false)} />
            <AccountRow role={role} displayName={displayName} ownerId={ownerId} accountEmail={accountEmail} canDeleteAccount={canDeleteAccount} variant="drawer" />
          </Dialog.Content>
        </Dialog.Portal>
      </Dialog.Root>

      {/* app-content: 미니 플레이어 아래 여백을 셸 안에서 갖는다(player.css). */}
      <RouteContentSlot className="app-content min-w-0 flex-1" fallback={pendingPage}>
        <SectionTabs role={role} />
        {children}
      </RouteContentSlot>
    </TopBarContext.Provider>
  );
}

/**
 * 묶음 메뉴(레슨·소통·학생)의 첫 화면 위쪽 탭(캔버스 Simplify1216 ①·④). 주소에서 정하므로 본문을 불러오는 동안에도 그대로 남는다.
 * 같은 포탈 화면 안의 탭(캘린더↔과제)은 사이드바처럼 주소만 바꾼다. data-route-chrome은 본문 빈칸 판정(RouteContentSlot)에서 뺀다.
 */
export function SectionTabs({ role, pending }: { role: AppRole; pending?: boolean }) {
  const location = useLayoutLocation(role);
  const group = resolveSectionTabs(role, location);
  if (!group) return null;
  const { sub } = group;
  return (
    <div data-route-chrome="" inert={pending} className="flex shrink-0 flex-col">
      <nav
        aria-label={`${group.label} 탭`}
        className="flex shrink-0 gap-0.5 overflow-x-auto overscroll-x-contain px-3 pt-2 pb-1 [scrollbar-width:none] md:px-[clamp(12px,calc(3vw-8px),32px)] md:pt-3"
      >
        {group.tabs.map((tab) => {
          const active = tab.id === group.activeId;
          return (
            <Link
              key={tab.id}
              prefetch={pending ? false : undefined}
              href={tab.href}
              // 하위 탭이 있으면 하위 탭이 지금 화면을 가리키므로 위 탭은 "이 묶음 안"(true)으로 둔다.
              aria-current={active ? (sub ? "true" : "page") : undefined}
              onClick={(event) => handleWithinPageClick(event, tab.href)}
              className={cn(
                // 위쪽 탭: 키 칸 사이 2px 틈, 지금 있는 탭은 뒤집어 보인다(캔버스 FamilyLook1217 ③).
                "flex h-11 shrink-0 items-center whitespace-nowrap px-4 text-sm transition-colors duration-[var(--duration-fast)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring motion-reduce:transition-none md:fine-hover:h-10",
                active ? "bg-foreground font-medium text-background" : "bg-muted text-secondary-foreground hover:bg-selected hover:text-foreground",
              )}
            >
              {tab.label}
            </Link>
          );
        })}
      </nav>
      {sub ? (
        <nav aria-label={`${sub.label} 하위 탭`} className={cn(SUB_TAB_ROW_CLASS, "px-3 pt-2 md:px-[clamp(12px,calc(3vw-8px),32px)]")}>
          {sub.tabs.map((tab) => {
            const active = tab.id === sub.activeId;
            return (
              <Link
                key={tab.id}
                prefetch={pending ? false : undefined}
                href={tab.href}
                aria-current={active ? "page" : undefined}
                onClick={(event) => handleWithinPageClick(event, tab.href)}
                className={subTabClass(active)}
              >
                {tab.label}
              </Link>
            );
          })}
        </nav>
      ) : null}
    </div>
  );
}

/** 계정과 숫자를 기다리는 동안에도 같은 메뉴·폭과 현재 위치를 쓴다. */
export function DesktopSidebar({ role, guideHidden, workCount, pending, create, children }: {
  role: AppRole;
  guideHidden?: boolean;
  workCount?: number | null;
  pending?: boolean;
  /** 메뉴 위 "+ 만들기"(캔버스 Simplify1216 ⑤). 계정 확인 전에는 같은 자리의 빈 모양을 둔다. */
  create?: ReactNode;
  children: ReactNode;
}) {
  return (
    <aside
      aria-label="사이드바"
      inert={pending}
      aria-hidden={pending}
      className="sticky top-0 hidden h-[100dvh] w-60 shrink-0 flex-col gap-6 bg-sidebar px-3 py-4 md:flex"
    >
      <Brand role={role} size="desktop" pending={pending} />
      <div className="-mb-3 flex shrink-0 flex-col">{create ?? <CreateMenuPlaceholder variant="sidebar" />}</div>
      <SidebarNav role={role} variant="desktop" workCount={workCount} guideHidden={guideHidden} pending={pending} />
      {children}
    </aside>
  );
}

export function ShellTopBar({ role, override, pending, create }: {
  role: AppRole;
  override?: TopBarOverride | null;
  pending?: boolean;
  /** 오른쪽 +가 여는 "+ 만들기" 목록(사이드바 버튼과 같은 목록, 캔버스 Simplify1216 ⑤). */
  create?: ReactNode;
}) {
  const location = useLayoutLocation(role);
  const routeTopBar = resolveMobileTopBar(role, location);
  const title = override?.title ?? routeTopBar.title;
  const back = override?.back ?? routeTopBar.back;
  const kind = override ? null : resolveRouteSkeletonKind(location.pathname, location.searchParams);
  const board = kind === "community" ? communityHeaderActions(
    role === "admin",
    resolveCommunityBoardType(location.searchParams.get("boardType")),
    Boolean(normalizeDocumentSearchQuery(location.searchParams.get("q") ?? undefined)),
  ) : null;
  const action = override?.action === null || board?.canWrite === false ? undefined : override?.action ?? routeTopBar.action;
  const editor = kind === "note" || kind === "guide-edit";
  const student = kind === "student-detail" || kind === "student-notes";
  const titlePending = student || kind === "archived-detail" || kind === "post";
  const menuPending = student || kind === "post" || kind === "qna-thread" || kind === "assignment";
  const lessonTools = role === "admin" && (kind === "note" || kind === "new-note");

  return (
    <header inert={pending} aria-hidden={pending} className="sticky top-0 z-30 box-content flex h-[3.25rem] shrink-0 pt-[env(safe-area-inset-top)] items-center justify-between gap-1 bg-background px-1 shadow-[inset_0_-1px_0_var(--color-muted)] md:hidden">
      {back ? (
        <LayoutLink
          href={pending ? undefined : back.href}
          aria-label={back.label}
          onClick={(event) => handleWithinPageClick(event, back.href)}
          className={TOPBAR_BUTTON}
        >
          <ChevronLeft className="size-5" strokeWidth={1.6} aria-hidden="true" />
        </LayoutLink>
      ) : (
        <Dialog.Trigger className={TOPBAR_BUTTON} aria-label="메뉴 열기">
          <Menu className="size-5" strokeWidth={1.6} aria-hidden="true" />
        </Dialog.Trigger>
      )}
      {override?.hideTitle ? null : override?.titleSlot ?? (
        <span className={cn("min-w-0 truncate text-md font-semibold", (titlePending || editor) && "topbar-loaded-title")}>
          {title}
        </span>
      )}
      {titlePending ? (
        <span className="topbar-pending h-11 items-center" aria-hidden="true">
          <SkeletonText className={student ? "w-24" : "w-16"} />
        </span>
      ) : null}
      <div className={cn("flex min-w-11 items-center justify-end", override?.hideTitle && "flex-1", editor && "topbar-editor-actions")}>
        {override?.actions}
        {editor || menuPending || lessonTools || kind === "board" || board?.canSendNotice ? (
          <span inert aria-hidden="true" className="topbar-pending items-center justify-end text-secondary-foreground">
            {board?.canSendNotice ? <CommunityNoticeButton /> : null}
            {editor ? <SkeletonText className="mr-3 w-20" /> : null}
            {lessonTools ? <LessonToolsButton size="touch" /> : null}
            {editor ? (
              <span className={TOPBAR_BUTTON}>
                {kind === "guide-edit" ? <Eye className="size-[18px]" /> : <History className="size-[18px]" />}
              </span>
            ) : null}
            {kind === "board" ? <span className={TOPBAR_BUTTON}><Plus className="size-5" strokeWidth={1.6} /></span> : null}
            {menuPending || kind === "note" ? <span className={TOPBAR_BUTTON}><SkeletonBar className="h-2 w-5" /></span> : null}
          </span>
        ) : null}
        {/* 오른쪽 +는 화면마다 다른 곳으로 가지 않고 "+ 만들기" 목록을 연다. 화면이 +를 숨기면(null) 두지 않는다. */}
        {action ? create ?? <CreateMenuPlaceholder variant="topbar" /> : null}
      </div>
    </header>
  );
}
