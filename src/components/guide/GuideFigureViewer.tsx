"use client";

/**
 * 가이드 장비 그림 화면: 기종 탭 · 그림 · 누른 번호의 설명을 한자리에 둔다.
 * 설명 표는 본문 그대로 곁에 두어(세로 그림은 오른쪽, 가로 그림은 아래) 질문 위치와 노트 인용이 그대로 동작한다.
 * 그림은 표를 읽는 동안 화면에 남는다. 좁은 화면에서는 그림을 고정하지 않고 바로 아래 설명 칸을 쓴다.
 */
import { createPortal } from "react-dom";
import { useEffect, useLayoutEffect, useId, useRef, useState, type KeyboardEvent, type MouseEvent } from "react";
import { ChevronLeft, ChevronRight, Maximize2 } from "lucide-react";
import { RichTextContent } from "@/components/editor/RichTextContent";
import { ImageViewer } from "@/components/image-viewer/ImageViewer";
import { NativeSelect } from "@/components/ui/native-select";
import { Button } from "@/components/ui/button";
import { guidePartKey, type GuideFigure, type GuidePart, type GuideSegment } from "@/lib/guide-figures";
import { cn } from "@/lib/utils";
import { scrollGuide } from "./guide-position";

/** 숨은 탭 안의 블록으로 이동할 때 GuideReader가 그 블록에서 보낸다. */
export const GUIDE_REVEAL_EVENT = "portal:guide-reveal";
export const GUIDE_FIGURES_SELECTOR = "[data-guide-figures]";

function partOf(parts: readonly GuidePart[], number: string, table?: number): GuidePart | undefined {
  return table === undefined
    ? parts.find((part) => part.number === number)
    : parts.find((part) => part.key === guidePartKey(table, number));
}

/** 이 그림에 있는 번호를 표 순서로. */
function figureParts(figure: GuideFigure, parts: readonly GuidePart[]): GuidePart[] {
  const keys = new Set(figure.spots?.spots.map(([number, , , , table]) => partOf(parts, number, table)?.key));
  return parts.filter((part) => keys.has(part.key));
}

