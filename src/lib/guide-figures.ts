/**
 * 가이드 본문의 장비 그림을 "그림 + 번호 설명" 화면으로 나눈다. 저장된 HTML은 바꾸지 않고 읽을 때만 나눈다.
 * - 바로 이어지는 그림(img + 같은 글의 설명 문단)은 한 묶음이 되어 기종 탭으로 바꿔 본다. 탭 이름은 "이름 · 설명"의 앞부분이다.
 * - 번호 자리가 등록된 그림이면 같은 구역(다음 h2 전)의 "번호" 표까지 곁에 둔다.
 */
import { defaultTreeAdapter, html, parseFragment, serialize, type DefaultTreeAdapterTypes } from "parse5";
import { GUIDE_FIGURE_SPOTS, type GuideFigureSpots } from "@/lib/guide-figure-spots";
import { parseGuideAssetId, GUIDE_ASSET_PATH_PREFIX } from "@/lib/guide-content";

type Node = DefaultTreeAdapterTypes.ChildNode;
type Element = DefaultTreeAdapterTypes.Element;

export type GuideFigure = {
  src: string;
  alt: string;
  label: string;
  caption: string | null;
  blockId: string | null;
  captionBlockId: string | null;
  spots: GuideFigureSpots | null;
};

/** 표 한 줄의 설명. table은 곁에 둔 번호 표 가운데 몇 번째인지다. */
export type GuidePart = { key: string; number: string; name: string; text: string };

export type GuideSegment =
  | { kind: "html"; html: string }
  | { kind: "figures"; figures: GuideFigure[]; companionHtml: string | null; parts: GuidePart[] };

export const guidePartKey = (table: number, number: string) => `${table}:${number}`;

const isElement = (node: Node | undefined): node is Element => node !== undefined && defaultTreeAdapter.isElementNode(node);
const tagOf = (node: Node | undefined) => (isElement(node) ? defaultTreeAdapter.getTagName(node) : null);
const attr = (element: Element, name: string) => element.attrs.find((item) => item.name === name)?.value ?? null;

function textOf(node: Node): string {
  if (defaultTreeAdapter.isTextNode(node)) return defaultTreeAdapter.getTextNodeContent(node);
  return isElement(node) ? defaultTreeAdapter.getChildNodes(node).map(textOf).join("") : "";
}
const cleanText = (node: Node) => textOf(node).replace(/\s+/gu, " ").trim();

function descendants(element: Element, tags: readonly string[]): Element[] {
  return defaultTreeAdapter.getChildNodes(element).filter(isElement).flatMap((child) =>
    tags.includes(defaultTreeAdapter.getTagName(child)) ? [child] : descendants(child, tags));
}

function serializeNodes(nodes: readonly Node[]): string {
  const holder = defaultTreeAdapter.createElement("div", html.NS.HTML, []);
  for (const node of nodes) defaultTreeAdapter.appendChild(holder, node);
  return serialize(holder);
}

/** 첫 머리 칸이 "번호"인 표의 줄. 아니면 null. */
function numberRows(node: Node | undefined): string[][] | null {
  if (tagOf(node) !== "table") return null;
  const rows = descendants(node as Element, ["tr"]).map((row) => descendants(row, ["td", "th"]).map(cleanText));
  return rows[0]?.[0] === "번호" ? rows.slice(1) : null;
}

function readFigure(nodes: readonly Node[], index: number): { figure: GuideFigure; next: number } | null {
  const image = nodes[index];
  if (tagOf(image) !== "img") return null;
  const src = attr(image as Element, "src") ?? "";
  const alt = attr(image as Element, "alt")?.trim() ?? "";
  const assetId = src.startsWith(GUIDE_ASSET_PATH_PREFIX) ? parseGuideAssetId(src.slice(GUIDE_ASSET_PATH_PREFIX.length)) : null;
  const after = nodes[index + 1];
  const captioned = alt !== "" && tagOf(after) === "p" && cleanText(after!) === alt;
  const divider = alt.indexOf(" · ");
  return {
    figure: {
      src,
      alt,
      label: divider > 0 ? alt.slice(0, divider) : alt,
      caption: captioned ? alt : null,
      blockId: attr(image as Element, "data-block-id"),
      captionBlockId: captioned ? attr(after as Element, "data-block-id") : null,
      spots: assetId ? GUIDE_FIGURE_SPOTS[assetId] ?? null : null,
    },
    next: index + (captioned ? 2 : 1),
  };
}

export function segmentGuideHtml(contentHtml: string): GuideSegment[] {
  const root = parseFragment(defaultTreeAdapter.createElement("div", html.NS.HTML, []), contentHtml, {});
  const nodes = defaultTreeAdapter.getChildNodes(root).filter(
    (node) => !(defaultTreeAdapter.isTextNode(node) && !defaultTreeAdapter.getTextNodeContent(node).trim()),
  );
  const readGroup = (start: number) => {
    const figures: GuideFigure[] = [];
    let next = start;
    for (let read = readFigure(nodes, next); read; read = readFigure(nodes, next)) {
      figures.push(read.figure);
      next = read.next;
    }
    // 이름표("이름 · 설명")가 있는 그림 묶음과 번호 자리가 있는 그림만 따로 보인다. 캡처 사진은 본문에 그대로 둔다.
    const special = figures.some((figure) => figure.spots) || (figures.length > 1 && figures.every((figure) => figure.label !== figure.alt));
    return special ? { figures, next } : null;
  };

  const segments: GuideSegment[] = [];
  let plain: Node[] = [];
  const flush = () => {
    if (plain.length > 0) segments.push({ kind: "html", html: serializeNodes(plain) });
    plain = [];
  };
  let index = 0;
  while (index < nodes.length) {
    const group = readGroup(index);
    if (!group) {
      plain.push(nodes[index]!);
      index += 1;
      continue;
    }
    flush();
    index = group.next;
    const parts: GuidePart[] = [];
    let end = index;
    if (group.figures.some((figure) => figure.spots)) {
      let table = 0;
      for (let cursor = index; cursor < nodes.length; cursor += 1) {
        if (["h1", "h2"].includes(tagOf(nodes[cursor]) ?? "") || readGroup(cursor)) break;
        const rows = numberRows(nodes[cursor]);
        if (!rows) continue;
        for (const [number = "", name = "", ...rest] of rows) {
          if (number) parts.push({ key: guidePartKey(table, number), number, name, text: rest.join(" ") });
        }
        table += 1;
        end = cursor + 1;
      }
    }
    segments.push({
      kind: "figures",
      figures: group.figures,
      companionHtml: end > index ? serializeNodes(nodes.slice(index, end)) : null,
      parts,
    });
    index = end;
  }
  flush();
  return segments;
}

/** 저장 HTML은 손대지 않고 읽기 화면의 표에만 적용한다. */
export function guideTableKind(headers: readonly string[]) {
  if (headers.length === 3 && headers[0] === "번호") return "parts";
  return headers.length >= 4 ? "comparison" : "plain";
}
