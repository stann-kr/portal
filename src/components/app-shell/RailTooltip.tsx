"use client";

import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { cn } from "@/lib/utils";

/**
 * 64px 아이콘 레일 전용 hover·키보드 focus 툴팁.
 * overflow-y-auto 목록 안에 있어도 잘리지 않게 body로 fixed 포털을 띄우고, Esc·스크롤·터치에서는 닫는다.
 */
export function RailTooltip({
  enabled,
  label,
  suppressed = false,
  className,
  children,
}: {
  enabled: boolean;
  label: string;
  /** 열린 드롭다운 메뉴 등 다른 포털이 떠 있을 때 툴팁을 숨긴다. */
  suppressed?: boolean;
  className?: string;
  children: ReactNode;
}) {
  const anchorRef = useRef<HTMLSpanElement>(null);
  // 마지막 입력이 터치인 동안에는 늦게 도착하는 터치 focus에서도 툴팁을 열지 않고,
  // 키보드 탐색(capture keydown)이나 비터치 포인터가 들어오는 순간 즉시 해제한다.
  const touchActiveRef = useRef(false);
  const closeHoverTimerRef = useRef<number | null>(null);
  const [hoverOpen, setHoverOpen] = useState(false);
  const [focusOpen, setFocusOpen] = useState(false);
  const [dismissed, setDismissed] = useState(false);
  const [coords, setCoords] = useState<{ top: number; left: number } | null>(null);

  const visible = enabled && !suppressed && !dismissed && (hoverOpen || focusOpen) && coords !== null;

  const clearHoverCloseTimer = useCallback(() => {
    if (closeHoverTimerRef.current !== null) {
      window.clearTimeout(closeHoverTimerRef.current);
      closeHoverTimerRef.current = null;
    }
  }, []);

  const scheduleHoverClose = useCallback(() => {
    clearHoverCloseTimer();
    closeHoverTimerRef.current = window.setTimeout(() => {
      closeHoverTimerRef.current = null;
      setHoverOpen(false);
      // 초점이 남아 있더라도 Esc로 닫은 상태(dismissed)는 hover 종료만으로 풀지 않는다.
    }, 120);
  }, [clearHoverCloseTimer]);

  const measure = useCallback(() => {
    const node = anchorRef.current;
    if (!node) return;
    const rect = node.getBoundingClientRect();
    setCoords({ top: rect.top + rect.height / 2, left: rect.right + 8 });
  }, []);

  useEffect(() => () => {
    clearHoverCloseTimer();
  }, [clearHoverCloseTimer]);

  useEffect(() => {
    if (!enabled) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (!event.metaKey && !event.ctrlKey && !event.altKey) {
        touchActiveRef.current = false;
      }
      if (event.key !== "Escape" || !visible) return;
      clearHoverCloseTimer();
      setHoverOpen(false);
      setFocusOpen(false);
      setDismissed(true);
    };
    const onScrollOrResize = () => {
      if (!visible) return;
      clearHoverCloseTimer();
      setHoverOpen(false);
      setFocusOpen(false);
    };
    window.addEventListener("keydown", onKeyDown, true);
    window.addEventListener("scroll", onScrollOrResize, true);
    window.addEventListener("resize", onScrollOrResize);
    return () => {
      window.removeEventListener("keydown", onKeyDown, true);
      window.removeEventListener("scroll", onScrollOrResize, true);
      window.removeEventListener("resize", onScrollOrResize);
    };
  }, [clearHoverCloseTimer, enabled, visible]);

  return (
    <span
      ref={anchorRef}
      className={cn("inline-flex min-w-0 shrink-0 items-center", className)}
      onPointerDown={(event) => {
        if (event.pointerType === "touch") {
          clearHoverCloseTimer();
          touchActiveRef.current = true;
          setHoverOpen(false);
          setFocusOpen(false);
        } else {
          touchActiveRef.current = false;
        }
      }}
      onPointerEnter={(event) => {
        if (!enabled || suppressed || event.pointerType === "touch") return;
        touchActiveRef.current = false;
        clearHoverCloseTimer();
        setDismissed(false);
        measure();
        setHoverOpen(true);
      }}
      onPointerLeave={(event) => {
        if (event.pointerType === "touch") return;
        scheduleHoverClose();
      }}
      onFocus={() => {
        if (!enabled || suppressed || touchActiveRef.current) return;
        clearHoverCloseTimer();
        setDismissed(false);
        measure();
        setFocusOpen(true);
      }}
      onBlur={(event) => {
        const next = event.relatedTarget;
        if (next instanceof Node && anchorRef.current?.contains(next)) return;
        setFocusOpen(false);
        setDismissed(false);
      }}
    >
      {children}
      {visible && typeof document !== "undefined"
        ? createPortal(
            <div
              role="tooltip"
              data-rail-tooltip=""
              style={{ top: coords.top, left: coords.left, zIndex: "var(--z-dropdown)" }}
              onPointerEnter={(event) => {
                if (event.pointerType === "touch") return;
                clearHoverCloseTimer();
              }}
              onPointerLeave={(event) => {
                if (event.pointerType === "touch") return;
                scheduleHoverClose();
              }}
              className="pointer-events-auto fixed -translate-y-1/2 whitespace-nowrap bg-foreground px-2.5 py-1 text-xs font-medium text-background shadow-floating"
            >
              {label}
            </div>,
            document.body,
          )
        : null}
    </span>
  );
}
