/**
 * 커뮤니티 멘션(@부르기, 2026-12-13 사용자 결정, 캔버스 Mentions1213) — 서버·화면이 함께 쓰는 순수 함수.
 *
 * 멘션 표식은 글 본문(에디터 HTML)과 댓글 HTML 모두 `<span data-mention-id="<계정 id>">@이름</span>`이다.
 * 표식에는 저장 당시 이름을 남기고, 읽을 때는 id로 현재 표시 이름을 찾는다.
 * 댓글 입력은 평문이라 입력 칸에는 "@이름"만 보이고, 고른 사람의 id는 따로 보낸다. 서버가 id를 다시 확인한 뒤
 * 그 사람의 이름("@이름")이 나오는 자리를 표식으로 바꾼다(clientside 이름을 믿지 않는다).
 */

export type MentionCandidate = { id: string; name: string; mentionName?: string; community?: true; role: "student" | "admin" };

/** 입력 칸이 기억하는 고른 사람(이름은 고를 때 본 이름). */
export type PickedMention = { id: string; name: string };

/** 후보 목록에 보이는 최대 인원(사용자 결정). */
export const MENTION_CANDIDATE_LIMIT = 6;
/** @ 다음 이름 거르기 글자 수 한도. 넘으면 목록을 닫는다. */
export const MENTION_QUERY_MAX_LENGTH = 20;
/** 한 글·댓글에서 부를 수 있는 서로 다른 사람 수. D1 bind 한도 아래로 막는다. */
export const MENTION_MAX_PER_TARGET = 50;
/** 댓글 form이 고른 사람 id(JSON 배열)를 담는 칸. */
export const COMMENT_MENTIONS_FIELD = "mentionIds";

export const MENTION_ID_PATTERN = /^[A-Za-z0-9_-]{1,64}$/u;

const CHOSEONG = ["ㄱ", "ㄲ", "ㄴ", "ㄷ", "ㄸ", "ㄹ", "ㅁ", "ㅂ", "ㅃ", "ㅅ", "ㅆ", "ㅇ", "ㅈ", "ㅉ", "ㅊ", "ㅋ", "ㅌ", "ㅍ", "ㅎ"];
const HANGUL_START = 0xac00;
const HANGUL_END = 0xd7a3;

function syllableParts(character: string): { cho: number; jung: number; jong: number } | null {
  const code = character.codePointAt(0) ?? 0;
  if (code < HANGUL_START || code > HANGUL_END) return null;
  const offset = code - HANGUL_START;
  return { cho: Math.floor(offset / 588), jung: Math.floor((offset % 588) / 28), jong: offset % 28 };
}

/** 이름 글자 하나가 거르기 글자 하나에 맞는지. 초성(ㄱ)·조합 중인 받침 없는 글자(기 → 김)도 맞춘다. */
function characterMatches(nameChar: string, queryChar: string, isLastQueryChar: boolean): boolean {
  if (nameChar.toLocaleLowerCase("ko") === queryChar.toLocaleLowerCase("ko")) return true;
  const nameParts = syllableParts(nameChar);
  if (!nameParts) return false;
  const choIndex = CHOSEONG.indexOf(queryChar);
  if (choIndex >= 0) return nameParts.cho === choIndex;
  if (!isLastQueryChar) return false;
  const queryParts = syllableParts(queryChar);
  return queryParts !== null && queryParts.jong === 0 && queryParts.cho === nameParts.cho && queryParts.jung === nameParts.jung;
}

function startsWithQuery(name: string, query: string): boolean {
  const nameChars = [...name];
  const queryChars = [...query];
  if (queryChars.length > nameChars.length) return false;
  return queryChars.every((queryChar, index) => characterMatches(nameChars[index]!, queryChar, index === queryChars.length - 1));
}

/** 이름(또는 이름 안 낱말의 앞)이 거르기 글자로 시작하는지. 빈 거르기는 모두 맞다. */
export function mentionNameMatches(name: string, query: string): boolean {
  const trimmed = query.trim();
  if (!trimmed) return true;
  if (startsWithQuery(name, trimmed)) return true;
  return name.split(/\s+/u).slice(1).some((word) => startsWithQuery(word, trimmed));
}

/** @ 다음 글자로 후보를 거른다. 이름 처음부터 맞는 사람을 먼저, 그다음 낱말 앞이 맞는 사람. 최대 6명. */
export function filterMentionCandidates(
  candidates: readonly MentionCandidate[],
  query: string,
  limit = MENTION_CANDIDATE_LIMIT,
): MentionCandidate[] {
  const trimmed = query.trim();
  if (!trimmed) return candidates.slice(0, limit);
  const leading: MentionCandidate[] = [];
  const inner: MentionCandidate[] = [];
  for (const candidate of candidates) {
    if (startsWithQuery(candidate.name, trimmed)) leading.push(candidate);
    else if (mentionNameMatches(candidate.name, trimmed)) inner.push(candidate);
  }
  return [...leading, ...inner].slice(0, limit);
}

