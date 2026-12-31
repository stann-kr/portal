/**
 * 커뮤니티 게시물 읽음 기록(0034 `post_reads`). 학생이 게시물을 처음 연 때를 한 번 남기고,
 * 관리자만 누가 언제 읽었는지 본다. 개인별 새 소식(0051)은 글쓴이·관리자도 별도로 기록한다.
 */
"use server";

import { STUDENT_VIEW_WRITE_MESSAGE } from "@/lib/student-view";
import { isReadOnlyRequest } from "@/lib/request-write-gate";
import { audienceAccess } from "@/lib/community-audience";
import { and, asc, eq, isNull, ne, notLike, or, sql } from "drizzle-orm";
import { createDb } from "@/db/client";
import { postReads, postReminders, posts, profiles } from "@/db/schema";
import { notifyPush } from "@/lib/push/notify";
import { pushMessages } from "@/lib/push/messages";
import { findPushOffStudentIds, PUSH_REMINDER_COOLDOWN_SECONDS } from "@/lib/push-notice-audience";
import { requireAdmin, requirePortalAuth } from "@/lib/auth-guard";
import { INVITE_HASH_PREFIX } from "@/lib/password-storage";
import { unreadPostsSql } from "@/lib/community-unread";
import { communityAuthorName } from "@/lib/public-author-name";

/**
 * 학생이 게시물 상세를 열었을 때 부른다. 처음 한 번만 남고 다시 열어도 시각은 바뀌지 않는다.
 * 관리자·글쓴이, 휴지통에 있거나 없는 게시물은 아무것도 남기지 않는다.
 */
export async function recordPostRead(postId: string): Promise<void> {
  // 학생 시선(보기 전용)은 기록을 남기지 않는다.
  if (await isReadOnlyRequest()) return;
  const session = await requirePortalAuth();
  if (session.user.role !== "student") return;
  const studentId = session.user.id;
  if (typeof postId !== "string" || !postId || !studentId) return;
  const now = Math.floor(Date.now() / 1000);
  await createDb().run(sql`
    INSERT OR IGNORE INTO post_reads (post_id, student_id, first_read_at)
    SELECT id, ${studentId}, ${now} FROM posts
    WHERE id = ${postId} AND deleted_at IS NULL AND author_id <> ${studentId} AND ${audienceAccess(posts.audience, session)}
  `);
}

/**
 * 마지막으로 받은 댓글 목록의 경계 초를 남긴다. 같은 초의 댓글은 기본적으로 다시 센다.
 * 그 초가 끝났고 남이 쓴 댓글을 모두 화면에 받았을 때만 다음 초부터 센다.
 */
export async function recordCommunityPostView(postId: string, readAt: number, boundaryIds: string[]) {
  if (await isReadOnlyRequest()) return;
  const { user, membership } = await requirePortalAuth();
  if (!user.id || typeof postId !== "string" || !postId || !Number.isSafeInteger(readAt) ||
    readAt <= 0 || readAt > Math.floor(Date.now() / 1000) || !Array.isArray(boundaryIds)) return;
  // 경계 초의 댓글을 실제로 화면에 보낸 드문 경우만 그 초가 끝나기를 기다려 한 번에 기록한다.
  const remaining = (readAt + 1) * 1000 - Date.now();
  if (boundaryIds.length && remaining > 0) await new Promise((resolve) => setTimeout(resolve, remaining));
  const rows = await createDb().all<{ last_viewed_at: number }>(sql`
    INSERT INTO community_post_views (post_id, profile_id, last_viewed_at)
    SELECT p.id, ${user.id}, ${readAt} + CASE
      WHEN ${boundaryIds.length} > 0 AND unixepoch() > ${readAt} AND NOT EXISTS (
        SELECT 1 FROM comments AS c WHERE c.post_id = p.id AND c.created_at = ${readAt}
          AND c.author_id <> ${user.id} AND c.id NOT IN (SELECT value FROM json_each(${JSON.stringify(boundaryIds)}))
      ) THEN 1 ELSE 0 END
    FROM posts AS p WHERE p.id = ${postId} AND p.deleted_at IS NULL AND ${audienceAccess(sql`p.audience`, { membership })}
    ON CONFLICT(post_id, profile_id) DO UPDATE SET
      last_viewed_at = max(community_post_views.last_viewed_at, excluded.last_viewed_at)
    RETURNING last_viewed_at
  `);
  return rows[0]?.last_viewed_at;
}

