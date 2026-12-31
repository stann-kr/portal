"use client";

import { createContext, useContext, useId, useLayoutEffect, useRef, useState, useSyncExternalStore, type ReactNode, type RefObject } from "react";
import { createPortal } from "react-dom";
import { ChevronDown, SlidersHorizontal, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { isEscapeForOpenLayer } from "@/components/ui/escape-layer";
import style from "./guide-stage.module.css";

const phone = "(width < 640px), (height < 500px) and (any-pointer: coarse)";
function subscribe(change: () => void) {
  const query = window.matchMedia(phone);
  query.addEventListener("change", change);
  return () => query.removeEventListener("change", change);
}

type Mode = "inline" | "open" | "closed";
type Panel = "settings" | "left" | "right" | null;
const Stage = createContext<Mode>("inline");
const Message = createContext<{ target: HTMLElement | null; notice: ReactNode }>({ target: null, notice: null });
const Panels = createContext<{ panel: Panel; show: (panel: Panel) => void }>({ panel: null, show: () => {} });
export const useGuideStage = () => useContext(Stage);
export const useStagePanel = () => useContext(Panels);

export function StageMessage({ children, action }: { children: ReactNode; action?: ReactNode }) {
  const { target, notice } = useContext(Message);
  return target ? createPortal(<>{notice ? <span role="status">{notice}</span> : children}{action}</>, target) : null;
}

/** 한 주소 안에서만 무대 기록을 소비한다. 탭·Next가 쓰는 history.state와 실제 이탈은 그대로 둔다. */
export function useStageNavigation(trigger: RefObject<HTMLButtonElement | null>) {
  const mobile = useSyncExternalStore(subscribe, () => window.matchMedia(phone).matches, () => false);
  const id = useId();
  const [open, setOpen] = useState(false);
  const [panel, show] = useState<Panel>(null);
  const pending = useRef<(() => void) | null>(null);
  const mode: Mode = mobile ? (open ? "open" : "closed") : "inline";
  const enter = () => {
    if (open || !mobile) return;
    if (history.state?.guideStage !== id) history.pushState({ ...history.state, guideStage: id }, "");
    pending.current = () => trigger.current?.focus({ preventScroll: true });
    setOpen(true);
  };
  const leave = (after?: () => void) => {
    if (!open) { after?.(); return; }
    if (after) pending.current = after;
    if (history.state?.guideStage === id) history.back();
    else { show(null); setOpen(false); }
  };

  useLayoutEffect(() => {
    if (!open) {
      const after = pending.current;
      pending.current = null;
      after?.();
      return;
    }
    if (!mobile && history.state?.guideStage === id) history.back();
    const url = location.href;
    const pop = (event: PopStateEvent) => {
      if (!event.isTrusted || location.href !== url || event.state?.guideStage === id) return;
      event.stopImmediatePropagation();
      show(null);
      setOpen(false);
    };
    // Navigation API의 traverse가 popstate보다 먼저 탭 이탈 검사를 시작한다.
    const navigation = (window as Window & { navigation?: EventTarget }).navigation;
    const traverse = (event: Event) => {
      const move = event as Event & { navigationType: string; destination: { url: string; sameDocument: boolean } };
      if (move.navigationType === "traverse" && move.destination.sameDocument && move.destination.url === url &&
          history.state?.guideStage === id) event.stopImmediatePropagation();
    };
    navigation?.addEventListener("navigate", traverse, true);
    window.addEventListener("popstate", pop, true);
    return () => {
      navigation?.removeEventListener("navigate", traverse, true);
      window.removeEventListener("popstate", pop, true);
    };
  }, [open, mobile, id]);
  return { mode, enter, leave, panel, show };
}

// 브라우저 주소창까지 Tab이 빠져나가지 않도록 현재 모달의 첫 입력과 마지막 입력을 잇는다.
function cycleFocus(event: React.KeyboardEvent) {
  if (event.key !== "Tab" || event.defaultPrevented || !(event.target instanceof HTMLElement)) return;
  const layer = event.target.closest("dialog:modal");
  if (!layer) return;
  const controls = [...layer.querySelectorAll<HTMLElement>("button,input,select,textarea,a[href],[tabindex]")]
    .filter(node => node.tabIndex >= 0 && !node.matches(":disabled") && node.getClientRects().length && getComputedStyle(node).visibility === "visible");
  const edge = event.shiftKey ? controls[0] : controls.at(-1);
  if (edge !== event.target) return;
  event.preventDefault();
  (event.shiftKey ? controls.at(-1) : controls[0])?.focus();
}

type Navigation = ReturnType<typeof useStageNavigation>;

export function GuideStage({ stage, title, progress, notice, fallback, settings, children }: {
  stage: Navigation; title: string; progress: string; notice: ReactNode; fallback?: string;
  settings: boolean; children: ReactNode;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [message, setMessage] = useState<HTMLDivElement | null>(null);
  const { mode, panel, show } = stage;
  const active = mode === "open";
  // 모달의 top layer 안팎에서 같은 트리를 유지한다. 닫을 때 재생기와 디코딩한 곡도 남는다.
  useLayoutEffect(() => {
    const element = dialog.current;
    if (!element || !active) return;
    element.showModal();
    return () => element.close();
  }, [active]);
  return <dialog ref={dialog} className={mode === "inline" ? style.inline : style.modal}
    aria-label={active ? title : undefined} role={mode === "inline" ? "presentation" : undefined}
    onCancel={event => {
      event.preventDefault();
      if (event.target === event.currentTarget) stage.leave();
    }}
    onKeyDown={event => {
      if (!active) return;
      cycleFocus(event);
      if (event.key === "Escape" && !event.defaultPrevented && isEscapeForOpenLayer(event.nativeEvent, dialog.current)) event.preventDefault();
    }}>
    <section aria-label={title} data-stage={mode} className={style.stage}
      onContextMenu={event => { if (active && event.target instanceof Element && event.target.closest("button,input[type=range]")) event.preventDefault(); }}>
      {active && <>
        <div className={style.bar}>
          <Button type="button" variant="ghost" size="touch" aria-label="실습 닫기" onClick={() => stage.leave()}><X aria-hidden="true" className="size-5" /></Button>
          <h3 className="min-w-0 flex-1 truncate text-ui font-semibold">{title}</h3>
          {progress && !settings && <Button type="button" variant="ghost" aria-haspopup="dialog" onClick={() => show("settings")}>
            {progress}<ChevronDown className="size-4" aria-hidden="true" />
          </Button>}
          {settings && <Button type="button" variant="ghost" aria-haspopup="dialog" aria-label={progress + " · 실습 설정"} onClick={() => show("settings")}>
            {progress}<SlidersHorizontal className="ml-2 size-4" aria-hidden="true" />설정
          </Button>}
        </div>
        <div className={style.line}>
          <div ref={setMessage} className={style.message} />
          <span role="status" className={style.fallback}>{notice || fallback}</span>
        </div>
      </>}
      <Stage.Provider value={mode}>
        <Message.Provider value={{ target: message, notice }}>
          <Panels.Provider value={{ panel, show }}>
            <div data-stage-body="" className={style.body}>{children}</div>
          </Panels.Provider>
        </Message.Provider>
      </Stage.Provider>
    </section>
  </dialog>;
}

/** 일반 화면에서는 자리에 그대로 두고 무대에서만 한 겹의 시트로 연다. */
export function StageSheet({ name, title, children }: { name: NonNullable<Panel>; title: string; children: ReactNode }) {
  const mode = useGuideStage();
  const { panel, show } = useStagePanel();
  const dialog = useRef<HTMLDialogElement>(null);
  const active = mode === "open" && panel === name;
  useLayoutEffect(() => {
    const element = dialog.current;
    if (!element || !active) return;
    element.showModal();
    element.querySelector<HTMLElement>("[data-guide=true]")?.focus();
    return () => element.close();
  }, [active]);
  if (mode === "inline") return children;
  return <dialog ref={dialog} className={style.sheet} aria-label={title}
    onCancel={event => { event.preventDefault(); show(null); }}
    onClick={event => { if (event.target === event.currentTarget) show(null); }}>
    <div>
      <div className={style.bar}>
        <b className="flex-1 px-2">{title}</b>
        <Button type="button" size="touch" variant="ghost" aria-label={title + " 닫기"} onClick={() => show(null)}>
          <X className="size-5" aria-hidden="true" />
        </Button>
      </div>
      <div className={style.sheetBody}>{children}</div>
    </div>
  </dialog>;
}
