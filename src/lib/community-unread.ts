import { audienceAccess } from "@/lib/community-audience";
import { sql } from "drizzle-orm";
import type { DrizzleDb } from "@/db/client";
import type { CommunityBoardType } from "@/lib/community-location";

export type UnreadPost = {
  postId: string;
  boardType: CommunityBoardType | "SURVEY";
  category: string;
  newPost: number;
  newComments: number;
  /** 서버가 집계한 초와 그 초의 댓글 ID 목록(JSON). 모두 읽음에서 뒤늦은 댓글을 구별한다. */
  readAt?: number;
  boundaryIds?: string;
};

/** 목록 조회와 모두 읽음의 대상 판정을 공유한다. 경계 초에 실제로 받은 댓글만 넘긴다. */
export function unreadPostsSql(profileId: string, readAt: number, now = readAt) {
  const cutoff = now - 90 * 86400;
  return sql`
    SELECT p.id AS postId, p.board_type AS boardType, p.category,
      CASE WHEN v.post_id IS NULL AND p.author_id <> me.id
        AND p.created_at >= max(me.created_at, ${cutoff}) THEN 1 ELSE 0 END AS newPost,
      CASE WHEN count(c.id) > 0 AND (p.author_id = me.id OR EXISTS (
        SELECT 1 FROM comments AS mine WHERE mine.post_id = p.id AND mine.author_id = me.id
      )) THEN count(c.id) ELSE 0 END AS newComments,
      ${readAt} AS readAt, json_group_array(c.id) FILTER (WHERE c.created_at = ${readAt}) AS boundaryIds
    FROM profiles AS me
    JOIN posts AS p ON p.deleted_at IS NULL AND coalesce(p.created_at, 0) <= ${readAt}
    LEFT JOIN community_post_views AS v ON v.post_id = p.id AND v.profile_id = me.id
    LEFT JOIN comments AS c ON c.post_id = p.id
      AND c.created_at >= coalesce(v.last_viewed_at, 0)
      AND c.author_id <> me.id
    WHERE me.id = ${profileId} AND ${audienceAccess(sql`p.audience`, sql`me.account_status`)}
    GROUP BY p.id
    HAVING newPost = 1 OR newComments > 0
  `;
}

export async function queryCommunityUnread(db: DrizzleDb, profileId: string, studentView = false): Promise<UnreadPost[]> {
  const now = Math.floor(Date.now() / 1000);
  const cutoff = now - 90 * 86400;
  return db.all<UnreadPost>(sql`
    ${unreadPostsSql(profileId, now)}
    UNION ALL
    SELECT 'survey:' || s.id, 'SURVEY', '', 1, 0, ${now}, '[]'
    FROM profiles AS me
    JOIN surveys AS s ON s.deleted_at IS NULL AND s.status = 'OPEN' AND s.opened_at BETWEEN ${cutoff} AND ${now}
      AND (s.closes_at IS NULL OR s.closes_at > ${now})
    WHERE me.id = ${profileId} AND ${audienceAccess(sql`s.audience`, sql`me.account_status`)} AND me.role = 'student' AND ${studentView ? 1 : 0} = 0
      AND NOT EXISTS (
        SELECT 1 FROM survey_views AS v WHERE v.survey_id = s.id AND v.profile_id = me.id
      ) AND NOT EXISTS (
        SELECT 1 FROM survey_responses AS r WHERE r.survey_id = s.id AND r.student_id = me.id
      )
  `);
}
