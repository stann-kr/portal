"use client";

/**
 * @file src/components/digging/unsaved-mark.ts
 * @description 디깅 탭 안의 저장하지 못한 입력을 탭 이름에 알린다. 탭 밖(제공자 없음)에서는 아무것도 하지 않는다.
 */
import { createContext, useContext, useEffect, useId } from "react";

export const UnsavedMarkContext = createContext<((id: string, unsaved: boolean) => void) | null>(null);

export function useMarkUnsaved(unsaved: boolean): void {
  const mark = useContext(UnsavedMarkContext);
  const id = useId();
  useEffect(() => {
    if (!mark || !unsaved) return;
    mark(id, true);
    return () => mark(id, false);
  }, [mark, id, unsaved]);
}
