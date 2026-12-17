"use client";

import { createContext, useContext } from "react";
import type { PaneBinding } from "./pane-state";

type PaneControls = {
  split: boolean;
  activeOwner: string | null;
  referenceVisible: boolean;
  open: (binding: PaneBinding, trigger: HTMLButtonElement) => void;
  update: (binding: PaneBinding) => void;
  unmount: (owner: string) => void;
};

export const PaneControlsContext = createContext<PaneControls | null>(null);
export const usePaneControls = () => useContext(PaneControlsContext);
