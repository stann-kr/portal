import type { ComponentPropsWithoutRef } from "react";
import { cn } from "@/lib/utils";

/**
 * 오류·실패 한 줄(캔버스 FamilyLook1217 ④): 호박색 글자 앞에 16px 호박색 ! 네모. 색만으로 알리지 않는다.
 * ! 네모는 가상 요소라 글자(textContent)와 읽기 프로그램에는 들어가지 않는다.
 */
export function ErrorText({ className, children, ...props }: ComponentPropsWithoutRef<"p">) {
  return (
    <p {...props} className={cn("flex items-start gap-2 text-ui text-destructive", ERROR_BOX_CLASS, className)}>
      <span className="min-w-0">{children}</span>
    </p>
  );
}

const ERROR_BOX_CLASS =
  "before:mt-0.5 before:flex before:size-4 before:shrink-0 before:items-center before:justify-center before:bg-destructive before:text-[11px] before:font-semibold before:leading-none before:text-destructive-foreground before:content-['!'_/_'']";

/**
 * 비어 있을 때도 DOM에 남아야 하는 오류 줄(role="alert" 자리)에 붙이는 ! 네모. 글자 앞 가상 요소라 읽기 프로그램에는
 * 읽히지 않는다(content의 대체 글이 빈 값).
 */
export const ERROR_MARK_CLASS =
  "text-destructive before:mr-2 before:inline-flex before:size-4 before:translate-y-[3px] before:items-start before:justify-center before:bg-destructive before:text-[11px] before:font-semibold before:leading-4 before:text-destructive-foreground before:content-['!'_/_'']";
