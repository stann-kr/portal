import { sql } from "drizzle-orm";
import { profiles } from "@/db/schema";

/**
 * 다른 사용자에게 내려가는 작성자 표시 이름.
 * 이메일 전체를 응답에 싣지 않도록 표시 이름이 없을 때만 `@` 앞부분을 서버에서 잘라 보낸다.
 * `profiles`를 join한 select에서만 쓴다.
 */
export const publicAuthorName = sql<string | null>`coalesce(${profiles.displayName}, nullif(substr(${profiles.email}, 1, instr(${profiles.email}, '@') - 1), ''))`;

/** 그룹 멤버·그룹 노트. 관리자 전용 기록은 기존 실명 표시를 유지한다. */
export function groupDisplayName(isAdmin: boolean) {
  return isAdmin ? profiles.displayName : sql<string | null>`coalesce(nullif(${profiles.nickname}, ''), ${profiles.displayName})`;
}

/** 커뮤니티에서만 관리자가 활동명과 실명을 함께 본다. */
export function communityAuthorName(isAdmin: boolean) {
  const nickname = sql`nullif(${profiles.nickname}, '')`;
  return isAdmin
    ? sql<string | null>`coalesce(${nickname} || ' (' || ${publicAuthorName} || ')', ${nickname}, ${publicAuthorName})
        || CASE WHEN ${profiles.accountStatus} = 'COMMUNITY' THEN ' · 멤버' ELSE '' END`
    : sql<string | null>`coalesce(${nickname}, ${publicAuthorName})`;
}
