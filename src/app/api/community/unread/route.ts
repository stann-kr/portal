import { createDb } from "@/db/client";
import { getPortalSession } from "@/lib/auth-guard";
import { queryCommunityUnread } from "@/lib/community-unread";

const headers = { "Cache-Control": "private, no-store" };

export async function GET() {
  const session = await getPortalSession();
  if (!session?.user.id) return new Response(null, { status: 401, headers });
  try {
    return Response.json(await queryCommunityUnread(createDb(), session.user.id, session.studentView), { headers });
  } catch {
    return new Response(null, { status: 503, headers });
  }
}
