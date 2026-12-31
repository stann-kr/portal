/**
 * @file src/lib/actions/mentions.ts
 * @description 커뮤니티 멘션(캔버스 Mentions1213) 서버 action. 후보·받은 멘션·읽음은 모두 로그인한 본인 것만 다룬다.
 */
"use server";

import { isReadOnlyRequest } from "@/lib/request-write-gate";
import { and, count, eq, isNull } from "drizzle-orm";
import { createDb } from "@/db/client";
import { audienceAccess } from "@/lib/community-audience";
import { communityMentions, posts } from "@/db/schema";
import { requireAuth } from "@/lib/auth-guard";
import type { MentionCandidate } from "@/lib/mentions";
import {
  countUnreadMentions,
  listMentionCandidates,
  listUnreadMentions,
  markMentionRead,
  markPostMentionsRead,
  type MentionInboxItem,
} from "@/lib/mention-records";

/** 커뮤니티 글·댓글에서 내가 부를 수 있는 사람(수강생·커뮤니티 멤버·Stann, 나는 빼고). 글을 주면 그 글을 볼 수 있는 사람만. */
export async function getMentionCandidates(postId?: string): Promise<MentionCandidate[]> {
  const session = await requireAuth();
  const db = createDb();
  const [post] = postId ? await db.select({ audience: posts.audience }).from(posts).where(eq(posts.id, postId)).limit(1) : [];
  return listMentionCandidates(db, session.user.id!, session.user.role === "admin", post?.audience);
}

/** 아직 확인하지 않은, 나를 부른 멘션(최신 위). 학생 홈 카드·관리자 업무함 줄. */
export async function getMyUnreadMentions(): Promise<MentionInboxItem[]> {
  const session = await requireAuth();
  return listUnreadMentions(createDb(), session.user.id!, session.user.role === "admin");
}

/** 이 게시물(글·댓글)에서 나를 부르고 아직 확인하지 않은 멘션 수. 게시물을 열면 읽음으로 남길지 정한다. */
export async function countMyUnreadPostMentions(postId: string): Promise<number> {
  const session = await requireAuth();
  if (typeof postId !== "string" || !postId) return 0;
  const [row] = await createDb()
    .select({ value: count() })
    .from(communityMentions)
    .innerJoin(posts, and(eq(posts.id, communityMentions.postId), isNull(posts.deletedAt), audienceAccess(posts.audience, session)))
    .where(and(
      eq(communityMentions.postId, postId),
      eq(communityMentions.mentionedId, session.user.id!),
      isNull(communityMentions.readAt),
    ));
  return Number(row?.value ?? 0);
}

/** 홈 카드 "확인"·"보기", 업무함 줄: 내 멘션 하나를 읽음으로. 남의 멘션은 바꾸지 않는다. */
export async function markMyMentionRead(mentionId: string): Promise<void> {
  // 학생 시선(보기 전용)은 기록을 남기지 않는다.
  if (await isReadOnlyRequest()) return;
  const session = await requireAuth();
  if (typeof mentionId !== "string" || !mentionId) return;
  await markMentionRead(createDb(), session.user.id!, mentionId);
}

/** 게시물을 열었다: 그 글·댓글에서 나를 부른 멘션을 모두 읽음으로(알림을 눌러 연 경우 포함). */
export async function markMyPostMentionsRead(postId: string): Promise<void> {
  // 학생 시선(보기 전용)은 기록을 남기지 않는다.
  if (await isReadOnlyRequest()) return;
  const session = await requireAuth();
  if (typeof postId !== "string" || !postId) return;
  await markPostMentionsRead(createDb(), session.user.id!, postId);
}

/** 아직 확인하지 않은, 나를 부른 멘션 전체 수(업무함 "멘션" 칩). 목록은 최근 20건만 읽는다. */
export async function countMyUnreadMentions(): Promise<number> {
  const session = await requireAuth();
  return countUnreadMentions(createDb(), session.user.id!);
}