/** 받은 믹스셋·채널 표시만 지운다. 실제 열람 기록(post_reads)은 건드리지 않는다. */
export async function clearCommunityUnread(readAt: number, targets: { postId: string; boundaryIds: string }[]) {
  if (await isReadOnlyRequest()) return false;
  const { user, studentView } = await requirePortalAuth();
  if (studentView || !user.id || !Number.isSafeInteger(readAt) || readAt <= 0 || readAt > Math.floor(Date.now() / 1000)
    || !Array.isArray(targets) || !targets.length
    || targets.some((row) => typeof row?.postId !== "string" || typeof row.boundaryIds !== "string")) return false;

  // 같은 초에 뒤늦게 달린 댓글이 있으면 그 초를 다시 센다. 경계 댓글이 없으면 기다리지 않는다.
  const remaining = (readAt + 1) * 1000 - Date.now();
  if (remaining > 0 && targets.some((row) => row.boundaryIds !== "[]")) {
    await new Promise((resolve) => setTimeout(resolve, remaining));
  }
  await createDb().run(sql`
    WITH unread AS (${unreadPostsSql(user.id, readAt, Math.floor(Date.now() / 1000))}),
      received AS (
        SELECT value ->> 'postId' AS id, value ->> 'boundaryIds' AS ids FROM json_each(${JSON.stringify(targets)})
      )
    INSERT INTO community_post_views (post_id, profile_id, last_viewed_at)
    SELECT u.postId, ${user.id}, ${readAt} + CASE
      WHEN r.ids <> '[]' AND unixepoch() > ${readAt} AND NOT EXISTS (
        SELECT value FROM json_each(u.boundaryIds) EXCEPT SELECT value FROM json_each(r.ids)
      ) THEN 1 ELSE 0 END
    FROM unread AS u JOIN received AS r ON r.id = u.postId
    WHERE u.boardType IN ('FEEDBACK', 'GENERAL')
    ON CONFLICT(post_id, profile_id) DO UPDATE SET
      last_viewed_at = max(community_post_views.last_viewed_at, excluded.last_viewed_at)
  `);
  return true;
}

export type PostReader = { id: string; name: string; firstReadAt: Date };
export type PostReadSummary = {
  readers: PostReader[];
  /** pushOff: 알림 받을 기기가 없거나 공지 알림을 끈 학생. */
  unread: { id: string; name: string; pushOff: boolean }[];
  /** 공지 게시물이면 안 읽은 학생에게 다시 알릴 수 있다. */
  canRemind: boolean;
  lastRemindedAt: Date | null;
};

/**
 * 관리자 전용: 이 게시물을 읽은 학생(처음 읽은 순)과 아직 안 읽은 학생(이름순). 글쓴이는 둘 다에서 뺀다.
 * 안 읽은 학생은 로그인할 수 있는 학생만 센다. 가입 전(비밀번호를 아직 정하지 않음) 학생은 읽을 수 없어 빼 둔다.
 */
