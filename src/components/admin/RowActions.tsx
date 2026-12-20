/**
 * @file src/components/admin/RowActions.tsx
 * @description 관리자 목록 행 끝의 동작 묶음(C-05). 학생 상세 과제 탭·전체 과제·학생 상세 레슨·커리큘럼 목록이 같이 쓴다.
 * 주 동작은 글자 키 버튼 하나, 고치기·삭제는 아이콘. 아이콘은 hover 없이도 항상 보이고(터치 기기), 기본은 조용한 글자 2 tone이며
 * 삭제는 hover·초점 때만 호박색으로 바뀐다. 삭제 확인(ConfirmPanel)은 각 화면이 그대로 연다.
 */
import type { ComponentProps, ReactNode } from "react";
import { Pencil, Trash2 } from "lucide-react";
import { Button, buttonClassName } from "@/components/ui/button";
import { cn } from "@/lib/utils";

/** 행 동작 묶음의 자리. 터치에서는 버튼 사이를 조금 더 띄운다. */
export const ROW_ACTIONS_CLASS = "flex shrink-0 items-center gap-1 touch:gap-2";

/** 주 동작 글자 버튼(제출 없이 닫기·다시 열기·제출 보기). 휴대폰·터치는 44px 높이, 마우스 넓은 화면은 32px. */
export const ROW_TEXT_ACTION_CLASS =
  "inline-flex h-11 shrink-0 items-center gap-1 bg-plate-key px-3 text-ui font-medium text-foreground hover:bg-plate-key-hi focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50 md:fine-hover:h-8 touch:min-w-11";

/** 아이콘 버튼 자리 크기: 휴대폰 44px, 마우스 넓은 화면 32px(행 높이를 늘리지 않게 위아래를 조금 겹친다). */
export const ROW_ICON_ACTION_SIZE_CLASS = "-my-1 size-11 shrink-0 md:fine-hover:size-8";

const ICON_TONE = {
  edit: "",
  delete: "hover:bg-destructive-muted hover:text-destructive focus-visible:text-destructive aria-expanded:text-destructive",
} as const;

export function RowActions({ children, className }: { children: ReactNode; className?: string }) {
  return <span className={cn(ROW_ACTIONS_CLASS, className)}>{children}</span>;
}

/** 고치기(연필)·삭제(휴지통) 아이콘 버튼. aria-label에 무엇을 고치거나 지우는지 적는다. */
export function RowIconAction({
  kind,
  className,
  ...props
}: Omit<ComponentProps<typeof Button>, "variant" | "size" | "children"> & { kind: keyof typeof ICON_TONE; "aria-label": string }) {
  const Icon = kind === "edit" ? Pencil : Trash2;
  return (
    <Button type="button" variant="ghost" size="icon" className={cn(ROW_ICON_ACTION_SIZE_CLASS, ICON_TONE[kind], className)} {...props}>
      <Icon className="size-4 md:fine-hover:size-3.5" strokeWidth={1.6} aria-hidden="true" />
    </Button>
  );
}

/** 기다리는 화면의 아이콘 자리(크기만 같게). */
export const ROW_ICON_PLACEHOLDER_CLASS = buttonClassName({ variant: "ghost", size: "icon", className: ROW_ICON_ACTION_SIZE_CLASS });
