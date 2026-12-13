"use client";

import { useEffect, useRef, type ReactNode } from "react";

/** 가로로 넘기는 링크·필터에서 선택한 항목만 보이도록 한다. 페이지의 세로 위치와 초점은 그대로 둔다. */
export function ActiveTabRow({
  active,
  label,
  group = false,
  className,
  children,
}: {
  active: string | null;
  label: string;
  group?: boolean;
  className: string;
  children: ReactNode;
}) {
  const rowRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const row = rowRef.current;
    if (!row) return;
    const reveal = () => {
      const selected = row.querySelector<HTMLElement>('[aria-current="page"], [aria-pressed="true"]');
      if (!selected || row.scrollWidth <= row.clientWidth) return;
      const bounds = row.getBoundingClientRect();
      const target = selected.getBoundingClientRect();
      if (target.left < bounds.left) row.scrollLeft += target.left - bounds.left - 8;
      else if (target.right > bounds.right) row.scrollLeft += target.right - bounds.right + 8;
    };
    reveal();
    if (typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(reveal);
    observer.observe(row);
    return () => observer.disconnect();
  }, [active]);

  const Tag = group ? "div" : "nav";
  return (
    <Tag ref={rowRef} role={group ? "group" : undefined} aria-label={label} className={className}>
      {children}
    </Tag>
  );
}
