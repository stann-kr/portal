"use client";

import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { cn } from "@/lib/utils";
import { workDropZone, type TabId, type WorkDropDestination, type WorkDropZone } from "./tab-state";

type Point = { x: number; y: number };
type Bounds = { left: number; right: number; top: number; bottom: number };
type Target =
  | { kind: "body"; zone: WorkDropZone | null; allowed: WorkDropZone[]; reason?: string; bounds: Bounds }
  | { kind: "bar"; bounds: Bounds }
  | { kind: "order"; id: string; bounds: Bounds };
type Gesture = {
  id: TabId; pointerId: number; source: HTMLElement;
  start: Point; point?: Point; title: string; width: number; dragging: boolean;
};
type Preview = { id: TabId; point: Point; title: string; width: number; target: Target | null };
type DragConfig = {
  owner: string;
  tabs: readonly { id: string; title: string; pinned?: boolean }[];
  canSplit: boolean;
  canDrop: (id: TabId, destination: WorkDropDestination) => boolean;
  dropReason: (id: TabId, zone: WorkDropZone) => string;
  drop: (id: TabId, destination: WorkDropDestination) => void;
  move: (id: string, target: string) => void;
};

const DRAG_DISTANCE = 5;
const ZONES = [
  { zone: "left", label: "왼쪽" },
  { zone: "center", label: "한 화면" },
  { zone: "right", label: "오른쪽" },
] as const;
const contains = (rect: Bounds, { x, y }: Point) =>
  rect.right > rect.left && rect.bottom > rect.top && x >= rect.left && x <= rect.right && y >= rect.top && y <= rect.bottom;

function targetAt(config: DragConfig, gesture: Gesture, point: Point): Target | null {
  const bar = document.querySelector<HTMLElement>(`[data-work-tab-bar="${config.owner}"]`);
  if (!bar) return null;
  const barRect = bar.getBoundingClientRect();
  if (!barRect.width || !barRect.height) return null;
  if (contains(barRect, point)) {
    const strip = bar.querySelector<HTMLElement>(".work-tabs-desktop");
    if (!strip) return null;
    const stripRect = strip.getBoundingClientRect();
    if (!contains(stripRect, point)) return null;
    const items = [...strip.querySelectorAll<HTMLElement>("[data-work-tab-item]")]
      .map((element) => ({ id: element.dataset.workTabItem, bounds: element.getBoundingClientRect() }));
    const item = items.find(({ bounds }) => contains(bounds, point));
    if (item) {
      const target = config.tabs.find((tab) => tab.id === item.id);
      const source = config.tabs.find((tab) => tab.id === gesture.id);
      return target && source && target.id !== source.id && Boolean(target.pinned) === Boolean(source.pinned)
        ? { kind: "order", id: target.id, bounds: item.bounds } : null;
    }
    // The tab strip's free tail is a separate target from the toolbar keys.
    const empty = { left: Math.max(stripRect.left, ...items.map(({ bounds }) => bounds.right)),
      right: stripRect.right, top: stripRect.top, bottom: stripRect.bottom };
    return contains(empty, point) && config.canSplit && config.canDrop(gesture.id, "bar")
      ? { kind: "bar", bounds: empty } : null;
  }
  if (!config.canSplit) return null;
  const body = document.querySelector<HTMLElement>(`[data-work-drop-body="${config.owner}"]`)?.closest<HTMLElement>(".pane-primary");
  if (!body) return null;
  const rect = body.getBoundingClientRect();
  const shell = body.closest<HTMLElement>(".app-content");
  const reservedBottom = shell ? parseFloat(getComputedStyle(shell).paddingBottom) || 0 : 0;
  const shellBottom = shell ? shell.getBoundingClientRect().bottom - reservedBottom : rect.bottom;
  // Short pages leave open space below their content. It is still part of the
  // workspace, except for any space reserved for the mini player.
  const bounds = { left: Math.max(0, rect.left), right: Math.min(window.innerWidth, rect.right),
    top: Math.max(barRect.bottom, rect.top, 0),
    bottom: Math.min(window.innerHeight - reservedBottom, Math.max(rect.bottom, shellBottom)) };
  const zone = workDropZone(bounds, point.x, point.y);
  if (!zone) return null;
  const allowed = ZONES.map(({ zone }) => zone).filter((candidate) => config.canDrop(gesture.id, candidate));
  const activeZone = allowed.includes(zone) ? zone : null;
  return { kind: "body", zone: activeZone, allowed, bounds,
    reason: activeZone ? undefined : config.dropReason(gesture.id, zone) };
}

