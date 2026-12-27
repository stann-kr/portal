"use client";

import { REFERENCE_HEADING_ID } from "./panes/PaneHeader";

export function SkipToContent() {
  return (
    <a
      href="#main-content"
      onClick={(event) => {
        if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
        const primary = document.getElementById("portal-primary-pane");
        if (!primary) return;
        const target = primary.hidden
          ? document.getElementById(REFERENCE_HEADING_ID)
          : primary.querySelector<HTMLElement>(".work-tab-screen[data-work-active]:not([hidden]):not([inert])") ?? primary;
        if (!target) return;
        event.preventDefault();
        target.focus();
      }}
      style={{ zIndex: "var(--z-toast)" }}
      className="sr-only fixed left-3 top-3 bg-primary px-3 py-2 text-body font-semibold text-primary-foreground focus:not-sr-only"
    >
      본문으로 건너뛰기
    </a>
  );
}
