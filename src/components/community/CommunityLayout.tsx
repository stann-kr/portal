"use client";

import { useId } from "react";
import Link from "next/link";
import type { ReactNode } from "react";
import { Bell, ClipboardList, Plus, Settings2 } from "lucide-react";
import { ActiveTabRow } from "@/components/ui/active-tab-row";
import { Button, buttonClassName } from "@/components/ui/button";
import { DocumentSearchInput } from "@/components/ui/document-search-input";
import { LayoutLink } from "@/components/ui/layout-link";
import { SkeletonText } from "@/components/ui/skeleton";
import { SoftGetForm } from "@/components/ui/soft-get-form";
import { COMMUNITY_BOARD_LABELS, communityHeaderActions, type CommunityBoardType } from "@/lib/community-location";
import { cn } from "@/lib/utils";
import { PendingPosts } from "./CommunityPostRow";

/** 채널이 아닌 게시판. 자유 게시판은 채널(#)로 바로 고른다. */
const BOARD_LINKS: readonly CommunityBoardType[] = ["ANNOUNCEMENT", "FEEDBACK"];

/** 게시판 줄의 현재 항목. 설문(SURVEY)은 게시물이 아니라 따로 있는 화면(`/community/surveys`)이다. */
export type CommunityLayoutTab = CommunityBoardType | "SURVEY";
export const COMMUNITY_SURVEYS_HREF = "/community/surveys";

/**
 * 게시판 한 줄의 항목. 새로고침·새 탭에서도 같은 위치를 여는 주소를 갖는다.
 * onSelect가 있으면 클릭은 화면 안에서 바꾸고, 없으면(설문 화면과 오가는 링크) 앱 안 이동을 한다.
 */
