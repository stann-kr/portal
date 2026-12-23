import { Clock3, Trash2 } from "lucide-react";
import type { ReactNode } from "react";
import { buttonClassName } from "@/components/ui/button";
import { LayoutLink } from "@/components/ui/layout-link";
import { PageFrame } from "@/components/ui/page-frame";

export function StudentDetailLayout({ topBar, head, children }: {
  topBar?: ReactNode;
  head: ReactNode;
  children: ReactNode;
}) {
  return (
    // 넓은 화면(xl)은 왼쪽 학생 목록이 돌아가기를 맡지만, 위 여백은 돌아가기 있는 화면과 같다.
    <PageFrame back>
        {topBar}
        {head}
        <div className="min-w-0">{children}</div>
    </PageFrame>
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
