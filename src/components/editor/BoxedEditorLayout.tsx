import type { ReactNode } from "react";
import { Image as ImageIcon, ImagePlus, List } from "lucide-react";
import { cn } from "@/lib/utils";

export const BOXED_EDITOR_CLASS = "relative flex flex-col overflow-hidden rounded-lg border border-border bg-background transition-[border-color,box-shadow] duration-[var(--duration-fast)] focus-within:border-ring focus-within:ring-1 focus-within:ring-ring motion-reduce:transition-none";
export const BOXED_EDITOR_FOOTER_CLASS = "flex min-h-9 flex-wrap items-center justify-between gap-x-3 gap-y-2 border-t border-muted px-3 py-2 text-xs text-muted-foreground";

export function toolbarClass(isCompactToolbar: boolean) {
  return cn(
    "scroll-row flex h-10 min-w-0 shrink-0 flex-nowrap items-center gap-0.5 border-b border-muted px-1.5 disabled:opacity-60",
    // MobileQnaNew 보드는 고정 줄 없이 본문만 둔다. 서식은 선택 메뉴·`/` 메뉴로 고른다.
    isCompactToolbar && "hidden md:flex",
  );
}

/** 상자 편집기 위 서식 줄(QnaNew 보드): 30px 칸, 글자 2, 켜진 서식은 선택 채움. */
export function ToolbarButton({
  onClick,
  active,
  disabled,
  title,
  label = title,
  children,
}: {
  onClick?: () => void;
  active?: boolean;
  disabled?: boolean;
  /** 마우스를 올렸을 때 보이는 설명(단축키 포함) */
  title: string;
  /** 접근 가능한 이름. 없으면 title을 쓴다. */
  label?: string;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      title={title}
      aria-label={label}
      aria-pressed={active}
      className={cn(
        "inline-flex size-[30px] shrink-0 items-center justify-center rounded-md text-ui transition-colors duration-[var(--duration-fast)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring motion-reduce:transition-none",
        active ? "bg-selected text-foreground" : "text-secondary-foreground hover:bg-muted hover:text-foreground",
        disabled && "cursor-not-allowed opacity-40 hover:bg-transparent",
      )}
    >
      {children}
    </button>
  );
}

/** 로딩 중에는 같은 조작만 표시하고 편집 명령을 연결하지 않는다. */
export function BasicTools({ compact, state, bold, italic, list, image }: {
  compact: boolean;
  state?: { bold?: boolean; italic?: boolean; bulletList?: boolean } | null;
  bold?: () => void;
  italic?: () => void;
  list?: () => void;
  image?: () => void;
}) {
  return (
    <>
      <ToolbarButton
        onClick={bold}
        active={state?.bold}
        title="굵게 (Ctrl+B)"
        label={compact ? "굵게" : undefined}
      >
        <span className="font-semibold">B</span>
      </ToolbarButton>
      <ToolbarButton
        onClick={italic}
        active={state?.italic}
        title="기울임 (Ctrl+I)"
        label={compact ? "기울임" : undefined}
      >
        <span className="italic">I</span>
      </ToolbarButton>
      <ToolbarButton
        onClick={list}
        active={state?.bulletList}
        title="글머리 기호 목록"
        label={compact ? "목록" : undefined}
      >
        <List className={compact ? "size-3.5" : "size-4"} strokeWidth={1.6} aria-hidden="true" />
      </ToolbarButton>
      <ToolbarButton
        onClick={image}
        title="이미지 올리기 (붙여넣기·끌어 놓기도 가능)"
        label={compact ? "이미지" : undefined}
      >
        {compact ? (
          <ImageIcon className="size-3.5" strokeWidth={1.6} aria-hidden="true" />
        ) : (
          <ImagePlus className="size-4" strokeWidth={1.6} aria-hidden="true" />
        )}
      </ToolbarButton>
    </>
  );
}
