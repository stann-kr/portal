import { SectionRouteSkeleton } from "@/components/ui/section-route-skeleton";

/** 목차가 이미 있는 layout에서는 본문만 교체한다. */
export default function Loading() {
  return <SectionRouteSkeleton guideArticleOnly />;
}
