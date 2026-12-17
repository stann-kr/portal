"use client";

import * as Dialog from "@radix-ui/react-dialog";
import { createPortal } from "react-dom";
import { Layers, X } from "lucide-react";
import { useEffect, useRef, useState, type KeyboardEvent } from "react";
import { KEY_GHOST_CLASS, PRESS_ROW_CLASS } from "@/components/ui/plate";
import { cn } from "@/lib/utils";

export type WorkTabLabel = { id: string; title: string };

export function WorkTabBar({ tabs, active, select, close, notice, id, mobileSlot }: {
  tabs: readonly WorkTabLabel[];
  active: string | null;
  select: (id: string, keyboard: boolean) => void;
  close: (id: string) => void;
  notice: string | null;
  id: string;
  mobileSlot?: HTMLDivElement | null;
}) {
  const [open, setOpen] = useState(false);
  const nav = useRef<HTMLElement>(null);
  useEffect(() => {
    nav.current?.querySelector('[aria-current="page"]')?.scrollIntoView({ block: "nearest", inline: "nearest" });
  }, [active]);
  const onKeys = (event: KeyboardEvent<HTMLElement>) => {
    if (event.nativeEvent.isComposing || !(event.target instanceof HTMLElement)) return;
    const buttons = [...event.currentTarget.querySelectorAll<HTMLButtonElement>("[data-work-select]")];
    const index = buttons.indexOf(event.target as HTMLButtonElement);
    if (index < 0) return;
    if (event.key === "Delete") {
      event.preventDefault();
      close(tabs[index]!.id);
      return;
    }
    const next = ({ ArrowLeft: index - 1, ArrowRight: index + 1, Home: 0, End: buttons.length - 1 })[event.key];
    if (next === undefined) return;
    event.preventDefault();
    buttons[(next + buttons.length) % buttons.length]?.focus();
  };

  const items = (mobile: boolean) => tabs.map((tab) => (
    <div key={tab.id} className={cn("work-tab-key", tab.id === active && "bg-background")}>
      <button
        type="button" data-work-select={tab.id} aria-current={tab.id === active ? "page" : undefined}
        aria-controls={`${id}-${tab.id}`} title={tab.title}
        className={cn(PRESS_ROW_CLASS, "min-h-11 min-w-0 flex-1 truncate px-3 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring", tab.id === active && "font-semibold")}
        onClick={(event) => { if (mobile) setOpen(false); select(tab.id, event.detail === 0); }}
      >
        {tab.title}
      </button>
      <button type="button" aria-label={`${tab.title} 탭 닫기`}
        className={cn(KEY_GHOST_CLASS, "grid min-h-11 w-11 shrink-0 place-items-center focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring")}
        onClick={() => { if (mobile) setOpen(false); close(tab.id); }}>
        <X className="size-4" aria-hidden="true" />
      </button>
    </div>
  ));
  if (!tabs.length && !notice) return null;
  const mobile = (
    <div className="work-tabs-mobile">
      <Dialog.Root open={open} onOpenChange={setOpen}>
        <Dialog.Trigger data-work-mobile-trigger="" className={cn(KEY_GHOST_CLASS, "flex min-h-11 items-center gap-1 px-1.5 text-ui")}>
          <Layers className="size-4 shrink-0" aria-hidden="true" />
          작업 {tabs.length}개
        </Dialog.Trigger>
        <Dialog.Portal>
          <Dialog.Overlay className="fixed inset-0 z-40 bg-scrim" />
          <Dialog.Content aria-describedby={undefined}
            className="fixed inset-x-0 bottom-0 z-50 max-h-[75dvh] overflow-auto bg-sidebar p-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
            <div className="flex items-center justify-between">
              <Dialog.Title className="px-3 font-semibold">열린 작업</Dialog.Title>
              <Dialog.Close aria-label="작업 목록 닫기" className={cn(KEY_GHOST_CLASS, "grid size-11 place-items-center")}>
                <X className="size-5" aria-hidden="true" />
              </Dialog.Close>
            </div>
            <nav aria-label="열린 작업 선택" onKeyDown={onKeys}>{items(true)}</nav>
          </Dialog.Content>
        </Dialog.Portal>
      </Dialog.Root>
    </div>
  );
  return (
    <>
      {tabs.length ? (
        <>
          <nav ref={nav} aria-label="열린 작업" onKeyDown={onKeys} className="work-tabs-desktop bg-sidebar">
            {items(false)}
          </nav>
          {mobileSlot ? createPortal(mobile, mobileSlot) : mobile}
        </>
      ) : null}
      {notice ? <p role="status" className="bg-panel px-4 py-2 text-ui">{notice}</p> : null}
    </>
  );
}
