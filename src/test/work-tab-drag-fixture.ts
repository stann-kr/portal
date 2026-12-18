import type { EventTarget, HTMLElement, Window } from "happy-dom";

/** Happy DOM does not calculate the layout. Supply the same visible bar and
 * body rectangles for the pointer integration tests. */
export function installWorkDragGeometry(browser: Window) {
  const viewport = { width: browser.innerWidth, height: browser.innerHeight };
  browser.happyDOM.setViewport({ width: 1440, height: 900 });
  const prototype = browser.HTMLElement.prototype;
  const descriptor = Object.getOwnPropertyDescriptor(prototype, "getBoundingClientRect");
  const original = prototype.getBoundingClientRect;
  Object.defineProperty(prototype, "getBoundingClientRect", { configurable: true, value: function (this: HTMLElement) {
    const rect = (x: number, y: number, width: number, height: number) => new browser.DOMRect(x, y, width, height);
    const bar = this.matches(".work-bar");
    if (bar) return rect(64, 0, browser.innerWidth - 64, 44);
    if (this.matches(".work-tabs-desktop")) return rect(152, 0, browser.innerWidth - 284, 44);
    if (this.matches(".app-content")) return rect(64, 0, browser.innerWidth - 64, browser.innerHeight);
    // A short page can end well above the shell’s available body area.
    if (this.matches(".pane-primary")) return rect(64, 44, browser.innerWidth - 64, 180);
    const item = this.closest("[data-work-tab-item]");
    if (item?.parentElement?.matches(".work-tabs-desktop")) {
      const index = Array.from(item.parentElement.children).indexOf(item);
      return rect(152 + index * 180, 0, 180, 44);
    }
    if (this.matches(".work-pane-heading")) {
      const lane = (browser.innerWidth - 80) / 2;
      return rect(this.dataset.workPosition === "left" ? 64 : 80 + lane, 44, lane, 44);
    }
    return original.call(this);
  } });
  return () => {
    if (descriptor) Object.defineProperty(prototype, "getBoundingClientRect", descriptor);
    else Reflect.deleteProperty(prototype, "getBoundingClientRect");
    browser.happyDOM.setViewport(viewport);
  };
}

export function workPointer(browser: Window, target: EventTarget, type: "pointerdown" | "pointermove" | "pointerup" | "pointercancel", x: number, y: number, pointerType = "mouse") {
  target.dispatchEvent(new browser.PointerEvent(type, {
    pointerId: 17, pointerType, isPrimary: true, button: 0, buttons: type === "pointerup" || type === "pointercancel" ? 0 : 1,
    clientX: x, clientY: y, bubbles: true, cancelable: true,
  }));
}
