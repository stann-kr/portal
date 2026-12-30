/**
 * 가이드 본문을 레슨 단계로 나눈다. 저장된 HTML은 바꾸지 않고 읽을 때만 나눈다.
 * - 단계: h2 하나와 그 아래 글. 첫 h2 앞의 머리글은 첫 단계에 붙인다.
 * - 도구: `#tool-<id>` 링크 하나만 있는 문단 자리에 "직접 해 보기"를 놓는다. 모르는 id는 글로 남긴다.
 * - 접는 글: 한 단계에 h3가 둘 이상이면 레슨 보기에서 h3마다 접는다.
 */
import { defaultTreeAdapter, html, parseFragment, serialize, type DefaultTreeAdapterTypes } from "parse5";
import { segmentGuideHtml, type GuideSegment } from "@/lib/guide-figures";

type Node = DefaultTreeAdapterTypes.ChildNode;
type Element = DefaultTreeAdapterTypes.Element;

export type GuideFold = { title: string; blockId: string | null; bodyHtml: string };
export type GuideLessonPart =
  | Extract<GuideSegment, { kind: "figures" }>
  | { kind: "tool"; toolId: string; label: string; blockId: string | null }
  /** folds가 비어 있지 않으면 introHtml + folds가 html과 같은 글이다. */
  | { kind: "html"; html: string; introHtml: string; folds: GuideFold[] };
export type GuideLessonStep = { title: string; parts: GuideLessonPart[]; blockIds: string[]; headings: string[] };

const isElement = (node: Node): node is Element => defaultTreeAdapter.isElementNode(node);
const tagOf = (node: Node) => (isElement(node) ? defaultTreeAdapter.getTagName(node) : null);
const attr = (node: Node, name: string) => (isElement(node) ? node.attrs.find((item) => item.name === name)?.value ?? null : null);

function textOf(node: Node): string {
  if (defaultTreeAdapter.isTextNode(node)) return defaultTreeAdapter.getTextNodeContent(node);
  return isElement(node) ? defaultTreeAdapter.getChildNodes(node).map(textOf).join("") : "";
}
const cleanText = (node: Node) => textOf(node).replace(/\s+/gu, " ").trim();

function blockIdsOf(node: Node): string[] {
  if (!isElement(node)) return [];
  const own = attr(node, "data-block-id");
  return [...(own ? [own] : []), ...defaultTreeAdapter.getChildNodes(node).flatMap(blockIdsOf)];
}

function topNodes(contentHtml: string): Node[] {
  const root = parseFragment(defaultTreeAdapter.createElement("div", html.NS.HTML, []), contentHtml, {});
  return defaultTreeAdapter.getChildNodes(root).filter((node) => isElement(node) || textOf(node).trim() !== "");
}

function serializeNodes(nodes: readonly Node[]): string {
  const holder = defaultTreeAdapter.createElement("div", html.NS.HTML, []);
  for (const node of nodes) defaultTreeAdapter.appendChild(holder, node);
  return serialize(holder);
}

function readTool(node: Node, toolIds: ReadonlySet<string>): Extract<GuideLessonPart, { kind: "tool" }> | null {
  if (tagOf(node) !== "p") return null;
  const children = defaultTreeAdapter.getChildNodes(node as Element).filter((child) => isElement(child) || textOf(child).trim() !== "");
  if (children.length !== 1 || tagOf(children[0]!) !== "a") return null;
  const toolId = /^#tool-([a-z]+)$/u.exec(attr(children[0]!, "href") ?? "")?.[1];
  return toolId && toolIds.has(toolId)
    ? { kind: "tool", toolId, label: cleanText(node), blockId: attr(node, "data-block-id") }
    : null;
}

/** 목차도 본문과 같은 최상위 문단만 실습으로 센다. */
export function hasGuideTool(contentHtml: string, toolIds: ReadonlySet<string>): boolean {
  return topNodes(contentHtml).some((node) => readTool(node, toolIds) !== null);
}

function foldHtml(segmentHtml: string): Extract<GuideLessonPart, { kind: "html" }> {
  const nodes = topNodes(segmentHtml);
  const starts = nodes.flatMap((node, index) => (tagOf(node) === "h3" ? [index] : []));
  if (starts.length < 2) return { kind: "html", html: segmentHtml, introHtml: segmentHtml, folds: [] };
  return {
    kind: "html",
    html: segmentHtml,
    introHtml: serializeNodes(nodes.slice(0, starts[0])),
    folds: starts.map((start, order) => ({
      title: cleanText(nodes[start]!),
      blockId: attr(nodes[start]!, "data-block-id"),
      bodyHtml: serializeNodes(nodes.slice(start + 1, starts[order + 1])),
    })),
  };
}

export function splitGuideLesson(contentHtml: string, toolIds: ReadonlySet<string>): GuideLessonStep[] {
  const nodes = topNodes(contentHtml);
  const headings = nodes.flatMap((node, index) => (tagOf(node) === "h2" ? [index] : []));
  const starts = headings.length > 0 ? [0, ...headings.slice(1)] : [0];
  return starts.map((start, order) => {
    const stepNodes = nodes.slice(start, starts[order + 1]);
    const parts: GuideLessonPart[] = [];
    let run: Node[] = [];
    const flush = () => {
      if (run.length > 0) {
        for (const segment of segmentGuideHtml(serializeNodes(run))) parts.push(segment.kind === "html" ? foldHtml(segment.html) : segment);
      }
      run = [];
    };
    const title = headings.length > 0 ? cleanText(nodes[headings[order]!]!) : "";
    const blockIds = stepNodes.flatMap(blockIdsOf);
    for (const node of stepNodes) {
      const tool = readTool(node, toolIds);
      if (tool) {
        flush();
        parts.push(tool);
      } else run.push(node);
    }
    flush();
    return { title, parts, blockIds, headings: stepNodes.filter((node) => tagOf(node) === "h3").map(cleanText) };
  });
}

const explanations: Record<string, string> = {
  "new-cue": "큐를 잡는 순서",
  continue: "현재 위치 바의 색과 CUE",
  bar: "한 마디 옮기기",
  break: "SEARCH와 TRACK SEARCH",
  "tempo-128-6": "템포 범위와 최소 조절 폭",
  "fix-two-faults": "소리가 안 날 때",
  recover: "자주 하는 실수",
  "eq-reset-12": "자주 하는 실수",
};

/** 같은 단계 안에서 원고의 소제목이 하나로 정해질 때만 연결한다. */
export function missionExplanation(mission: string, headings: readonly string[]) {
  const title = explanations[mission];
  return title && headings.filter((heading) => heading === title).length === 1 ? title : null;
}
