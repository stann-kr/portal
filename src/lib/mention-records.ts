/**
 * 커뮤니티 멘션 기록(0045 `community_mentions`, 캔버스 Mentions1213) — 서버 action에서만 부른다.
 *
 * - 부를 수 있는 사람: 가입한 수강생·커뮤니티 멤버와 관리자(Stann). 나 자신은 없다.
 * - 서버는 넘어온 id를 다시 확인한다. 글 본문 HTML의 멘션 표식도 같은 기준으로 맞춰(rewriteMentionSpans)
 *   저장 HTML의 표식과 기록이 어긋나지 않게 한다. 앞서 저장된 본문에 이미 있던 표식(지금은 보관된 계정 등)은
 *   글자를 그대로 두되 새로 기록·알림하지 않는다.
 * - 글·댓글을 고치면 새로 불린 사람의 줄만 더하고(알림 대상), 빠진 사람의 줄은 지운다.
 */
import { and, desc, eq, inArray, isNull, ne, or, sql } from "drizzle-orm";
import { profileAudienceAccess, type CommunityAudience } from "@/lib/community-audience";
import { alias } from "drizzle-orm/sqlite-core";
import type { DrizzleDb } from "@/db/client";
import { comments, communityMentions, posts, profiles } from "@/db/schema";
import { signedUpRecipients } from "@/lib/push-notice-audience";
import { ACTIVE_ACCOUNT_STATUS } from "@/lib/student-status";
import {
  commentEditableText,
  commentHtmlWithMentions,
  MENTION_ID_PATTERN,
  MENTION_MAX_PER_TARGET,
  mentionExcerpt,
  mentionIdsInHtml,
  sortMentionCandidates,
  type MentionCandidate,
  type PickedMention,
} from "@/lib/mentions";
import { rewriteMentionSpans } from "@/lib/sanitize-html";

/** D1 bind 상한(100)보다 작게 나눠 읽는다. */
const ID_CHUNK = 90;
/** 학생 홈 카드·업무함 줄에 보이는 최대 수. */
export const MENTION_INBOX_LIMIT = 20;

function mentionableProfile(audience: CommunityAudience) {
  return or(
    and(eq(profiles.role, "admin"), eq(profiles.accountStatus, ACTIVE_ACCOUNT_STATUS)),
    signedUpRecipients(audience),
  );
}

type MentionProfile = { displayName: string | null; nickname: string | null; email: string };

function profileName(row: MentionProfile, isAdmin = false): string {
  const real = row.displayName?.trim() || row.email.split("@")[0] || "이름 없음";
  if (!row.nickname) return real;
  return isAdmin ? `${row.nickname} (${real})` : row.nickname;
}

const nameColumns = { id: profiles.id, displayName: profiles.displayName, nickname: profiles.nickname, email: profiles.email };

/** 저장본은 두고 표식만 현재 이름으로 바꾼다. 수강 종료한 사람도 포함하고, 관리자용 실명은 편집기에 넣지 않는다. */
export async function displayMentions<T extends { contentHtml: string }>(
  db: DrizzleDb, rows: T[], isAdmin = false, editable = false,
): Promise<(T & { editHtml?: string })[]> {
  const ids = [...new Set(rows.flatMap((row) => mentionIdsInHtml(row.contentHtml)))];
  if (!ids.length) return rows;
  const people = new Map<string, MentionProfile>();
  for (let start = 0; start < ids.length; start += ID_CHUNK) {
    const chunk = await db.select(nameColumns).from(profiles).where(inArray(profiles.id, ids.slice(start, start + ID_CHUNK)));
    for (const person of chunk) people.set(person.id, person);
  }
  function render(html: string, admin: boolean) {
    return rewriteMentionSpans(html, (id, label) => {
      const person = people.get(id);
      return person ? profileName(person, admin) : label;
    });
  }
  return rows.map((row) => {
    const contentHtml = render(row.contentHtml, isAdmin);
    const editHtml = editable && isAdmin ? render(row.contentHtml, false) : contentHtml;
    return { ...row, contentHtml, ...(editHtml !== contentHtml ? { editHtml } : {}) };
  });
}

