import { and, eq, inArray, sql } from "drizzle-orm";
import type { DrizzleDb } from "@/db/client";
import { profiles, pushMutedCategories, pushSubscriptions } from "@/db/schema";
import type { DocumentAtomicStatement } from "@/lib/document-lifecycle-atomic";
import type { PushCategory } from "./messages";
import { signedUpRecipients } from "@/lib/push-notice-audience";
import { ACTIVE_ACCOUNT_STATUS } from "@/lib/student-status";
import type { PushSendOutcome, PushTarget } from "./send";

export type StoredPushTarget = PushTarget & { id: string; profileId: string };

/** 연속 실패가 이만큼 쌓이면 끊긴 구독으로 보고 지운다(기기는 다음에 화면을 열 때 다시 등록한다). */
export const PUSH_MAX_CONSECUTIVE_FAILURES = 10;

/**
 * 이 기기(endpoint)의 구독을 지금 계정에 저장한다. 같은 기기에서 다른 계정이 켜면 그 계정으로 옮긴다.
 */
export async function upsertPushSubscription(
  db: DrizzleDb,
  profileId: string,
  target: PushTarget,
  now: Date = new Date(),
): Promise<void> {
  await db
    .insert(pushSubscriptions)
    .values({
      id: crypto.randomUUID(),
      profileId,
      endpoint: target.endpoint,
      p256dh: target.p256dh,
      auth: target.auth,
      createdAt: now,
      updatedAt: now,
    })
    .onConflictDoUpdate({
      target: pushSubscriptions.endpoint,
      set: {
        profileId,
        p256dh: target.p256dh,
        auth: target.auth,
        updatedAt: now,
        failureCount: 0,
        // 다른 계정에서 옮겨 오면 처음 만든 시각을 새로 둔다(created_at <= updated_at 유지).
        createdAt: sql`CASE WHEN ${pushSubscriptions.profileId} = ${profileId} THEN ${pushSubscriptions.createdAt} ELSE ${Math.floor(now.getTime() / 1000)} END`,
      },
    });
}

/** 본인 계정의 이 기기 구독만 지운다. */
export async function deletePushSubscription(db: DrizzleDb, profileId: string, endpoint: string): Promise<void> {
  await db
    .delete(pushSubscriptions)
    .where(and(eq(pushSubscriptions.profileId, profileId), eq(pushSubscriptions.endpoint, endpoint)));
}

/**
 * 비밀번호를 바꾸거나 초기화할 때 그 계정의 다른 기기 구독을 지우는 문장(비밀번호 UPDATE와 같은 batch에서 실행한다).
 * 이전 로그인은 거부되는데 알림만 계속 가는 일을 막는다. keepEndpoint(지금 비밀번호를 바꾼 기기)만 남기고, null이면 모두 지운다.
 * 남기지 못한 기기는 새 비밀번호로 로그인해 화면을 열 때 다시 등록된다(NotificationSettingsControl의 syncSubscriptionInBackground).
 */
export function disconnectOtherPushDevicesStatement(profileId: string, keepEndpoint: string | null): DocumentAtomicStatement {
  return {
    query: "DELETE FROM push_subscriptions WHERE profile_id = ? AND endpoint IS NOT ?",
    params: [profileId, keepEndpoint],
  };
}

export async function readPushSubscriptionState(
  db: DrizzleDb,
  profileId: string,
  endpoint: string | null,
): Promise<{ registered: boolean; deviceCount: number }> {
  const rows = await db
    .select({ endpoint: pushSubscriptions.endpoint })
    .from(pushSubscriptions)
    .where(eq(pushSubscriptions.profileId, profileId));
  return {
    registered: endpoint !== null && rows.some((row) => row.endpoint === endpoint),
    deviceCount: rows.length,
  };
}

export async function findOwnPushTarget(db: DrizzleDb, profileId: string, endpoint: string): Promise<StoredPushTarget | null> {
  const [row] = await db
    .select({
      id: pushSubscriptions.id,
      profileId: pushSubscriptions.profileId,
      endpoint: pushSubscriptions.endpoint,
      p256dh: pushSubscriptions.p256dh,
      auth: pushSubscriptions.auth,
    })
    .from(pushSubscriptions)
    .where(and(eq(pushSubscriptions.profileId, profileId), eq(pushSubscriptions.endpoint, endpoint)))
    .limit(1);
  return row ?? null;
}

