import assert from "node:assert/strict";
import { test, type TestContext } from "node:test";
import React, { act, useEffect, useRef, useState } from "react";
import type { Editor } from "@tiptap/core";
import * as Y from "yjs";
import { trackInsertSelection } from "@/components/editor/EditorInsertPanel";
import { createDocumentDraftKey, serializeFormDraft } from "@/lib/form-draft";
import {
  browser, routerPushes, SlidePanel, LegacyDraftArchive, TiptapEditor, StarterKit, BlockCommandMenu, FileUploader,
  FullEditor, pastedEditorImageFiles, settle, render, button, press, escape, bindPortalMocks,
  portalMocks,
} from "./portal-interaction-fixture";

let {
  requestUpload, completeUpload, abandonUpload,
} = portalMocks;
bindPortalMocks({
  requestUpload: { get: () => requestUpload, set: (value) => { requestUpload = value; } },
  completeUpload: { get: () => completeUpload, set: (value) => { completeUpload = value; } },
  abandonUpload: { get: () => abandonUpload, set: (value) => { abandonUpload = value; } },
});


function mockUploadTransport(context: TestContext) {
  const requests: UploadTransport[] = [];
  class UploadTransport {
    upload = { onprogress: null as ((event: { lengthComputable: boolean; loaded: number; total: number }) => void) | null };
    status = 200;
    onload: (() => void) | null = null;
    onerror: (() => void) | null = null;
    onabort: (() => void) | null = null;
    aborted = false;
    constructor() { requests.push(this); }
    open() {}
    setRequestHeader() {}
    send() {}
    abort() { this.aborted = true; this.onabort?.(); }
  }
  const original = globalThis.XMLHttpRequest;
  Object.defineProperty(globalThis, "XMLHttpRequest", { configurable: true, writable: true, value: UploadTransport });
  context.after(() => {
    globalThis.XMLHttpRequest = original;
    requestUpload = async () => ({ success: false, error: "업로드 테스트 미설정" });
    completeUpload = async () => ({ success: false, error: "업로드 테스트 미설정" });
    abandonUpload = async () => {};
  });
  return requests;
}

async function chooseUploadFile() {
  const input = browser.document.querySelector('input[type="file"]');
  assert.ok(input);
  Object.defineProperty(input, "files", { configurable: true, value: [new browser.File(["fixture"], "fixture.png", { type: "image/png" })] });
  await act(async () => input.dispatchEvent(new browser.Event("change", { bubbles: true })));
}

test("FullEditor는 고른 이미지를 Worker 경로로 올린 뒤 본문에 업로드 주소로 넣고 형식·크기 문제를 알린다", { concurrency: false }, async (context) => {
  const imageId = "30000000-0000-4000-8000-000000000001";
  const changes: string[] = [];
  const requests: { purpose: string; mimeType: string; fileSize: number }[] = [];
  const puts: { url: string; method?: string; contentType?: string }[] = [];
  requestUpload = async (input) => {
    requests.push({ purpose: input.purpose, mimeType: input.mimeType, fileSize: input.fileSize });
    return { success: true, mediaObjectId: imageId, deliveryUrl: `/api/media/${imageId}`, uploadUrl: `/api/media/upload/${imageId}`, uploadContentType: input.mimeType };
  };
  completeUpload = async (id) => ({ success: true, mediaObjectId: id, deliveryUrl: `/api/media/${id}` });
  const originalFetch = globalThis.fetch;
  globalThis.fetch = (async (url: string, init?: RequestInit) => {
    puts.push({ url: String(url), method: init?.method, contentType: new Headers(init?.headers).get("content-type") ?? undefined });
    return new Response(null, { status: 200 });
  }) as typeof fetch;
  context.after(() => {
    globalThis.fetch = originalFetch;
    requestUpload = async () => ({ success: false, error: "업로드 테스트 미설정" });
    completeUpload = async () => ({ success: false, error: "업로드 테스트 미설정" });
  });

  await render(context, <FullEditor initialContent="<p>본문</p>" ariaLabel="본문" onChange={(html) => changes.push(html)} />);
  await act(async () => { await new Promise((resolve) => setTimeout(resolve, 0)); });
  const input = browser.document.querySelector('input[type="file"]');
  assert.ok(input, "이미지 파일 선택 입력이 있다");
  assert.equal(input.getAttribute("accept"), "image/gif,image/jpeg,image/png,image/webp");
  const choose = async (files: File[]) => {
    Object.defineProperty(input, "files", { configurable: true, value: files });
    await act(async () => {
      input.dispatchEvent(new browser.Event("change", { bubbles: true }));
      await new Promise((resolve) => setTimeout(resolve, 260));
    });
  };

  await choose([new browser.File(["png"], "무대 사진.png", { type: "image/png" }) as unknown as File]);
  assert.deepEqual(requests, [{ purpose: "DOCUMENT_IMAGE", mimeType: "image/png", fileSize: 3 }]);
  assert.deepEqual(puts, [{ url: `/api/media/upload/${imageId}`, method: "PUT", contentType: "image/png" }]);
  assert.match(changes.at(-1) ?? "", new RegExp(`<img[^>]+src="/api/media/${imageId}"[^>]*alt="무대 사진"|<img[^>]+alt="무대 사진"[^>]*src="/api/media/${imageId}"`, "u"));

  await choose([new browser.File(["<svg/>"], "vector.svg", { type: "image/svg+xml" }) as unknown as File]);
  assert.equal(requests.length, 1, "허용하지 않는 형식은 서버에 요청하지 않는다");
  assert.match(browser.document.querySelector('[role="status"]')?.textContent ?? "", /JPG, PNG, GIF, WebP/u);

  const oversized = new browser.File(["x"], "big.png", { type: "image/png" }) as unknown as File;
  Object.defineProperty(oversized, "size", { value: 10 * 1024 * 1024 + 1 });
  await choose([oversized]);
  assert.equal(requests.length, 1, "10MB를 넘는 이미지는 서버에 요청하지 않는다");
  assert.match(browser.document.querySelector('[role="status"]')?.textContent ?? "", /10MB/u);
});

test("편집기 Tab은 초점을 밖으로 보내지 않고 문단을 들여쓰며 Shift+Tab으로 내어쓴다", async (context) => {
  const changes: string[] = [];
  await render(context, <FullEditor variant="page" initialContent="<p>첫 줄</p><ul><li><p>항목 1</p></li><li><p>항목 2</p></li></ul>" ariaLabel="본문" onChange={(html) => changes.push(html)} />);
  await act(async () => { await new Promise((resolve) => setTimeout(resolve, 0)); });
  const view = browser.document.querySelector('[contenteditable="true"]')!;
  const press = async (key: string, shiftKey = false) => {
    const event = new browser.KeyboardEvent("keydown", { key, shiftKey, bubbles: true, cancelable: true });
    await act(async () => {
      view.dispatchEvent(event);
      // 본문 HTML은 입력을 조금 모았다가 넘긴다(deferred serializer).
      await new Promise((resolve) => setTimeout(resolve, 400));
    });
    return event;
  };
  const tab = await press("Tab");
  assert.equal(tab.defaultPrevented, true, "Tab이 브라우저 초점 이동으로 가지 않는다");
  assert.match(changes.at(-1) ?? "", /<p data-indent="1">첫 줄<\/p>/u);
  await press("Tab");
  assert.match(changes.at(-1) ?? "", /<p data-indent="2">첫 줄<\/p>/u);
  const back = await press("Tab", true);
  assert.equal(back.defaultPrevented, true);
  assert.match(changes.at(-1) ?? "", /<p data-indent="1">첫 줄<\/p>/u);
});

