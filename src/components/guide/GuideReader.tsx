"use client";

/**
 * 가이드 읽기 화면 본문. 질문이 걸린 블록 옆에 표시를 두고, 학생이 본문 구간을 고르면 "이 부분 질문"으로
 * 그 위치에 Q&A를 남긴다. 어느 질문을 보여 줄지는 서버가 이미 골랐다(학생 본인·관리자 전체).
 */
import { use, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, useId } from "react";
import Link from "@/components/ui/app-link";
import { useTabLocation } from "@/components/app-shell/tabs/tab-location";
import { GUIDE_READING_COLUMN, GUIDE_READING_CONTENT, GuideQuestions } from "./GuideReadingLayout";
import { ChevronDown, ChevronLeft, ChevronRight, CircleHelp, FilePlus2, Hand, MessageCircleQuestion, X } from "lucide-react";
import { RichTextContent } from "@/components/editor/RichTextContent";
import { GUIDE_FIGURES_SELECTOR, GUIDE_REVEAL_EVENT, GuideFigureViewer } from "@/components/guide/GuideFigureViewer";
import { enhanceGuideTables } from "./guide-tables";
import { GuideLessonFold } from "@/components/guide/GuideLessonFold";
import { GuideNoteQuoteDialog, type GuideNoteQuoteDraft } from "@/components/guide/GuideNoteQuoteDialog";
import type { GuidePractice } from "@/lib/guide-practice";
import { GuideToolHost } from "@/components/guide/GuideToolHost";
import { GuideNextPageContext } from "@/components/guide/guide-next-page";
import { readingAnchor, scrollGuide } from "./guide-position";
import { useGuideProgress, type GuideView } from "@/components/guide/guide-progress";
import { GUIDE_TOOLS } from "@/components/guide/tools/registry";
import { QnaStatusLabel } from "@/components/qna/qna-display";
import { QnaSlideForm, type QnaGuideAnchorInput } from "@/components/qna/QnaSlideForm";
import { SlidePanel } from "@/components/student-portal/SlidePanel";
import { Button, buttonClassName } from "@/components/ui/button";
import { ChoiceGroup } from "@/components/ui/choice-group";
import type { QnaStatus } from "@/db/schema";
import { guidePagePath, normalizeGuideQuote } from "@/lib/guide-content";
import { splitGuideLesson } from "@/lib/guide-lesson";
import { collectGuideQuoteSelection, type CollectedGuideQuote } from "@/lib/guide-note-quote-selection";
import { cn } from "@/lib/utils";

export type GuideReaderQuestion = {
  threadId: string;
  threadTitle: string;
  status: QnaStatus;
  studentName: string | null;
  blockId: string | null;
  quote: string;
};

type SelectionAnchor = { blockId: string; quote: string; noteQuote: CollectedGuideQuote | null };

const TOOL_IDS: ReadonlySet<string> = new Set(Object.keys(GUIDE_TOOLS));
const NO_MISSIONS: readonly string[] = [];
const VIEW_OPTIONS = [{ value: "lesson", label: "레슨 보기" }, { value: "document", label: "문서 보기" }] as const;

const BLOCK_SELECTOR = "[data-block-id]";

function findBlock(content: HTMLElement, node: Node | null): HTMLElement | null {
  const element = node instanceof Element ? node : node?.parentElement ?? null;
  const block = element?.closest<HTMLElement>(BLOCK_SELECTOR) ?? null;
  return block && content.contains(block) ? block : null;
}

function queryBlock(content: HTMLElement, blockId: string): HTMLElement | null {
  return content.querySelector<HTMLElement>(`[data-block-id="${CSS.escape(blockId)}"]`);
}

