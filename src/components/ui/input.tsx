import * as React from "react";
import { cn } from "@/lib/utils";

/**
 * 입력 표면(캔버스 FamilyLook1217): 채운 바탕(키) + 아래 2px 선, 모서리 0.
 * 초점은 글자색 2px 링·2px 띄움, 틀린 칸(aria-invalid)은 아래 선과 바탕이 호박색이 된다(이유 글은 칸 아래에 따로).
 * WebKit은 날짜·시간 입력에 :focus-visible을 맞추지 않아 이 타입만 :focus에도 같은 선을 둔다.
 * 터치 기기는 16px 글자로 iOS 확대를 막는다. 높이·여백·글자 크기·모서리는 쓰는 곳이 cn으로 더한다.
 * Input·Textarea·NativeSelect가 이 표면을 쓰고, 그 밖의 칸도 문자열을 다시 쓰지 말고 이 상수를 병합한다(check:ui).
 */
export const FIELD_SURFACE_CLASS =
  "border-0 border-b-2 border-input bg-muted text-foreground transition-[border-color,background-color] placeholder:text-muted-foreground focus-visible:outline-2 focus-visible:outline-ring focus-visible:outline-offset-2 [&:is([type=date],[type=datetime-local],[type=time]):focus]:outline-2 [&:is([type=date],[type=datetime-local],[type=time]):focus]:outline-ring [&:is([type=date],[type=datetime-local],[type=time]):focus]:outline-offset-2 disabled:cursor-not-allowed disabled:opacity-50 aria-invalid:border-destructive aria-invalid:bg-destructive-muted touch:text-base!";

/**
 * 칸을 감싸는 상자(편집기 상자·검색 칸 label·답글 입력 틀)의 같은 표면. 안쪽 칸이 초점을 받으면 상자에 같은 링을 둔다.
 */
export const FIELD_BOX_CLASS =
  "border-0 border-b-2 border-input bg-muted outline-offset-2 focus-within:outline-2 focus-within:outline-ring";

export type InputProps = React.InputHTMLAttributes<HTMLInputElement>;

const Input = React.forwardRef<HTMLInputElement, InputProps>(
  ({ className, type, ...props }, ref) => {
    return (
      <input
        type={type}
        className={cn(
          // 높이 36, 좁은 화면 44 · 16px(확대 방지).
          "flex h-11 w-full px-3 py-1 text-base file:border-0 file:bg-transparent file:text-body file:font-medium md:h-9 md:text-body touch:min-h-11",
          FIELD_SURFACE_CLASS,
          className,
        )}
        ref={ref}
        {...props}
      />
    );
  },
);
Input.displayName = "Input";

export { Input };
