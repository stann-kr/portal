import { Clock3, Trash2 } from "lucide-react";
import type { ReactNode } from "react";
import { buttonClassName } from "@/components/ui/button";
import { LayoutLink } from "@/components/ui/layout-link";

export function StudentDetailLayout({ topBar, head, children }: {
  topBar?: ReactNode;
  head: ReactNode;
  children: ReactNode;
}) {
  return (
    <div className="px-5 pb-8 md:px-[clamp(20px,4.5vw,64px)] md:pb-20 md:pt-10">
      {topBar}
      <div className="flex max-w-[1080px] flex-col md:gap-7 md:mx-auto">
        {head}
        <div className="pt-2 md:pt-0">{children}</div>
      </div>
    </div>
  );
}

export function StudentNotesTab({ timelineHref, trashHref, children }: {
  timelineHref?: string;
  trashHref?: string;
  children: ReactNode;
}) {
  return (
    <div className="flex flex-col gap-5 md:gap-4">
      <div className="hidden items-center justify-end gap-2 md:flex">
        <LayoutLink href={timelineHref} className={buttonClassName({ variant: "ghost" })}>
          <Clock3 className="size-3.5" strokeWidth={1.6} aria-hidden="true" />시간으로 보기
        </LayoutLink>
        <LayoutLink href={trashHref} className={buttonClassName({ variant: "ghost" })}>
          <Trash2 className="size-3.5" strokeWidth={1.6} aria-hidden="true" />휴지통
        </LayoutLink>
      </div>
      {children}
    </div>
  );
}
