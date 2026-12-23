import type { ReactNode } from "react";
import { BackLink, PageFrame, PageHeader } from "@/components/ui/page-frame";
import { SectionHeader } from "@/components/ui/section-header";
import { SkeletonLines, SkeletonRows, SkeletonText } from "@/components/ui/skeleton";
import { CategoryForm } from "./CategoryForm";

export function ChannelLayout({ count, nextSortOrder, children }: {
  count?: number;
  nextSortOrder?: number;
  children?: ReactNode;
}) {
  return (
    <PageFrame back>
        <PageHeader
          back={<BackLink href={count === undefined ? undefined : "/community"}>커뮤니티</BackLink>}
          title="커뮤니티 채널"
          description="자유 게시판의 채널입니다."
        />

        <div className="flex flex-wrap items-start gap-x-14 gap-y-5 md:gap-y-7">
          <section aria-labelledby="new-channel-title" className="flex min-w-0 flex-[1_1_320px] flex-col">
            <SectionHeader titleId="new-channel-title" title="새 채널 추가" />
            <CategoryForm defaultSortOrder={nextSortOrder} inactive={count === undefined} />
          </section>

          <section aria-labelledby="channels-title" className="flex min-w-0 flex-[2_1_440px] flex-col">
            <SectionHeader titleId="channels-title" title="등록된 채널" count={count ?? <SkeletonText className="w-[1ch]" />} />
            {children ?? (
              <ul className="flex flex-col">
                <SkeletonRows className="flex items-center gap-4 px-3.5 py-3 even:bg-row">
                  <SkeletonText className="w-6" />
                  <SkeletonLines />
                </SkeletonRows>
              </ul>
            )}
          </section>
        </div>
    </PageFrame>
  );
}
