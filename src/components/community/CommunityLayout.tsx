"use client";

import { useId, useState } from "react";
import Link from "@/components/ui/app-link";
import type { ReactNode } from "react";
import { Bell, Plus, Settings2 } from "lucide-react";
import { ActiveTabRow } from "@/components/ui/active-tab-row";
import { Button, buttonClassName } from "@/components/ui/button";
import { DocumentSearchInput } from "@/components/ui/document-search-input";
import { useStudentView } from "@/components/student-view/StudentViewContext";
import { ErrorText } from "@/components/ui/error-text";
import { LayoutLink } from "@/components/ui/layout-link";
import { PageFrame, PageHeader } from "@/components/ui/page-frame";
import { SkeletonText } from "@/components/ui/skeleton";
import { SoftGetForm } from "@/components/ui/soft-get-form";
import { BOARD_LINKS, COMMUNITY_SURVEYS_HREF, communityHref, COMMUNITY_BOARD_LABELS, communityHeaderActions, type CommunityBoardType } from "@/lib/community-location";
import { cn } from "@/lib/utils";
import { useClearCommunityUnread, useCommunityBoardUnread } from "./CommunityUnread";
import { PendingPosts } from "./CommunityPostRow";

/** 게시판 줄의 현재 항목. 설문(SURVEY)은 게시물이 아니라 따로 있는 화면(`/community/surveys`)이다. */
export type CommunityLayoutTab = CommunityBoardType | "SURVEY";
export { COMMUNITY_SURVEYS_HREF };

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

function UnreadDot() {
  return <span role="img" aria-label="새 소식 있음" className="ml-1.5 size-1.5 shrink-0 rounded-full bg-current" />;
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
  const clear = useClearCommunityUnread();
  const studentView = useStudentView();
  const [clearFailed, setClearFailed] = useState(false);
  const showClear = data && !studentView && (activeTab === "FEEDBACK" || activeTab === "GENERAL");
  const unread = useCommunityBoardUnread(data ? data.requestedKey ?? activeTab : null);
  const { categories = [], activeCategory = "", requestedKey, trashHref, newPostHref } = data ?? {};
  const currentCat = categories.find((c) => c.slug === activeCategory);
  const surveys = activeTab === "SURVEY";
  const { canWrite, canSendNotice } = surveys ? { canWrite: false, canSendNotice: false } : communityHeaderActions(
    isAdmin, activeTab, Boolean(query), Boolean(data && activeTab === "GENERAL" && !categories.length),
  );
  const changeLocation = data?.changeLocation;
  const select = (board: CommunityBoardType, category?: string) => (changeLocation ? () => changeLocation(board, category) : undefined);
  return (
    <PageFrame width="list">
      {topBar}
        <PageHeader title="커뮤니티" className="max-md:sr-only" actions={(
          <div className="hidden flex-wrap gap-2 md:flex">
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
        )} />

        {/* 찾기는 1:1 질문과 같이 게시판 줄 오른쪽 끝에 두고, 채널이 많으면 다음 줄로 내린다. */}
        <div className="flex flex-col gap-3 md:flex-row md:flex-wrap md:items-center md:justify-between">
        {/* 게시판 한 줄: 공지 · 믹스셋 | # 채널(자유 게시판). 탭과 채널 칩을 두 단으로 나누지 않는다. */}
        <ActiveTabRow active={requestedKey ?? activeTab} label="게시판" className="sm:scroll-row max-sm:flex-wrap -mx-5 flex items-center gap-0.5 px-5 text-body md:mx-0 md:min-w-0 md:fine-hover:flex-wrap md:fine-hover:gap-y-0.5 md:fine-hover:overflow-visible md:px-0">
          {BOARD_LINKS.map((tab) => (
            <BoardLink
              key={tab}
              href={communityHref(tab, activeCategory)}
              active={tab === activeTab}
              onSelect={select(tab)}
            >
              {COMMUNITY_BOARD_LABELS[tab]}{unread.has(tab) ? <UnreadDot /> : null}
            </BoardLink>
          ))}
          <BoardLink href={COMMUNITY_SURVEYS_HREF} active={surveys}>설문{unread.has("SURVEY") ? <UnreadDot /> : null}</BoardLink>
          {!data || categories.length > 0 ? <span aria-hidden="true" className="w-3 shrink-0" /> : null}
          {!data ? <SkeletonText className="w-36 shrink-0" /> : null}
          {categories.map((cat) => (
            <BoardLink
              key={cat.id}
              href={communityHref("GENERAL", cat.slug)}
              active={activeTab === "GENERAL" && cat.slug === activeCategory}
              onSelect={select("GENERAL", cat.slug)}
            >
              <span aria-hidden="true" className="mr-0.5 opacity-60">#</span>{cat.name}{unread.has(`#${cat.slug}`) ? <UnreadDot /> : null}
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
          className="flex min-w-0 items-center gap-2 md:ml-auto"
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
          {showClear && clear ? (
            <Button
              type="button"
              variant="ghost"
              className="shrink-0"
              aria-label="믹스셋과 채널의 새 글 표시 모두 지우기"
              onClick={async () => {
                setClearFailed(false);
                if (!await clear()) setClearFailed(true);
              }}
            >
              모두 읽음
            </Button>
          ) : null}
          <span id={`${searchInputId}-scope`} className="sr-only">
            {activeTab === "GENERAL" && currentCat ? `# ${currentCat.name} 채널` : COMMUNITY_BOARD_LABELS[activeTab]}에서 띄어 쓴 단어를 제목·본문에서 모두 찾습니다. 입력한 뒤 Enter를 누르세요.
          </span>
        </SoftGetForm>}
        </div>

        {showClear && clearFailed ? <ErrorText role="alert">새 글 표시를 지우지 못했습니다. 다시 시도해 주세요.</ErrorText> : null}
        {data ? children : surveys ? <PendingPosts board="GENERAL" /> : (
          <div className="flex flex-col">
            {query ? <p className="px-3.5 py-3 text-ui"><SkeletonText /></p> : null}
            <PendingPosts board={query ? "GENERAL" : activeTab} />
          </div>
        )}
    </PageFrame>
  );
}
