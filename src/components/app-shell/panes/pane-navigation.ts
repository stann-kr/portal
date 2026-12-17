export type PaneSide = "primary" | "reference";
export type PaneLeaveIntent = "route" | "reference" | "switch" | "drafts";

export type PaneLeaveCheck = {
  side: PaneSide;
  label: string;
  draftKey?: string;
  blocked: () => boolean;
  flush?: () => void;
  save?: () => Promise<unknown>;
};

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
};

type Handler = (request: PaneLeaveRequest) => boolean;
let handler: Handler | null = null;
let replaying = false;

export function installPaneNavigation(next: Handler) {
  handler = next;
  return () => { if (handler === next) handler = null; };
}

/** A true result means the shell owns this attempt, including cancellation. */
export function deferPaneNavigation(intent: PaneLeaveIntent, run: () => void, draftKey?: string): boolean {
  if (!handler || replaying) return false;
  return handler({
    intent, from: window.location.href, run, draftKey,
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
      deferPaneNavigation("route", run)) return;
  run();
}
