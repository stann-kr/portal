/**
 * @file src/components/community/surveys/SurveyFrame.tsx
 * @description 설문 상세·응답·만들기·고치기 화면의 공통 틀(ComposerLayout과 같은 760px 열).
 * 넓은 화면은 "커뮤니티 / 설문 / 제목" 위치 줄과 큰 제목, 좁은 화면은 위쪽 막대의 제목·뒤로가 맡는다.
 */
"use client";

import type { ReactNode } from "react";
import Link from "next/link";
import { MobileTopBar } from "@/components/app-shell/AppSidebar";
import { SkeletonBlock, SkeletonText } from "@/components/ui/skeleton";
import { COMMUNITY_SURVEYS_HREF } from "@/components/community/CommunityLayout";
import { cn } from "@/lib/utils";

export function SurveyFrame({ title, heading, busy = false, backHref = COMMUNITY_SURVEYS_HREF, backLabel = "설문 목록으로", actions, children }: {
  /** 위치 줄 마지막 칸과 좁은 화면 위쪽 막대 제목. */
  title: string;
  /** 큰 제목(없으면 title). */
  heading?: ReactNode;
  /** 저장 중에는 위치 줄 링크를 막는다(useBusyNavigationGuard와 같은 이유). */
  busy?: boolean;
  backHref?: string;
  backLabel?: string;
  /** 제목 오른쪽(넓은 화면)·제목 아래(좁은 화면)의 조작. */
  actions?: ReactNode;
  children: ReactNode;
}) {
  const crumb = cn(
    "inline-flex items-center text-secondary-foreground hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring touch:min-h-11",
    busy && "pointer-events-none opacity-50",
  );
  const guard = (event: React.MouseEvent) => {
    if (busy) event.preventDefault();
  };
  return (
    <div className="px-5 pb-8 pt-5 md:px-[clamp(20px,4.5vw,64px)] md:pb-20 md:pt-10">
      <MobileTopBar title={title} back={{ href: backHref, label: backLabel }} />
      <div className="flex max-w-[760px] flex-col gap-5 md:mx-auto md:gap-7">
        <nav aria-label="위치" className="hidden min-w-0 items-center gap-1.5 text-ui md:flex">
          <Link href="/community" aria-disabled={busy} tabIndex={busy ? -1 : undefined} className={crumb} onClick={guard}>커뮤니티</Link>
          <span aria-hidden="true" className="text-faint">/</span>
          <Link href={COMMUNITY_SURVEYS_HREF} aria-disabled={busy} tabIndex={busy ? -1 : undefined} className={crumb} onClick={guard}>설문</Link>
          <span aria-hidden="true" className="text-faint">/</span>
          <span aria-current="page" className="truncate text-foreground">{title}</span>
        </nav>
        <header className="flex flex-col gap-3 md:flex-row md:flex-wrap md:items-end md:justify-between md:gap-4">
          <h1 className="min-w-0 break-words text-mobile-title font-semibold md:text-display md:tracking-display">{heading ?? title}</h1>
          {actions ? <div className="flex flex-wrap items-center gap-2">{actions}</div> : null}
        </header>
        {children}
      </div>
    </div>
  );
}

/** 설문 상세·만들기를 기다리는 동안의 모양(제목 줄과 질문 판 셋). */
export function SurveyLoading() {
  return (
    <div className="px-5 pb-8 pt-5 md:px-[clamp(20px,4.5vw,64px)] md:pb-20 md:pt-10">
      <div className="flex max-w-[760px] flex-col gap-5 md:mx-auto md:gap-7">
        <p className="hidden text-ui md:block"><SkeletonText className="w-40" /></p>
        <p className="text-mobile-title md:text-display"><SkeletonText className="w-[55%]" /></p>
        {[0, 1, 2].map((index) => (
          <div key={index} className="flex flex-col gap-3 bg-panel p-4 md:p-5">
            <span className="text-md"><SkeletonText className="w-[60%]" /></span>
            <SkeletonBlock className="h-11 w-full md:h-9" />
          </div>
        ))}
      </div>
    </div>
  );
}