export type PushAudience =
  | { kind: "profiles"; profileIds: readonly string[] }
  | { kind: "role"; role: "admin" | "student" }
  | { kind: "everyone" };

/** 커뮤니티 알림만 멤버에게 연다. 전송 직전에 글·설문 공개 범위나 발송 당시의 명단을 다시 확인한다. */
export type CommunityPushSource = { postId: string } | { surveyId: string } | { noticeId: string };

type PushRecipientScope =
  | { kind: "enrolled-students" }
  | { kind: "community-eligible"; source: CommunityPushSource };

/** 계정 지정·role·전체 발송 모두 같은 기본값이다. 커뮤니티 종류와 출처가 함께 있을 때만 멤버를 포함한다. */
function pushRecipientScope(category?: PushCategory, source?: CommunityPushSource): PushRecipientScope {
  if (source && (category === "announcement" || category === "community_post" ||
      category === "community_comment" || category === "mention")) {
    return { kind: "community-eligible", source };
  }
  return { kind: "enrolled-students" };
}

function pushRecipientCondition(scope: PushRecipientScope) {
  if (scope.kind === "enrolled-students") return eq(profiles.accountStatus, ACTIVE_ACCOUNT_STATUS);
  const { source } = scope;
  if ("noticeId" in source) {
    return and(signedUpRecipients("ALL"), sql`EXISTS (SELECT 1 FROM push_notice_recipients r
      WHERE r.notice_id = ${source.noticeId} AND r.student_id = profiles.id)`);
  }
  if ("surveyId" in source) {
    return sql`EXISTS (SELECT 1 FROM surveys s WHERE s.id = ${source.surveyId}
      AND s.deleted_at IS NULL AND s.status = 'OPEN' AND ${signedUpRecipients(sql`s.audience`)})`;
  }
  return sql`EXISTS (SELECT 1 FROM posts p WHERE p.id = ${source.postId} AND p.deleted_at IS NULL
    AND ((profiles.role = 'admin' AND profiles.account_status = 'ACTIVE') OR ${signedUpRecipients(sql`p.audience`)}))`;
}

/** 받는 사람 id를 한 statement에 싣는 수(D1 bind 상한 100보다 작게). */
const PUSH_TARGET_ID_CHUNK = 90;

/**
 * 받는 사람의 구독. 보낸 사람 본인(excludeProfileId)과 이 종류(category)를 끈 계정은 빼고, 지금 있는 계정만 고른다.
 * 커뮤니티 외에는 ACTIVE만 받는다. 구독은 지우지 않는다.
 * category가 없으면(테스트 알림) 끈 종류를 보지 않는다.
 */
export async function listPushTargets(
  db: DrizzleDb,
  audience: PushAudience,
  excludeProfileId?: string,
  category?: PushCategory,
  community?: CommunityPushSource,
): Promise<StoredPushTarget[]> {
  const eligible = pushRecipientCondition(pushRecipientScope(category, community));
  const columns = {
    id: pushSubscriptions.id,
    profileId: pushSubscriptions.profileId,
    endpoint: pushSubscriptions.endpoint,
    p256dh: pushSubscriptions.p256dh,
    auth: pushSubscriptions.auth,
  };
  let rows: StoredPushTarget[];
  if (audience.kind === "profiles") {
    const ids = [...new Set(audience.profileIds)].filter((id) => id && id !== excludeProfileId);
    if (ids.length === 0) return [];
    // D1은 statement 하나에 bind를 100개까지만 받는다. 받는 사람이 많으면 나눠 읽는다.
    rows = [];
    for (let start = 0; start < ids.length; start += PUSH_TARGET_ID_CHUNK) {
      rows.push(...await db
        .select(columns)
        .from(pushSubscriptions)
        .innerJoin(profiles, eq(profiles.id, pushSubscriptions.profileId))
        .where(and(
          inArray(pushSubscriptions.profileId, ids.slice(start, start + PUSH_TARGET_ID_CHUNK)),
          eligible,
        )));
    }
  } else if (audience.kind === "role") {
    rows = await db
      .select(columns)
      .from(pushSubscriptions)
      .innerJoin(profiles, eq(profiles.id, pushSubscriptions.profileId))
      .where(and(eq(profiles.role, audience.role), eligible));
  } else {
    rows = await db
      .select(columns)
      .from(pushSubscriptions)
      .innerJoin(profiles, eq(profiles.id, pushSubscriptions.profileId))
      .where(eligible);
  }
  const candidates = excludeProfileId ? rows.filter((row) => row.profileId !== excludeProfileId) : rows;
  if (!category || candidates.length === 0) return candidates;
  // 후보 계정 id를 bind하지 않는다(알림을 켠 계정이 100개를 넘으면 D1이 거절해 아무에게도 가지 않는다).
  // 이 종류를 끈 계정은 계정 수를 넘지 않으므로 종류만으로 읽어 여기서 거른다.
  const muted = await db
    .select({ profileId: pushMutedCategories.profileId })
    .from(pushMutedCategories)
    .where(eq(pushMutedCategories.category, category));
  if (muted.length === 0) return candidates;
  const mutedIds = new Set(muted.map((row) => row.profileId));
  return candidates.filter((row) => !mutedIds.has(row.profileId));
}

