import { sql } from "drizzle-orm";
import type { DrizzleDb } from "@/db/client";
import type { CommunityBoardType } from "@/lib/community-location";

export type UnreadPost = {
  postId: string;
  boardType: CommunityBoardType;
  category: string;
  newPost: number;
  newComments: number;
};

/** 글마다 한 줄. 같은 초에 조회 뒤 들어온 댓글도 놓치지 않도록 경계 초를 포함한다. */
export async function queryCommunityUnread(db: DrizzleDb, profileId: string): Promise<UnreadPost[]> {
  const cutoff = Math.floor(Date.now() / 1000) - 90 * 86400;
  return db.all<UnreadPost>(sql`
    SELECT p.id AS postId, p.board_type AS boardType, p.category,
      CASE WHEN v.post_id IS NULL AND p.author_id <> me.id
        AND p.created_at >= max(me.created_at, ${cutoff}) THEN 1 ELSE 0 END AS newPost,
      CASE WHEN count(c.id) > 0 AND (p.author_id = me.id OR EXISTS (
        SELECT 1 FROM comments AS mine WHERE mine.post_id = p.id AND mine.author_id = me.id
      )) THEN count(c.id) ELSE 0 END AS newComments
    FROM profiles AS me
    JOIN posts AS p ON p.deleted_at IS NULL
    LEFT JOIN community_post_views AS v ON v.post_id = p.id AND v.profile_id = me.id
    LEFT JOIN comments AS c ON c.post_id = p.id
      AND c.created_at >= coalesce(v.last_viewed_at, 0)
      AND c.author_id <> me.id
    WHERE me.id = ${profileId}
    GROUP BY p.id
    HAVING newPost = 1 OR newComments > 0
  `);
}