/** 이름순(가나다), 같은 이름이면 id. 서버가 후보를 보낼 때 쓴다. */
export function sortMentionCandidates<T extends { id: string; name: string }>(rows: readonly T[]): T[] {
  return [...rows].sort((a, b) => a.name.localeCompare(b.name, "ko") || a.id.localeCompare(b.id));
}

export type MentionQueryMatch = { start: number; end: number; query: string };

/**
 * 평문 입력에서 커서 바로 앞의 `@거르기`를 찾는다. @ 앞은 글 처음이거나 빈칸이어야 하고, 거르기에는 빈칸·@가 없다.
 * start는 @의 자리, end는 커서 자리다.
 */
export function findMentionQuery(text: string, caret: number): MentionQueryMatch | null {
  const before = text.slice(0, caret);
  const match = /(?:^|\s)@([^\s@]*)$/u.exec(before);
  if (!match) return null;
  const query = match[1] ?? "";
  if ([...query].length > MENTION_QUERY_MAX_LENGTH) return null;
  return { start: caret - query.length - 1, end: caret, query };
}

/** 고른 사람을 넣은 뒤의 입력값과 커서 자리. "@이름 "과 빈칸이 들어간다. */
export function insertMentionText(text: string, match: MentionQueryMatch, name: string): { text: string; caret: number } {
  const inserted = `@${name} `;
  const after = text.slice(match.end);
  // 바로 뒤가 빈칸이면 빈칸을 겹치지 않는다.
  const nextText = `${text.slice(0, match.start)}${inserted}${after.startsWith(" ") ? after.slice(1) : after}`;
  return { text: nextText, caret: match.start + inserted.length };
}

/** 이름이 긴 사람부터(김민 · 김민지가 함께 있으면 김민지를 먼저 맞춘다). */
function longestFirst<T extends { name: string }>(rows: readonly T[]): T[] {
  return [...rows].filter((row) => row.name.length > 0).sort((a, b) => b.name.length - a.name.length);
}

export type MentionSegment = { kind: "text"; text: string } | { kind: "mention"; id: string; name: string };

/**
 * 평문을 글자 조각과 멘션 조각으로 나눈다. 고른 사람의 "@이름"이 나오는 자리만 멘션이다.
 * 같은 이름의 사람이 여럿이면 나오는 순서대로 고른 순서의 사람을 돌려 쓴다.
 */
export function splitMentionText(text: string, mentions: readonly PickedMention[]): MentionSegment[] {
  const byName = new Map<string, string[]>();
  for (const mention of mentions) {
    const ids = byName.get(mention.name);
    if (ids) {
      if (!ids.includes(mention.id)) ids.push(mention.id);
    } else byName.set(mention.name, [mention.id]);
  }
  const names = longestFirst([...byName.keys()].map((name) => ({ name })));
  const used = new Map<string, number>();
  const segments: MentionSegment[] = [];
  let buffer = "";
  let index = 0;
  while (index < text.length) {
    if (text[index] === "@" && (index === 0 || /\s/u.test(text[index - 1]!))) {
      const hit = names.find(({ name }) => text.startsWith(name, index + 1));
      if (hit) {
        const ids = byName.get(hit.name)!;
        const turn = used.get(hit.name) ?? 0;
        used.set(hit.name, turn + 1);
        if (buffer) segments.push({ kind: "text", text: buffer });
        buffer = "";
        segments.push({ kind: "mention", id: ids[turn % ids.length]!, name: hit.name });
        index += hit.name.length + 1;
        continue;
      }
    }
    buffer += text[index];
    index += 1;
  }
  if (buffer) segments.push({ kind: "text", text: buffer });
  return segments;
}

/** 입력값에 아직 남아 있는 고른 사람만(나오는 순서, 한 사람 한 번). form이 보내는 id 목록이다. */
export function activeMentionIds(text: string, mentions: readonly PickedMention[]): string[] {
  const ids: string[] = [];
  for (const segment of splitMentionText(text, mentions)) {
    if (segment.kind === "mention" && !ids.includes(segment.id)) ids.push(segment.id);
  }
  return ids;
}

/** 입력값에 남아 있는 고른 사람만 남긴다(지운 멘션은 잊는다). */
export function prunePickedMentions(text: string, mentions: readonly PickedMention[]): PickedMention[] {
  const active = new Set(activeMentionIds(text, mentions));
  const seen = new Set<string>();
  return mentions.filter((mention) => {
    if (!active.has(mention.id) || seen.has(mention.id)) return false;
    seen.add(mention.id);
    return true;
  });
}