test("편집기 붙여넣기는 글과 함께 온 미리보기 그림을 올리지 않고 그림만 있을 때 올린다", () => {
  const image = new browser.File(["png"], "shot.png", { type: "image/png" }) as unknown as File;
  assert.equal(pastedEditorImageFiles({ types: ["text/html", "Files"], files: [image] }), null);
  assert.equal(pastedEditorImageFiles({ types: ["text/plain", "Files"], files: [image] }), null);
  assert.deepEqual(pastedEditorImageFiles({ types: ["Files"], files: [image] }), [image]);
  assert.equal(pastedEditorImageFiles({ types: ["Files"], files: [] }), null);
  assert.equal(pastedEditorImageFiles(null), null);
});

function mockEditorImageUpload(context: TestContext) {
  const releases: ((value: Awaited<ReturnType<typeof completeUpload>>) => void)[] = [];
  const abandoned: string[] = [];
  let issued = 0;
  requestUpload = async (input) => {
    issued += 1;
    const id = `30000000-0000-4000-8000-${String(issued).padStart(12, "0")}`;
    return { success: true, mediaObjectId: id, deliveryUrl: `/api/media/${id}`, uploadUrl: `/api/media/upload/${id}`, uploadContentType: input.mimeType };
  };
  completeUpload = async (id) => new Promise((resolve) => {
    releases.push(() => resolve({ success: true, mediaObjectId: id, deliveryUrl: `/api/media/${id}` }));
  });
  abandonUpload = async (id) => { abandoned.push(id); };
  const originalFetch = globalThis.fetch;
  globalThis.fetch = (async () => new Response(null, { status: 200 })) as typeof fetch;
  context.after(() => {
    globalThis.fetch = originalFetch;
    requestUpload = async () => ({ success: false, error: "업로드 테스트 미설정" });
    completeUpload = async () => ({ success: false, error: "업로드 테스트 미설정" });
    abandonUpload = async () => {};
  });
  return { releases, abandoned };
}

async function chooseEditorImage() {
  const input = browser.document.querySelector('input[type="file"]');
  assert.ok(input);
  Object.defineProperty(input, "files", { configurable: true, value: [new browser.File(["png"], "photo.png", { type: "image/png" })] });
  await act(async () => {
    input.dispatchEvent(new browser.Event("change", { bubbles: true }));
    await new Promise((resolve) => setTimeout(resolve, 10));
  });
}

const settleEditor = () => act(async () => { await new Promise((resolve) => setTimeout(resolve, 260)); });

test("FullEditor는 업로드 중 본문이 다른 초안으로 바뀌면 늦게 끝난 이미지를 넣지 않고 버린다", { concurrency: false }, async (context) => {
  const { releases, abandoned } = mockEditorImageUpload(context);
  const changes: string[] = [];
  const uploading: boolean[] = [];
  const screen = (version: number, content: string) => <FullEditor initialContent={content} contentVersion={version} ariaLabel="본문" onChange={(html) => changes.push(html)} onUploadingChange={(value) => uploading.push(value)} />;
  const root = await render(context, screen(0, "<p>초안 A</p>"));
  await settleEditor();
  await chooseEditorImage();
  assert.equal(uploading.at(-1), true, "올리는 동안 상위 form에 알린다");
  await act(async () => root.render(screen(1, "<p>복원한 초안 B</p>")));
  await act(async () => { releases[0]?.(undefined as never); await new Promise((resolve) => setTimeout(resolve, 10)); });
  await settleEditor();
  assert.deepEqual(abandoned, ["30000000-0000-4000-8000-000000000001"]);
  assert.equal(changes.some((html) => html.includes("<img")), false);
  assert.equal(uploading.at(-1), false);
});

test("FullEditor는 잠긴 동안 끝난 업로드를 잠금이 풀린 뒤 넣는다", { concurrency: false }, async (context) => {
  const { releases, abandoned } = mockEditorImageUpload(context);
  const changes: string[] = [];
  const uploading: boolean[] = [];
  const screen = (disabled: boolean) => <FullEditor initialContent="<p>본문</p>" ariaLabel="본문" disabled={disabled} onChange={(html) => changes.push(html)} onUploadingChange={(value) => uploading.push(value)} />;
  const root = await render(context, screen(false));
  await settleEditor();
  await chooseEditorImage();
  await act(async () => root.render(screen(true)));
  await act(async () => { releases[0]?.(undefined as never); await new Promise((resolve) => setTimeout(resolve, 10)); });
  await settleEditor();
  assert.equal(changes.some((html) => html.includes("<img")), false, "잠긴 동안에는 본문을 바꾸지 않는다");
  assert.equal(uploading.at(-1), true, "넣기를 기다리는 동안에도 제출을 막는다");
  await act(async () => root.render(screen(false)));
  await settleEditor();
  assert.match(changes.at(-1) ?? "", /<img[^>]+src="\/api\/media\/30000000-0000-4000-8000-000000000001"/u);
  assert.equal(uploading.at(-1), false);
  assert.deepEqual(abandoned, []);
});

test("공동 편집 FullEditor: 업로드 도중 다른 기기의 복원이 같은 문서에 들어와도 편집기는 그대로이고 업로드 결과가 문서에 들어간다", { concurrency: false }, async (context) => {
  const { releases, abandoned } = mockEditorImageUpload(context);
  const doc = new Y.Doc();
  const remote = new Y.Doc();
  const uploading: boolean[] = [];
  const collaboration = { doc, awareness: null, user: { name: "나", colorIndex: 0 } };
  await render(context, <FullEditor ariaLabel="본문" collaboration={collaboration} onUploadingChange={(value) => uploading.push(value)} />);
  await settleEditor();
  // 처음 내용: 다른 기기(room)에서 온 문단.
  remote.transact(() => {
    const paragraph = new Y.XmlElement("paragraph");
    paragraph.insert(0, [new Y.XmlText("복원 전 본문")]);
    remote.getXmlFragment("default").insert(0, [paragraph]);
  });
  await act(async () => { Y.applyUpdate(doc, Y.encodeStateAsUpdate(remote), "room"); });
  await settleEditor();
  const editorElement = browser.document.querySelector(".ProseMirror");
  assert.ok(editorElement);
  const editor = (editorElement as unknown as { editor: Editor }).editor;
  editor.commands.setTextSelection({ from: 4, to: 5 });
  const selected = trackInsertSelection(editor);
  editor.on("transaction", selected.map);
  const paragraph = remote.getXmlFragment("default").get(0);
  assert.ok(paragraph instanceof Y.XmlElement);
  const run = paragraph.get(0);
  assert.ok(run instanceof Y.XmlText);
  run.insert(0, "앞쪽");
  await act(async () => { Y.applyUpdate(doc, Y.encodeStateAsUpdate(remote, Y.encodeStateVector(doc)), "room"); });
  assert.deepEqual(selected.resolve(), { from: 6, to: 7 }, "앞에 글이 들어와도 선택한 글자를 추적한다");
  await chooseEditorImage();
  assert.equal(uploading.at(-1), true);
  // 업로드 중 복원: 같은 문서에 한 편집으로 들어온다(문단 내용이 바뀜).
  const before = Y.encodeStateVector(remote);
  remote.transact(() => {
    const fragment = remote.getXmlFragment("default");
    fragment.delete(0, fragment.length);
    const paragraph = new Y.XmlElement("paragraph");
    paragraph.insert(0, [new Y.XmlText("복원한 본문")]);
    fragment.insert(0, [paragraph]);
  });
  await act(async () => { Y.applyUpdate(doc, Y.encodeStateAsUpdate(remote, before), "room"); });
  await settleEditor();
  assert.equal(selected.resolve(), null, "선택한 문단이 사라지면 다른 글자에 적용하지 않는다");
  editor.off("transaction", selected.map);
  assert.equal(browser.document.querySelector(".ProseMirror"), editorElement, "편집기를 다시 만들지 않는다");
  await act(async () => { releases[0]?.(undefined as never); await new Promise((resolve) => setTimeout(resolve, 10)); });
  await settleEditor();
  const fragmentXml = doc.getXmlFragment("default").toString();
  assert.match(fragmentXml, /복원한 본문/u, fragmentXml);
  assert.match(fragmentXml, /<image[^>]+\/api\/media\/30000000-0000-4000-8000-000000000001/u, `업로드 결과가 문서에 들어간다: ${fragmentXml}`);
  assert.deepEqual(abandoned, []);
  assert.equal(uploading.at(-1), false);
});

