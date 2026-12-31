import { createDb, type DrizzleDb } from "@/db/client";
import { runAfterResponse } from "@/lib/after-response";
import { assertWritableRequest, isReadOnlyRequest } from "@/lib/request-write-gate";
import { readPushConfig } from "./config";
import type { PushCategory, PushMessage } from "./messages";
import { sendWebPush, type PushSendOutcome } from "./send";
import { listPushTargets, recordPushOutcomes, type PushAudience, type CommunityPushSource, type PushOutcomeRecord, type StoredPushTarget } from "./store";
import type { VapidKeys } from "./web-push-crypto";

export type { PushAudience } from "./store";

export type PushDeliveryDeps = {
  readConfig: () => VapidKeys | null;
  listTargets: (audience: PushAudience, excludeProfileId?: string, category?: PushCategory, community?: CommunityPushSource) => Promise<StoredPushTarget[]>;
  send: (target: StoredPushTarget, message: PushMessage, keys: VapidKeys) => Promise<PushSendOutcome>;
  /** 보낸 기기 전체의 결과를 한 번에 남긴다. */
  record: (results: readonly PushOutcomeRecord[]) => Promise<void>;
};

export type PushDeliverySummary = { sent: number; gone: number; failed: number };

function defaultDeps(): PushDeliveryDeps {
  let db: DrizzleDb | null = null;
  const database = () => (db ??= createDb());
  return {
    readConfig: () => readPushConfig(),
    listTargets: (audience, excludeProfileId, category, community) => listPushTargets(database(), audience, excludeProfileId, category, community),
    send: (target, message, keys) => sendWebPush(target, message, keys),
    record: (results) => recordPushOutcomes(database(), results),
  };
}

/**
 * 받는 사람의 모든 기기로 보낸다. 키가 없으면(기능 꺼짐) DB를 읽지 않고 끝낸다.
 * 기기 하나의 발송 실패가 다른 기기의 발송을 막지 않고, 결과 저장이 실패해도 발송 결과는 그대로 돌려준다.
 * 결과는 모든 발송이 끝난 뒤 한 번에 남긴다(기기마다 DB를 왕복하지 않는다).
 */
export async function deliverPush(
  audience: PushAudience,
  message: PushMessage,
  options: { excludeProfileId?: string; excludeProfileIds?: readonly string[]; community?: CommunityPushSource } = {},
  deps: PushDeliveryDeps = defaultDeps(),
): Promise<PushDeliverySummary> {
  await assertWritableRequest();
  const summary: PushDeliverySummary = { sent: 0, gone: 0, failed: 0 };
  const keys = deps.readConfig();
  if (!keys) return summary;
  const category = message.category === "test" ? undefined : message.category;
  const listed = await deps.listTargets(audience, options.excludeProfileId, category, options.community);
  // 같은 일로 다른 알림을 받는 사람(새 글이 부른 사람은 멘션 알림만)은 뺀다.
  const skipped = new Set(options.excludeProfileIds ?? []);
  const targets = skipped.size > 0 ? listed.filter((target) => !skipped.has(target.profileId)) : listed;
  const results = await Promise.all(targets.map(async (target): Promise<PushOutcomeRecord> => {
    const outcome = await deps.send(target, message, keys).catch((): PushSendOutcome => "failed");
    summary[outcome] += 1;
    return { id: target.id, outcome };
  }));
  if (results.length > 0) await deps.record(results).catch(() => undefined);
  return summary;
}

/**
 * 저장이 끝난 action에서 부른다. 응답을 보낸 뒤 발송하며, 실패는 log만 남기고 action 결과를 바꾸지 않는다.
 * 보낸 사람 본인(excludeProfileId)은 받지 않는다.
 */
export async function notifyPush(
  audience: PushAudience,
  message: PushMessage,
  options: { excludeProfileId?: string; excludeProfileIds?: readonly string[]; community?: CommunityPushSource } = {},
): Promise<void> {
  if (await isReadOnlyRequest()) return;
  await runAfterResponse(async () => {
    try {
      const summary = await deliverPush(audience, message, options);
      if (summary.sent + summary.gone + summary.failed === 0) return;
      const tag = message.tag?.split(":")[0] ?? "message";
      const line = JSON.stringify({ event: "push_delivery", kind: tag, ...summary });
      if (summary.failed > 0) console.warn(line);
      else console.log(line);
    } catch {
      console.error(JSON.stringify({ event: "push_delivery", outcome: "error" }));
    }
  }).catch(() => undefined);
}
