/**
 * @file src/app/(app)/community/CommunityClient.tsx
 * @description 커뮤니티 목록(캔버스 Community·MobileCommunity 보드).
 * 게시판(공지·자유·믹스셋) 탭과 자유 게시판 채널 칩, 게시물 목록, 이어 읽기.
 * - ANNOUNCEMENT: 고정 공지는 펼친 줄, 나머지는 한 줄 링크(AnnouncementList)
 * - GENERAL: 채널별 최신순 목록
 * - FEEDBACK: 믹스셋 줄과 인라인 오디오(MixsetFeedbackCard)
 */
"use client";

import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, useId } from "react";
import Link from "@/components/ui/app-link";
import { useTabLocation } from "@/components/app-shell/tabs/tab-location";
import { useProgressRouter } from "@/components/app-shell/NavigationProgress";
import { Bell, Hash, MessageSquare, Music2, RotateCcw, Settings2, Trash2 } from "lucide-react";
import { Button, buttonClassName } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { TruncatedNote } from "@/components/ui/truncated-note";
import { CommunityNoticeButton, MobileTopBar } from "@/components/app-shell/AppSidebar";
import { getCategories } from "@/lib/actions/categories";
import { getCommunityPostPage } from "@/lib/actions/posts";
import { listPushNotices, type PushNoticeList } from "@/lib/actions/pushNotices";
import { PushNoticeComposer } from "@/components/community/PushNoticeComposer";
import { AnnouncementList } from "@/components/community/AnnouncementList";
import { MixsetFeedbackCard } from "@/components/community/MixsetFeedbackCard";
import { CommunityLayout } from "@/components/community/CommunityLayout";
import { CommunityPostRow, PendingPosts } from "@/components/community/CommunityPostRow";
import { communityHeaderActions, type CommunityBoardType } from "@/lib/community-location";
import { defaultCommunityBoardType } from "@/components/community/default-board";
import { communitySearchHref, communitySearchSummary, type CommunitySearchScope } from "@/lib/community-search";
import { useServerState } from "@/lib/hooks/useServerState";

type Category = Awaited<ReturnType<typeof getCategories>>[number];
type Post = Awaited<ReturnType<typeof getCommunityPostPage>>["posts"][number];
type FeedbackPost = Post;

interface CommunityClientProps {
  isAdmin: boolean;
  /** 서버가 URL로 확정한 첫 위치와 첫 페이지. */
  initial: {
    boardType: CommunityBoardType;
    category: string;
    categories: Category[];
    posts: Post[];
    nextCursor: string | null;
  };
  /** 서버가 `?q=`로 찾은 결과. 있으면 목록 대신 검색 결과를 보인다. */
  search?: { query: string; scope: CommunitySearchScope; posts: Post[]; truncated: boolean } | null;
  /** 관리자: 글 없이 보낸 알림(공지 탭에 섞는다). 학생에게는 빈 목록. */
  initialNotices?: PushNoticeList;
}

/** 이어 읽은 페이지를 붙이되 이미 보이는 게시물은 다시 넣지 않는다. */
function appendPage(current: Post[], next: Post[]): Post[] {
  const seen = new Set(current.map((post) => post.id));
  return [...current, ...next.filter((post) => !seen.has(post.id))];
}

/** 다시 받은 첫 쪽으로 바꾸되, "더 보기"로 이어 읽은 뒤쪽은 남긴다. 이어지는 자리를 못 찾으면 첫 쪽만 보인다. */
function replaceFirstPage(current: Post[], first: Post[], hasMore: boolean): { posts: Post[]; extended: boolean } {
  const last = hasMore ? first.at(-1) : undefined;
  const index = last ? current.findIndex((post) => post.id === last.id) : -1;
  const rest = index < 0 ? [] : current.slice(index + 1);
  return { posts: appendPage(first, rest), extended: rest.length > 0 };
}

/** 지금 화면에 필요한 목록의 식별자. 받은 목록의 key와 다르면 skeleton을 보인다. */
function listKey(boardType: CommunityBoardType, category: string): string | null {
  if (boardType !== "GENERAL") return boardType;
  return category ? `GENERAL:${category}` : null;
}

// ─── 메인 컴포넌트 ────────────────────────────────

const NO_NOTICES: PushNoticeList = { notices: [], truncated: false };

