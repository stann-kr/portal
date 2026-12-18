"use client";

import { createContext, useContext } from "react";
import type { DateMemoBinding } from "@/components/lesson/DateMemoPane";
import type { MemoPaneSession } from "./pane-session";
import type { PaneBinding } from "./pane-state";
import type { TabId } from "../tabs/tab-state";

type PaneControls = {
  split: boolean;
  activeOwner?: string | null;
  referenceVisible: boolean;
  workReferences?: boolean;
  workMemos?: boolean;
  workBesideEnabled?: boolean;
  openWorkBeside?: (href: string, source?: TabId) => void;
  memoOwner?: string | null;
  recovery?: MemoPaneSession | null;
  openMemo?: (binding: DateMemoBinding, trigger: HTMLButtonElement, recovery?: MemoPaneSession) => void;
  bindMemo?: (binding: DateMemoBinding) => () => void;
  dismissRecovery?: () => void;
  focusMemo: (studentId: string, date: string) => boolean;
  open?: (binding: PaneBinding, trigger: HTMLButtonElement) => void;
  update?: (binding: PaneBinding) => void;
  unmount?: (owner: string) => void;
};

export const PaneControlsContext = createContext<PaneControls | null>(null);
export const usePaneControls = () => useContext(PaneControlsContext);
