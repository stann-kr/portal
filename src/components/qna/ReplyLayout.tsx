import type { ReactNode } from "react";
import { SkeletonCircle, SkeletonText } from "@/components/ui/skeleton";

/** 이름 줄 끝의 "고치기". 누르는 곳(44·28px)이 이름 줄(20px)을 키워 머리와 본문 사이를 벌리지 않게 위아래로 겹친다. */
export const REPLY_ACTION = "relative -my-3 inline-flex h-11 items-center px-2 text-xs md:fine-hover:-my-1 md:fine-hover:h-7";

export const REPLY_CONTENT = "text-md leading-6 md:leading-[26px]";

export function ReplyLayout({ avatar, meta, children }: {
  avatar: ReactNode;
  meta: ReactNode;
  children: ReactNode;
}) {
  return (
    <li className="flex gap-3 px-3.5 py-4 md:gap-3.5 md:py-5">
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
          {own ? <span className={`ml-auto ${REPLY_ACTION}`}><SkeletonText className="w-10" /></span> : null}
        </>
      )}
    >
      <div className={REPLY_CONTENT}><SkeletonText className="w-[14em]" /> <SkeletonText className="w-[8em]" /></div>
    </ReplyLayout>
  );
}
