import * as React from "react";
import { cn } from "@/lib/utils";

export type InputProps = React.InputHTMLAttributes<HTMLInputElement>;

const Input = React.forwardRef<HTMLInputElement, InputProps>(
  ({ className, type, ...props }, ref) => {
    return (
      <input
        type={type}
        className={cn(
          // 캔버스 FamilyLook1217 입력: 채운 바탕(키) + 아래 2px 선, 모서리 0. 높이 36, 좁은 화면 44 · 16px(확대 방지).
          // 초점은 글자색 2px 링·2px 띄움, 틀린 칸(aria-invalid)은 아래 선과 바탕이 호박색이 된다(이유 글은 칸 아래에 따로).
          // WebKit은 날짜·시간 입력에 :focus-visible을 맞추지 않아 이 타입만 :focus에도 같은 선을 둔다.
          "flex h-11 w-full border-0 border-b-2 border-input bg-muted px-3 py-1 text-base text-foreground transition-[border-color,background-color] file:border-0 file:bg-transparent file:text-sm file:font-medium placeholder:text-muted-foreground focus-visible:outline-2 focus-visible:outline-ring focus-visible:outline-offset-2 [&:is([type=date],[type=datetime-local],[type=time]):focus]:outline-2 [&:is([type=date],[type=datetime-local],[type=time]):focus]:outline-ring [&:is([type=date],[type=datetime-local],[type=time]):focus]:outline-offset-2 disabled:cursor-not-allowed disabled:opacity-50 aria-invalid:border-destructive aria-invalid:bg-destructive-muted md:h-9 md:text-sm touch:min-h-11 touch:text-base!",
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
