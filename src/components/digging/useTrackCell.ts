"use client";

import { useCallback, useSyncExternalStore } from "react";
import { updateDiggingTrackValue } from "@/lib/actions/digging";
import { useMarkUnsaved } from "./unsaved-mark";

type CellEdit = {
  value: unknown;
  saved: unknown;
  requested: unknown;
  pending: symbol | null;
  status: "success" | "error" | null;
};

/** 보드 한 개 안에서 같은 칸의 표·카드만 갱신한다. 다른 학생이나 다른 보드에는 공유하지 않는다. */
export function createTrackEdits() {
  const edits = new Map<string, CellEdit>();
  const listeners = new Map<string, Set<() => void>>();
  return {
    read: (key: string) => edits.get(key),
    write(key: string, edit: CellEdit) {
      edits.set(key, edit);
      listeners.get(key)?.forEach((notify) => notify());
    },
    subscribe(key: string, notify: () => void) {
      const group = listeners.get(key) ?? new Set<() => void>();
      group.add(notify);
      listeners.set(key, group);
      return () => {
        group.delete(notify);
        if (!group.size) {
          listeners.delete(key);
          // 카드 접기·검색·회전으로 마지막 입력칸이 사라져도 보드가 살아 있는 동안
          // 저장 중인 값과 실패한 입력을 다시 펼칠 수 있게 남긴다.
          const edit = edits.get(key);
          if (!edit?.pending && edit?.status !== "error" && edit?.value === edit?.saved) edits.delete(key);
        }
      };
    },
  };
}

export type TrackEdits = ReturnType<typeof createTrackEdits>;

export function useTrackCell(
  edits: TrackEdits,
  trackId: string,
  columnId: string,
  initialValue: unknown,
  keepInputOnFailure: boolean,
  onSaved: (trackId: string, columnId: string, value: unknown) => void,
) {
  const key = JSON.stringify([trackId, columnId]);
  const subscribe = useCallback((notify: () => void) => edits.subscribe(key, notify), [edits, key]);
  const snapshot = useSyncExternalStore(subscribe, () => edits.read(key), () => undefined);
  const current = (): CellEdit => edits.read(key) ?? {
    value: initialValue, saved: initialValue, requested: initialValue, pending: null, status: null,
  };
  const setValue = (value: unknown) => edits.write(key, { ...current(), value, status: null });

  const save = async (value: unknown) => {
    const previous = current();
    // 확정값이 아닌 마지막 요청과 비교해야 저장 중 8A → 9A → 8A로 되돌리는 입력도 전송한다.
    if (String(value ?? "") === String(previous.requested ?? "")) return;
    const pending = Symbol();
    edits.write(key, { ...previous, value, requested: value, pending, status: null });
    try {
      await updateDiggingTrackValue(trackId, columnId, value);
      const latest = edits.read(key);
      if (latest?.pending === pending) {
        edits.write(key, { ...latest, saved: value, pending: null, status: "success" });
      } else if (latest?.pending) {
        edits.write(key, { ...latest, saved: value });
      } else if (latest) {
        return;
      }
      onSaved(trackId, columnId, value);
    } catch {
      const latest = edits.read(key);
      if (latest?.pending !== pending) return;
      edits.write(key, { ...latest, value: keepInputOnFailure ? latest.value : latest.saved, requested: latest.saved, pending: null, status: "error" });
    }
  };

  // 저장하지 못한 칸(입력을 남기는 칸만)은 다른 탭에 가 있어도 탭 이름에 표시한다.
  useMarkUnsaved(keepInputOnFailure && snapshot?.status === "error");

  return {
    value: snapshot ? snapshot.value : initialValue,
    saved: snapshot ? snapshot.saved : initialValue,
    isPending: Boolean(snapshot?.pending),
    status: snapshot?.status,
    setValue,
    save,
  };
}
