"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { isNavigationSignal } from "@/lib/navigation-signal";
import { logoutCurrentUser } from "@/lib/actions/session";
import {
  acquireAccountLogoutLock,
  releaseAccountLogoutLock,
  type AccountLogoutLockHandle,
} from "@/lib/account-logout-lock";
import { postDocumentServerDraftDiscard } from "@/lib/document-server-draft-discard-api";
import { flushQueuedDocumentServerDraftDiscards } from "@/lib/document-server-draft-logout";
import { clearLocalDocumentDraftsForLogout } from "@/lib/local-draft-continuity-client";
import { releaseThisDeviceForLogout } from "@/components/push/push-client";
import { deferPaneNavigation } from "@/components/app-shell/panes/pane-navigation";
import { writeMemoPaneSession } from "@/components/app-shell/panes/pane-session";
import { bindPlayerOwner } from "@/components/player/player-store";
import { releaseStudentViewStorage, withDeviceStorage } from "@/components/student-view/tab-isolation";
import { endWorkSessionOwner } from "@/components/app-shell/tabs/tab-session";

/** 로그아웃 요청이 길어져도 잠금이 먼저 만료되지 않게 이 간격으로 다시 기록한다(만료 15초보다 짧게). */
const LOGOUT_LOCK_RENEW_MS = 5_000;

export const LOGOUT_FAILED_MESSAGE = "로그아웃하지 못했습니다. 연결을 확인하고 다시 시도해 주세요.";

async function flushServerDraftDiscards(ownerId: string): Promise<void> {
  try {
    if (window.navigator.onLine === false) return;
    await flushQueuedDocumentServerDraftDiscards({
      storage: window.localStorage,
      ownerId,
      // server action은 한 줄로 차례를 기다리므로, 응답 없는 폐기가 뒤의 로그아웃을 막지 않게 fetch로 보낸다.
      discard: (input, signal) => postDocumentServerDraftDiscard(input, { signal }),
    });
  } catch {
    // 저장소를 읽을 수 없거나 요청이 실패해도 로그아웃은 계속한다.
  }
}

function acquireLock(ownerId: string): AccountLogoutLockHandle | null {
  try {
    return withDeviceStorage(() => acquireAccountLogoutLock(window.localStorage, ownerId));
  } catch {
    return null;
  }
}

function releaseLock(ownerId: string, handle: AccountLogoutLockHandle | null): void {
  try {
    withDeviceStorage(() => releaseAccountLogoutLock(window.localStorage, ownerId, handle));
  } catch {
    // 풀지 못한 잠금은 만료로 풀린다.
  }
}

/**
 * 로그아웃이 확인된 뒤 localStorage 초안(동기)과 공동 편집 기기 보관(IndexedDB, 비동기)을 지우고,
 * 이 기기의 알림 구독을 해제한다(공유 기기에서 다음 사람에게 앞 계정 알림이 가지 않게).
 * 앱 공용 플레이어(하단 미니 플레이어)의 곡도 닫아 다음 계정에게 앞 계정의 곡이 보이지 않게 한다.
 */
async function clearLocalDataAfterLogout(ownerId: string): Promise<void> {
  releaseStudentViewStorage();
  writeMemoPaneSession(null);
  endWorkSessionOwner(ownerId);
  try {
    bindPlayerOwner(null);
  } catch {
    // 재생 정리 실패는 다음 계정 경계(LocalDraftAccountBoundary)에서 다시 닫는다.
  }
  try {
    await clearLocalDocumentDraftsForLogout(ownerId);
  } catch {
    // 정리 실패는 다음 계정 전환·로그인 경계 정리에서 다시 수렴한다.
  }
  await releaseThisDeviceForLogout().catch(() => undefined);
}

/**
 * 로그아웃 form의 onSubmit. 먼저 같은 계정의 모든 탭에 로그아웃 잠금을 알려 서버 초안 저장을 멈추고,
 * 이 계정의 서버 초안 폐기 요청을 보낸 뒤(최대 3초) 로그아웃 action을 직접 부르고, 로그아웃이 확인되면 로컬 초안을 지운다.
 * action이 실패하면 로컬 초안은 그대로 두고 잠금을 풀며(다른 탭이 다시 저장한다) 버튼을 다시 누를 수 있게 하고 오류를 보인다.
 * form의 action은 JavaScript 없이 제출할 때만 쓰인다.
 */
export function useLogoutSubmit(ownerId: string) {
  const pendingRef = useRef(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const renewTimerRef = useRef<number | null>(null);
  const stopRenewing = () => {
    if (renewTimerRef.current !== null) window.clearInterval(renewTimerRef.current);
    renewTimerRef.current = null;
  };
  // 화면을 떠나면(로그아웃 뒤 로그인 화면 등) 갱신을 멈춘다. 남은 잠금은 만료로 풀린다.
  useEffect(() => stopRenewing, []);

  const start = () => {
    if (pendingRef.current || deferPaneNavigation("logout", start)) return;
    pendingRef.current = true;
    setPending(true);
    setError(null);
    void (async () => {
      // 폐기를 계산·전송하기 전에 잠근다. 그래야 다른 탭이 폐기 직후 초안을 다시 저장하지 못한다.
      let lock = acquireLock(ownerId);
      // 로그아웃이 끝날 때까지 잠금 수명을 이어 간다. 도중에 만료되면 다른 탭이 다시 저장한다.
      stopRenewing();
      renewTimerRef.current = window.setInterval(() => {
        lock = acquireLock(ownerId) ?? lock;
      }, LOGOUT_LOCK_RENEW_MS);
      await flushServerDraftDiscards(ownerId);
      try {
        await logoutCurrentUser();
      } catch (failure) {
        // 로그아웃이 확인된 뒤(redirect 신호)에만 이 기기의 초안을 지운다. 실패하면 초안과 열린 편집기를 그대로 둔다.
        if (isNavigationSignal(failure)) {
          await clearLocalDataAfterLogout(ownerId);
          return;
        }
        stopRenewing();
        releaseLock(ownerId, lock);
        pendingRef.current = false;
        setPending(false);
        setError(LOGOUT_FAILED_MESSAGE);
        return;
      }
      await clearLocalDataAfterLogout(ownerId);
    })();
  };

  const onSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    start();
  };

  return { onSubmit, start, pending, error, clearError: () => setError(null) };
}
