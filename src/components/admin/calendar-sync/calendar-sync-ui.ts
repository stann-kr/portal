import type { ExternalCalendarProvider } from "@/db/schema";
import { FIELD_SURFACE_CLASS } from "@/components/ui/input";
import { cn } from "@/lib/utils";

export const GOOGLE_CONNECT_HREF = "/api/calendar-connections/google/start";

export const PROVIDER_LABEL: Record<ExternalCalendarProvider, string> = {
  GOOGLE: "Google 캘린더",
  ICLOUD: "iCloud 캘린더",
};

export const CALENDAR_SYNC_MESSAGES = {
  encryptionMissing: "설정 필요: 서버에 EXTERNAL_CALENDAR_ENCRYPTION_KEY가 없어 외부 캘린더 연결이 꺼져 있습니다.",
  googleMissing: "Google 연동 설정(GOOGLE_CALENDAR_CLIENT_ID/SECRET)이 없어 Google 연결이 꺼져 있습니다.",
  unexpected: "결과를 확인하지 못했습니다. 잠시 후 다시 시도해 주세요.",
} as const;

// 캔버스 입력과 같은 높이·모서리·초점 선(AssignmentTaskForms의 select와 같은 값).
export const SELECT_CLASS = cn(FIELD_SURFACE_CLASS, "h-11 w-full min-w-0 px-3 text-base md:h-8 md:text-ui");
/** 칸 이름: 한글 라벨(Jost 12px, 자간 0.04em). */
export const FIELD_LABEL_CLASS = "label-ko text-muted-foreground";
export const ACTION_BUTTON_CLASS = "h-11 text-body md:h-8 md:text-ui";
/** 안내 면: 선 없이 바탕 톤만(쓰는 곳에서 바탕을 정한다). */
export const NOTICE_CLASS = "px-3.5 py-2.5 text-body md:text-ui";
/** 화면 구역 띠(한 구역에 한 번). */
export const SECTION_BAND_CLASS = "flex min-h-9 items-center bg-muted px-3.5 text-ui font-semibold text-foreground";

/** 학생 상세 개요의 "캘린더" 구역 id(캘린더 동기화 화면의 학생 이름이 이 자리로 바로 간다, IA-01). */
export function studentCalendarAnchorId(studentId: string): string {
  return `student-calendar-${studentId}`;
}
