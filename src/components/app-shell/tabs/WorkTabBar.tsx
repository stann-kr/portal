"use client";

import { useCommunityMember } from "@/components/app-shell/CommunityMember";
import * as Dialog from "@radix-ui/react-dialog";
import * as Menu from "@radix-ui/react-dropdown-menu";
import { createPortal } from "react-dom";
import { BookOpen, ChevronLeft, ChevronRight, FileText, Layers, MessageCircle, MoreHorizontal, PanelLeft, PanelRight, Pin, Plus, X } from "lucide-react";
import { useCallback, useEffect, useId, useLayoutEffect, useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import { KEY_GHOST_CLASS, MENU_ITEM_HIGHLIGHT_CLASS, PRESS_ROW_CLASS } from "@/components/ui/plate";
import { cn } from "@/lib/utils";
import { visibleNavItems, type AppRole } from "../navigation";
import { WorkTabDrag } from "./WorkTabDrag";
import { workResource, type TabKey, type TabId, type WorkDropDestination, type WorkDropZone, type WorkPair } from "./tab-state";

export type WorkTabLabel = { id: string; href?: string; title: string; resource: string; pinned?: boolean; parked?: boolean; history?: { hrefs: string[]; index: number } };
const ADMIN_LAUNCHERS = [
  { title: "가이드", href: "/dashboard/guide" },
  { title: "커뮤니티", href: "/community" },
  { title: "설문", href: "/community/surveys" },
  { title: "1:1 질문", href: "/dashboard/qna" },
  { title: "새 노트", href: "/dashboard/admin/notes/new" },
  { title: "새 게시물", href: "/community/new" },
  { title: "메모", href: "/dashboard/admin/memos" },
  { title: "전체 노트", href: "/dashboard/admin/notes" },
  { title: "업무함", href: "/dashboard/admin" },
  { title: "학생", href: "/dashboard/admin?section=students" },
  { title: "수강 종료 학생", href: "/dashboard/admin/students/archived" },
  { title: "과제", href: "/dashboard/admin/assignments" },
  { title: "디깅", href: "/dashboard/admin/digging" },
  { title: "일정", href: "/dashboard/admin?section=schedule" },
  { title: "운영 도구", href: "/dashboard/admin/operations" },
  { title: "초안", href: "/dashboard/drafts" },
];
// 학생 메뉴와 같은 이름·주소를 쓴다. 관리자 화면 이름은 학생 목록에 없다.
const studentLaunchers = (guideHidden: boolean, member: boolean) => [
  ...visibleNavItems("student", { guideHidden, member }).map(({ label, href }) => ({ title: label, href })),
  { title: "설문", href: "/community/surveys" },
  { title: "새 노트", href: "/dashboard/student/notes/new" },
  { title: "새 질문", href: "/dashboard/qna/new" },
  { title: "새 게시물", href: "/community/new" },
];
const iconKey = cn(KEY_GHOST_CLASS, "grid size-11 shrink-0 place-items-center focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring");
const menuItem = cn(MENU_ITEM_HIGHLIGHT_CLASS, "flex min-h-11 cursor-default items-center px-3 text-ui outline-none data-[disabled]:pointer-events-none data-[disabled]:opacity-50");

/** Access to workspace actions from the existing sidebar menu when the strip is hidden. */
export type WorkMenuActions = {
  communityHref?: string;
  /** 작업 막대가 보이면 계정 메뉴에는 같은 조작을 두지 않는다. */
  barShown: boolean;
  /** 지금 폭에서 두 칸으로 볼 수 있다. */
  canSplit: boolean;
  open: () => void;
  /** 폭이 넓으면 "옆에 열 작업", 아니면 "새 작업 탭" 선택기를 연다. */
  beside: () => void;
  /** 이 주소를 폭이 넓으면 옆 칸에, 아니면 새 작업 탭에 연다. */
  launch: (href: string) => void;
  single?: { title: string; pinned: boolean; pin: () => void; close: () => void };
};

export function WorkTabBar({ role = "admin", guideHidden = false, currentResource, showBar, onWorkMenu, tabs, active, select, close, id, mobileSlot, pair, canSplit, splitEnabled, documentsEnabled, memosEnabled, adminEnabled, beside, dropTab, canDropTab, dropReason, swap, stopSplit, pin, move, travel, open, recent, onFoldForSplit, keepRecent, onToggleRecent }: {
  role?: AppRole;
  guideHidden?: boolean;
  /** 탭으로 등록하지 않은 지금 화면(탭 없는 첫 화면). 자기 옆에 자신을 열지 않는다. */
  currentResource?: TabKey | null;
  showBar: boolean;
  onWorkMenu?: (actions: WorkMenuActions | null) => void;
  tabs: readonly WorkTabLabel[];
  active: string | null;
  select: (id: string, keyboard: boolean) => void;
  close: (id: string, unpin?: boolean) => void;
  id: string;
  mobileSlot?: HTMLDivElement | null;
  pair: WorkPair | null;
  canSplit: boolean;
  splitEnabled: boolean;
  documentsEnabled?: boolean;
  memosEnabled?: boolean;
  adminEnabled?: boolean;
  beside: (id: string) => void;
  dropTab: (id: TabId, destination: WorkDropDestination) => void;
  canDropTab: (id: TabId, destination: WorkDropDestination) => boolean;
  dropReason: (id: TabId, zone: WorkDropZone) => string;
  swap: () => void;
  stopSplit: () => void;
  pin: (id: string) => void;
  move: (id: string, target: string) => void;
  travel: (direction: -1 | 1) => void;
  open: (href: string, beside: boolean) => void;
  recent: readonly { href: string; title: string }[];
  onFoldForSplit?: () => void;
  keepRecent?: boolean;
  onToggleRecent?: () => void;
}) {
  const [listOpen, setListOpen] = useState(false);
  const [picker, setPicker] = useState<"new" | "beside" | null>(null);
  const [query, setQuery] = useState("");
  const nav = useRef<HTMLElement>(null);
  const pickerTrigger = useRef<HTMLElement | null>(null);
  const composing = useRef(false);
  const pendingChoice = useRef<(() => void) | null>(null);
  const selected = tabs.find((tab) => tab.id === active);
  const history = selected?.history;
  const communityHref = selected?.resource === "community" ? selected.href : undefined;
  useEffect(() => {
    nav.current?.querySelector('[aria-current="page"]')?.scrollIntoView({ block: "nearest", inline: "nearest" });
  }, [active, showBar]);
  useEffect(() => {
    const close = () => { setPicker(null); setListOpen(false); };
    window.addEventListener("portal:work-launch", close);
    return () => window.removeEventListener("portal:work-launch", close);
  }, []);
  const showPicker = useCallback((mode: "new" | "beside", trigger?: HTMLElement) => {
    pickerTrigger.current = trigger ?? (document.activeElement instanceof HTMLElement ? document.activeElement : null);
    setListOpen(false);
    setQuery("");
    setPicker(mode);
  }, []);
  const menuHandlers = useRef({ pin, close, open });
  useLayoutEffect(() => { menuHandlers.current = { pin, close, open }; }, [pin, close, open]);
  const splitReady = splitEnabled && canSplit;
  const singleId = tabs.length === 1 ? tabs[0]?.id : undefined;
  const singleTitle = tabs.length === 1 ? tabs[0]?.title : undefined;
  const singlePinned = tabs.length === 1 && Boolean(tabs[0]?.pinned);
  useLayoutEffect(() => {
    if (!onWorkMenu) return;
    const choose = (mode: "new" | "beside") => {
      const trigger = document.activeElement instanceof HTMLElement ? document.activeElement : undefined;
      window.dispatchEvent(new Event("portal:work-launch"));
      showPicker(mode, trigger);
    };
    onWorkMenu({
      communityHref,
      barShown: showBar,
      canSplit: splitReady,
      open: () => choose("new"),
      beside: () => choose(splitReady ? "beside" : "new"),
      launch: (href) => {
        window.dispatchEvent(new Event("portal:work-launch"));
        menuHandlers.current.open(href, splitReady);
      },
      single: singleId && singleTitle ? {
        title: singleTitle, pinned: singlePinned,
        pin: () => menuHandlers.current.pin(singleId),
        close: () => menuHandlers.current.close(singleId, singlePinned),
      } : undefined,
    });
    return () => onWorkMenu(null);
  }, [onWorkMenu, communityHref, showBar, showPicker, singleId, singlePinned, singleTitle, splitReady]);
  if (!showBar && listOpen) setListOpen(false);
  const choose = (run: () => void) => {
    const finish = () => { setPicker(null); run(); };
    if (composing.current) pendingChoice.current = finish;
    else finish();
  };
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
  const items = (mobile: boolean) => tabs.map((tab, index) => {
    const peer = (offset: number) => {
      const item = tabs[index + offset];
      return item && Boolean(item.pinned) === Boolean(tab.pinned) ? item.id : null;
    };
    const left = peer(-1);
    const right = peer(1);
    const position = pair?.[0] === tab.id ? "왼쪽" : pair?.[1] === tab.id ? "오른쪽" : null;
    const Icon = tab.resource === "guide" ? BookOpen : tab.resource === "qna" || tab.resource.startsWith("thread:") ? MessageCircle : FileText;
    return (
      <div key={tab.id} className={cn("work-tab-key", tab.id === active ? "bg-background" : position && canSplit && "bg-panel")}
        data-work-tab-item={!mobile ? tab.id : undefined}>
        <button type="button" data-work-select={tab.id}
          data-work-drag-owner={!mobile ? id : undefined} data-work-drag-tab={!mobile ? tab.id : undefined}
          data-work-drag-origin={!mobile ? "bar" : undefined} aria-current={tab.id === active ? "page" : undefined}
          aria-label={tab.parked ? `${tab.title} 다시 불러오기` : undefined}
          aria-controls={`${id}-${tab.id}`} title={tab.title}
          className={cn(PRESS_ROW_CLASS, "min-h-11 min-w-0 flex-1 px-2 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring", tab.id === active && "font-semibold")}
          onClick={(event) => { if (mobile) setListOpen(false); else if (event.detail !== 0) event.currentTarget.focus({ preventScroll: true }); select(tab.id, event.detail === 0); }}>
          {tab.pinned ? <><Pin className="size-3.5 shrink-0" aria-hidden="true" /><span className="sr-only">고정됨</span></> : <Icon className="size-3.5 shrink-0" aria-hidden="true" />}
          <span className="truncate">{tab.title}</span>
          {tab.parked ? <span className="size-1.5 shrink-0 rounded-full bg-secondary-foreground/60" title="아직 열지 않음" aria-hidden="true" /> : null}
          {position && canSplit ? <span className="shrink-0 text-secondary-foreground" title={`${position} 칸`}>
            {position === "왼쪽" ? <PanelLeft className="size-3.5" aria-hidden="true" /> : <PanelRight className="size-3.5" aria-hidden="true" />}
            <span className="sr-only">{position} 칸</span>
          </span> : null}
        </button>
        <Menu.Root modal={false}>
          <Menu.Trigger type="button" aria-label={`${tab.title} 작업 메뉴`} className={cn(iconKey, "work-tab-menu-key")}>
            <MoreHorizontal className="size-4" aria-hidden="true" />
          </Menu.Trigger>
          <Menu.Portal>
            <Menu.Content className="portal-menu z-50 min-w-44 bg-surface-elevated p-1 shadow-floating" align="end" sideOffset={4}>
              {splitEnabled && (canSplit || tab.id !== active) ? <Menu.Item className={menuItem} onSelect={() => {
                if (tab.id === active) showPicker("beside");
                else { if (mobile) setListOpen(false); beside(tab.id); }
              }}>{canSplit ? "옆에 열기" : "이 작업으로 전환"}</Menu.Item> : null}
              {splitEnabled && position ? <>
                <Menu.Item className={menuItem} onSelect={swap}>칸 위치 바꾸기</Menu.Item>
                <Menu.Item className={menuItem} onSelect={stopSplit}>한 화면으로</Menu.Item>
              </> : null}
              <Menu.Item className={menuItem} onSelect={() => pin(tab.id)}>{tab.pinned ? "고정 해제" : "고정"}</Menu.Item>
              {tab.pinned ? <Menu.Item className={menuItem} onSelect={() => { if (mobile) setListOpen(false); close(tab.id, true); }}>고정 해제 후 닫기</Menu.Item> : null}
              <Menu.Item className={menuItem} disabled={!left} onSelect={() => { if (left) move(tab.id, left); }}>왼쪽으로 이동</Menu.Item>
              <Menu.Item className={menuItem} disabled={!right} onSelect={() => { if (right) move(tab.id, right); }}>오른쪽으로 이동</Menu.Item>
              {tab.id === active ? <>
                <Menu.Item className={menuItem} disabled={!history?.index} onSelect={() => { setListOpen(false); travel(-1); }}>탭 안 뒤로</Menu.Item>
                <Menu.Item className={menuItem} disabled={!history || history.index + 1 >= history.hrefs.length} onSelect={() => { setListOpen(false); travel(1); }}>탭 안 앞으로</Menu.Item>
              </> : null}
            </Menu.Content>
          </Menu.Portal>
        </Menu.Root>
        {!tab.pinned ? <button type="button" aria-label={`${tab.title} 탭 닫기`} className={cn(iconKey, "work-tab-close-key")}
          onClick={() => { if (mobile) setListOpen(false); close(tab.id); }}>
          <X className="size-4" aria-hidden="true" />
        </button> : null}
      </div>
    );
  });
  const newKey = <button type="button" aria-label="새 작업 탭" className={iconKey} onClick={(event) => showPicker("new", event.currentTarget)}>
    <Plus className="size-5" aria-hidden="true" />
  </button>;
  const mobile = (
    <div className="work-tabs-mobile">
      <Dialog.Root open={listOpen} onOpenChange={setListOpen}>
        <Dialog.Trigger data-work-mobile-trigger="" className={cn(KEY_GHOST_CLASS, "flex min-h-11 items-center gap-1 px-1.5 text-ui")}>
          <Layers className="size-4 shrink-0" aria-hidden="true" />
          작업 {tabs.length}개
        </Dialog.Trigger>
        <Dialog.Portal>
          <Dialog.Overlay className="fixed inset-0 z-40 bg-scrim" />
          <Dialog.Content aria-describedby={undefined} className="fixed inset-x-0 bottom-0 z-50 max-h-[75dvh] overflow-auto bg-sidebar p-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
            <div className="flex items-center justify-between">
              <Dialog.Title className="mr-auto px-3 font-semibold">열린 작업</Dialog.Title>
              {newKey}
              <Dialog.Close aria-label="작업 목록 닫기" className={iconKey}><X className="size-5" aria-hidden="true" /></Dialog.Close>
            </div>
            <nav aria-label="열린 작업 선택" onKeyDown={onKeys}>{items(true)}</nav>
          </Dialog.Content>
        </Dialog.Portal>
      </Dialog.Root>
    </div>
  );
  const matches = (title: string) => title.toLocaleLowerCase().includes(query.trim().toLocaleLowerCase());
  const choices = tabs.filter((tab) => matches(tab.title) && (picker !== "beside" || tab.id !== active));
  const member = useCommunityMember();
  const shortcuts = (role === "student" ? studentLaunchers(guideHidden, member) : ADMIN_LAUNCHERS).filter(({ title, href }) => {
    const resource = workResource(href, { role, member, guideClosed: guideHidden, documents: documentsEnabled, memos: memosEnabled, admin: adminEnabled });
    return resource && !(picker === "beside" && resource === currentResource) && matches(title) && !tabs.some((tab) => tab.resource === resource);
  });
  const closed = picker === "new" ? recent.filter(({ title }) => matches(title)) : [];
  return (
    <>
      {showBar ? <>
      <div className="work-bar bg-sidebar" data-work-tab-bar={id}>
        <button type="button" aria-label="탭 안 뒤로" className={iconKey} disabled={!history?.index} onClick={() => travel(-1)}><ChevronLeft className="size-5" aria-hidden="true" /></button>
        <button type="button" aria-label="탭 안 앞으로" className={iconKey} disabled={!history || history.index + 1 >= history.hrefs.length} onClick={() => travel(1)}><ChevronRight className="size-5" aria-hidden="true" /></button>
        <nav ref={nav} aria-label="열린 작업" onKeyDown={onKeys} className="work-tabs-desktop bg-sidebar">{items(false)}</nav>
        {newKey}
        <button type="button" aria-label="전체 작업" className={iconKey} onClick={(event) => showPicker("new", event.currentTarget)}><Layers className="size-4" aria-hidden="true" /></button>
        {splitEnabled && active ? <button type="button" className={cn(KEY_GHOST_CLASS, "work-split-key shrink-0 px-3 text-ui")} onClick={(event) => {
          if (pair) stopSplit();
          else {
            onFoldForSplit?.();
            showPicker(canSplit || onFoldForSplit ? "beside" : "new", event.currentTarget);
          }
        }}>{pair ? "한 화면으로" : canSplit ? "나란히" : onFoldForSplit ? "메뉴 접고 나란히 보기" : "작업 선택"}</button> : null}
      </div>
      <WorkTabDrag owner={id} tabs={tabs} canSplit={splitEnabled && canSplit && active !== null}
        canDrop={canDropTab} dropReason={dropReason} drop={dropTab} move={move} />
      {mobileSlot === undefined ? mobile : mobileSlot ? createPortal(mobile, mobileSlot) : null}
      </> : null}
      <Dialog.Root open={picker !== null} onOpenChange={(visible) => {
        if (!visible) { pendingChoice.current = null; composing.current = false; setPicker(null); }
      }}>
        <Dialog.Portal>
          <Dialog.Overlay className="fixed inset-0 z-40 bg-scrim" />
          <Dialog.Content aria-describedby={undefined} className="work-picker fixed z-50 flex max-h-[75dvh] flex-col gap-2 overflow-auto bg-sidebar p-3 shadow-floating"
            onCloseAutoFocus={(event) => {
              const trigger = pickerTrigger.current;
              const target = trigger?.isConnected && trigger.getClientRects().length ? trigger :
                document.querySelector<HTMLElement>(".work-tab-screen[data-work-active]:not([hidden])") ?? document.getElementById("portal-primary-pane");
              if (target) { event.preventDefault(); target.focus({ preventScroll: true }); }
            }}>
            <div className="flex items-center justify-between">
              <Dialog.Title className="px-2 font-semibold">{picker === "beside" ? "옆에 열 작업" : "새 작업 탭"}</Dialog.Title>
              <Dialog.Close aria-label="작업 선택 닫기" className={iconKey}><X className="size-5" aria-hidden="true" /></Dialog.Close>
            </div>
            <input type="search" aria-label="작업 검색" placeholder="작업 이름 검색" value={query} onChange={(event) => setQuery(event.target.value)}
              onCompositionStart={() => { composing.current = true; }} onCompositionEnd={() => {
                composing.current = false;
                const finish = pendingChoice.current;
                pendingChoice.current = null;
                finish?.();
              }} className="min-h-11 bg-background px-3 text-base placeholder:text-muted-foreground focus-visible:outline-ring" />
            <div className="flex flex-col gap-2">
              {choices.length ? <PickerGroup label="열린 작업">
                {choices.map((tab) => <button type="button" key={tab.id} className={cn(PRESS_ROW_CLASS, "min-h-11 w-full px-3 text-left")} onClick={() => choose(() => {
                  if (picker === "beside") beside(tab.id); else select(tab.id, true);
                })}>{tab.title}</button>)}
              </PickerGroup> : null}
              {shortcuts.length ? <PickerGroup label="새로 열기">
                {shortcuts.map(({ title, href }) => <button type="button" key={href} className={cn(PRESS_ROW_CLASS, "min-h-11 w-full px-3 text-left")}
                  onClick={() => choose(() => open(href, picker === "beside"))}>{title} 열기</button>)}
              </PickerGroup> : null}
              {closed.length ? <PickerGroup label="최근 닫은 작업">
                {closed.map(({ title, href }) => <button type="button" key={href} className={cn(PRESS_ROW_CLASS, "min-h-11 w-full px-3 text-left")}
                  onClick={() => choose(() => open(href, false))}>{title} 다시 열기</button>)}
              </PickerGroup> : null}
              {!choices.length && !shortcuts.length && !closed.length ? <p role="status" className="px-3 py-2 text-ui">선택할 작업이 없습니다.</p> : null}
            </div>
            {picker === "new" && onToggleRecent ? <label className="flex min-h-11 items-center gap-2 bg-panel px-3 text-ui">
              <input type="checkbox" checked={Boolean(keepRecent)} onChange={onToggleRecent} className="size-4 accent-foreground" />
              이 기기에서 이전 작업 다시 열기
            </label> : null}
          </Dialog.Content>
        </Dialog.Portal>
      </Dialog.Root>
    </>
  );
}

/** 작업 선택기 안의 묶음(열린 작업·새로 열기·최근 닫은 작업). 머리글은 목록 이름으로 읽힌다. */
function PickerGroup({ label, children }: { label: string; children: ReactNode }) {
  const labelId = useId();
  return (
    <div role="group" aria-labelledby={labelId}>
      <p id={labelId} className="label-ko px-3 pb-1 text-xs text-muted-foreground">{label}</p>
      {children}
    </div>
  );
}
