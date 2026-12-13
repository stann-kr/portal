"use client";

import { useContext } from "react";
import { LoadingRole, useLayoutLocation } from "@/components/app-shell/LoadingRole";
import { resolveRouteSkeletonKind } from "./route-skeleton-kind";
import { RouteSkeleton } from "./route-skeletons";

/** 첫 응답·상위 layout 대기·앱 안 이동 모두 현재 주소 하나를 사용한다. */
export function SectionRouteSkeleton({ guideArticleOnly = false }: { guideArticleOnly?: boolean }) {
  const role = useContext(LoadingRole);
  const { pathname, searchParams: search } = useLayoutLocation(role);
  return (
    <RouteSkeleton
      kind={resolveRouteSkeletonKind(pathname, search)}
      role={role}
      search={search}
      guideArticleOnly={guideArticleOnly}
    />
  );
}
