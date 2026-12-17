/**
 * @file src/components/app-shell/CollabNotifyRefresh.tsx
 * @description 알림 room(`notify:<topic>:<id>`)에 읽기로 붙어, 대상이 바뀌었다는 알림이 오면 화면을 바로 다시 받는다.
 * Q&A 답글·상태, 학생 홈 최근 노트와 학생별 노트 목록이 다른 창에서 바뀌면 바로 다시 받는다.
 * - 다시 연결됐을 때 room 순번(seq)이 마지막으로 본 값과 다르면 그사이 놓친 알림이 있으므로 한 번 다시 받는다.
 * - 입력 중이면(`shouldSkipRouteRefresh`) 미뤘다가 입력이 멈추면 받는다(알림을 버리지 않는다).
 * - 연결돼 있는 동안(`connected`, 잠시 쉬는 `paused` 포함)은 기본적으로 주기 재조회를 5분으로 늘린다.
 *   노트 목록은 알림이 없는 열람·멤버십 변경도 확인하므로 `keepPollingInterval`로 기존 간격을 유지한다.
 * - binding이 없는 환경(next dev)은 연결하지 않고, 기존 `RouteAutoRefresh` 30초 재조회가 그대로 따라온다.
 * - yjs·연결 코드는 마운트한 뒤에 받는다(학생 홈 첫 화면 JS와 Worker 첫 요청에서 뺀다). 받지 못하면 네트워크가
 *   돌아왔을 때 한 번만 더 받아 보고, 그래도 안 되면 연결 없이 `RouteAutoRefresh` 재조회만 남는다.
 * - 연결을 준비하다 실패하면 그때까지 만든 문서·연결을 정리하고 오류를 console에 남긴다(화면은 재조회로 따라온다).
 */
"use client";

import { useEffect, useRef } from "react";
import { useTabLocation, useTabRefresh } from "./tabs/tab-location";
import { formatCollabDocKey, type CollabNotifyTopic } from "@/lib/collab/doc-key";
import { shouldSkipRouteRefresh } from "./RouteAutoRefresh";
import { markCollabNotifyLive } from "./collab-notify-live";

/** 알림이 몰려도 이 간격보다 자주 다시 받지 않는다. */
export const COLLAB_NOTIFY_MIN_GAP_MS = 1_500;
/** 입력 중이라 미룬 새로 받기를 다시 확인하는 간격. */
export const COLLAB_NOTIFY_DEFER_MS = 1_500;

type CollabNotifyModules = [typeof import("yjs"), Pick<typeof import("@/lib/collab/client/provider"), "CollabProvider">];

const loadCollabNotifyModules = (): Promise<CollabNotifyModules> =>
  Promise.all([import("yjs"), import("@/lib/collab/client/provider")]);

/**
 * `since`: 화면을 서버가 그린 시각(ms). 처음 연결했을 때 room의 마지막 알림이 그보다 늦으면(그리는 사이의 변경) 한 번 다시 받는다.
 * `load`: 연결 코드를 받는 함수. 받지 못하는 경우를 재현하는 테스트만 바꾼다.
 */
