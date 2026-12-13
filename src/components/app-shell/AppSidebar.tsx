"use client";

import { PortalLogoMark } from "@/components/brand/PortalLogoMark";
import { PortalWordmark } from "@/components/brand/PortalWordmark";
import { createContext, useContext, useLayoutEffect, useState, type ReactNode } from "react";
import Link, { useLinkStatus } from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import * as Dialog from "@radix-ui/react-dialog";
import { ChevronLeft, Menu, Plus, X, type LucideIcon } from "lucide-react";
import { ButtonSpinner } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { AccountMenu } from "./AccountMenu";
import {
  visibleNavItems,
  WORK_BADGE_NAV_ID,
  formatWorkBadge,
  navigateWithinPage,
  resolveActiveNavItem,
  resolveMobileTopBar,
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

function useLocation() {
  const pathname = usePathname() ?? "";
  const searchParams = useSearchParams();
  return { pathname, searchParams: new URLSearchParams(searchParams?.toString() ?? "") };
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
  role,
  variant,
  workCount,
  guideHidden,
  onNavigate,
}: {
  role: AppRole;
  variant: "desktop" | "drawer";
  workCount?: number | null;
  guideHidden?: boolean;
  onNavigate?: () => void;
}) {
  const location = useLocation();
  const activeId = resolveActiveNavItem(role, location);
  const workBadge = role === "admin" ? formatWorkBadge(workCount) : null;

  return (
    <nav aria-label="주요 메뉴" className={cn("flex min-h-0 flex-col gap-0.5 overflow-y-auto overscroll-contain touch:gap-2", variant === "drawer" && "mt-3")}>
      {visibleNavItems(role, { guideHidden }).map(({ id, label, href, Icon }) => {
        const active = id === activeId;
        return (
          <Link
            key={id}
            href={href}
            aria-current={active ? "page" : undefined}
            onClick={(event) => handleWithinPageClick(event, href, onNavigate)}
            className={cn(
              "flex shrink-0 items-center transition-colors duration-[var(--duration-fast)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring motion-reduce:transition-none",
              variant === "desktop"
                ? "h-11 gap-2.5 rounded-md px-2 text-sm fine-hover:h-8"
                : "h-11 gap-3 rounded-touch px-3 text-md",
              active
                ? cn("font-medium text-foreground", variant === "desktop" ? "bg-selected" : "bg-muted")
                : "text-secondary-foreground hover:bg-muted hover:text-foreground",
            )}
          >
            <NavIcon Icon={Icon} className={variant === "desktop" ? "size-4" : "size-[18px]"} />
            <span className="flex-1 truncate">{label}</span>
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
        <span className={cn("truncate font-medium", variant === "desktop" ? "text-ui" : "text-sm")}>{displayName}</span>
        {role === "admin" ? null : <span className="text-xs text-muted-foreground">학생</span>}
      </span>
      <AccountMenu ownerId={ownerId} accountEmail={accountEmail} canDeleteAccount={canDeleteAccount} isAdmin={role === "admin"} size={variant === "desktop" ? "md" : "touch"} />
    </div>
  );
}

function Brand({ size, role, onNavigate }: { size: "desktop" | "drawer"; role: AppRole; onNavigate?: () => void }) {
  return (
    <Link
      // 역할별 첫 화면으로 바로 간다("/"는 proxy redirect를 한 번 더 거친다).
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
  children: ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const [override, setOverride] = useState<TopBarOverride | null>(null);
  const location = useLocation();
  const pathname = location.pathname;

  // 경로가 바뀌면(메뉴 링크로 이동하면) 모바일 메뉴를 닫는다. 렌더 중 이전 경로와 비교해 바로 맞춘다.
  const [openedPathname, setOpenedPathname] = useState(pathname);
  if (openedPathname !== pathname) {
    setOpenedPathname(pathname);
    setOpen(false);
  }

  const routeTopBar = resolveMobileTopBar(role, location);
  const title = override?.title ?? routeTopBar.title;
  const back = override?.back ?? routeTopBar.back;
  const action = override?.action === null ? undefined : override?.action ?? routeTopBar.action;

  return (
    <TopBarContext.Provider value={setOverride}>
      <aside
        aria-label="사이드바"
        className="sticky top-0 hidden h-[100dvh] w-60 shrink-0 flex-col gap-6 border-r border-border bg-sidebar px-3 py-4 md:flex"
      >
        <Brand size="desktop" role={role} />
        <SidebarNav role={role} variant="desktop" workCount={workCount} guideHidden={guideHidden} />
        <AccountRow role={role} displayName={displayName} ownerId={ownerId} accountEmail={accountEmail} canDeleteAccount={canDeleteAccount} variant="desktop" />
      </aside>

      <Dialog.Root open={open} onOpenChange={setOpen}>
        <header className="sticky top-0 z-30 box-content flex h-[3.25rem] shrink-0 pt-[env(safe-area-inset-top)] items-center justify-between gap-1 bg-background px-1 shadow-[inset_0_-1px_0_var(--color-muted)] md:hidden">
          {back ? (
            <Link
              href={back.href}
              aria-label={back.label}
              onClick={(event) => handleWithinPageClick(event, back.href)}
              className={TOPBAR_BUTTON}
            >
              <ChevronLeft className="size-5" strokeWidth={1.6} aria-hidden="true" />
            </Link>
          ) : (
            <Dialog.Trigger className={TOPBAR_BUTTON} aria-label="메뉴 열기">
              <Menu className="size-5" strokeWidth={1.6} aria-hidden="true" />
            </Dialog.Trigger>
          )}
          {override?.hideTitle ? null : override?.titleSlot ?? <span className="min-w-0 truncate text-md font-semibold">{title}</span>}
          <div className={cn("flex min-w-11 items-center justify-end", override?.hideTitle && "flex-1")}>
            {override?.actions}
            {action ? (
              <Link
                href={action.href}
                aria-label={action.label}
                onClick={(event) => handleWithinPageClick(event, action.href)}
                className={TOPBAR_BUTTON}
              >
                <Plus className="size-5" strokeWidth={1.6} aria-hidden="true" />
              </Link>
            ) : null}
          </div>
        </header>
        <Dialog.Portal>
          <Dialog.Overlay className="portal-backdrop fixed inset-0 z-40 bg-scrim" />
          <Dialog.Content
            aria-describedby={undefined}
            className="portal-drawer fixed inset-y-0 left-0 z-50 flex w-[calc(17.5rem+env(safe-area-inset-left))] max-w-[85vw] flex-col border-r border-border bg-background pl-[calc(0.75rem+env(safe-area-inset-left))] pr-3 pb-[calc(2.125rem+env(safe-area-inset-bottom))] pt-[calc(0.25rem+env(safe-area-inset-top))] shadow-drawer focus:outline-none"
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
      <div className="app-content min-w-0 flex-1">{children}</div>
    </TopBarContext.Provider>
  );
}
