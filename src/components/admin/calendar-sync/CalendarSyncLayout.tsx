import type { ReactNode } from "react";
import { ChevronDown } from "lucide-react";
import { Button, buttonClassName } from "@/components/ui/button";
import { SkeletonText } from "@/components/ui/skeleton";
import type { CalendarSyncOverview } from "@/lib/actions/calendarSync";
import { cn } from "@/lib/utils";
import { ICloudConnectForm } from "./ICloudConnectForm";
import { ACTION_BUTTON_CLASS, CALENDAR_SYNC_MESSAGES, GOOGLE_CONNECT_HREF, NOTICE_CLASS } from "./calendar-sync-ui";

export function CalendarSyncLayout({ children }: { children?: ReactNode }) {
  return (
    <div className="px-5 pb-8 pt-6 md:px-[clamp(20px,4.5vw,64px)] md:pb-20 md:pt-14">
      <div className="flex max-w-[760px] flex-col gap-6 md:gap-8 md:mx-auto">
        <header className="flex flex-col gap-1">
          <h1 className="text-mobile-title font-semibold tracking-display text-foreground md:text-display">캘린더 동기화</h1>
          <p className="text-body text-secondary-foreground">
            Google·iCloud 캘린더를 학생별로 연결해 포탈 레슨·일정과 양쪽으로 맞춥니다.
          </p>
        </header>
        {children ?? <SyncSections />}
      </div>
    </div>
  );
}

export function SyncSections({ availability, unavailableId, banner, children }: {
  availability?: CalendarSyncOverview["availability"];
  unavailableId?: string;
  banner?: ReactNode;
  children?: ReactNode;
}) {
  const googleEnabled = availability?.encryptionConfigured && availability.googleConfigured;
  return (
    <div className="flex flex-col gap-6 md:gap-8">
      {banner}
      {!availability ? (
        <div className={cn(NOTICE_CLASS, "border-transparent")}>
          <p><SkeletonText className="w-[17em]" /> <SkeletonText className="w-[8em]" /></p>
          <p className="text-ui touch:min-h-11"><SkeletonText className="w-32" /></p>
        </div>
      ) : !googleEnabled ? (
        <div className={cn(NOTICE_CLASS, "border-warning-border bg-warning-muted text-foreground")}>
          <p id={unavailableId}>
            서버 설정이 필요해 {availability.encryptionConfigured ? "Google" : "Google·iCloud"} 캘린더를 연결할 수 없습니다.
          </p>
          <details className="group">
            <summary className="flex w-full cursor-pointer list-none items-center gap-1.5 rounded-sm text-ui touch:min-h-11 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring [&::-webkit-details-marker]:hidden">
              <ChevronDown className="size-4 group-open:rotate-180" aria-hidden="true" />
              필요한 서버 설정
            </summary>
            <div className="flex flex-col gap-1 break-words text-ui [overflow-wrap:anywhere]">
              {!availability.encryptionConfigured ? <p>{CALENDAR_SYNC_MESSAGES.encryptionMissing}</p> : null}
              {!availability.googleConfigured ? <p>{CALENDAR_SYNC_MESSAGES.googleMissing}</p> : null}
            </div>
          </details>
        </div>
      ) : null}

      <section aria-labelledby="calendar-sync-connect-heading" className="flex flex-col gap-4">
        <div className="flex flex-col gap-1">
          <h2 id="calendar-sync-connect-heading" className="text-md font-semibold text-foreground">계정 연결</h2>
          <p className="text-body text-secondary-foreground md:text-ui">
            Stann 계정의 공유 캘린더를 연결하면 학생별로 고른 캘린더와 포탈 레슨·일정을 양쪽으로 맞춥니다.
          </p>
        </div>
        <div className="flex flex-col gap-3 border-t border-border pt-4">
          <div className="flex flex-col gap-2 md:flex-row md:items-center md:justify-between md:gap-4">
            <div className="flex min-w-0 flex-col gap-0.5">
              <h3 className="text-body font-medium text-foreground">Google 캘린더</h3>
              <p className="text-ui text-muted-foreground md:text-xs">Google 로그인 화면에서 캘린더 접근을 허용하면 이 화면으로 돌아옵니다.</p>
            </div>
            {googleEnabled ? (
              <a href={GOOGLE_CONNECT_HREF} className={buttonClassName({ className: cn(ACTION_BUTTON_CLASS, "w-full md:w-auto") })}>
                Google 계정 연결
              </a>
            ) : (
              <Button type="button" disabled aria-describedby={unavailableId} className={cn(ACTION_BUTTON_CLASS, "w-full md:w-auto")}>
                Google 계정 연결
              </Button>
            )}
          </div>
        </div>
        <ICloudConnectForm
          inactive={!availability}
          disabled={!availability?.encryptionConfigured}
          describedBy={!availability?.encryptionConfigured ? unavailableId : undefined}
        />
      </section>

      <section aria-labelledby="calendar-sync-connections-heading" className="flex flex-col gap-4">
        <h2 id="calendar-sync-connections-heading" className="text-md font-semibold text-foreground">연결된 계정</h2>
        {children ?? <p className="border-t border-border pt-4 text-body md:text-ui"><SkeletonText className="w-52" /></p>}
      </section>
    </div>
  );
}
