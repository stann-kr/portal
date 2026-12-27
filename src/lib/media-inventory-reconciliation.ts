import { inArray } from "drizzle-orm";
import type { DbContext } from "@/db/client";
import { guideAssets, mediaObjects } from "@/db/schema";
import { asDocumentReadDb } from "@/lib/document-lifecycle-atomic";
import { audioPeaksBaseObjectKey, isManagedFinalMediaObjectKey, parseMediaUuidV4 } from "@/lib/media-lifecycle";

const CURSOR_KEYS = {
  "media/": ".portal-maintenance/media-final-reconciliation-v1.json",
  "guide/": ".portal-maintenance/guide-reconciliation-v1.json",
};
type Prefix = keyof typeof CURSOR_KEYS;
// 가이드 업로드는 객체를 먼저 저장한다. 아직 D1에 등록하는 중인 파일과 업로드 시각 미상 파일을 보호한다.
const GUIDE_GRACE_MS = 24 * 60 * 60_000;
const RECONCILIATION_DELETE_TIMEOUT_MS = 2_000;

export interface RuntimeR2InventoryObject {
  key: string;
  uploaded?: Date;
}

export interface RuntimeR2InventoryBucket {
  list(options: {
    prefix: string;
    limit: number;
    startAfter?: string;
  }): Promise<{ objects: RuntimeR2InventoryObject[]; truncated: boolean }>;
  get(key: string): Promise<{ text(): Promise<string> } | null>;
  put(key: string, value: string): Promise<unknown>;
  delete(key: string | string[]): Promise<void>;
}

export type MediaInventoryReconciliationResult = {
  inspected: number;
  deleted: number;
  preserved: number;
  invalid: number;
  failed: number;
  cycleCompleted: boolean;
  budgetExhausted: boolean;
};

function emptyResult(): MediaInventoryReconciliationResult {
  return {
    inspected: 0,
    deleted: 0,
    preserved: 0,
    invalid: 0,
    failed: 0,
    cycleCompleted: false,
    budgetExhausted: false,
  };
}

function isSafeReconciliationCursor(value: string, prefix: Prefix): boolean {
  return (
    value.startsWith(prefix) &&
    value.length <= 1_024 &&
    !value.includes("\0")
  );
}

async function readStartAfter(
  bucket: RuntimeR2InventoryBucket,
  prefix: Prefix,
): Promise<string | undefined> {
  const object = await bucket.get(CURSOR_KEYS[prefix]);
  if (!object) return undefined;
  try {
    const parsed = JSON.parse(await object.text()) as {
      version?: unknown;
      startAfter?: unknown;
    };
    return parsed.version === 1 &&
      typeof parsed.startAfter === "string" &&
      isSafeReconciliationCursor(parsed.startAfter, prefix)
      ? parsed.startAfter
      : undefined;
  } catch {
    return undefined;
  }
}

async function saveStartAfter(
  bucket: RuntimeR2InventoryBucket,
  prefix: Prefix,
  startAfter: string | undefined,
): Promise<void> {
  if (!startAfter) {
    await bucket.delete(CURSOR_KEYS[prefix]);
    return;
  }
  await bucket.put(
    CURSOR_KEYS[prefix],
    JSON.stringify({ version: 1, startAfter }),
  );
}

async function deleteWithTimeout(
  bucket: RuntimeR2InventoryBucket,
  objectKey: string,
): Promise<void> {
  let timeout: ReturnType<typeof setTimeout> | undefined;
  try {
    await Promise.race([
      bucket.delete(objectKey),
      new Promise<never>((_resolve, reject) => {
        timeout = setTimeout(
          () => reject(new Error("R2_RECONCILIATION_DELETE_TIMEOUT")),
          RECONCILIATION_DELETE_TIMEOUT_MS,
        );
      }),
    ]);
  } finally {
    if (timeout) clearTimeout(timeout);
  }
}

