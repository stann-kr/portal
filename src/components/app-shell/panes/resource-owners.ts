"use client";

import { createContext } from "react";

export const NoteResourceOwners = createContext<{
  secondaryId: string | null;
  focusSecondary?: () => void;
  openSecondaryInPrimary?: () => void;
  workNotes?: ReadonlySet<string>;
  focusWorkNote?: (id: string) => void;
  registerPrimary?: (id: string, focus: () => void) => () => void;
} | null>(null);

export function noteIdFromPath(path: string): string | null {
  const match = /^\/dashboard\/notes\/([^/]+)\/?$/u.exec(path);
  if (!match) return null;
  try {
    return decodeURIComponent(match[1]);
  } catch {
    return null;
  }
}
