/**
 * @file src/components/ui/native-select.tsx
 * @description 브라우저 기본 <select>에 공통 입력 표면(FIELD_SURFACE_CLASS)을 입힌 칸.
 * 목록·키보드·모바일 선택기는 브라우저 것을 그대로 쓴다. 높이·폭·여백·글자 크기는 쓰는 곳이 className으로 정한다.
 */
import * as React from "react";
import { cn } from "@/lib/utils";
import { FIELD_SURFACE_CLASS } from "@/components/ui/input";

export type NativeSelectProps = React.SelectHTMLAttributes<HTMLSelectElement>;

const NativeSelect = React.forwardRef<HTMLSelectElement, NativeSelectProps>(
  ({ className, ...props }, ref) => (
    <select ref={ref} className={cn(FIELD_SURFACE_CLASS, className)} {...props} />
  ),
);
NativeSelect.displayName = "NativeSelect";

export { NativeSelect };