export function escapeMentionHtml(text: string): string {
  return text
    .replace(/&/gu, "&amp;")
    .replace(/</gu, "&lt;")
    .replace(/>/gu, "&gt;")
    .replace(/"/gu, "&quot;")
    .replace(/'/gu, "&#39;");
}

function unescapeHtml(text: string): string {
  return text
    .replace(/&lt;/gu, "<")
    .replace(/&gt;/gu, ">")
    .replace(/&quot;/gu, '"')
    .replace(/&#39;/gu, "'")
    .replace(/&nbsp;/gu, " ")
    .replace(/&amp;/gu, "&");
}

/** 멘션 한 개의 저장 HTML. 에디터 node(renderHTML)와 댓글이 같은 모양을 쓴다. */
export function mentionSpanHtml(id: string, name: string): string {
  return `<span data-mention-id="${escapeMentionHtml(id)}">@${escapeMentionHtml(name)}</span>`;
}

/** 댓글 평문 → 저장 HTML(`<p>` 하나). 고른 사람의 "@이름" 자리만 멘션 표식이고 나머지는 escape한 글자다. */
export function commentHtmlWithMentions(text: string, mentions: readonly PickedMention[]): string {
  const body = splitMentionText(text, mentions)
    .map((segment) => (segment.kind === "text" ? escapeMentionHtml(segment.text) : mentionSpanHtml(segment.id, segment.name)))
    .join("");
  return `<p>${body}</p>`;
}

const MENTION_SPAN_PATTERN = /<span data-mention-id="([A-Za-z0-9_-]{1,64})">@([^<]*)<\/span>/gu;

/**
 * 저장된 댓글 HTML을 고치기 칸의 평문과 고른 사람으로 되돌린다. 멘션 표식은 "@이름"이 된다.
 * 멘션이 없는 예전 댓글은 commentPlainText와 같은 결과다.
 */
export function commentEditableText(html: string): { text: string; mentions: PickedMention[] } {
  const inner = /^<p>([\s\S]*)<\/p>$/u.exec(html)?.[1] ?? html;
  const mentions: PickedMention[] = [];
  const withNames = inner.replace(MENTION_SPAN_PATTERN, (_whole, id: string, label: string) => {
    const name = unescapeHtml(label);
    if (!mentions.some((mention) => mention.id === id)) mentions.push({ id, name });
    return `@${label}`;
  });
  return { text: unescapeHtml(withNames.replace(/<[^>]*>/gu, "")), mentions };
}

/** HTML(글 본문·댓글) 안 멘션 표식의 계정 id(나오는 순서, 한 번씩). 속성 순서·다른 속성과 상관없이 찾는다. */
export function mentionIdsInHtml(html: string): string[] {
  const ids: string[] = [];
  for (const match of html.matchAll(/<span\b[^>]*\bdata-mention-id="([A-Za-z0-9_-]{1,64})"/gu)) {
    if (!ids.includes(match[1]!)) ids.push(match[1]!);
  }
  return ids;
}

/** 보는 사람을 부른 멘션에 표시를 더한다(진한 칩). 정화한 HTML에만 쓴다. */
export function markSelfMentions(html: string, viewerId: string | null | undefined): string {
  if (!viewerId || !MENTION_ID_PATTERN.test(viewerId) || !html.includes("data-mention-id")) return html;
  return html.replaceAll(`data-mention-id="${viewerId}"`, `data-mention-id="${viewerId}" data-mention-self=""`);
}

/** 알림·카드에 쓰는 글의 앞부분(태그를 빼고 빈칸을 하나로). */
export function mentionExcerpt(html: string, limit = 80): string {
  const text = unescapeHtml(html.replace(/<\/(?:p|div|li|h[1-6]|blockquote|pre|tr)>/giu, " ").replace(/<br\s*\/?>/giu, " ").replace(/<[^>]*>/gu, ""))
    .replace(/\s+/gu, " ")
    .trim();
  const characters = [...text];
  return characters.length > limit ? `${characters.slice(0, limit - 1).join("")}…` : text;
}

/** form의 mentionIds 칸(JSON 배열)을 읽는다. 배열이 아니면 null, 모양이 틀린 항목은 버린다(서버가 남은 id를 다시 확인한다). */
export function parseMentionIdsField(value: unknown): string[] | null {
  if (value === null || value === undefined || value === "") return [];
  if (typeof value !== "string" && !Array.isArray(value)) return null;
  let parsed: unknown = value;
  if (typeof value === "string") {
    try {
      parsed = JSON.parse(value);
    } catch {
      return null;
    }
  }
  if (!Array.isArray(parsed)) return null;
  const ids: string[] = [];
  for (const item of parsed) {
    if (typeof item !== "string" || !MENTION_ID_PATTERN.test(item) || ids.includes(item)) continue;
    ids.push(item);
    if (ids.length >= MENTION_MAX_PER_TARGET) break;
  }
  return ids;
}

/** 멘션을 연 자리: 댓글이면 그 댓글(`comment-<id>`, CommentThreads), 글 본문이면 그 글. */
export function mentionHref(mention: { postId: string; commentId: string | null }): string {
  const post = `/community/${encodeURIComponent(mention.postId)}`;
  return mention.commentId ? `${post}#comment-${encodeURIComponent(mention.commentId)}` : post;
}
