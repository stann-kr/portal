import assert from "node:assert/strict";
import { test } from "node:test";
import * as Y from "yjs";
import { getSchema } from "@tiptap/core";
import { prosemirrorJSONToYXmlFragment, yXmlFragmentToProsemirror } from "@tiptap/y-tiptap";
import { createFullEditorExtensions } from "@/components/editor/full-editor-extensions";
import { canonicalServerHtml, collabHtmlToPmNode, collabPmNodeToHtml } from "@/lib/collab/server-restore";
import { rewriteMentionSpans, sanitizeHtml } from "@/lib/sanitize-html";
import {
  activeMentionIds,
  commentEditableText,
  commentHtmlWithMentions,
  filterMentionCandidates,
  findMentionQuery,
  insertMentionText,
  markSelfMentions,
  mentionExcerpt,
  mentionHref,
  mentionIdsInHtml,
  mentionNameMatches,
  mentionSpanHtml,
  parseMentionIdsField,
  prunePickedMentions,
  type MentionCandidate,
} from "./mentions";
import { commentPlainText } from "./community-comment";

const people: MentionCandidate[] = [
  { id: "s-kim", name: "김학생", role: "student" },
  { id: "s-minji", name: "김민지", role: "student" },
  { id: "s-park", name: "박학생", role: "student" },
  { id: "s-lee", name: "이래경", role: "student" },
  { id: "admin", name: "Stann", role: "admin" },
  { id: "s-a", name: "가1", role: "student" },
  { id: "s-b", name: "가2", role: "student" },
  { id: "s-c", name: "가3", role: "student" },
  { id: "s-d", name: "가4", role: "student" },
  { id: "s-e", name: "가5", role: "student" },
  { id: "s-f", name: "가6", role: "student" },
  { id: "s-g", name: "가7", role: "student" },
];

test("이름 거르기: 앞글자·초성·조합 중 글자·영문 대소문자, 최대 6명", () => {
  assert.deepEqual(filterMentionCandidates(people, "김").map((person) => person.name), ["김학생", "김민지"]);
  assert.deepEqual(filterMentionCandidates(people, "ㄱㅁ").map((person) => person.name), ["김민지"]);
  assert.deepEqual(filterMentionCandidates(people, "ㅇㄹ").map((person) => person.name), ["이래경"]);
  // 받침 없이 조합 중인 마지막 글자(기)는 받침 있는 이름 글자(김)에 맞는다.
  assert.deepEqual(filterMentionCandidates(people, "기").map((person) => person.name), ["김학생", "김민지"]);
  assert.deepEqual(filterMentionCandidates(people, "st").map((person) => person.name), ["Stann"]);
  assert.equal(filterMentionCandidates(people, "").length, 6, "빈 거르기는 처음 6명");
  assert.equal(filterMentionCandidates(people, "가").length, 6, "맞는 사람이 많아도 6명");
  assert.deepEqual(filterMentionCandidates(people, "최"), []);
  assert.equal(mentionNameMatches("Kim Minji", "min"), true, "이름 안 낱말의 앞도 맞는다");
});

test("평문 입력: 커서 앞 @거르기를 찾고, 고르면 '@이름 '과 빈칸을 넣는다", () => {
  assert.deepEqual(findMentionQuery("좋아요 @김", 6), { start: 4, end: 6, query: "김" });
  assert.deepEqual(findMentionQuery("@", 1), { start: 0, end: 1, query: "" });
  assert.equal(findMentionQuery("mail@example.com", 16), null, "앞이 빈칸이 아니면 멘션이 아니다");
  assert.equal(findMentionQuery("좋아요 @김 학생", 10), null, "빈칸 뒤에는 닫힌다");
  const inserted = insertMentionText("좋아요 @김 내일", { start: 4, end: 6, query: "김" }, "김학생");
  assert.deepEqual(inserted, { text: "좋아요 @김학생 내일", caret: 9 });
});

test("댓글 표식: 고른 사람의 '@이름'만 span이 되고, 고치기 칸으로 되돌리면 같은 평문·사람이 나온다", () => {
  const picked = [{ id: "s-kim", name: "김학생" }, { id: "admin", name: "Stann" }];
  const text = "좋아요 @김학생 <b>&</b> @Stann 장비 @김학생 @없는사람";
  const html = commentHtmlWithMentions(text, picked);
  assert.equal(
    html,
    `<p>좋아요 ${mentionSpanHtml("s-kim", "김학생")} &lt;b&gt;&amp;&lt;/b&gt; ${mentionSpanHtml("admin", "Stann")} 장비 ${mentionSpanHtml("s-kim", "김학생")} @없는사람</p>`,
  );
  assert.deepEqual(mentionIdsInHtml(html), ["s-kim", "admin"], "한 사람은 한 번");
  assert.deepEqual(commentEditableText(html), { text, mentions: picked });
  // 기존 렌더(평문 되돌리기)와도 맞는다: 표식 없는 예전 댓글은 그대로, 표식은 "@이름" 글자.
  assert.equal(commentPlainText("<p>예전 &amp; 댓글</p>"), "예전 & 댓글");
  assert.deepEqual(commentEditableText("<p>예전 &amp; 댓글</p>"), { text: "예전 & 댓글", mentions: [] });
  assert.equal(mentionExcerpt(html), "좋아요 @김학생 <b>&</b> @Stann 장비 @김학생 @없는사람");
  // 정화를 거쳐도 표식이 그대로다(댓글은 RichTextContent로 그린다).
  assert.equal(sanitizeHtml(html), html);
});

