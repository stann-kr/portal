import { currentStudentViewId } from "@/lib/student-view";
import { readNotificationPermission, readPushOwner, readPushSupport } from "./push-client";

const DISMISS_STORAGE_KEY = "portal:push-prompt-dismissed-at";
export type PromptKind = "hidden" | "ask" | "install" | "blocked" | "in-app" | "unsupported";

export function rememberDismiss(now: number): void {
  try {
    window.localStorage.setItem(DISMISS_STORAGE_KEY, String(now));
  } catch {
    // 저장소를 쓸 수 없으면 이번 화면에서만 숨긴다.
  }
}

/** 목록이 밀리지 않게 구독 상태는 마지막으로 확인한 이 기기의 계정 표시만 읽는다. */
export function readPromptKind(ownerId: string, isAdmin: boolean): PromptKind {
  if (currentStudentViewId() !== null) return "hidden";
  try {
    const at = Number(window.localStorage.getItem(DISMISS_STORAGE_KEY));
    if (at > 0 && Date.now() - at < (isAdmin ? 14 : 7) * 86_400_000) return "hidden";
  } catch { /* 저장소 없이도 안내한다. */ }
  const support = readPushSupport(!isAdmin);
  if (support === "needs-install") return "install";
  if (support !== "supported") return isAdmin ? "hidden" : support;
  const permission = readNotificationPermission();
  if (permission === "default") return "ask";
  if (isAdmin) return "hidden";
  if (permission === "denied") return "blocked";
  return permission === "granted" && readPushOwner() === ownerId ? "hidden" : "ask";
}