export async function publicMentionHtml(db: DrizzleDb, contentHtml: string) {
  return (await displayMentions(db, [{ contentHtml }]))[0]!.contentHtml;
}

/** 이 사람이 부를 수 있는 사람(이름순). */
export async function listMentionCandidates(db: DrizzleDb, viewerId: string, isAdmin = false, audience: CommunityAudience = "ALL"): Promise<MentionCandidate[]> {
  const rows = await db
    .select({ ...nameColumns, role: profiles.role, status: profiles.accountStatus })
    .from(profiles)
    .where(and(ne(profiles.id, viewerId), mentionableProfile(audience)));
  return sortMentionCandidates(rows.map((row) => ({
    id: row.id,
    name: profileName(row, isAdmin),
    // 관리자가 작성 중에 공개 범위를 바꿀 때만 후보를 다시 거른다. 학생에게는 계정 상태를 보내지 않는다.
    ...(isAdmin && row.status === "COMMUNITY" ? { community: true as const } : {}),
    ...(isAdmin && row.nickname ? { mentionName: row.nickname } : {}),
    role: row.role === "admin" ? "admin" as const : "student" as const,
  })));
}

/** 넘어온 id 중 actor가 지금 부를 수 있는 사람(id → 서버 이름). 모양이 틀린 id·나 자신은 뺀다. */
export async function resolveMentionTargets(db: DrizzleDb, ids: readonly string[], actorId: string, audience: CommunityAudience): Promise<Map<string, string>> {
  const wanted = [...new Set(ids)].filter((id) => MENTION_ID_PATTERN.test(id) && id !== actorId).slice(0, MENTION_MAX_PER_TARGET);
  const resolved = new Map<string, string>();
  for (let start = 0; start < wanted.length; start += ID_CHUNK) {
    const rows = await db
      .select(nameColumns)
      .from(profiles)
      .where(and(inArray(profiles.id, wanted.slice(start, start + ID_CHUNK)), mentionableProfile(audience)));
    for (const row of rows) resolved.set(row.id, profileName(row));
  }
  return resolved;
}

/**
 * 정화한 글 본문의 멘션 표식을 맞춘다. 부를 수 있는 사람은 서버 이름으로, 앞서 저장된 본문에 있던 사람(kept)은
 * 글자 그대로 두고, 그 밖의 표식(위조·나 자신·새로 넣은 수강 종료 학생)은 표식을 걷어 글자만 남긴다.
 */
export async function reconcilePostMentions(
  db: DrizzleDb,
  sanitizedHtml: string,
  actorId: string,
  previousHtml: string | null,
  audience: CommunityAudience,
): Promise<{ html: string; targets: Map<string, string> }> {
  const ids = mentionIdsInHtml(sanitizedHtml);
  if (ids.length === 0) return { html: sanitizedHtml, targets: new Map() };
  const targets = await resolveMentionTargets(db, ids, actorId, audience);
  const kept = new Set(previousHtml ? mentionIdsInHtml(previousHtml) : []);
  const html = rewriteMentionSpans(sanitizedHtml, (id, label) => {
    const name = targets.get(id);
    if (name !== undefined) return name;
    return kept.has(id) ? label : null;
  });
  // 한도를 넘긴 사람(resolveMentionTargets가 자른 뒤)은 표식이 없으니 기록도 없다.
  return { html, targets };
}

/**
 * 댓글 평문 → 저장 HTML. 고른 사람(id) 중 부를 수 있는 사람은 서버 이름으로, 고치기 전 댓글에 있던 사람은
 * 그때 이름으로 표식을 만든다. 그 밖의 id는 버린다(글자는 평문 그대로 남는다).
 */
