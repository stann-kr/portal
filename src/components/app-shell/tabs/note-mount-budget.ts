"use client";

import { createContext, useContext, useId, useLayoutEffect, useSyncExternalStore } from "react";

export const LIVE_NOTE_LIMIT = 2;

type Admission = "waiting" | "mounted" | "parked" | "blocked";
type EditorSlot = {
  resource?: string;
  foreground: boolean;
  lastUsed: number;
  admission: Admission;
  save?: () => Promise<boolean>;
};

/** One budget per authenticated shell, shared by work, legacy and auxiliary note editors. */
export class NoteMountBudget {
  private slots = new Map<string, EditorSlot>();
  private listeners = new Set<() => void>();
  private clock = 0;
  private allocating = false;

  subscribe = (notify: () => void) => {
    this.listeners.add(notify);
    return () => { this.listeners.delete(notify); };
  };

  read(id: string): Admission {
    return this.slots.get(id)?.admission ?? "waiting";
  }

  register(id: string, resource?: string) {
    const slot: EditorSlot = { resource, foreground: false, lastUsed: 0, admission: "waiting" };
    this.slots.set(id, slot);
    return () => {
      if (this.slots.get(id) !== slot) return;
      this.slots.delete(id);
      void this.allocate();
    };
  }

  foreground(id: string, visible: boolean) {
    const slot = this.slots.get(id);
    if (!slot || slot.foreground === visible) return;
    slot.foreground = visible;
    if (visible) {
      slot.lastUsed = ++this.clock;
      if (slot.admission === "blocked") slot.admission = "waiting";
    }
    void this.allocate();
  }

  setSave(id: string, save: () => Promise<boolean>) {
    const slot = this.slots.get(id);
    if (slot) {
      slot.save = save;
      void this.allocate();
    }
  }

  retry(id: string) {
    const slot = this.slots.get(id);
    if (!slot || slot.admission !== "blocked") return;
    this.update(slot, "waiting");
    void this.allocate();
  }

  private update(slot: EditorSlot, admission: Admission) {
    slot.admission = admission;
    for (const notify of this.listeners) notify();
  }

  private async allocate() {
    if (this.allocating) return;
    this.allocating = true;
    const failed = new Set<EditorSlot>();
    try {
      for (;;) {
        const slots = [...this.slots.values()];
        const mounted = slots.filter((slot) => slot.admission === "mounted");
        const available = mounted.length < LIVE_NOTE_LIMIT;
        const incoming = slots.find((slot) => {
          if (!slot.foreground || slot.admission === "mounted") return false;
          if (slot.resource && mounted.some((owner) => owner.resource === slot.resource)) {
            // A duplicate never evicts its owner, even when that editor is hidden.
            if (slot.admission !== "blocked") this.update(slot, "blocked");
            return false;
          }
          return slot.admission !== "blocked" || available;
        });
        if (!incoming) return;
        if (available) {
          this.update(incoming, "mounted");
          continue;
        }
        const oldest = mounted.filter((slot) => !slot.foreground && slot.save && !failed.has(slot)).sort((a, b) => a.lastUsed - b.lastUsed)[0];
        if (!oldest?.save) {
          // The editor can still be registering its save callback in this commit.
          if (mounted.some((slot) => !slot.foreground && !slot.save)) return;
          this.update(incoming, "blocked");
          continue;
        }
        const saved = await oldest.save().catch(() => false);
        // The tab may have been selected, closed or replaced during its save.
        if (!this.hasSlot(oldest) || oldest.foreground || !this.hasSlot(incoming) || !incoming.foreground) continue;
        if (!saved) {
          failed.add(oldest);
          continue;
        }
        this.update(oldest, "parked");
      }
    } finally {
      this.allocating = false;
    }
  }

  private hasSlot(slot: EditorSlot): boolean {
    return [...this.slots.values()].includes(slot);
  }
}

export const NoteMountBudgetContext = createContext<NoteMountBudget | null>(null);

const noSubscription = () => () => {};

export function useWorkDraftBudget(key: string | null, foreground: boolean, save: () => Promise<boolean>) {
  const budget = useContext(NoteMountBudgetContext);
  const id = useId();
  const admission = useSyncExternalStore(budget?.subscribe ?? noSubscription,
    () => !budget || !key ? "mounted" : budget.read(id), () => !budget || !key ? "mounted" : "waiting");
  useLayoutEffect(() => key ? budget?.register(id, key) : undefined, [budget, id, key]);
  useLayoutEffect(() => { if (key) budget?.foreground(id, foreground); }, [budget, id, key, foreground]);
  useLayoutEffect(() => { if (key) budget?.setSave(id, save); }, [budget, id, key, save]);
  return { admission, retry: () => budget?.retry(id) };
}
