import Link from "@/components/ui/app-link";
import type { MouseEventHandler, ReactNode } from "react";

/** 목적지가 데이터에 달린 링크. 조회 전에는 같은 글자와 크기를 유지하며 미리 읽지도 않는다. */
export function LayoutLink({ href, onClick, ...props }: {
  href?: string;
  children: ReactNode;
  onClick?: MouseEventHandler<HTMLAnchorElement>;
  className?: string;
  tabIndex?: number;
  "aria-label"?: string;
  "aria-describedby"?: string;
  "aria-disabled"?: boolean;
  "aria-current"?: "page" | "true";
}) {
  return href ? <Link href={href} onClick={onClick} {...props} /> : <span {...props} />;
}
