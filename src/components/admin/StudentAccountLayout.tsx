import type { ReactNode } from "react";
import { LedgerSection, LedgerSectionHeader } from "@/components/student-portal/today/HomeSection";
import { Button } from "@/components/ui/button";
import { SkeletonText } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";
import { AccountStatusRow, ACCOUNT_ACTION_BUTTON_CLASS } from "./OneTimeSecret";

/** 학생 상세 오른쪽 구역(계정·캘린더·가이드 열람)의 본문 상자: 상태 줄·키·안내 글이 모두 띠 안 여백에 맞는다. */
export const ACCOUNT_BODY_CLASS = "mt-2 flex flex-col px-3.5";
export const ACCOUNT_PLACEMENT = { statusClassName: "order-1", actionsClassName: "order-2 mt-1.5" };
export const ARCHIVE_GROUP_CLASS = "flex flex-col gap-2";
export const ARCHIVE_PLACEMENT = "order-6 mt-5";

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
    <p className="order-3 mt-2 text-xs leading-[18px] text-muted-foreground">
      {invitation === undefined
        ? <><SkeletonText className="w-[6em]" />는 발급 직후 한 번만 보입니다. 다시 발급하면 이전 값은 즉시 만료됩니다.</>
        : invitation
          ? "가입 링크는 발급 직후 한 번만 보입니다. 다시 발급하면 이전 링크는 즉시 만료됩니다."
          : "임시 비밀번호는 발급 직후 한 번만 보입니다. 다시 발급하면 이전 값은 즉시 만료됩니다."}
    </p>
  );
}

/**
 * 학생 상세 개요 "계정" 구역: 가입 상태·임시 비밀번호(가입 링크), 그 아래 수강 종료와 가입 전 학생 삭제(IA-04, 위험 동작은 맨 아래).
 * 캘린더 구독 URL은 "캘린더" 구역(calendar-sync/StudentCalendarSection)으로 옮겼다.
 * 가입 여부와 발급 상태를 읽을 때까지 학생 정보와 동작을 연결하지 않는다.
 */
export function StudentAccountSection({ children, headingId = "account-heading" }: { children?: ReactNode; headingId?: string }) {
  return (
    <LedgerSection labelledBy={headingId}>
      <LedgerSectionHeader id={headingId} title="계정" />
      <div className={ACCOUNT_BODY_CLASS}>
        {children ?? (
          <>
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
