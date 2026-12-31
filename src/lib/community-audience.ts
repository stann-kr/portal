import { sql, type SQLWrapper } from "drizzle-orm";
import type { posts } from "@/db/schema";
import type { AuthSession } from "@/lib/auth-guard";

export type CommunityAudience = typeof posts.$inferSelect.audience;

/** 세션이 읽을 수 있는 공개 범위. null은 수강생·관리자로 별도 제한이 없다. */
export function requiredAudience(viewer: Pick<AuthSession, "membership">) {
  return viewer.membership === "community" ? "ALL" : null;
}

/** 세션으로 읽을 때와 DB에서 대상자를 세거나 발송할 때 같은 공개 범위를 적용한다. */
export function audienceAccess(
  audience: CommunityAudience | SQLWrapper,
  viewer: Pick<AuthSession, "membership"> | SQLWrapper,
) {
  if (!("getSQL" in viewer)) {
    const required = requiredAudience(viewer);
    return required ? sql`${audience} = ${required}` : sql`1`;
  }
  return sql`(${viewer} = 'ACTIVE' OR (${viewer} = 'COMMUNITY' AND ${audience} = 'ALL'))`;
}

/** 세션 대신 확인된 계정 id만 전달받는 첨부·멘션·공동 편집 경로. */
export function profileAudienceAccess(audience: SQLWrapper, profileId: string) {
  return sql`EXISTS (SELECT 1 FROM profiles AS viewer WHERE viewer.id = ${profileId}
    AND ${audienceAccess(audience, sql`viewer.account_status`)})`;
}