/** final prefix를 bounded page로 순회해 registry가 없거나 삭제 상태인 object를 재삭제한다. */
export async function reconcileManagedFinalMediaObjects(
  context: DbContext,
  bucket: RuntimeR2InventoryBucket,
  input: {
    limit?: number;
    shouldContinue?: () => boolean;
  } = {},
): Promise<MediaInventoryReconciliationResult> {
  const shouldContinue = input.shouldContinue ?? (() => true);
  const requestedLimit = input.limit ?? 50;
  const limit = Number.isSafeInteger(requestedLimit)
    ? Math.min(Math.max(requestedLimit, 1), 100)
    : 50;
  // 별도 cursor로 두 저장소를 순회하되 한 실행의 검사 예산은 늘리지 않는다.
  const guideLimit = Math.floor(limit / 5);
  const result = await reconcilePage(context, bucket, "media/", limit - guideLimit, shouldContinue);
  if (!guideLimit || result.budgetExhausted) return result;
  const guides = await reconcilePage(context, bucket, "guide/", guideLimit, shouldContinue);
  return {
    inspected: result.inspected + guides.inspected,
    deleted: result.deleted + guides.deleted,
    preserved: result.preserved + guides.preserved,
    invalid: result.invalid + guides.invalid,
    failed: result.failed + guides.failed,
    cycleCompleted: result.cycleCompleted && guides.cycleCompleted,
    budgetExhausted: guides.budgetExhausted,
  };
}

async function reconcilePage(
  context: DbContext,
  bucket: RuntimeR2InventoryBucket,
  prefix: Prefix,
  limit: number,
  shouldContinue: () => boolean,
) {
  const result = emptyResult();
  if (!shouldContinue()) {
    result.budgetExhausted = true;
    return result;
  }

  const startAfter = await readStartAfter(bucket, prefix);
  const page = await bucket.list({
    prefix,
    limit,
    ...(startAfter ? { startAfter } : {}),
  });
  // 파형 JSON(`<audio key>.peaks.json`)은 그 오디오 final의 상태를 따른다.
  const registryKeyOf = (key: string) => {
    if (prefix === "guide/") {
      const id = parseMediaUuidV4(key.slice(prefix.length));
      return id && key === prefix + id ? key : null;
    }
    return isManagedFinalMediaObjectKey(key) ? key : audioPeaksBaseObjectKey(key);
  };
  const managedKeys = [
    ...new Set(
      page.objects
        .map((object) => registryKeyOf(object.key))
        .filter((key): key is string => key !== null),
    ),
  ];
  const db = asDocumentReadDb(context);
  const protectedKeys = new Set<string>();
  if (managedKeys.length && prefix === "guide/") {
    const rows = await db.select({ objectKey: guideAssets.objectKey }).from(guideAssets)
      .where(inArray(guideAssets.objectKey, managedKeys));
    // 페이지에 붙이지 않은 공용 이미지도 등록 행이 있으면 보존한다.
    for (const row of rows) protectedKeys.add(row.objectKey);
  } else if (managedKeys.length) {
    const rows = await db.select({ objectKey: mediaObjects.objectKey, state: mediaObjects.state }).from(mediaObjects)
      .where(inArray(mediaObjects.objectKey, managedKeys));
    for (const row of rows) if (row.state !== "PENDING_DELETE" && row.state !== "DELETED") protectedKeys.add(row.objectKey);
  }

  let lastProcessed = startAfter;
  for (const object of page.objects) {
    if (!shouldContinue()) {
      result.budgetExhausted = true;
      break;
    }
    result.inspected += 1;
    lastProcessed = object.key;
    const registryKey = registryKeyOf(object.key);
    if (!registryKey) {
      result.invalid += 1;
      continue;
    }
    const pastGrace = object.uploaded instanceof Date && object.uploaded.getTime() < Date.now() - GUIDE_GRACE_MS;
    if (protectedKeys.has(registryKey) || (prefix === "guide/" && !pastGrace)) {
      result.preserved += 1;
      continue;
    }
    try {
      await deleteWithTimeout(bucket, object.key);
      result.deleted += 1;
    } catch {
      result.failed += 1;
    }
  }

  const processedWholePage = result.inspected === page.objects.length;
  if (processedWholePage && !page.truncated) {
    result.cycleCompleted = true;
    await saveStartAfter(bucket, prefix, undefined);
  } else if (lastProcessed && lastProcessed !== startAfter) {
    await saveStartAfter(bucket, prefix, lastProcessed);
  }
  return result;
}
