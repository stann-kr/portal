"use client";

import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { cn } from "@/lib/utils";
import { workDropZone, type TabId, type WorkDropDestination, type WorkDropZone } from "./tab-state";

type Point = { x: number; y: number };
type Bounds = { left: number; right: number; top: number; bottom: number };
type Target =
  | { kind: "body"; zone: WorkDropZone; bounds: Bounds }
  | { kind: "bar"; bounds: Bounds }
  | { kind: "order"; id: string; bounds: Bounds };
type Gesture = {
  id: TabId; origin: "bar" | "pane"; pointerId: number; source: HTMLElement;
  start: Point; title: string; width: number; dragging: boolean;
};
type Preview = { point: Point; title: string; width: number; target: Target | null };
type DragConfig = {
  owner: string;
  tabs: readonly { id: string; title: string; pinned?: boolean }[];
  canSplit: boolean;
  canDrop: (id: TabId, destination: WorkDropDestination) => boolean;
  drop: (id: TabId, destination: WorkDropDestination) => void;
  move: (id: string, target: string) => void;
};

const DRAG_DISTANCE = 5;
const contains = (rect: Bounds, { x, y }: Point) =>
  rect.right > rect.left && rect.bottom > rect.top && x >= rect.left && x <= rect.right && y >= rect.top && y <= rect.bottom;