/** 이 계정이 끈 알림 종류. */
export async function readMutedPushCategories(db: DrizzleDb, profileId: string): Promise<PushCategory[]> {
  const rows = await db
    .select({ category: pushMutedCategories.category })
    .from(pushMutedCategories)
    .where(eq(pushMutedCategories.profileId, profileId));
  return rows.map((row) => row.category as PushCategory);
}

/** 이 계정의 알림 종류 하나를 켜거나 끈다(여러 번 불러도 같은 결과). */
export async function setPushCategoryEnabled(
  db: DrizzleDb,
  profileId: string,
  category: PushCategory,
  enabled: boolean,
): Promise<void> {
  if (enabled) {
    await db
      .delete(pushMutedCategories)
      .where(and(eq(pushMutedCategories.profileId, profileId), eq(pushMutedCategories.category, category)));
    return;
  }
  await db.insert(pushMutedCategories).values({ profileId, category }).onConflictDoNothing();
}

export type PushOutcomeRecord = { id: string; outcome: PushSendOutcome };

/**
 * 한 번 보낸 여러 기기의 결과를 남긴다. 사라진 구독과 실패가 계속 쌓인 구독은 지운다.
 * 기기마다 statement를 나누지 않고 결과 종류별로 묶어(D1 bind 100개 제한에 맞춰 나눠) 쓴다.
 * 한 종류의 쓰기가 실패해도 나머지 종류는 끝까지 쓰고, 실패는 마지막에 올린다.
 */
export async function recordPushOutcomes(db: DrizzleDb, results: readonly PushOutcomeRecord[], now: Date = new Date()): Promise<void> {
  const chunksOf = (outcome: PushSendOutcome): string[][] => {
    const ids = [...new Set(results.filter((result) => result.outcome === outcome).map((result) => result.id))];
    const chunks: string[][] = [];
    for (let start = 0; start < ids.length; start += PUSH_TARGET_ID_CHUNK) chunks.push(ids.slice(start, start + PUSH_TARGET_ID_CHUNK));
    return chunks;
  };
  const writes: Promise<void>[] = [
    ...chunksOf("gone").map(async (ids) => {
      await db.delete(pushSubscriptions).where(inArray(pushSubscriptions.id, ids));
    }),
    ...chunksOf("sent").map(async (ids) => {
      await db
        .update(pushSubscriptions)
        .set({ lastSuccessAt: now, failureCount: 0 })
        .where(inArray(pushSubscriptions.id, ids));
    }),
    ...chunksOf("failed").map(async (ids) => {
      await db
        .update(pushSubscriptions)
        .set({ failureCount: sql`${pushSubscriptions.failureCount} + 1` })
        .where(inArray(pushSubscriptions.id, ids));
      await db
        .delete(pushSubscriptions)
        .where(and(inArray(pushSubscriptions.id, ids), sql`${pushSubscriptions.failureCount} >= ${PUSH_MAX_CONSECUTIVE_FAILURES}`));
    }),
  ];
  const failed = (await Promise.allSettled(writes)).find((result) => result.status === "rejected");
  if (failed) throw failed.reason;
}

/** 기기 하나의 결과를 남긴다. */
export async function recordPushOutcome(db: DrizzleDb, id: string, outcome: PushSendOutcome, now: Date = new Date()): Promise<void> {
  await recordPushOutcomes(db, [{ id, outcome }], now);
}
