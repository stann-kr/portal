"use client";

/**
 * 글 본문 편집기의 @ 부르기 목록(캔버스 Mentions1213 ②). `/` 블록 메뉴(BlockCommandMenu)와 같은 자리(커서 아래)와
 * 키 조작을 쓴다: ↑↓로 고르고 Enter·Tab으로 넣고 Esc는 목록만 닫는다. 한글 조합 중 키는 입력기 몫이라 넘긴다.
 * 넣으면 멘션 칩(한 덩어리)과 빈칸 하나가 들어간다.
 */
import { useCallback, useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import type { Editor } from "@tiptap/react";
import { MentionCandidateList } from "@/components/community/MentionCandidates";
import { filterMentionCandidates, MENTION_QUERY_MAX_LENGTH, type MentionCandidate } from "@/lib/mentions";
import { MENTION_NODE_NAME } from "./mention-extension";

export type EditorMentionMatch = { from: number; to: number; query: string };

/** 커서 바로 앞의 `@거르기`(앞은 줄 처음·빈칸·다른 멘션 칩). 코드 블록 안에서는 찾지 않는다. */
export function findEditorMentionMatch(editor: Editor): EditorMentionMatch | null {
  const { selection } = editor.state;
  if (!selection.empty) return null;
  const { $from } = selection;
  if (!$from.parent.isTextblock || $from.parent.type.name === "codeBlock") return null;
  const scanFrom = Math.max(0, $from.parentOffset - (MENTION_QUERY_MAX_LENGTH + 2));
  const textBefore = $from.parent.textBetween(scanFrom, $from.parentOffset, undefined, "￼");
  const match = /(?:^|[\s￼])@([^\s@￼]*)$/u.exec(textBefore);
  if (!match) return null;
  const query = match[1] ?? "";
  if ([...query].length > MENTION_QUERY_MAX_LENGTH) return null;
  return { from: selection.from - query.length - 1, to: selection.from, query };
}

type MenuState = EditorMentionMatch & { left: number; top: number; activeIndex: number };

const MENU_WIDTH = 280;

export function EditorMentionMenu({ editor, candidates }: { editor: Editor; candidates: readonly MentionCandidate[] }) {
  const menuId = useId();
  const [menu, setMenu] = useState<MenuState | null>(null);
  const menuRef = useRef<MenuState | null>(null);
  const dismissedRef = useRef<EditorMentionMatch | null>(null);
  const shown = useMemo(() => (menu ? filterMentionCandidates(candidates, menu.query) : []), [candidates, menu]);
  const shownRef = useRef(shown);
  useLayoutEffect(() => {
    menuRef.current = menu;
    shownRef.current = shown;
  }, [menu, shown]);

  const close = useCallback(() => setMenu(null), []);

  const syncMenu = useCallback(() => {
    if (!editor.isFocused) {
      close();
      return;
    }
    const match = findEditorMentionMatch(editor);
    if (!match) {
      dismissedRef.current = null;
      close();
      return;
    }
    const dismissed = dismissedRef.current;
    if (dismissed?.from === match.from && dismissed.query === match.query) {
      close();
      return;
    }
    dismissedRef.current = null;
    // 맞는 사람이 없으면 목록을 띄우지 않는다(이메일 주소 같은 일반 @ 글자).
    if (filterMentionCandidates(candidates, match.query).length === 0) {
      close();
      return;
    }
    const coords = editor.view.coordsAtPos(match.from);
    const owner = editor.view.dom.closest<HTMLElement>('[role="dialog"]');
    const bounds = owner?.getBoundingClientRect();
    const viewport = window.visualViewport;
    const leftEdge = Math.max(bounds?.left ?? 0, viewport?.offsetLeft ?? 0) + 12;
    const rightEdge = Math.min(bounds?.right ?? window.innerWidth, (viewport?.offsetLeft ?? 0) + (viewport?.width ?? window.innerWidth)) - 12;
    const width = Math.min(MENU_WIDTH, rightEdge - leftEdge);
    if (width <= 0) {
      close();
      return;
    }
    const left = Math.max(leftEdge, Math.min(coords.left, rightEdge - width));
    const top = coords.bottom + 8;
    setMenu((current) => ({
      ...match,
      left: left - (bounds?.left ?? 0) - (owner?.clientLeft ?? 0) + (owner?.scrollLeft ?? 0),
      top: top - (bounds?.top ?? 0) - (owner?.clientTop ?? 0) + (owner?.scrollTop ?? 0),
      activeIndex: current?.query === match.query ? current.activeIndex : 0,
    }));
  }, [candidates, close, editor]);

  const pick = useCallback(
    (candidate: MentionCandidate) => {
      const current = menuRef.current;
      if (!current) return;
      editor
        .chain()
        .focus()
        .insertContentAt(
          { from: current.from, to: current.to },
          [
            { type: MENTION_NODE_NAME, attrs: { id: candidate.id, label: candidate.mentionName ?? candidate.name } },
            { type: "text", text: " " },
          ],
        )
        .run();
      close();
    },
    [close, editor],
  );

  useEffect(() => {
    const handleTransaction = () => syncMenu();
    let blurTimer: number | undefined;
    const handleBlur = () => { blurTimer = window.setTimeout(close, 120); };
    const handleFocus = () => {
      window.clearTimeout(blurTimer);
      syncMenu();
    };
    const handleScroll = () => {
      if (menuRef.current) syncMenu();
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      const current = menuRef.current;
      if (!current || !(event.target instanceof Node) || !editor.view.dom.contains(event.target)) return;
      // 한글 조합 중 Enter·화살표는 입력기 몫이다(BlockCommandMenu와 같은 이유).
      if (event.isComposing) {
        if (event.key === "Escape") event.stopPropagation();
        return;
      }
      const available = shownRef.current;
      if (event.key === "Escape") {
        event.preventDefault();
        event.stopPropagation();
        dismissedRef.current = current;
        close();
        return;
      }
      if (available.length === 0) return;
      if (event.key === "ArrowDown" || event.key === "ArrowUp") {
        event.preventDefault();
        event.stopPropagation();
        const delta = event.key === "ArrowDown" ? 1 : -1;
        setMenu((value) => (value ? { ...value, activeIndex: (value.activeIndex + delta + available.length) % available.length } : null));
        return;
      }
      if (event.key === "Enter" || event.key === "Tab") {
        event.preventDefault();
        event.stopPropagation();
        const candidate = available[Math.min(current.activeIndex, available.length - 1)];
        if (candidate) pick(candidate);
      }
    };

    editor.on("transaction", handleTransaction);
    editor.on("blur", handleBlur);
    editor.on("focus", handleFocus);
    // eslint-disable-next-line react-hooks/set-state-in-effect -- 이후 갱신은 위 편집기 이벤트 콜백이 맡는 외부 구독의 초기 동기화다.
    syncMenu();
    // 창 capture: 바깥 대화상자의 Esc·편집기 자체 Enter보다 먼저 받는다.
    window.addEventListener("keydown", handleKeyDown, true);
    window.addEventListener("scroll", handleScroll, true);
    window.addEventListener("resize", handleScroll);
    window.visualViewport?.addEventListener("resize", handleScroll);
    window.visualViewport?.addEventListener("scroll", handleScroll);
    return () => {
      editor.off("transaction", handleTransaction);
      editor.off("blur", handleBlur);
      editor.off("focus", handleFocus);
      window.clearTimeout(blurTimer);
      window.removeEventListener("keydown", handleKeyDown, true);
      window.removeEventListener("scroll", handleScroll, true);
      window.removeEventListener("resize", handleScroll);
      window.visualViewport?.removeEventListener("resize", handleScroll);
      window.visualViewport?.removeEventListener("scroll", handleScroll);
    };
  }, [close, editor, pick, syncMenu]);

  useEffect(() => {
    if (!menu) return;
    const input = editor.view.dom;
    const previousControls = input.getAttribute("aria-controls");
    const previousActive = input.getAttribute("aria-activedescendant");
    input.setAttribute("aria-controls", menuId);
    if (shown[menu.activeIndex]) input.setAttribute("aria-activedescendant", `${menuId}-${menu.activeIndex}`);
    return () => {
      if (previousControls === null) input.removeAttribute("aria-controls");
      else input.setAttribute("aria-controls", previousControls);
      if (previousActive === null) input.removeAttribute("aria-activedescendant");
      else input.setAttribute("aria-activedescendant", previousActive);
    };
  }, [editor, menu, menuId, shown]);

  if (!menu || shown.length === 0 || typeof document === "undefined") return null;
  const portalOwner = editor.view.dom.closest<HTMLElement>('[role="dialog"]');
  return createPortal(
    <MentionCandidateList
      id={menuId}
      candidates={shown}
      activeIndex={Math.min(menu.activeIndex, shown.length - 1)}
      onPick={pick}
      onHover={(index) => setMenu((value) => (value ? { ...value, activeIndex: index } : null))}
      style={{ position: portalOwner ? "absolute" : "fixed", left: menu.left, top: menu.top }}
    />,
    portalOwner ?? document.body,
  );
}
