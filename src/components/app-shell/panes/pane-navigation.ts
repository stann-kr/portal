export type PaneSide = "primary" | "reference";
export type PaneLeaveIntent = "route" | "reference" | "switch" | "drafts" | "notification" | "logout";

export type PaneLeaveCheck = {
  side: PaneSide;
  label: string;
  draftKey?: string;
  /** 셸에 남는 실시간 노트는 보조 교체·닫기와 로그아웃에서만 검사한다. */
  kind?: "note";
  blocked: () => boolean;
  flush?: () => void;
  save?: () => Promise<unknown>;
  mayPreserveDraft?: () => boolean;
  preserveDraft?: () => boolean | Promise<boolean>;
};

export function affectsPaneCheck(intent: PaneLeaveIntent, hasMemo: boolean, check: Pick<PaneLeaveCheck, "side" | "kind">): boolean {
  if (check.kind === "note") return check.side === "reference" && (intent === "reference" || intent === "logout");
  return affectedPanes(intent, hasMemo).includes(check.side);
}

export function affectedPanes(intent: PaneLeaveIntent, hasMemo: boolean): readonly PaneSide[] {
  if (intent === "switch") return [];
  if (intent === "reference") return ["reference"];
  if (intent === "drafts") return hasMemo ? ["reference"] : [];
  return hasMemo ? ["primary", "reference"] : [];
}

export type PaneLeaveRequest = {
  intent: PaneLeaveIntent;
  from: string;
  run: () => void;
  trigger: HTMLElement | null;
  draftKey?: string;
  href?: string;
};

type Handler = (request: PaneLeaveRequest) => boolean;
let shell: { handle: Handler; recordLocation?: (href: string) => void } | null = null;
let replaying = false;

export function installPaneNavigation(handle: Handler, recordLocation?: (href: string) => void) {
  const installed = { handle, recordLocation };
  shell = installed;
  return () => { if (shell === installed) shell = null; };
}

export function recordPaneLocation(href: string) {
  shell?.recordLocation?.(href);
}

/** A true result means the shell owns this attempt, including cancellation. */
export function deferPaneNavigation(intent: PaneLeaveIntent, run: () => void, draftKey?: string, href?: string): boolean {
  if (!shell || replaying) return false;
  return shell.handle({
    intent, from: window.location.href, run, draftKey, href,
    trigger: document.activeElement instanceof HTMLElement ? document.activeElement : null,
  });
}

export function replayPaneNavigation(run: () => void) {
  replaying = true;
  try { run(); } finally { replaying = false; }
}

export function guardAppNavigation(href: string, run: () => void) {
  const target = new URL(href, window.location.href);
  const current = window.location;
  if (target.origin === current.origin && (target.pathname !== current.pathname || target.search !== current.search) &&
      deferPaneNavigation("route", run, undefined, target.href)) return;
  run();
}