export async function buildCommentMentionHtml(
  db: DrizzleDb,
  content: string,
  requestedIds: readonly string[],
  actorId: string,
  previousHtml: string | null,
  audience: CommunityAudience,
): Promise<{ html: string; targets: Map<string, string> }> {
  const targets = await resolveMentionTargets(db, requestedIds, actorId, audience);
  const previous = previousHtml ? commentEditableText(previousHtml).mentions : [];
  const picked: PickedMention[] = [];
  for (const id of new Set(requestedIds)) {
    const name = targets.get(id) ?? (id !== actorId ? previous.find((mention) => mention.id === id)?.name : undefined);
    if (name) picked.push({ id, name });
  }
  const html = commentHtmlWithMentions(content, picked);
  // 표식이 실제로 남은 사람만 기록한다(입력에서 "@이름"을 지운 사람은 빠진다).
  const present = new Set(mentionIdsInHtml(html));
  return { html, targets: new Map([...targets].filter(([id]) => present.has(id))) };
}

/**
 * 한 글 본문(commentId null) 또는 댓글의 멘션 기록을 저장 HTML에 맞춘다. 새로 불린 사람(부를 수 있는 사람 중 줄이 없던 사람)의
 * id를 돌려준다(알림 대상). 저장 HTML에서 빠진 사람의 줄은 지운다. 남아 있지만 지금 부를 수 없는 사람의 줄은 그대로 둔다.
 */
export async function syncMentionRecords(
  db: DrizzleDb,
  input: { postId: string; commentId: string | null; authorId: string; html: string; targets: ReadonlyMap<string, string>; now?: Date },
): Promise<string[]> {
  const present = new Set(mentionIdsInHtml(input.html));
  const targetCondition = input.commentId === null
    ? and(eq(communityMentions.postId, input.postId), isNull(communityMentions.commentId))
    : and(eq(communityMentions.postId, input.postId), eq(communityMentions.commentId, input.commentId));
  const existing = await db
    .select({ id: communityMentions.id, mentionedId: communityMentions.mentionedId })
    .from(communityMentions)
    .where(targetCondition);
  const removed = existing.filter((row) => !present.has(row.mentionedId)).map((row) => row.id);
  for (let start = 0; start < removed.length; start += ID_CHUNK) {
    await db.delete(communityMentions).where(inArray(communityMentions.id, removed.slice(start, start + ID_CHUNK)));
  }
  const had = new Set(existing.map((row) => row.mentionedId));
  // 본문에 나오는 순서대로(알림 받는 사람 순서도 같다).
  const fresh = [...present].filter((id) => input.targets.has(id) && !had.has(id) && id !== input.authorId);
  if (fresh.length === 0) return [];
  const createdAt = input.now ?? new Date();
  const inserted: string[] = [];
  // 한 줄에 칸 7개라 bind 상한 아래로 묶는다.
  for (let start = 0; start < fresh.length; start += 12) {
    const rows = await db
      .insert(communityMentions)
      .values(fresh.slice(start, start + 12).map((mentionedId) => ({
        id: crypto.randomUUID(),
        mentionedId,
        authorId: input.authorId,
        postId: input.postId,
        commentId: input.commentId,
        createdAt,
        readAt: null,
      })))
      // 동시에 같은 사람을 넣으면(재시도) 부분 unique가 한 줄만 남긴다.
      .onConflictDoNothing()
      .returning({ mentionedId: communityMentions.mentionedId });
    inserted.push(...rows.map((row) => row.mentionedId));
  }
  return inserted;
}

export type MentionInboxItem = {
  id: string;
  postId: string;
  commentId: string | null;
  postTitle: string;
  authorName: string;
  excerpt: string;
  createdAt: Date;
};

const mentionAuthor = alias(profiles, "mention_author");

