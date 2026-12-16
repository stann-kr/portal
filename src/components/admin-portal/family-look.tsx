import type { ComponentPropsWithoutRef } from "react";
import { cn } from "@/lib/utils";

/**
 * 관리자 화면 패밀리룩 조각(캔버스 FamilyLook1217 ④·FamilyLook-Admin1217). 공통 부품(src/components/ui)은 다른 작업이
 * 맡고 있어 관리자 화면에서 되풀이되는 모양만 여기에 둔다.
 */

/** 오류·실패 한 줄: 호박색 글자 앞에 16px 호박색 ! 네모. 색만으로 알리지 않는다. */
export function AdminErrorText({ className, children, ...props }: ComponentPropsWithoutRef<"p">) {
  return (
    <p {...props} className={cn("flex items-start gap-2 text-ui text-destructive", ADMIN_ERROR_BOX_CLASS, className)}>
      <span className="min-w-0">{children}</span>
    </p>
  );
}

/** AdminErrorText의 ! 네모: 가상 요소라 글자(textContent)와 읽기 프로그램에는 들어가지 않는다. */
const ADMIN_ERROR_BOX_CLASS =
  "before:mt-0.5 before:flex before:size-4 before:shrink-0 before:items-center before:justify-center before:bg-destructive before:text-[11px] before:font-semibold before:leading-none before:text-destructive-foreground before:content-['!'_/_'']";

/** 목록 줄: 선 대신 짝수 줄 톤(row)으로 나눈다. li·tr 어느 쪽이어도 형제 순서를 따른다. */
export const ADMIN_TONE_ROW_CLASS = "[&:nth-child(even)]:bg-row";

/** 구역 띠(한 구역에 한 번): 키 톤으로 채운 36px 줄. */
export const ADMIN_BAND_CLASS = "flex min-h-9 items-center gap-2.5 bg-muted px-3.5";

/** 띠·표 머리 안의 한글 라벨. */
export const ADMIN_LABEL_CLASS = "label-ko text-muted-foreground";

/** 줄 안의 보조 키 버튼(관리·고치기처럼 작은 행동). 넓은 화면 32px, 터치 44px. */
export const ADMIN_ROW_KEY_CLASS =
  "inline-flex h-8 shrink-0 items-center justify-center gap-1.5 whitespace-nowrap bg-muted px-3 text-ui font-medium text-foreground transition-colors duration-[var(--duration-fast)] hover:bg-selected focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring motion-reduce:transition-none disabled:pointer-events-none disabled:opacity-50 touch:min-h-11 touch:min-w-11";

/**
 * 비어 있을 때도 DOM에 남아야 하는 오류 줄(role="alert" 자리)에 붙이는 ! 네모. 글자 앞 가상 요소라 읽기 프로그램에는
 * 읽히지 않는다(content의 대체 글이 빈 값).
 */
export const ADMIN_ERROR_MARK_CLASS =
  "text-destructive before:mr-2 before:inline-flex before:size-4 before:translate-y-[3px] before:items-start before:justify-center before:bg-destructive before:text-[11px] before:font-semibold before:leading-4 before:text-destructive-foreground before:content-['!'_/_'']";