export default function CommunityClient({ isAdmin, initial, search = null, initialNotices = NO_NOTICES }: CommunityClientProps) {
  const listCountId = useId();
  // 검색을 끝내고 게시판을 옮길 때도 위쪽 이동 막대를 켠다.
  const router = useProgressRouter();
  const tab = useTabLocation();
  const tabHref = tab?.href;
  const [activeTab, setActiveTab] = useState<CommunityBoardType>(initial.boardType);
  const [activeCategory, setActiveCategory] = useState<string>(initial.category);
  const [categories, setCategories] = useState<Category[]>(initial.categories);
  const [generalPosts, setGeneralPosts] = useState<Post[]>(
    initial.boardType === "GENERAL" ? initial.posts : [],
  );
  const [announcementPosts, setAnnouncementPosts] = useState<FeedbackPost[]>(
    initial.boardType === "ANNOUNCEMENT" ? initial.posts : [],
  );
  const [feedbackPosts, setFeedbackPosts] = useState<FeedbackPost[]>(
    initial.boardType === "FEEDBACK" ? initial.posts : [],
  );
  const [loadedKey, setLoadedKey] = useState<string | null>(() => listKey(initial.boardType, initial.category));
  const [nextCursor, setNextCursor] = useState<string | null>(initial.nextCursor);
  const [loading, setLoading] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [loadingMore, setLoadingMore] = useState(false);
  const [loadMoreError, setLoadMoreError] = useState<string | null>(null);
  const [reloadToken, setReloadToken] = useState(0);
  const [notices, setNotices] = useServerState<PushNoticeList>(initialNotices);
  const [composerOpen, setComposerOpen] = useState(false);
  const [sentMessage, setSentMessage] = useState<string | null>(null);
  // 작업 탭은 이 화면을 마운트한 채 두므로, 다시 받은 목록을 지금 보이는 목록에 반영한다.
  const [appliedInitial, setAppliedInitial] = useState(initial);
  if (appliedInitial !== initial) {
    setAppliedInitial(initial);
    setCategories(initial.categories);
    if (loadedKey !== null && loadedKey === listKey(initial.boardType, initial.category) && loadedKey === listKey(activeTab, activeCategory)) {
      const [shown, setShown] = initial.boardType === "GENERAL" ? [generalPosts, setGeneralPosts] as const
        : initial.boardType === "ANNOUNCEMENT" ? [announcementPosts, setAnnouncementPosts] as const
          : [feedbackPosts, setFeedbackPosts] as const;
      const next = replaceFirstPage(shown, initial.posts, initial.nextCursor !== null);
      setShown(next.posts);
      if (!next.extended) setNextCursor(initial.nextCursor);
    }
  }
  const loadedKeyRef = useRef(loadedKey);
  const handledReloadRef = useRef(reloadToken);
  const requestedKeyRef = useRef<string | null>(loadedKey);

  // 다시 시도할 때만 채널 목록을 새로 읽는다. 첫 목록은 서버가 함께 보냈다.
  useEffect(() => {
    if (reloadToken === 0) return;
    let cancelled = false;
    getCategories()
      .then((data) => {
        if (!cancelled) setCategories(data);
      })
      .catch(() => {
        if (!cancelled) setLoadError("커뮤니티 채널을 불러오지 못했습니다.");
      });
    return () => {
      cancelled = true;
    };
  }, [reloadToken]);

  // tab·category를 URL에서 복원해 상세·작성 화면을 다녀와도 같은 목록 문맥을 유지한다.
  useEffect(() => {
    const restore = () => {
      const params = new URL(tabHref ?? window.location.href, window.location.origin).searchParams;
      setActiveTab(defaultCommunityBoardType(params.get("boardType"), categories.length));

      const requestedCategory = params.get("category");
      const restoredCategory = categories.find((item) => item.slug === requestedCategory)?.slug
        ?? categories[0]?.slug;
      if (restoredCategory) setActiveCategory(restoredCategory);
    };

    restore();
    if (tabHref) return;
    window.addEventListener("popstate", restore);
    return () => window.removeEventListener("popstate", restore);
  }, [categories, tabHref]);

  // 현재 위치의 목록이 없거나 다시 시도를 요청했을 때만 읽는다.
  useEffect(() => {
    const key = listKey(activeTab, activeCategory);
    const reloadRequested = handledReloadRef.current !== reloadToken;
    if (!key || (key === loadedKeyRef.current && !reloadRequested)) {
      // 다른 목록을 읽던 중 이미 받은 목록으로 돌아오면 취소된 요청의 진행·오류 상태를 남기지 않는다.
      setLoading(false);
      setLoadError(null);
      return;
    }
    handledReloadRef.current = reloadToken;
    let cancelled = false;
    setLoading(true);
    setLoadError(null);
    setLoadMoreError(null);
    getCommunityPostPage({ boardType: activeTab, category: activeCategory })
      .then((page) => {
        if (cancelled) return;
        if (activeTab === "GENERAL") setGeneralPosts(page.posts);
        else if (activeTab === "ANNOUNCEMENT") setAnnouncementPosts(page.posts);
        else setFeedbackPosts(page.posts);
        setNextCursor(page.nextCursor);
        loadedKeyRef.current = key;
        setLoadedKey(key);
        setLoading(false);
      })
      .catch(() => {
        if (cancelled) return;
        setLoadError("게시물을 불러오지 못했습니다.");
        setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [activeTab, activeCategory, reloadToken]);

  // 공지 목록은 이 화면의 state다. 고정을 바꾼 뒤 route만 새로 받으면 옛 표시와 옛 version이 남아 다음 변경이 충돌한다.
  // 보이는 목록은 그대로 둔 채 조용히 다시 받고, 실패하면 다시 시도 화면으로 넘긴다.
  const refreshAnnouncements = useCallback(() => {
    getCommunityPostPage({ boardType: "ANNOUNCEMENT", category: "" })
      .then((page) => {
        setAnnouncementPosts(page.posts);
        if (requestedKeyRef.current === "ANNOUNCEMENT") setNextCursor(page.nextCursor);
      })
      .catch(() => setReloadToken((token) => token + 1));
  }, []);

  const requestedKey = listKey(activeTab, activeCategory);
  // 늦게 도착한 "더 보기" 응답이 지금 보이는 목록인지 비교할 수 있게 커밋된 위치만 기록한다.
  useLayoutEffect(() => {
    requestedKeyRef.current = requestedKey;
  }, [requestedKey]);
  const hasNoChannel = activeTab === "GENERAL" && categories.length === 0;
  const awaitingList = !loadError && !hasNoChannel && (loading || requestedKey !== loadedKey);
  const visibleCount = activeTab === "GENERAL"
    ? generalPosts.length
    : activeTab === "ANNOUNCEMENT" ? announcementPosts.length : feedbackPosts.length;

  const loadMore = () => {
    const key = requestedKey;
    if (!nextCursor || loadingMore || !key || key !== loadedKey) return;
    setLoadingMore(true);
    setLoadMoreError(null);
    getCommunityPostPage({ boardType: activeTab, category: activeCategory, cursor: nextCursor })
      .then((page) => {
        // 읽는 동안 다른 목록으로 옮겼으면 결과를 섞지 않는다.
        if (requestedKeyRef.current !== key) return;
        if (activeTab === "GENERAL") setGeneralPosts((current) => appendPage(current, page.posts));
        else if (activeTab === "ANNOUNCEMENT") setAnnouncementPosts((current) => appendPage(current, page.posts));
        else setFeedbackPosts((current) => appendPage(current, page.posts));
        setNextCursor(page.nextCursor);
      })
      .catch(() => {
        if (requestedKeyRef.current === key) setLoadMoreError("다음 게시물을 불러오지 못했습니다. 다시 시도해 주세요.");
      })
      .finally(() => setLoadingMore(false));
  };
  const currentCat = categories.find((c) => c.slug === activeCategory);
  const returnTo = communitySearchHref({ boardType: activeTab, category: activeCategory, query: "" });
  const trashHref = `/community/trash?returnTo=${encodeURIComponent(returnTo)}`;
  const searchReturnTo = search
    ? communitySearchHref({ boardType: activeTab, category: activeCategory, query: search.query, scope: search.scope })
    : returnTo;

  const changeLocation = (
    nextTab: CommunityBoardType,
    nextCategory = activeCategory,
  ) => {
    // 검색 결과를 보는 중에 게시판·채널을 고르면 검색을 끝내고 그 목록으로 간다.
    if (search) {
      setActiveTab(nextTab);
      setActiveCategory(nextCategory);
      router.push(communitySearchHref({ boardType: nextTab, category: nextCategory, query: "" }));
      return;
    }
    setActiveTab(nextTab);
    setActiveCategory(nextCategory);
    const url = new URL(tabHref ?? window.location.href, window.location.origin);
    url.searchParams.set("boardType", nextTab);
    if (nextTab === "GENERAL" && nextCategory) url.searchParams.set("category", nextCategory);
    else url.searchParams.delete("category");
    const href = `${url.pathname}${url.search}${url.hash}`;
    if (tabHref) router.push(href);
    else window.history.pushState({}, "", href);
  };

  const { canWrite, canSendNotice } = communityHeaderActions(isAdmin, activeTab, Boolean(search), hasNoChannel);
  // 학생은 공지를 쓸 수 없으므로 좁은 화면의 새 글(+)은 자유 게시판 작성으로 연다.
  const newPostBoardType: CommunityBoardType = activeTab === "ANNOUNCEMENT" && !isAdmin ? "GENERAL" : activeTab;
  const newPostHref = `/community/new?boardType=${newPostBoardType}&category=${encodeURIComponent(activeCategory)}&returnTo=${encodeURIComponent(returnTo)}`;

  // 보낸 알림·지운 알림 뒤 읽음 수를 새로 받는다. 실패하면 지금 목록을 그대로 둔다.
  const refreshNotices = useCallback(() => {
    if (!isAdmin) return;
    listPushNotices().then(setNotices).catch(() => undefined);
  }, [isAdmin, setNotices]);

  // 보냈습니다 안내는 잠시 뒤 걷는다.
  useEffect(() => {
    if (!sentMessage) return;
    const timer = window.setTimeout(() => setSentMessage(null), 6000);
    return () => window.clearTimeout(timer);
  }, [sentMessage]);

  // 위쪽 막대 override는 element가 바뀔 때마다 다시 설정되므로 같은 버튼을 유지한다.
  const noticeButton = useMemo(() => (canSendNotice ? (
    <CommunityNoticeButton onOpen={() => setComposerOpen(true)} />
  ) : null), [canSendNotice]);

  return (
    <CommunityLayout
      isAdmin={isAdmin}
      activeTab={activeTab}
      query={search?.query ?? ""}
      data={{ categories, activeCategory, requestedKey, trashHref, newPostHref, changeLocation, onSendNotice: () => setComposerOpen(true) }}
      topBar={(
        <>
          {/* 쓸 수 없는 탭(학생의 공지)·채널이 없을 때는 위쪽 막대 + 도 숨긴다. */}
          <MobileTopBar title="커뮤니티" create={canWrite} actions={noticeButton} />
          {isAdmin ? (
            <PushNoticeComposer
              open={composerOpen}
              onOpenChange={setComposerOpen}
              onSent={(message) => {
                setSentMessage(message);
                refreshNotices();
              }}
            />
          ) : null}
        </>
      )}
    >
        {/* 게시물 목록 */}
        <div className="flex flex-col">
          {search ? (
            <section aria-label="검색 결과" className="flex flex-col">
              <p role="status" className="flex flex-wrap items-center gap-x-3 gap-y-1 px-3.5 py-3 text-ui text-secondary-foreground">
                <span>
                  {search.scope === "all" ? "전체에서 " : ""}
                  {communitySearchSummary(search.query, search.posts.length)}
                </span>
                {search.posts.length === 0 && search.scope !== "all" ? (
                  <Link
                    href={communitySearchHref({ boardType: activeTab, category: activeCategory, query: search.query, scope: "all" })}
                    className="inline-flex items-center px-1 font-medium text-foreground hover:bg-plate-key touch:min-h-11"
                  >
                    전체에서 찾기 →
                  </Link>
                ) : null}
              </p>
              {search.posts.length > 0 ? (
                <ul className="rows-alt flex flex-col">
                  {search.posts.map((post) => (
                    <CommunityPostRow key={post.id} post={post} returnTo={searchReturnTo} />
                  ))}
                </ul>
              ) : null}
              {search.truncated ? <TruncatedNote>최근 {search.posts.length}개만 보입니다. 검색어를 더 넣어 주세요.</TruncatedNote> : null}
            </section>
          ) : awaitingList ? (
            <div role="status" aria-label="게시물을 불러오는 중"><PendingPosts board={activeTab} /></div>
          ) : loadError ? (
            <div role="alert" className="flex flex-col items-start gap-3 bg-panel px-3.5 py-8">
              <p className="text-body text-foreground">{loadError}</p>
              <Button type="button" onClick={() => setReloadToken((token) => token + 1)} className="gap-1.5">
                <RotateCcw className="size-3.5" strokeWidth={1.6} aria-hidden="true" />
                다시 시도
              </Button>
            </div>
          ) : (
            <>
              {activeTab === "ANNOUNCEMENT" && sentMessage ? (
                <p role="status" className="flex items-center gap-2 bg-muted px-3.5 py-2 text-ui text-foreground">
                  <Bell className="size-3.5 shrink-0 text-muted-foreground" strokeWidth={1.6} aria-hidden="true" />
                  {sentMessage}
                </p>
              ) : null}
              {activeTab === "ANNOUNCEMENT" ? (
                <AnnouncementList
                  posts={announcementPosts.map((p) => ({
                    ...p,
                    isPinned: p.isPinned ?? false,
                    createdAt: p.createdAt ?? null,
                  }))}
                  isAdmin={isAdmin}
                  returnTo={returnTo}
                  onChanged={refreshAnnouncements}
                  notices={notices.notices}
                  hasMorePosts={Boolean(nextCursor)}
                  onNoticesChanged={refreshNotices}
                />
              ) : null}
              {activeTab === "ANNOUNCEMENT" && isAdmin && notices.truncated ? <TruncatedNote>보낸 알림은 최근 {notices.notices.length}개만 보입니다.</TruncatedNote> : null}

              {activeTab === "GENERAL" ? (
                hasNoChannel ? (
                  <EmptyState
                    icon={<Hash className="size-4" strokeWidth={1.6} aria-hidden="true" />}
                    title={isAdmin ? "채널이 아직 없습니다" : "아직 열린 채널이 없습니다"}
                    description={isAdmin
                      ? "자유 게시판에 글을 쓰려면 채널이 하나 이상 필요합니다."
                      : "Stann이 채널을 추가하면 글을 쓸 수 있습니다."}
                    action={isAdmin ? (
                      <Link href="/dashboard/admin/categories" className={buttonClassName({ variant: "outline" })}>채널 추가하기</Link>
                    ) : undefined}
                  />
                ) : generalPosts.length === 0 ? (
                  <EmptyState
                    icon={<MessageSquare className="size-4" strokeWidth={1.6} aria-hidden="true" />}
                    title="아직 게시물이 없습니다"
                    description={currentCat ? `# ${currentCat.name} 채널의 첫 글을 남겨 보세요.` : "첫 글을 남겨 보세요."}
                    action={<Link href={newPostHref} className={buttonClassName({ variant: "outline" })}>첫 게시물 작성하기</Link>}
                  />
                ) : (
                  <ul className="rows-alt flex flex-col">
                    {generalPosts.map((post) => (
                      <CommunityPostRow key={post.id} post={post} returnTo={returnTo} />
                    ))}
                  </ul>
                )
              ) : null}

              {activeTab === "FEEDBACK" ? (
                feedbackPosts.length === 0 ? (
                  <EmptyState
                    icon={<Music2 className="size-4" strokeWidth={1.6} aria-hidden="true" />}
                    title="공유된 믹스셋이 없습니다"
                    description="녹음한 믹스셋을 올리고 피드백을 나눠 보세요."
                    action={<Link href={newPostHref} className={buttonClassName({ variant: "outline" })}>첫 믹스셋 공유하기</Link>}
                  />
                ) : (
                  <ul className="rows-alt flex flex-col">
                    {feedbackPosts.map((post) => (
                      <MixsetFeedbackCard
                        key={post.id}
                        post={{
                          ...post,
                          createdAt: post.createdAt ?? null,
                        }}
                        returnTo={returnTo}
                      />
                    ))}
                  </ul>
                )
              ) : null}

              {nextCursor && !hasNoChannel ? (
                <div className="mt-6 flex flex-col items-center gap-2">
                  <Button
                    type="button"
                    variant="outline"
                    onClick={loadMore}
                    pending={loadingMore}
                    aria-describedby={listCountId}
                    className="text-secondary-foreground"
                  >
                    {loadingMore ? "불러오는 중" : "게시물 더 보기"}
                  </Button>
                  <p id={listCountId} role="status" className="sr-only">
                    최근 {visibleCount}개 표시 중
                  </p>
                  {loadMoreError ? <p role="alert" className="text-ui text-destructive">{loadMoreError}</p> : null}
                </div>
              ) : null}
            </>
          )}
        </div>

        {/* 좁은 화면은 머리 버튼 대신 목록 아래에서 휴지통·채널 관리로 간다. */}
        <div className="flex flex-col md:hidden">
          <Link href={trashHref} className="flex h-11 items-center gap-2 self-start px-3.5 text-body text-secondary-foreground hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
            <Trash2 className="size-4" strokeWidth={1.6} aria-hidden="true" />휴지통
          </Link>
          {isAdmin ? (
            <Link href="/dashboard/admin/categories" className="flex h-11 items-center gap-2 self-start px-3.5 text-body text-secondary-foreground hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
              <Settings2 className="size-4" strokeWidth={1.6} aria-hidden="true" />채널 관리
            </Link>
          ) : null}
        </div>
    </CommunityLayout>
  );
}
