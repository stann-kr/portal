import type { AuthSession } from "@/lib/auth-guard";

/** 한 번의 저장에서 푸시만 건너뛴다. 멘션·도착 기록과 재전송 판정은 그대로 둔다. */
export function isSilentPush(session: AuthSession, mode: unknown): boolean {
  return session.user.role === "admin" && mode === "silent";
}