test("공동 편집 FullEditor: 업로드 도중 읽기 권한으로 바뀌면 이미지를 버리지 않고 보류를 안내하며, 편집 권한이 돌아오면 같은 편집기에 넣는다", { concurrency: false }, async (context) => {
  const { releases, abandoned } = mockEditorImageUpload(context);
  const doc = new Y.Doc();
  const uploading: boolean[] = [];
  const collaboration = { doc, awareness: null, user: { name: "나", colorIndex: 0 } };
  const screen = (disabled: boolean) => (
    <FullEditor ariaLabel="본문" collaboration={collaboration} disabled={disabled} onUploadingChange={(value) => uploading.push(value)} />
  );
  const root = await render(context, screen(false));
  await settleEditor();
  const editorElement = browser.document.querySelector(".ProseMirror");
  await chooseEditorImage();
  await act(async () => root.render(screen(true)));
  await act(async () => { releases[0]?.(undefined as never); await new Promise((resolve) => setTimeout(resolve, 10)); });
  await settleEditor();
  assert.doesNotMatch(doc.getXmlFragment("default").toString(), /<image/u, "읽기 동안에는 문서를 바꾸지 않는다");
  const notice = browser.document.querySelector("[data-deferred-images]");
  assert.ok(notice, "보류 안내가 보인다");
  assert.match(notice.textContent ?? "", /아직 넣지 못했습니다/u);
  assert.equal(uploading.at(-1), true, "보류 중에는 이탈 보호·제출 차단을 유지한다");
  await act(async () => root.render(screen(false)));
  await settleEditor();
  assert.equal(browser.document.querySelector(".ProseMirror"), editorElement, "같은 편집기");
  assert.match(doc.getXmlFragment("default").toString(), /<image/u, "권한이 돌아오면 넣는다");
  assert.equal(browser.document.querySelector("[data-deferred-images]"), null);
  assert.deepEqual(abandoned, []);
  assert.equal(uploading.at(-1), false);
});

test("FullEditor는 빈 본문에 여러 장을 차례로 넣어도 앞 이미지를 바꾸지 않는다", { concurrency: false }, async (context) => {
  const { releases } = mockEditorImageUpload(context);
  const changes: string[] = [];
  await render(context, <FullEditor initialContent="" ariaLabel="본문" onChange={(html) => changes.push(html)} />);
  await settleEditor();
  const input = browser.document.querySelector('input[type="file"]');
  assert.ok(input);
  Object.defineProperty(input, "files", { configurable: true, value: [
    new browser.File(["a"], "first.png", { type: "image/png" }),
    new browser.File(["b"], "second.png", { type: "image/png" }),
  ] });
  await act(async () => {
    input.dispatchEvent(new browser.Event("change", { bubbles: true }));
    await new Promise((resolve) => setTimeout(resolve, 10));
  });
  await act(async () => { releases[0]?.(undefined as never); await new Promise((resolve) => setTimeout(resolve, 10)); });
  await act(async () => { releases[1]?.(undefined as never); await new Promise((resolve) => setTimeout(resolve, 10)); });
  await settleEditor();
  const html = changes.at(-1) ?? "";
  const sources = [...html.matchAll(/<img[^>]+src="([^"]+)"/gu)].map((match) => match[1]);
  assert.deepEqual(sources, [
    "/api/media/30000000-0000-4000-8000-000000000001",
    "/api/media/30000000-0000-4000-8000-000000000002",
  ]);
});

for (const waitingAt of ["intent", "complete"] as const) {
  test(`FileUploader는 ${waitingAt} 응답 대기 중 초안을 바꿨다가 돌아와도 이전 응답을 격리한다`, { concurrency: false }, async (context) => {
    const xhrs = mockUploadTransport(context);
    let releaseOldIntent!: (value: Awaited<ReturnType<typeof requestUpload>>) => void;
    let releaseOldComplete!: (value: Awaited<ReturnType<typeof completeUpload>>) => void;
    let releaseNewComplete!: (value: Awaited<ReturnType<typeof completeUpload>>) => void;
    const abandoned: string[] = [];
    const uploaded: string[] = [];
    const errors: string[] = [];
    const busy: boolean[] = [];
    const intent = (id: string) => ({ success: true as const, mediaObjectId: id, deliveryUrl: `/api/media/${id}`, uploadUrl: "https://upload.test/put", uploadContentType: "image/png" });
    let issued = 0;
    requestUpload = async () => {
      issued += 1;
      return issued === 1 && waitingAt === "intent" ? new Promise((resolve) => { releaseOldIntent = resolve; }) : intent(issued === 1 ? "old" : "new");
    };
    completeUpload = async (id) => new Promise((resolve) => { if (id === "old") releaseOldComplete = resolve; else releaseNewComplete = resolve; });
    abandonUpload = async (id) => { abandoned.push(id); };
    const screen = (operation: string) => <FileUploader purpose="QNA_ATTACHMENT" draftOperationId={operation} onUploadComplete={(upload) => uploaded.push(upload.mediaObjectId)} onError={(error) => errors.push(error)} onUploadingChange={(value) => busy.push(value)} />;
    const root = await render(context, screen("draft-a"));
    await chooseUploadFile();
    if (waitingAt === "complete") await act(async () => xhrs[0].onload?.());
    await act(async () => root.render(screen("draft-b")));
    await act(async () => root.render(screen("draft-a")));
    // 돌아온 직후 중단된 이전 요청 때문에 선택 버튼이 잠겨 보이면 안 된다.
    assert.equal(button("파일 선택").disabled, false);
    assert.notEqual(button("파일 선택").getAttribute("aria-busy"), "true");
    await chooseUploadFile();
    await act(async () => xhrs.at(-1)!.onload?.());
    assert.equal(button("업로드 중...").getAttribute("aria-busy"), "true");
    await act(async () => {
      if (waitingAt === "intent") releaseOldIntent(intent("old"));
      else releaseOldComplete({ success: true, mediaObjectId: "old", deliveryUrl: "/api/media/old" });
    });
    assert.deepEqual(abandoned, ["old"]);
    assert.deepEqual(uploaded, []);
    assert.deepEqual(errors, []);
    assert.equal(busy.at(-1), true, "이전 finally가 새 업로드의 busy를 해제하지 않는다");
    assert.equal(button("업로드 중...").getAttribute("aria-busy"), "true");
    assert.equal(xhrs.length, waitingAt === "intent" ? 1 : 2);
    await act(async () => releaseNewComplete({ success: true, mediaObjectId: "new", deliveryUrl: "/api/media/new" }));
    assert.deepEqual(uploaded, ["new"]);
    assert.equal(busy.at(-1), false);
    assert.equal(button("파일 선택").disabled, false);
  });
}

