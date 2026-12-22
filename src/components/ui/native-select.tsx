/**
 * @file src/components/ui/native-select.tsx
 * @description 브라우저 기본 <select>에 공통 입력 표면(FIELD_SURFACE_CLASS)을 입힌 칸.
 * 화살표는 브라우저마다 자리·여백이 달라 직접 그린다: 오른쪽 안 10px, 글자색을 따르는 꺾쇠. 바로 뒤에 화살표 svg를 겹쳐 둔 곳은 그 svg를 쓴다.
 * 목록·키보드·모바일 선택기는 브라우저 것을 그대로 쓴다. 높이·폭·왼쪽 여백·글자 크기는 쓰는 곳이 className으로 정한다.
 */
import * as React from "react";
import { cn } from "@/lib/utils";
import { FIELD_SURFACE_CLASS } from "@/components/ui/input";

export type NativeSelectProps = React.SelectHTMLAttributes<HTMLSelectElement>;

const ARROW_CLASS =
  "appearance-none pr-8! bg-no-repeat bg-size-[5px_5px] bg-position-[right_15px_center,right_10px_center] bg-[image:linear-gradient(45deg,transparent_42%,currentColor_42%_58%,transparent_58%),linear-gradient(-45deg,transparent_42%,currentColor_42%_58%,transparent_58%)] has-[+svg]:bg-none";

const NativeSelect = React.forwardRef<HTMLSelectElement, NativeSelectProps>(
  ({ className, ...props }, ref) => (
    <select ref={ref} className={cn(FIELD_SURFACE_CLASS, ARROW_CLASS, className)} {...props} />
  ),
);
NativeSelect.displayName = "NativeSelect";

export { NativeSelect };
