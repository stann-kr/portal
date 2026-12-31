import { createDbContext } from "@/db/client";
import { getPortalSession } from "@/lib/auth-guard";
import { handleGuideAssetGet } from "@/lib/guide-asset-handlers";
import { getGuideAssetStorage } from "@/lib/r2";

/** 가이드 이미지는 보는 사람에게 열린 페이지의 것만 전달한다. */
export async function GET(
  _request: Request,
  { params }: { params: Promise<{ assetId: string }> },
): Promise<Response> {
  return handleGuideAssetGet((await params).assetId, {
    getSession: getPortalSession,
    getContext: createDbContext,
    getStorage: getGuideAssetStorage,
  });
}
