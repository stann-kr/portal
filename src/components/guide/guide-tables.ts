import { guideTableKind } from "@/lib/guide-figures";
import style from "./guide-tables.module.css";

/** 행과 셀, data-block-id는 그대로 둬서 원문 인용과 질문 이동을 보존한다. */
export function enhanceGuideTables(content: HTMLElement) {
  const cleanups: (() => void)[] = [];
  for (const table of content.querySelectorAll(".rich-text table")) {
    if (!(table instanceof HTMLTableElement)) continue;
    const headers = Array.from(table.rows[0]?.cells ?? [], (cell) => cell.textContent.trim());
    const kind = guideTableKind(headers);
    if (kind === "parts") {
      table.classList.add(style.parts);
      continue;
    }
    if (kind !== "comparison") continue;
    const frame = document.createElement("div");
    frame.className = style.frame;
    const scroller = document.createElement("div");
    scroller.className = style.compare;
    scroller.setAttribute("role", "region");
    scroller.setAttribute("aria-label", headers.join(" · "));
    table.replaceWith(frame);
    frame.append(scroller);
    scroller.append(table);
    const measure = () => {
      const max = scroller.scrollWidth - scroller.clientWidth;
      scroller.tabIndex = max > 1 ? 0 : -1;
      frame.toggleAttribute("data-more", max - scroller.scrollLeft > 1);
    };
    measure();
    const observer = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(measure);
    observer?.observe(scroller);
    observer?.observe(table);
    scroller.addEventListener("scroll", measure);
    cleanups.push(() => {
      observer?.disconnect();
      scroller.removeEventListener("scroll", measure);
      frame.replaceWith(table);
    });
  }
  return () => cleanups.forEach((cleanup) => cleanup());
}
