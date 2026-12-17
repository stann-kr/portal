import { validNoteMemoDate } from "@/lib/note-memo-date";

export const PANE_SESSION_KEY = "portal:date-memo-pane";
const MAX_AGE_MS = 8 * 60 * 60 * 1000;

export type MemoPaneSession = {
  version: 1;
  actorId: string;
  anchor: string;
  studentId: string;
  date: string;
  touchedAt: number;
};

const validAnchor = /^\/dashboard\/(?:notes\/[^/?#]+|admin\/students\/[^/?#]+\/notes\/new)$/u;

export function readMemoPaneSession(raw: string | null, actorId: string, now = Date.now()): MemoPaneSession | null {
  if (!raw) return null;
  try {
    const entry: Partial<MemoPaneSession> | null = JSON.parse(raw);
    if (!entry || entry.version !== 1 || entry.actorId !== actorId ||
        typeof entry.anchor !== "string" || !validAnchor.test(entry.anchor) ||
        typeof entry.studentId !== "string" || !entry.studentId || entry.studentId.length > 160 ||
        typeof entry.date !== "string" || !validNoteMemoDate(entry.date) ||
        typeof entry.touchedAt !== "number" || entry.touchedAt > now || now - entry.touchedAt > MAX_AGE_MS) return null;
    return { version: 1, actorId, anchor: entry.anchor, studentId: entry.studentId, date: entry.date, touchedAt: entry.touchedAt };
  } catch {
    return null;
  }
}

export function loadMemoPaneSession(actorId: string) {
  try {
    const session = readMemoPaneSession(window.sessionStorage.getItem(PANE_SESSION_KEY), actorId);
    if (!session) window.sessionStorage.removeItem(PANE_SESSION_KEY);
    return session;
  } catch {
    return null;
  }
}

export function writeMemoPaneSession(session: MemoPaneSession | null) {
  try {
    if (session) window.sessionStorage.setItem(PANE_SESSION_KEY, JSON.stringify(session));
    else window.sessionStorage.removeItem(PANE_SESSION_KEY);
  } catch {
    // The existing document draft works independently of the pane suggestion.
  }
}

export const INITIAL_PRIMARY_RATIO = 55;
export const PANE_DIVIDER_REM = 1;

export function paneRatioBounds(width: number, rem: number) {
  const available = width - PANE_DIVIDER_REM * rem;
  if (available < 52.5 * rem || rem <= 0) return { min: 55, max: 55, available: 0 };
  return { min: 3000 * rem / available, max: 100 - 2250 * rem / available, available };
}

export function workPaneRatioBounds(width: number, rem: number) {
  const available = width - PANE_DIVIDER_REM * rem;
  if (rem <= 0 || available < 60 * rem) return { min: 50, max: 50, available: 0 };
  const min = (3000 * rem) / available;
  return { min, max: 100 - min, available };
}

export function clampPaneRatio(ratio: number, bounds: ReturnType<typeof paneRatioBounds>) {
  return Math.min(bounds.max, Math.max(bounds.min, Number.isFinite(ratio) ? ratio : INITIAL_PRIMARY_RATIO));
}
