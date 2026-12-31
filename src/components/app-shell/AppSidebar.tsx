"use client";

import { useCommunityMember } from "@/components/app-shell/CommunityMember";
import { CommunityBoards, currentBoardKey, type SidebarChannel } from "./CommunityBoards";
import { useCommunityUnreadCount } from "@/components/community/CommunityUnread";
import { useTabLocation } from "./tabs/tab-location";
import { PortalLogoMark } from "@/components/brand/PortalLogoMark";
import { PortalWordmark } from "@/components/brand/PortalWordmark";
import { createContext, useCallback, useContext, useEffect, useId, useLayoutEffect, useRef, useState, useSyncExternalStore, type ReactNode } from "react";
import { useLinkStatus } from "next/link";
import Link from "@/components/ui/app-link";
import { usePathname, useSearchParams } from "next/navigation";
import * as Dialog from "@radix-ui/react-dialog";
import { Bell, ChevronDown, ChevronLeft, Columns2, Eye, History, Menu, Plus, X, type LucideIcon } from "lucide-react";
import { communityHeaderActions, resolveCommunityBoardType } from "@/lib/community-location";
import { normalizeDocumentSearchQuery } from "@/lib/document-search-query";
import { LessonToolsButton } from "@/components/notes/LessonToolsButton";
import { resolveRouteSkeletonKind } from "@/components/ui/route-skeleton-kind";
import { LayoutLink } from "@/components/ui/layout-link";
import { PanelToggle } from "@/components/ui/PanelToggle";
import { PaneHost } from "./panes/PaneHost";
import { SkeletonBar, SkeletonText } from "@/components/ui/skeleton";
import { ButtonSpinner } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { AccountMenu } from "./AccountMenu";
import { warmLinks } from "./IntentPrefetch";
import type { WorkMenuActions } from "./tabs/WorkTabBar";
import { CreateMenu, CreateMenuPlaceholder } from "./CreateMenu";
import { useLayoutLocation } from "./LoadingRole";
import { workResource, type WorkFlags } from "./tabs/tab-state";
import { useOptionalPanelPreferences } from "./PanelPreferencesProvider";
import { useMobileTopBarScroll } from "./mobile-topbar";
import { RailTooltip } from "./RailTooltip";
import { writePanelPreference } from "./panel-preferences";
import {
  visibleNavItems,
  WORK_BADGE_NAV_ID,
  formatWorkBadge,
  accountMenuLocation,
  navigateWithinPage,
  resolveActiveNavItem,
  resolveMobileTopBar,
  type AppRole,
  type MobileTopBarConfig,
} from "./navigation";

type TopBarOverride = Partial<MobileTopBarConfig> & {
  /** 위쪽 막대 오른쪽에 화면이 직접 두는 조작(더 보기 메뉴·저장 상태 등). */
  actions?: ReactNode;
  /** 제목 자리를 비우고 오른쪽 조작만 둘 때(노트 편집처럼) true. */
  hideTitle?: boolean;
  /** 제목 글자 대신 둘 조작(학생 상세의 학생 고르기처럼). */
  titleSlot?: ReactNode;
  returnToPrimary?: () => void;
};

const TopBarContext = createContext<((owner: string, override: TopBarOverride | null) => void) | null>(null);

function createTopBarStore() {
  let current: { owner: string; override: TopBarOverride } | null = null;
  const listeners = new Set<() => void>();
  return {
    read: () => current?.override ?? null,
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => { listeners.delete(listener); };
    },
    write(owner: string, override: TopBarOverride | null) {
      if (!override && current?.owner !== owner) return;
      current = override ? { owner, override } : null;
      for (const listener of listeners) listener();
    },
  };
}

const emptyTopBarStore = { read: () => null, subscribe: () => () => {} };

/**
 * 화면이 좁은 화면 위쪽 막대의 제목·뒤로·오른쪽 조작을 덮어쓴다. 넓은 화면에서는 아무것도 그리지 않는다.
 * 서버 렌더링 때는 주소에서 정한 기본값이 보이고, 연결된 뒤 이 값으로 바뀐다.
 */
