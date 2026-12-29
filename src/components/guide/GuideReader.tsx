"use client";

/**
 * 가이드 읽기 화면 본문. 질문이 걸린 블록 옆에 표시를 두고, 학생이 본문 구간을 고르면 "이 부분 질문"으로
 * 그 위치에 Q&A를 남긴다. 어느 질문을 보여 줄지는 서버가 이미 골랐다(학생 본인·관리자 전체).
 */
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, useId } from "react";
import Link from "@/components/ui/app-link";
import { useTabLocation } from "@/components/app-shell/tabs/tab-location";
import { GUIDE_READING_COLUMN, GUIDE_READING_CONTENT, GuideQuestions } from "./GuideReadingLayout";
import { CircleHelp, FilePlus2, MessageCircleQuestion, X } from "lucide-react";
import { RichTextContent } from "@/components/editor/RichTextContent";
import { GUIDE_FIGURES_SELECTOR, GUIDE_REVEAL_EVENT, GuideFigureViewer } from "@/components/guide/GuideFigureViewer";
import { GuideNoteQuoteDialog, type GuideNoteQuoteDraft } from "@/components/guide/GuideNoteQuoteDialog";
import { QnaStatusLabel } from "@/components/qna/qna-display";
import { QnaSlideForm, type QnaGuideAnchorInput } from "@/components/qna/QnaSlideForm";
import { SlidePanel } from "@/components/student-portal/SlidePanel";
import { Button } from "@/components/ui/button";
import type { QnaStatus } from "@/db/schema";
import { guidePagePath, normalizeGuideQuote } from "@/lib/guide-content";
import { segmentGuideHtml } from "@/lib/guide-figures";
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

type SelectionAnchor = { blockId: string; quote: string; top: number; left: number; noteQuote: CollectedGuideQuote | null };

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

  const segments = useMemo(() => segmentGuideHtml(page.contentHtml), [page.contentHtml]);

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
      const place = block.closest(GUIDE_FIGURES_SELECTOR) ?? block;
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
  }, [visible, measure, page.contentHtml]);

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
      const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      const figures = block.closest(GUIDE_FIGURES_SELECTOR);
      (figures ?? block).scrollIntoView({ block: figures ? "start" : "center", behavior: reduceMotion ? "auto" : "smooth" });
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
  }, [active, hash, page.contentHtml]);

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
      const rect = range.getBoundingClientRect();
      const box = container.getBoundingClientRect();
      // 버튼 묶음 폭: 질문+담기 두 개면 넓게 잡는다(오른쪽 끝을 넘지 않게).
      const buttonsWidth = canAsk && canQuote ? 250 : 140;
      setSelection({
        blockId,
        quote,
        top: Math.max(0, rect.bottom - box.top + 6),
        left: Math.min(Math.max(0, rect.left - box.left), Math.max(0, box.width - buttonsWidth)),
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
    <div className={GUIDE_READING_COLUMN}>
      <div ref={containerRef} className={GUIDE_READING_CONTENT}>
        <div
          ref={contentRef}
          className="[&_[data-guide-focus]]:outline-2 [&_[data-guide-focus]]:outline-offset-4 [&_[data-guide-focus]]:outline-ring [&_[data-guide-has-question]]:rounded-sm [&_[data-guide-has-question]]:bg-accent"
        >
          {segments.map((segment, order) => (
            <div key={order} className={cn(order > 0 && "mt-6", segment.kind === "html" && "max-w-[712px]")}>
              {segment.kind === "html" ? <RichTextContent html={segment.html} /> : <GuideFigureViewer segment={segment} />}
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

        {selecting && selection && (canAsk || selection.noteQuote) ? (
          <div className="absolute z-20 flex gap-2" style={{ top: selection.top, left: selection.left }}>
            {canAsk ? (
              <Button
                type="button"
                size="sm"
                onMouseDown={(event) => event.preventDefault()}
                onClick={() =>
                  openQuestion({ pageId: page.id, pageTitle: page.title, blockId: selection.blockId, quote: selection.quote })
                }
                className="shadow-floating"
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
                className="bg-background shadow-floating"
              >
                <FilePlus2 className="size-3.5" strokeWidth={1.6} aria-hidden="true" />
                노트에 담기
              </Button>
            ) : null}
          </div>
        ) : null}
      </div>

      {notice ? (
        <p role="status" className="max-w-[760px] bg-muted px-3.5 py-2.5 text-ui text-foreground">{notice}</p>
      ) : null}

      <GuideQuestions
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
      </GuideQuestions>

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
