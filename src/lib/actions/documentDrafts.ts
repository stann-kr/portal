"use server";

import { createDbContext } from "@/db/client";
import { requirePortalAuth } from "@/lib/auth-guard";
import { parseCreationOperationId } from "@/lib/creation-operation";
import {
  createDocumentServerDraftRequestHash,
  parseDocumentServerDraftVersion,
  parseDocumentServerDraftTargetHashes,
  parseDocumentServerDraftSupersededOperationIds,
  validateDocumentServerDraftSource,
  type DiscardDocumentServerDraftInput,
  type DocumentServerDraftMutationResult,
} from "@/lib/document-server-draft-contract";
import {
  discardDocumentServerDraftAtomically,
  pruneExpiredDocumentServerDraftState,
} from "@/lib/document-server-draft-atomic";

const DOCUMENT_SERVER_DRAFT_MAX_SOURCE_KEY_LENGTH = 2_048;

function hasValidSourceKeyLength(sourceKey: string): boolean {
  return sourceKey.length > 0 &&
    sourceKey.length <= DOCUMENT_SERVER_DRAFT_MAX_SOURCE_KEY_LENGTH;
}

export async function discardDocumentServerDraft(
  input: DiscardDocumentServerDraftInput,
): Promise<DocumentServerDraftMutationResult> {
  const session = await requirePortalAuth();
  const identity = typeof input?.sourceKey === "string" &&
    hasValidSourceKeyLength(input.sourceKey)
    ? validateDocumentServerDraftSource(input.sourceKey, session.user.id, session.user.role)
    : null;
  const operationId = parseCreationOperationId(input?.operationId);
  const expectedDraftVersion = parseDocumentServerDraftVersion(
    input?.expectedDraftVersion,
  );
  const targetPayloadHashes = parseDocumentServerDraftTargetHashes(input?.targetPayloadHashes);
  const supersededOperationIds = parseDocumentServerDraftSupersededOperationIds(input?.supersededOperationIds);
  if (
    session.studentView || !identity || (session.membership && identity.kind !== "community-post") ||
    !operationId || expectedDraftVersion === null || targetPayloadHashes === null ||
    supersededOperationIds === null ||
    // 자기 operation ID를 fence 대상으로 지목하면 receipt가 충돌하므로 거부한다.
    supersededOperationIds?.includes(operationId)
  ) {
    return { ok: false, reason: "INVALID_INPUT", current: null };
  }

  const context = createDbContext();
  const now = new Date();
  try {
    if (!session.membership) await pruneExpiredDocumentServerDraftState(context, now, session.user.id);
    return await discardDocumentServerDraftAtomically(context, {
      ownerId: session.user.id,
      sourceKey: input.sourceKey,
      operationId,
      requestHash: createDocumentServerDraftRequestHash({
        operationType: "DISCARD",
        sourceKey: input.sourceKey,
        expectedDraftVersion,
        targetPayloadHashes,
        supersededOperationIds,
      }),
      expectedDraftVersion,
      targetPayloadHashes,
      supersededOperationIds,
      now,
    });
  } catch {
    console.error("[document-server-draft] discard failed");
    return { ok: false, reason: "INTERNAL_INVARIANT_FAILURE", current: null };
  }
}
