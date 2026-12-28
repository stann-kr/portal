import { readRuntimeEnv } from "@/lib/runtime-env";

type Role = string | null | undefined;
type Switch = "WORK_TABS_ENABLED" | "WORK_SPLIT_ENABLED" | "WORK_DOCUMENTS_ENABLED" | "WORK_MEMO_TABS_ENABLED" | "WORK_ADMIN_ENABLED" | "STUDENT_WORK_TABS_ENABLED";

function switchedOn(name: Switch): boolean {
  const value = readRuntimeEnv(name)?.trim().toLowerCase();
  return value !== "0" && value !== "false";
}

/** `WORK_*`는 관리자, `STUDENT_WORK_TABS_ENABLED`는 학생만 끈다. 서로의 화면에는 영향을 주지 않는다. */
export function isWorkTabsEnabled(role: Role): boolean {
  if (role === "student") return switchedOn("STUDENT_WORK_TABS_ENABLED");
  return role === "admin" && switchedOn("WORK_TABS_ENABLED");
}

/** 학생은 탭·분할·문서 작업을 한 스위치로 함께 켜고 끈다. */
export function isWorkSplitEnabled(role: Role): boolean {
  return isWorkTabsEnabled(role) && (role === "student" || switchedOn("WORK_SPLIT_ENABLED"));
}

export function isWorkDocumentsEnabled(role: Role): boolean {
  return isWorkTabsEnabled(role) && (role === "student" || switchedOn("WORK_DOCUMENTS_ENABLED"));
}

/** 하루 메모와 메모판은 관리자 화면이다. 학생에게는 켜지지 않는다. */
export function isWorkMemosEnabled(role: Role): boolean {
  return role === "admin" && isWorkTabsEnabled(role) && switchedOn("WORK_MEMO_TABS_ENABLED");
}

export function isAdminWorkspaceEnabled(role: Role): boolean {
  return role === "admin" && isWorkTabsEnabled(role) && switchedOn("WORK_ADMIN_ENABLED");
}
