import { SectionRouteSkeleton } from "@/components/ui/section-route-skeleton";
import { getPortalSession } from "@/lib/auth-guard";
import { isWorkTabsEnabled } from "@/lib/work-tabs-rollout";

/** 목차가 이미 있는 layout에서는 본문만 교체한다. */
export default async function Loading() {
  const session = await getPortalSession();
  return <SectionRouteSkeleton guideArticleOnly={Boolean(session?.studentView) || !isWorkTabsEnabled(session?.user.role)} />;
}