test("FileUploader는 목적 변경 시 PUT을 중단하고 늦은 진행·오류가 새 업로드를 바꾸지 않는다", { concurrency: false }, async (context) => {
  const xhrs = mockUploadTransport(context);
  const abandoned: string[] = [];
  const errors: string[] = [];
  const uploaded: string[] = [];
  let issued = 0;
  requestUpload = async () => ({ success: true, mediaObjectId: String(++issued), deliveryUrl: `/api/media/${issued}`, uploadUrl: "https://upload.test/put", uploadContentType: "image/png" });
  completeUpload = async (id) => ({ success: true, mediaObjectId: id, deliveryUrl: `/api/media/${id}` });
  abandonUpload = async (id) => { abandoned.push(id); };
  const screen = (purpose: "QNA_ATTACHMENT" | "COMMUNITY_POST_AUDIO") => <FileUploader purpose={purpose} draftOperationId="same-draft" onUploadComplete={(upload) => uploaded.push(upload.mediaObjectId)} onError={(error) => errors.push(error)} />;
  const root = await render(context, screen("QNA_ATTACHMENT"));
  await chooseUploadFile();
  await act(async () => root.render(screen("COMMUNITY_POST_AUDIO")));
  assert.equal(xhrs[0].aborted, true);
  await chooseUploadFile();
  await act(async () => {
    xhrs[1].upload.onprogress?.({ lengthComputable: true, loaded: 20, total: 100 });
    xhrs[0].upload.onprogress?.({ lengthComputable: true, loaded: 99, total: 100 });
    xhrs[0].onerror?.();
  });
  assert.equal(browser.document.querySelector('[role="progressbar"]')?.getAttribute("aria-valuenow"), "20");
  assert.deepEqual(errors, []);
  assert.deepEqual(abandoned, ["1"]);
  await act(async () => xhrs[1].onload?.());
  assert.deepEqual(uploaded, ["2"]);
  assert.equal(button("파일 선택").disabled, false);

  let complete!: (value: Awaited<ReturnType<typeof completeUpload>>) => void;
  completeUpload = () => new Promise((resolve) => { complete = resolve; });
  const busy: boolean[] = [];
  await act(async () => root.render(<FileUploader convertAudio purpose="COMMUNITY_POST_AUDIO" draftOperationId="same-draft"
    onUploadComplete={(upload) => uploaded.push(upload.mediaObjectId)} onUploadingChange={(value) => busy.push(value)} />));
  await chooseUploadFile();
  await act(async () => xhrs[2].onload?.());
  await press("업로드 취소");
  assert.equal(busy.at(-1), false);
  assert.equal(button("파일 선택").disabled, false);
  await chooseUploadFile();
  await act(async () => complete({ success: true, mediaObjectId: "3", deliveryUrl: "/api/media/3" }));
  assert.deepEqual(abandoned, ["1", "3"]);
  assert.deepEqual(uploaded, ["2"]);
  assert.equal(busy.at(-1), true);
  await press("업로드 취소");
});

test("FileUploader는 아직 반영되지 않은 전환 렌더 때문에 현재 업로드를 잃지 않는다", { concurrency: false }, async (context) => {
  const xhrs = mockUploadTransport(context);
  const uploaded: string[] = [];
  let releaseComplete!: (value: Awaited<ReturnType<typeof completeUpload>>) => void;
  requestUpload = async () => ({ success: true, mediaObjectId: "current", deliveryUrl: "/api/media/current", uploadUrl: "https://upload.test/put", uploadContentType: "image/png" });
  completeUpload = async () => new Promise((resolve) => { releaseComplete = resolve; });
  const suspended = new Promise<void>(() => {});
  function PendingRoute({ pending }: { pending: boolean }) {
    if (pending) throw suspended;
    return null;
  }
  const screen = (operation: string, pending: boolean) => <React.Suspense fallback={<p>전환 중</p>}>
    <FileUploader purpose="QNA_ATTACHMENT" draftOperationId={operation} onUploadComplete={(upload) => uploaded.push(upload.mediaObjectId)} />
    <PendingRoute pending={pending} />
  </React.Suspense>;
  const root = await render(context, screen("visible-draft", false));
  await chooseUploadFile();
  await act(async () => xhrs[0].onload?.());
  await act(async () => React.startTransition(() => root.render(screen("uncommitted-draft", true))));
  assert.equal(button("업로드 중...").getAttribute("aria-busy"), "true");
  await act(async () => releaseComplete({ success: true, mediaObjectId: "current", deliveryUrl: "/api/media/current" }));
  assert.deepEqual(uploaded, ["current"]);
  assert.equal(button("파일 선택").disabled, false);
});

test("FullEditor 고정 서식 줄은 compact에서 네 칸만 두고, none·bare에서는 없애며 마크다운 전환을 상태 줄이나 상위 자리로 옮긴다", { concurrency: false }, async (context) => {
  const changes: string[] = [];
  const toolbarLabels = () => [...browser.document.querySelectorAll('[role="toolbar"] button')].map((element) => element.getAttribute("aria-label"));
  const root = await render(context, <FullEditor initialContent="<p>본문</p>" ariaLabel="본문" toolbar="compact" onChange={(html) => changes.push(html)} />);
  await settleEditor();
  assert.equal(browser.document.querySelector('[role="toolbar"]')?.getAttribute("aria-label"), "서식");
  assert.deepEqual(toolbarLabels(), ["굵게", "기울임", "목록", "이미지"], "QnaNew 보드의 네 칸만 둔다");
  assert.ok(button("마크다운"), "마크다운 전환은 상태 줄로 옮긴다");
  await act(async () => button("목록").click());
  await settleEditor();
  assert.match(changes.at(-1) ?? "", /<ul/u, "목록 칸은 기존 글머리 목록 동작을 쓴다");

  await act(async () => root.render(<FullEditor initialContent="<p>본문</p>" ariaLabel="본문" toolbar="none" />));
  await settleEditor();
  assert.equal(browser.document.querySelector('[role="toolbar"]'), null, "none은 고정 줄을 그리지 않는다");
  assert.ok(button("마크다운"));
  assert.ok(browser.document.querySelector('input[type="file"]'), "`/` 메뉴의 이미지 올리기가 쓰는 파일 입력은 남는다");

  function BareHarness() {
    const [tools, setTools] = React.useState<HTMLElement | null>(null);
    return (
      <div>
        <FullEditor variant="bare" initialContent="<p>본문</p>" ariaLabel="본문" toolsContainer={tools} />
        <span data-testid="editor-tools" ref={setTools} />
      </div>
    );
  }
  await act(async () => root.render(<BareHarness />));
  await settleEditor();
  const tools = browser.document.querySelector('[data-testid="editor-tools"]');
  assert.equal(browser.document.querySelector('[role="toolbar"]'), null);
  assert.ok(tools?.querySelector('[role="status"]'), "이미지 업로드 상태는 상위 화면이 정한 자리에 둔다");
  assert.equal(tools?.querySelector("button")?.textContent, "마크다운");
});

