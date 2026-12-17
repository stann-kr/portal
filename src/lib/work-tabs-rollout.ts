import { readRuntimeEnv } from "@/lib/runtime-env";

export function isWorkTabsEnabled(role: string | null | undefined): boolean {
  const value = readRuntimeEnv("WORK_TABS_ENABLED")?.trim().toLowerCase();
  return role === "admin" && value !== "0" && value !== "false";
}

export function isWorkSplitEnabled(role: string | null | undefined): boolean {
  const value = readRuntimeEnv("WORK_SPLIT_ENABLED")?.trim().toLowerCase();
  return isWorkTabsEnabled(role) && value !== "0" && value !== "false";
}

export function isWorkDocumentsEnabled(role: string | null | undefined): boolean {
  const value = readRuntimeEnv("WORK_DOCUMENTS_ENABLED")?.trim().toLowerCase();
  return isWorkTabsEnabled(role) && value !== "0" && value !== "false";
}

export function isWorkMemosEnabled(role: string | null | undefined): boolean {
  const value = readRuntimeEnv("WORK_MEMO_TABS_ENABLED")?.trim().toLowerCase();
  return isWorkTabsEnabled(role) && value !== "0" && value !== "false";
}

export function isAdminWorkspaceEnabled(role: string | null | undefined): boolean {
  const value = readRuntimeEnv("WORK_ADMIN_ENABLED")?.trim().toLowerCase();
  return isWorkTabsEnabled(role) && value !== "0" && value !== "false";
}