export function GuideReader({
  page,
  blockIds,
  questions,
  canAsk,
  canQuote = false,
  isAdmin = false,
  readOnly = false,
  practice,
  showStudentNames,
  actorId,
}: {
  page: { id: string; title: string; contentHtml: string };
  /** 지금 본문에 있는 블록 식별자(서버가 본문에서 읽었다). 없는 식별자의 질문은 "위치가 바뀐 질문"이다. */
  blockIds: readonly string[];
  questions: readonly GuideReaderQuestion[];
  canAsk: boolean;
  /** 고른 글을 학생 노트에 인용으로 담는다(학생·관리자). */
  canQuote?: boolean;
  isAdmin?: boolean;
  readOnly?: boolean;
  practice?: GuidePractice;
  showStudentNames: boolean;
  actorId: string;
}) {
  const movedHeadingId = useId();
  const tab = useTabLocation();
  const active = tab?.active ?? true;
  const visible = tab?.visible ?? active;
  const hash = tab?.href.split("#")[1];
  const lastFocus = useRef<{ html: string; hash: string } | null>(null);
  const clearHighlight = useRef<(() => void) | null>(null);
  useEffect(() => () => clearHighlight.current?.(), []);
  const containerRef = useRef<HTMLDivElement>(null);
  const contentRef = useRef<HTMLDivElement>(null);
  const [markerTops, setMarkerTops] = useState<Record<string, number>>({});
  const [openMarker, setOpenMarker] = useState<string | null>(null);
  const [selection, setSelection] = useState<SelectionAnchor | null>(null);
  const [panelAnchor, setPanelAnchor] = useState<QnaGuideAnchorInput | null>(null);
  const [noteDraft, setNoteDraft] = useState<GuideNoteQuoteDraft | null>(null);
  if (!visible && noteDraft) setNoteDraft(null);
  const selecting = canAsk || canQuote;
  const [formBusy, setFormBusy] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const returnTo = guidePagePath(page.id);

  const { byBlock, moved, pageLevel } = useMemo(() => {
    const present = new Set(blockIds);
    const grouped = new Map<string, GuideReaderQuestion[]>();
    const movedQuestions: GuideReaderQuestion[] = [];
    const pageQuestions: GuideReaderQuestion[] = [];
    for (const question of questions) {
      if (!question.blockId) pageQuestions.push(question);
      else if (!present.has(question.blockId)) movedQuestions.push(question);
      else grouped.set(question.blockId, [...(grouped.get(question.blockId) ?? []), question]);
    }
    return { byBlock: grouped, moved: movedQuestions, pageLevel: pageQuestions };
  }, [blockIds, questions]);

  const steps = useMemo(() => splitGuideLesson(page.contentHtml, TOOL_IDS), [page.contentHtml]);
  const { view, missions, checks, lastSteps, rememberStep, setView, completeMission, recordResult, results, toggleCheck } =
    useGuideProgress(actorId, isAdmin, readOnly, practice);
  const nextPage = use(GuideNextPageContext);
  const [stepIndex, setStepIndex] = useState(0);
  const step = Math.min(stepIndex, steps.length - 1);
  // 구역이 하나뿐인 쪽은 나눌 단계가 없어 늘 문서로 보인다.
  const stepped = steps.length > 1;
  const lesson = stepped && view === "lesson";
  const lessonTopRef = useRef<HTMLDivElement>(null);
  const rowRef = useRef<HTMLElement>(null);
  const stepTrigger = useRef<HTMLButtonElement>(null);
  const stepsId = useId();
  const [stepsOpen, setStepsOpen] = useState(false);
  const selectionActions = selecting && selection && (canAsk || selection.noteQuote);
  const closeSteps = () => {
    setStepsOpen(false);
    stepTrigger.current?.focus({ preventScroll: true });
  };
  const resume = steps.findIndex((item) => item.title === lastSteps[page.id]);
  const pendingAnchor = useRef<ReturnType<typeof readingAnchor>>(null);
  const changeView = (next: GuideView) => {
    const content = contentRef.current;
    const bar = lessonTopRef.current;
    if (content && bar) {
      const anchor = readingAnchor(content, bar.getBoundingClientRect().bottom);
      pendingAnchor.current = anchor;
      if (anchor && next === "lesson") {
        setStepIndex(anchor.step);
        rememberStep(page.id, steps[anchor.step]!.title);
      }
    }
    setStepsOpen(false);
    setView(next);
  };

  const goToStep = (next: number, keyboard: boolean) => {
    pendingAnchor.current = null;
    setSelection(null);
    setStepsOpen(false);
    setOpenMarker(null);
    setStepIndex(next);
    rememberStep(page.id, steps[next]!.title);
    requestAnimationFrame(() => {
      const title = contentRef.current?.querySelector<HTMLElement>('[data-guide-step]:not([hidden]) h2');
      const compact = stepTrigger.current?.offsetWidth;
      if (keyboard && !title) stepTrigger.current?.focus({ preventScroll: true });
      if (keyboard && title) {
        title.tabIndex = -1;
        title.focus({ preventScroll: true });
      }
      const target = compact ? containerRef.current : rowRef.current;
      target?.scrollIntoView({ block: "start" });
    });
  };

  useEffect(() => {
    if (!stepsOpen) return;
    const dismiss = (event: Event) => {
      if (event.target instanceof Node && !rowRef.current?.contains(event.target)) setStepsOpen(false);
    };
    const escape = (event: KeyboardEvent) => {
      if (event.key === "Escape") closeSteps();
    };
    document.addEventListener("pointerdown", dismiss);
    document.addEventListener("focusin", dismiss);
    document.addEventListener("keydown", escape);
    return () => {
      document.removeEventListener("pointerdown", dismiss);
      document.removeEventListener("focusin", dismiss);
      document.removeEventListener("keydown", escape);
    };
  }, [stepsOpen]);

  useLayoutEffect(() => {
    const content = contentRef.current;
    if (!content) return;
    const cleanup = enhanceGuideTables(content);
    // 좁은 비교표는 각 행에 열 이름을 반복한다. 원문과 인용에는 넣지 않는다.
    for (const table of content.querySelectorAll<HTMLTableElement>(".guide-compare table")) {
      const [header, ...rows] = Array.from(table.rows);
      for (const row of rows) {
        for (const cell of row.cells) cell.dataset.column = header.cells[cell.cellIndex]?.textContent.trim() ?? "";
      }
    }
    return cleanup;
  }, [page.contentHtml, lesson]);

  useLayoutEffect(() => {
    const anchor = pendingAnchor.current;
    const content = contentRef.current;
    if (!anchor || !content) return;
    const block = queryBlock(content, anchor.id);
    if (!block) { pendingAnchor.current = null; return; }
    block.dispatchEvent(new Event(GUIDE_REVEAL_EVENT, { bubbles: true }));
    const frame = requestAnimationFrame(() => {
      if (pendingAnchor.current !== anchor) return;
      pendingAnchor.current = null;
      scrollGuide(block, block.getBoundingClientRect().top - anchor.top);
    });
    return () => cancelAnimationFrame(frame);
  }, [view]);

  // 질문이 걸린 블록에 옅은 면을 칠하고, 블록 옆 표시의 세로 위치를 잰다.
  const measure = useCallback(() => {
    const container = containerRef.current;
    const content = contentRef.current;
    if (!container || !content) return;
    const containerTop = container.getBoundingClientRect().top;
    const tops: Record<string, number> = {};
    for (const element of content.querySelectorAll<HTMLElement>("[data-guide-has-question]")) {
      element.removeAttribute("data-guide-has-question");
    }
    for (const blockId of byBlock.keys()) {
      const block = queryBlock(content, blockId);
      if (!block) continue;
      block.setAttribute("data-guide-has-question", "");
      // 그림은 화면에 고정되거나 숨은 탭에 있을 수 있어 묶음의 위치로 잰다.
      const place = block.closest(GUIDE_FIGURES_SELECTOR) ?? block.closest("[data-guide-fold]") ?? block;
      // 지금 보지 않는 단계의 질문은 단계 버튼에 수로만 보인다.
      if (place.closest("[data-guide-step][hidden]")) continue;
      tops[blockId] = Math.max(0, place.getBoundingClientRect().top - containerTop);
    }
    setMarkerTops(tops);
  }, [byBlock]);

  useLayoutEffect(() => {
    if (!visible) return;
    measure();
    const container = containerRef.current;
    if (!container || typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(() => measure());
    observer.observe(container);
    return () => observer.disconnect();
  }, [visible, measure, page.contentHtml, lesson, step]);

  // 본문의 체크 항목은 읽는 사람이 이 기기에서 켜고 끈다. 저장된 글은 바뀌지 않는다.
  useEffect(() => {
    const content = contentRef.current;
    if (!content) return;
    for (const item of content.querySelectorAll<HTMLElement>('li[data-type="taskItem"][data-block-id]')) {
      const checked = checks[item.dataset.blockId!] === true;
      item.dataset.checked = String(checked);
      const box = item.querySelector<HTMLElement>(":scope > label");
      if (!box) continue;
      box.setAttribute("role", "checkbox");
      box.setAttribute("tabindex", "0");
      box.setAttribute("aria-checked", String(checked));
      box.setAttribute("aria-label", item.querySelector(":scope > div")?.textContent?.trim().slice(0, 120) || "연습 항목");
    }
  }, [checks, page.contentHtml, lesson]);
  const toggleTaskItem = (target: EventTarget, fromKeyboard: boolean) => {
    if (!(target instanceof Element) || target.closest("a, button, img")) return false;
    if (fromKeyboard ? target.getAttribute("role") !== "checkbox" : window.getSelection()?.isCollapsed === false) return false;
    const blockId = target.closest<HTMLElement>('li[data-type="taskItem"][data-block-id]')?.dataset.blockId;
    if (!blockId) return false;
    toggleCheck(blockId);
    return true;
  };

  // 주소의 #블록식별자(Q&A에서 돌아온 경우)로 그 블록을 보이고 잠시 표시한다.
  useEffect(() => {
    if (!active) return;
    const focusHash = () => {
      const content = contentRef.current;
      const raw = window.location.hash.slice(1);
      if (!content || !raw) { lastFocus.current = null; return; }
      if (lastFocus.current?.html === page.contentHtml && lastFocus.current.hash === raw) return;
      let blockId = raw;
      try {
        blockId = decodeURIComponent(raw);
      } catch {
        return;
      }
      const block = queryBlock(content, blockId);
      if (!block) return;
      lastFocus.current = { html: page.contentHtml, hash: raw };
      block.dispatchEvent(new Event(GUIDE_REVEAL_EVENT, { bubbles: true }));
      const stepElement = block.closest<HTMLElement>("[data-guide-step]");
      pendingAnchor.current = null;
      if (stepElement) {
        const order = Number(stepElement.dataset.guideStep);
        setStepIndex(order);
        rememberStep(page.id, steps[order]!.title);
      }
      const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      const figures = block.closest(GUIDE_FIGURES_SELECTOR);
      const scroll = () => (figures ?? block).scrollIntoView({ block: figures ? "start" : "center", behavior: reduceMotion ? "auto" : "smooth" });
      // 숨은 단계나 접힌 글 안이면 펼쳐진 다음 그림에서 옮긴다.
      if (block.closest("[data-guide-step][hidden], [data-guide-fold] [hidden]")) window.requestAnimationFrame(() => window.requestAnimationFrame(scroll));
      else scroll();
      clearHighlight.current?.();
      block.setAttribute("data-guide-focus", "");
      const timer = window.setTimeout(() => block.removeAttribute("data-guide-focus"), 2400);
      clearHighlight.current = () => {
        window.clearTimeout(timer);
        block.removeAttribute("data-guide-focus");
      };
    };
    const revisit = () => { lastFocus.current = null; focusHash(); };
    focusHash();
    window.addEventListener("hashchange", focusHash);
    window.addEventListener("portal:work-anchor", revisit);
    return () => {
      window.removeEventListener("hashchange", focusHash);
      window.removeEventListener("portal:work-anchor", revisit);
    };
  }, [active, hash, page.contentHtml, page.id, rememberStep, steps]);

  // 본문 안에서 고른 구간을 질문 위치(학생)와 노트 인용(학생·관리자)으로 잡는다.
  useEffect(() => {
    if (!visible || !selecting) return;
    let frame = 0;
    const read = () => {
      frame = 0;
      const container = containerRef.current;
      const content = contentRef.current;
      const current = window.getSelection();
      if (!container || !content || !current || current.rangeCount === 0 || current.isCollapsed) {
        setSelection(null);
        return;
      }
      const range = current.getRangeAt(0);
      if (!content.contains(range.commonAncestorContainer)) {
        setSelection(null);
        return;
      }
      const block = findBlock(content, range.commonAncestorContainer) ?? findBlock(content, range.startContainer);
      const quote = normalizeGuideQuote(current.toString());
      const blockId = block?.getAttribute("data-block-id");
      if (!block || !blockId || !quote) {
        setSelection(null);
        return;
      }
      setSelection({
        blockId,
        quote,
        noteQuote: canQuote ? collectGuideQuoteSelection(content, range) : null,
      });
    };
    const schedule = () => {
      if (!frame) frame = window.requestAnimationFrame(read);
    };
    document.addEventListener("selectionchange", schedule);
    return () => {
      document.removeEventListener("selectionchange", schedule);
      if (frame) window.cancelAnimationFrame(frame);
    };
  }, [visible, canAsk, canQuote, selecting]);

  useEffect(() => {
    if (!active || !openMarker) return;
    const close = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpenMarker(null);
    };
    window.addEventListener("keydown", close);
    return () => window.removeEventListener("keydown", close);
  }, [active, openMarker]);

  const openQuestion = (anchor: QnaGuideAnchorInput) => {
    setNotice(null);
    setPanelAnchor(anchor);
    setSelection(null);
  };

  const questionHref = (threadId: string) => `/dashboard/qna/${threadId}?returnTo=${encodeURIComponent(returnTo)}`;
  const goToBlock = (blockId: string) => {
    const hash = `#${encodeURIComponent(blockId)}`;
    if (tab?.updateHref && !tab.isCurrent()) tab.updateHref(guidePagePath(page.id, blockId), "push");
    else if (window.location.hash === hash) window.dispatchEvent(new Event("portal:work-anchor"));
    else window.location.hash = hash;
  };

  return (
    <div className={cn(GUIDE_READING_COLUMN, "guide-reader")} data-view={lesson ? "lesson" : undefined}>
      {stepped || selection ? (
        <div ref={lessonTopRef} data-guide-bar="" data-selecting={selectionActions ? "" : undefined} className="sticky top-[var(--guide-bar-top)] z-20 flex min-h-12 items-center justify-between gap-2 bg-background md:fine-hover:min-h-8">
          {selectionActions && selection ? (
            <div className="flex flex-wrap gap-2">
              {canAsk ? (
                <Button
                  type="button"
                  size="sm"
                  onMouseDown={(event) => event.preventDefault()}
                  onClick={() =>
                    openQuestion({ pageId: page.id, pageTitle: page.title, blockId: selection.blockId, quote: selection.quote })
                  }
                >
                  <CircleHelp className="size-3.5" strokeWidth={1.6} aria-hidden="true" />
                  이 부분 질문
                </Button>
              ) : null}
              {canQuote && selection.noteQuote ? (
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onMouseDown={(event) => event.preventDefault()}
                  onClick={() => {
                    setNotice(null);
                    setNoteDraft({ pageId: page.id, pageTitle: page.title, quote: selection.noteQuote! });
                    setSelection(null);
                  }}
                  className="bg-background"
                >
                  <FilePlus2 className="size-3.5" strokeWidth={1.6} aria-hidden="true" />
                  노트에 담기
                </Button>
              ) : null}
            </div>
          ) : (
            <>
              <ChoiceGroup variant="segment" label="보는 방식" labelHidden options={VIEW_OPTIONS} value={view} onChange={changeView} />
              {lesson && step === 0 && resume > 0 && !hash ? (
                <Button type="button" variant="ghost" className="min-w-0" onClick={(event) => goToStep(resume, event.detail === 0)}>
                  <span className="truncate">
                    이어 보기 · <span className="@max-[748px]/guide:sr-only">{steps[resume]!.title}</span>
                    <span className="tabular-nums @min-[748px]/guide:hidden" aria-hidden="true">{resume + 1} / {steps.length}</span>
                  </span>
                </Button>
              ) : null}
            </>
          )}
        </div>
      ) : null}
      {lesson ? (
        <nav data-keep-topbar="" ref={rowRef} aria-label="레슨 단계" className="guide-steps -mt-7 flex min-w-0 scroll-mt-[var(--guide-top)] items-center gap-3">
          <span className="hidden shrink-0 text-ui tabular-nums text-muted-foreground @min-[748px]/guide:block">{step + 1} / {steps.length}</span>
          <div className="flex w-full min-w-0 items-center @min-[748px]/guide:hidden">
            <Button variant="ghost" size="icon" type="button" aria-label="이전 단계" className="size-11 shrink-0"
              disabled={step === 0} onClick={(event) => goToStep(step - 1, event.detail === 0)}>
              <ChevronLeft className="size-4" aria-hidden="true" />
            </Button>
            <button type="button" ref={stepTrigger} aria-expanded={stepsOpen} aria-controls={stepsId}
              onClick={(event) => {
                setStepsOpen(!stepsOpen);
                if (!stepsOpen && event.detail === 0) {
                  requestAnimationFrame(() => rowRef.current?.querySelector<HTMLButtonElement>('[aria-current="step"]')?.focus());
                }
              }}
              className="flex h-11 min-w-0 flex-1 items-center gap-1.5 bg-muted px-2 text-ui font-medium focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring">
              <span className="shrink-0 tabular-nums">{step + 1} / {steps.length} ·</span>
              <span className="truncate">{steps[step]!.title}</span>
              <ChevronDown className={cn("ml-auto size-4 shrink-0", stepsOpen && "rotate-180")} aria-hidden="true" />
            </button>
            <Button variant="ghost" size="icon" type="button" aria-label="다음 단계" className="size-11 shrink-0"
              disabled={step === steps.length - 1} onClick={(event) => goToStep(step + 1, event.detail === 0)}>
              <ChevronRight className="size-4" aria-hidden="true" />
            </Button>
          </div>
          <div id={stepsId} className={cn("min-w-0 gap-0.5 @min-[748px]/guide:flex @min-[748px]/guide:flex-wrap", stepsOpen ? "flex" : "hidden")}>
            {steps.map((item, order) => {
              const asked = item.blockIds.reduce((count, blockId) => count + (byBlock.get(blockId)?.length ?? 0), 0);
              const tried = item.parts.some((part) => part.kind === "tool" && missions[part.toolId]?.length);
              return (
                <button
                  key={order}
                  type="button"
                  aria-current={order === step ? "step" : undefined}
                  onClick={(event) => goToStep(order, event.detail === 0)}
                  className={cn(
                    "inline-flex min-h-11 shrink-0 max-w-full items-center gap-1.5 px-3 text-left text-ui focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring md:fine-hover:min-h-8",
                    order === step ? "bg-foreground font-medium text-background" : "bg-plate-key text-secondary-foreground hover:bg-plate-key-hi hover:text-foreground",
                  )}
                >
                  <span className="wrap-anywhere">{item.title}</span>
                  {tried && <span className="ml-auto shrink-0 text-xs @min-[748px]/guide:hidden">해 봄</span>}
                  {item.parts.some((part) => part.kind === "tool") && <Hand className="size-3.5 shrink-0" strokeWidth={1.6} role="img" aria-label="실습 있음" />}
                  {asked > 0 ? <span className="tabular-nums">· 질문 {asked}</span> : null}
                </button>
              );
            })}
          </div>
        </nav>
      ) : null}
      <div ref={containerRef} className={GUIDE_READING_CONTENT}>
        <div
          ref={contentRef}
          onClick={(event) => { toggleTaskItem(event.target, false); }}
          onKeyDown={(event) => { if ((event.key === " " || event.key === "Enter") && toggleTaskItem(event.target, true)) event.preventDefault(); }}
          className="[&_li[data-type=taskItem]]:cursor-pointer [&_label[role=checkbox]:focus-visible]:outline-2 [&_label[role=checkbox]:focus-visible]:outline-offset-2 [&_label[role=checkbox]:focus-visible]:outline-ring [&_[data-guide-focus]]:outline-2 [&_[data-guide-focus]]:outline-offset-4 [&_[data-guide-focus]]:outline-ring [&_[data-guide-has-question]]:rounded-sm [&_[data-guide-has-question]]:bg-accent"
        >
          {steps.map((item, stepOrder) => (
            <div key={stepOrder} data-guide-step={stepOrder} hidden={lesson && stepOrder !== step} className={cn(!lesson && stepOrder > 0 && "mt-8")}>
              {item.parts.map((part, order) => (
                <div key={order} className={cn(order > 0 && "mt-6", part.kind === "html" && "max-w-[712px]")}>
                  {part.kind === "tool" ? (
                    <GuideToolHost
                      toolId={part.toolId}
                      headings={item.headings}
                      label={part.label}
                      blockId={part.blockId}
                      expanded={lesson && stepOrder === step}
                      completed={missions[part.toolId] ?? NO_MISSIONS}
                      onMission={completeMission}
                      actorId={readOnly ? undefined : actorId}
                      results={results}
                      onResult={recordResult}
                    />
                  ) : part.kind === "figures" ? <GuideFigureViewer segment={part} />
                    : lesson && part.folds.length > 0 ? (
                      <div className="flex flex-col gap-1">
                        {part.introHtml ? <RichTextContent html={part.introHtml} className="mb-4" /> : null}
                        {part.folds.map((fold, foldOrder) => (
                          <GuideLessonFold key={foldOrder} fold={fold} defaultOpen={foldOrder === 0 && order === 0} />
                        ))}
                      </div>
                    ) : <RichTextContent html={part.html} />}
                </div>
              ))}
            </div>
          ))}
        </div>

        {[...byBlock.entries()].map(([blockId, blockQuestions]) =>
          markerTops[blockId] === undefined ? null : (
            <div key={blockId} className="absolute right-[max(0px,calc(100%-760px))] z-10" style={{ top: markerTops[blockId] }}>
              <button
                type="button"
                aria-expanded={openMarker === blockId}
                aria-label={`이 부분의 질문 ${blockQuestions.length}개 보기`}
                onClick={() => setOpenMarker((current) => (current === blockId ? null : blockId))}
                className="inline-flex h-7 items-center gap-1 px-2 text-xs transition-colors bg-plate-key text-foreground hover:bg-plate-key-hi focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <MessageCircleQuestion className="size-3.5" strokeWidth={1.6} aria-hidden="true" />
                {blockQuestions.length}
              </button>
              {openMarker === blockId ? (
                <div className="portal-menu absolute right-0 top-9 w-72 bg-surface-elevated p-2 shadow-floating">
                  <div className="flex items-center justify-between px-2 pb-1">
                    <p className="text-xs font-medium text-muted-foreground">이 부분의 질문</p>
                    <button
                      type="button"
                      aria-label="닫기"
                      onClick={() => setOpenMarker(null)}
                      className="inline-flex size-7 items-center justify-center text-muted-foreground hover:bg-plate-key focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    >
                      <X className="size-3.5" strokeWidth={1.6} aria-hidden="true" />
                    </button>
                  </div>
                  <ul className="flex flex-col">
                    {blockQuestions.map((question) => (
                      <li key={question.threadId}>
                        <Link
                          href={questionHref(question.threadId)}
                          className="press-row flex flex-col gap-0.5 px-2 py-1.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                        >
                          <span className="truncate text-ui font-medium text-foreground">{question.threadTitle}</span>
                          <span className="flex items-center gap-1.5 text-xs text-muted-foreground">
                            <QnaStatusLabel status={question.status} className="text-xs" />
                            {showStudentNames && question.studentName ? <span>· {question.studentName}</span> : null}
                          </span>
                        </Link>
                      </li>
                    ))}
                  </ul>
                </div>
              ) : null}
            </div>
          ),
        )}

      </div>

      {lesson ? (
        <div className="flex max-w-[760px] flex-wrap items-center justify-between gap-2">
          <Button type="button" variant="ghost" disabled={step === 0} onClick={(event) => goToStep(step - 1, event.detail === 0)}>
            <ChevronLeft className="size-4" strokeWidth={1.6} aria-hidden="true" />
            이전
          </Button>
          <span className="text-ui tabular-nums text-muted-foreground">{step + 1} / {steps.length}</span>
          {step < steps.length - 1 ? (
            <Button type="button" onClick={(event) => goToStep(step + 1, event.detail === 0)} className="max-w-full">
              <span className="truncate">다음: {steps[step + 1]!.title}</span>
              <ChevronRight className="size-4 shrink-0" strokeWidth={1.6} aria-hidden="true" />
            </Button>
          ) : nextPage ? (
            <Link href={guidePagePath(nextPage.id)} className={buttonClassName({ className: "max-w-full" })}>
              <span className="truncate">다음 레슨: {nextPage.title}</span>
              <ChevronRight className="size-4 shrink-0" strokeWidth={1.6} aria-hidden="true" />
            </Link>
          ) : <span />}
        </div>
      ) : null}

      {notice ? (
        <p role="status" className="max-w-[760px] bg-muted px-3.5 py-2.5 text-ui text-foreground">{notice}</p>
      ) : null}

      {showStudentNames || canAsk ? <GuideQuestions
        showStudentNames={showStudentNames}
        canAsk={canAsk}
        onAsk={() => openQuestion({ pageId: page.id, pageTitle: page.title, blockId: null, quote: page.title })}
      >
        {questions.length === 0 ? (
          <p className="px-3.5 text-ui text-secondary-foreground">아직 이 페이지에 남긴 질문이 없습니다.</p>
        ) : (
          <QuestionList
            questions={[...[...byBlock.values()].flat(), ...pageLevel]}
            showStudentNames={showStudentNames}
            questionHref={questionHref}
            onGoToBlock={(blockId) => goToBlock(blockId)}
          />
        )}
      </GuideQuestions> : null}

      {moved.length > 0 ? (
        <section aria-labelledby={movedHeadingId} className="flex max-w-[760px] flex-col gap-3">
          <h2 id={movedHeadingId} className="text-base font-semibold text-foreground">위치가 바뀐 질문</h2>
          <p className="text-ui text-muted-foreground">가이드가 고쳐져 처음 질문한 문단이 지금 본문에 없습니다. 질문할 때 고른 글을 함께 보여 줍니다.</p>
          <QuestionList questions={moved} showStudentNames={showStudentNames} questionHref={questionHref} />
        </section>
      ) : null}

      {canQuote && visible ? <GuideNoteQuoteDialog draft={noteDraft} isAdmin={isAdmin} onClose={() => setNoteDraft(null)} /> : null}

      {canAsk ? (
        <SlidePanel
          open={panelAnchor !== null}
          onOpenChange={(open) => {
            if (!open) setPanelAnchor(null);
          }}
          title="가이드 질문"
          size="xl"
          dismissible={!formBusy}
        >
          {panelAnchor ? (
            <QnaSlideForm
              actorId={actorId}
              spaceLabel="내 스페이스"
              returnTo={returnTo}
              guideAnchor={panelAnchor}
              navigateOnSuccess={false}
              onSuccess={() => {
                setPanelAnchor(null);
                window.getSelection()?.removeAllRanges();
                setNotice("질문을 남겼습니다. 답변이 오면 1:1 질문에서 확인할 수 있습니다.");
              }}
              onClose={() => setPanelAnchor(null)}
              onBusyChange={setFormBusy}
            />
          ) : null}
        </SlidePanel>
      ) : null}
    </div>
  );
}