function targetAt(config: DragConfig, gesture: Gesture, point: Point): Target | null {
  const bar = document.querySelector<HTMLElement>(`[data-work-tab-bar="${config.owner}"]`);
  if (!bar) return null;
  const barRect = bar.getBoundingClientRect();
  if (!barRect.width || !barRect.height) return null;
  if (contains(barRect, point)) {
    if (gesture.origin === "pane") return config.canSplit && config.canDrop(gesture.id, "bar") ? { kind: "bar", bounds: barRect } : null;
    const strip = bar.querySelector<HTMLElement>(".work-tabs-desktop");
    if (!strip || !contains(strip.getBoundingClientRect(), point)) return null;
    const item = [...strip.querySelectorAll<HTMLElement>("[data-work-tab-item]")].find((element) => contains(element.getBoundingClientRect(), point));
    const target = config.tabs.find((tab) => tab.id === item?.dataset.workTabItem);
    const source = config.tabs.find((tab) => tab.id === gesture.id);
    return item && target && source && target.id !== source.id && Boolean(target.pinned) === Boolean(source.pinned)
      ? { kind: "order", id: target.id, bounds: item.getBoundingClientRect() } : null;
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
  return zone && config.canDrop(gesture.id, zone) ? { kind: "body", zone, bounds } : null;
}

function frame(bounds: Bounds) {
  return { left: bounds.left, top: bounds.top, width: bounds.right - bounds.left, height: bounds.bottom - bounds.top };
}

/** A pointer gesture is local to the bar. During movement only the floating
 * preview changes; the workspace and its retained document bodies are untouched. */
export function WorkTabDrag(config: DragConfig) {
  const latest = useRef(config);
  useLayoutEffect(() => { latest.current = config; }, [config]);
  const [preview, setPreview] = useState<Preview | null>(null);
  useEffect(() => {
    let gesture: Gesture | null = null;
    let suppressClick = false;
    const clear = () => {
      const current = gesture;
      gesture = null;
      if (current?.dragging) {
        setPreview(null);
        if (current.source.hasPointerCapture?.(current.pointerId)) current.source.releasePointerCapture(current.pointerId);
      }
    };
    const onDown = (event: PointerEvent) => {
      if (gesture) clear();
      suppressClick = false;
      if (event.button !== 0 || !event.isPrimary || !["mouse", "pen"].includes(event.pointerType) || !(event.target instanceof Element)) return;
      const source = event.target.closest<HTMLElement>("[data-work-drag-tab]");
      if (!source || source.dataset.workDragOwner !== latest.current.owner) return;
      const origin = source.dataset.workDragOrigin;
      const tab = latest.current.tabs.find(({ id }) => id === source.dataset.workDragTab);
      if (!tab || (origin !== "bar" && origin !== "pane") || origin === "pane" && !latest.current.canSplit) return;
      // Keep an editor's focus and active IME composition until a click or a
      // completed drop explicitly selects a task.
      event.preventDefault();
      gesture = { id: tab.id as TabId, origin, pointerId: event.pointerId, source,
        title: tab.title, width: source.getBoundingClientRect().width,
        start: { x: event.clientX, y: event.clientY }, dragging: false };
    };
    const outside = (event: PointerEvent) => event.clientX < 0 || event.clientX >= window.innerWidth || event.clientY < 0 || event.clientY >= window.innerHeight;
    const onMove = (event: PointerEvent) => {
      const current = gesture;
      if (!current || current.pointerId !== event.pointerId) return;
      if (outside(event) || !event.buttons || !current.source.isConnected) { clear(); return; }
      const point = { x: event.clientX, y: event.clientY };
      if (!current.dragging) {
        if (Math.hypot(point.x - current.start.x, point.y - current.start.y) < DRAG_DISTANCE) return;
        current.dragging = true;
        suppressClick = true;
        try { current.source.setPointerCapture?.(event.pointerId); } catch { /* Synthetic pointer or released device. */ }
      }
      event.preventDefault();
      setPreview({ point, title: current.title, width: current.width, target: targetAt(latest.current, current, point) });
    };
    const onUp = (event: PointerEvent) => {
      const current = gesture;
      if (!current || current.pointerId !== event.pointerId) return;
      const target = current.dragging && !outside(event)
        ? targetAt(latest.current, current, { x: event.clientX, y: event.clientY }) : null;
      if (current.dragging) event.preventDefault();
      clear();
      if (target?.kind === "order") latest.current.move(current.id, target.id);
      else if (target?.kind === "body") latest.current.drop(current.id, target.zone);
      else if (target?.kind === "bar") latest.current.drop(current.id, "bar");
    };
    const onCancel = (event: PointerEvent) => { if (gesture?.pointerId === event.pointerId) clear(); };
    const onExit = (event: PointerEvent) => {
      if (gesture?.pointerId === event.pointerId && !event.relatedTarget) clear();
    };
    const onKey = (event: KeyboardEvent) => {
      if (!gesture?.dragging || event.key !== "Escape") return;
      event.preventDefault();
      event.stopPropagation();
      clear();
    };
    const onClick = (event: MouseEvent) => {
      if (!suppressClick || event.detail === 0) return;
      suppressClick = false;
      event.preventDefault();
      event.stopPropagation();
    };
    document.addEventListener("pointerdown", onDown, true);
    window.addEventListener("pointermove", onMove, true);
    window.addEventListener("pointerup", onUp, true);
    window.addEventListener("pointercancel", onCancel, true);
    window.addEventListener("lostpointercapture", onCancel, true);
    window.addEventListener("pointerout", onExit, true);
    window.addEventListener("blur", clear);
    window.addEventListener("keydown", onKey, true);
    document.addEventListener("click", onClick, true);
    return () => {
      clear();
      document.removeEventListener("pointerdown", onDown, true);
      window.removeEventListener("pointermove", onMove, true);
      window.removeEventListener("pointerup", onUp, true);
      window.removeEventListener("pointercancel", onCancel, true);
      window.removeEventListener("lostpointercapture", onCancel, true);
      window.removeEventListener("pointerout", onExit, true);
      window.removeEventListener("blur", clear);
      window.removeEventListener("keydown", onKey, true);
      document.removeEventListener("click", onClick, true);
    };
  }, []);
  if (!preview) return null;
  const { point, title, width, target } = preview;
  const ghostWidth = Math.max(128, Math.min(width, 224));
  return createPortal(<div aria-hidden="true" className="work-drag-visuals">
    {target?.kind === "body" && config.canSplit ? <div className="work-drop-areas" data-work-drop-preview={target.zone} style={frame(target.bounds)}>
      <div className={cn("work-drop-zone", target.zone === "left" && "work-drop-selected")} data-work-drop-zone="left">왼쪽</div>
      <div className={cn("work-drop-zone", target.zone === "center" && "work-drop-selected")} data-work-drop-zone="center">한 화면</div>
      <div className={cn("work-drop-zone", target.zone === "right" && "work-drop-selected")} data-work-drop-zone="right">오른쪽</div>
    </div> : null}
    {target?.kind === "bar" || target?.kind === "order" ? <div className="work-drop-bar" data-work-drop-preview={target.kind} style={frame(target.bounds)} /> : null}
    <div className="work-drag-ghost bg-sidebar shadow-floating" data-work-drag-ghost="" style={{
      left: Math.min(point.x + 12, window.innerWidth - ghostWidth), top: Math.min(point.y + 12, window.innerHeight - 44),
      width: ghostWidth,
    }}><span className="truncate">{title}</span></div>
  </div>, document.body);
}