function BoardLink({ href, active, onSelect, children }: { href: string; active: boolean; onSelect?: () => void; children: ReactNode }) {
  return (
    <Link
      prefetch={false}
      href={href}
      // 클릭은 서버 이동 없이 화면 안에서 바꾸므로 위쪽 진행 막대를 켜지 않는다(목록 skeleton이 대신 보인다).
      data-progress-skip={onSelect ? "" : undefined}
      aria-current={active ? "page" : undefined}
      onClick={(event) => {
        if (!onSelect || event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
        event.preventDefault();
        if (!active) onSelect();
      }}
      className={cn(
        "flex h-11 shrink-0 items-center whitespace-nowrap px-3 transition-colors duration-[var(--duration-fast)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring motion-reduce:transition-none touch:min-w-11 touch:justify-center md:fine-hover:h-9",
        active
          ? "bg-primary font-medium text-primary-foreground"
          : "bg-plate-key text-secondary-foreground hover:bg-plate-key-hi hover:text-foreground",
      )}
    >
      {children}
    </Link>
  );
}

function communityHref(boardType: CommunityBoardType, category: string): string {
  const params = new URLSearchParams({ boardType });
  if (boardType === "GENERAL" && category) params.set("category", category);
  return `/community?${params.toString()}`;
}

type BoardData = {
  categories: { id: string; slug: string; name: string }[];
  activeCategory: string;
  requestedKey: string | null;
  trashHref: string;
  newPostHref: string;
  /** 게시판을 화면 안에서 바꾼다. 없으면(설문 화면) 게시판 링크가 그 목록으로 이동한다. */
  changeLocation?: (board: CommunityBoardType, category?: string) => void;
  onSendNotice?: () => void;
};

export function CommunityLayout({ isAdmin, activeTab, query, data, topBar, children }: {
  isAdmin: boolean;
  activeTab: CommunityLayoutTab;
  query: string;
  data?: BoardData;
  topBar?: ReactNode;
  children?: ReactNode;
}) {
  const searchInputId = useId();
  const { categories = [], activeCategory = "", requestedKey, trashHref, newPostHref } = data ?? {};
  const currentCat = categories.find((c) => c.slug === activeCategory);
  const surveys = activeTab === "SURVEY";
  const { canWrite, canSendNotice } = surveys ? { canWrite: false, canSendNotice: false } : communityHeaderActions(
    isAdmin, activeTab, Boolean(query), Boolean(data && activeTab === "GENERAL" && !categories.length),
  );
  const changeLocation = data?.changeLocation;
  const select = (board: CommunityBoardType, category?: string) => (changeLocation ? () => changeLocation(board, category) : undefined);
  return (
    <div className="px-5 pb-8 md:px-[clamp(20px,4.5vw,64px)] md:pb-20 md:pt-14">
      {topBar}
      <div className="flex max-w-[880px] flex-col md:gap-6 md:mx-auto">
        <header className="flex flex-wrap items-end justify-between gap-4">
          <h1 className="sr-only md:not-sr-only md:text-display md:font-semibold md:tracking-display">커뮤니티</h1>
          <div className="hidden gap-2 md:flex">
            {surveys ? (isAdmin ? (
              <LayoutLink href={data ? `${COMMUNITY_SURVEYS_HREF}/new` : undefined} className={buttonClassName({ className: "gap-1.5" })}>
                <Plus className="size-3.5" strokeWidth={1.8} aria-hidden="true" />설문 만들기
              </LayoutLink>
            ) : null) : <>
            {isAdmin ? (
              <LayoutLink href={data ? "/dashboard/admin/categories" : undefined} className={buttonClassName({ variant: "ghost", className: "gap-1.5" })}>
                <Settings2 className="size-3.5" strokeWidth={1.6} aria-hidden="true" />채널 관리
              </LayoutLink>
            ) : null}
            <LayoutLink href={trashHref} className={buttonClassName({ variant: "ghost" })}>휴지통</LayoutLink>
            {canSendNotice ? (
              <Button type="button" variant="outline" className="gap-1.5" onClick={data?.onSendNotice}>
                <Bell className="size-3.5" strokeWidth={1.6} aria-hidden="true" />알림 보내기
              </Button>
            ) : null}
            {canWrite ? (
              <LayoutLink href={newPostHref} className={buttonClassName({ className: "gap-1.5" })}>
                <Plus className="size-3.5" strokeWidth={1.8} aria-hidden="true" />새 글
              </LayoutLink>
            ) : null}
            </>}
          </div>
        </header>

        {/* 게시판 한 줄: 공지 · 믹스셋 | # 채널(자유 게시판). 탭과 채널 칩을 두 단으로 나누지 않는다. */}
        <ActiveTabRow active={requestedKey ?? activeTab} label="게시판" className="scroll-row -mx-5 flex items-center gap-0.5 px-5 pt-3 text-body md:pt-0 md:mx-0 md:fine-hover:flex-wrap md:fine-hover:gap-y-0.5 md:fine-hover:overflow-visible md:px-0">
          {BOARD_LINKS.map((tab) => (
            <BoardLink
              key={tab}
              href={communityHref(tab, activeCategory)}
              active={tab === activeTab}
              onSelect={select(tab)}
            >
              {COMMUNITY_BOARD_LABELS[tab]}
            </BoardLink>
          ))}
          <BoardLink href={COMMUNITY_SURVEYS_HREF} active={surveys}>
            <ClipboardList className="mr-1 size-3.5 opacity-60" strokeWidth={1.6} aria-hidden="true" />설문
          </BoardLink>
          {!data || categories.length > 0 ? <span aria-hidden="true" className="w-3 shrink-0" /> : null}
          {!data ? <SkeletonText className="w-36 shrink-0" /> : null}
          {categories.map((cat) => (
            <BoardLink
              key={cat.id}
              href={communityHref("GENERAL", cat.slug)}
              active={activeTab === "GENERAL" && cat.slug === activeCategory}
              onSelect={select("GENERAL", cat.slug)}
            >
              <span aria-hidden="true" className="mr-0.5 opacity-60">#</span>{cat.name}
            </BoardLink>
          ))}
          {data && categories.length === 0 && activeTab === "GENERAL" ? (
            <BoardLink href={communityHref("GENERAL", "")} active={!surveys} onSelect={select("GENERAL")}>자유</BoardLink>
          ) : null}
        </ActiveTabRow>

        {/* 게시물 찾기: Q&A 검색과 같은 GET form. 지금 게시판·채널 안에서 제목·본문을 찾는다. 설문 화면에는 없다. */}
        {surveys ? null : <SoftGetForm
          action="/community"
          role="search"
          aria-label="게시물 검색"
          className="mt-3 flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1 md:mt-0"
        >
          <input type="hidden" name="boardType" value={activeTab} />
          {activeTab === "GENERAL" && activeCategory ? <input type="hidden" name="category" value={activeCategory} /> : null}
          <DocumentSearchInput
            id={searchInputId}
            name="q"
            label="게시물 찾기"
            query={query}
            placeholder="제목·본문 찾기"
            clearHref={communityHref(activeTab, activeCategory)}
            className="md:w-60"
          />
          <span id={`${searchInputId}-scope`} className="sr-only">
            {activeTab === "GENERAL" && currentCat ? `# ${currentCat.name} 채널` : COMMUNITY_BOARD_LABELS[activeTab]}에서 띄어 쓴 단어를 제목·본문에서 모두 찾습니다. 입력한 뒤 Enter를 누르세요.
          </span>
        </SoftGetForm>}

        {data ? children : surveys ? <PendingPosts board="GENERAL" /> : (
          <div className="flex flex-col">
            {query ? <p className="px-3.5 py-3 text-ui"><SkeletonText /></p> : null}
            <PendingPosts board={query ? "GENERAL" : activeTab} />
          </div>
        )}
      </div>
    </div>
  );
}