export async function getPostReadSummary(postId: string): Promise<PostReadSummary | null> {
  await requireAdmin();
  const db = createDb();
  const [post] = await db
    .select({ authorId: posts.authorId, audience: posts.audience, boardType: posts.boardType, lastRemindedAt: postReminders.lastRemindedAt })
    .from(posts)
    .leftJoin(postReminders, eq(postReminders.postId, posts.id))
    .where(eq(posts.id, postId))
    .limit(1);
  if (!post) return null;

  const activeStudent = and(
    eq(profiles.role, "student"),
    audienceAccess(post.audience, profiles.accountStatus),
    ne(profiles.id, post.authorId),
  );
  const [readRows, students] = await Promise.all([
    db
      .select({ id: profiles.id, name: communityAuthorName(true), firstReadAt: postReads.firstReadAt })
      .from(postReads)
      .innerJoin(profiles, eq(profiles.id, postReads.studentId))
      .where(and(eq(postReads.postId, postId), activeStudent))
      .orderBy(asc(postReads.firstReadAt), asc(profiles.id)),
    db
      .select({ id: profiles.id, name: communityAuthorName(true) })
      .from(profiles)
      .where(and(
        activeStudent,
        // 가입 링크 hash만 가입 전으로 본다(storedCredentialState·학생 삭제 조건과 같은 기준).
        or(isNull(profiles.passwordHash), notLike(profiles.passwordHash, `${INVITE_HASH_PREFIX}%`)),
      )),
  ]);

  const readIds = new Set(readRows.map((row) => row.id));
  const unread = students.filter((student) => !readIds.has(student.id));
  const pushOff = await findPushOffStudentIds(db, unread.map((student) => student.id));
  return {
    readers: readRows.map((row) => ({ id: row.id, name: row.name ?? "이름 없음", firstReadAt: row.firstReadAt })),
    unread: unread
      .map((student) => ({ id: student.id, name: student.name ?? "이름 없음", pushOff: pushOff.has(student.id) }))
      .sort((a, b) => a.name.localeCompare(b.name, "ko")),
    canRemind: post.boardType === "ANNOUNCEMENT",
    lastRemindedAt: post.lastRemindedAt ?? null,
  };
}

/**
 * 관리자 전용: 공지 게시물을 아직 안 읽은 학생에게만 다시 알린다(2026-11-23 사용자 결정 "안읽은 학생 알림").
 * 휴지통에 있는 글·공지가 아닌 글은 거절하고, 10분 안에 다시 누르면 보내지 않는다.
 */
export async function remindPostUnread(
  postId: string,
): Promise<{ success: true; sentTo: number; remindedAt: Date } | { success: false; error: string }> {
  if (await isReadOnlyRequest()) return { success: false, error: STUDENT_VIEW_WRITE_MESSAGE };
  const session = await requireAdmin();
  if (typeof postId !== "string" || !postId) return { success: false, error: "게시물을 찾지 못했습니다." };
  const summary = await getPostReadSummary(postId);
  if (!summary || !summary.canRemind) return { success: false, error: "공지 게시물만 다시 알릴 수 있습니다." };
  if (summary.unread.length === 0) return { success: false, error: "안 읽은 사람이 없습니다." };
  const db = createDb();
  const [target] = await db.select({ title: posts.title, deletedAt: posts.deletedAt }).from(posts).where(eq(posts.id, postId)).limit(1);
  if (!target || target.deletedAt) return { success: false, error: "휴지통에 있는 공지는 다시 알릴 수 없습니다." };
  const now = Math.floor(Date.now() / 1000);
  const claimed = await db.all<{ post_id: string }>(sql`
    INSERT INTO post_reminders (post_id, last_reminded_at)
    SELECT id, ${now} FROM posts
    WHERE id = ${postId} AND board_type = 'ANNOUNCEMENT' AND deleted_at IS NULL
    ON CONFLICT(post_id) DO UPDATE SET last_reminded_at = excluded.last_reminded_at
    WHERE post_reminders.last_reminded_at <= ${now - PUSH_REMINDER_COOLDOWN_SECONDS}
    RETURNING post_id
  `);
  if (claimed.length === 0) return { success: false, error: "방금 다시 알렸습니다. 10분 뒤에 다시 보낼 수 있습니다." };
  await notifyPush(
    { kind: "profiles", profileIds: summary.unread.map((student) => student.id) },
    pushMessages.announcementReminder({ postId, title: target.title }),
    { excludeProfileId: session.user.id, community: { postId } },
  );
  return { success: true, sentTo: summary.unread.length, remindedAt: new Date(now * 1000) };
}