export function MobileTopBar(props: TopBarOverride) {
  const owner = useId();
  const register = useContext(TopBarContext);
  const tab = useTabLocation();
  const setOverride = tab && !tab.active ? null : register;
  const { title, back, create, actions, hideTitle, titleSlot } = props;
  const backHref = back?.href;
  const backLabel = back?.label;
  useLayoutEffect(() => {
    if (!setOverride) return;
    setOverride(owner, {
      title,
      back: backHref && backLabel ? { href: backHref, label: backLabel } : undefined,
      create,
      actions,
      hideTitle,
      titleSlot,
    });
  }, [setOverride, owner, title, backHref, backLabel, create, actions, hideTitle, titleSlot]);
  useLayoutEffect(() => () => setOverride?.(owner, null), [owner, setOverride]);
  return null;
}

function handleWithinPageClick(event: React.MouseEvent<HTMLAnchorElement>, href: string, onNavigate?: () => void) {
  onNavigate?.();
  if (event.defaultPrevented || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
  if ((href === "/dashboard/admin" || href.startsWith("/dashboard/admin?")) &&
      (event.currentTarget.closest("[data-work-admin-navigation]") || document.querySelector("[data-work-admin-navigation]"))) return;
  if (navigateWithinPage(href)) event.preventDefault();
}

/** 메뉴 목록 바로 아래 한 줄. 단축키나 탭 막대 없이도 두 번째 화면을 여는 선택기로 간다. */
function WorkLaunchRow({ menu, isRail, iconClassName, className }: { menu?: WorkMenuActions | null; isRail: boolean; iconClassName: string; className: string }) {
  const label = menu?.canSplit ? "나란히 보기" : "새 작업 탭";
  return (
    <RailTooltip enabled={isRail} label={label} className={isRail ? undefined : "w-full"}>
      <button
        type="button"
        data-work-launch-row=""
        aria-disabled={menu ? undefined : true}
        onClick={() => menu?.beside()}
        className={cn(
          "flex shrink-0 items-center text-left text-muted-foreground transition-colors duration-[var(--duration-fast)] hover:bg-plate-hi hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring motion-reduce:transition-none",
          !isRail && "w-full",
          className,
        )}
      >
        <Plus className={cn("shrink-0", iconClassName)} strokeWidth={1.6} aria-hidden="true" />
        <span className={isRail ? "sr-only" : "flex-1 truncate"}>{label}</span>
      </button>
    </RailTooltip>
  );
}

/** 메뉴 줄 끝의 작은 키. 링크 안이 아니라 옆에 두고, 마우스 기기에서는 줄에 올리거나 초점이 들어올 때만 보인다. */
function WorkLaunchKey({ menu, label, href }: { menu?: WorkMenuActions | null; label: string; href: string }) {
  const Icon = menu?.canSplit ? Columns2 : Plus;
  const name = menu?.canSplit ? `${label} 옆에 열기` : `${label} 새 작업 탭으로 열기`;
  return (
    <button
      type="button"
      aria-label={name}
      title={name}
      aria-disabled={menu ? undefined : true}
      onClick={() => menu?.launch(href)}
      className="flex size-11 shrink-0 items-center justify-center text-muted-foreground hover:bg-plate-key hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring fine-hover:size-8 fine-hover:opacity-0 fine-hover:group-focus-within/nav:opacity-100 fine-hover:group-hover/nav:opacity-100"
    >
      <Icon className="size-4" strokeWidth={1.6} aria-hidden="true" />
    </button>
  );
}

/** 메뉴 아이콘. 그 메뉴로 이동을 기다리는 동안 같은 자리에 회전 표시를 둔다. */
function NavIcon({ Icon, className }: { Icon: LucideIcon; className: string }) {
  const { pending } = useLinkStatus();
  if (pending) return <ButtonSpinner className={className} />;
  return <Icon className={cn("shrink-0", className)} strokeWidth={1.6} aria-hidden="true" />;
}

function SidebarNav({
  id,
  pending,
  adminWorkspaceEnabled = false,
  workTabsEnabled = false,
  workFlags,
  workMenu,
  role,
  variant,
  collapsed = false,
  workCount,
  channels = [],
  guideHidden,
  onNavigate,
}: {
  id?: string;
  adminWorkspaceEnabled?: boolean;
  workTabsEnabled?: boolean;
  workFlags?: WorkFlags;
  workMenu?: WorkMenuActions | null;
  role: AppRole;
  pending?: boolean;
  variant: "desktop" | "drawer";
  collapsed?: boolean;
  channels?: SidebarChannel[];
  workCount?: number | null;
  guideHidden?: boolean;
  onNavigate?: () => void;
}) {
  const location = useLayoutLocation(role);
  const member = useCommunityMember();
  const activeId = resolveActiveNavItem(role, location);
  const workBadge = role === "admin" ? formatWorkBadge(workCount) : null;
  const unreadCount = useCommunityUnreadCount();
  const communityBadge = formatWorkBadge(unreadCount);
  const isRail = variant === "desktop" && collapsed;
  const boardsId = useId();
  const preferences = useOptionalPanelPreferences();
  const [localFolded, setLocalFolded] = useState(false);
  const folded = preferences?.boardsFolded ?? localFolded;
  const setFolded = preferences?.setBoardsFolded ?? setLocalFolded;
  // 작업 탭 안에서 게시판만 바꾸면 탭의 주소가 브라우저 주소보다 먼저 바뀔 수 있다.
  const params = workMenu?.communityHref ? new URL(workMenu.communityHref, "https://portal.invalid").searchParams : location.searchParams;
  // 채널을 받기 전에는 기본 게시판이 첫 채널인지 믹스셋인지 아직 모른다.
  const awaitingDefault = pending && location.pathname === "/community" && !params.get("boardType");
  const currentBoard = isRail || folded || awaitingDefault ? null : currentBoardKey(location.pathname, params, channels);
  const navRef = useRef<HTMLElement>(null);
  // 서랍을 연 사람은 곧 메뉴를 고른다. 터치에는 머무는 동작이 없어 열릴 때 한꺼번에 미리 받는다.
  useEffect(() => {
    if (variant === "drawer" && !pending && navRef.current) warmLinks(navRef.current.querySelectorAll("a[href]"));
  }, [pending, variant]);

  return (
    <nav
      ref={navRef}
      id={id}
      data-warm-links=""
      data-work-admin-navigation={adminWorkspaceEnabled ? "" : undefined}
      aria-label="주요 메뉴"
      className={cn(
        "flex min-h-0 flex-1 flex-col gap-0.5 overflow-y-auto overscroll-contain touch:gap-2",
        variant === "drawer" && "mt-3",
        isRail && "w-full items-center gap-1",
      )}
    >
      {visibleNavItems(role, { member, guideHidden: (member || !pending) && guideHidden }).map(({ id: itemId, label, href, Icon }) => {
        const community = itemId === "community" && !isRail;
        const active = itemId === activeId;
        const current = active && !(community && currentBoard);
        const size = isRail
          ? "size-11 justify-center p-0"
          : variant === "desktop"
            ? "h-11 gap-2.5 px-2 text-body fine-hover:h-8"
            : "h-11 gap-3 px-3 text-md";
        // 가이드의 열람 대상이 정해지기 전에는 이름·링크 없이 한 줄만 둔다.
        if (pending && guideHidden && itemId === "guide") {
          return (
            <span key={itemId} className={cn("flex shrink-0 items-center", size)}>
              <SkeletonBar className={isRail ? "size-4" : "h-3 w-[4.5rem]"} />
            </span>
          );
        }
        const badge = itemId === WORK_BADGE_NAV_ID ? workBadge : itemId === "community" && communityBadge
          ? { text: communityBadge.text, label: `새 글·댓글 ${unreadCount}건` } : null;
        const tooltipLabel = badge ? `${label} · ${badge.text}` : label;
        // 레일에는 자리가 없고, 지금 보는 메뉴를 그 옆에 또 열 일은 없다.
        // 스위치에 따라 작업으로 열 수 없는 메뉴에도 두지 않는다.
        const opensInWork = workTabsEnabled && !isRail && (!workFlags || workResource(href, workFlags) !== null);
        const launchable = opensInWork && !active;
        const link = (
          <RailTooltip
            key={itemId}
            enabled={isRail}
            label={tooltipLabel}
            className={isRail ? undefined : launchable || community ? "min-w-0 flex-1" : "w-full"}
          >
            <Link
              prefetch={pending ? false : undefined}
              href={href}
              aria-current={current ? "page" : undefined}
              data-work-launch=""
              onClick={(event) => handleWithinPageClick(event, href, onNavigate)}
              className={cn(
                "relative flex shrink-0 items-center transition-colors duration-[var(--duration-fast)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring motion-reduce:transition-none",
                !isRail && "w-full",
                size,
                // 현재 메뉴: 키 바탕 + 왼쪽 2px 빨강 막대(캔버스 FamilyLook1217, 빨강은 현재 위치에만). 서랍·레일 메뉴도 같다.
                community
                  ? active ? "pl-0 font-medium text-foreground" : "pl-0 text-secondary-foreground group-hover/nav:text-foreground"
                  : active
                  ? "bg-muted font-medium text-foreground before:absolute before:inset-y-0 before:left-0 before:w-0.5 before:bg-highlight"
                  : launchable ? "text-secondary-foreground group-hover/nav:text-foreground" : "text-secondary-foreground hover:bg-plate-hi hover:text-foreground",
              )}
            >
              {community ? null : <NavIcon Icon={Icon} className={isRail || variant === "drawer" ? "size-[18px]" : "size-4"} />}
              <span className={isRail ? "sr-only" : "flex-1 truncate"}>{label}</span>
              {badge ? (
                <span
                  role="img"
                  aria-label={badge.label}
                  className={cn(
                    "inline-flex shrink-0 items-center justify-center rounded-full bg-foreground font-mono font-normal text-background",
                    isRail
                      ? "absolute right-0.5 top-0.5 h-4 min-w-4 px-1 text-[11px] leading-none"
                      : "h-5 min-w-5 px-1.5 text-[11px]",
                    // 지금 보는 메뉴에는 열기 키가 없다. 그 키 자리(WorkLaunchKey와 같은 폭)를 비워 배지가 늘 같은 곳에 있게 한다.
                    active && opensInWork && "mr-11 fine-hover:mr-8",
                  )}
                >
                  {badge.text}
                </span>
              ) : null}
            </Link>
          </RailTooltip>
        );
        if (community) {
          return (
            <div key={itemId} className="w-full shrink-0">
              <div className={cn("group/nav relative flex items-center", current
                ? "bg-muted before:absolute before:inset-y-0 before:left-0 before:w-0.5 before:bg-highlight"
                : "hover:bg-plate-hi")}>
                <button
                  type="button"
                  aria-label={folded ? "커뮤니티 게시판 펼치기" : "커뮤니티 게시판 접기"}
                  aria-expanded={!folded}
                  aria-controls={boardsId}
                  onClick={() => setFolded(!folded)}
                  className="flex size-11 shrink-0 items-center justify-center text-secondary-foreground hover:bg-plate-key hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring md:fine-hover:mr-0.5 md:fine-hover:size-8"
                >
                  <ChevronDown aria-hidden="true" strokeWidth={1.6} className={cn("size-4", folded && "-rotate-90")} />
                </button>
                {link}
                {launchable ? <WorkLaunchKey menu={pending ? null : workMenu} label={label} href={href} /> : null}
              </div>
              <CommunityBoards id={boardsId} folded={folded} current={currentBoard} channels={channels} pending={pending} onNavigate={onNavigate} />
            </div>
          );
        }
        return launchable ? (
          <div key={itemId} className="group/nav flex w-full shrink-0 items-center hover:bg-plate-hi">
            {link}
            <WorkLaunchKey menu={pending ? null : workMenu} label={label} href={href} />
          </div>
        ) : link;
      })}
      {workTabsEnabled ? <WorkLaunchRow menu={workMenu} isRail={isRail} iconClassName={isRail || variant === "drawer" ? "size-[18px]" : "size-4"} className={isRail
        ? "size-11 justify-center p-0"
        : variant === "desktop" ? "h-11 gap-2.5 px-2 text-body fine-hover:h-8" : "h-11 gap-3 px-3 text-md"} /> : null}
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
  collapsed = false,
  workMenu,
}: {
  role: AppRole;
  displayName: string;
  ownerId: string;
  accountEmail: string | null;
  canDeleteAccount: boolean;
  variant: "desktop" | "drawer";
  collapsed?: boolean;
  workMenu?: WorkMenuActions | null;
}) {
  const initial = Array.from(displayName.trim())[0] ?? (role === "admin" ? "S" : "학");
  const isRail = variant === "desktop" && collapsed;
  const location = useLayoutLocation(role);
  return (
    <AccountLayout variant={variant} role={role} initial={initial} displayName={displayName} collapsed={isRail}>
      <AccountMenu
        ownerId={ownerId}
        accountEmail={accountEmail}
        canDeleteAccount={canDeleteAccount}
        isAdmin={role === "admin"}
        workMenu={workMenu}
        size={variant === "drawer" ? "touch" : isRail ? "rail" : "md"}
        avatarInitial={isRail ? initial : undefined}
        tooltipLabel={isRail ? `${displayName} · 계정 메뉴` : undefined}
        currentLocation={accountMenuLocation(role, location.pathname)}
      />
    </AccountLayout>
  );
}

export function AccountLayout({ variant, role, initial, displayName, collapsed = false, children }: {
  variant: "desktop" | "drawer";
  role: AppRole;
  initial?: ReactNode;
  displayName?: ReactNode;
  collapsed?: boolean;
  children?: ReactNode;
}) {
  const member = useCommunityMember();
  if (variant === "desktop" && collapsed) {
    return (
      <div className="mt-auto flex shrink-0 items-center justify-center pt-1">
        {children ?? (
          <span className="inline-flex size-11 items-center justify-center">
            <span
              aria-hidden="true"
              className="flex size-7 shrink-0 items-center justify-center rounded-full bg-selected text-xs font-semibold text-secondary-foreground"
            >
              {initial}
            </span>
          </span>
        )}
      </div>
    );
  }
  return (
    <div
      className={cn(
        "mt-auto flex shrink-0 items-center",
        // 메뉴와 계정 줄은 선 없이 틈과 위치(mt-auto)로만 나눈다(패밀리룩: 1px 선 대신 톤·틈).
        variant === "desktop" ? "gap-2.5 p-2" : "gap-3 pl-2 pt-3",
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
        <span className={cn("truncate font-medium", variant === "desktop" ? "text-ui" : "text-body")}>{displayName ?? <SkeletonText className="w-16" />}</span>
        {role === "admin" ? null : <span className="text-xs text-muted-foreground">{member ? "커뮤니티 멤버" : "학생"}</span>}
      </span>
      {children ?? <span className="inline-flex size-11 items-center justify-center fine-hover:size-8"><SkeletonBar className="h-2 w-4" /></span>}
    </div>
  );
}

function Brand({ size, role, collapsed = false, onNavigate, pending }: {
  pending?: boolean;
  size: "desktop" | "drawer";
  role: AppRole;
  collapsed?: boolean;
  onNavigate?: () => void;
}) {
  const isRail = size === "desktop" && collapsed;
  return (
    <Link
      // 역할별 첫 화면으로 바로 간다("/"는 proxy redirect를 한 번 더 거친다).
      prefetch={pending ? false : undefined}
      href={role === "admin" ? "/dashboard/admin" : "/dashboard/student"}
      onClick={onNavigate}
      className={cn(
        "flex items-center focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
        isRail
          ? "size-11 shrink-0 justify-center p-0 hover:bg-plate-key"
          : size === "desktop"
            ? "min-w-0 shrink gap-2.5 px-2 py-1 touch:min-h-11"
            : "h-[3.25rem] gap-2.5 pl-2",
      )}
    >
      <PortalLogoMark size={size === "desktop" ? 24 : 28} className="shrink-0" />
      <PortalWordmark className={isRail ? "sr-only" : size === "desktop" ? "text-body" : "text-md"} />
    </Link>
  );
}

/**
 * 셸 안 화면 영역. 안쪽 스크롤 영역(h-app 화면·업무함)에 든 화면 읽기용 숨은 상자(sr-only, position:absolute)는
 * 위치 기준 조상이 없으면 문서 기준으로 목록 끝 자리에 놓여 문서를 늘렸다. 끝까지 내리면 셸 전체가 밀려 아래에
 * 바탕색 띠가 드러났다(2026-12-17). relative로 기준을 이 영역에 두고 overflow:clip으로 영역 밖 넘침이 문서 높이에
 * 들어가지 않게 한다. clip은 스크롤 영역을 만들지 않아 안쪽 sticky(작성 화면 아래 막대)는 그대로 화면에 붙는다.
 */
export const APP_CONTENT_CLASS = "app-content relative min-w-0 flex-1 overflow-clip";

export const TOPBAR_BUTTON =
  "flex size-11 shrink-0 items-center justify-center text-foreground hover:bg-plate-key focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring";

export function CommunityNoticeButton({ onOpen }: { onOpen?: () => void }) {
  return (
    <button type="button" className={TOPBAR_BUTTON} aria-label="알림 보내기" onClick={onOpen}>
      <Bell className="size-5" strokeWidth={1.6} aria-hidden="true" />
    </button>
  );
}

/**
 * 로그인한 모든 화면의 골격(Sidebar·MobileSpec·MobileMenu 보드). 넓은 화면은 240px 사이드바(접으면 64px 아이콘 레일),
 * 좁은 화면은 52px 위쪽 막대와 왼쪽에서 열리는 280px 메뉴 서랍이다. 서랍 닫기는 데스크톱 선호를 바꾸지 않는다.
 */
export function AppSidebar({
  role,
  displayName,
  ownerId,
  accountEmail = null,
  canDeleteAccount,
  workCount = null,
  channels,
  guideHidden = false,
  initialNavRail = false,
  noteEditingEnabled = false,
  workTabsEnabled = false,
  workSplitEnabled = false,
  workDocumentsEnabled = false,
  workMemosEnabled = false,
  adminWorkspaceEnabled = false,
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
  channels?: SidebarChannel[];
  /** Stann 업무함 처리할 일 수(검토 대기 제출 + 답변 대기 질문). 학생은 null. */
  workCount?: number | null;
  /** PanelPreferencesProvider 밖 단독 렌더 시 초기 레일 접기 상태. */
  initialNavRail?: boolean;
  noteEditingEnabled?: boolean;
  workTabsEnabled?: boolean;
  workSplitEnabled?: boolean;
  workDocumentsEnabled?: boolean;
  workMemosEnabled?: boolean;
  adminWorkspaceEnabled?: boolean;
  pendingPage: ReactNode;
  children: ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const [workTabSlot, setWorkTabSlot] = useState<HTMLDivElement | null>(null);
  const [workMenu, setWorkMenu] = useState<WorkMenuActions | null>(null);
  const [topBar] = useState(createTopBarStore);
  const [referenceOverride, setReferenceOverride] = useState<TopBarOverride | null>(null);
  const updateReferenceTopBar = useCallback((back: (() => void) | null) => {
    setReferenceOverride(back ? { hideTitle: true, create: false, returnToPrimary: back } : null);
  }, []);
  const pathname = usePathname();
  const search = useSearchParams()?.toString() ?? "";
  const panelPreferences = useOptionalPanelPreferences();
  const [localNavRail, setLocalNavRail] = useState(initialNavRail);
  const workFlags: WorkFlags = { role, member: useCommunityMember(), guideClosed: guideHidden, documents: workDocumentsEnabled, memos: workMemosEnabled, admin: adminWorkspaceEnabled };
  const navRail = panelPreferences ? panelPreferences.navRail : localNavRail;
  const toggleNavRail = useCallback(() => {
    if (panelPreferences) {
      panelPreferences.toggleNavRail();
      return;
    }
    setLocalNavRail((previous) => {
      const next = !previous;
      writePanelPreference("navRail", next);
      return next;
    });
  }, [panelPreferences]);

  // 경로가 바뀌면(메뉴 링크로 이동하면) 모바일 메뉴를 닫는다. 렌더 중 이전 경로와 비교해 바로 맞춘다.
  useEffect(() => {
    const close = () => setOpen(false);
    window.addEventListener("portal:work-launch", close);
    return () => window.removeEventListener("portal:work-launch", close);
  }, []);
  const [openedPathname, setOpenedPathname] = useState(pathname);
  if (openedPathname !== pathname) {
    setOpenedPathname(pathname);
    setOpen(false);
  }

  return (
    <TopBarContext.Provider value={topBar.write}>
      <DesktopSidebar
        role={role}
        adminWorkspaceEnabled={adminWorkspaceEnabled}
        workTabsEnabled={workTabsEnabled}
        workFlags={workFlags}
        workMenu={workMenu}
        guideHidden={guideHidden}
        channels={channels}
        workCount={workCount}
        collapsed={navRail}
        onToggleCollapse={toggleNavRail}
        create={<CreateMenu role={role} ownerId={ownerId} displayName={displayName} variant="sidebar" collapsed={navRail} />}
      >
        <AccountRow
          role={role}
          displayName={displayName}
          ownerId={ownerId}
          accountEmail={accountEmail}
          canDeleteAccount={canDeleteAccount}
          variant="desktop"
          workMenu={workMenu}
          collapsed={navRail}
        />
      </DesktopSidebar>

      <Dialog.Root open={open} onOpenChange={setOpen}>
        <ShellTopBar
          role={role}
          store={topBar}
          override={referenceOverride}
          workTabSlot={workTabsEnabled ? setWorkTabSlot : undefined}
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
                className="-mr-1 flex size-11 items-center justify-center text-secondary-foreground hover:bg-plate-key hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <X className="size-[18px]" strokeWidth={1.6} aria-hidden="true" />
              </Dialog.Close>
            </div>
            <SidebarNav role={role} adminWorkspaceEnabled={adminWorkspaceEnabled} workTabsEnabled={workTabsEnabled} workFlags={workFlags} workMenu={workMenu} variant="drawer" channels={channels} workCount={workCount} guideHidden={guideHidden} onNavigate={() => setOpen(false)} />
            <AccountRow role={role} displayName={displayName} ownerId={ownerId} accountEmail={accountEmail} canDeleteAccount={canDeleteAccount} variant="drawer" workMenu={workMenu} />
          </Dialog.Content>
        </Dialog.Portal>
      </Dialog.Root>

      {/* app-content: 미니 플레이어 아래 여백을 셸 안에서 갖는다(player.css). APP_CONTENT_CLASS가 문서 스크롤을 막는다. */}
      <PaneHost
        key={`${role}:${ownerId}`}
        actorId={ownerId}
        className={APP_CONTENT_CLASS}
        fallback={pendingPage}
        role={role}
        guideHidden={guideHidden}
        enabled={role === "admin"}
        noteEditingEnabled={noteEditingEnabled}
        workTabsEnabled={workTabsEnabled}
        workSplitEnabled={workSplitEnabled}
        workDocumentsEnabled={workDocumentsEnabled}
        workMemosEnabled={workMemosEnabled}
        adminWorkspaceEnabled={adminWorkspaceEnabled}
        search={search}
        workTabSlot={workTabSlot}
        onWorkMenu={setWorkMenu}
        pathname={pathname ?? ""}
        onCompactReference={updateReferenceTopBar}
        onFoldSidebar={navRail ? undefined : toggleNavRail}
      >
        {children}
      </PaneHost>
    </TopBarContext.Provider>
  );
}

/** 계정과 숫자를 기다리는 동안에도 같은 메뉴·폭과 현재 위치를 쓴다. */
export function DesktopSidebar({ role, adminWorkspaceEnabled = false, workTabsEnabled = false, workFlags, workMenu, guideHidden, workCount, channels, pending, collapsed = false, onToggleCollapse, create, children }: {
  role: AppRole;
  adminWorkspaceEnabled?: boolean;
  workTabsEnabled?: boolean;
  workFlags?: WorkFlags;
  workMenu?: WorkMenuActions | null;
  guideHidden?: boolean;
  channels?: SidebarChannel[];
  workCount?: number | null;
  pending?: boolean;
  /** true면 64px 아이콘 레일, false면 240px 전체 메뉴. */
  collapsed?: boolean;
  onToggleCollapse?: () => void;
  /** 메뉴 위 "+ 만들기"(캔버스 Simplify1216 ⑤). 계정 확인 전에는 같은 자리의 빈 모양을 둔다. */
  create?: ReactNode;
  children: ReactNode;
}) {
  const navId = useId();
  const toggleLabel = collapsed ? "메뉴 펼치기" : "메뉴 접기";
  return (
    <aside
      aria-label="사이드바"
      data-nav-rail={collapsed ? "collapsed" : "expanded"}
      inert={pending}
      aria-hidden={pending}
      className={cn(
        "sticky top-[var(--student-view-band,0px)] hidden h-[calc(100dvh-var(--student-view-band,0px))] w-[var(--app-sidebar-width)] shrink-0 flex-col bg-sidebar transition-[width] duration-[var(--duration-standard)] ease-studio motion-reduce:transition-none md:flex",
        collapsed ? "items-center gap-3 px-2.5 py-3" : "gap-6 px-3 py-4",
      )}
    >
      <div className={cn("flex shrink-0", collapsed ? "flex-col items-center gap-1" : "items-center justify-between gap-1")}>
        <RailTooltip enabled={collapsed} label="Portal - Stann" className={collapsed ? undefined : "min-w-0"}>
          <Brand role={role} size="desktop" collapsed={collapsed} pending={pending} />
        </RailTooltip>
        <RailTooltip enabled={collapsed} label={toggleLabel}>
          <PanelToggle
            side="left"
            expanded={!collapsed}
            controls={navId}
            size={collapsed ? "rail" : "default"}
            label={toggleLabel}
            onClick={onToggleCollapse}
            disabled={pending}
          />
        </RailTooltip>
      </div>
      <div className={cn("flex shrink-0 flex-col", collapsed ? "items-center" : "-mb-3")}>
        {create ?? <CreateMenuPlaceholder variant="sidebar" collapsed={collapsed} />}
      </div>
      <SidebarNav adminWorkspaceEnabled={adminWorkspaceEnabled} workTabsEnabled={workTabsEnabled} workFlags={workFlags} workMenu={workMenu} id={navId} role={role} variant="desktop" collapsed={collapsed} channels={channels} workCount={workCount} guideHidden={guideHidden} pending={pending} />
      {children}
    </aside>
  );
}

export function ShellTopBar({ role, override: preferredOverride, pending, create, workTabSlot, store = emptyTopBarStore }: {
  role: AppRole;
  override?: TopBarOverride | null;
  workTabSlot?: (node: HTMLDivElement | null) => void;
  pending?: boolean;
  store?: Pick<ReturnType<typeof createTopBarStore>, "read" | "subscribe">;
  /** 오른쪽 +가 여는 "+ 만들기" 목록(사이드바 버튼과 같은 목록, 캔버스 Simplify1216 ⑤). */
  create?: ReactNode;
}) {
  // Publishing document actions only updates this subscriber, so the form cannot render itself in a loop.
  const hasUnread = useCommunityUnreadCount() > 0;
  const registered = useSyncExternalStore(store.subscribe, store.read, emptyTopBarStore.read);
  const override = preferredOverride ?? registered;
  const location = useLayoutLocation(role);
  const barRef = useMobileTopBarScroll(`${location.pathname}?${location.searchParams}`, pending);
  const routeTopBar = resolveMobileTopBar(role, location);
  const title = override?.title ?? routeTopBar.title;
  const back = override?.back ?? routeTopBar.back;
  const kind = override ? null : resolveRouteSkeletonKind(location.pathname, location.searchParams);
  const board = kind === "community" ? communityHeaderActions(
    role === "admin",
    resolveCommunityBoardType(location.searchParams.get("boardType")),
    Boolean(normalizeDocumentSearchQuery(location.searchParams.get("q") ?? undefined)),
  ) : null;
  // 화면이 정하면(true·false) 그 값, 아니면 주소 기본값. 커뮤니티 게시판에 쓸 수 없으면 숨긴다.
  const showCreate = board?.canWrite === false ? false : override?.create ?? routeTopBar.create ?? false;
  const editor = kind === "note" || kind === "guide-edit";
  const student = kind === "student-detail" || kind === "student-notes";
  const titlePending = student || kind === "archived-detail" || kind === "post";
  const menuPending = student || kind === "post" || kind === "qna-thread" || kind === "assignment";
  const lessonTools = role === "admin" && (kind === "note" || kind === "new-note");

  return (
    <header ref={barRef} data-app-topbar="" inert={pending} aria-hidden={pending} className="sticky top-[var(--student-view-band,0px)] z-30 box-content flex h-[3.25rem] shrink-0 pt-[var(--app-safe-top,env(safe-area-inset-top))] items-center justify-between gap-1 bg-panel px-1 md:hidden">
      {override?.returnToPrimary ? (
        <button type="button" onClick={override.returnToPrimary} className={cn(TOPBAR_BUTTON, "w-auto gap-1 px-2 text-ui")}>
          <ChevronLeft className="size-5" strokeWidth={1.6} aria-hidden="true" />
          편집 노트 보기
        </button>
      ) : back ? (
        <LayoutLink
          href={pending ? undefined : back.href}
          aria-label={back.label}
          onClick={(event) => handleWithinPageClick(event, back.href)}
          className={TOPBAR_BUTTON}
        >
          <ChevronLeft className="size-5" strokeWidth={1.6} aria-hidden="true" />
        </LayoutLink>
      ) : (
        <Dialog.Trigger className={cn(TOPBAR_BUTTON, "relative")} aria-label={hasUnread ? "메뉴 열기, 새 커뮤니티 소식 있음" : "메뉴 열기"}>
          {hasUnread ? <span aria-hidden="true" className="absolute right-2 top-2 size-1.5 rounded-full bg-foreground" /> : null}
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
      {workTabSlot ? <div ref={workTabSlot} className="shrink-0 empty:hidden" /> : null}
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
        {/* 오른쪽 +는 화면마다 다른 곳으로 가지 않고 "+ 만들기" 목록을 연다. 화면이 +를 숨기면(false) 두지 않는다. */}
        {showCreate ? create ?? <CreateMenuPlaceholder variant="topbar" /> : null}
      </div>
    </header>
  );
}