test("FullEditor는 링크에 커서를 두면 열기 메뉴를 띄우고, 수정은 링크 전체를 골라 새 글자를 넣지 않는다", { concurrency: false }, async (context) => {
  await render(context, <FullEditor initialContent={'<p>앞 <a href="https://example.com/a">참고 글</a> 뒤</p>'} ariaLabel="본문" toolbar="none" />);
  await settleEditor();
  const editor = (browser.document.querySelector(".ProseMirror") as unknown as { editor: Editor }).editor;
  const menu = () => browser.document.querySelector('[role="group"][aria-label="링크"]');
  const wait = () => act(async () => { await new Promise((resolve) => setTimeout(resolve, 200)); });
  await act(async () => { editor.commands.focus(1); });
  await wait();
  assert.equal(menu(), null, "링크 밖에서는 띄우지 않는다");
  await act(async () => { editor.commands.setTextSelection(5); });
  await wait();
  const open = menu()?.querySelector("a");
  assert.equal(open?.getAttribute("href"), "https://example.com/a");
  assert.equal(open?.getAttribute("target"), "_blank");

  await press("링크 수정");
  const input = browser.document.querySelector('[data-editor-insert-panel] input[type="url"]') as unknown as HTMLInputElement | null;
  assert.equal(input?.value, "https://example.com/a", "지금 주소를 채워 연다");
  await press("삽입");
  await settleEditor();
  assert.equal(editor.getText(), "앞 참고 글 뒤", "새 글자를 넣지 않는다");
  assert.match(editor.getHTML(), /href="https:\/\/example.com\/a"[^>]*>참고 글<\/a>/u);
});

test("FileUploader composer 버튼은 클립 아이콘과 '파일 첨부' 이름을 쓰고 업로드 진행을 버튼 아래 막대로 보인다", { concurrency: false }, async (context) => {
  const xhrs = mockUploadTransport(context);
  const uploaded: string[] = [];
  requestUpload = async () => ({ success: true, mediaObjectId: "composer", deliveryUrl: "/api/media/composer", uploadUrl: "https://upload.test/put", uploadContentType: "image/png" });
  completeUpload = async (id) => ({ success: true, mediaObjectId: id, deliveryUrl: `/api/media/${id}` });
  await render(context, <FileUploader purpose="QNA_ATTACHMENT" draftOperationId="composer-draft" label="파일 첨부" trigger="composer" onUploadComplete={(upload) => uploaded.push(upload.mediaObjectId)} />);
  assert.ok(button("파일 첨부").querySelector("svg"), "클립 아이콘이 있다");
  await chooseUploadFile();
  assert.equal(button("업로드 중...").getAttribute("aria-busy"), "true");
  await act(async () => xhrs[0].upload.onprogress?.({ lengthComputable: true, loaded: 40, total: 100 }));
  assert.equal(browser.document.querySelector('[role="progressbar"]')?.getAttribute("aria-valuenow"), "40");
  await act(async () => xhrs[0].onload?.());
  assert.deepEqual(uploaded, ["composer"]);
  assert.equal(button("파일 첨부").disabled, false);
});

test("이전 초안 보관함은 실시간 편집으로 옮겨 간 문서 종류의 기기 초안만 보이고, 지금 폼이 쓰는 댓글 초안은 옛 초안으로 보이지 않는다", async (context) => {
  browser.localStorage.clear();
  context.after(() => browser.localStorage.clear());
  browser.localStorage.setItem(
    createDocumentDraftKey("note", "student-archive", "note-1"),
    serializeFormDraft({ title: "옛 노트 초안", contentHtml: "<p>옛 노트 본문</p>" }),
  );
  browser.localStorage.setItem(
    createDocumentDraftKey("community-comment", "student-archive", "post-1"),
    serializeFormDraft({ content: "지금 쓰는 댓글" }),
  );
  await render(context, <LegacyDraftArchive actorId="student-archive" serverDrafts={[]} />);
  await settle();
  const text = browser.document.body.textContent ?? "";
  assert.match(text, /계정 메뉴의 ‘초안’/u);
  assert.match(text, /옛 노트 초안/u, "실시간 편집으로 옮겨 간 노트의 기기 초안은 보관함에 보인다");
  assert.doesNotMatch(text, /지금 쓰는 댓글/u, "댓글 폼이 지금 되살리는 초안은 보관함에 보이지 않는다");
});

test("editor command popup stays in its dialog and Escape closes only the popup", async (context) => {
  const ready = { editor: null as Editor | null };
  function EditorBody() {
    const host = useRef<HTMLDivElement>(null);
    const [editor, setEditor] = useState<Editor | null>(null);
    useEffect(() => {
      const value = new TiptapEditor({ element: host.current!, extensions: [StarterKit], content: "<p></p>", injectCSS: false });
      ready.editor = value;
      setEditor(value);
      return () => value.destroy();
    }, []);
    return <><div ref={host} />{editor && <BlockCommandMenu editor={editor} />}</>;
  }
  function Harness() {
    const [open, setOpen] = useState(true);
    return <SlidePanel open={open} onOpenChange={setOpen} title="작성"><EditorBody /></SlidePanel>;
  }
  await render(context, <Harness />);
  assert.ok(ready.editor);
  const editor = ready.editor;
  const panel = browser.document.querySelector('[role="dialog"]');
  assert.ok(panel);
  // DOM tests supply geometry; actual clipping and hit testing are checked in the browser.
  context.mock.method(panel, "getBoundingClientRect", () => new browser.DOMRect(360, 0, 640, 768));
  context.mock.method(editor.view, "coordsAtPos", () => ({ left: 420, right: 420, top: 160, bottom: 180 }));
  await act(async () => { editor.view.dom.focus(); editor.commands.insertContent("/"); });
  const menu = browser.document.querySelector('[role="listbox"]');
  assert.ok(menu);
  assert.ok(panel.contains(menu));
  assert.equal(editor.view.dom.getAttribute("aria-controls"), menu.id);
  await act(async () => {
    editor.view.dom.dispatchEvent(new browser.KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true }) as unknown as Event);
  });
  assert.equal(browser.document.querySelector('[role="listbox"]'), null);
  assert.ok(browser.document.querySelector('[role="dialog"]'));
  assert.equal(editor.view.dom.getAttribute("aria-controls"), null);
  await act(async () => { editor.view.dispatch(editor.state.tr); });
  assert.equal(browser.document.querySelector('[role="listbox"]'), null, "a selection refresh must not reopen the dismissed command menu");
  await act(async () => { editor.commands.insertContent("h"); });
  assert.ok(browser.document.querySelector('[role="listbox"]'), "typing a new query opens the command menu again");
  await act(async () => {
    editor.view.dom.dispatchEvent(new browser.KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true }) as unknown as Event);
  });
  await escape();
  assert.equal(browser.document.querySelector('[role="dialog"]'), null);
});

