"use client";

import { useCallback, useSyncExternalStore, type RefObject } from "react";
import type { Editor } from "@tiptap/core";
import { usePaneControls } from "@/components/app-shell/panes/pane-controls";
import { lessonTargetEditor } from "./lesson-insert";
import { EMPTY_LESSON_STRUCTURE, readLessonStructure, type LessonStructure } from "./lesson-structure";

/** 노트 편집기는 패널보다 늦게(공동 편집 연결 뒤) 생기거나 바뀌므로 DOM 변화로 다시 찾는다. */
function subscribeNoteEditor(root: HTMLElement, onChange: () => void): () => void {
  let frame = 0;
  const observer = new MutationObserver(() => {
    if (frame) return;
    frame = window.requestAnimationFrame(() => {
      frame = 0;
      onChange();
    });
  });
  observer.observe(root, { childList: true, subtree: true, attributes: true, attributeFilter: ["contenteditable"] });
  return () => {
    observer.disconnect();
    if (frame) window.cancelAnimationFrame(frame);
  };
}

const readNoEditor = () => null;

/** 화면의 노트 편집기(수업 도구가 세트 구조를 넣을 곳). 아직 없거나 읽기 전용이면 null. */
export function useLessonNoteEditor(rootRef: RefObject<HTMLElement | null>): Editor | null {
  const panes = usePaneControls();
  const primaryHidden = panes?.referenceVisible && !panes.split;
  const subscribe = useCallback((onChange: () => void) => {
    const root = rootRef.current;
    return root && !primaryHidden ? subscribeNoteEditor(root, onChange) : () => {};
  }, [rootRef, primaryHidden]);
  // 바깥 칸의 표시 전환 뒤에도 같은 루트에서 편집기를 다시 읽는다.
  const read = useCallback(() => !primaryHidden && rootRef.current ? lessonTargetEditor(rootRef.current, "note") : null, [rootRef, primaryHidden]);
  return useSyncExternalStore(subscribe, read, readNoEditor);
}

/** 노트 본문의 세트 구조. 공동 편집으로 들어온 변경도 transaction으로 따라간다(같은 문서는 같은 값). */
export function useLessonNoteStructure(editor: Editor | null): LessonStructure {
  const subscribe = useCallback((onChange: () => void) => {
    if (!editor) return () => {};
    editor.on("transaction", onChange);
    return () => {
      editor.off("transaction", onChange);
    };
  }, [editor]);
  const read = useCallback(
    () => (editor && !editor.isDestroyed ? readLessonStructure(editor.state.doc) : EMPTY_LESSON_STRUCTURE),
    [editor],
  );
  return useSyncExternalStore(subscribe, read, () => EMPTY_LESSON_STRUCTURE);
}
