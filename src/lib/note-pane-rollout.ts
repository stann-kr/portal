import { readRuntimeEnv } from "@/lib/runtime-env";

/** 실시간 보조 노트의 진입만 제어한다. 저장본과 날짜 메모는 별도다. */
export function isNotePaneEditingEnabled(): boolean {
  const value = readRuntimeEnv("NOTE_PANE_EDIT_ENABLED")?.toLowerCase();
  return value !== "0" && value !== "false";
}
