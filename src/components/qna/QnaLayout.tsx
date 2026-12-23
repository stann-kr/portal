import type { ReactNode } from "react";
import { Plus, Trash2 } from "lucide-react";
import { PageFrame, PageHeader } from "@/components/ui/page-frame";
import { buttonClassName } from "@/components/ui/button";
import { QnaListContextLink, QnaListTopBar, type ListContext } from "@/components/qna/QnaListContextLink";
import { ThreadList } from "./ThreadList";
import { normalizeDocumentSearchQuery } from "@/lib/document-search-query";
import { resolveQnaFilter } from "@/lib/qna-routes";

export function QnaLayout({ isAdmin, context, children }: {
  isAdmin: boolean;
  context?: Omit<ListContext, "path">;
  children: ReactNode;
}) {
  const links = context ?? { parentReturnTo: "/dashboard", filter: "ALL" as const, search: "" };
  return (
    <PageFrame width="list">
      {context ? <QnaListTopBar title="1:1 질문" newQuestion={!isAdmin} /> : null}
        <PageHeader
          className="max-md:sr-only"
          title="1:1 질문"
          description={isAdmin ? "전체 학생의 질문을 관리합니다." : "Stann에게 질문을 남기고 답변을 받으세요."}
          actions={(
            <div className="hidden gap-2 md:flex">
              <QnaListContextLink path="/dashboard/qna/trash" {...links} prefetch={context ? undefined : false} className={buttonClassName({ variant: "ghost" })}>휴지통</QnaListContextLink>
              {!isAdmin ? (
                <QnaListContextLink path="/dashboard/qna/new" {...links} prefetch={context ? undefined : false} className={buttonClassName({ className: "gap-1.5" })}>
                  <Plus className="size-3.5" strokeWidth={1.8} aria-hidden="true" />새 질문
                </QnaListContextLink>
              ) : null}
            </div>
          )}
        />

        {children}

        {/* 좁은 화면의 맨 아래 링크는 반환 주소와 행 수가 정해진 목록 끝에 붙인다. */}
        {context ? (
          <QnaListContextLink
            path="/dashboard/qna/trash"
            {...context}
            className="flex h-11 items-center gap-2 self-start px-3.5 text-body text-secondary-foreground hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring md:hidden"
          >
            <Trash2 className="size-4" strokeWidth={1.6} aria-hidden="true" />휴지통
          </QnaListContextLink>
        ) : null}
    </PageFrame>
  );
}

export function PendingThreads({ isAdmin, search, detail = false }: { isAdmin: boolean; search: URLSearchParams; detail?: boolean }) {
  return (
    <ThreadList
      pending
      variant={detail ? "chips" : "tabs"}
      isAdmin={isAdmin}
      threads={[]}
      filter={resolveQnaFilter(search.get("qnaStatus") ?? undefined)}
      query={normalizeDocumentSearchQuery(search.get("qnaQuery") ?? undefined)}
      studentFilter={isAdmin && !detail ? { options: [], selected: search.get("qnaStudent") ? "pending" : null } : undefined}
    />
  );
}

export function QnaLoading({ isAdmin, search }: { isAdmin: boolean; search: URLSearchParams }) {
  return <QnaLayout isAdmin={isAdmin}><PendingThreads isAdmin={isAdmin} search={search} /></QnaLayout>;
}