export function CollabNotifyRefresh({
  topic,
  id,
  since,
  keepPollingInterval = false,
  load = loadCollabNotifyModules,
}: {
  topic: CollabNotifyTopic;
  id: string;
  since: number;
  /** 멤버십·학생 열람처럼 알림이 없는 변경도 30초 안에 확인해야 하는 목록에서 사용한다. */
  keepPollingInterval?: boolean;
  load?: () => Promise<CollabNotifyModules>;
}) {
  const tab = useTabLocation();
  const active = tab?.active ?? true;
  const tabId = tab?.tabId;
  const refresh = useTabRefresh();
  const refreshRef = useRef(refresh);
  const sinceRef = useRef(since);
  const loadRef = useRef(load);
  useEffect(() => {
    refreshRef.current = refresh;
    sinceRef.current = since;
    loadRef.current = load;
  });

  useEffect(() => {
    if (!active) return;
    let key: string;
    try {
      key = formatCollabDocKey({ kind: "notify", topic, id });
    } catch {
      return;
    }
    let cancelled = false;
    let teardown: (() => void) | null = null;
    let retried = false;
    let onOnline: (() => void) | null = null;

    const connect = ([Y, { CollabProvider }]: CollabNotifyModules) => {
      if (cancelled) return;
      // 만든 것마다 정리를 바로 등록한다. 아래 준비가 도중에 실패해도 문서·연결·listener가 남지 않는다.
      const cleanups: (() => void)[] = [];
      teardown = () => {
        for (const cleanup of cleanups.splice(0).reverse()) cleanup();
      };
      const doc = new Y.Doc();
      cleanups.push(() => doc.destroy());
      const provider = new CollabProvider(doc, { request: { key }, localEpoch: null });
      cleanups.push(() => provider.destroy());
      let lastSeq: number | null = null;
      let lastRefreshAt = 0;
      let pending = false;
      let timer: ReturnType<typeof setTimeout> | null = null;

      const run = () => {
        timer = null;
        if (!pending) return;
        const wait = COLLAB_NOTIFY_MIN_GAP_MS - (Date.now() - lastRefreshAt);
        if (wait > 0) {
          timer = setTimeout(run, wait);
          return;
        }
        if (document.visibilityState === "hidden" || shouldSkipRouteRefresh(document, tabId)) {
          timer = setTimeout(run, COLLAB_NOTIFY_DEFER_MS);
          return;
        }
        pending = false;
        lastRefreshAt = Date.now();
        refreshRef.current();
      };
      const request = () => {
        pending = true;
        if (!timer) timer = setTimeout(run, 0);
      };
      cleanups.push(() => {
        if (timer) clearTimeout(timer);
      });
      cleanups.push(provider.on("seq", (seq, reason, changedAt) => {
        const previous = lastSeq;
        lastSeq = seq;
        // 첫 연결: 화면을 그린 뒤에 온 알림이 있으면 따라잡는다. 그 뒤로는 순번이 바뀌면(놓친 알림 포함) 다시 받는다.
        if (previous === null && reason === "hello") {
          if (typeof changedAt === "number" && changedAt > sinceRef.current) request();
          return;
        }
        if (previous !== seq) request();
      }));
      // 연결된 동안만 주기 재조회를 늘린다. 끊기거나(offline·denied 등) 정리되면 원래 간격으로 돌린다.
      let releaseLive: (() => void) | null = null;
      const syncLive = (status: string) => {
        const live = status === "connected" || status === "paused";
        if (live && !releaseLive) releaseLive = markCollabNotifyLive();
        if (!live && releaseLive) {
          releaseLive();
          releaseLive = null;
        }
      };
      cleanups.push(() => {
        releaseLive?.();
        releaseLive = null;
      });
      if (!keepPollingInterval) {
        cleanups.push(provider.on("status", syncLive));
        syncLive(provider.status);
      }
      const onVisible = () => {
        if (document.visibilityState === "visible" && pending && !timer) timer = setTimeout(run, 0);
      };
      document.addEventListener("visibilitychange", onVisible);
      cleanups.push(() => document.removeEventListener("visibilitychange", onVisible));
    };

    const start = () => {
      void loadRef.current()
        .then(connect, () => {
          // 연결 코드를 받지 못했다(오프라인, 배포 직후 옛 chunk). 네트워크가 돌아오면 한 번만 더 받아 본다.
          // 그래도 안 되면 RouteAutoRefresh 재조회가 대신한다.
          if (cancelled || retried) return;
          retried = true;
          onOnline = () => {
            onOnline = null;
            if (!cancelled) start();
          };
          window.addEventListener("online", onOnline, { once: true });
        })
        .catch((error: unknown) => {
          // 연결을 준비하다 실패했다. 그때까지 만든 것을 정리하고 오류를 남긴다.
          teardown?.();
          teardown = null;
          console.error("[collab-notify] 알림 연결을 준비하지 못했습니다.", error);
        });
    };
    start();

    return () => {
      cancelled = true;
      if (onOnline) window.removeEventListener("online", onOnline);
      teardown?.();
    };
  }, [active, id, topic, keepPollingInterval, tabId]);

  return null;
}