test("입력에서 지운 멘션은 보내지 않고, 이름이 겹치면 긴 이름부터 맞춘다", () => {
  const picked = [{ id: "s-kim", name: "김민" }, { id: "s-minji", name: "김민지" }];
  assert.deepEqual(activeMentionIds("@김민지 안녕", picked), ["s-minji"]);
  assert.deepEqual(prunePickedMentions("@김민 안녕 @김민지", picked).map((mention) => mention.id), ["s-kim", "s-minji"]);
  assert.deepEqual(prunePickedMentions("안녕", picked), []);
});

test("form 칸 읽기: 배열이 아니면 null, 모양이 틀린 id는 버리고 한 번씩만", () => {
  assert.deepEqual(parseMentionIdsField(JSON.stringify(["a", "a", "bad id!", 3, "b"])), ["a", "b"]);
  assert.deepEqual(parseMentionIdsField(""), []);
  assert.equal(parseMentionIdsField("{not json"), null);
  assert.equal(parseMentionIdsField(JSON.stringify({ a: 1 })), null);
});

test("정화: data-mention-id는 span의 계정 id 모양만, 다른 속성은 걷는다", () => {
  assert.equal(
    sanitizeHtml('<p><span data-mention-id="s-kim" data-mention-self="" onclick="x()" class="a">@김학생</span></p>'),
    '<p><span data-mention-id="s-kim">@김학생</span></p>',
  );
  assert.equal(sanitizeHtml('<p><span data-mention-id="bad id!">@누구</span></p>'), "<p><span>@누구</span></p>");
  assert.doesNotMatch(sanitizeHtml('<p><a data-mention-id="s-kim" href="https://a.test">x</a></p>'), /data-mention-id/u, "span에만 둔다");
});

test("서버 맞추기: 확인한 사람은 서버 이름으로, 남길 사람은 그대로, 나머지는 표식만 걷는다", () => {
  const source = `<p>${mentionSpanHtml("s-kim", "가짜")} <span data-mention-id="s-old">@예전학생</span> <span data-mention-id="forged"><strong>@누구</strong></span></p>`;
  const rewritten = rewriteMentionSpans(sanitizeHtml(source), (id, label) => (id === "s-kim" ? "김학생" : id === "s-old" ? label : null));
  assert.equal(rewritten, `<p>${mentionSpanHtml("s-kim", "김학생")} ${mentionSpanHtml("s-old", "예전학생")} @누구</p>`);
  assert.equal(rewriteMentionSpans("<p>멘션 없음</p>", () => null), "<p>멘션 없음</p>");
});

test("읽기: 나를 부른 멘션에만 진한 칩 표시를 더한다, 연 자리 주소", () => {
  const html = `<p>${mentionSpanHtml("s-kim", "김학생")} ${mentionSpanHtml("admin", "Stann")}</p>`;
  assert.equal(
    markSelfMentions(html, "s-kim"),
    `<p><span data-mention-id="s-kim" data-mention-self="">@김학생</span> ${mentionSpanHtml("admin", "Stann")}</p>`,
  );
  assert.equal(markSelfMentions(html, null), html);
  assert.equal(markSelfMentions(html, 'x" onclick="'), html, "모양이 틀린 보는 사람 id는 무시");
  assert.equal(mentionHref({ postId: "p 1", commentId: "c1" }), "/community/p%201#comment-c1");
  assert.equal(mentionHref({ postId: "p1", commentId: null }), "/community/p1");
});

test("에디터 멘션 node: 저장 HTML ↔ 편집기 schema ↔ 공동 편집(Yjs) 왕복에서 id·이름이 그대로다", () => {
  const source = `<p>토요일 B룸 ${mentionSpanHtml("s-park", "박학생")} ${mentionSpanHtml("admin", "Stann")} 같이 해요.</p>`;
  const canonical = canonicalServerHtml(source);
  assert.equal(canonical, source, "서버 정규화가 표식을 바꾸지 않는다");
  assert.equal(sanitizeHtml(canonical), canonical);

  const node = collabHtmlToPmNode(source);
  const mentions: unknown[] = [];
  node.descendants((child) => {
    if (child.type.name === "mention") mentions.push({ ...child.attrs });
  });
  assert.deepEqual(mentions, [{ id: "s-park", label: "박학생" }, { id: "admin", label: "Stann" }]);
  assert.equal(node.type.schema.nodes.mention!.isAtom, true, "멘션은 한 덩어리(atom)라 Backspace 한 번에 지워진다");
  assert.equal(node.type.schema.nodes.mention!.isInline, true);

  const schema = getSchema(createFullEditorExtensions());
  const doc = new Y.Doc();
  prosemirrorJSONToYXmlFragment(schema, node.toJSON(), doc.getXmlFragment("default"));
  const copy = new Y.Doc();
  Y.applyUpdate(copy, Y.encodeStateAsUpdate(doc));
  assert.equal(collabPmNodeToHtml(yXmlFragmentToProsemirror(schema, copy.getXmlFragment("default"))), source);

  // 모양이 틀린 id는 node가 받지 않는다(정화가 먼저 걷는다).
  const forged = collabHtmlToPmNode('<p><span data-mention-id="bad id!">@누구</span></p>');
  let forgedMention = false;
  forged.descendants((child) => {
    if (child.type.name === "mention" && child.attrs.id) forgedMention = true;
  });
  assert.equal(forgedMention, false);
});
