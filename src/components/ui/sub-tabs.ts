/**
 * 하위 탭(예: 과제 안의 "과제 · 디깅") 모양. 위쪽 탭 바로 아래 작은 알약 줄로 두고, 이동 방식은 쓰는 쪽의 링크를 따른다.
 * 휴대폰 터치 영역 44px, 고른 탭은 aria-current="page".
 */
export const SUB_TAB_ROW_CLASS = "flex shrink-0 items-center gap-1.5 overflow-x-auto [scrollbar-width:none]";

export function subTabClass(active: boolean): string {
  return [
    "inline-flex h-11 shrink-0 items-center rounded-full px-3.5 text-ui transition-colors duration-[var(--duration-fast)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring motion-reduce:transition-none md:fine-hover:h-8",
    active ? "bg-foreground font-medium text-background" : "text-secondary-foreground hover:bg-muted hover:text-foreground",
  ].join(" ");
}
