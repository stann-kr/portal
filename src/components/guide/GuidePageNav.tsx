"use client";

import { useEffect, useId, useState, useTransition } from "react";
import Link from "@/components/ui/app-link";
import { SkeletonRows, SkeletonText } from "@/components/ui/skeleton";
import { ArrowDown, ArrowUp, ChevronDown, Plus, Trash2 } from "lucide-react";
import { ActiveTabRow } from "@/components/ui/active-tab-row";
import { buttonClassName } from "@/components/ui/button";
import { useProgressRouter } from "@/components/app-shell/NavigationProgress";
import { reorderGuidePages } from "@/lib/actions/guide";
import { guidePagePath } from "@/lib/guide-content";
import { cn } from "@/lib/utils";
import { GuideNewPageButton } from "./GuideNewPageButton";

export type GuideNavPage = { id: string; title: string };

const ORDER_BUTTON =
  "inline-flex size-11 shrink-0 fine-hover:size-7 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-plate-key hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring disabled:pointer-events-none disabled:opacity-30";

/**
 * 가이드 페이지 목록. 넓은 화면은 왼쪽 열, 좁은 화면은 본문 위 가로 줄이다.
 * 관리자는 좁은 본문에서는 목록을 펼쳐 위·아래로 순서를 바꾸고 새 페이지를 만든다. 순서는 서버에 한 번에 저장한다.
 */
