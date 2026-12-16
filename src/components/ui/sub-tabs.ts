/**
 * 하위 탭(예: 과제 안의 "과제 · 디깅") 모양(캔버스 FamilyLook1217 ③). 위쪽 탭은 고른 칸을 뒤집어 보이고, 하위 탭은 알약 없이
 * 글자와 2px 밑줄만 쓴다. 두 단계가 같은 모양이면 어디에 있는지 헷갈리기 때문이다. 이동 방식은 쓰는 쪽의 링크를 따른다.
 * 휴대폰 터치 영역 44px, 고른 탭은 aria-current="page".
 */
export const SUB_TAB_ROW_CLASS = "flex shrink-0 items-center gap-5 overflow-x-auto px-1 pb-1 [scrollbar-width:none]";

export function subTabClass(active: boolean): string {
  return [
    "inline-flex h-11 shrink-0 items-center gap-2 text-sm transition-[color,box-shadow] duration-[var(--duration-fast)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring motion-reduce:transition-none md:fine-hover:h-10",
    active
      ? "font-semibold text-foreground shadow-[inset_0_-2px_0_var(--color-foreground)]"
      : "text-secondary-foreground shadow-[inset_0_-2px_0_transparent] hover:text-foreground",
  ].join(" ");
}