function QuestionList({
  questions,
  showStudentNames,
  questionHref,
  onGoToBlock,
}: {
  questions: readonly GuideReaderQuestion[];
  showStudentNames: boolean;
  questionHref: (threadId: string) => string;
  onGoToBlock?: (blockId: string) => void;
}) {
  return (
    <ul className="rows-alt flex flex-col">
      {questions.map((question) => (
        <li key={question.threadId} className="flex flex-col gap-1.5 px-4 py-3 md:flex-row md:items-start md:justify-between md:gap-4">
          <div className="flex min-w-0 flex-col gap-1">
            <Link
              href={questionHref(question.threadId)}
              className="truncate text-body font-medium text-foreground touch:min-h-11 touch:leading-[44px] hover:bg-plate-key focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              {question.threadTitle}
            </Link>
            <p className={cn("line-clamp-2 text-ui text-secondary-foreground")}>“{question.quote}”</p>
            <p className="flex flex-wrap items-center gap-1.5 text-xs text-muted-foreground">
              <QnaStatusLabel status={question.status} className="text-xs" />
              {showStudentNames && question.studentName ? <span>· {question.studentName}</span> : null}
            </p>
          </div>
          {onGoToBlock && question.blockId ? (
            <Button type="button" variant="ghost" size="sm" className="self-start" onClick={() => onGoToBlock(question.blockId!)}>
              위치 보기
            </Button>
          ) : null}
        </li>
      ))}
    </ul>
  );
}
