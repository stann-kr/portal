/**
 * 요청 안에서만 쓰는 매체 정리. 예약 실행(worker.ts)이 함께 쓰는 media-lifecycle-atomic에 두면
 * Worker 바깥 번들이 요청 전용 코드(R2 접근·로그인 확인)까지 끌고 온다.
 */
import type { DbContext } from "@/db/client";
import {
  enqueueExpiredUnattachedMedia,
  processMediaDeletionOutbox,
  type ProcessMediaDeletionResult,
} from "@/lib/media-lifecycle-atomic";
import { getMediaObjectStorage } from "@/lib/r2";

/** 사용자 요청 뒤 bounded cleanup을 시도하되 durable outbox 결과를 되돌리지는 않는다. */
export async function processMediaDeletionOutboxBestEffort(
  context: DbContext,
  options: { now?: Date; limit?: number; enqueueExpired?: boolean } = {},
): Promise<ProcessMediaDeletionResult | null> {
  try {
    if (options.enqueueExpired) {
      await enqueueExpiredUnattachedMedia(context, options.now ?? new Date());
    }
    return await processMediaDeletionOutbox(
      context,
      await getMediaObjectStorage(),
      { now: options.now, limit: options.limit ?? 1 },
    );
  } catch {
    return null;
  }
}
