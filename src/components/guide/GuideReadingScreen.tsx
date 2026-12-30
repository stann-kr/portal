"use client";

import Link from "@/components/ui/app-link";
import { BookOpenText, Trash2 } from "lucide-react";
import { buttonClassName } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { PageFrame, PageHeader } from "@/components/ui/page-frame";
import { MobileTopBar } from "@/components/app-shell/AppSidebar";
import { GuideArticle } from "./GuideArticle";
import { GuideDeleteButton } from "./GuideDeleteButton";
import { GuideNewPageButton } from "./GuideNewPageButton";
import { GuidePageViewers } from "./GuidePageViewers";
import { GuideReader } from "./GuideReader";
import type { ComponentProps } from "react";

export type GuideReadingData = {
  reader: ComponentProps<typeof GuideReader>;
  version: number;
  updated: string;
  viewers: ComponentProps<typeof GuidePageViewers>["initial"] | null;
};

export function GuideReadingScreen({ article, isAdmin }: { article?: GuideReadingData; isAdmin: boolean }) {
  if (!article) return (
    <PageFrame width="doc">
        <MobileTopBar title="가이드" />
        <PageHeader title="가이드" />
        <EmptyState
          icon={<BookOpenText strokeWidth={1.6} aria-hidden="true" />}
          title="아직 가이드 페이지가 없습니다"
          description={isAdmin ? "새 페이지를 만들어 레슨 가이드를 시작하세요." : "Stann이 가이드를 올리면 여기에 보입니다."}
          action={isAdmin ? (
            <div className="flex flex-wrap items-center gap-2">
              <GuideNewPageButton />
              <Link href="/dashboard/guide/trash" className={buttonClassName({ variant: "ghost" })}>
                <Trash2 className="size-3.5" strokeWidth={1.6} aria-hidden="true" />
                휴지통
              </Link>
            </div>
          ) : undefined}
        />
    </PageFrame>
  );
  const { reader, version, updated, viewers } = article;
  const { page } = reader;
  return (
    <>
      <MobileTopBar title="가이드" />
      <GuideArticle isAdmin={isAdmin} data={{
        path: `/dashboard/guide/${encodeURIComponent(page.id)}`,
        title: page.title,
        updated,
        viewers: viewers ? <GuidePageViewers key={`viewers:${page.id}`} pageTitle={page.title} initial={viewers} /> : null,
        remove: <GuideDeleteButton key={`delete:${page.id}`} pageId={page.id} version={version} title={page.title} />,
      }}>
        <GuideReader key={`${reader.actorId}:${reader.readOnly ? "preview" : "normal"}:${page.id}`} {...reader} />
      </GuideArticle>
    </>
  );
}
