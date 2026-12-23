/**
 * @file src/components/ui/page-frame.tsx
 * @description 화면 본문 틀·머리말·돌아가기의 단일 정의. 화면마다 복사하면 제목 위치·크기와 돌아가기 모양이 갈라진다.
 *
 * - 틀: 좌우 20px(md+ clamp(20,4.5vw,64)), 위 20px(md+ 제목만 있으면 56px, 돌아가기가 있으면 40px), 아래 32px(md+ 80px).
 * - 좁은 화면의 제목은 위쪽 막대가 맡는다. 같은 말을 본문에서 되풀이하지 않도록 h1은 화면 읽기용으로 남기고,
 *   막대와 다른 말(문서 제목·인사말)일 때만 `titleOnMobile`로 보인다.
 */
import type { MouseEvent, ReactNode, Ref } from "react";
import { ChevronLeft } from "lucide-react";
import { LayoutLink } from "@/components/ui/layout-link";
import { cn } from "@/lib/utils";

/** 본문 열 폭: 표·업무 목록 wide, 읽는 목록 list, 문서·글쓰기 doc, 짧은 입력 form. */
export const PAGE_WIDTH_CLASS = {
  wide: "max-w-[1080px]",
  list: "max-w-[880px]",
  doc: "max-w-[760px]",
  form: "max-w-[560px]",
} as const;
export type PageWidth = keyof typeof PAGE_WIDTH_CLASS;

/** 데스크톱에서만 가운데에 놓이는 본문 열(2026-11-09 사용자 결정). */
export function pageColumnClass(width: PageWidth, className?: string) {
  return cn("flex flex-col gap-5 md:mx-auto md:gap-7", PAGE_WIDTH_CLASS[width], className);
}

export function PageFrame({ width = "wide", back = false, className, columnClassName, children }: {
  width?: PageWidth;
  /** 제목 위에 돌아가기 줄이 있는 화면. 위 여백을 줄여 제목이 너무 내려가지 않게 한다. */
  back?: boolean;
  className?: string;
  columnClassName?: string;
  children: ReactNode;
}) {
  return (
    <div className={cn("px-5 pb-8 pt-5 md:px-[clamp(20px,4.5vw,64px)] md:pb-20", back ? "md:pt-10" : "md:pt-14", className)}>
      <div className={pageColumnClass(width, columnClassName)}>{children}</div>
    </div>
  );
}

/** 넓은 화면의 돌아가기. 문구는 갈 곳의 이름만 쓴다(예: "과제", "커뮤니티"). 좁은 화면은 위쪽 막대의 뒤로가 맡는다. */
export function BackLink({ href, children, busy = false, className }: {
  href?: string;
  children: ReactNode;
  /** 저장 중에는 이동을 막는다. */
  busy?: boolean;
  className?: string;
}) {
  return (
    <LayoutLink
      href={href}
      aria-disabled={busy || undefined}
      tabIndex={busy ? -1 : undefined}
      // server component에서도 쓰므로 막을 때만 함수를 넘긴다(함수는 client 경계를 넘지 못한다).
      onClick={busy ? (event: MouseEvent<HTMLAnchorElement>) => event.preventDefault() : undefined}
      className={cn(
        "-ml-1 hidden h-11 items-center gap-1 self-start pl-0.5 pr-2 text-ui text-secondary-foreground transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring md:inline-flex md:fine-hover:h-8",
        busy && "pointer-events-none opacity-50",
        className,
      )}
    >
      <ChevronLeft className="size-4 shrink-0" strokeWidth={1.8} aria-hidden="true" />
      {children}
    </LayoutLink>
  );
}

export function PageHeader({ title, titleRef, titleOnMobile = false, meta, description, actions, back, className }: {
  title: ReactNode;
  /** 화면이 바뀐 뒤 제목으로 초점을 옮길 때. */
  titleRef?: Ref<HTMLHeadingElement>;
  titleOnMobile?: boolean;
  /** 제목 옆 짧은 값(날짜 등). 좁은 화면에서도 보인다. */
  meta?: ReactNode;
  description?: ReactNode;
  /** 오른쪽 조작. 좁은 화면에서 숨길지는 넘기는 쪽이 정한다(주 행동은 위쪽 막대가 맡는다). */
  actions?: ReactNode;
  back?: ReactNode;
  className?: string;
}) {
  return (
    <header className={cn("flex flex-col gap-2", !titleOnMobile && !meta && !description && !actions && "max-md:sr-only", className)}>
      {back}
      <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-3">
        <div className="flex min-w-0 flex-col gap-1.5">
          <div className={cn("flex flex-wrap items-baseline gap-x-3 gap-y-1", !titleOnMobile && !meta && "max-md:contents")}>
            <h1
              ref={titleRef}
              tabIndex={titleRef ? -1 : undefined}
              className={cn(
                "min-w-0 break-words text-mobile-title font-semibold tracking-display text-foreground focus:outline-none md:text-display",
                !titleOnMobile && "max-md:sr-only",
              )}
            >
              {title}
            </h1>
            {meta ? <div className="text-ui text-muted-foreground">{meta}</div> : null}
          </div>
          {description ? <div className="max-w-[72ch] text-body text-secondary-foreground max-md:text-ui">{description}</div> : null}
        </div>
        {actions ? <div className="flex shrink-0 flex-wrap items-center gap-2 md:min-h-9">{actions}</div> : null}
      </div>
    </header>
  );
}