test("편집기 / 메뉴는 한글 조합 중인 키 입력을 입력기에 넘기고 조합이 끝난 뒤의 키에만 반응한다", async (context) => {
  const ready = { editor: null as Editor | null };
  function EditorBody() {
    const host = useRef<HTMLDivElement>(null);
    const [editor, setEditor] = useState<Editor | null>(null);
    useEffect(() => {
      const value = new TiptapEditor({ element: host.current!, extensions: [StarterKit], content: "<p></p>", injectCSS: false });
      ready.editor = value;
      setEditor(value);
      return () => value.destroy();
    }, []);
    return <><div ref={host} />{editor && <BlockCommandMenu editor={editor} />}</>;
  }
  function Harness() {
    const [open, setOpen] = useState(true);
    return <SlidePanel open={open} onOpenChange={setOpen} title="작성"><EditorBody /></SlidePanel>;
  }
  await render(context, <Harness />);
  assert.ok(ready.editor);
  const editor = ready.editor;
  const panel = browser.document.querySelector('[role="dialog"]');
  assert.ok(panel);
  // DOM tests supply geometry; the real input method order is checked in the browser.
  context.mock.method(panel, "getBoundingClientRect", () => new browser.DOMRect(360, 0, 640, 768));
  context.mock.method(editor.view, "coordsAtPos", () => ({ left: 420, right: 420, top: 160, bottom: 180 }));
  await act(async () => { editor.view.dom.focus(); editor.commands.insertContent("/제목"); });
  const activeRow = () => [...browser.document.querySelectorAll('[role="listbox"] [role="option"]')]
    .findIndex((option) => option.getAttribute("aria-selected") === "true");
  const key = async (name: string, isComposing: boolean) => {
    const event = new browser.KeyboardEvent("keydown", { key: name, bubbles: true, cancelable: true, isComposing });
    await act(async () => { editor.view.dom.dispatchEvent(event as unknown as Event); });
    return event.defaultPrevented;
  };
  const composition = (type: "compositionstart" | "compositionend") =>
    act(async () => { editor.view.dom.dispatchEvent(new browser.Event(type, { bubbles: true }) as unknown as Event); });
  assert.equal(activeRow(), 0);

  // macOS Chrome은 조합 중 Enter를 keydown(조합 중) → 확정 → keydown 순서로 두 번 보낸다.
  // 첫 keydown에 블록을 넣으면 확정되는 글자가 그 블록에 한 번 더 들어가고, 둘째 keydown이 줄을 하나 더 만든다.
  await composition("compositionstart");
  assert.equal(await key("ArrowDown", true), false);
  assert.equal(activeRow(), 0, "조합 중 화살표는 줄을 옮기지 않는다");
  assert.equal(await key("Escape", true), false);
  assert.ok(browser.document.querySelector('[role="listbox"]'), "조합 중 Esc는 메뉴를 닫지 않는다");
  assert.ok(browser.document.querySelector('[role="dialog"]'), "메뉴가 열린 동안 조합 중 Esc가 바깥 패널을 닫지 않는다");
  assert.equal(await key("Enter", true), false);
  assert.ok(browser.document.querySelector('[role="listbox"]'), "조합 중 Enter는 블록을 넣지 않는다");
  assert.equal(editor.getText(), "/제목");
  await composition("compositionend");

  assert.equal(await key("ArrowDown", false), true);
  assert.equal(activeRow(), 1);
  assert.equal(await key("ArrowUp", false), true);
  assert.equal(activeRow(), 0);
  assert.equal(await key("Enter", false), true);
  assert.equal(browser.document.querySelector('[role="listbox"]'), null);
  const blocks = editor.getJSON().content ?? [];
  // 제목 뒤 빈 문단은 StarterKit의 TrailingNode가 문서 끝에 두는 것이다.
  assert.deepEqual(blocks.map((node) => node.type), ["heading", "paragraph"], "조합이 끝난 뒤의 Enter 한 번이 맨 위 블록을 넣는다");
  assert.equal(blocks[0]?.attrs?.level, 1);
  assert.equal(editor.state.doc.textContent, "", "확정된 검색어가 넣은 블록에 남지 않는다");
});

test("문서 편집 서식 줄: 편집기가 늦게 그려져도 초점이 들어오면 키보드 높이를 따라가고, 초점이 나가면 지운다", async (context) => {
  const viewport = Object.assign(new browser.EventTarget(), { height: browser.innerHeight, offsetTop: 0 });
  const original = Object.getOwnPropertyDescriptor(browser, "visualViewport");
  Object.defineProperty(browser, "visualViewport", { configurable: true, value: viewport });
  context.after(() => {
    if (original) Object.defineProperty(browser, "visualViewport", original);
    else delete (browser as unknown as { visualViewport?: unknown }).visualViewport;
  });
  const root = browser.document.documentElement;
  await render(context, <FullEditor variant="page" initialContent="<p>짧은 노트</p>" ariaLabel="본문" onChange={() => {}} />);
  await act(async () => { await new Promise((resolve) => setTimeout(resolve, 0)); });
  const editable = browser.document.querySelector('[contenteditable="true"]');
  assert.ok(editable, "편집 영역이 있다");
  await act(async () => { editable.dispatchEvent(new browser.FocusEvent("focusin", { bubbles: true })); });
  assert.equal(root.dataset.editorDock, "", "편집 중 표시(본문 아래 여백)");
  assert.equal(root.style.getPropertyValue("--keyboard-inset"), "0px");
  viewport.height = browser.innerHeight - 300;
  await act(async () => { viewport.dispatchEvent(new browser.Event("resize")); });
  assert.equal(root.style.getPropertyValue("--keyboard-inset"), "300px", "키보드가 가린 높이만큼 올린다");
  await act(async () => { editable.dispatchEvent(new browser.FocusEvent("focusout", { bubbles: true })); });
  assert.equal(root.dataset.editorDock, undefined);
  assert.equal(root.style.getPropertyValue("--keyboard-inset"), "");
});

const PASTED_PNG = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==";

async function pasteIntoEditor(html: string) {
  const dom = browser.document.querySelector(".ProseMirror") as unknown as { editor?: Editor } | null;
  assert.ok(dom?.editor, "편집기가 준비됐다");
  const editor = dom.editor;
  await act(async () => {
    editor.commands.focus("end");
    editor.view.pasteHTML(html, new browser.Event("paste") as unknown as ClipboardEvent);
    await new Promise((resolve) => setTimeout(resolve, 10));
  });
}

