"use client";

import { useLayoutEffect, useRef, useSyncExternalStore, type RefObject } from "react";
import type { AutosaveStatusKind } from "@/components/editor/AutosaveStatus";
import type { InstructorMemoScope, InstructorMemoSnapshot } from "@/lib/actions/instructorMemos";

type Owner = { element: () => HTMLElement | null; reveal?: () => void };
type MemoState = {
  owner: Owner | null;
  html?: string;
  saved?: InstructorMemoSnapshot;
  status?: AutosaveStatusKind;
};

const empty: MemoState = { owner: null };
const slots = new Map<string, { owners: Owner[]; state: MemoState }>();
const listeners = new Set<() => void>();
const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
};
const notify = () => listeners.forEach((listener) => listener());
const getEmpty = () => empty;

export function memoScopeKey(scope: InstructorMemoScope): string {
  if (scope.kind === "note") return `note:${scope.noteId}`;
  return scope.kind === "date" ? `date:${scope.studentId}:${scope.date}` : `student:${scope.studentId}`;
}

export function useMemoEditorOwner(key: string, root: RefObject<HTMLDivElement | null>, reveal?: () => void) {
  const state = useSyncExternalStore(subscribe, () => slots.get(key)?.state ?? empty, getEmpty);
  const revealRef = useRef(reveal);
  useLayoutEffect(() => { revealRef.current = reveal; }, [reveal]);
  useLayoutEffect(() => {
    const owner = { element: () => root.current, reveal: () => revealRef.current?.() };
    const slot = slots.get(key) ?? { owners: [], state: empty };
    slot.owners.push(owner);
    if (!slot.state.owner) slot.state = { ...slot.state, owner };
    slots.set(key, slot);
    notify();
    return () => {
      slot.owners = slot.owners.filter((candidate) => candidate !== owner);
      if (!slot.owners.length) slots.delete(key);
      else if (slot.state.owner === owner) slot.state = { saved: slot.state.saved, owner: slot.owners[0] };
      notify();
    };
  }, [key, root]);
  return { state, ownsEditor: state.owner !== null && state.owner.element() === root.current };
}

export function publishMemoEditorState(key: string, update: Partial<Omit<MemoState, "owner">>) {
  const slot = slots.get(key);
  if (!slot) return;
  slot.state = { ...slot.state, ...update };
  notify();
}

export function previewMemoInput(key: string, read: () => string) {
  const slot = slots.get(key);
  if (!slot || slot.owners.length < 2) return;
  publishMemoEditorState(key, { html: read(), status: "pending" });
}