function frame(bounds: Bounds) {
  return { left: bounds.left, top: bounds.top, width: bounds.right - bounds.left, height: bounds.bottom - bounds.top };
}

/** A pointer gesture is local to the bar. During movement only the floating
 * preview changes; the workspace and its retained document bodies are untouched. */
export function WorkTabDrag(config: DragConfig) {
  const latest = useRef(config);
  const revalidate = useRef<() => void>(() => {});
  useLayoutEffect(() => {
    latest.current = config;
    revalidate.current();
  }, [config]);
  const [preview, setPreview] = useState<Preview | null>(null);
  useEffect(() => {
    let gesture: Gesture | null = null;
    let cancelledPointer: number | null = null;
    let suppressClick = false;
    let suppressFrame: number | null = null;
    const resetClick = () => {
      suppressClick = false;
      if (suppressFrame !== null) window.cancelAnimationFrame(suppressFrame);
      suppressFrame = null;
    };
    const suppressReleaseClick = () => {
      resetClick();
      suppressClick = true;
      suppressFrame = window.requestAnimationFrame(resetClick);
    };
    const clear = () => {
      const current = gesture;
      gesture = null;
      if (current?.dragging) {
        setPreview(null);
        if (current.source.hasPointerCapture?.(current.pointerId)) current.source.releasePointerCapture(current.pointerId);
      }
    };
    // Cancel the gesture while remembering only its eventual release, never
    // arming click suppression for an unrelated click after cancellation.
    const cancel = (waitForRelease: boolean) => {
      if (gesture?.dragging && waitForRelease) cancelledPointer = gesture.pointerId;
      else if (!waitForRelease) cancelledPointer = null;
      resetClick();
      clear();
    };
    const publish = (current: Gesture, point: Point) => {
      current.point = point;
      setPreview({ id: current.id, point, title: current.title, width: current.width,
        target: targetAt(latest.current, current, point) });
    };
    revalidate.current = () => {
      if (!gesture) return;
      if (!gesture.source.isConnected || !latest.current.tabs.some((tab) => tab.id === gesture?.id)) {
        cancel(true);
      } else if (gesture.dragging && gesture.point) publish(gesture, gesture.point);
    };
    const onDown = (event: PointerEvent) => {
      if (gesture) clear();
      cancelledPointer = null;
      resetClick();
      if (event.button !== 0 || !event.isPrimary || !["mouse", "pen"].includes(event.pointerType) || !(event.target instanceof Element)) return;
      const source = event.target.closest<HTMLElement>("[data-work-drag-tab]");
      if (!source || source.dataset.workDragOwner !== latest.current.owner) return;
      const tab = latest.current.tabs.find(({ id }) => id === source.dataset.workDragTab);
      if (!tab || source.dataset.workDragOrigin !== "bar") return;
      // Keep an editor's focus and active IME composition until a click or a
      // completed drop explicitly selects a task.
      event.preventDefault();
      gesture = { id: tab.id as TabId, pointerId: event.pointerId, source,
        title: tab.title, width: source.getBoundingClientRect().width,
        start: { x: event.clientX, y: event.clientY }, dragging: false };
    };
    const outside = (event: PointerEvent) => event.clientX < 0 || event.clientX >= window.innerWidth || event.clientY < 0 || event.clientY >= window.innerHeight;
    const onMove = (event: PointerEvent) => {
      const current = gesture;
      if (!current || current.pointerId !== event.pointerId) return;
      if (outside(event) || !event.buttons || !current.source.isConnected) { cancel(Boolean(event.buttons)); return; }
      const point = { x: event.clientX, y: event.clientY };
      if (!current.dragging) {
        if (Math.hypot(point.x - current.start.x, point.y - current.start.y) < DRAG_DISTANCE) return;
        current.dragging = true;
        try { current.source.setPointerCapture?.(event.pointerId); } catch { /* Synthetic pointer or released device. */ }
      }
      event.preventDefault();
      publish(current, point);
    };
    const onUp = (event: PointerEvent) => {
      if (cancelledPointer === event.pointerId) {
        cancelledPointer = null;
        event.preventDefault();
        suppressReleaseClick();
        return;
      }
      const current = gesture;
      if (!current || current.pointerId !== event.pointerId) return;
      const target = current.dragging && !outside(event)
        ? targetAt(latest.current, current, { x: event.clientX, y: event.clientY }) : null;
      if (current.dragging) {
        event.preventDefault();
        suppressReleaseClick();
      }
      clear();
      if (target?.kind === "order") latest.current.move(current.id, target.id);
      else if (target?.kind === "body" && target.zone) latest.current.drop(current.id, target.zone);
      else if (target?.kind === "bar") latest.current.drop(current.id, "bar");
    };
    const onCancel = (event: PointerEvent) => {
      if (gesture?.pointerId === event.pointerId || cancelledPointer === event.pointerId) cancel(false);
    };
    const onLostCapture = (event: PointerEvent) => {
      if (gesture?.pointerId === event.pointerId) cancel(Boolean(event.buttons));
    };
    const onExit = (event: PointerEvent) => {
      if (gesture?.pointerId === event.pointerId && !event.relatedTarget) cancel(Boolean(event.buttons));
    };
    const onBlur = () => cancel(false);
    const onKey = (event: KeyboardEvent) => {
      if (!gesture?.dragging || event.key !== "Escape") return;
      event.preventDefault();
      event.stopPropagation();
      cancel(true);
    };
    const onClick = (event: MouseEvent) => {
      if (!suppressClick || event.detail === 0) return;
      resetClick();
      event.preventDefault();
      event.stopPropagation();
    };
    document.addEventListener("pointerdown", onDown, true);
    window.addEventListener("pointermove", onMove, true);
    window.addEventListener("pointerup", onUp, true);
    window.addEventListener("pointercancel", onCancel, true);
    window.addEventListener("lostpointercapture", onLostCapture, true);
    window.addEventListener("pointerout", onExit, true);
    window.addEventListener("blur", onBlur);
    window.addEventListener("keydown", onKey, true);
    document.addEventListener("click", onClick, true);
    return () => {
      revalidate.current = () => {};
      cancel(false);
      document.removeEventListener("pointerdown", onDown, true);
      window.removeEventListener("pointermove", onMove, true);
      window.removeEventListener("pointerup", onUp, true);
      window.removeEventListener("pointercancel", onCancel, true);
      window.removeEventListener("lostpointercapture", onLostCapture, true);
      window.removeEventListener("pointerout", onExit, true);
      window.removeEventListener("blur", onBlur);
      window.removeEventListener("keydown", onKey, true);
      document.removeEventListener("click", onClick, true);
    };
  }, []);
  if (!preview || !config.tabs.some((tab) => tab.id === preview.id)) return null;
  const { point, title, width, target } = preview;
  const ghostWidth = Math.max(128, Math.min(width, 224));
  return createPortal(<div aria-hidden="true" className="work-drag-visuals">
    {target?.kind === "body" && config.canSplit ? <div className="work-drop-areas" data-work-drop-preview={target.zone ?? undefined} style={frame(target.bounds)}>
      {ZONES.filter(({ zone }) => target.allowed.includes(zone)).map(({ zone, label }) => (
        <div key={zone} className={cn("work-drop-zone", target.zone === zone && "work-drop-selected")} data-work-drop-zone={zone}><span>{label}</span></div>
      ))}
      {target.reason ? <p className="work-drop-reason bg-panel" data-work-drop-reason="">{target.reason}</p> : null}
    </div> : null}
    {target?.kind === "bar" || target?.kind === "order" ? <div className="work-drop-bar" data-work-drop-preview={target.kind} style={frame(target.bounds)}>
      {target.kind === "bar" ? <span className="truncate">한 화면으로</span> : null}
    </div> : null}
    <div className="work-drag-ghost bg-sidebar shadow-floating" data-work-drag-ghost="" style={{
      left: Math.min(point.x + 12, window.innerWidth - ghostWidth), top: Math.min(point.y + 12, window.innerHeight - 44),
      width: ghostWidth,
    }}><span className="truncate">{title}</span></div>
  </div>, document.body);
}
