"use client";

import { useEffect, useState, type ComponentProps } from "react";
import type { Editor } from "@tiptap/react";
import { BubbleMenu } from "@tiptap/react/menus";
import { Check, Copy, ExternalLink, Pencil, Unlink } from "lucide-react";
import Link from "@/components/ui/app-link";
import { shareOrCopyLink } from "@/components/ui/CopyLinkButton";
import { cn } from "@/lib/utils";
import { BUBBLE_BUTTON_CLASS, BubbleButton } from "./BubbleButton";
import { resolveEditorLink } from "./editor-link";

const OPEN_CLASS = cn(BUBBLE_BUTTON_CLASS, "w-auto min-w-0 gap-1.5 px-2 touch:h-11");
const ICON_CLASS = "touch:size-11";

type MenuProps = ComponentProps<typeof BubbleMenu>;
const MENU_OPTIONS: MenuProps["options"] = { placement: "bottom-start", offset: 8 };
/** 글자를 고르면 서식 메뉴가 뜨므로 커서만 링크 안에 있을 때 보인다. */
const showsLinkMenu: NonNullable<MenuProps["shouldShow"]> = ({ editor, element, view, state }) =>
  editor.isEditable && state.selection.empty && editor.isActive("link") &&
  (view.hasFocus() || element.contains(document.activeElement));

/**
 * 편집 중인 본문의 링크를 누르면(커서가 링크 안에 있으면) 뜨는 열기·복사·수정·제거.
 * 포탈 안 주소는 쓰던 글을 바꾸지 않도록 새 작업 탭으로 연다.
 * 편집 화면에서는 링크 클릭이 커서를 옮기는 데 쓰여 주소가 열리지 않는다.
 */
export function EditorLinkMenu({ editor, href, onEdit }: { editor: Editor; href: unknown; onEdit: () => void }) {
  const target = typeof window === "undefined" ? null : resolveEditorLink(href, window.location.origin);
  const [copied, setCopied] = useState<{ href: string; ok: boolean } | null>(null);
  useEffect(() => {
    if (!copied) return;
    const timer = window.setTimeout(() => setCopied(null), 2_000);
    return () => window.clearTimeout(timer);
  }, [copied]);
  const copyState = copied && copied.href === target?.href ? copied : null;
  const copyLabel = copyState ? copyState.ok ? "주소를 복사했습니다" : "주소를 복사하지 못했습니다" : "주소 복사";

  const open = target ? (
    <>
      <ExternalLink className="size-3.5 shrink-0" strokeWidth={1.8} aria-hidden="true" />
      <span className="shrink-0 font-medium">열기</span>
      <span className="max-w-40 truncate opacity-70">{target.label}</span>
    </>
  ) : null;

  return (
    <BubbleMenu
      editor={editor}
      pluginKey="editor-link-menu"
      updateDelay={80}
      options={MENU_OPTIONS}
      shouldShow={showsLinkMenu}
      role="group"
      aria-label="링크"
      className="flex items-center gap-0.5 rounded-touch bg-primary p-1 shadow-floating"
    >
      {target ? target.path ? (
        <Link href={target.path} prefetch={false} data-work-new="" title={target.href} className={OPEN_CLASS}>{open}</Link>
      ) : (
        <a href={target.href} target="_blank" rel="noopener noreferrer" title={target.href} className={OPEN_CLASS}>{open}</a>
      ) : null}
      {target ? (
        <BubbleButton
          label={copyLabel}
          className={ICON_CLASS}
          onClick={() => void shareOrCopyLink(target.href, { navigator: window.navigator, preferShare: false })
            .then((result) => setCopied({ href: target.href, ok: result === "copied" }))}
        >
          {copyState?.ok ? <Check className="size-3.5" strokeWidth={1.8} aria-hidden="true" />
            : <Copy className="size-3.5" strokeWidth={1.8} aria-hidden="true" />}
        </BubbleButton>
      ) : null}
      <BubbleButton
        label="링크 수정"
        className={ICON_CLASS}
        onClick={() => {
          // 링크 전체를 골라야 주소만 바뀐다. 커서만 있으면 삽입 패널이 새 글자를 넣는다.
          editor.chain().focus().extendMarkRange("link").run();
          onEdit();
        }}
      >
        <Pencil className="size-3.5" strokeWidth={1.8} aria-hidden="true" />
      </BubbleButton>
      <BubbleButton label="링크 제거" className={ICON_CLASS} onClick={() => editor.chain().focus().unsetLink().run()}>
        <Unlink className="size-3.5" strokeWidth={1.8} aria-hidden="true" />
      </BubbleButton>
      <span role="status" className="sr-only">{copyState ? copyLabel : ""}</span>
    </BubbleMenu>
  );
}
