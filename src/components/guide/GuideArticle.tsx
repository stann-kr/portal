import { useCommunityMember } from "@/components/app-shell/CommunityMember";
import type { ReactNode } from "react";
import { History, PencilLine, Trash2, Users } from "lucide-react";
import { NoteDocumentTitle } from "@/components/notes/NoteDocumentChrome";
import { buttonClassName } from "@/components/ui/button";
import { LayoutLink } from "@/components/ui/layout-link";
import { SkeletonText } from "@/components/ui/skeleton";
import { GUIDE_READING_COLUMN, GUIDE_READING_CONTENT, GuideQuestions } from "./GuideReadingLayout";

type ArticleData = {
  path: string;
  title: string;
  updated: ReactNode;
  viewers: ReactNode;
  remove: ReactNode;
};

export function GuideArticle({ isAdmin, data, children }: { isAdmin: boolean; data?: ArticleData; children?: ReactNode }) {
  const member = useCommunityMember();
  return (
    <article className="flex min-w-0 flex-col gap-6">
      <header className="flex max-w-[760px] flex-col gap-3">
        <NoteDocumentTitle>{data?.title ?? <SkeletonText className="w-[60%]" />}</NoteDocumentTitle>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="text-ui text-muted-foreground">
            수정 {data ? data.updated : <SkeletonText className="w-28" />}
          </p>
          {isAdmin ? (
            <div className="flex flex-wrap items-start gap-1 touch:w-full touch:gap-2">
              {data ? data.viewers : (
                <span className={buttonClassName({ variant: "ghost" })}>
                  <Users className="size-3.5" />열람 학생 <SkeletonText className="w-[1ch]" />명
                </span>
              )}
              <LayoutLink href={data ? `${data.path}/edit` : undefined} className={buttonClassName({ variant: "outline" })}>
                <PencilLine className="size-3.5" strokeWidth={1.6} aria-hidden="true" />
                편집
              </LayoutLink>
              <LayoutLink href={data ? `${data.path}/history` : undefined} className={buttonClassName({ variant: "ghost" })}>
                <History className="size-3.5" strokeWidth={1.6} aria-hidden="true" />
                이력
              </LayoutLink>
              {data ? data.remove : <span className={buttonClassName({ variant: "ghost" })}><Trash2 className="size-3.5" />삭제</span>}
            </div>
          ) : null}
        </div>
      </header>
      {data ? children : (
        <div className={GUIDE_READING_COLUMN}>
          <div className={GUIDE_READING_CONTENT}>
            <div className="flex max-w-[712px] flex-col text-base leading-7">
              <span><SkeletonText className="w-2/3" /></span>
              <span><SkeletonText className="w-4/5" /></span>
            </div>
          </div>
          {member ? null : <GuideQuestions showStudentNames={isAdmin} canAsk={!isAdmin} />}
        </div>
      )}
    </article>
  );
}