/** 아직 확인하지 않은, 나를 부른 멘션(최신 위). 휴지통 글과 지운 댓글의 멘션은 없다. */
export async function listUnreadMentions(db: DrizzleDb, profileId: string, isAdmin = false, limit = MENTION_INBOX_LIMIT): Promise<MentionInboxItem[]> {
  const rows = await db
    .select({
      id: communityMentions.id,
      postId: communityMentions.postId,
      commentId: communityMentions.commentId,
      postTitle: posts.title,
      authorDisplayName: mentionAuthor.displayName,
      authorEmail: mentionAuthor.email,
      authorNickname: mentionAuthor.nickname,
      // 본문은 앞부분만 읽는다(글 본문은 수백 KB일 수 있다).
      postHead: sql<string>`substr(${posts.contentHtml}, 1, 4000)`,
      commentHtml: comments.contentHtml,
      createdAt: communityMentions.createdAt,
    })
    .from(communityMentions)
    .innerJoin(posts, and(eq(posts.id, communityMentions.postId), isNull(posts.deletedAt), profileAudienceAccess(posts.audience, profileId)))
    .innerJoin(mentionAuthor, eq(mentionAuthor.id, communityMentions.authorId))
    .leftJoin(comments, eq(comments.id, communityMentions.commentId))
    .where(and(eq(communityMentions.mentionedId, profileId), isNull(communityMentions.readAt)))
    // 같은 초에 생긴 줄은 나중에 넣은 줄이 위(rowid).
    .orderBy(desc(communityMentions.createdAt), desc(sql`community_mentions.rowid`))
    .limit(limit);
  const visible = await displayMentions(db, rows.map((row) => ({ ...row, contentHtml: row.commentHtml ?? row.postHead })), isAdmin);
  return visible
    // 댓글 멘션인데 댓글이 없으면(지우는 중) 보이지 않는다. cascade가 곧 줄을 지운다.
    .filter((row) => row.commentId === null || row.commentHtml !== null)
    .map((row) => ({
      id: row.id,
      postId: row.postId,
      commentId: row.commentId,
      postTitle: row.postTitle,
      authorName: profileName({ displayName: row.authorDisplayName, email: row.authorEmail, nickname: row.authorNickname }, isAdmin),
      excerpt: mentionExcerpt(row.contentHtml),
      createdAt: row.createdAt,
    }));
}

/** 아직 확인하지 않은, 나를 부른 멘션 수(업무함 칩·사이드바 배지). listUnreadMentions와 같은 조건이다. */
export async function countUnreadMentions(db: DrizzleDb, profileId: string): Promise<number> {
  const [row] = await db
    .select({ value: sql<number>`count(*)` })
    .from(communityMentions)
    .innerJoin(posts, and(eq(posts.id, communityMentions.postId), isNull(posts.deletedAt), profileAudienceAccess(posts.audience, profileId)))
    .innerJoin(mentionAuthor, eq(mentionAuthor.id, communityMentions.authorId))
    .leftJoin(comments, eq(comments.id, communityMentions.commentId))
    .where(and(
      eq(communityMentions.mentionedId, profileId),
      isNull(communityMentions.readAt),
      or(isNull(communityMentions.commentId), sql`${comments.id} IS NOT NULL`),
    ));
  return Number(row?.value ?? 0);
}

/** 내 멘션 하나를 읽음으로(처음 한 번). 남의 멘션은 바꾸지 않는다. */
export async function markMentionRead(db: DrizzleDb, profileId: string, mentionId: string, now = new Date()): Promise<void> {
  await db
    .update(communityMentions)
    .set({ readAt: now })
    .where(and(eq(communityMentions.id, mentionId), eq(communityMentions.mentionedId, profileId), isNull(communityMentions.readAt),
      sql`EXISTS (SELECT 1 FROM posts WHERE posts.id = community_mentions.post_id AND posts.deleted_at IS NULL
        AND ${profileAudienceAccess(posts.audience, profileId)})`));
}

/** 게시물을 열면 그 글·댓글에서 나를 부른 멘션을 모두 읽음으로. */
export async function markPostMentionsRead(db: DrizzleDb, profileId: string, postId: string, now = new Date()): Promise<void> {
  await db
    .update(communityMentions)
    .set({ readAt: now })
    .where(and(eq(communityMentions.postId, postId), eq(communityMentions.mentionedId, profileId), isNull(communityMentions.readAt),
      sql`EXISTS (SELECT 1 FROM posts WHERE posts.id = community_mentions.post_id AND posts.deleted_at IS NULL
        AND ${profileAudienceAccess(posts.audience, profileId)})`));
}
