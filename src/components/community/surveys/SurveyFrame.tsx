/**
 * @file src/components/community/surveys/SurveyFrame.tsx
 * @description 설문 상세·응답·만들기·고치기 화면의 공통 틀(ComposerLayout과 같은 760px 열).
 * 넓은 화면은 "‹ 설문" 돌아가기와 큰 제목, 좁은 화면은 위쪽 막대의 제목·뒤로가 맡는다.
 */
"use client";

import type { ReactNode } from "react";
import Link from "@/components/ui/app-link";
import { WorkRouteUnavailable } from "@/components/app-shell/tabs/RouteEntry";
import { MobileTopBar } from "@/components/app-shell/AppSidebar";
import { BackLink, PageFrame, PageHeader } from "@/components/ui/page-frame";
import { buttonClassName } from "@/components/ui/button";
import { SkeletonBlock, SkeletonText } from "@/components/ui/skeleton";
import { COMMUNITY_SURVEYS_HREF } from "@/components/community/CommunityLayout";

export function SurveyFrame({ title, detail = false, busy = false, backHref = COMMUNITY_SURVEYS_HREF, backLabel = "설문 목록으로", actions, children }: {
  title: string;
  /** 설문 한 개(응답·결과): 제목이 길 수 있어 좁은 화면 위쪽 막대는 "설문"만 두고 본문에 제목을 다 보인다. */
  detail?: boolean;
  /** 저장 중에는 돌아가기를 막는다(useBusyNavigationGuard와 같은 이유). */
  busy?: boolean;
  backHref?: string;
  backLabel?: string;
  /** 제목 오른쪽(넓은 화면)·제목 아래(좁은 화면)의 조작. */
  actions?: ReactNode;
  children: ReactNode;
}) {
  return (
    <PageFrame width="doc" back>
      <MobileTopBar title={detail ? "설문" : title} back={{ href: backHref, label: backLabel }} />
      <PageHeader title={title} titleOnMobile={detail} actions={actions} back={<BackLink href={backHref} busy={busy}>설문</BackLink>} />
      {children}
    </PageFrame>
  );
}

/** 지웠거나 볼 수 없는 설문. 작업 탭으로 남아 있었으면 그 탭을 닫는다. */
export function SurveyMissing() {
  return (
    <PageFrame width="doc">
      <WorkRouteUnavailable />
      <PageHeader title="설문을 찾을 수 없습니다" titleOnMobile description="지웠거나 아직 열리지 않은 설문입니다." />
      <Link href={COMMUNITY_SURVEYS_HREF} className={buttonClassName({ variant: "outline", className: "self-start" })}>설문 목록</Link>
    </PageFrame>
  );
}

/** 설문 상세·만들기를 기다리는 동안의 모양(제목 줄과 질문 판 셋). */
export function SurveyLoading() {
  return (
    <PageFrame width="doc" back>
      <PageHeader title={<SkeletonText className="w-60" />} titleOnMobile back={<BackLink>설문</BackLink>} />
        {[0, 1, 2].map((index) => (
          <div key={index} className="flex flex-col gap-3 bg-panel p-3.5 md:p-4">
            <span className="text-md"><SkeletonText className="w-[60%]" /></span>
            <SkeletonBlock className="h-11 w-full md:h-9" />
          </div>
        ))}
    </PageFrame>
  );
}