test("FullEditor는 붙여넣은 글 속 data 이미지를 본문에 넣지 않고 파일로 올려 넣는다", { concurrency: false }, async (context) => {
  const { releases } = mockEditorImageUpload(context);
  const changes: string[] = [];
  await render(context, <FullEditor copyPastedMedia initialContent="<p>본문</p>" ariaLabel="본문" onChange={(html) => changes.push(html)} />);
  await settleEditor();
  await pasteIntoEditor(`<p>붙여넣은 글</p><img src="${PASTED_PNG}" alt="그림">`);
  await settleEditor();
  assert.ok(changes.at(-1)?.includes("붙여넣은 글"), "글은 바로 들어간다");
  assert.equal(changes.some((html) => html.includes("data:image")), false, "data 이미지는 본문에 들어가지 않는다");
  assert.match(browser.document.body.textContent ?? "", /이미지 1장 올리는 중…/u);
  await act(async () => { releases[0]?.(undefined as never); await new Promise((resolve) => setTimeout(resolve, 10)); });
  await settleEditor();
  assert.match(changes.at(-1) ?? "", /<img[^>]+src="\/api\/media\/30000000-0000-4000-8000-000000000001"/u, "올라간 이미지를 본문에 넣는다");
  assert.equal(changes.some((html) => html.includes("data:image")), false);
  assert.doesNotMatch(browser.document.body.textContent ?? "", /올리는 중/u);

  // 글을 쓰는 도중에 들어온 이미지는 선택된 채로 남지 않는다. 이어서 친 글자가 이미지를 지우면 안 된다.
  const editor = (browser.document.querySelector(".ProseMirror") as unknown as { editor: Editor }).editor;
  assert.equal(editor.state.selection.toJSON().type, "text", "커서는 이미지 뒤에 놓인다");
  await act(async () => {
    const { from, to } = editor.state.selection;
    editor.view.dispatch(editor.state.tr.insertText("이어 쓴 글", from, to));
    await new Promise((resolve) => setTimeout(resolve, 10));
  });
  await settleEditor();
  const continued = changes.at(-1) ?? "";
  assert.match(continued, /<img[^>]+src="\/api\/media\/30000000-0000-4000-8000-000000000001"/u, "이어 써도 이미지는 남는다");
  assert.ok(continued.indexOf("붙여넣은 글") < continued.indexOf("<img") && continued.indexOf("<img") < continued.indexOf("이어 쓴 글"), "붙여넣은 글, 이미지, 이어 쓴 글 순서다");
  const source = "/api/media/30000000-0000-4000-8000-000000000055";
  const transport = globalThis.fetch;
  globalThis.fetch = async (input, init) => input === source
    ? new Response("png", { headers: { "content-type": "image/png", "content-length": "3" } })
    : transport(input, init);
  await pasteIntoEditor(`<p>다른 노트에서</p><img src="${source}">`);
  await settleEditor();
  assert.equal(releases.length, 2);
  const copy = "30000000-0000-4000-8000-000000000002";
  await act(async () => releases[1]({ success: true, mediaObjectId: copy, deliveryUrl: `/api/media/${copy}` }));
  await settleEditor();
  assert.match(editor.getHTML(), /30000000-0000-4000-8000-000000000002/u);
  assert.ok(!editor.getHTML().includes(source), "앞 문서를 영구 삭제해도 새 문서에는 사본만 남는다");
  await pasteIntoEditor('<p>이 노트에서</p><img src="/api/media/30000000-0000-4000-8000-000000000002">');
  assert.equal(releases.length, 2, "이미 본문에 있는 이미지는 다시 올리지 않는다");
  await act(async () => {
    editor.commands.selectAll();
    editor.view.dom.dispatchEvent(new browser.Event("cut", { bubbles: true, cancelable: true }) as unknown as Event);
    editor.commands.clearContent();
  });
  await pasteIntoEditor('<p>옮긴 글</p><img src="/api/media/30000000-0000-4000-8000-000000000002">');
  assert.equal(releases.length, 2, "이 노트에서 잘라낸 이미지는 다시 올리지 않고 그대로 옮긴다");
  assert.match(editor.getHTML(), /옮긴 글[\s\S]*30000000-0000-4000-8000-000000000002/u);
});

test("FullEditor는 고른 이미지를 넣은 뒤 커서를 이미지 뒤에 둬, 이어서 친 글자가 이미지를 지우지 않는다", { concurrency: false }, async (context) => {
  const { releases } = mockEditorImageUpload(context);
  const changes: string[] = [];
  await render(context, <FullEditor initialContent="<p>본문</p>" ariaLabel="본문" onChange={(html) => changes.push(html)} />);
  await settleEditor();
  const editor = (browser.document.querySelector(".ProseMirror") as unknown as { editor: Editor }).editor;
  await act(async () => { editor.commands.focus("end"); });
  await chooseEditorImage();
  await act(async () => { releases[0]?.(undefined as never); await new Promise((resolve) => setTimeout(resolve, 10)); });
  await settleEditor();
  const image = /<img[^>]+src="\/api\/media\/30000000-0000-4000-8000-000000000001"/u;
  assert.match(changes.at(-1) ?? "", image, "올라간 이미지를 본문에 넣는다");
  // 올리는 동안에도 글을 계속 쓴다. 이미지가 선택된 채로 들어오면 다음 글자가 이미지를 지운다.
  assert.equal(editor.state.selection.toJSON().type, "text", "커서는 이미지 뒤에 놓인다");
  await act(async () => {
    const { from, to } = editor.state.selection;
    editor.view.dispatch(editor.state.tr.insertText("이어 쓴 글", from, to));
    await new Promise((resolve) => setTimeout(resolve, 10));
  });
  await settleEditor();
  const continued = changes.at(-1) ?? "";
  assert.match(continued, image, "이어 써도 이미지는 남는다");
  assert.ok(continued.indexOf("본문") < continued.indexOf("<img") && continued.indexOf("<img") < continued.indexOf("이어 쓴 글"), "본문, 이미지, 이어 쓴 글 순서다");
});

test("FullEditor는 주소로 넣은 이미지·영상 뒤에 커서를 둬, 이어서 친 글자가 그 블록을 지우지 않는다", { concurrency: false }, async (context) => {
  const changes: string[] = [];
  await render(context, <FullEditor initialContent="<p>본문</p>" ariaLabel="본문" onChange={(html) => changes.push(html)} />);
  await settleEditor();
  const editor = (browser.document.querySelector(".ProseMirror") as unknown as { editor: Editor }).editor;
  const insertByUrl = async (toolbarLabel: string, url: string) => {
    await act(async () => { editor.commands.focus("end"); });
    await press(toolbarLabel);
    const input = browser.document.querySelector('[data-editor-insert-panel] input[type="url"]');
    assert.ok(input instanceof browser.HTMLInputElement);
    const setter = Object.getOwnPropertyDescriptor(browser.HTMLInputElement.prototype, "value")?.set;
    assert.ok(setter);
    await act(async () => {
      setter.call(input, url);
      input.dispatchEvent(new browser.Event("input", { bubbles: true }));
      input.dispatchEvent(new browser.Event("change", { bubbles: true }));
    });
    await press("삽입");
    await settleEditor();
  };
  const typeText = async (text: string) => {
    await act(async () => {
      const { from, to } = editor.state.selection;
      editor.view.dispatch(editor.state.tr.insertText(text, from, to));
      await new Promise((resolve) => setTimeout(resolve, 10));
    });
    await settleEditor();
  };

  await insertByUrl("이미지 주소로 넣기", "https://example.com/board.png");
  assert.equal(editor.state.selection.toJSON().type, "text", "커서는 이미지 뒤에 놓인다");
  await typeText("이미지 설명");
  assert.match(changes.at(-1) ?? "", /<img[^>]+src="https:\/\/example\.com\/board\.png"/u, "이어 써도 이미지는 남는다");

  await insertByUrl("유튜브 동영상 삽입", "https://www.youtube.com/watch?v=aqz-KE-bpKQ");
  assert.equal(editor.state.selection.toJSON().type, "text", "커서는 영상 뒤에 놓인다");
  await typeText("영상 설명");
  const html = changes.at(-1) ?? "";
  assert.match(html, /aqz-KE-bpKQ/u, "이어 써도 영상은 남는다");
  assert.ok(html.indexOf("board.png") < html.indexOf("이미지 설명") && html.indexOf("이미지 설명") < html.indexOf("aqz-KE-bpKQ") && html.indexOf("aqz-KE-bpKQ") < html.indexOf("영상 설명"), "넣은 순서대로 이어진다");
});

