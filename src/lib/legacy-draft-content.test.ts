import assert from "node:assert/strict";
import test from "node:test";
import { DOCUMENT_DRAFT_KINDS } from "./form-draft/contract";
import {
  isLegacyArchiveDraft,
  legacyDraftCopyText,
  legacyDraftHtmlToPlainText,
  parseLegacyServerDraftPayload,
  readLegacyDraftContent,
} from "./legacy-draft-content";

test("서버 초안 payload에서 제목과 본문 HTML을 읽는다", () => {
  const payload = JSON.stringify({ version: 1, data: { title: "제목", contentHtml: "<p>본문</p>" } });
  assert.deepEqual(parseLegacyServerDraftPayload(payload), { title: "제목", contentHtml: "<p>본문</p>" });
});

test("깨진 JSON·객체가 아닌 payload는 던지지 않고 빈 내용이다", () => {
  const empty = { title: "", contentHtml: "" };
  assert.deepEqual(parseLegacyServerDraftPayload("{not json"), empty);
  assert.deepEqual(parseLegacyServerDraftPayload("[1]"), empty);
  assert.deepEqual(parseLegacyServerDraftPayload(JSON.stringify({ data: "x" })), empty);
  assert.deepEqual(readLegacyDraftContent(null), empty);
  assert.deepEqual(readLegacyDraftContent({ title: 3, contentHtml: {} }), empty);
});

test("보관함은 실시간 편집으로 옮겨 간 문서 종류의 기기 초안만 이전 초안으로 본다", () => {
  const legacy = DOCUMENT_DRAFT_KINDS.filter((kind) => isLegacyArchiveDraft({ kind, contextId: "new" }));
  assert.deepEqual([...legacy].sort(), ["community-post", "guide-page", "note", "qna-reply", "qna-thread"]);
  // 지금도 폼이 쓰고 되살리는 초안은 보관함에 옛 초안으로 보이지 않는다.
  for (const kind of ["community-comment", "assignment-feedback", "instructor-memo"]) {
    assert.equal(isLegacyArchiveDraft({ kind, contextId: "new" }), false, kind);
  }
  // 설문 form은 커뮤니티 글 종류로 지금도 초안을 둔다.
  for (const contextId of ["survey:new", "survey:id", "survey-response:id"]) {
    assert.equal(isLegacyArchiveDraft({ kind: "community-post", contextId }), false, contextId);
  }
});

test("본문 필드는 contentHtml, content, body, text 순으로 비어 있지 않은 첫 값을 쓴다", () => {
  assert.equal(readLegacyDraftContent({ contentHtml: "  ", content: "<p>c</p>", body: "b" }).contentHtml, "<p>c</p>");
  assert.equal(readLegacyDraftContent({ body: "b", text: "t" }).contentHtml, "b");
});

test("HTML을 줄바꿈이 남는 평문으로 바꾸고 script와 엔티티를 처리한다", () => {
  assert.equal(
    legacyDraftHtmlToPlainText("<p>첫째 &amp; 둘째</p><p>셋째<br>넷째</p><script>alert(1)</script>"),
    "첫째 & 둘째\n셋째\n넷째",
  );
});

test("복사 평문은 제목과 본문 사이에 빈 줄을 두고 빈 쪽은 생략한다", () => {
  assert.equal(legacyDraftCopyText({ title: "제목", contentHtml: "<p>본문</p>" }), "제목\n\n본문");
  assert.equal(legacyDraftCopyText({ title: "", contentHtml: "<p>본문</p>" }), "본문");
  assert.equal(legacyDraftCopyText({ title: "제목", contentHtml: "" }), "제목");
});
