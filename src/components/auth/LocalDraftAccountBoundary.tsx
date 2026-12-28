"use client";

import { useEffect, useLayoutEffect, useRef } from "react";
import { AccountCleanupBootstrap } from "@/components/auth/AccountCleanupBootstrap";
import { bindPlayerOwner } from "@/components/player/player-store";
import { isBrowserAccountOwnerTerminallyLocked } from "@/lib/account-cleanup-client";
import { unlockCollabOwner } from "@/lib/collab/client/local-store";
import { clearLocalDocumentDraftsFromOtherOwners } from "@/lib/local-draft-continuity-client";
import { bindWorkSessionOwner, endWorkSessionOwner, WORK_ACCOUNT_EVENT, WORK_OWNER_KEY } from "@/components/app-shell/tabs/tab-session";
import { Button } from "@/components/ui/button";

/** 인증 계정이 바뀔 때 공유 기기에 남은 다른 계정의 문서 초안과 앞 계정의 재생 곡을 정리한다. */
export function LocalDraftAccountBoundary({
  ownerId,
  role,
  workTabsEnabled = role === "admin",
}: {
  ownerId: string;
  role: "admin" | "student";
  /** 학생 작업 탭이 꺼져 있으면 저장한 배치를 지우고 계정 재확인 막도 두지 않는다. */
  workTabsEnabled?: boolean;
}) {
  const guarded = role === "admin" || workTabsEnabled;
  useLayoutEffect(() => {
    bindWorkSessionOwner(ownerId, role, guarded);
    document.documentElement.removeAttribute("data-work-account-check");
  }, [guarded, ownerId, role]);
  const verify = useRef<() => void>(() => {});
  useEffect(() => {
    if (!guarded) return;
    let alive = true;
    let checking = false;
    const root = document.documentElement;
    const cover = () => root.setAttribute("data-work-account-check", "checking");
    const check = async () => {
      cover();
      if (checking) return;
      checking = true;
      try {
        const response = await fetch("/api/auth/session", { cache: "no-store", credentials: "same-origin" });
        if (!response.ok) throw new Error("session");
        const session = await response.json() as { user?: { id?: string; role?: string } } | null;
        if (!alive) return;
        if (session?.user?.id === ownerId && session.user.role === role) {
          // A frozen document may contain stale authorized payloads. Start again
          // through the canonical server pages, retaining only the descriptors.
          window.location.reload();
        } else {
          endWorkSessionOwner(ownerId);
          window.location.replace(session?.user?.id ? "/dashboard" : "/login");
        }
      } catch {
        if (alive) root.setAttribute("data-work-account-check", "retry");
      } finally { checking = false; }
    };
    verify.current = () => { void check(); };
    const hide = (event: PageTransitionEvent) => { if (event.persisted) cover(); };
    const show = (event: PageTransitionEvent) => { if (event.persisted) void check(); };
    const changed = (event: StorageEvent) => {
      if (event.key === WORK_OWNER_KEY && event.newValue !== ownerId) void check();
    };
    const ended = () => { cover(); };
    window.addEventListener("pagehide", hide);
    window.addEventListener("pageshow", show);
    window.addEventListener("storage", changed);
    window.addEventListener(WORK_ACCOUNT_EVENT, ended);
    return () => {
      alive = false;
      root.removeAttribute("data-work-account-check");
      window.removeEventListener("pagehide", hide);
      window.removeEventListener("pageshow", show);
      window.removeEventListener("storage", changed);
      window.removeEventListener(WORK_ACCOUNT_EVENT, ended);
    };
  }, [guarded, ownerId, role]);
  useEffect(() => {
    bindPlayerOwner(ownerId);
    // 같은 owner로 새로 로그인하면 로그아웃 때 건 공동 편집 잠금을 푼다(삭제된 계정은 terminal lock으로 계속 막는다).
    try {
      if (!isBrowserAccountOwnerTerminallyLocked(ownerId)) unlockCollabOwner(ownerId);
    } catch {
      // 풀지 못하면 이 기기 보관 없이 서버 연결로만 편집한다.
    }
    void clearLocalDocumentDraftsFromOtherOwners(ownerId);
  }, [ownerId]);

  return <>
    {role === "student" ? <AccountCleanupBootstrap ownerId={ownerId} /> : null}
    {guarded ? <div className="work-account-cover fixed inset-0 z-[100] grid place-content-center gap-3 bg-background px-6 text-center">
      <p role="status">계정과 작업 권한을 확인하고 있습니다.</p>
      <Button type="button" variant="outline" onClick={() => verify.current()} className="work-account-retry">다시 확인</Button>
    </div> : null}
  </>;
}
