"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { useTabVisible } from "@/components/app-shell/tabs/tab-location";
import { clearCommunityUnread } from "@/lib/actions/postReads";
import type { UnreadPost } from "@/lib/community-unread";

const UnreadContext = createContext<ReadonlyMap<string, UnreadPost>>(new Map());
const ClearContext = createContext<(() => Promise<boolean>) | null>(null);
const clearable = (row: UnreadPost) => row.boardType === "FEEDBACK" || row.boardType === "GENERAL";
const RefreshContext = createContext<() => void>(() => {});

export function CommunityUnreadProvider({ initial, children }: { initial: UnreadPost[]; children: ReactNode }) {
  const [rows, setRows] = useState(initial);
  const posts = useMemo(() => new Map(rows.map((row) => [row.postId, row])), [rows]);
  const request = useRef(0);
  const clearing = useRef(false);
  const deferred = useRef(false);
  const refresh = useCallback(async () => {
    deferred.current = document.hidden;
    if (document.hidden || clearing.current) return;
    const id = ++request.current;
    try {
      const response = await fetch("/api/community/unread", { cache: "no-store" });
      if (!response.ok) return;
      const next: UnreadPost[] = await response.json();
      // 나란히 본 두 글의 응답이 뒤집혀도 먼저 보낸 요청으로 되돌리지 않는다.
      if (id === request.current && Array.isArray(next)) setRows(next);
    } catch {
      // 연결이 돌아오면 다음 진입·포커스에서 다시 받는다.
    }
  }, []);

  const clear = useCallback(async () => {
    const targets = rows.filter(clearable);
    const readAt = targets[0]?.readAt;
    if (clearing.current || !readAt) return false;
    clearing.current = true;
    ++request.current;
    setRows(rows.filter((row) => !clearable(row)));
    let saved = false;
    try {
      saved = await clearCommunityUnread(readAt, targets.map(({ postId, boundaryIds }) => ({ postId, boundaryIds: boundaryIds ?? "[]" })));
      return saved;
    } catch {
      return false;
    } finally {
      if (!saved) setRows(rows);
      clearing.current = false;
      void refresh();
    }
  }, [rows, refresh]);

  useEffect(() => {
    let lastFocus = 0;
    const onFocus = () => {
      if (document.hidden || (!deferred.current && Date.now() - lastFocus < 60_000)) return;
      lastFocus = Date.now();
      void refresh();
    };
    window.addEventListener("focus", onFocus);
    document.addEventListener("visibilitychange", onFocus);
    return () => {
      window.removeEventListener("focus", onFocus);
      document.removeEventListener("visibilitychange", onFocus);
    };
  }, [refresh]);

  return (
    <RefreshContext.Provider value={refresh}>
      <ClearContext.Provider value={rows.some(clearable) ? clear : null}>
        <UnreadContext.Provider value={posts}>{children}</UnreadContext.Provider>
      </ClearContext.Provider>
    </RefreshContext.Provider>
  );
}

export function useClearCommunityUnread() {
  return useContext(ClearContext);
}

export function useRefreshCommunityUnread() {
  return useContext(RefreshContext);
}

export function useCommunityUnreadCount() {
  return useContext(UnreadContext).size;
}

/** 캐시에서 되살린 목록과 주소가 바뀌지 않는 두 번째 칸도 실제로 보일 때 받는다. */
export function useCommunityBoardUnread(boardKey: string | null) {
  const visible = useTabVisible();
  const refresh = useRefreshCommunityUnread();
  useEffect(() => {
    if (boardKey && visible) refresh();
  }, [boardKey, visible, refresh]);
  return useUnreadBoardKeys();
}

/** 사이드바는 현재 받은 표시만 읽고 게시판 진입 갱신을 일으키지 않는다. */
export function useUnreadBoardKeys() {
  const posts = useContext(UnreadContext);
  return useMemo(() => new Set(Array.from(posts.values(), (post) =>
    post.boardType === "GENERAL" ? `#${post.category}` : post.boardType)), [posts]);
}

export function UnreadLabel({ postId }: { postId: string }) {
  const post = useContext(UnreadContext).get(postId);
  if (!post) return null;
  return <span className="mr-1.5 text-xs font-semibold text-foreground">{post.boardType === "SURVEY" ? "새 설문" : post.newPost ? "새 글" : `새 댓글 ${post.newComments}`}</span>;
}