export function GuideFigureViewer({ segment }: { segment: Extract<GuideSegment, { kind: "figures" }> }) {
  const { figures, companionHtml, parts } = segment;
  const id = useId();
  const rootRef = useRef<HTMLDivElement>(null);
  const companionRef = useRef<HTMLDivElement>(null);
  const tabRefs = useRef<(HTMLButtonElement | null)[]>([]);
  const [index, setIndex] = useState(0);
  const [activeKey, setActiveKey] = useState<string | null>(null);
  const [preview, setPreview] = useState<{ row: HTMLTableRowElement; top: number } | null>(null);
  const controlRef = useRef<HTMLDivElement>(null);
  const revealNumber = useRef(false);
  const [zoom, setZoom] = useState<number | null>(null);
  const figure = figures[index] ?? figures[0]!;
  const here = figureParts(figure, parts);
  const active = parts.find((part) => part.key === activeKey) ?? null;
  const position = active ? here.findIndex((part) => part.key === active.key) : -1;
  const portrait = figures.some((item) => item.spots && item.spots.height > item.spots.width);

  const selectedSpot = figure.spots?.spots.find(([number, , , , table]) =>
    active && partOf(parts, number, table)?.key === active.key);

  const selectNumber = (key: string | null) => {
    setPreview(null);
    revealNumber.current = Boolean(key);
    setActiveKey(key);
  };

  useLayoutEffect(() => {
    const box = controlRef.current;
    if (!box || !active) return;
    box.querySelector("[aria-live]")?.scrollTo(0, 0);
    const chosen = box.querySelector<HTMLElement>('[aria-pressed="true"]');
    if (chosen && chosen.parentElement) {
      const strip = chosen.parentElement;
      strip.scrollLeft += chosen.getBoundingClientRect().left - strip.getBoundingClientRect().left
        - (strip.clientWidth - chosen.offsetWidth) / 2;
    }
    if (!revealNumber.current) return;
    revealNumber.current = false;
    const compact = box.querySelector("select")?.getClientRects().length;
    if (!compact && (!portrait || (rootRef.current?.clientWidth ?? 0) >= 680)) return;
    const spot = rootRef.current?.querySelector<HTMLElement>('[data-figure-index]:not([hidden]) button[aria-pressed="true"]');
    const top = compact ? parseFloat(getComputedStyle(rootRef.current!).scrollMarginTop) + 8
      : (rootRef.current?.closest(".guide-reader")?.querySelector("[data-guide-bar]")?.getBoundingClientRect().bottom ?? 52) + 8;
    const delta = box.getBoundingClientRect().bottom + 8 - window.innerHeight;
    if (delta > 0) scrollGuide(box, Math.min(delta, Math.max(0, (spot?.getBoundingClientRect().top ?? Infinity) - top)));
    else if (spot && spot.getBoundingClientRect().top < top) scrollGuide(box, spot.getBoundingClientRect().top - top);
  }, [active, index, portrait]);

  const closePreview = () => {
    if (!preview) return;
    setPreview(null);
    requestAnimationFrame(() => {
      if (preview.row.isConnected) scrollGuide(preview.row, preview.row.getBoundingClientRect().top - preview.top);
    });
  };

  useEffect(() => {
    const root = rootRef.current;
    if (!root) return;
    const reveal = (event: Event) => {
      const panel = event.target instanceof Element ? event.target.closest<HTMLElement>("[data-figure-index]") : null;
      if (panel) setIndex(Number(panel.dataset.figureIndex));
    };
    root.addEventListener(GUIDE_REVEAL_EVENT, reveal);
    return () => root.removeEventListener(GUIDE_REVEAL_EVENT, reveal);
  }, []);

  /** 곁에 둔 번호 표의 줄과 설명을 순서로 짝짓는다(같은 HTML에서 읽었다). */
  const rows = () => {
    const tables = [...(companionRef.current?.querySelectorAll("table") ?? [])].filter(
      (table) => table.querySelector("th, td")?.textContent?.trim() === "번호",
    );
    return tables.flatMap((table, order) =>
      [...table.querySelectorAll("tr")].slice(1).map((row) => ({ row, key: guidePartKey(order, row.querySelector("td, th")?.textContent?.trim() ?? "") })));
  };

  useEffect(() => {
    for (const { row, key } of rows()) row.toggleAttribute("data-part-active", key === activeKey);
  }, [activeKey, companionHtml]);

  const pickRow = (event: MouseEvent) => {
    if (event.defaultPrevented || !(event.target instanceof Element) || event.target.closest("a, img")) return;
    // 글을 골라 질문하거나 노트에 담는 중이면 번호를 바꾸지 않는다.
    if (window.getSelection()?.isCollapsed === false) return;
    const row = event.target.closest("tr");
    const found = row ? rows().find((item) => item.row === row) : undefined;
    if (!found || !parts.some((part) => part.key === found.key)) return;
    setActiveKey(found.key);
    if (!controlRef.current?.querySelector("select")?.getClientRects().length && (!portrait || (rootRef.current?.clientWidth ?? 0) >= 680)) return;
    if (preview?.row === found.row) { closePreview(); return; }
    setPreview({ row: found.row, top: found.row.getBoundingClientRect().top });
    requestAnimationFrame(() => found.row.scrollIntoView({ block: "nearest" }));
  };

  const moveTab = (event: KeyboardEvent, from: number) => {
    const last = figures.length - 1;
    const next = event.key === "ArrowRight" ? (from === last ? 0 : from + 1)
      : event.key === "ArrowLeft" ? (from === 0 ? last : from - 1)
        : event.key === "Home" ? 0 : event.key === "End" ? last : null;
    if (next === null) return;
    event.preventDefault();
    setIndex(next);
    tabRefs.current[next]?.focus();
  };

  const step = (offset: number) => {
    const next = position < 0 ? here[offset > 0 ? 0 : here.length - 1] : here[(position + offset + here.length) % here.length];
    if (next) selectNumber(next.key);
  };

  const tabbed = figures.length > 1;
  return (
    <div ref={rootRef} data-guide-figures="" className="@container min-w-0 scroll-mt-[var(--guide-top)]">
      <div className={cn("flex flex-col gap-4", portrait && companionHtml && "@min-[680px]:grid @min-[680px]:grid-cols-[minmax(0,1.45fr)_minmax(0,1fr)] @min-[680px]:items-start @min-[680px]:gap-6")}>
        <div
          className={cn(
            "guide-picture z-[5] flex min-w-0 flex-col gap-2 bg-background pb-2",
            companionHtml && (portrait ? "@min-[680px]:[@media(min-height:640px)]:sticky @min-[680px]:top-[var(--guide-top)] @min-[680px]:pt-3" : "[@media(min-height:640px)]:sticky top-[var(--guide-top)] pt-2 md:pt-3"),
          )}
        >
          <div className="flex items-start justify-between gap-2">
            {tabbed ? (
              <div role="tablist" aria-label="기종" className="flex min-w-0 flex-wrap gap-0.5">
                {figures.map((item, order) => (
                  <button
                    key={order}
                    ref={(element) => { tabRefs.current[order] = element; }}
                    id={`${id}-tab-${order}`}
                    type="button"
                    role="tab"
                    aria-selected={order === index}
                    aria-controls={`${id}-panel-${order}`}
                    tabIndex={order === index ? 0 : -1}
                    onClick={() => setIndex(order)}
                    onKeyDown={(event) => moveTab(event, order)}
                    className={cn(
                      "inline-flex min-h-11 max-w-full items-center wrap-anywhere px-3 text-ui focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring md:fine-hover:min-h-8",
                      order === index ? "bg-foreground font-medium text-background" : "bg-plate-key text-secondary-foreground hover:bg-plate-key-hi hover:text-foreground",
                    )}
                  >
                    {item.label}
                  </button>
                ))}
              </div>
            ) : <span />}
            <Button type="button" variant="ghost" size="icon" aria-label={`이미지 크게 보기: ${figure.alt}`} onClick={() => setZoom(index)}>
              <Maximize2 className="size-3.5" strokeWidth={1.6} aria-hidden="true" />
            </Button>
          </div>

          {figures.map((item, order) => (
            <div
              key={order}
              id={`${id}-panel-${order}`}
              role={tabbed ? "tabpanel" : undefined}
              aria-labelledby={tabbed ? `${id}-tab-${order}` : undefined}
              data-figure-index={order}
              hidden={order !== index}
            >
              <div
                className={cn("relative mx-auto bg-white", !item.spots && "w-full")}
                style={item.spots ? {
                  aspectRatio: `${item.spots.width} / ${item.spots.height}`,
                  width: companionHtml
                    ? `min(100%, calc((100dvh - var(--guide-picture-space, ${portrait ? "11rem" : "31rem"})) * ${(item.spots.width / item.spots.height).toFixed(4)}))`
                    : "100%",
                  minWidth: "min(100%, var(--guide-picture-floor, 18rem))",
                } : undefined}
              >
                {/* 가이드 이미지는 권한을 확인하는 /api 경로라 next/image 최적화를 쓰지 않는다. */}
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={item.src} alt={item.alt} loading="lazy" data-block-id={item.blockId ?? undefined} className="block h-auto w-full" />
                {item.spots?.spots.map(([number, x, y, size, table], spot) => {
                  const part = partOf(parts, number, table);
                  if (!part) return null;
                  const pressed = part.key === activeKey;
                  return (
                    <button
                      key={spot}
                      type="button"
                      aria-pressed={pressed}
                      aria-label={`${number}번 ${part.name}`}
                      onPointerEnter={(event) => {
                        if (event.pointerType === "mouse") event.currentTarget.title = part.name;
                        else event.currentTarget.removeAttribute("title");
                      }}
                      onClick={() => selectNumber(pressed ? null : part.key)}
                      className={cn(
                        "absolute flex aspect-square min-w-5 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-black",
                        pressed ? "ring-[3px] ring-black ring-offset-2 ring-offset-white" : "hover:ring-2 hover:ring-black/60",
                      )}
                      style={{ left: `clamp(var(--spot-edge, 0px), ${x}%, 100% - var(--spot-edge, 0px))`, top: `${y}%`, width: `${size}%` }}
                    />
                  );
                })}
              </div>
              {item.caption ? (
                <p data-block-id={item.captionBlockId ?? undefined} className="pt-1.5 text-xs text-muted-foreground">{item.caption}</p>
              ) : null}
            </div>
          ))}

          {parts.length > 0 ? (
            <div ref={controlRef} data-guide-control="" className="flex min-h-24 flex-col gap-2 bg-muted px-3.5 py-2.5 @min-[680px]:flex-row @min-[680px]:items-start">
              <div aria-live="polite" className="min-w-0 flex-1">
                {active ? (
                  <>
                    <p className="text-ui font-semibold text-foreground">{active.number} {active.name}</p>
                    <p className="max-h-[30dvh] overflow-y-auto text-ui text-secondary-foreground">{active.text}</p>
                    {position < 0 ? <p className="text-xs text-muted-foreground">{figure.label} 그림에는 없는 번호입니다.</p> : null}
                  </>
                ) : (
                  <p className="text-ui text-muted-foreground">그림의 번호나 표의 줄을 누르면 설명이 여기에 나옵니다.</p>
                )}
              </div>
              <div className="flex min-w-0 shrink-0">
                <NativeSelect aria-label="그림 번호 선택" value={position < 0 ? "" : activeKey ?? ""}
                  onChange={(event) => selectNumber(event.target.value || null)}
                  className="mr-1 h-11 min-w-0 flex-1 @min-[748px]/guide:hidden">
                  <option value="">그림 번호 선택</option>
                  {here.map((part) => <option key={part.key} value={part.key}>{part.number} {part.name}</option>)}
                </NativeSelect>
                <div className="mr-1 flex min-w-0 flex-1 gap-0.5 overflow-x-auto @max-[748px]/guide:hidden @min-[680px]:hidden" role="group" aria-label="그림 번호 선택">
                  {here.map((part) => (
                    <button key={part.key} type="button" aria-pressed={part === active}
                      aria-label={`${part.number} ${part.name}`}
                      onClick={() => selectNumber(part.key)}
                      className="min-h-11 min-w-11 shrink-0 bg-plate-key px-1 text-ui tabular-nums aria-pressed:bg-foreground aria-pressed:text-background">
                      {part.number}
                    </button>
                  ))}
                </div>
                <Button type="button" variant="ghost" size="icon" aria-label="이전 번호" onClick={() => step(-1)}>
                  <ChevronLeft className="size-4" strokeWidth={1.6} aria-hidden="true" />
                </Button>
                <Button type="button" variant="ghost" size="icon" aria-label="다음 번호" onClick={() => step(1)}>
                  <ChevronRight className="size-4" strokeWidth={1.6} aria-hidden="true" />
                </Button>
              </div>
            </div>
          ) : null}
        </div>

        {companionHtml ? (
          // 표의 줄은 그림 번호를 고르는 지름길이다. 키보드는 그림의 번호 버튼과 이전·다음 버튼을 쓴다.
          <div
            ref={companionRef}
            onClick={pickRow}
            className="min-w-0 [&_:is(td,th):first-child]:min-w-0! [&_:is(td,th):first-child]:whitespace-nowrap [&_tr[data-part-active]]:bg-accent"
          >
            <RichTextContent html={companionHtml} className={cn(portrait && "@min-[680px]:text-body @min-[680px]:leading-6 @min-[680px]:[&_:is(td,th)]:px-2!")} />
          </div>
        ) : null}
      </div>
      {preview && active && createPortal(
        <div data-guide-control="" className="mt-2 select-none @min-[680px]:hidden" onClick={(event) => event.stopPropagation()}>
          <Button type="button" variant="secondary" onClick={closePreview} className="min-h-11 w-full">
            {figure.label} · {active.number}번 위치 닫기
          </Button>
          {selectedSpot && figure.spots ? (
            <div role="img" aria-label={`${figure.label} ${active.name} 위치`} className="relative mx-auto max-h-[40dvh] bg-white bg-contain bg-center bg-no-repeat"
              style={{ aspectRatio: `${figure.spots.width} / ${figure.spots.height}`, backgroundImage: `url("${figure.src}")` }}>
              <span className="absolute size-5 -translate-x-1/2 -translate-y-1/2 rounded-full ring-[3px] ring-black ring-offset-2 ring-offset-white"
                style={{ left: `${selectedSpot[1]}%`, top: `${selectedSpot[2]}%` }} />
            </div>
          ) : <span>이 기종의 그림에 없는 번호입니다.</span>}
        </div>,
        preview.row.cells[preview.row.cells.length - 1],
      )}
      <ImageViewer images={figures.map(({ src, alt }) => ({ src, alt }))} index={zoom} onIndexChange={setZoom} />
    </div>
  );
}
