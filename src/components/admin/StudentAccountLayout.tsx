import type { ReactNode } from "react";
import { LedgerSection, LedgerSectionHeader } from "@/components/student-portal/today/HomeSection";
import { Button } from "@/components/ui/button";
import { SkeletonText } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";
import { AccountStatusRow, ACCOUNT_ACTION_BUTTON_CLASS } from "./OneTimeSecret";

export const CALENDAR_PLACEMENT = { statusClassName: "order-2", actionsClassName: "order-3 mt-3 md:mt-4" };
export const ACCOUNT_PLACEMENT = { statusClassName: "order-1", actionsClassName: "order-4 mt-3 md:mt-2" };
export const ARCHIVE_GROUP_CLASS = "flex flex-col gap-2.5 pt-3 md:gap-2 md:pt-4";
export const ARCHIVE_PLACEMENT = "order-6 mt-4";

export function ArchiveHelp() {
  return (
    <p className="text-xs leading-[18px] text-muted-foreground">
      로그인과 학생 목록·선택지에서 빠집니다. 기록은 남고 언제든 복원할 수 있습니다.
    </p>
  );
}

function PendingAccountRow({ label, statusClassName, actionsClassName }: {
  label: string;
  statusClassName: string;
  actionsClassName: string;
}) {
  return (
    <>
      <AccountStatusRow label={label} className={statusClassName}><SkeletonText className="w-16" /></AccountStatusRow>
      <div className={cn("flex flex-col", actionsClassName)}>
        <Button type="button" variant="outline" className={ACCOUNT_ACTION_BUTTON_CLASS}><SkeletonText /></Button>
      </div>
    </>
  );
}

export function AccountNotice({ invitation }: { invitation?: boolean }) {
  return (
    <p className="order-5 mt-3 text-xs leading-[18px] text-muted-foreground md:mt-4">
      {invitation === undefined
        ? <>구독 URL과 <SkeletonText className="w-[6em]" />는 발급 직후 한 번만 보입니다. 다시 발급하면 이전 값은 즉시 만료됩니다.</>
        : invitation
          ? "구독 URL과 가입 링크는 발급 직후 한 번만 보입니다. 다시 발급하면 이전 값은 즉시 만료됩니다."
          : "구독 URL과 임시 비밀번호는 발급 직후 한 번만 보입니다. 다시 발급하면 이전 값은 즉시 만료됩니다."}
    </p>
  );
}

/** 가입 여부와 발급 상태를 읽을 때까지 학생 정보와 동작을 연결하지 않는다. */
export function StudentAccountSection({ children, headingId = "account-heading" }: { children?: ReactNode; headingId?: string }) {
  return (
    <LedgerSection labelledBy={headingId}>
      <LedgerSectionHeader id={headingId} title="계정" />
      <div className="mt-3 flex flex-col md:mt-4">
        {children ?? (
          <>
            <PendingAccountRow label="캘린더 구독" {...CALENDAR_PLACEMENT} />
            <PendingAccountRow label="가입" {...ACCOUNT_PLACEMENT} />
            <AccountNotice />
            <div className={cn(ARCHIVE_GROUP_CLASS, ARCHIVE_PLACEMENT)}>
              <Button type="button" variant="outline" className={ACCOUNT_ACTION_BUTTON_CLASS}>수강 종료</Button>
              <ArchiveHelp />
            </div>
          </>
        )}
      </div>
    </LedgerSection>
  );
}
