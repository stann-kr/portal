"use client";

import type { ReactNode } from "react";
import { useTabPathname } from "@/components/app-shell/tabs/tab-location";
import { RouteContentSlot } from "@/components/ui/route-content-slot";
import { ROUTE_SKELETON_LABELS } from "@/components/ui/route-skeleton-kind";
import { SkeletonRegion } from "@/components/ui/skeleton";
import { GuideArticle } from "./GuideArticle";
import { GuideNextPageContext } from "./guide-next-page";
import { GuidePageNav, type GuideNavPage } from "./GuidePageNav";

const GUIDE_ROOT = "/dashboard/guide";

/** 지금 주소가 가리키는 가이드 페이지 id. 첫 화면(`/dashboard/guide`)은 첫 페이지를 그린다. */
export function currentGuidePageId(pathname: string, pages: readonly GuideNavPage[]): string | null {
  const path = pathname.replace(/\/+$/u, "");
  if (path === GUIDE_ROOT) return pages[0]?.id ?? null;
  const match = /^\/dashboard\/guide\/([^/]+)$/u.exec(path);
  return match ? decodeURIComponent(match[1]!) : null;
}

/** 편집 화면(전체 편집기)·이력·휴지통(기록 화면 틀)은 자기 틀을 쓰므로 목차를 두지 않는다. */
export function isGuideEditPath(pathname: string): boolean {
  return /^\/dashboard\/guide\/(?:[^/]+\/(?:edit|history)|trash)\/?$/u.test(pathname);
}

/**
 * 가이드 읽기 화면의 틀: 넓은 화면은 [목차 | 본문], 좁은 화면은 본문 위 목차 줄.
 * 페이지가 없거나 편집 화면이면 틀 없이 그대로 그린다(빈 화면·편집기는 자기 여백을 가진다).
 */
export function GuideShell({ pages, canManage, children }: { pages: readonly GuideNavPage[]; canManage: boolean; children: ReactNode }) {
  const pathname = useTabPathname() ?? GUIDE_ROOT;
  if (pages.length === 0 || isGuideEditPath(pathname)) return <>{children}</>;
  const currentId = currentGuidePageId(pathname, pages);
  const position = pages.findIndex((page) => page.id === currentId);
  const next = position < 0 ? undefined : pages[position + 1];
  return (
    <GuideColumns
      navigation={<GuidePageNav pages={pages} currentId={currentId} canManage={canManage} />}
      fallback={(
        <SkeletonRegion label={ROUTE_SKELETON_LABELS["guide-page"]}>
          <GuideArticle isAdmin={canManage} />
        </SkeletonRegion>
      )}
    >
      <GuideNextPageContext value={next ?? null}>{children}</GuideNextPageContext>
    </GuideColumns>
  );
}

export function GuideColumns({ navigation, children, fallback }: { navigation: ReactNode; children: ReactNode; fallback?: ReactNode }) {
  return (
    <div className="@container/guide px-5 pb-8 pt-5 md:px-[clamp(20px,4.5vw,64px)] md:pb-20 md:pt-14">
      <div className="flex max-w-[1120px] flex-col gap-5 @min-[748px]/guide:flex-row @min-[748px]/guide:gap-12 md:mx-auto">
        {navigation}
        <RouteContentSlot className="flex min-w-0 max-w-[872px] flex-1 flex-col" fallback={fallback}>
          {children}
        </RouteContentSlot>
      </div>
    </div>
  );
}

export function GuideLoading({ isAdmin, articleOnly }: { isAdmin: boolean; articleOnly?: boolean }) {
  const article = <GuideArticle isAdmin={isAdmin} />;
  if (articleOnly) return article;
  return (
    <GuideColumns navigation={<GuidePageNav pages={[]} currentId={null} canManage={isAdmin} pending />}>
      {article}
    </GuideColumns>
  );
}
