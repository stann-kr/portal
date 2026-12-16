import type { ReactNode } from "react";
import { ChevronLeft } from "lucide-react";
import { LayoutLink } from "@/components/ui/layout-link";
import { SkeletonLines, SkeletonRows, SkeletonText } from "@/components/ui/skeleton";
import { CategoryForm } from "./CategoryForm";

export function ChannelLayout({ count, nextSortOrder, children }: {
  count?: number;
  nextSortOrder?: number;
  children?: ReactNode;
}) {
  return (
    <div className="px-5 pb-8 pt-6 md:px-[clamp(20px,4.5vw,64px)] md:pb-20 md:pt-10">
      <div className="flex max-w-[1040px] flex-col gap-6 md:gap-7 md:mx-auto">
        <LayoutLink
          href={count === undefined ? undefined : "/community"}
          className="-ml-1 hidden h-8 items-center gap-1.5 self-start touch:min-h-11 pl-1 pr-2 text-ui text-secondary-foreground transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring md:inline-flex"
        >
          <ChevronLeft className="size-4" strokeWidth={1.8} aria-hidden="true" />
          커뮤니티로 돌아가기
        </LayoutLink>
        <header className="flex flex-col gap-1.5">
          <h1 className="text-mobile-title font-semibold tracking-display md:text-display">커뮤니티 채널</h1>
          <p className="text-body text-secondary-foreground">자유 게시판의 채널입니다.</p>
        </header>

        <div className="flex flex-wrap items-start gap-x-14 gap-y-10">
          <section aria-labelledby="new-channel-title" className="flex min-w-0 flex-[1_1_320px] flex-col gap-4">
            <h2 id="new-channel-title" className="flex min-h-9 items-center bg-muted px-3.5 text-ui font-semibold text-foreground">새 채널 추가</h2>
            <CategoryForm defaultSortOrder={nextSortOrder} inactive={count === undefined} />
          </section>

          <section aria-labelledby="channels-title" className="flex min-w-0 flex-[2_1_440px] flex-col">
            <h2 id="channels-title" className="flex min-h-9 items-center gap-1.5 bg-muted px-3.5 text-ui font-semibold text-foreground">
              등록된 채널 <span className="font-mono font-normal tabular-nums text-muted-foreground">{count ?? <SkeletonText className="w-[1ch]" />}</span>
            </h2>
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
      </div>
    </div>
  );
}
