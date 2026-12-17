import { readRuntimeEnv } from "@/lib/runtime-env";

export function isWorkTabsEnabled(role: string | null | undefined): boolean {
  const value = readRuntimeEnv("WORK_TABS_ENABLED")?.trim().toLowerCase();
  return role === "admin" && value !== "0" && value !== "false";
}
