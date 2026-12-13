import type { ReactNode } from "react";
import { SkeletonCircle, SkeletonText } from "@/components/ui/skeleton";

export const REPLY_CONTENT = "text-md leading-6 md:leading-[26px]";

export function ReplyLayout({ avatar, meta, children }: {
  avatar: ReactNode;
  meta: ReactNode;
  children: ReactNode;
}) {
  return (
    <li className="flex gap-3 border-b border-muted py-4 md:gap-3.5 md:py-5">
      {avatar}
      <div className="flex min-w-0 flex-1 flex-col gap-1 md:gap-1.5">
        <p className="flex flex-wrap items-center gap-2 text-ui">{meta}</p>
        {children}
      </div>
    </li>
  );
}

export function PendingReply({ own }: { own: boolean }) {
  return (
    <ReplyLayout
      avatar={<SkeletonCircle className="size-7" />}
      meta={(
        <>
          <span><SkeletonText className="w-16" /></span>
          <span className="font-mono text-xs"><SkeletonText className="w-20" /></span>
          {own ? <span className="ml-auto inline-flex h-11 items-center md:fine-hover:h-7"><SkeletonText className="w-10" /></span> : null}
        </>
      )}
    >
      <div className={REPLY_CONTENT}><SkeletonText className="w-[14em]" /> <SkeletonText className="w-[8em]" /></div>
    </ReplyLayout>
  );
}
