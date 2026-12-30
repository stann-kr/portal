import { createDbContext } from "@/db/client";
import { getActiveAuthSession } from "@/lib/auth-guard";
import { handleGuideTrackGet } from "@/lib/guide-asset-handlers";
import { getGuideTrackObject } from "@/lib/r2";

/** CDJ 연습 도구의 곡. 가이드가 열린 사람만 받는다. */
export async function GET(
  _request: Request,
  { params }: { params: Promise<{ slug: string }> },
): Promise<Response> {
  return handleGuideTrackGet((await params).slug, {
    getSession: getActiveAuthSession,
    getContext: createDbContext,
    getObject: getGuideTrackObject,
  });
}
