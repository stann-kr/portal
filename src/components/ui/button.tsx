/**
 * @file button.tsx
 * @description 공통 Button UI 컴포넌트(캔버스 FamilyLook1217 ④: 꽉 찬 키 버튼, 모서리 0, 테두리 있는 버튼 없음).
 * variant/size 기반 스타일링. class-variance-authority 없이 직접 매핑.
 */
import * as React from "react";
import { Slot } from "@radix-ui/react-slot";
import { Loader2 } from "lucide-react";
import { cn } from "@/lib/utils";
import { KEY_CLASS, KEY_GHOST_CLASS } from "./plate";

export interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  asChild?: boolean;
  variant?: "default" | "secondary" | "outline" | "ghost" | "destructive" | "destructive-solid";
  size?: "default" | "sm" | "lg" | "icon" | "touch";
  /** 응답을 기다리는 중: 누를 수 없게 하고 회전 표시를 앞에 둔다. 아이콘 버튼은 아이콘 자리를 회전 표시로 바꾼다. */
  pending?: boolean;
}

/** 링크처럼 버튼 모양만 필요한 곳(`<Link>`)도 같은 값을 쓰도록 class 이름을 따로 연다. */
export function buttonClassName({
  variant = "default",
  size = "default",
  className,
}: Pick<ButtonProps, "variant" | "size" | "className"> = {}) {
  const baseClass =
    "inline-flex items-center justify-center gap-1.5 whitespace-nowrap font-medium transition-[background-color,border-color,color] duration-[var(--duration-fast)] ease-studio motion-reduce:transition-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background disabled:pointer-events-none disabled:opacity-50";

  const variants: Record<NonNullable<ButtonProps["variant"]>, string> = {
    // 저장: 글자색으로 꽉 찬 키
    default: "bg-primary text-primary-foreground hover:bg-primary/88",
    // 보조 행동: 지금 판의 키 톤(ui/plate.ts). 줄무늬 줄·패널 위에서도 판과 구별되고 hover도 판마다 다르다.
    secondary: KEY_CLASS,
    // 취소: 테두리 없이 secondary와 같은 키(패밀리룩에는 테두리 버튼이 없다)
    outline: KEY_CLASS,
    // 더 보기: 글자 2, 면 없음. hover하면 그 판의 키 톤.
    ghost: `font-normal text-secondary-foreground hover:text-foreground ${KEY_GHOST_CLASS}`,
    // 지우기(목록 안): 호박색 글자 버튼
    destructive: "text-destructive hover:bg-destructive-muted",
    // 지우기 확인(확인 창): 호박색으로 꽉 찬 키, 글자는 바탕색
    "destructive-solid": "bg-destructive text-destructive-foreground hover:bg-destructive/90",
  };

  const sizes: Record<NonNullable<ButtonProps["size"]>, string> = {
    default: "h-8 px-3.5 text-ui",
    sm: "h-7 px-2.5 text-xs",
    lg: "h-10 px-4 text-body",
    icon: "size-8 text-ui",
    // 모바일 주 버튼: 높이 48
    touch: "h-12 px-4 text-md",
  };

  return cn(
    baseClass,
    variants[variant],
    sizes[size],
    variant === "ghost" && size === "default" && "px-2.5",
    "touch:min-w-11",
    size === "touch" || (variant === "default" && (size === "default" || size === "lg")) ? "touch:min-h-12" : "touch:min-h-11",
    className,
  );
}

const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(
  (
    {
      className,
      variant = "default",
      size = "default",
      asChild = false,
      pending = false,
      disabled,
      children,
      ...props
    },
    ref,
  ) => {
    const Comp = asChild ? Slot : "button";
    const busy = pending && !asChild;
    return (
      <Comp
        className={buttonClassName({ variant, size, className })}
        ref={ref}
        disabled={disabled || busy}
        aria-busy={busy || undefined}
        {...props}
      >
        {!busy ? children : size === "icon" ? (
          <>
            <ButtonSpinner />
            <span className="sr-only">{children}</span>
          </>
        ) : (
          <>
            <ButtonSpinner />
            {children}
          </>
        )}
      </Comp>
    );
  },
);
Button.displayName = "Button";

/** 버튼 안 회전 표시. 움직임을 줄인 환경에서는 멈춘 모양으로 기다림만 알린다. */
export function ButtonSpinner({ className }: { className?: string }) {
  return <Loader2 className={cn("size-3.5 shrink-0 animate-spin motion-reduce:animate-none", className)} strokeWidth={1.8} aria-hidden="true" />;
}

export { Button };
