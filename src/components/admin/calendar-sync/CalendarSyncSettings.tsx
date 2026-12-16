"use client";

import { useEffect, useId, useState } from "react";
import { X } from "lucide-react";
import type { CalendarSyncOverview } from "@/lib/actions/calendarSync";
import { googleOAuthResultMessage, type GoogleOAuthResult } from "@/lib/calendar-sync/google-oauth-result";
import { cn } from "@/lib/utils";
import { ConnectionCard } from "./ConnectionCard";
import { SyncSections } from "./CalendarSyncLayout";
import { ADMIN_ERROR_MARK_CLASS } from "@/components/admin-portal/family-look";

/**
 * 관리자 캘린더 동기화 설정: 서버 설정 안내, Google·iCloud 계정 연결, 연결별 학생 캘린더 매핑.
 * 화면 데이터는 server page가 읽고, 변경 뒤에는 router.refresh로 다시 받는다.
 */
export function CalendarSyncSettings({
  overview,
  result,
}: {
  overview: CalendarSyncOverview;
  result: GoogleOAuthResult | null;
}) {
  const { availability, connections, students, groups } = overview;
  const unavailableId = useId();
  const [banner, setBanner] = useState(result);
  const googleEnabled = availability.encryptionConfigured && availability.googleConfigured;
  useEffect(() => {
    // callback 결과는 한 번만 보이고, 새로고침·공유 주소에는 남기지 않는다.
    const url = new URL(window.location.href);
    if (!url.searchParams.has("google") && !url.searchParams.has("message")) return;
    url.searchParams.delete("google");
    url.searchParams.delete("message");
    window.history.replaceState(window.history.state, "", `${url.pathname}${url.search}${url.hash}`);
  }, []);

  return (
    <SyncSections
      availability={availability}
      unavailableId={unavailableId}
      banner={banner ? (
        <div
          role={banner.kind === "connected" ? "status" : "alert"}
          className={cn(
            "flex items-start justify-between gap-2 py-1.5 pl-3.5 pr-1.5",
            banner.kind === "connected" ? "bg-success-muted text-foreground" : "bg-destructive-muted",
          )}
        >
          <p className={cn("min-w-0 py-1 text-body md:text-ui", banner.kind !== "connected" && ADMIN_ERROR_MARK_CLASS)}>{googleOAuthResultMessage(banner)}</p>
          <button
            type="button"
            aria-label="알림 닫기"
            onClick={() => setBanner(null)}
            className="inline-flex size-11 shrink-0 items-center justify-center text-secondary-foreground hover:bg-background hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring md:fine-hover:size-7"
          >
            <X className="size-3.5" strokeWidth={1.6} aria-hidden="true" />
          </button>
        </div>
      ) : null}
    >
      {connections.length === 0 ? (
        <p className="bg-panel p-4 text-body text-muted-foreground md:text-ui">아직 연결한 캘린더 계정이 없습니다.</p>
      ) : (
        <div className="flex flex-col gap-4">
          {connections.map((connection) => (
            <ConnectionCard
              key={connection.id}
              connection={connection}
              targets={{ students, groups }}
              googleReconnectEnabled={googleEnabled}
            />
          ))}
        </div>
      )}
    </SyncSections>
  );
}
