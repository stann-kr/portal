import type { ReactNode } from "react";
import Link from "next/link";
import { Plus, Search, Users } from "lucide-react";
import { buttonClassName } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { SkeletonRows, SkeletonText } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";
import { isCurriculumVisible } from "@/lib/curriculum-visibility";

export const NEW_STUDENT_HREF = "/dashboard/admin/students/new";

export function RosterLayout({ notice, countLabel = <SkeletonText />, count, query = "", onSearch, onCreateGroup, children, dialog }: {
  notice?: ReactNode;
  countLabel?: ReactNode;
  count?: number;
  query?: string;
  onSearch?: (query: string) => void;
  onCreateGroup?: () => void;
  children?: ReactNode;
  dialog?: ReactNode;
}) {
  return (
    <div className="px-5 pb-8 pt-4 md:px-[clamp(20px,4.5vw,64px)] md:pb-20 md:pt-14">
      <div className="@container flex max-w-[1080px] flex-col gap-1 md:gap-6 md:mx-auto">
        {notice}
        <header className="flex flex-wrap items-end justify-between gap-4">
          <div className="sr-only md:not-sr-only md:flex md:flex-col md:gap-1">
            <h1 className="text-display font-semibold tracking-display text-foreground">학생</h1>
            <p className="text-body text-secondary-foreground">{countLabel}</p>
          </div>
          {count !== 0 ? (
            <div className="flex w-full min-w-0 flex-wrap items-center gap-2 md:w-auto">
              <label className="relative flex min-w-0 flex-1 items-center md:w-[220px] md:flex-auto">
                <span className="sr-only">이름·이메일 검색</span>
                <Search
                  className="pointer-events-none absolute left-3.5 size-4 text-muted-foreground md:left-2.5 md:size-3.5"
                  strokeWidth={1.8}
                  aria-hidden="true"
                />
                <Input
                  type="search"
                  value={query}
                  onChange={(event) => onSearch?.(event.target.value)}
                  placeholder="이름·이메일 검색"
                  className="pl-10 md:h-8 md:pl-8 md:text-ui"
                />
              </label>
              {count === undefined || count >= 2 ? (
                <button
                  type="button"
                  onClick={onCreateGroup}
                  aria-label="그룹 만들기"
                  className={buttonClassName({ variant: "outline", className: "h-11 shrink-0 px-3 md:h-8 md:text-ui" })}
                >
                  <Users className="size-4 md:size-3.5" strokeWidth={1.6} aria-hidden="true" />
                  <span className="hidden md:inline">그룹 만들기</span>
                </button>
              ) : null}
              <Link prefetch={count === undefined ? false : undefined} href={NEW_STUDENT_HREF} className={buttonClassName({ className: "hidden shrink-0 md:inline-flex" })}>
                <Plus className="size-3.5" strokeWidth={1.8} aria-hidden="true" />
                수강생 추가
              </Link>
            </div>
          ) : null}
        </header>

        {count !== 0 ? (
          <p className="flex h-11 items-center text-ui text-muted-foreground md:hidden" aria-hidden="true">{countLabel}</p>
        ) : null}
        {count === undefined ? <RosterRows showCurriculum={isCurriculumVisible()} /> : children}
      </div>
      {dialog}
    </div>
  );
}

export function RosterRows({ showCurriculum, cards, rows }: {
  showCurriculum: boolean;
  cards?: ReactNode;
  rows?: ReactNode;
}) {
  return (
    <>
      <div className={cn("flex flex-col border-t border-border", showCurriculum ? "@min-[860px]:hidden" : "@min-[700px]:hidden")}>
        {cards ?? (
          <ul>
            <SkeletonRows className="flex flex-col gap-1 border-b border-muted py-3">
              <span className="text-md"><SkeletonText /></span>
              <span className="text-ui"><SkeletonText className="w-44" /></span>
              <span className="text-xs"><SkeletonText className="w-32" /></span>
            </SkeletonRows>
          </ul>
        )}
      </div>
      <div className={cn("hidden", showCurriculum ? "@min-[860px]:block" : "@min-[700px]:block")}>
        <table className={cn("w-full table-fixed border-collapse text-left text-body", showCurriculum ? "min-w-[860px]" : "min-w-[700px]")}>
          <thead>
            <tr className="border-b border-border">
              <th scope="col" className="h-9 px-2 text-xs font-normal text-muted-foreground">수강생</th>
              {showCurriculum ? (
                <th scope="col" className="w-[22%] px-2 text-xs font-normal text-muted-foreground">현재 진도</th>
              ) : null}
              <th scope="col" className="w-40 px-2 text-xs font-normal text-muted-foreground">다음 레슨</th>
              <th scope="col" className="w-26 px-2 text-xs font-normal text-muted-foreground">피드백 대기</th>
              <th scope="col" className="w-26 px-2 text-xs font-normal text-muted-foreground">미답변 질문</th>
              <th scope="col" className="w-16 px-2"><span className="sr-only">메뉴</span></th>
            </tr>
          </thead>
          {rows ?? (
            <tbody>
              {[0, 1, 2, 3].map((index) => (
                <tr key={index} className="border-b border-muted">
                  <td className="h-14 px-2"><SkeletonText /></td>
                  {showCurriculum ? <td className="px-2"><SkeletonText /></td> : null}
                  <td className="px-2"><SkeletonText /></td>
                  <td className="px-2"><SkeletonText className="w-5" /></td>
                  <td className="px-2"><SkeletonText className="w-5" /></td>
                  <td className="px-2"><SkeletonText className="w-6" /></td>
                </tr>
              ))}
            </tbody>
          )}
        </table>
      </div>
    </>
  );
}