export function GuidePageNav({
  pages,
  currentId,
  canManage,
  pending = false,
}: {
  pending?: boolean;
  pages: readonly GuideNavPage[];
  currentId: string | null;
  canManage: boolean;
}) {
  const router = useProgressRouter();
  const [expanded, setExpanded] = useState(false);
  const listId = useId();
  const [order, setOrder] = useState(pages);
  const [error, setError] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();
  useEffect(() => {
    // 서버 목록이 새로 오면(다른 화면의 변경 포함) 그 순서를 따른다.
    // eslint-disable-next-line react-hooks/set-state-in-effect -- 서버가 다시 보낸 목록으로 낙관적 순서를 맞춘다.
    setOrder(pages);
  }, [pages]);

  const move = (index: number, offset: -1 | 1) => {
    const target = index + offset;
    if (target < 0 || target >= order.length) return;
    const previous = order;
    const next = [...order];
    [next[index], next[target]] = [next[target]!, next[index]!];
    setOrder(next);
    setError(null);
    startTransition(async () => {
      try {
        const result = await reorderGuidePages(previous.map((page) => page.id), next.map((page) => page.id));
        if (!result.ok) {
          setOrder(result.pages ?? previous);
          setError(result.error);
          if (result.pages) router.refresh();
          return;
        }
        router.refresh();
      } catch {
        setOrder(previous);
        setError("순서를 저장하지 못했습니다. 다시 시도해 주세요.");
      }
    });
  };

  return (
    <>
      {!canManage ? (
        <ActiveTabRow active={currentId} label="가이드 페이지" className="-mx-5 overflow-x-auto px-5 @min-[748px]/guide:hidden">
          <ul className="flex gap-2 pb-1">
            {pending ? <SkeletonRows className="flex h-11 shrink-0 items-center bg-muted px-3.5"><SkeletonText className="w-16" /></SkeletonRows> : null}
            {order.map((page) => (
              <li key={page.id} className="shrink-0">
                <Link
                  href={guidePagePath(page.id)}
                  aria-current={page.id === currentId ? "page" : undefined}
                  className={cn(
                    "inline-flex h-11 min-w-11 max-w-[80cqw] items-center justify-center px-3.5 text-body focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring",
                    page.id === currentId ? "bg-foreground text-primary-foreground" : "bg-plate-key text-secondary-foreground hover:bg-plate-key-hi",
                  )}
                >
                  <span className="truncate">{page.title}</span>
                </Link>
              </li>
            ))}
          </ul>
        </ActiveTabRow>
      ) : null}

      <aside className={cn("min-w-0 shrink-0 @min-[748px]/guide:block @min-[748px]/guide:w-[220px]", !canManage && "hidden")}>
        {canManage ? (
          <button
            type="button"
            aria-expanded={expanded}
            aria-controls={listId}
            onClick={() => setExpanded((open) => !open)}
            className="flex min-h-11 w-full items-center justify-between rounded-md bg-muted px-3 text-body focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring @min-[748px]/guide:hidden"
          >
            가이드 목차
            <ChevronDown className={cn("size-4", expanded && "rotate-180")} aria-hidden="true" />
          </button>
        ) : null}
        <nav
          id={listId}
          aria-label="가이드 페이지"
          className={cn(
            "mt-2 flex-col gap-3 @min-[748px]/guide:sticky @min-[748px]/guide:top-[calc(1.5rem+var(--work-sticky-offset,0px))] @min-[748px]/guide:mt-0 @min-[748px]/guide:flex @min-[748px]/guide:max-h-[calc(100dvh-3rem-var(--work-sticky-offset,0px))] @min-[748px]/guide:overflow-y-auto",
            expanded ? "flex" : "hidden",
          )}
        >
          <p className="hidden px-2 text-xs font-medium tracking-[0.04em] text-muted-foreground @min-[748px]/guide:block">가이드</p>
          <ol className="flex flex-col gap-0.5" aria-busy={isPending}>
            {pending ? <SkeletonRows count={5} className="flex min-h-8 items-center px-2 text-ui touch:min-h-11" /> : null}
            {order.map((page, index) => (
              <li key={page.id} className="group flex items-center gap-0.5 touch:gap-2">
                <Link
                  href={guidePagePath(page.id)}
                  aria-current={page.id === currentId ? "page" : undefined}
                  className={cn(
                    "min-w-0 flex-1 truncate px-2 py-1.5 text-ui touch:min-h-11 touch:leading-8 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring",
                    // 지금 읽는 페이지: 사이드바 현재 위치와 같은 키 톤 + 왼쪽 2px 빨강 막대.
                    page.id === currentId
                      ? "relative bg-muted font-medium text-foreground before:absolute before:inset-y-0 before:left-0 before:w-0.5 before:bg-highlight"
                      : "press-row text-secondary-foreground hover:text-foreground",
                  )}
                >
                  {page.title}
                </Link>
                {canManage ? (
                  <span className="flex shrink-0 items-center touch:gap-2">
                    <button
                      type="button"
                      className={ORDER_BUTTON}
                      aria-label={`위로 옮기기: ${page.title}`}
                      disabled={isPending || index === 0}
                      onClick={() => move(index, -1)}
                    >
                      <ArrowUp className="size-3.5" strokeWidth={1.6} aria-hidden="true" />
                    </button>
                    <button
                      type="button"
                      className={ORDER_BUTTON}
                      aria-label={`아래로 옮기기: ${page.title}`}
                      disabled={isPending || index === order.length - 1}
                      onClick={() => move(index, 1)}
                    >
                      <ArrowDown className="size-3.5" strokeWidth={1.6} aria-hidden="true" />
                    </button>
                  </span>
                ) : null}
              </li>
            ))}
          </ol>
          {error ? (
            <p role="alert" className="px-2 text-ui text-destructive">{error}</p>
          ) : null}
          {canManage ? (
            <div className="flex flex-col">
              {pending ? (
                <span className={buttonClassName({ variant: "ghost", className: "w-full justify-start" })}>
                  <Plus className="size-3.5" strokeWidth={1.6} />새 페이지
                </span>
              ) : <GuideNewPageButton />}
              <Link
                href="/dashboard/guide/trash"
                prefetch={pending ? false : undefined}
                className={buttonClassName({ variant: "ghost", className: "w-full justify-start" })}
              >
                <Trash2 className="size-3.5" strokeWidth={1.6} aria-hidden="true" />
                휴지통
              </Link>
            </div>
          ) : null}
        </nav>
      </aside>
    </>
  );
}