test("FullEditor는 붙여넣은 data 이미지 여러 장을 붙여넣은 순서대로 넣는다", { concurrency: false }, async (context) => {
  const { releases } = mockEditorImageUpload(context);
  const changes: string[] = [];
  await render(context, <FullEditor initialContent="<p>본문</p>" ariaLabel="본문" onChange={(html) => changes.push(html)} />);
  await settleEditor();
  await pasteIntoEditor(`<p>붙여넣은 글</p><img src="${PASTED_PNG}"><img src="${PASTED_PNG}">`);
  await settleEditor();
  for (const index of [0, 1]) {
    await act(async () => { releases[index]?.(undefined as never); await new Promise((resolve) => setTimeout(resolve, 10)); });
    await settleEditor();
  }
  const html = changes.at(-1) ?? "";
  const first = html.indexOf("/api/media/30000000-0000-4000-8000-000000000001");
  const second = html.indexOf("/api/media/30000000-0000-4000-8000-000000000002");
  assert.ok(first !== -1 && second !== -1, "두 장 모두 본문에 들어간다");
  assert.ok(first < second, "먼저 붙여넣은 이미지가 앞에 온다");
});

test("FullEditor는 붙여넣은 data 이미지를 넣지 못하면 몇 장을 왜 못 넣었는지 알린다", { concurrency: false }, async (context) => {
  mockEditorImageUpload(context);
  requestUpload = async () => ({ success: false, error: "저장 공간 오류" });
  const changes: string[] = [];
  await render(context, <FullEditor initialContent="<p>본문</p>" ariaLabel="본문" onChange={(html) => changes.push(html)} />);
  await settleEditor();
  await pasteIntoEditor(`<p>첫 글</p><img src="${PASTED_PNG}"><img src="${PASTED_PNG}">`);
  await settleEditor();
  assert.match(browser.document.body.textContent ?? "", /붙여넣은 이미지 2장을 올리지 못해 뺐습니다\. 이미지 버튼으로 다시 넣어 주세요\./u);
  assert.equal(changes.some((html) => html.includes("<img")), false, "올리지 못한 이미지는 본문에 없다");
  await press("닫기");
  assert.doesNotMatch(browser.document.body.textContent ?? "", /붙여넣은 이미지/u);

  // 형식이 맞지 않는 이미지는 올리지 않고 장수와 까닭을 알린다.
  await pasteIntoEditor('<p>둘째 글</p><img src="data:image/bmp;base64,Qk0=">');
  await settleEditor();
  assert.match(browser.document.body.textContent ?? "", /붙여넣은 이미지 1장을 넣지 못했습니다\./u);
  assert.equal(changes.some((html) => html.includes("data:image")), false);
  assert.ok(changes.at(-1)?.includes("둘째 글"));
});

test("학생 화면은 업로드·제출 잠금 중 브라우저 뒤로 가기를 되돌리고 이동할 수 없다고 알린다", { concurrency: false }, async (context) => {
  const { useBusyNavigationGuard, BUSY_NAVIGATION_MESSAGE } = await import("@/lib/hooks/useBusyNavigationGuard");
  const { PaneHost } = await import("@/components/app-shell/panes/PaneHost");
  const { ServiceWorkerNavigation } = await import("@/components/push/ServiceWorkerNavigation");
  const worker = new browser.EventTarget();
  const prior = Object.getOwnPropertyDescriptor(browser.navigator, "serviceWorker");
  Object.defineProperty(browser.navigator, "serviceWorker", { configurable: true, value: worker });
  context.after(() => {
    if (prior) Object.defineProperty(browser.navigator, "serviceWorker", prior);
    else Reflect.deleteProperty(browser.navigator, "serviceWorker");
  });
  function LockedForm({ locked }: { locked: boolean }) {
    useBusyNavigationGuard(locked);
    return <PaneHost enabled={false} className="app-content"><ServiceWorkerNavigation /></PaneHost>;
  }
  browser.history.replaceState({ page: "list" }, "", "/dashboard/student/qna");
  browser.history.pushState({ page: "form" }, "", "/dashboard/student/qna/new");
  let routerSaw = 0;
  const router = () => { routerSaw += 1; };
  browser.addEventListener("popstate", router);
  context.after(() => browser.removeEventListener("popstate", router));
  const root = await render(context, <LockedForm locked />);
  // 뒤로 가기가 이미 주소를 바꾼 뒤 오는 popstate: 라우터보다 먼저 받아 원래 화면 주소로 되돌린다.
  await act(async () => {
    browser.history.replaceState({ page: "list" }, "", "/dashboard/student/qna");
    browser.dispatchEvent(new browser.PopStateEvent("popstate", { state: { page: "list" } }));
  });
  await act(async () => { await new Promise((resolve) => setTimeout(resolve, 80)); });
  assert.equal(browser.location.pathname, "/dashboard/student/qna/new");
  assert.deepEqual(browser.history.state, { page: "form" });
  assert.equal(routerSaw, 0);
  const status = browser.document.querySelector("[data-busy-navigation-status]");
  assert.equal(status?.textContent, BUSY_NAVIGATION_MESSAGE);
  // 링크 클릭도 막고 같은 안내를 다시 읽힌다.
  const link = browser.document.createElement("a");
  link.href = "/dashboard/student/notes";
  browser.document.body.append(link);
  context.after(() => link.remove());
  status!.textContent = "";
  const click = new browser.MouseEvent("click", { bubbles: true, cancelable: true });
  await act(async () => { link.dispatchEvent(click); await new Promise((resolve) => setTimeout(resolve, 80)); });
  assert.equal(click.defaultPrevented, true);
  assert.equal(status?.textContent, BUSY_NAVIGATION_MESSAGE);
  const notification = new browser.MessageEvent("message", { data: { type: "portal:navigate", url: "/community/notice" } });
  let acknowledgement: unknown;
  Object.defineProperty(notification, "ports", { value: [{ postMessage: (value: unknown) => { acknowledgement = value; } }] });
  const before = routerPushes.length;
  await act(async () => worker.dispatchEvent(notification));
  assert.equal(acknowledgement, "navigated");
  await press("알림 화면 열기");
  assert.equal(routerPushes.length, before);
  // 잠금이 풀리면 뒤로 가기는 그대로 라우터에 간다.
  await act(async () => root.render(<LockedForm locked={false} />));
  await act(async () => { browser.dispatchEvent(new browser.PopStateEvent("popstate", { state: null })); });
  assert.equal(routerSaw, 1);
  assert.equal(routerPushes.length, before);
  await press("알림 화면 열기");
  assert.equal(routerPushes.at(-1), "/community/notice");
});
