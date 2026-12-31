import type { ReactNode } from "react";
import { CalendarFeedControl } from "@/components/admin/CalendarFeedControl";
import { ACCOUNT_ACTION_BUTTON_CLASS, AccountStatusRow } from "@/components/admin/OneTimeSecret";
import { ACCOUNT_BODY_CLASS } from "@/components/admin/StudentAccountLayout";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { StudentSettingSection } from "../StudentSettingSection";
import { SkeletonText } from "@/components/ui/skeleton";
import type { CalendarSyncTargetState } from "@/lib/actions/calendarSync";
import { CalendarSyncTargetPanel } from "./CalendarSyncTargetPanel";
import { PROVIDER_LABEL, studentCalendarAnchorId } from "./calendar-sync-ui";

/** 구역 안 한 갈래(캘린더 동기화·레슨 캘린더 가져오기·캘린더 내보내기)의 이름과 한 줄 설명. */
function CalendarPart({ title, description, children }: { title: string; description: string; children: ReactNode }) {
  return (
    <div className="flex flex-col gap-1.5">
      <div className="flex flex-col gap-0.5">
        <h3 className="text-body font-semibold text-foreground md:text-ui">{title}</h3>
        <p className="text-ui text-muted-foreground">{description}</p>
      </div>
      {children}
    </div>
  );
}

/**
 * 학생 상세 개요 "캘린더" 구역(IA-01·IA-02): 이 학생의 캘린더 기능 셋을 이름 한 벌로 나란히 둔다.
 * ① 캘린더 동기화(관리자 Google·iCloud 양방향) ② 레슨 캘린더 가져오기(학생이 붙인 iCal, 읽기 전용 상태만)
 * ③ 캘린더 내보내기(구독 URL 발급). `pending`이면(기다리는 화면) 값 자리를 비워 둔다.
 */
export function StudentCalendarSection({
  headingId,
  studentId,
  studentName,
  sync,
  feedIssuedAt,
  referenceTime,
  pending = false,
}: {
  headingId: string;
  studentId: string;
  studentName?: string;
  /** 서버가 읽은 동기화·가져오기 상태. undefined면 동기화 줄이 열릴 때 읽는다. */
  sync?: CalendarSyncTargetState | null;
  feedIssuedAt?: Date | null;
  referenceTime?: Date;
  /** 기다리는 화면(값 자리를 비우고 동작을 연결하지 않는다). */
  pending?: boolean;
}) {
  const lessonCalendar = sync?.lessonCalendarProvider;
  return (
    <StudentSettingSection
      headingId={headingId}
      title="캘린더"
      anchor={pending ? undefined : studentCalendarAnchorId(studentId)}
      status={pending ? undefined : lessonCalendar ? `레슨 · ${PROVIDER_LABEL[lessonCalendar]} 연결됨`
        : lessonCalendar === null ? "레슨 캘린더 미연결" : "연결 확인 불가"}
    >
      <div className={cn(ACCOUNT_BODY_CLASS, "mt-3 gap-5")}>
        <CalendarPart title="캘린더 동기화" description="Google·iCloud 캘린더와 포탈 레슨·일정을 양쪽으로 맞춥니다.">
          {pending ? (
            <p className="text-ui"><SkeletonText className="w-40" /></p>
          ) : (
            <CalendarSyncTargetPanel target={{ kind: "student", id: studentId }} targetName={studentName ?? "이 학생"} initial={sync} />
          )}
        </CalendarPart>
        <CalendarPart title="레슨 캘린더 가져오기" description="학생이 계정 메뉴에서 붙인 캘린더를 읽기만 합니다.">
          <AccountStatusRow label="상태">
            {pending ? <SkeletonText className="w-16" />
              : lessonCalendar ? `${PROVIDER_LABEL[lessonCalendar]} 연결됨`
                : lessonCalendar === null ? "학생이 아직 연결하지 않음" : "확인하지 못함"}
          </AccountStatusRow>
        </CalendarPart>
        <CalendarPart title="캘린더 내보내기" description="포탈 레슨을 학생 캘린더 앱에서 구독하는 URL입니다.">
          <div className="flex flex-col">
            {pending ? (
              <>
                <AccountStatusRow label="구독 URL"><SkeletonText className="w-16" /></AccountStatusRow>
                <Button type="button" variant="outline" className={cn(ACCOUNT_ACTION_BUTTON_CLASS, "mt-1.5")}><SkeletonText /></Button>
              </>
            ) : (
              <CalendarFeedControl studentId={studentId} issuedAt={feedIssuedAt} referenceTime={referenceTime} actionsClassName="mt-1.5" />
            )}
            <p className="mt-2 text-ui text-muted-foreground">
              구독 URL은 발급 직후 한 번만 보입니다. 다시 발급하면 이전 URL은 즉시 만료됩니다.
            </p>
          </div>
        </CalendarPart>
      </div>
    </StudentSettingSection>
  );
}
