import assert from "node:assert/strict";
import { after, before, mock, test, type TestContext } from "node:test";
import { Window } from "happy-dom";
import React, { act } from "react";
import { createRoot, hydrateRoot } from "react-dom/client";
import { renderToReadableStream, renderToString } from "react-dom/server";
import * as Y from "yjs";
import * as syncProtocol from "y-protocols/sync";
import * as encoding from "lib0/encoding";
import * as decoding from "lib0/decoding";
import { isCollabNotifyLive } from "@/components/app-shell/collab-notify-live";
import { createFullEditorExtensions } from "@/components/editor/full-editor-extensions";
import { deriveCreationResourceId } from "@/lib/creation-operation";
import { COLLAB_MESSAGE_CONTROL, COLLAB_MESSAGE_SYNC, COLLAB_RENEW_INTERVAL_MS } from "@/lib/collab/protocol";
import { RoomCore, type RoomSocket, type RoomSocketAttachment, type RoomStorage } from "@/lib/collab/room-core";
import type { UpdateNoteState } from "@/lib/actions/privateNotes";

/**
 * 실시간 공동 편집 통합 테스트. 서버 room(RoomCore)을 같은 프로세스에 두고 가짜 WebSocket으로 이어,
 * 실제 provider·useCollabDocument·자동 저장 선출이 여러 "기기" 사이에서 수렴하는지 본다.
 * 편집기(Tiptap)는 happy-dom에서 돌리지 않고 Y.Doc 본문을 textarea로 보여 주는 stub으로 바꾼다.
 */

type EditorStubProps = { collaboration?: { doc: Y.Doc }; ariaLabel?: string; disabled?: boolean; onUploadingChange?: (uploading: boolean) => void };

/** 화면에 마운트된 편집기 stub의 Y.Doc 목록(기기별로 본문을 직접 바꿀 때 쓴다). */
const mountedDocs: Y.Doc[] = [];
const editorDocs = new WeakMap<HTMLTextAreaElement, Y.Doc>();
const editorUploads = new WeakMap<HTMLTextAreaElement, (uploading: boolean) => void>();
let editorMounts = 0;

function fragmentText(doc: Y.Doc): string {
  return doc
    .getXmlFragment("default")
    .toArray()
    .map((node) => (node instanceof Y.XmlElement ? node.toArray().map((child) => (child instanceof Y.XmlText ? child.toString() : "")).join("") : ""))
    .join("\n");
}

function setFragmentText(doc: Y.Doc, text: string): void {
  doc.transact(() => {
    const fragment = doc.getXmlFragment("default");
    if (fragment.length > 0) fragment.delete(0, fragment.length);
    const paragraph = new Y.XmlElement("paragraph");
    const run = new Y.XmlText();
    paragraph.insert(0, [run]);
    fragment.insert(0, [paragraph]);
    if (text) run.insert(0, text);
  });
}

function EditorStub({ collaboration, ariaLabel = "문서 내용", disabled = false, onUploadingChange }: EditorStubProps) {
  const doc = collaboration?.doc;
  const [value, setValue] = React.useState(() => (doc ? fragmentText(doc) : ""));
  React.useEffect(() => {
    editorMounts += 1;
    return undefined;
  }, []);
  React.useEffect(() => {
    if (!doc) return undefined;
    mountedDocs.push(doc);
    const sync = () => setValue(fragmentText(doc));
    doc.on("update", sync);
    sync();
    return () => {
      doc.off("update", sync);
      const index = mountedDocs.indexOf(doc);
      if (index >= 0) mountedDocs.splice(index, 1);
    };
  }, [doc]);
  return (
    <textarea
      aria-label={ariaLabel}
      ref={(element) => {
        if (element && doc) editorDocs.set(element, doc);
        if (element && onUploadingChange) editorUploads.set(element, onUploadingChange);
      }}
      data-editor-stub=""
      value={value}
      disabled={disabled}
      onChange={(event) => doc && setFragmentText(doc, event.currentTarget.value)}
    />
  );
}

const MockLink = React.forwardRef<HTMLAnchorElement, { href: string | { pathname?: string }; prefetch?: boolean } & Omit<React.AnchorHTMLAttributes<HTMLAnchorElement>, "href">>(
  ({ href, prefetch, ...props }, ref) => <a ref={ref} href={typeof href === "string" ? href : (href.pathname ?? "#")} data-prefetch={prefetch} {...props} />,
);
MockLink.displayName = "MockLink";

mock.module("@radix-ui/react-use-layout-effect", { namedExports: { useLayoutEffect: React.useLayoutEffect } });
mock.module("@/components/editor/FullEditor", { namedExports: { FullEditor: EditorStub, createFullEditorExtensions } });
mock.module("next/link", { defaultExport: MockLink });
// happy-dom has no IndexedDB. Keep the application persistence and parking code,
// and supply the transaction completion at the storage boundary.
/** 기기 보관본(DB 이름 → Yjs 상태). 테스트가 "전에 연 문서"를 만들 때 채운다. */
const deviceCopies = new Map<string, Uint8Array>();
mock.module("y-indexeddb", { namedExports: { IndexeddbPersistence: class {
  constructor(name: string, doc: Y.Doc) {
    const copy = deviceCopies.get(name);
    if (copy) Y.applyUpdate(doc, copy, this);
  }
  whenSynced = Promise.resolve();
  db = { transaction() {
    const transaction = document.createElement("div");
    return Object.assign(transaction, { objectStore: () => ({ add: () => {
      queueMicrotask(() => transaction.dispatchEvent(new Event("complete")));
    } }) });
  } };
  async destroy() {}
} } });
let refreshCount = 0;
let refreshRoute = () => {};
let navigateRoute: (href: string, replace: boolean) => void = () => {};
const testRouter = {
  push: (href: string) => navigateRoute(href, false),
  refresh: () => { refreshCount += 1; refreshRoute(); },
  replace: (href: string) => navigateRoute(href, true),
};
mock.module("next/navigation", {
  namedExports: {
    useRouter: () => testRouter,
    usePathname: () => typeof window === "undefined" ? "/dashboard/notes/note-1" : window.location.pathname,
    useSearchParams: () => new URLSearchParams(typeof window === "undefined" ? "" : window.location.search),
  },
});
mock.module("@/lib/actions/instructorMemos", { namedExports: {
  getInstructorMemo: async () => ({ memoId: null, contentHtml: "", version: 0, updatedAt: null }),
} });
/** 연결된 기기가 시드할 때 읽는 서버 head(lifecycle 포함). 테스트가 노트별로 채운다. */
const seedHeads = new Map<string, { title: string; contentHtml: string; noteDate: Date | null; version: number; lifecycle?: number }>();
/** 0보다 크면 그 횟수만큼 head 조회가 실패한다(복원 뒤 조회 실패 재현). */
let seedFailuresLeft = 0;
const sideSaves: FormData[] = [];
let sideSaveFails = false;
mock.module("@/lib/actions/privateNotes", {
  namedExports: {
    getPrivateNote: async () => null,
    getPrivateNoteHead: async () => null,
    updatePrivateNote: async (id: string, _previous: UpdateNoteState, formData: FormData): Promise<UpdateNoteState> => {
      sideSaves.push(formData);
      if (sideSaveFails) return { error: "옆 노트 저장 실패" };
      return { success: true, note: { id, title: String(formData.get("title")), contentHtml: String(formData.get("contentHtml")), noteDate: null, version: 2 } };
    },
    getPrivateNoteCollabSeed: async (id: string) => {
      if (seedFailuresLeft > 0) {
        seedFailuresLeft -= 1;
        throw new Error("network");
      }
      const head = seedHeads.get(id);
      return head ? { status: "ok", lifecycle: 0, ...head } : { status: "missing" };
    },
  },
});

const referenceNote = {
  id: "past-note",
  studentId: "student-1",
  title: "지난 수업",
  studentName: "김학생",
  noteDate: null,
  createdAt: new Date("2026-12-10T10:00:00Z"),
  updatedAt: new Date("2026-12-10T10:05:00Z"),
};
mock.module("@/lib/actions/noteReferences", {
  namedExports: {
    listNoteReferences: async () => ({ status: "ok", data: { rows: [referenceNote], next: null } }),
    readNoteReference: async () => ({
      status: "ok",
      data: { ...referenceNote, contentHtml: '<p>저장된 지난 수업 본문</p><script>void 0</script><img src="/icons/apple-touch-icon.png" alt="수업 이미지" onerror="void 0">' },
    }),
    openNoteReferenceEditor: async () => ({ status: "ok", data: { ...referenceNote, contentHtml: "<p>지난 수업 본문</p>", version: 1 } }),
  },
});

let NoteEditorForm: typeof import("@/components/notes/NoteEditorForm").NoteEditorForm;
let LiveNoteArticle: typeof import("@/components/notes/LiveNoteArticle").LiveNoteArticle;
let CollabNotifyRefresh: typeof import("@/components/app-shell/CollabNotifyRefresh").CollabNotifyRefresh;
let buildCollabSeedUpdate: typeof import("@/lib/collab/client/seed").buildCollabSeedUpdate;
let collabSeedClientId: typeof import("@/lib/collab/client/seed").collabSeedClientId;
let collabDocHtml: typeof import("@/lib/collab/client/doc-html").collabDocHtml;
let buildCollabRestoreUpdate: typeof import("@/lib/collab/server-restore").buildCollabRestoreUpdate;

before(async () => {
  ({ NoteEditorForm } = await import("@/components/notes/NoteEditorForm"));
  ({ LiveNoteArticle } = await import("@/components/notes/LiveNoteArticle"));
  ({ CollabNotifyRefresh } = await import("@/components/app-shell/CollabNotifyRefresh"));
  ({ buildCollabSeedUpdate, collabSeedClientId } = await import("@/lib/collab/client/seed"));
  ({ collabDocHtml } = await import("@/lib/collab/client/doc-html"));
  ({ buildCollabRestoreUpdate } = await import("@/lib/collab/server-restore"));
  // 운영 간격(2분/10분)은 테스트에서 기다릴 수 없어 이전 간격으로 줄인다. 간격 자체는 별도 테스트가 본다.
  const { COLLAB_ROOM_BACKED_SAVE } = await import("@/lib/collab/client/useCollabAutosave");
  COLLAB_ROOM_BACKED_SAVE.idleMs = 1500;
  COLLAB_ROOM_BACKED_SAVE.maxWaitMs = 10_000;
});

after(() => {
  mock.restoreAll();
});

// ---------------------------------------------------------------------------
// 서버 room + 가짜 WebSocket
// ---------------------------------------------------------------------------

class MemoryStorage implements RoomStorage {
  epoch = 0;
  snapshot: Uint8Array | null = null;
  updates: Uint8Array[] = [];
  load() {
    return { epoch: this.epoch, snapshot: this.snapshot, updates: [...this.updates] };
  }
  appendUpdate(update: Uint8Array) {
    this.updates.push(update);
  }
  replaceWithSnapshot(snapshot: Uint8Array) {
    this.snapshot = snapshot;
    this.updates = [];
  }
  reset(nextEpoch: number) {
    this.epoch = nextEpoch;
    this.snapshot = null;
    this.updates = [];
  }
  setEpoch(epoch: number) {
    this.epoch = epoch;
  }
  setRestoreIntent() {
    // 메모리 room은 기록을 RoomCore 안에만 둔다.
  }
  /** 저장된 상태를 Y.Doc으로 복원한다(서버가 받은 내용 확인용). */
  toDoc(): Y.Doc {
    const doc = new Y.Doc();
    if (this.snapshot) Y.applyUpdate(doc, this.snapshot);
    for (const update of this.updates) Y.applyUpdate(doc, update);
    return doc;
  }
}

function toArrayBuffer(bytes: Uint8Array): ArrayBuffer {
  return bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer;
}

type Room = { core: RoomCore; storage: MemoryStorage; sockets: Set<ServerSocket> };
const rooms = new Map<string, Room>();
const openSockets = new Set<FakeWebSocket>();
/** true면 기기가 보낸 메시지가 room에 닿지 않는다(연결은 열려 있지만 ack가 오지 않는 상태). */
let stalledUplink = false;

function roomFor(key: string): Room {
  let room = rooms.get(key);
  if (!room) {
    const storage = new MemoryStorage();
    const sockets = new Set<ServerSocket>();
    room = { core: new RoomCore(storage, () => [...sockets]), storage, sockets };
    rooms.set(key, room);
  }
  return room;
}

class ServerSocket implements RoomSocket {
  attachment: RoomSocketAttachment | null = null;
  controls: { t: string; code?: string }[] = [];
  constructor(private readonly client: FakeWebSocket) {}
  send(data: Uint8Array | string) {
    const bytes = typeof data === "string" ? new TextEncoder().encode(data) : data;
    const decoder = decoding.createDecoder(bytes);
    if (decoding.readVarUint(decoder) === COLLAB_MESSAGE_CONTROL) {
      this.controls.push(JSON.parse(decoding.readVarString(decoder)) as { t: string; code?: string });
    }
    this.client.deliver(bytes);
  }
  close(code: number, reason: string) {
    this.client.closeFromServer(code, reason);
  }
  getAttachment() {
    return this.attachment;
  }
  setAttachment(value: RoomSocketAttachment) {
    this.attachment = value;
  }
}

/** 브라우저 WebSocket의 필요한 부분만 구현한 가짜. 메시지는 항상 비동기로 ArrayBuffer로 전달한다. */
class FakeWebSocket {
  static readonly CONNECTING = 0;
  static readonly OPEN = 1;
  static readonly CLOSING = 2;
  static readonly CLOSED = 3;
  readyState = 0;
  binaryType = "blob";
  bufferedAmount = 0;
  protocol: string;
  onmessage: ((event: { data: unknown }) => void) | null = null;
  onclose: ((event: { code: number; reason: string }) => void) | null = null;
  onerror: (() => void) | null = null;
  onopen: (() => void) | null = null;
  readonly server: ServerSocket;
  private room: Room | null = null;
  readonly key: string;

  constructor(url: string, protocols: string | string[]) {
    const list = Array.isArray(protocols) ? protocols : [protocols];
    assert.equal(list[0], "portal-collab", "첫 subprotocol은 portal-collab");
    this.protocol = list[0]!;
    const token = JSON.parse(list[1]!) as { key: string; mode: "read" | "write"; userId: string };
    this.key = decodeURIComponent(new URL(url.replace(/^ws/u, "http")).pathname.replace("/api/collab/ws/", ""));
    assert.equal(this.key, token.key);
    this.server = new ServerSocket(this);
    openSockets.add(this);
    setTimeout(() => {
      if (this.readyState !== 0) return;
      this.readyState = FakeWebSocket.OPEN;
      this.room = roomFor(this.key);
      this.room.sockets.add(this.server);
      this.room.core.connect(this.server, { userId: token.userId, mode: token.mode });
      this.onopen?.();
    }, 0);
  }

  deliver(bytes: Uint8Array) {
    const copy = toArrayBuffer(bytes);
    // 실제 WebSocket처럼 서버가 닫기 전에 보낸 메시지는 close보다 먼저 도착한다.
    setTimeout(() => {
      if (this.readyState === FakeWebSocket.OPEN || this.readyState === FakeWebSocket.CLOSING) this.onmessage?.({ data: copy });
    }, 0);
  }

  send(data: ArrayBuffer | Uint8Array) {
    if (this.readyState !== FakeWebSocket.OPEN) throw new Error("socket is not open");
    // 멈춘 연결: 보낸 것처럼 보이지만 room에 닿지 않아 ack가 오지 않는다.
    if (stalledUplink) return;
    const bytes = data instanceof Uint8Array ? new Uint8Array(data) : new Uint8Array(data.slice(0));
    setTimeout(() => {
      if (this.readyState === FakeWebSocket.OPEN) this.room?.core.message(this.server, bytes);
    }, 0);
  }

  close(code = 1000, reason = "") {
    if (this.readyState === FakeWebSocket.CLOSED) return;
    this.readyState = FakeWebSocket.CLOSED;
    this.detach();
    setTimeout(() => this.onclose?.({ code, reason }), 0);
  }

  closeFromServer(code: number, reason: string) {
    if (this.readyState >= FakeWebSocket.CLOSING) return;
    this.readyState = FakeWebSocket.CLOSING;
    this.detach();
    setTimeout(() => {
      this.readyState = FakeWebSocket.CLOSED;
      this.onclose?.({ code, reason });
    }, 0);
  }

  private detach() {
    openSockets.delete(this);
    if (this.room) {
      this.room.core.disconnect(this.server);
      this.room.sockets.delete(this.server);
    }
  }
}

/** 다음 토큰 요청에 줄 응답 정책. 테스트가 바꿔 쓴다. */
let tokenPolicy: { collab: boolean; mode: "read" | "write"; userId: string; displayName: string } = {
  collab: true,
  mode: "write",
  userId: "student-1",
  displayName: "김학생",
};
const tokenRequests: unknown[] = [];
let tokenHandler: ((init?: RequestInit) => Promise<Response>) | undefined;
/** true면 토큰 요청이 네트워크 오류로 끝난다(오프라인). */
let tokenOffline = false;
/** true면 토큰 요청이 401(로그아웃)으로 끝난다. */
let tokenDenied = false;
/** true면 토큰 요청이 410(휴지통)으로 끝난다. */
let tokenTrashed = false;
let secondaryToken: "offline" | "read" | "trashed" | "denied" | null = null;

function fakeFetch(input: RequestInfo | URL, init?: RequestInit): Promise<Response> {
  if (!String(input).endsWith("/api/collab/token")) return Promise.reject(new Error(`unexpected fetch ${String(input)}`));
  if (tokenOffline) return Promise.reject(new TypeError("Failed to fetch"));
  if (tokenDenied) return Promise.resolve(Response.json({ error: "UNAUTHORIZED" }, { status: 401 }));
  if (tokenTrashed) return Promise.resolve(Response.json({ error: "TRASHED" }, { status: 410 }));
  const body = JSON.parse(String(init?.body ?? "{}")) as { key?: string; notePane?: boolean; createNote?: { operationId: string; studentId: string } };
  tokenRequests.push(body);
  if (tokenHandler) return tokenHandler(init);
  if (body.notePane && secondaryToken === "offline") return Promise.reject(new TypeError("Failed to fetch"));
  if (body.notePane && secondaryToken === "trashed") return Promise.resolve(Response.json({ error: "TRASHED" }, { status: 410 }));
  if (body.notePane && secondaryToken === "denied") return Promise.resolve(Response.json({ error: "UNAUTHORIZED" }, { status: 401 }));
  const key =
    body.key ??
    `note:${deriveCreationResourceId(body.createNote!.operationId, JSON.stringify(["private-note", tokenPolicy.userId, body.createNote!.studentId]))}`;
  const { collab, userId, displayName } = tokenPolicy;
  const mode = body.notePane && secondaryToken === "read" ? "read" : tokenPolicy.mode;
  const payload = collab
    ? { collab: true, key, mode, userId, displayName, token: JSON.stringify({ key, mode, userId }), path: `/api/collab/ws/${encodeURIComponent(key)}`, expiresIn: 60 }
    : { collab: false, key, mode, userId, displayName };
  return Promise.resolve(Response.json(payload));
}

// ---------------------------------------------------------------------------
// 브라우저 환경
// ---------------------------------------------------------------------------

const GLOBAL_BINDINGS = [
  "window", "document", "navigator", "CustomEvent", "StorageEvent", "Event", "Node", "Element", "HTMLElement",
  "HTMLFormElement", "HTMLInputElement", "HTMLTextAreaElement", "FormData", "KeyboardEvent", "MutationObserver",
  "getComputedStyle", "requestAnimationFrame", "cancelAnimationFrame", "IS_REACT_ACT_ENVIRONMENT", "React", "fetch", "WebSocket",
] as const;

function installBrowser(browserWindow: Window): () => void {
  const bindings: Record<(typeof GLOBAL_BINDINGS)[number], unknown> = {
    window: browserWindow,
    document: browserWindow.document,
    navigator: browserWindow.navigator,
    CustomEvent: browserWindow.CustomEvent,
    StorageEvent: browserWindow.StorageEvent,
    Event: browserWindow.Event,
    Node: browserWindow.Node,
    Element: browserWindow.Element,
    HTMLElement: browserWindow.HTMLElement,
    HTMLFormElement: browserWindow.HTMLFormElement,
    HTMLInputElement: browserWindow.HTMLInputElement,
    HTMLTextAreaElement: browserWindow.HTMLTextAreaElement,
    FormData: browserWindow.FormData,
    KeyboardEvent: browserWindow.KeyboardEvent,
    MutationObserver: browserWindow.MutationObserver,
    getComputedStyle: browserWindow.getComputedStyle.bind(browserWindow),
    requestAnimationFrame: browserWindow.requestAnimationFrame.bind(browserWindow),
    cancelAnimationFrame: browserWindow.cancelAnimationFrame.bind(browserWindow),
    IS_REACT_ACT_ENVIRONMENT: true,
    React,
    fetch: fakeFetch,
    WebSocket: FakeWebSocket,
  };
  const previous = new Map<string, PropertyDescriptor | undefined>();
  for (const name of GLOBAL_BINDINGS) {
    previous.set(name, Object.getOwnPropertyDescriptor(globalThis, name));
    Object.defineProperty(globalThis, name, { configurable: true, writable: true, value: bindings[name] });
  }
  return () => {
    for (const name of [...GLOBAL_BINDINGS].reverse()) {
      const descriptor = previous.get(name);
      if (descriptor) Object.defineProperty(globalThis, name, descriptor);
      else Reflect.deleteProperty(globalThis, name);
    }
  };
}

type Device = { container: HTMLElement; unmount: () => Promise<void>; rerender: (element: React.ReactElement) => Promise<void> };
type Env = { browserWindow: Window; mount: (element: React.ReactElement) => Promise<Device> };

/** 브라우저 창 하나와 그 안에 "기기"(마운트된 화면)를 여러 개 붙이는 환경. 끝나면 소켓·room을 모두 정리한다. */
function setupBrowser(context: TestContext): Env {
  const browserWindow = new Window({ url: "https://portal.test/dashboard/notes/note-1" });
  const restore = installBrowser(browserWindow);
  mountedDocs.length = 0;
  editorMounts = 0;
  tokenRequests.length = 0;
  tokenHandler = undefined;
  tokenOffline = false;
  tokenDenied = false;
  tokenTrashed = false;
  secondaryToken = null;
  seedFailuresLeft = 0;
  sideSaves.length = 0;
  sideSaveFails = false;
  refreshCount = 0;
  seedHeads.clear();
  deviceCopies.clear();
  tokenPolicy = { collab: true, mode: "write", userId: "student-1", displayName: "김학생" };
  const devices: Device[] = [];
  context.after(async () => {
    for (const device of devices) await device.unmount();
    for (const socket of [...openSockets]) socket.close(1000, "test-end");
    for (const room of rooms.values()) room.core.destroy();
    rooms.clear();
    await new Promise((resolve) => setTimeout(resolve, 10));
    browserWindow.close();
    restore();
  });
  return {
    browserWindow,
    async mount(element) {
      const container = browserWindow.document.createElement("div");
      browserWindow.document.body.append(container);
      const root = createRoot(container as unknown as Element);
      let mounted = true;
      const device: Device = {
        container: container as unknown as HTMLElement,
        unmount: async () => {
          if (!mounted) return;
          mounted = false;
          await act(async () => root.unmount());
        },
        rerender: (next) => act(async () => root.render(next)),
      };
      devices.push(device);
      await act(async () => root.render(element));
      return device;
    },
  };
}

async function waitUntil(condition: () => boolean, timeoutMs: number, message: string): Promise<void> {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    if (condition()) return;
    await act(async () => { await new Promise((resolve) => setTimeout(resolve, 25)); });
  }
  assert.fail(message);
}

function typeInto(env: Env, element: HTMLTextAreaElement, value: string): void {
  const setter = Object.getOwnPropertyDescriptor(env.browserWindow.HTMLTextAreaElement.prototype, "value")?.set;
  assert.ok(setter);
  element.focus();
  setter.call(element, value);
  element.dispatchEvent(new env.browserWindow.Event("input", { bubbles: true, cancelable: true }) as unknown as Event);
  element.dispatchEvent(new env.browserWindow.Event("change", { bubbles: true }) as unknown as Event);
  element.dispatchEvent(new env.browserWindow.KeyboardEvent("keyup", { bubbles: true }) as unknown as Event);
}

const titleOf = (device: Device) => device.container.querySelector<HTMLTextAreaElement>('textarea[name="title"]')!;
const bodyOf = (device: Device) => device.container.querySelector<HTMLTextAreaElement>("textarea[data-editor-stub]");
const formOf = (device: Device) => device.container.querySelector<HTMLFormElement>("form")!;
const FORBIDDEN_CHOOSER_TEXT = /계정 초안|더 최신 서버|서버 최신본 사용|현재 초안으로 계속|이 기기 초안/u;

function assertNoChooser(device: Device, when: string): void {
  assert.doesNotMatch(device.container.textContent ?? "", FORBIDDEN_CHOOSER_TEXT, `${when}: 선택창 문구가 보이면 안 됩니다.`);
}

async function waitReady(device: Device): Promise<void> {
  await waitUntil(
    () => formOf(device).getAttribute("aria-busy") !== "true" && Boolean(bodyOf(device)) && !titleOf(device).disabled,
    4000,
    "노트 편집기가 열려야 합니다.",
  );
}

test("작업 탭 스파이크: hydration·왕복·방문 이력·자동 갱신에서 호스트의 편집 수명을 비교한다", async (context) => {
  const env = setupBrowser(context);
  const { RouteAutoRefresh, ROUTE_AUTO_REFRESH_INTERVAL_MS } = await import("@/components/app-shell/RouteAutoRefresh");
  const { CollabProvider } = await import("@/lib/collab/client/provider");
  const providers = new Set<InstanceType<typeof CollabProvider>>();
  const originalOn = CollabProvider.prototype.on;
  const collect = mock.method(CollabProvider.prototype, "on", function (this: InstanceType<typeof CollabProvider>, ...args: Parameters<typeof originalOn>) {
    providers.add(this);
    return originalOn.apply(this, args);
  });
  context.after(() => { collect.mock.restore(); refreshRoute = () => {}; });
  const note = { id: "note-1", title: "작업 노트", contentHtml: "<p>첫 본문</p>", noteDate: null, version: 1 };
  seedHeads.set(note.id, note);
  const save = async (): Promise<UpdateNoteState> => ({ success: true, note });
  const guidePath = "/dashboard/guide";
  const notePath = "/dashboard/notes/note-1";

  function Shell({ persistent }: { persistent: boolean }) {
    const [path, setPath] = React.useState(notePath);
    const [version, refresh] = React.useReducer((previous: number) => previous + 1, 1);
    React.useEffect(() => {
      const fromHistory = () => setPath(window.location.pathname);
      refreshRoute = refresh;
      window.addEventListener("popstate", fromHistory);
      return () => window.removeEventListener("popstate", fromHistory);
    }, []);
    const navigate = (href: string, replace: boolean) => {
      if (replace) window.history.replaceState(null, "", href);
      else window.history.pushState(null, "", href);
      setPath(href);
    };
    return <>
      <button onClick={() => navigate(guidePath, false)}>가이드 열기</button>
      <button onClick={() => navigate(notePath, true)}>노트 선택</button>
      {(persistent || path === notePath) && (
        <section hidden={path !== notePath}>
          <NoteEditorForm actorId="student-1" note={{ ...note, version }} action={save} />
        </section>
      )}
      <RouteAutoRefresh minGapMs={0} />
    </>;
  }

  const container = document.createElement("div");
  document.body.append(container);
  container.innerHTML = renderToString(<Shell persistent />);
  assert.equal(providers.size, 0, "SSR에는 provider가 없다");
  let root!: ReturnType<typeof hydrateRoot>;
  context.mock.timers.enable({ apis: ["setInterval"] });
  await act(async () => { root = hydrateRoot(container, <Shell persistent />); });
  try {
    await waitUntil(() => Boolean(container.querySelector("[data-editor-stub]") && rooms.get("note:note-1")?.sockets.size === 1), 4000, "직접 진입 연결");
    const original = container.querySelector<HTMLTextAreaElement>("[data-editor-stub]")!;
    const doc = editorDocs.get(original);
    await act(async () => {
      setFragmentText(doc!, "작업 탭 사이에서 남아야 하는 본문");
      container.querySelectorAll("button")[0]!.click();
    });
    const syncHistory = (href: string) => {
      window.history.replaceState(null, "", href);
      window.dispatchEvent(new env.browserWindow.PopStateEvent("popstate") as unknown as Event);
    };
    await act(async () => syncHistory(notePath));
    await act(async () => syncHistory(guidePath));
    await act(async () => container.querySelectorAll("button")[1]!.click());
    await act(async () => testRouter.refresh());
    await act(async () => context.mock.timers.tick(ROUTE_AUTO_REFRESH_INTERVAL_MS));
    assert.ok(refreshCount >= 2);
    assert.equal(container.querySelector("[data-editor-stub]"), original);
    assert.equal(editorDocs.get(original), doc);
    assert.equal(editorMounts, 1);
    assert.equal(providers.size, 1);
    assert.equal(rooms.get("note:note-1")?.sockets.size, 1);
    assert.equal(original.value, "작업 탭 사이에서 남아야 하는 본문");
  } finally {
    context.mock.timers.reset();
    await act(async () => root.unmount());
    container.remove();
  }
});

test("실제 작업 호스트는 새 경로로 이동해도 하나의 provider만 연결하고, 숨은 노트는 쉬었다가 같은 문서로 돌아온다", async (context) => {
  const env = setupBrowser(context);
  const { PaneHost } = await import("@/components/app-shell/panes/PaneHost");
  const { RouteEntry } = await import("@/components/app-shell/tabs/RouteEntry");
  const { NavigationProgress } = await import("@/components/app-shell/NavigationProgress");
  const { deferPaneNavigation } = await import("@/components/app-shell/panes/pane-navigation");
  const { RouteAutoRefresh, ROUTE_AUTO_REFRESH_INTERVAL_MS } = await import("@/components/app-shell/RouteAutoRefresh");
  const { CollabProvider } = await import("@/lib/collab/client/provider");
  const { resolveNoteParent } = await import("@/components/notes/NoteDocumentChrome");
  const providerSeen = new Set<InstanceType<typeof CollabProvider>>();
  const originalOn = CollabProvider.prototype.on;
  const spy = mock.method(CollabProvider.prototype, "on", function (this: InstanceType<typeof CollabProvider>, ...args: Parameters<typeof originalOn>) {
    providerSeen.add(this);
    return originalOn.apply(this, args);
  });
  const notePath = "/dashboard/notes/note-1";
  const guidePath = "/dashboard/guide";
  const note = { id: "note-1", title: "편집하는 노트", contentHtml: "<p>오늘 본문</p>", noteDate: null, version: 1 };
  seedHeads.set(note.id, note);
  const next = { ...note, id: "note-2", title: "다음 작업 노트" };
  const nextPath = "/dashboard/notes/note-2";
  seedHeads.set(next.id, next);
  seedHeads.set(referenceNote.id, { ...referenceNote, contentHtml: "<p>지난 수업 본문</p>", version: 1 });
  const actorId = "student-1";
  const route = {
    kind: "note", pathname: notePath, actorId, readAt: 2,
    data: { note, actorId, action: async (): Promise<UpdateNoteState> => ({ success: true, note }),
      parent: resolveNoteParent("/dashboard/admin"), authorName: "작성자", canTrash: false, canOpenReference: true,
      historyHref: notePath + "/history", updatedLabel: "오늘" },
  } as const;
  const guide = {
    kind: "guide", pathname: guidePath, actorId, readAt: 3, pages: [],
    data: { isAdmin: true },
  } as const;
  const operations: string[] = [];
  let deliverLateGuide = () => {};

  function Shell() {
    const [screen, setScreen] = React.useState({ path: notePath, version: 2 });
    const [lateGuide, setLateGuide] = React.useState(false);
    React.useEffect(() => {
      navigateRoute = (href, replace) => {
        operations.push(replace ? "replace" : "push");
        if (replace) window.history.replaceState(null, "", href);
        else window.history.pushState(null, "", href);
        setScreen({ path: window.location.pathname, version: 2 });
      };
      refreshRoute = () => setScreen((previous) => ({ ...previous, version: previous.version + 1 }));
      deliverLateGuide = () => setLateGuide(true);
    }, []);
    return <>
      <NavigationProgress />
      <button onClick={() => deferPaneNavigation("route", () => testRouter.push(guidePath), undefined, guidePath, undefined, undefined, undefined, "foreground")}>가이드 열기</button>
      <PaneHost className="app-content" enabled workTabsEnabled noteEditingEnabled actorId={actorId} pathname={screen.path}>
        {screen.path === notePath ? <RouteEntry route={{ ...route, readAt: screen.version, data: { ...route.data, note: { ...note, version: screen.version } } }} />
          : screen.path === nextPath ? <RouteEntry route={{ ...route, pathname: nextPath, data: { ...route.data, note: next } }} />
          : screen.path === guidePath ? <RouteEntry route={guide} /> : <p role="alert">화면을 찾을 수 없습니다</p>}
        {lateGuide && screen.path === notePath ? <RouteEntry route={{ ...guide, readAt: 1 }} /> : null}
      </PaneHost>
      <RouteAutoRefresh minGapMs={0} />
    </>;
  }
  context.mock.timers.enable({ apis: ["setInterval"] });
  const device = await env.mount(<Shell />);
  context.after(() => { context.mock.timers.reset(); spy.mock.restore(); refreshRoute = () => {}; navigateRoute = () => {}; });
  await waitUntil(() => Boolean(formOf(device)), 4000, "작업 탭 편집 폼");
  await waitReady(device);
  await waitUntil(() => rooms.get("note:note-1")?.sockets.size === 1, 4000, "편집 노트 room");
  const body = bodyOf(device)!;
  const doc = editorDocs.get(body)!;
  const launch = () => device.container.querySelector<HTMLButtonElement>("button")!.click();
  const clickNoteTab = async () => {
    await act(async () => device.container.querySelector<HTMLButtonElement>(".work-tabs-desktop [data-work-select]")!.click());
    await waitUntil(() => Boolean(noteSocket("note-1")?.readyState === FakeWebSocket.OPEN), 4000, "노트가 기존 provider에서 재연결됨");
  };

  await act(async () => { setFragmentText(doc, "보존할 한글 입력"); launch(); });
  assert.deepEqual(operations, ["push"]);
  assert.equal(rooms.get("note:note-1")?.sockets.size, 0);
  assert.ok(body.closest("[hidden][inert]"));
  await act(async () => {
    launch(); // 이미 열린 작업을 다시 선택해도 작업과 editor 인스턴스가 늘지 않는다.
    context.mock.timers.tick(ROUTE_AUTO_REFRESH_INTERVAL_MS);
  });
  assert.equal(device.container.querySelectorAll(".work-tabs-desktop [data-work-select]").length, 2);
  await clickNoteTab();
  assert.equal(operations.at(-1), "replace");
  assert.equal(bodyOf(device), body);
  assert.equal(editorDocs.get(body), doc);
  assert.equal(providerSeen.size, 1);
  assert.equal(body.value, "보존할 한글 입력");
  await act(async () => testRouter.refresh());
  await act(async () => deliverLateGuide());
  assert.equal(device.container.querySelector(".work-tabs-desktop [aria-current='page']")?.textContent, "편집하는 노트");
  assert.equal(device.container.querySelectorAll(".work-tabs-desktop [data-work-select]").length, 2);
  assert.equal(bodyOf(device), body);
  assert.equal(providerSeen.size, 1);
  await act(async () => testRouter.push("/dashboard/guide/missing"));
  assert.equal(device.container.querySelector('[role="alert"]')?.textContent, "화면을 찾을 수 없습니다");
  await clickNoteTab();
  assert.equal(providerSeen.size, 1);
  assert.equal(bodyOf(device), body);
  assert.equal(rooms.get("note:note-1")?.sockets.size, 1);

  await waitUntil(() => device.container.querySelector("form[data-collab-status]")?.getAttribute("data-collab-status") === "connected", 4000, "재연결 동기화 완료");
  await act(async () => launch());
  await act(async () => device.container.querySelector<HTMLButtonElement>('.work-tabs-desktop button[aria-label="편집하는 노트 탭 닫기"]')!.click());
  assert.equal(bodyOf(device), null);
  assert.equal(rooms.get("note:note-1")?.sockets.size, 0);
  await act(async () => testRouter.push(notePath));
  await waitUntil(() => Boolean(bodyOf(device)), 4000, "노트 다시 열기");
  const primaryAgain = bodyOf(device)!;
  const auxiliary = await openAuxiliaryEditor(device);
  assert.equal(openSockets.size, 2);
  await act(async () => launch());
  assert.equal(openSockets.size, 0);
  await act(async () => testRouter.push(notePath));
  await waitUntil(() => openSockets.size === 2, 4000, "가이드에서 같은 노트 쌍으로 복귀");
  assert.equal(bodyOf(device), primaryAgain);
  assert.ok(auxiliary.isConnected);
  await act(async () => launch());
  await act(async () => testRouter.push(nextPath));
  await waitUntil(() => Boolean(noteSocket(next.id)) && !primaryAgain.isConnected && mountedDocs.length === 2, 5000, "오래된 숨은 노트 저장 뒤 세 번째 편집기");
  assert.ok(auxiliary.isConnected, "최근에 연 보조 실시간 노트는 유지");
  assert.equal(mountedDocs.length, 2);
  assert.ok(device.container.querySelectorAll(".work-tabs-desktop [data-work-select]").length >= 3);

});

test("편집 직후 숨은 작업 닫기와 로그아웃에서 실제 노트 저장을 마친다", async (context) => {
  setupBrowser(context);
  const { PaneHost } = await import("@/components/app-shell/panes/PaneHost");
  const { RouteEntry } = await import("@/components/app-shell/tabs/RouteEntry");
  const { NavigationProgress } = await import("@/components/app-shell/NavigationProgress");
  const { deferPaneNavigation } = await import("@/components/app-shell/panes/pane-navigation");
  const { RouteAutoRefresh } = await import("@/components/app-shell/RouteAutoRefresh");
  const { CollabProvider } = await import("@/lib/collab/client/provider");
  const { resolveNoteParent } = await import("@/components/notes/NoteDocumentChrome");
  const providerSeen = new Set<InstanceType<typeof CollabProvider>>();
  const originalOn = CollabProvider.prototype.on;
  const spy = mock.method(CollabProvider.prototype, "on", function (this: InstanceType<typeof CollabProvider>, ...args: Parameters<typeof originalOn>) {
    providerSeen.add(this);
    return originalOn.apply(this, args);
  });
  const notePath = "/dashboard/notes/note-1";
  const guidePath = "/dashboard/guide";
  const note = { id: "note-1", title: "편집하는 노트", contentHtml: "<p>오늘 본문</p>", noteDate: null, version: 1 };
  seedHeads.set(note.id, note);
  const actorId = "student-1";
  let finishSave: (() => void) | undefined;
  let pendingSave = true;
  let logout = false;
  const saved: string[] = [];
  const route = {
    kind: "note", pathname: notePath, actorId, readAt: 2,
    data: { note, actorId, action: async (_previous: UpdateNoteState, form: FormData): Promise<UpdateNoteState> => {
      const contentHtml = String(form.get("contentHtml"));
      if (pendingSave) await new Promise<void>((resolve) => { finishSave = resolve; });
      saved.push(contentHtml);
      return { success: true, note: { ...note, contentHtml, version: saved.length + 1 } };
    },
      parent: resolveNoteParent("/dashboard/admin"), authorName: "작성자", canTrash: false,
      historyHref: notePath + "/history", updatedLabel: "오늘" },
  } as const;
  const guide = {
    kind: "guide", pathname: guidePath, actorId, readAt: 3, pages: [],
    data: { isAdmin: true },
  } as const;
  const operations: string[] = [];

  function Shell() {
    const [screen, setScreen] = React.useState({ path: notePath, version: 2 });
    React.useEffect(() => {
      navigateRoute = (href, replace) => {
        operations.push(replace ? "replace" : "push");
        if (replace) window.history.replaceState(null, "", href);
        else window.history.pushState(null, "", href);
        setScreen({ path: window.location.pathname, version: 2 });
      };
      refreshRoute = () => setScreen((previous) => ({ ...previous, version: previous.version + 1 }));
    }, []);
    return <>
      <NavigationProgress />
      <button onClick={() => deferPaneNavigation("route", () => testRouter.push(guidePath), undefined, guidePath, undefined, undefined, undefined, "foreground")}>가이드 열기</button>
      <button onClick={() => {
        const run = () => { logout = true; };
        if (!deferPaneNavigation("logout", run)) run();
      }}>로그아웃 검사</button>
      <PaneHost className="app-content" enabled workTabsEnabled actorId={actorId} pathname={screen.path}>
        {screen.path === notePath ? <RouteEntry route={{ ...route, readAt: screen.version, data: { ...route.data, note: { ...note, version: screen.version } } }} />
          : screen.path === guidePath ? <RouteEntry route={guide} /> : <p role="alert">화면을 찾을 수 없습니다</p>}
      </PaneHost>
      <RouteAutoRefresh minGapMs={0} />
    </>;
  }
  context.mock.timers.enable({ apis: ["setInterval"] });
  const container = document.createElement("div");
  document.body.append(container);
  const { AppRouterContext } = await import("next/dist/shared/lib/app-router-context.shared-runtime");
  const appRouter = { ...testRouter, back() {}, forward() {}, prefetch() {}, bfcacheId: "test" };
  const shell = <AppRouterContext.Provider value={appRouter}><Shell /></AppRouterContext.Provider>;
  const stream = await renderToReadableStream(shell, { signal: AbortSignal.timeout(4000) });
  await stream.allReady;
  container.innerHTML = await new Response(stream).text();
  assert.equal(container.querySelector("[data-editor-stub]"), null);
  assert.equal(providerSeen.size, 0);
  let root!: ReturnType<typeof hydrateRoot>;
  await act(async () => { root = hydrateRoot(container, shell); });
  const device: Device = { container, unmount: async () => {}, rerender: async () => {} };
  try {
    await waitUntil(() => Boolean(formOf(device)), 4000, "작업 탭 편집 폼");
    await waitReady(device);
    await waitUntil(() => rooms.get("note:note-1")?.sockets.size === 1, 4000, "편집 노트 room");
    const body = bodyOf(device)!;
    const doc = editorDocs.get(body)!;
    const launch = () => device.container.querySelector<HTMLButtonElement>("button")!.click();
    const closeNote = () => device.container.querySelector<HTMLButtonElement>('.work-tabs-desktop button[aria-label="편집하는 노트 탭 닫기"]')!.click();
    const click = async (label: string) => act(async () => {
      const button = paneButton(label);
      assert.ok(button, label);
      button.click();
    });
    await act(async () => { setFragmentText(doc, "숨은 탭에서 닫기 전 저장할 입력"); launch(); });
    await waitUntil(() => Boolean(finishSave), 4000, "전환에 따른 저장 요청");
    assert.ok(body.closest("[hidden][inert]"));
    await act(async () => closeNote());
    assert.ok(body.isConnected, "저장 응답을 받기 전 닫지 않는다");
    assert.ok(paneButton("저장하고 닫기") ?? paneButton("저장하고 이동"));
    pendingSave = false;
    await act(async () => finishSave?.());
    await click(paneButton("저장하고 닫기") ? "저장하고 닫기" : "저장하고 이동");
    await waitUntil(() => !body.isConnected, 7000, "숨은 노트를 다시 선택하지 않고 닫기");
    assert.ok(saved.some((html) => html.includes("숨은 탭에서 닫기 전 저장할 입력")));
    assert.equal(providerSeen.size, 1);

    await act(async () => testRouter.push(notePath));
    await waitUntil(() => Boolean(bodyOf(device)), 4000, "노트를 명시적으로 다시 열기");
    await waitReady(device);
    const reentered = bodyOf(device)!;
    const secondDoc = editorDocs.get(reentered)!;
    await act(async () => { setFragmentText(secondDoc, "로그아웃 전 저장할 입력"); launch(); });
    await click("로그아웃 검사");
    if (paneButton("저장하고 로그아웃")) await click("저장하고 로그아웃");
    await waitUntil(() => logout, 7000, "숨은 노트가 있어도 로그아웃 완료");
    assert.ok(saved.some((html) => html.includes("로그아웃 전 저장할 입력")));
    assert.equal(providerSeen.size, 2);

    // The mock logout leaves the shell mounted so the offline escape path can
    // be exercised without replacing the whole test document.
    logout = false;
    await act(async () => testRouter.push(notePath));
    await waitUntil(() => Boolean(noteSocket(note.id)?.readyState === FakeWebSocket.OPEN), 4000, "실패 경로를 검사할 노트 복귀");
    stalledUplink = true;
    tokenOffline = true;
    await act(async () => { setFragmentText(secondDoc, "연결이 끊긴 뒤 입력"); launch(); });
    await click("로그아웃 검사");
    await waitUntil(() => Boolean(paneButton("저장하지 않고 로그아웃")), 5000, "저장 실패 시 명시적 로그아웃 선택");
    assert.equal(logout, false);
    await click("저장하지 않고 로그아웃");
    assert.equal(logout, true);
    stalledUplink = false;
  } finally {
    stalledUplink = false;
    finishSave?.();
    context.mock.timers.reset();
    await act(async () => root.unmount());
    spy.mock.restore();
    refreshRoute = () => {};
    navigateRoute = () => {};
    container.remove();
  }
});

test("지난 저장본을 열고 닫아도 주 편집기·입력·undo·room이 유지되고 수업 단축키가 옆 칸에서 동작하지 않는다", { concurrency: false }, async (context) => {
  const cleanup: (() => void)[] = [];
  context.after(() => cleanup.forEach((dispose) => dispose()));
  const env = setupBrowser(context);
  const { PaneHost } = await import("@/components/app-shell/panes/PaneHost");
  const { NoteReferenceButton } = await import("@/components/notes/NoteReferencePicker");
  const { NoteLessonFrame } = await import("@/components/notes/NoteLessonFrame");
  const { Editor } = await import("@tiptap/core");
  const { default: StarterKit } = await import("@tiptap/starter-kit");
  const note = { id: "note-with-reference", title: "오늘 노트", contentHtml: "<p>오늘 본문</p>", noteDate: null, version: 1 };
  let foldRequests = 0;
  let setWide: (wide: boolean) => void = () => {};
  const originalResizeObserver = Object.getOwnPropertyDescriptor(globalThis, "ResizeObserver");
  Object.defineProperty(globalThis, "ResizeObserver", { configurable: true, value: class {
    constructor(private readonly notify: () => void) {}
    observe(target: HTMLElement) {
      if (!target.matches(".pane-breakpoint")) return;
      setWide = (wide) => {
        target.style.display = wide ? "block" : "none";
        this.notify();
      };
      setWide(false);
    }
    disconnect() {}
  } });
  cleanup.push(() => {
    if (originalResizeObserver) Object.defineProperty(globalThis, "ResizeObserver", originalResizeObserver);
    else Reflect.deleteProperty(globalThis, "ResizeObserver");
  });
  env.browserWindow.happyDOM.setViewport({ width: 1440, height: 900 });
  seedHeads.set(note.id, note);
  const device = await env.mount(
    <PaneHost className="app-content" enabled noteEditingEnabled actorId="student-1" onFoldSidebar={() => { foldRequests += 1; }}>
      <NoteLessonFrame noteId={note.id} actorId="student-1" instructor={{ studentId: "student-1", memo: { groupId: null, members: [], legacyMemo: null } }}>
        {(toolsButton) => <>
          {toolsButton("sm")}
          <NoteReferenceButton source={{ kind: "note", noteId: note.id }} scopeKey={note.id} />
          <NoteEditorForm actorId="student-1" note={note} action={async (_previous, formData) => ({
            success: true, note: { ...note, title: String(formData.get("title")), contentHtml: String(formData.get("contentHtml")), version: 2 },
          })} />
          <div data-lesson-target="note"><div data-real-editor="" /></div>
        </>}
      </NoteLessonFrame>
    </PaneHost>,
  );
  await waitReady(device);
  await waitUntil(() => formOf(device).dataset.collabStatus === "connected", 4000, "주 room 연결");
  const editor = new Editor({ element: device.container.querySelector<HTMLElement>("[data-real-editor]")!, extensions: [StarterKit], content: "<p>수업 본문</p>" });
  const socket = [...openSockets][0];
  const originalBody = bodyOf(device);
  const originalDoc = mountedDocs[0];
  const undo = new Y.UndoManager(originalDoc.getXmlFragment("default"));
  cleanup.push(() => { undo.destroy(); editor.destroy(); });
  assert.ok(originalBody);
  assert.ok(socket);
  await act(async () => setFragmentText(originalDoc, "오늘 입력"));
  assert.equal(originalBody.value, "오늘 입력");
  const trigger = [...device.container.querySelectorAll("button")].find((button) => button.textContent?.includes("옆에 열기"));
  assert.ok(trigger);
  await act(async () => trigger.click());
  await waitUntil(() => Boolean(device.container.querySelector("#note-reference-pane ul button")), 4000, "저장본 목록");
  await act(async () => device.container.querySelector<HTMLButtonElement>("#note-reference-pane ul button")?.click());
  await waitUntil(() => device.container.textContent?.includes("저장된 지난 수업 본문") === true, 4000, "저장본 본문");
  const pane = device.container.querySelector<HTMLElement>("#note-reference-pane");
  assert.ok(pane);
  const heading = pane.querySelector("h2");
  assert.equal(document.activeElement, heading);
  assert.ok(device.container.querySelector(".pane-primary[hidden][inert]"));
  assert.equal(pane.querySelector("[contenteditable]"), null);
  assert.ok(pane.querySelector("img[alt='수업 이미지']"));
  assert.equal(pane.querySelector("script, img[onerror]"), null);
  assert.strictEqual(bodyOf(device), originalBody);
  assert.equal(foldRequests, 0, "저장본을 여는 동작은 메뉴를 접지 않는다");
  const foldKey = pane.querySelector<HTMLButtonElement>(".pane-fold-key");
  assert.ok(foldKey);
  await act(async () => foldKey.click());
  assert.equal(foldRequests, 1, "제안 키를 눌렀을 때만 메뉴 접기를 요청한다");
  assert.deepEqual([...openSockets], [socket]);
  assert.deepEqual([...rooms.keys()], [`note:${note.id}`]);
  const sendShortcut = (target: EventTarget, code: string) => {
    const event = new env.browserWindow.KeyboardEvent("keydown", { code, altKey: true, bubbles: true, cancelable: true }) as unknown as KeyboardEvent;
    target.dispatchEvent(event);
    return event.defaultPrevented;
  };
  await act(async () => pane.querySelector<HTMLButtonElement>('button[aria-label="편집 노트 보기"]')?.click());
  assert.equal(document.activeElement, trigger);
  assert.equal(trigger.getAttribute("aria-expanded"), "false");
  await act(async () => {
    trigger.click();
    setWide(true);
  });
  assert.equal(device.container.querySelector(".pane-host")?.getAttribute("data-pane-layout"), "split");
  assert.equal(device.container.querySelector(".pane-primary")?.hasAttribute("inert"), false);
  assert.equal(trigger.getAttribute("aria-expanded"), "true");
  assert.equal(document.activeElement, heading);

  const toolsKey = device.container.querySelector<HTMLButtonElement>("[data-lesson-tools-toggle]");
  assert.ok(toolsKey);
  const originalPreference = document.cookie;
  await act(async () => toolsKey.click());
  assert.ok(device.container.querySelector("aside[role='dialog'][aria-modal='true']"));
  const closeTools = device.container.querySelector<HTMLButtonElement>('button[aria-label="수업 도구 닫기"]');
  assert.ok(closeTools);
  await act(async () => closeTools.click());
  assert.equal(device.container.querySelector("aside[role='dialog']"), null);
  assert.equal(document.cookie, originalPreference);

  for (const code of ["KeyN", "KeyF", "KeyM", "KeyT", "KeyR", "KeyP"]) {
    assert.ok(heading);
    assert.equal(sendShortcut(heading, code), false, code);
  }
  assert.equal(editor.getText(), "수업 본문");
  await act(async () => {
    assert.equal(sendShortcut(originalBody, "KeyN"), true);
  });
  assert.match(editor.getText(), /트랙 01/u);
  assert.equal(editor.getText().includes("저장된 지난 수업 본문"), false);
  await act(async () => trigger.click());
  await act(async () => pane.querySelector<HTMLButtonElement>('button[aria-label="지난 노트 닫기"]')?.click());
  assert.equal(device.container.querySelector("#note-reference-pane"), null);
  assert.equal(document.activeElement, trigger);
  assert.strictEqual(bodyOf(device), originalBody);
  assert.strictEqual(mountedDocs[0], originalDoc);
  assert.equal(editorMounts, 1);
  assert.deepEqual([...openSockets], [socket]);
  assert.equal(tokenRequests.length, 1);
  assert.equal(refreshCount, 0);
  assert.equal(originalBody.value, "오늘 입력");
  await act(async () => { undo.undo(); });
  assert.equal(originalBody.value, "오늘 본문");

  seedHeads.set(referenceNote.id, { ...referenceNote, contentHtml: "<p>지난 본문</p>", version: 1 });
  await openAuxiliaryEditor(device);
  await act(async () => toolsKey.click());
  assert.ok(device.container.querySelector("aside[role='dialog'][aria-modal='true']"));
  const auxiliary = device.container.querySelector<HTMLTextAreaElement>('textarea[aria-label="옆 노트 내용"]')!;
  const auxiliaryText = auxiliary.value;
  const primaryText = editor.getText();
  for (const code of ["KeyN", "KeyF", "KeyM", "KeyT", "KeyR", "KeyP"]) {
    assert.equal(sendShortcut(auxiliary, code), false, code);
  }
  assert.equal(auxiliary.value, auxiliaryText);
  assert.equal(editor.getText(), primaryText);
  assert.equal(originalBody.value, "오늘 본문");
});

// ---------------------------------------------------------------------------
// 1. 두 기기 수렴 + 저장 담당 한 명 + 충돌 재시도
// ---------------------------------------------------------------------------

test("보조 칸을 읽는 동안 주 노트가 다시 렌더되어도 복귀하면 수업 도구가 같은 편집기를 찾는다", async (context) => {
  const cleanup: (() => void)[] = [];
  context.after(() => cleanup.forEach((dispose) => dispose()));
  const env = setupBrowser(context);
  const { PaneHost } = await import("@/components/app-shell/panes/PaneHost");
  const { NoteReferenceButton } = await import("@/components/notes/NoteReferencePicker");
  const { useLessonNoteEditor } = await import("@/components/lesson/useLessonNoteStructure");
  const { Editor } = await import("@tiptap/core");
  const { default: StarterKit } = await import("@tiptap/starter-kit");
  let observed: InstanceType<typeof Editor> | null = null;
  let renderAfterSave: () => void = () => {};
  function PrimaryNote() {
    const root = React.useRef<HTMLDivElement>(null);
    const editor = useLessonNoteEditor(root);
    const [, saved] = React.useReducer((version: number) => version + 1, 1);
    React.useLayoutEffect(() => {
      observed = editor;
      renderAfterSave = saved;
    });
    return <div ref={root}>
      <NoteReferenceButton source={{ kind: "note", noteId: "primary" }} scopeKey="primary" />
      <div data-lesson-target="note"><div data-real-editor="" /></div>
    </div>;
  }
  const device = await env.mount(<PaneHost className="app-content" enabled><PrimaryNote /></PaneHost>);
  const editor = new Editor({ element: device.container.querySelector<HTMLElement>("[data-real-editor]")!, extensions: [StarterKit], content: "<p>수업 본문</p>" });
  cleanup.push(() => editor.destroy());
  await waitUntil(() => observed === editor, 1000, "수업 도구에 편집기가 연결되어야 합니다.");
  await act(async () => device.container.querySelector<HTMLButtonElement>("button")!.click());
  assert.ok(device.container.querySelector(".pane-primary[hidden]"));
  await act(async () => renderAfterSave());
  assert.equal(observed, null, "가려진 노트가 다시 렌더되면 편집기를 찾지 않는다");
  await act(async () => device.container.querySelector<HTMLButtonElement>('button[aria-label="편집 노트 보기"]')!.click());
  await waitUntil(() => observed === editor, 1000, "복귀하자마자 같은 편집기가 다시 연결되어야 합니다.");
});

type SaveCall = { device: "A" | "B"; data: Record<string, FormDataEntryValue> };

function paneButton(name: string) {
  return [...document.querySelectorAll("button")].find((item) =>
    item.textContent?.trim() === name || item.getAttribute("aria-label") === name);
}

async function openAuxiliaryEditor(device: Device) {
  const pane = () => device.container.querySelector<HTMLElement>("#note-reference-pane")!;
  await act(async () => paneButton("옆에 열기")!.click());
  await waitUntil(() => Boolean(pane()?.querySelector("ul button")), 4000, "지난 노트 목록");
  await act(async () => pane().querySelector<HTMLButtonElement>("ul button")!.click());
  await waitUntil(() => Boolean(paneButton("여기서 편집")), 4000, "저장본에서 편집 열기");
  await act(async () => paneButton("여기서 편집")!.click());
  const sideBody = () => pane()?.querySelector<HTMLTextAreaElement>('textarea[aria-label="옆 노트 내용"]');
  await waitUntil(() => Boolean(sideBody() && pane().querySelector('[data-collab-status="connected"]')), 4500, "보조 room 연결");
  return sideBody()!;
}

function noteSocket(id: string) {
  return [...openSockets].find((socket) => socket.key === `note:${id}`);
}

function storedNoteText(id: string) {
  const stored = rooms.get(`note:${id}`)!.storage.toDoc();
  try { return fragmentText(stored); } finally { stored.destroy(); }
}

test("보조 실시간 노트는 room·저장·업로드·이탈을 분리하고 같은 ID의 편집기를 다시 열지 않는다", async (context) => {
  const env = setupBrowser(context);
  const { PaneHost } = await import("@/components/app-shell/panes/PaneHost");
  const { NoteReferenceButton } = await import("@/components/notes/NoteReferencePicker");
  const { guardAppNavigation } = await import("@/components/app-shell/panes/pane-navigation");
  const primary = { id: "note-1", title: "오늘", contentHtml: "<p>오늘 본문</p>", noteDate: null, version: 1 };
  const past = { ...referenceNote, contentHtml: "<p>지난 수업 본문</p>", version: 1 };
  seedHeads.set(primary.id, primary);
  seedHeads.set(past.id, past);
  const primarySaves: FormData[] = [];
  const savePrimary = async (_previous: UpdateNoteState, data: FormData): Promise<UpdateNoteState> => {
    primarySaves.push(data);
    return { success: true, note: { ...primary, version: 2 } };
  };
  const render = (pathname: string, calendarOpen = false, noteEditingEnabled = true) => (
    <PaneHost enabled noteEditingEnabled={noteEditingEnabled} actorId="student-1" pathname={pathname} className="app-content">
      <NoteReferenceButton source={{ kind: "note", noteId: primary.id }} scopeKey={primary.id} />
      <NoteEditorForm actorId="student-1" note={primary} action={savePrimary} />
      {calendarOpen ? <NoteEditorForm actorId="student-1" note={past} action={savePrimary} panel={{ statusSlot: null }} /> : null}
    </PaneHost>
  );
  const device = await env.mount(render("/dashboard/notes/note-1"));
  await waitReady(device);
  const today = bodyOf(device);
  assert.ok(today);
  const todayDoc = editorDocs.get(today)!;
  const pane = () => device.container.querySelector<HTMLElement>("#note-reference-pane")!;
  const button = (name: string) => [...document.querySelectorAll("button")].find((item) =>
    item.textContent?.trim() === name || item.getAttribute("aria-label") === name)!;
  await act(async () => button("옆에 열기").click());
  await waitUntil(() => Boolean(pane()?.querySelector("ul button")), 4000, "지난 노트 목록");
  await act(async () => pane().querySelector<HTMLButtonElement>("ul button")!.click());
  await waitUntil(() => Boolean(button("여기서 편집")), 4000, "저장본에서 편집 열기");
  assert.equal(openSockets.size, 1);
  await act(async () => button("여기서 편집").click());
  const sideBody = () => pane()?.querySelector<HTMLTextAreaElement>('textarea[aria-label="옆 노트 내용"]');
  await waitUntil(() => Boolean(sideBody() && pane().querySelector('[data-collab-status="connected"]')), 4500, "보조 room 연결");
  const side = sideBody()!;
  const sideDoc = editorDocs.get(side)!;
  assert.notEqual(sideDoc, todayDoc);
  assert.equal(openSockets.size, 2);
  assert.deepEqual(new Set([...rooms.keys()]), new Set(["note:note-1", "note:past-note"]));
  assert.ok(tokenRequests.some((input) => (input as { key?: string; notePane?: boolean }).key === "note:past-note" && (input as { notePane?: boolean }).notePane === true));
  assert.equal(pane().querySelector("h1, [data-lesson-target], [aria-label='수업 도구']"), null);
  assert.ok(pane().querySelector("form h2[id]"));
  assert.ok(pane().querySelector('a[href="/dashboard/notes/past-note/history"]'));
  assert.ok(pane().querySelector("header [role='status']"));
  const keyboardSave = (target: HTMLElement) => target.dispatchEvent(new env.browserWindow.KeyboardEvent("keydown", {
    key: "s", ctrlKey: true, bubbles: true, cancelable: true,
  }) as unknown as KeyboardEvent);
  await act(async () => { setFragmentText(sideDoc, "지난 노트 수정"); keyboardSave(side); });
  await waitUntil(() => sideSaves.some((data) => String(data.get("contentHtml")).includes("지난 노트 수정")), 4000, "보조 칸만 저장");
  assert.equal(primarySaves.length, 0);
  await act(async () => button("편집 노트 보기").click());
  assert.equal(pane().hasAttribute("hidden"), true);
  await act(async () => { setFragmentText(todayDoc, "오늘 입력만 저장"); keyboardSave(today); });
  await waitUntil(() => primarySaves.some((data) => String(data.get("contentHtml")).includes("오늘 입력만 저장")), 4000, "주 칸만 저장");
  assert.equal(side.value, "지난 노트 수정");
  assert.equal(today.value, "오늘 입력만 저장");

  await device.rerender(render("/dashboard/notes/note-1", true));
  assert.ok(button("편집 중인 곳으로"), "달력에서 같은 노트를 열어도 편집기가 중복되지 않는다");
  assert.equal(openSockets.size, 2);
  await device.rerender(render("/dashboard/notes/note-1", true, false));
  assert.ok(button("편집 중인 곳으로"), "새 진입을 꺼도 이미 열린 옆 편집기의 소유권은 유지한다");
  let navigated = false;
  await act(async () => guardAppNavigation("/dashboard/notes/past-note", () => { navigated = true; }));
  assert.equal(navigated, false);
  assert.equal(document.activeElement, pane().querySelector("header h2"));
  assert.strictEqual(sideBody(), side);

  sideSaveFails = true;
  await act(async () => { setFragmentText(sideDoc, "서버 저장이 실패한 입력"); keyboardSave(side); });
  await waitUntil(() => side.closest("form")?.dataset.autosave === "error", 4000, "옆 노트 자동 저장 오류");
  await act(async () => button("옆 노트 닫기").click());
  await waitUntil(() => Boolean(button("이 기기에 남기고 닫기")), 4000, "서버 저장 오류도 기기 보관을 제안한다");
  await act(async () => button("취소").click());
  sideSaveFails = false;
  await act(async () => keyboardSave(side));
  await waitUntil(() => side.closest("form")?.dataset.autosave === "saved", 4000, "보조 저장 정상 복귀");

  secondaryToken = "offline";
  await act(async () => noteSocket(past.id)!.closeFromServer(1006, "network"));
  await waitUntil(() => side.closest("form")?.dataset.collabStatus === "offline", 4000, "옆 노트만 오프라인");
  await act(async () => setFragmentText(sideDoc, "옆 노트 오프라인 입력"));
  secondaryToken = null;
  await act(async () => { env.browserWindow.dispatchEvent(new env.browserWindow.Event("online")); });
  await waitUntil(() => storedNoteText(past.id) === "옆 노트 오프라인 입력" &&
    side.closest("form")?.dataset.collabStatus === "connected", 5000, "재연결 뒤 옆 노트 room에만 재적용");
  assert.equal(storedNoteText(primary.id), "오늘 입력만 저장");
  assert.strictEqual(sideBody(), side);

  await act(async () => {
    editorUploads.get(today)!(true);
    editorUploads.get(side)!(true);
  });
  assert.equal(today.closest("form")?.getAttribute("aria-busy"), "true");
  assert.equal(side.closest("form")?.getAttribute("aria-busy"), "true");
  await act(async () => guardAppNavigation("/dashboard", () => { navigated = true; }));
  assert.equal(navigated, true);
  await device.rerender(render("/dashboard"));
  assert.ok(device.container.textContent?.includes("옆 노트 작업이 열려 있습니다."));
  assert.strictEqual(sideBody(), side);
  assert.equal(openSockets.size, 2);
  await act(async () => button("옆 노트 닫기").click());
  assert.ok(button("취소"));
  assert.equal(button("이 기기에 남기고 닫기"), undefined, "업로드가 끝날 때까지 기기 보관으로 우회할 수 없다");
  await act(async () => button("취소").click());
  assert.strictEqual(sideBody(), side);
  await act(async () => editorUploads.get(side)!(false));
  await act(async () => button("옆 노트 닫기").click());
  if (button("저장하고 이동")) await act(async () => button("저장하고 이동").click());
  await waitUntil(() => openSockets.size === 1 && sideDoc.isDestroyed, 4000, "보조 room과 Y.Doc 회수");
  assert.equal(today.closest("form")?.getAttribute("aria-busy"), "true", "주 업로드는 보조 닫기에 영향받지 않는다");
  await act(async () => editorUploads.get(today)!(false));
  assert.strictEqual(bodyOf(device), today);
  assert.equal(todayDoc.isDestroyed, false);
  assert.equal(refreshCount, 0);
});

test("보조 오프라인 입력을 읽기 강등으로 재연결한 뒤 확인 없이 닫고 주 room을 유지한다", async (context) => {
  const env = setupBrowser(context);
  const { PaneHost } = await import("@/components/app-shell/panes/PaneHost");
  const { NoteReferenceButton } = await import("@/components/notes/NoteReferencePicker");
  const primary = { id: "note-1", title: "오늘", contentHtml: "<p>오늘 본문</p>", noteDate: null, version: 1 };
  const past = { ...referenceNote, contentHtml: "<p>지난 본문</p>", version: 1 };
  seedHeads.set(primary.id, primary);
  seedHeads.set(past.id, past);
  const device = await env.mount(<PaneHost enabled noteEditingEnabled actorId="student-1" pathname="/dashboard/notes/note-1" className="app-content">
    <NoteReferenceButton source={{ kind: "note", noteId: primary.id }} scopeKey={primary.id} />
    <NoteEditorForm actorId="student-1" note={primary} action={async () => ({ success: true })} />
  </PaneHost>);
  const side = await openAuxiliaryEditor(device);
  const sideDoc = editorDocs.get(side)!;
  const primarySocket = noteSocket(primary.id);
  assert.ok(primarySocket);
  await waitUntil(() => storedNoteText(past.id) === "지난 본문", 4000, "보조 room 초기 저장을 확인한다");
  secondaryToken = "offline";
  await act(async () => noteSocket(past.id)!.closeFromServer(1006, "network"));
  await waitUntil(() => side.closest("form")?.dataset.collabStatus === "offline", 4000, "보조만 오프라인");
  await act(async () => setFragmentText(sideDoc, "읽기 강등 전 보관할 입력"));
  await act(async () => paneButton("옆 노트 닫기")!.click());
  await waitUntil(() => Boolean(paneButton("이 기기에 남기고 닫기")), 4000, "오프라인 보관 선택");
  await act(async () => paneButton("이 기기에 남기고 닫기")!.click());
  assert.match(document.body.textContent ?? "", /이 기기에 초안을 보관하지 못했습니다/u);
  assert.equal(sideDoc.isDestroyed, false, "IndexedDB를 사용할 수 없으면 닫지 않는다");
  await act(async () => paneButton("취소")!.click());
  secondaryToken = "read";
  await act(async () => { env.browserWindow.dispatchEvent(new env.browserWindow.Event("online")); });
  await waitUntil(() => side.disabled && noteSocket(past.id)?.readyState === FakeWebSocket.OPEN &&
    side.closest("form")?.dataset.collabStatus === "connected", 5000, "미전송 입력이 있는 채 읽기로 재연결");
  const copies = Object.keys(window.localStorage).map((key) => window.localStorage.getItem(key));
  assert.ok(copies.some((copy) => copy?.includes("읽기 강등 전 보관할 입력")), "기존 보관함이 사본을 남긴다");
  assert.equal(storedNoteText(past.id), "지난 본문");
  await act(async () => paneButton("옆 노트 닫기")!.click());
  assert.equal(device.container.querySelector("#note-reference-pane"), null);
  assert.equal(document.querySelector('[role="dialog"]'), null);
  await waitUntil(() => openSockets.size === 1 && sideDoc.isDestroyed, 4000, "강등을 끝낸 보조 연결 회수");
  assert.strictEqual(noteSocket(primary.id), primarySocket);
});

test("보조 room의 저장 담당을 닫으면 다른 탭이 이어받고 두 주 편집기의 담당은 유지된다", async (context) => {
  const env = setupBrowser(context);
  const { NotePane } = await import("@/components/notes/NotePane");
  const primary = { id: "current", title: "오늘", contentHtml: "<p>오늘 본문</p>", noteDate: null, version: 1 };
  const past = { ...referenceNote, contentHtml: "<p>지난 본문</p>", version: 1 };
  seedHeads.set(primary.id, primary);
  seedHeads.set(past.id, past);
  const render = (showSide = true) => <>
    <NoteEditorForm actorId="student-1" note={primary} action={async () => ({ success: true })} />
    {showSide ? <NotePane note={past} actorId="student-1" statusSlot={null} visible /> : null}
  </>;
  const devices = [await env.mount(render()), await env.mount(render())];
  const formsFor = (device: Device) => [...device.container.querySelectorAll<HTMLFormElement>("form[data-collab-saver]")];
  const owners = (index: number) => devices.filter((device) => formsFor(device)[index]?.dataset.collabSaver === "true");
  await waitUntil(() => devices.every((device) => formsFor(device).length === 2 &&
    formsFor(device).every((form) => form.dataset.collabStatus === "connected")) && owners(0).length === 1 && owners(1).length === 1,
  4500, "두 room의 저장 담당 선출");
  const [mainOwner] = owners(0);
  const [sideOwner] = owners(1);
  const survivingSide = devices.find((device) => device !== sideOwner);
  const mainForms = devices.map((device) => formsFor(device)[0]);
  await sideOwner.rerender(render(false));
  await waitUntil(() => owners(1)[0] === survivingSide && openSockets.size === 3, 4500, "보조 저장 담당 교체");
  assert.deepEqual(owners(0), [mainOwner]);
  assert.deepEqual(devices.map((device) => formsFor(device)[0]), mainForms);
  assert.equal([...openSockets].filter((socket) => socket.key === `note:${primary.id}`).length, 2);
});

test("옆 노트의 읽기 강등·휴지통 복원·권한 회수는 주 room에 영향을 주지 않는다", async (context) => {
  const env = setupBrowser(context);
  const { NotePane } = await import("@/components/notes/NotePane");
  const primary = { id: "current", title: "오늘", contentHtml: "<p>오늘 본문</p>", noteDate: null };
  const past = { ...referenceNote, contentHtml: "<p>옆 칸 본문</p>", version: 1 };
  seedHeads.set(primary.id, { ...primary, version: 1 });
  seedHeads.set(past.id, past);
  const device = await env.mount(<>
    <NoteEditorForm actorId="student-1" note={primary} action={async () => ({})} />
    <section data-secondary=""><NotePane note={past} actorId="student-1" statusSlot={null} visible /></section>
  </>);
  const side = device.container.querySelector("[data-secondary]")!;
  const body = () => side.querySelector<HTMLTextAreaElement>('textarea[aria-label="옆 노트 내용"]');
  const socketFor = (id: string) => [...openSockets].find((socket) => socket.key === `note:${id}`);
  await waitReady(device);
  await waitUntil(() => Boolean(body() && socketFor(past.id)), 4000, "옆 노트 연결");
  const primarySocket = socketFor(primary.id);
  assert.ok(primarySocket);
  const sideDoc = editorDocs.get(body()!)!;
  secondaryToken = "read";
  await act(async () => socketFor(past.id)?.closeFromServer(1006, "network"));
  await waitUntil(() => body()?.disabled === true && socketFor(past.id)?.readyState === FakeWebSocket.OPEN &&
    Boolean(side.querySelector('[data-collab-status="connected"]')), 5000, "다시 연결하면 옆 노트만 읽기 전용");
  assert.equal(editorDocs.get(body()!), sideDoc);
  assert.equal(titleOf(device).disabled, false);
  assert.strictEqual(socketFor(primary.id), primarySocket);
  secondaryToken = "trashed";
  await act(async () => rooms.get(`note:${past.id}`)!.core.closeAll(true));
  await waitUntil(() => Boolean(side.textContent?.includes("이 노트는 휴지통에 있습니다.")), 5000, "휴지통 본문 가림");
  assert.equal(body(), null);
  assert.equal(side.textContent?.includes("옆 칸 본문"), false);
  secondaryToken = null;
  await act(async () => { env.browserWindow.dispatchEvent(new env.browserWindow.Event("online")); });
  await waitUntil(() => Boolean(body() && !body()!.disabled), 5000, "되살린 옆 노트 재연결");
  assert.equal(editorDocs.get(body()!), sideDoc);
  assert.equal(body()?.value, "옆 칸 본문");
  secondaryToken = "denied";
  await act(async () => socketFor(past.id)?.closeFromServer(1006, "network"));
  await waitUntil(() => Boolean(side.textContent?.includes("이 노트를 볼 권한이 없습니다.")), 5000, "권한 회수");
  assert.equal(body(), null);
  assert.equal(openSockets.size, 1);
  assert.strictEqual(socketFor(primary.id), primarySocket);
});

test("커서만 움직이면 문서 폼은 다시 그리지 않고 저장 담당이 바뀌면 즉시 반영한다", { concurrency: false }, async (context) => {
  const env = setupBrowser(context);
  const { useCollabDocument } = await import("@/lib/collab/client/useCollabDocument");
  const key = "note:cursor";
  const rendered: ReturnType<typeof useCollabDocument>[] = [];
  function Probe() {
    const state = useCollabDocument({
      request: { key },
      storageKey: key,
      user: { name: "학생", colorIndex: 0 },
      extensions: createFullEditorExtensions,
      getSeed: () => ({ key, version: 1, html: "<p>본문</p>" }),
    });
    React.useEffect(() => { rendered.push(state); });
    return null;
  }
  await env.mount(<Probe />);
  await waitUntil(() => Boolean(rendered.at(-1)?.ready && rendered.at(-1)?.isSaver), 4000, "저장 담당 연결");
  const awareness = rendered.at(-1)?.provider?.awareness;
  assert.ok(awareness);
  const start = rendered.length;
  for (let index = 0; index < 10; index += 1) {
    await act(async () => awareness.setLocalStateField("cursor", { anchor: index, head: index }));
  }
  assert.equal(rendered.length - start, 0, "커서 열 번으로 인한 문서 렌더 수");
  await act(async () => awareness.setLocalStateField("canSave", false));
  assert.equal(rendered.at(-1)?.isSaver, false);
  await act(async () => awareness.setLocalStateField("canSave", true));
  assert.equal(rendered.at(-1)?.isSaver, true);
});

test("같은 노트를 연 두 기기는 제목·본문이 수렴하고 한 기기만 병합본을 저장하며, 버전 충돌은 선택창 없이 한 번 다시 저장한다", { concurrency: false }, async (context) => {
  const env = setupBrowser(context);
  const calls: SaveCall[] = [];
  let respond: (call: SaveCall) => import("@/lib/actions/privateNotes").UpdateNoteState = () => ({});
  const makeAction = (device: "A" | "B") => async (_previous: object, formData: FormData) => {
    const call = { device, data: Object.fromEntries(formData) };
    calls.push(call);
    return respond(call);
  };
  const note = { id: "note-1", title: "원래 제목", contentHtml: "<p>원본 본문</p>", noteDate: null, version: 1 };
  seedHeads.set(note.id, note);
  const okAt = (version: number, call: SaveCall): import("@/lib/actions/privateNotes").UpdateNoteState => ({
    success: true,
    note: { id: "note-1", title: String(call.data.title), contentHtml: String(call.data.contentHtml), noteDate: null, version },
  });

  const deviceA = await env.mount(<NoteEditorForm actorId="student-1" note={note} action={makeAction("A")} />);
  await waitReady(deviceA);
  const deviceB = await env.mount(<NoteEditorForm actorId="student-1" note={note} action={makeAction("B")} />);
  await waitReady(deviceB);
  assert.equal(titleOf(deviceA).value, "원래 제목");
  assert.equal(titleOf(deviceB).value, "원래 제목");
  assert.equal(bodyOf(deviceA)!.value, "원본 본문");
  assert.equal(bodyOf(deviceB)!.value, "원본 본문", "두 번째 기기는 시드를 다시 넣지 않아 본문이 겹쳐 쌓이지 않는다");

  // 연결·저장 담당 선출: 정확히 한 기기만 저장 담당이다.
  await waitUntil(
    () => [deviceA, deviceB].every((device) => formOf(device).dataset.collabStatus === "connected") &&
      [deviceA, deviceB].filter((device) => formOf(device).dataset.collabSaver === "true").length === 1,
    4000,
    "두 기기가 연결되고 저장 담당이 한 명으로 정해져야 합니다.",
  );
  assert.equal(calls.length, 0, "고치기 전에는 저장하지 않는다");

  // A에서 제목을 고치면 B에 나타난다.
  await act(async () => typeInto(env, titleOf(deviceA), "함께 고친 제목"));
  await waitUntil(() => titleOf(deviceB).value === "함께 고친 제목", 3000, "제목이 다른 기기에 나타나야 합니다.");

  // B가 본문을 고치면(Y.Doc 변경) A에 나타난다. 두 기기의 doc은 서로 다른 Y.Doc이다.
  assert.equal(mountedDocs.length, 2);
  const [docA, docB] = mountedDocs as [Y.Doc, Y.Doc];
  assert.notEqual(docA.clientID, docB.clientID);
  await act(async () => setFragmentText(docB, "함께 쓴 본문"));
  await waitUntil(() => bodyOf(deviceA)!.value === "함께 쓴 본문" && bodyOf(deviceB)!.value === "함께 쓴 본문", 3000, "본문이 두 기기에서 같아져야 합니다.");
  assertNoChooser(deviceA, "수렴 직후");
  assertNoChooser(deviceB, "수렴 직후");

  // 자동 저장(1.5초 쉼): 저장 담당 한 기기만 병합본을 기준 revision과 함께 한 번 저장한다.
  respond = (call) => okAt(2, call);
  await waitUntil(() => calls.length >= 1, 5000, "자동 저장이 한 번 일어나야 합니다.");
  await act(async () => { await new Promise((resolve) => setTimeout(resolve, 300)); });
  assert.equal(calls.length, 1, "두 기기가 모두 저장하면 안 됩니다");
  assert.equal(calls[0]!.data.title, "함께 고친 제목");
  assert.equal(calls[0]!.data.contentHtml, "<p>함께 쓴 본문</p>");
  assert.equal(calls[0]!.data.baseRevision, "1");
  const saver = calls[0]!.device;
  const saverDevice = saver === "A" ? deviceA : deviceB;
  const otherDevice = saver === "A" ? deviceB : deviceA;
  await waitUntil(() => /버전 저장 \d{2}:\d{2}/u.test(saverDevice.container.textContent ?? ""), 3000, "저장 담당에 버전 저장 시각이 보여야 합니다.");

  // 저장하지 않는 기기가 고쳐도 저장 담당이 이어서 저장하고, 기준 revision은 방금 저장된 version을 따라간다.
  // 이번에는 첫 시도가 버전 충돌이다: 선택창 없이 서버 최신 version(5)으로 한 번 더 저장한다.
  let attempts = 0;
  respond = (call) => {
    attempts += 1;
    if (attempts === 1) {
      return {
        error: "다른 곳에서 먼저 저장되었습니다.",
        conflictKind: "VERSION_CONFLICT",
        currentRevision: 5,
        conflictNote: { id: "note-1", title: "서버 제목", contentHtml: "<p>서버 본문</p>", noteDate: null, version: 5 },
      };
    }
    return okAt(6, call);
  };
  await act(async () => typeInto(env, titleOf(otherDevice), "충돌 뒤에도 남는 제목"));
  await waitUntil(() => calls.length >= 3, 6000, "충돌 응답 뒤 다시 저장해야 합니다.");
  await act(async () => { await new Promise((resolve) => setTimeout(resolve, 300)); });
  assert.equal(calls.length, 3, "충돌은 한 번만 다시 시도한다");
  assert.deepEqual(calls.slice(1).map((call) => call.device), [saver, saver], "저장 담당이 바뀌지 않는다");
  assert.equal(calls[1]!.data.baseRevision, "2", "방금 저장된 version이 다음 저장의 기준이다");
  assert.equal(calls[2]!.data.baseRevision, "5", "충돌 응답의 최신 version으로 다시 저장한다");
  assert.equal(calls[2]!.data.title, "충돌 뒤에도 남는 제목", "내 입력을 서버 최신본으로 덮지 않는다");
  assert.equal(titleOf(saverDevice).value, "충돌 뒤에도 남는 제목");
  assert.equal(titleOf(otherDevice).value, "충돌 뒤에도 남는 제목");
  assertNoChooser(deviceA, "충돌 재시도 뒤");
  assertNoChooser(deviceB, "충돌 재시도 뒤");
  await waitUntil(() => /버전 저장 \d{2}:\d{2}/u.test(saverDevice.container.textContent ?? ""), 3000, "재시도가 성공하면 버전 저장 시각이 보여야 합니다.");
});

test("room에 연결된 동안 D1 저장(이력)은 바로 하지 않고 기다렸다가, 편집기 밖으로 나가면 그때 한 번 저장한다", { concurrency: false }, async (context) => {
  const { COLLAB_ROOM_BACKED_SAVE } = await import("@/lib/collab/client/useCollabAutosave");
  const previous = { ...COLLAB_ROOM_BACKED_SAVE };
  COLLAB_ROOM_BACKED_SAVE.idleMs = 60_000;
  COLLAB_ROOM_BACKED_SAVE.maxWaitMs = 600_000;
  context.after(() => Object.assign(COLLAB_ROOM_BACKED_SAVE, previous));
  const env = setupBrowser(context);
  const calls: SaveCall[] = [];
  const note = { id: "note-interval", title: "원래 제목", contentHtml: "<p>본문</p>", noteDate: null, version: 1 };
  seedHeads.set(note.id, note);
  const device = await env.mount(
    <NoteEditorForm
      actorId="student-1"
      note={note}
      action={async (_previous: object, formData: FormData) => {
        const call = { device: "A" as const, data: Object.fromEntries(formData) };
        calls.push(call);
        return { success: true, note: { ...note, title: String(call.data.title), version: 2 } };
      }}
    />,
  );
  await waitReady(device);
  await waitUntil(() => formOf(device).dataset.collabStatus === "connected", 4000, "연결돼야 합니다.");
  await act(async () => typeInto(env, titleOf(device), "고친 제목"));
  await act(async () => { await new Promise((resolve) => setTimeout(resolve, 2500)); });
  assert.equal(calls.length, 0, "예전 간격(1.5초)이 지나도 저장하지 않는다");
  const outside = env.browserWindow.document.createElement("button");
  env.browserWindow.document.body.appendChild(outside);
  await act(async () => outside.focus());
  await waitUntil(() => calls.length === 1, 3000, "편집기 밖으로 나가면 기다리던 저장을 보내야 합니다.");
  assert.equal(calls[0]!.data.title, "고친 제목");
});

test("저장을 기다리는 중에 앱 안 이동으로 편집기가 사라지면 그 자리에서 한 번 저장한다", { concurrency: false }, async (context) => {
  const { COLLAB_ROOM_BACKED_SAVE } = await import("@/lib/collab/client/useCollabAutosave");
  const previous = { ...COLLAB_ROOM_BACKED_SAVE };
  COLLAB_ROOM_BACKED_SAVE.idleMs = 60_000;
  COLLAB_ROOM_BACKED_SAVE.maxWaitMs = 600_000;
  context.after(() => Object.assign(COLLAB_ROOM_BACKED_SAVE, previous));
  const env = setupBrowser(context);
  const calls: SaveCall[] = [];
  const note = { id: "note-unmount", title: "원래 제목", contentHtml: "<p>본문</p>", noteDate: null, version: 1 };
  seedHeads.set(note.id, note);
  const device = await env.mount(
    <NoteEditorForm
      actorId="student-1"
      note={note}
      action={async (_previous: object, formData: FormData) => {
        const call = { device: "A" as const, data: Object.fromEntries(formData) };
        calls.push(call);
        return { success: true, note: { ...note, title: String(call.data.title), version: 2 } };
      }}
    />,
  );
  await waitReady(device);
  await waitUntil(() => formOf(device).dataset.collabStatus === "connected", 4000, "연결돼야 합니다.");
  await act(async () => typeInto(env, titleOf(device), "떠나기 직전 제목"));
  assert.equal(calls.length, 0, "입력 직후에는 아직 저장하지 않는다");
  // 뒤로 가기·단축키 이동처럼 초점이 편집기 밖으로 나가지 않은 채 화면이 바뀐다.
  await device.unmount();
  await waitUntil(() => calls.length === 1, 3000, "편집기가 사라질 때 기다리던 저장을 보내야 합니다.");
  assert.equal(calls[0]!.data.title, "떠나기 직전 제목");
  await act(async () => { await new Promise((resolve) => setTimeout(resolve, 300)); });
  assert.equal(calls.length, 1, "한 번만 저장한다");
});

// ---------------------------------------------------------------------------
// 2. 읽기 전용 연결
// ---------------------------------------------------------------------------

function messageUpdate(update: Uint8Array): Uint8Array {
  const encoder = encoding.createEncoder();
  encoding.writeVarUint(encoder, COLLAB_MESSAGE_SYNC);
  syncProtocol.writeUpdate(encoder, update);
  return encoding.toUint8Array(encoder);
}

test("읽기 연결은 room 내용을 바꿀 수 없고, 읽기 화면은 작성자의 입력을 실시간으로 보여 준다", { concurrency: false }, async (context) => {
  const env = setupBrowser(context);
  const note = { id: "note-1", title: "수업 노트", contentHtml: "<p>처음 본문</p>", noteDate: null, version: 1 };
  seedHeads.set(note.id, note);

  // 쓰기 기기(작성자)가 room을 시드한다.
  const writer = await env.mount(<NoteEditorForm actorId="admin-1" note={note} action={async () => ({})} />);
  await waitReady(writer);
  await waitUntil(() => formOf(writer).dataset.collabStatus === "connected", 3000, "작성자 연결");
  const writerDoc = mountedDocs[0]!;
  await waitUntil(() => roomFor("note:note-1").storage.updates.length > 0, 3000, "시드가 room에 저장돼야 합니다.");

  // 읽기 토큰으로 직접 붙은 연결이 update를 보내도 room은 받아들이지 않는다.
  tokenPolicy = { ...tokenPolicy, mode: "read", userId: "student-9", displayName: "열람자" };
  const intruder = new FakeWebSocket("ws://portal.test/api/collab/ws/note%3Anote-1", ["portal-collab", JSON.stringify({ key: "note:note-1", mode: "read", userId: "student-9" })]);
  await waitUntil(() => intruder.server.controls.some((message) => message.t === "hello"), 2000, "읽기 연결에도 hello가 온다");
  const room = roomFor("note:note-1");
  const storedBefore = room.storage.updates.length;
  const forged = new Y.Doc();
  forged.getXmlFragment("default").insert(0, [new Y.XmlElement("paragraph")]);
  forged.getMap("meta").set("title", "읽기 연결이 쓴 제목");
  intruder.send(messageUpdate(Y.encodeStateAsUpdate(forged)));
  await waitUntil(() => intruder.server.controls.some((message) => message.t === "error" && message.code === "read-only"), 2000, "room이 읽기 연결의 쓰기를 거부해야 합니다.");
  assert.equal(room.storage.updates.length, storedBefore, "거부된 update는 저장되지 않는다");
  assert.notEqual(writerDoc.getMap("meta").get("title"), "읽기 연결이 쓴 제목", "다른 연결에 전달되지 않는다");
  intruder.close(1000, "done");
  forged.destroy();

  // 읽기 화면(LiveNoteArticle)은 작성자 입력을 실시간으로 보여 준다.
  const reader = await env.mount(
    <LiveNoteArticle
      note={{ ...note, createdAt: new Date("2026-11-01T00:00:00Z"), updatedAt: new Date("2026-11-01T00:00:00Z") }}
      authorName="Stann"
      now={Date.parse("2026-11-01T01:00:00Z")}
      parent={{ href: "/dashboard/student", label: "노트", backLabel: "노트 목록으로" }}
      historyHref="/dashboard/notes/note-1/history"
    />,
  );
  await waitUntil(() => bodyOf(reader)?.value === "처음 본문", 4000, "읽기 화면이 room의 본문을 보여야 합니다.");
  assert.equal(bodyOf(reader)!.disabled, true, "읽기 화면의 편집기는 잠겨 있다");
  assert.match(reader.container.textContent ?? "", /읽기 전용/u);

  await act(async () => {
    writerDoc.transact(() => writerDoc.getMap("meta").set("title", "실시간으로 바뀐 제목"));
    setFragmentText(writerDoc, "작성자가 방금 쓴 글");
  });
  await waitUntil(
    () => bodyOf(reader)?.value === "작성자가 방금 쓴 글" && (reader.container.textContent ?? "").includes("실시간으로 바뀐 제목"),
    4000,
    "읽기 화면에 작성자의 제목·본문이 실시간으로 나타나야 합니다.",
  );
  assert.equal(tokenRequests.length >= 2, true);
  // 읽기 화면은 서버에 어떤 update도 보내지 않았다: room 내용은 작성자 쪽 변경만 반영한다.
  const stored = room.storage.toDoc();
  assert.equal(fragmentText(stored), "작성자가 방금 쓴 글");
  stored.destroy();
});

// ---------------------------------------------------------------------------
// 3. 혼자 모드(공동 편집 binding 없음)에서 새 노트 만들기
// ---------------------------------------------------------------------------

test("혼자 모드 새 노트는 제목·본문이 갖춰지면 생성 action을 한 번 부르고, 같은 편집기가 수정 저장으로 이어진다", { concurrency: false }, async (context) => {
  const env = setupBrowser(context);
  tokenPolicy = { collab: false, mode: "write", userId: "student-1", displayName: "김학생" };
  type CreateResult = import("@/lib/actions/privateNotes").CreateNoteState;
  type UpdateResult = import("@/lib/actions/privateNotes").UpdateNoteState;
  const created: Record<string, FormDataEntryValue>[] = [];
  const updated: { noteId: string; data: Record<string, FormDataEntryValue> }[] = [];
  const createAction = async (_previous: object, formData: FormData): Promise<CreateResult> => {
    const data = Object.fromEntries(formData);
    created.push(data);
    // 서버는 operationId에서 결정적으로 나온 id를 쓴다(room key와 같은 id).
    const id = deriveCreationResourceId(String(data.operationId), JSON.stringify(["private-note", "student-1", "student-1"]));
    return { success: true, note: { id, title: String(data.title), contentHtml: String(data.contentHtml), noteDate: null, createdAt: new Date(), version: 1 } };
  };
  const updateAction = async (noteId: string, _previous: object, formData: FormData): Promise<UpdateResult> => {
    const data = Object.fromEntries(formData);
    updated.push({ noteId, data });
    return { success: true, note: { id: noteId, title: String(data.title), contentHtml: String(data.contentHtml), noteDate: null, version: 2 } };
  };

  const { NoteMountBudget, NoteMountBudgetContext } = await import("@/components/app-shell/tabs/note-mount-budget");
  const budget = new NoteMountBudget();
  const screen = (background: boolean) => (
    <NoteMountBudgetContext.Provider value={budget}>
      <NoteEditorForm
        actorId="student-1"
        create={{ studentId: "student-1", action: createAction, updateAction, returnTo: "/dashboard/student/notes" }}
        panel={{ background, statusSlot: null }}
        document={{ renderBars: ({ noteId, version, status }) => <div data-saved-note={noteId} data-version={version}>{status}</div> }}
      />
    </NoteMountBudgetContext.Provider>
  );
  const device = await env.mount(screen(false));
  await waitReady(device);
  assert.equal(formOf(device).dataset.collabStatus, "solo");
  assert.equal(formOf(device).dataset.collabSaver, "true", "혼자 모드는 이 탭이 저장한다");
  assert.equal(openSockets.size, 0, "혼자 모드는 WebSocket을 열지 않는다");
  const titleBefore = titleOf(device);
  const bodyBefore = bodyOf(device)!;
  const mountsBefore = editorMounts;

  // 제목만 있으면 만들지 않는다.
  await act(async () => typeInto(env, titleOf(device), "새로 쓰는 노트"));
  await act(async () => { await new Promise((resolve) => setTimeout(resolve, 1900)); });
  assert.equal(created.length, 0, "본문이 비어 있으면 만들지 않는다");

  // 본문까지 갖춰지면 쉼 뒤 한 번 만든다.
  await act(async () => typeInto(env, bodyOf(device)!, "첫 문장"));
  await waitUntil(() => created.length === 1, 5000, "제목과 본문이 있으면 생성 action을 불러야 합니다.");
  assert.equal(created[0]!.title, "새로 쓰는 노트");
  assert.equal(created[0]!.contentHtml, "<p>첫 문장</p>");
  assert.ok(created[0]!.operationId, "생성 요청 id를 보낸다");
  assert.equal("baseRevision" in created[0]!, false, "생성에는 기준 revision이 없다");

  // 생성 뒤: 주소만 문서 주소로 바뀌고 편집기·제목 칸은 그대로(remount 없음).
  await waitUntil(() => env.browserWindow.location.pathname.startsWith("/dashboard/notes/"), 3000, "주소가 문서 주소로 바뀌어야 합니다.");
  const createdId = env.browserWindow.location.pathname.split("/").pop()!;
  assert.equal(createdId, deriveCreationResourceId(String(created[0]!.operationId), JSON.stringify(["private-note", "student-1", "student-1"])));
  assert.equal(new URL(env.browserWindow.location.href).searchParams.get("returnTo"), "/dashboard/student/notes");
  assert.equal(titleOf(device), titleBefore, "제목 칸 노드가 그대로");
  assert.equal(bodyOf(device), bodyBefore, "편집기 노드가 그대로");
  assert.equal(editorMounts, mountsBefore, "편집기를 다시 mount하지 않는다");
  assert.match(device.container.textContent ?? "", /저장됨/u);

  // 이어 쓰면 수정 action으로 저장한다(생성은 다시 부르지 않는다).
  await act(async () => typeInto(env, bodyOf(device)!, "첫 문장 이어 쓴 문장"));
  await waitUntil(() => updated.length === 1, 5000, "생성 뒤에는 수정 action으로 저장해야 합니다.");
  assert.equal(updated[0]!.noteId, createdId);
  assert.equal(updated[0]!.data.contentHtml, "<p>첫 문장 이어 쓴 문장</p>");
  assert.equal(updated[0]!.data.baseRevision, "1", "생성 응답의 version을 기준으로 한다");
  await act(async () => { await new Promise((resolve) => setTimeout(resolve, 300)); });
  assert.equal(created.length, 1);
  assert.equal(updated.length, 1);
  assert.equal(titleOf(device), titleBefore);
  assert.equal(bodyOf(device), bodyBefore);
  assert.equal(editorMounts, mountsBefore);
  assertNoChooser(device, "생성 뒤");
  assert.deepEqual(tokenRequests.length, 1, "생성 전후 같은 room을 쓰므로 토큰은 다시 받지 않는다");

  await device.rerender(screen(true));
  const release = budget.register("next");
  await act(async () => {
    budget.foreground("next", true);
    budget.register("third");
    budget.foreground("third", true);
  });
  await waitUntil(() => !bodyOf(device), 3000, "숨긴 작성 화면의 편집기만 내린다");
  await act(async () => release());
  await device.rerender(screen(false));
  await waitReady(device);
  assert.equal(device.container.querySelector("[data-saved-note]")?.getAttribute("data-saved-note"), createdId);
  assert.equal(device.container.querySelector("[data-saved-note]")?.getAttribute("data-version"), "2");
  assert.equal(bodyOf(device)?.value, "첫 문장 이어 쓴 문장");
  assert.equal(created.length, 1);
});

test("새 노트 저장을 기다리는 중에 앱 안 이동으로 화면이 사라지면 노트는 만들되, 옮겨 간 화면의 주소는 바꾸지 않는다", { concurrency: false }, async (context) => {
  const env = setupBrowser(context);
  tokenPolicy = { collab: false, mode: "write", userId: "student-1", displayName: "김학생" };
  type CreateResult = import("@/lib/actions/privateNotes").CreateNoteState;
  const created: Record<string, FormDataEntryValue>[] = [];
  const saved: string[] = [];
  const createAction = async (_previous: object, formData: FormData): Promise<CreateResult> => {
    const data = Object.fromEntries(formData);
    created.push(data);
    // 응답이 화면이 사라진 뒤에 온다.
    await new Promise((resolve) => setTimeout(resolve, 50));
    const id = deriveCreationResourceId(String(data.operationId), JSON.stringify(["private-note", "student-1", "student-1"]));
    return { success: true, note: { id, title: String(data.title), contentHtml: String(data.contentHtml), noteDate: null, createdAt: new Date(), version: 1 } };
  };
  const device = await env.mount(
    <NoteEditorForm
      actorId="student-1"
      create={{ studentId: "student-1", action: createAction, updateAction: async () => ({}), returnTo: "/dashboard/student/notes" }}
      onSaved={(note) => saved.push(note.id)}
    />,
  );
  await waitReady(device);
  await act(async () => typeInto(env, titleOf(device), "떠나기 직전 새 노트"));
  await act(async () => typeInto(env, bodyOf(device)!, "첫 문장"));
  assert.equal(created.length, 0, "입력 직후에는 아직 만들지 않는다");

  // 사이드바 링크처럼 앱 안 이동으로 화면이 사라지고, 주소는 이미 옮겨 간 화면의 것이다.
  await device.unmount();
  env.browserWindow.history.replaceState(null, "", "/dashboard/student?section=workspace&view=calendar");
  await waitUntil(() => created.length === 1, 3000, "화면이 사라질 때 기다리던 생성을 보내야 합니다.");
  await waitUntil(() => saved.length === 1, 3000, "만든 노트는 부모 목록에 알려야 합니다.");
  await act(async () => { await new Promise((resolve) => setTimeout(resolve, 200)); });
  assert.equal(
    `${env.browserWindow.location.pathname}${env.browserWindow.location.search}`,
    "/dashboard/student?section=workspace&view=calendar",
    "이미 옮겨 간 화면의 주소를 노트 주소로 바꾸지 않는다",
  );
  assert.equal(created.length, 1, "한 번만 만든다");
});

// ---------------------------------------------------------------------------
// 4. 결정적 시드
// ---------------------------------------------------------------------------

test("같은 head로 만든 시드는 몇 번을 합쳐도 본문이 겹치지 않고, 내용이 다르면 서로 다른 시드가 된다", { concurrency: false }, async (context) => {
  setupBrowser(context);
  const extensions = createFullEditorExtensions();
  const input = { key: "note:note-1", version: 3, html: "<p>안녕하세요</p><p>둘째 줄</p>", fields: { title: "제목", noteDate: "2026-11-01" } };

  const first = buildCollabSeedUpdate(input, extensions);
  const second = buildCollabSeedUpdate(input, extensions);
  assert.deepEqual(Array.from(first), Array.from(second), "같은 입력은 같은 바이트");
  assert.equal(collabSeedClientId(input), collabSeedClientId({ ...input }));
  // version만 다르고 내용이 같은 head는 같은 시드다(다른 version으로 시드해도 본문이 겹치지 않는다).
  assert.equal(collabSeedClientId(input), collabSeedClientId({ ...input, version: 4 }));
  assert.deepEqual(Array.from(buildCollabSeedUpdate({ ...input, version: 4 }, extensions)), Array.from(first));
  assert.notEqual(collabSeedClientId(input), collabSeedClientId({ ...input, html: "<p>다름</p>" }));

  // 같은 시드를 두 번 적용해도 한 번만 들어간다.
  const doc = new Y.Doc();
  Y.applyUpdate(doc, first);
  Y.applyUpdate(doc, second);
  Y.applyUpdate(doc, first);
  assert.equal(collabDocHtml(doc, extensions), "<p>안녕하세요</p><p>둘째 줄</p>");
  assert.equal(doc.getMap("meta").get("title"), "제목");
  assert.equal(doc.getMap("meta").get("seeded"), true);

  // 두 기기가 따로 시드한 뒤 서로 합쳐도 겹치지 않는다(어느 쪽이 먼저든).
  const deviceA = new Y.Doc();
  const deviceB = new Y.Doc();
  Y.applyUpdate(deviceA, buildCollabSeedUpdate(input, extensions));
  Y.applyUpdate(deviceB, buildCollabSeedUpdate(input, extensions));
  Y.applyUpdate(deviceA, Y.encodeStateAsUpdate(deviceB));
  Y.applyUpdate(deviceB, Y.encodeStateAsUpdate(deviceA));
  assert.equal(collabDocHtml(deviceA, extensions), "<p>안녕하세요</p><p>둘째 줄</p>");
  assert.equal(collabDocHtml(deviceB, extensions), "<p>안녕하세요</p><p>둘째 줄</p>");
  assert.deepEqual(Array.from(Y.encodeStateVector(deviceA)), Array.from(Y.encodeStateVector(deviceB)));

  // 제목만 다른 head로 따로 시드해도 본문은 겹치지 않고 제목은 하나로 수렴한다.
  const titleA = new Y.Doc();
  const titleB = new Y.Doc();
  Y.applyUpdate(titleA, buildCollabSeedUpdate({ ...input, fields: { ...input.fields, title: "A 제목" } }, extensions));
  Y.applyUpdate(titleB, buildCollabSeedUpdate({ ...input, fields: { ...input.fields, title: "B 제목" } }, extensions));
  Y.applyUpdate(titleA, Y.encodeStateAsUpdate(titleB));
  Y.applyUpdate(titleB, Y.encodeStateAsUpdate(titleA));
  assert.equal(collabDocHtml(titleA, extensions), "<p>안녕하세요</p><p>둘째 줄</p>");
  assert.equal(titleA.getMap("meta").get("title"), titleB.getMap("meta").get("title"));
  titleA.destroy();
  titleB.destroy();

  // 빈 head는 빈 문단 하나로 시작하고 시드 표시만 남는다.
  const empty = new Y.Doc();
  Y.applyUpdate(empty, buildCollabSeedUpdate({ key: "note:empty", version: 0, html: "" }, extensions));
  assert.equal(collabDocHtml(empty, extensions), "<p></p>");
  assert.equal(empty.getMap("meta").get("seeded"), true);
  for (const target of [doc, deviceA, deviceB, empty]) target.destroy();
});

// ---------------------------------------------------------------------------
// 남은 한계(L1~L8) 클라이언트 흐름
// ---------------------------------------------------------------------------

function recoveredKeys(env: Env): string[] {
  const storage = env.browserWindow.localStorage;
  const keys: string[] = [];
  for (let index = 0; index < storage.length; index += 1) {
    const key = storage.key(index);
    if (key?.startsWith("portal-collab-recovered:")) keys.push(key);
  }
  return keys;
}

const retryButtonOf = (device: Device) =>
  [...device.container.querySelectorAll("button")].find((button) => button.textContent === "다시 시도") as HTMLButtonElement | undefined;

/**
 * 서버 복원 action이 하는 일(준비 → D1 commit → 보관 → 서버가 만든 한 update 적용)을 메모리 room에 그대로 한다.
 * `beforeApply`는 room이 보관하는 동안(서버가 복원 update를 만드는 사이) 일어나는 일이다. 그 입력은 room이 아직 받지 않았다.
 */
async function restoreRoom(
  key: string,
  target: number,
  revision: { html: string; fields: Record<string, string> },
  beforeApply?: () => Promise<void>,
): Promise<void> {
  const core = roomFor(key).core;
  const id = `restore-${target}`;
  const begun = core.restoreBegin(id);
  assert.equal(begun.ok, true, "복원 준비");
  const held = core.restoreHold(id);
  assert.ok(held.ok, "복원 보관");
  const update = buildCollabRestoreUpdate({ base: held.base, current: held.state, html: revision.html, fields: revision.fields, lifecycle: target });
  if (beforeApply) {
    await beforeApply();
    await act(async () => { await new Promise((resolve) => setTimeout(resolve, 50)); });
  }
  await act(async () => {
    assert.deepEqual(core.restoreApply(id, target, update), { ok: true, applied: true, lifecycle: target });
  });
}

const choiceOf = (device: Device) => device.container.querySelector<HTMLElement>("[data-restore-choice]");
const buttonOf = (device: Device, label: string) =>
  [...device.container.querySelectorAll("button")].find((button) => button.textContent === label) as HTMLButtonElement | undefined;

test("처음 열 때 최신 head 조회가 실패하면 화면의 옛 내용으로 시드하지 않고 재시도 안내·버튼을 보이며, 조회되면 그 head로 연다", { concurrency: false }, async (context) => {
  const env = setupBrowser(context);
  const note = { id: "note-1", title: "화면 제목", contentHtml: "<p>화면 본문</p>", noteDate: null, version: 1 };
  seedFailuresLeft = 1000;
  const device = await env.mount(<NoteEditorForm actorId="student-1" note={note} action={async () => ({})} />);
  await waitUntil(() => Boolean(retryButtonOf(device)), 8000, `조회 실패 안내: ${device.container.textContent}`);
  assert.match(device.container.textContent ?? "", /최신 내용을 불러오지 못했습니다/u);
  assert.equal(device.container.querySelector("[data-note-preview]")?.textContent, "화면 본문");
  assert.equal(bodyOf(device), null, "미리보기는 편집할 수 없다");
  assert.equal(fragmentText(rooms.get("note:note-1")!.storage.toDoc()), "", "room에 옛 내용을 시드하지 않는다");
  seedFailuresLeft = 0;
  seedHeads.set(note.id, { title: "서버 제목", contentHtml: "<p>서버 본문</p>", noteDate: null, version: 3, lifecycle: 0 });
  await act(async () => retryButtonOf(device)?.click());
  await waitUntil(() => bodyOf(device)?.value === "서버 본문", 8000, "최신 head로 열려야 합니다.");
  assert.equal(titleOf(device).value, "서버 제목");
  assert.equal(device.container.querySelector("[data-note-preview]"), null, "열린 문서에 서버 미리보기가 중복되지 않는다");
});

test("복원은 같은 문서의 한 편집: 두 기기 모두 편집기를 다시 만들지 않고 잠기지 않은 채 복원본을 받고, 겹친 입력이 없으면 선택 안내 없이 이어서 입력한다", { concurrency: false }, async (context) => {
  const env = setupBrowser(context);
  const note = { id: "note-1", title: "원래 제목", contentHtml: "<p>원래 본문</p>", noteDate: null, version: 1 };
  seedHeads.set(note.id, note);
  const okAction = async (_previous: unknown, formData: FormData) => ({
    success: true,
    note: { id: "note-1", title: String(formData.get("title")), contentHtml: String(formData.get("contentHtml")), noteDate: null, version: 2 },
  });
  const deviceA = await env.mount(<NoteEditorForm actorId="student-1" note={note} action={okAction} />);
  await waitReady(deviceA);
  const deviceB = await env.mount(<NoteEditorForm actorId="student-1" note={note} action={okAction} />);
  await waitReady(deviceB);
  await waitUntil(() => [deviceA, deviceB].every((device) => formOf(device).dataset.collabStatus === "connected"), 4000, "두 기기 연결");
  await act(async () => { await new Promise((resolve) => setTimeout(resolve, 100)); });
  const mounts = editorMounts;
  const tokens = tokenRequests.length;
  let lockedSeen = false;
  const watch = setInterval(() => {
    if ([deviceA, deviceB].some((device) => titleOf(device).disabled || bodyOf(device)?.disabled || !bodyOf(device))) lockedSeen = true;
  }, 5);
  try {
    await restoreRoom("note:note-1", 5, { html: "<p>복원한 본문</p>", fields: { title: "복원한 제목", noteDate: "" } });
    await waitUntil(
      () => [deviceA, deviceB].every((device) => bodyOf(device)?.value === "복원한 본문" && titleOf(device).value === "복원한 제목"),
      4000,
      `두 기기 모두 복원본: ${bodyOf(deviceA)?.value} / ${bodyOf(deviceB)?.value}`,
    );
  } finally {
    clearInterval(watch);
  }
  assert.equal(editorMounts, mounts, "편집기를 다시 만들지 않는다(remount 0)");
  assert.equal(lockedSeen, false, "복원 중 입력이 잠기거나 '불러오는 중'으로 바뀌지 않는다");
  assert.equal(tokenRequests.length, tokens, "다시 연결하지 않는다");
  assert.equal(choiceOf(deviceA), null, "겹친 입력이 없으면 선택 안내가 없다");
  assert.equal(choiceOf(deviceB), null);
  // 복원 뒤 바로 이어서 입력하면 다른 기기에 그대로 간다.
  const docA = mountedDocs.find((doc) => doc === mountedDocs[0])!;
  await act(async () => setFragmentText(docA, "복원한 본문 이어 쓰기"));
  await waitUntil(() => bodyOf(deviceB)?.value === "복원한 본문 이어 쓰기", 3000, "복원 뒤 입력이 다른 기기에 간다");
  assert.deepEqual(recoveredKeys(env), [], "복구본을 남기지 않는다");
});

test("복원과 겹친 이 기기 입력(room이 받기 전): 문서에 남고 비차단 선택 안내가 뜨며, 제거·되돌리기가 되고 고르지 않아도 입력이 이어진다", { concurrency: false }, async (context) => {
  const env = setupBrowser(context);
  const note = { id: "note-1", title: "제목", contentHtml: "<p>첫 문단</p>", noteDate: null, version: 1 };
  seedHeads.set(note.id, note);
  const device = await env.mount(<NoteEditorForm actorId="student-1" note={note} action={async () => ({ success: true })} />);
  await waitReady(device);
  await waitUntil(() => formOf(device).dataset.collabStatus === "connected", 3000, "연결");
  await act(async () => { await new Promise((resolve) => setTimeout(resolve, 100)); });
  const mounts = editorMounts;
  const doc = mountedDocs[0]!;
  // room이 복원 update를 만드는 사이(보관 중) 이 기기가 입력한다: room은 아직 받지 않았다(ack 전).
  await restoreRoom("note:note-1", 7, { html: "<p>되돌린 문단</p>", fields: { title: "제목", noteDate: "" } }, async () => {
    await act(async () => setFragmentText(doc, "첫 문단 내 입력"));
  });
  await waitUntil(() => choiceOf(device)?.dataset.restoreChoice === "offer", 6000, `선택 안내가 떠야 합니다: ${device.container.textContent}`);
  const kept = bodyOf(device)!.value;
  assert.match(kept, /되돌린 문단/u, "복원본이 들어간다");
  assert.match(kept, /내 입력/u, `내 입력이 문서에 남는다: ${kept}`);
  assert.equal(titleOf(device).disabled, false, "선택을 기다리는 동안에도 입력할 수 있다(모달 아님)");
  assert.equal(editorMounts, mounts, "remount 없음");
  assert.equal(choiceOf(device)?.getAttribute("role"), "status");
  await act(async () => buttonOf(device, "내 입력 제거")!.click());
  await waitUntil(() => choiceOf(device)?.dataset.restoreChoice === "removed", 3000, "제거 상태");
  assert.equal(bodyOf(device)!.value, "되돌린 문단", "제거하면 복원본 그대로");
  await waitUntil(() => fragmentText(rooms.get("note:note-1")!.storage.toDoc()) === "되돌린 문단", 3000, "제거가 room에도 간다");
  await act(async () => buttonOf(device, "되돌리기")!.click());
  await waitUntil(() => /내 입력/u.test(bodyOf(device)!.value), 3000, "되돌리기로 내 입력이 돌아온다");
  assert.equal(choiceOf(device)?.dataset.restoreChoice, "offer");
  await act(async () => buttonOf(device, "내 입력 유지")!.click());
  assert.equal(choiceOf(device), null, "유지하면 안내를 닫는다");
  assert.equal(editorMounts, mounts);
});

test("복원과 겹친 입력을 되살린 뒤 ack가 오지 않아 재시도해도 다시 합치지 않는다: 그 사이 고쳐 쓴 문단 옆에 되살린 문단이 또 생기지 않는다", { concurrency: false }, async (context) => {
  const env = setupBrowser(context);
  context.after(() => { stalledUplink = false; });
  const note = { id: "note-1", title: "제목", contentHtml: "<p>첫 문단</p>", noteDate: null, version: 1 };
  seedHeads.set(note.id, note);
  const device = await env.mount(<NoteEditorForm actorId="student-1" note={note} action={async () => ({ success: true })} />);
  await waitReady(device);
  await waitUntil(() => formOf(device).dataset.collabStatus === "connected", 3000, "연결");
  await act(async () => { await new Promise((resolve) => setTimeout(resolve, 100)); });
  const doc = mountedDocs[0]!;
  // 되살리는 편집(collab-rebase)을 보내는 순간부터 연결이 멈춘다: 문서에는 들어갔지만 ack가 오지 않는다.
  const stallOnReapply = (transaction: Y.Transaction) => {
    if (transaction.origin !== "collab-rebase") return;
    stalledUplink = true;
    doc.off("beforeTransaction", stallOnReapply); // 처음 되살릴 때만 멈춘다.
  };
  doc.on("beforeTransaction", stallOnReapply);
  context.after(() => doc.off("beforeTransaction", stallOnReapply));
  await restoreRoom("note:note-1", 7, { html: "<p>되돌린 문단</p>", fields: { title: "제목", noteDate: "" } }, async () => {
    await act(async () => setFragmentText(doc, "첫 문단 내 입력"));
  });
  await waitUntil(() => stalledUplink && /내 입력/u.test(bodyOf(device)!.value) && /되돌린 문단/u.test(bodyOf(device)!.value), 6000, `복원본 위에 내 입력을 되살려야 합니다: ${bodyOf(device)?.value}`);
  // 사용자가 되살아난 문단을 통째로 고쳐 쓴다. 이 뒤로 문서에 "내 입력"·"되돌린 문단"은 없어야 한다.
  // (병합 함수만으로는 "내가 고친 블록을 상대가 바꿈"과 구분할 수 없어, 다시 합치면 되살린 문단을 한 번 더 붙인다.)
  await act(async () => setFragmentText(doc, "다시 쓴 글"));
  // ack 대기(5초)가 실패해 재시도가 예약될 때까지 기다린 뒤 연결을 되살린다(끊고 다시 붙으면 밀린 update가 간다).
  await act(async () => { await new Promise((resolve) => setTimeout(resolve, 5300)); });
  stalledUplink = false;
  for (const socket of [...openSockets]) socket.closeFromServer(1006, "network");
  // 재시도가 끝나면(ack 확인) 선택 안내가 뜬다.
  await waitUntil(() => choiceOf(device)?.dataset.restoreChoice === "offer", 12000, `재시도 뒤 작업이 끝나야 합니다: ${device.container.textContent}`);
  assert.equal(bodyOf(device)!.value, "다시 쓴 글", "재시도는 이미 반영한 병합을 다시 하지 않는다(되살린 문단을 한 번 더 붙이지 않는다).");
  await waitUntil(() => fragmentText(rooms.get("note:note-1")!.storage.toDoc()) === "다시 쓴 글", 3000, "room도 같은 내용이다");
});

test("오프라인 중 다른 기기가 복원해도 다시 연결하면 같은 편집기에서 복원본 위에 오프라인 입력이 남고 선택할 수 있다", { concurrency: false }, async (context) => {
  const env = setupBrowser(context);
  const note = { id: "note-1", title: "제목", contentHtml: "<p>처음</p>", noteDate: null, version: 1 };
  seedHeads.set(note.id, note);
  const device = await env.mount(<NoteEditorForm actorId="student-1" note={note} action={async () => ({ success: true })} />);
  await waitReady(device);
  await waitUntil(() => formOf(device).dataset.collabStatus === "connected", 3000, "연결");
  const mounts = editorMounts;
  await goOffline(env, device);
  assert.equal(titleOf(device).disabled, false, "오프라인에서도 입력할 수 있다");
  await act(async () => typeInto(env, titleOf(device), "오프라인 제목"));
  await act(async () => setFragmentText(mountedDocs[0]!, "처음 오프라인 입력"));
  await restoreRoom("note:note-1", 4, { html: "<p>복원본</p>", fields: { title: "제목", noteDate: "" } });
  tokenOffline = false;
  await act(async () => { env.browserWindow.dispatchEvent(new env.browserWindow.Event("online")); });
  await waitUntil(() => choiceOf(device)?.dataset.restoreChoice === "offer", 8000, `선택 안내: ${device.container.textContent} ${bodyOf(device)?.value}`);
  assert.match(bodyOf(device)!.value, /복원본/u);
  assert.match(bodyOf(device)!.value, /오프라인 입력/u, "오프라인 입력이 문서에 남는다");
  assert.equal(titleOf(device).value, "오프라인 제목", "칸 입력도 남는다");
  assert.equal(editorMounts, mounts, "remount 없음");
  await waitUntil(() => /오프라인 입력/u.test(fragmentText(rooms.get("note:note-1")!.storage.toDoc())), 3000, "연결 뒤 room으로 전송된다");
});

test("L1: 복원 commit 뒤 room 반영 전 저장은 옛 lifecycle이라 거부되고 다시 연결하지 않으며, 반영 뒤 새 lifecycle로 저장된다", { concurrency: false }, async (context) => {
  const env = setupBrowser(context);
  const note = { id: "note-1", title: "제목", contentHtml: "<p>본문</p>", noteDate: null, version: 1 };
  seedHeads.set(note.id, { ...note, lifecycle: 0 });
  let d1Lifecycle = 0;
  const saves: Record<string, FormDataEntryValue>[] = [];
  const action = async (_previous: unknown, formData: FormData) => {
    const data = Object.fromEntries(formData);
    saves.push(data);
    if (Number(data.collabEpoch ?? 0) !== d1Lifecycle) return { error: "stale", collabStale: true, conflictKind: "COLLAB_STALE" as const };
    return { success: true, note: { id: "note-1", title: String(data.title), contentHtml: String(data.contentHtml), noteDate: null, version: saves.length + 1 } };
  };
  const device = await env.mount(<NoteEditorForm actorId="student-1" note={note} action={action} />);
  await waitReady(device);
  await waitUntil(() => formOf(device).dataset.collabStatus === "connected" && formOf(device).dataset.collabSaver === "true", 3000, "연결·저장 담당");
  const tokens = tokenRequests.length;
  d1Lifecycle = 3; // 다른 화면의 복원 commit(room 반영 전)
  await act(async () => typeInto(env, titleOf(device), "복원 사이 입력"));
  await waitUntil(() => saves.some((save) => save.title === "복원 사이 입력"), 4000, "저장 시도");
  const stale = saves.find((save) => save.title === "복원 사이 입력")!;
  assert.equal(String(stale.collabEpoch ?? "0"), "0", "옛 스냅샷은 옛 lifecycle을 싣는다");
  await act(async () => { await new Promise((resolve) => setTimeout(resolve, 300)); });
  assert.equal(tokenRequests.length, tokens, "거부돼도 다시 연결하지 않는다");
  assert.notEqual(formOf(device).dataset.autosave, "error", "오류가 아니라 복원 반영 대기");
  assert.equal(titleOf(device).disabled, false, "입력은 계속 받는다");
  await restoreRoom("note:note-1", 3, { html: "<p>본문</p>", fields: { title: "제목", noteDate: "" } });
  await waitUntil(() => saves.some((save) => String(save.collabEpoch) === "3"), 6000, `반영 뒤 새 lifecycle로 저장: ${JSON.stringify(saves.map((save) => save.collabEpoch))}`);
});

test("휴지통으로 옮기면 같은 편집기가 그 자리에서 잠기고 안내하며, 되살리면 다시 연결해 같은 편집기로 이어진다", { concurrency: false }, async (context) => {
  const env = setupBrowser(context);
  const note = { id: "note-1", title: "제목", contentHtml: "<p>본문</p>", noteDate: null, version: 1 };
  seedHeads.set(note.id, note);
  const device = await env.mount(<NoteEditorForm actorId="student-1" note={note} action={async () => ({ success: true })} />);
  await waitReady(device);
  await waitUntil(() => formOf(device).dataset.collabStatus === "connected", 3000, "연결");
  const mounts = editorMounts;
  tokenTrashed = true;
  await act(async () => { rooms.get("note:note-1")!.core.closeAll(true); });
  await waitUntil(() => formOf(device).dataset.collabStatus === "trashed", 4000, `휴지통 상태: ${formOf(device).dataset.collabStatus}`);
  assert.equal(titleOf(device).disabled, true, "휴지통 문서는 입력을 받지 않는다");
  assert.equal(bodyOf(device)?.disabled, true);
  assert.match(device.container.textContent ?? "", /휴지통/u);
  assert.equal(editorMounts, mounts, "편집기를 내리지 않는다");
  tokenTrashed = false;
  await act(async () => { env.browserWindow.dispatchEvent(new env.browserWindow.Event("online")); });
  await waitUntil(() => formOf(device).dataset.collabStatus === "connected" && !titleOf(device).disabled, 4000, "되살리면 다시 편집");
  assert.equal(bodyOf(device)?.value, "본문", "같은 문서로 이어진다");
  assert.equal(editorMounts, mounts, "remount 없음");
});

test("전에 연 노트는 권한 응답 전에 기기 보관본으로 바로 입력하고, 연결되면 그 사이 다른 기기가 쓴 글과 합친다", { concurrency: false }, async (context) => {
  const env = setupBrowser(context);
  Object.defineProperty(globalThis, "indexedDB", { configurable: true, value: {} });
  context.after(() => { Reflect.deleteProperty(globalThis, "indexedDB"); });
  const { collabDocDbName, collabConfirmedDbName, collabGenerationStorageKey } = await import("@/lib/collab/client/local-store");
  const note = { id: "note-1", title: "제목", contentHtml: "<p>본문</p>", noteDate: null, version: 1 };
  const seed = buildCollabSeedUpdate({ key: "note:note-1", version: 1, html: note.contentHtml, fields: { title: "제목", noteDate: "" } }, createFullEditorExtensions());
  for (const name of [collabDocDbName("student-1", "note:note-1", 0), collabConfirmedDbName("student-1", "note:note-1", 0)]) deviceCopies.set(name, seed);
  env.browserWindow.localStorage.setItem(collabGenerationStorageKey("student-1", "note:note-1"), JSON.stringify({ gen: 0, synced: true }));
  const room = roomFor("note:note-1");
  room.storage.appendUpdate(seed);
  const elsewhere = new Y.Doc();
  Y.applyUpdate(elsewhere, seed);
  const before = Y.encodeStateVector(elsewhere);
  elsewhere.getMap("meta").set("title", "다른 기기 제목");
  room.storage.appendUpdate(Y.encodeStateAsUpdate(elsewhere, before));

  let release = () => {};
  const held = new Promise<void>((resolve) => { release = resolve; });
  tokenHandler = async () => {
    await held;
    const { userId, displayName } = tokenPolicy;
    return Response.json({ collab: true, key: "note:note-1", mode: "write", userId, displayName, token: JSON.stringify({ key: "note:note-1", mode: "write", userId }), path: `/api/collab/ws/${encodeURIComponent("note:note-1")}`, expiresIn: 60 });
  };
  const device = await env.mount(<NoteEditorForm actorId="student-1" note={note} action={async () => ({})} />);
  await waitReady(device);
  assert.equal(formOf(device).dataset.collabStatus, "connecting", "권한 응답 전");
  assert.equal(bodyOf(device)!.disabled, false);
  assert.equal("withState" in (tokenRequests[0] as object), false, "보관본이 있으면 room 상태를 청하지 않는다");
  const mounts = editorMounts;
  await act(async () => setFragmentText(mountedDocs[0]!, "본문에 먼저 쓴 글"));
  release();
  await waitUntil(() => formOf(device).dataset.collabStatus === "connected", 3000, "연결돼야 합니다.");
  await waitUntil(() => fragmentText(room.storage.toDoc()) === "본문에 먼저 쓴 글", 3000, "먼저 쓴 글이 room에 한 번 들어간다");
  assert.equal(titleOf(device).value, "다른 기기 제목");
  assert.equal(editorMounts, mounts, "편집기를 다시 만들지 않는다");
});

for (const written of ["권한 응답 전에", "지난번 오프라인에서"]) test(`다른 기기가 지운 문단에 ${written} 쓴 글은 병합 뒤에도 남고 이 탭이 계속 저장한다`, { concurrency: false }, async (context) => {
  const env = setupBrowser(context);
  Object.defineProperty(globalThis, "indexedDB", { configurable: true, value: {} });
  context.after(() => { Reflect.deleteProperty(globalThis, "indexedDB"); });
  const { collabDocDbName, collabConfirmedDbName, collabGenerationStorageKey } = await import("@/lib/collab/client/local-store");
  const seed = buildCollabSeedUpdate({ key: "note:note-1", version: 1, html: "<p>지워질 문단</p><p>남는 문단</p>", fields: { title: "제목", noteDate: "" } }, createFullEditorExtensions());
  for (const name of [collabDocDbName("student-1", "note:note-1", 0), collabConfirmedDbName("student-1", "note:note-1", 0)]) deviceCopies.set(name, seed);
  const write = (doc: Y.Doc) => {
    const run = (doc.getXmlFragment("default").get(0) as Y.XmlElement).get(0) as Y.XmlText;
    run.insert(run.length, " 새로 쓴 글");
  };
  if (written === "지난번 오프라인에서") {
    const copy = new Y.Doc();
    Y.applyUpdate(copy, seed);
    write(copy);
    deviceCopies.set(collabDocDbName("student-1", "note:note-1", 0), Y.encodeStateAsUpdate(copy));
  }
  env.browserWindow.localStorage.setItem(collabGenerationStorageKey("student-1", "note:note-1"), JSON.stringify({ gen: 0, synced: true }));
  const elsewhere = new Y.Doc();
  Y.applyUpdate(elsewhere, seed);
  elsewhere.getXmlFragment("default").delete(0, 1);
  const room = roomFor("note:note-1");
  room.storage.appendUpdate(Y.encodeStateAsUpdate(elsewhere));
  let release = () => {};
  const held = new Promise<void>((resolve) => { release = resolve; });
  tokenHandler = async () => {
    await held;
    const { userId, displayName } = tokenPolicy;
    return Response.json({ collab: true, key: "note:note-1", mode: "write", userId, displayName, token: JSON.stringify({ key: "note:note-1", mode: "write", userId }), path: `/api/collab/ws/${encodeURIComponent("note:note-1")}`, expiresIn: 60 });
  };
  const device = await env.mount(<NoteEditorForm actorId="student-1" note={{ id: "note-1", title: "제목", contentHtml: "<p>지워질 문단</p><p>남는 문단</p>", noteDate: null, version: 1 }} action={async () => ({})} />);
  await waitReady(device);
  const mounts = editorMounts;
  if (written === "권한 응답 전에") await act(async () => write(mountedDocs[0]!));
  release();
  await waitUntil(() => formOf(device).dataset.collabStatus === "connected", 4000, "연결돼야 합니다.");
  await waitUntil(() => /새로 쓴 글/u.test(fragmentText(room.storage.toDoc())), 3000, `쓴 글이 room에 남아야 합니다: ${fragmentText(room.storage.toDoc())}`);
  assert.match(bodyOf(device)!.value, /새로 쓴 글/u);
  assert.equal(bodyOf(device)!.value.match(/남는 문단/gu)?.length, 1, "본문이 겹치지 않는다");
  assert.equal(editorMounts, mounts);
  await waitUntil(() => formOf(device).dataset.collabSaver === "true", 2000, "합친 뒤에도 저장 담당이어야 합니다.");
});

test("새 노트는 빈 room을 확인한 토큰만 받으면 연결 전에 입력할 수 있고, 연결되면 그 입력이 한 번만 들어간다", { concurrency: false }, async (context) => {
  const env = setupBrowser(context);
  context.after(() => { stalledUplink = false; });
  stalledUplink = true;
  let key = "";
  tokenHandler = async (init) => {
    const body = JSON.parse(String(init?.body)) as { withState?: boolean; createNote: { operationId: string; studentId: string } };
    key = `note:${deriveCreationResourceId(body.createNote.operationId, JSON.stringify(["private-note", "student-1", body.createNote.studentId]))}`;
    const { userId, displayName } = tokenPolicy;
    return Response.json({ collab: true, key, mode: "write", userId, displayName, token: JSON.stringify({ key, mode: "write", userId }), path: `/api/collab/ws/${encodeURIComponent(key)}`, expiresIn: 60, ...(body.withState ? { room: { epoch: 0, state: null } } : {}) });
  };
  const device = await env.mount(
    <NoteEditorForm actorId="student-1" create={{ studentId: "student-1", action: async () => ({}), updateAction: async () => ({}), returnTo: "/dashboard/student/notes" }} />,
  );
  await waitReady(device);
  assert.notEqual(formOf(device).dataset.collabStatus, "connected", "room과 맞추기 전");
  await act(async () => setFragmentText(mountedDocs[0]!, "연결 전에 쓴 글"));
  stalledUplink = false;
  await act(async () => { for (const socket of [...openSockets]) socket.closeFromServer(1006, "lost"); });
  await waitUntil(() => formOf(device).dataset.collabStatus === "connected", 5000, "다시 연결돼야 합니다.");
  await waitUntil(() => fragmentText(roomFor(key).storage.toDoc()) === "연결 전에 쓴 글", 3000, "입력이 한 번만 들어간다");
  assert.equal(bodyOf(device)!.value, "연결 전에 쓴 글");
});

test("처음 연 문서를 오프라인에서 편집한 뒤 다른 기기가 본문을 바꿔도, 다시 연결하면 본문이 겹치지 않고 오프라인 입력이 반영된다", { concurrency: false }, async (context) => {
  const env = setupBrowser(context);
  // 서버는 이미 새 본문(v2)이다. 온라인 기기 B가 room을 그 head로 시드했다.
  seedHeads.set("note-1", { title: "제목", contentHtml: "<p>서버 최신 본문</p>", noteDate: null, version: 2 });
  const deviceB = await env.mount(
    <NoteEditorForm actorId="student-1" note={{ id: "note-1", title: "제목", contentHtml: "<p>서버 최신 본문</p>", noteDate: null, version: 2 }} action={async () => ({})} />,
  );
  await waitReady(deviceB);
  await waitUntil(() => formOf(deviceB).dataset.collabStatus === "connected", 3000, "B가 연결돼야 합니다.");

  // 다른 기기 A(따로 보관하는 기기)는 옛 화면(v1)을 오프라인으로 처음 열어 그 head로 기기 안에서 시드하고 입력한다.
  tokenOffline = true;
  const deviceA = await env.mount(
    <NoteEditorForm actorId="student-1-device-a" note={{ id: "note-1", title: "제목", contentHtml: "<p>옛 본문</p>", noteDate: null, version: 1 }} action={async () => ({})} />,
  );
  await waitUntil(() => bodyOf(deviceA)?.value === "옛 본문", 8000, `A가 오프라인에서 열려야 합니다: ${deviceA.container.textContent} ${formOf(deviceA).dataset.collabStatus}`);
  const mountsAfterOffline = editorMounts;
  const docA = mountedDocs.find((doc) => fragmentText(doc) === "옛 본문")!;
  await act(async () => setFragmentText(docA, "옛 본문 오프라인 입력"));

  // 다시 연결.
  tokenOffline = false;
  await act(async () => { env.browserWindow.dispatchEvent(new env.browserWindow.Event("online")); });
  await waitUntil(
    () => [deviceA, deviceB].every((device) => bodyOf(device)?.value === "서버 최신 본문 오프라인 입력"),
    10_000,
    "두 기기 모두 서버 본문 위에 오프라인 입력이 한 번만 반영돼야 합니다.",
  );
  const roomText = fragmentText(rooms.get("note:note-1")!.storage.toDoc());
  assert.equal(roomText, "서버 최신 본문 오프라인 입력");
  assert.doesNotMatch(roomText, /옛 본문/u, "옛 시드가 겹치지 않는다");
  assert.match(deviceA.container.textContent ?? "", /다시 반영했습니다/u);
  assert.equal(editorMounts, mountsAfterOffline, "다시 연결해도 A의 편집기를 다시 만들지 않는다");
  assert.ok(mountedDocs.includes(docA), "같은 Y.Doc");
  assert.deepEqual(recoveredKeys(env), [], "반영되면 안전 사본을 지운다");
});

test("학생별 노트 목록은 저장 알림으로 바로 갱신하고 멤버십·열람 확인 주기는 늘리지 않는다", { concurrency: false }, async (context) => {
  const env = setupBrowser(context);
  tokenPolicy = { collab: true, mode: "read", userId: "student-1", displayName: "김학생" };
  await env.mount(<CollabNotifyRefresh topic="student-notes" id="student-1" since={Date.now()} keepPollingInterval />);
  const key = "notify:student-notes:student-1";
  await waitUntil(() => Boolean(rooms.get(key)?.sockets.size), 3000, "학생별 알림 room에 붙어야 합니다.");
  await act(async () => { rooms.get(key)!.core.notify(); });
  await waitUntil(() => refreshCount === 1, 3000, "저장 알림을 받으면 목록을 다시 받아야 합니다.");
  assert.equal(isCollabNotifyLive(), false, "열람과 멤버십은 기존 주기로 확인한다");
});

test("알림 room: 답글·최근 노트 알림이 오면 화면을 다시 받고, 입력 중이면 멈출 때까지 미루며, 다시 연결하면 놓친 알림을 따라잡는다", { concurrency: false }, async (context) => {
  const env = setupBrowser(context);
  tokenPolicy = { collab: true, mode: "read", userId: "student-1", displayName: "김학생" };
  const device = await env.mount(
    <div>
      <CollabNotifyRefresh topic="qna" id="thread-1" since={Date.now()} />
      <input aria-label="답글" />
    </div>,
  );
  await waitUntil(() => Boolean(rooms.get("notify:qna:thread-1")?.sockets.size), 3000, "알림 room에 붙어야 합니다.");
  await act(async () => { await new Promise((resolve) => setTimeout(resolve, 50)); });
  const core = rooms.get("notify:qna:thread-1")!.core;
  assert.equal(isCollabNotifyLive(), true, "기존 알림 화면은 연결되면 확인 주기를 늘린다");
  assert.equal(refreshCount, 0, "첫 연결에서는 다시 받지 않는다");
  await act(async () => { core.notify(); });
  await waitUntil(() => refreshCount === 1, 3000, "알림이 오면 다시 받아야 합니다.");

  // 입력 중에는 미룬다.
  const input = device.container.querySelector("input")!;
  await act(async () => input.focus());
  await act(async () => { await new Promise((resolve) => setTimeout(resolve, 1600)); core.notify(); });
  await act(async () => { await new Promise((resolve) => setTimeout(resolve, 600)); });
  assert.equal(refreshCount, 1, "입력 중이면 미룬다");
  await act(async () => input.blur());
  await waitUntil(() => refreshCount === 2, 4000, "입력이 멈추면 미룬 새로 받기를 한다");

  // 연결이 끊긴 사이의 알림은 다시 연결할 때 순번으로 따라잡는다.
  const socket = [...openSockets].find((candidate) => candidate.server.attachment?.key === "notify:qna:thread-1" || candidate.server.attachment !== null)!;
  await act(async () => { socket.closeFromServer(1006, "network"); });
  await act(async () => { core.notify(); });
  await waitUntil(() => refreshCount === 3, 8000, "다시 연결하면 놓친 알림을 따라잡아야 합니다.");
});

test("알림 room: 연결 코드를 받지 못하면 네트워크가 돌아왔을 때 한 번만 더 받아 보고, 준비하다 실패하면 만든 연결을 정리한다", { concurrency: false }, async (context) => {
  const env = setupBrowser(context);
  tokenPolicy = { collab: true, mode: "read", userId: "student-1", displayName: "김학생" };
  type Load = NonNullable<Parameters<typeof CollabNotifyRefresh>[0]["load"]>;
  const loadReal: Load = () => Promise.all([import("yjs"), import("@/lib/collab/client/provider")]);
  const online = () => act(async () => { env.browserWindow.dispatchEvent(new env.browserWindow.Event("online")); });
  const settle = () => act(async () => { await new Promise((resolve) => setTimeout(resolve, 50)); });

  // 처음에는 받지 못하고, 다시 연결된 뒤에는 받는다.
  let attempts = 0;
  const flaky: Load = () => {
    attempts += 1;
    return attempts === 1 ? Promise.reject(new Error("chunk")) : loadReal();
  };
  await env.mount(<CollabNotifyRefresh topic="qna" id="thread-retry" since={Date.now()} load={flaky} />);
  await settle();
  assert.equal(attempts, 1);
  assert.equal(rooms.get("notify:qna:thread-retry")?.sockets.size ?? 0, 0, "받지 못한 동안은 연결하지 않는다");
  await online();
  await waitUntil(() => Boolean(rooms.get("notify:qna:thread-retry")?.sockets.size), 3000, "다시 연결되면 알림 room에 붙어야 합니다.");
  assert.equal(attempts, 2);

  // 다시 받아도 안 되면 더 시도하지 않는다(RouteAutoRefresh 재조회가 대신한다).
  let failures = 0;
  const broken: Load = () => {
    failures += 1;
    return Promise.reject(new Error("chunk"));
  };
  const gone = await env.mount(<CollabNotifyRefresh topic="qna" id="thread-broken" since={Date.now()} load={broken} />);
  await settle();
  await online();
  await settle();
  await online();
  await settle();
  assert.equal(failures, 2, "한 번만 더 받아 본다");

  // 화면을 떠난 뒤에는 다시 연결돼도 받지 않는다.
  let afterLeave = 0;
  const leaving = await env.mount(<CollabNotifyRefresh topic="qna" id="thread-left" since={Date.now()} load={() => { afterLeave += 1; return Promise.reject(new Error("chunk")); }} />);
  await settle();
  await leaving.unmount();
  await online();
  await settle();
  assert.equal(afterLeave, 1);
  await gone.unmount();

  // 연결을 준비하다 실패하면 그때까지 만든 연결을 정리하고 오류를 남긴다.
  const errors = context.mock.method(console, "error", () => undefined);
  let created = 0;
  let destroyed = 0;
  class FailingProvider {
    constructor() { created += 1; }
    on(): never { throw new Error("setup"); }
    destroy() { destroyed += 1; }
  }
  const failing: Load = async () => [await import("yjs"), { CollabProvider: FailingProvider }] as unknown as Awaited<ReturnType<Load>>;
  const failed = await env.mount(<CollabNotifyRefresh topic="qna" id="thread-setup" since={Date.now()} load={failing} />);
  await settle();
  assert.deepEqual([created, destroyed], [1, 1], "준비에 실패하면 만든 연결을 닫는다");
  assert.equal(errors.mock.callCount(), 1);
  await failed.unmount();
  assert.equal(destroyed, 1, "이미 정리한 연결을 다시 닫지 않는다");
});

async function goOffline(env: Env, device: Device): Promise<void> {
  tokenOffline = true;
  for (const socket of [...openSockets]) socket.closeFromServer(1006, "network");
  await waitUntil(() => formOf(device).dataset.collabStatus === "offline", 4000, "오프라인이 돼야 합니다.");
  void env;
}

test("옆 메모가 있어도 주 노트의 오프라인 입력은 앱 이동을 보류하지 않고 문서 이탈을 보호한다", { concurrency: false }, async (context) => {
  const env = setupBrowser(context);
  const { PaneHost } = await import("@/components/app-shell/panes/PaneHost");
  const { NoteDateMemoButton } = await import("@/components/notes/NoteDateMemoButton");
  const { useProgressRouter } = await import("@/components/app-shell/NavigationProgress");
  const note = { id: "note-1", title: "제목", contentHtml: "<p>처음</p>", noteDate: null, version: 1 };
  const push = context.mock.method(testRouter, "push");
  seedHeads.set(note.id, note);
  function Move() {
    const router = useProgressRouter();
    return <button type="button" data-go-to-notes onClick={() => router.push("/dashboard/admin/notes")}>노트 목록</button>;
  }
  const device = await env.mount(<PaneHost className="app-content" actorId="student-1" enabled>
    <Move />
    <NoteDateMemoButton noteId={note.id} studentId="memo-student" config={{
      groupId: null, defaultDate: "2026-12-17", legacyMemo: null, members: [{ studentId: "memo-student", name: "테스트 학생" }],
    }} />
    <NoteEditorForm actorId="student-1" note={note} action={async () => ({})} />
  </PaneHost>);
  await waitReady(device);
  await waitUntil(() => formOf(device).dataset.collabStatus === "connected", 3000, "노트 실시간 연결");
  await act(async () => device.container.querySelector<HTMLButtonElement>("button[aria-expanded=false]")!.click());
  await waitUntil(() => Boolean(device.container.querySelector("#note-reference-pane [data-private-memo-editor]")), 3000, "옆 메모 열기");
  await goOffline(env, device);
  await act(async () => setFragmentText(mountedDocs[0]!, "보관할 오프라인 입력"));
  const beforeUnload = new env.browserWindow.Event("beforeunload", { cancelable: true });
  await act(async () => env.browserWindow.dispatchEvent(beforeUnload));
  assert.equal(beforeUnload.defaultPrevented, true);
  await act(async () => device.container.querySelector<HTMLButtonElement>('button[aria-label="편집 노트 보기"]')!.click());
  await act(async () => device.container.querySelector<HTMLButtonElement>("[data-go-to-notes]")!.click());
  assert.equal(push.mock.callCount(), 1);
  assert.equal(device.container.querySelector('[role="dialog"]'), null);
});

test("다시 연결했을 때 읽기 권한으로 바뀌면 같은 편집기가 그 자리에서 읽기 전용이 되고, 보내지 못한 오프라인 입력은 보관함 사본으로 남는다", { concurrency: false }, async (context) => {
  const env = setupBrowser(context);
  const note = { id: "note-1", title: "제목", contentHtml: "<p>처음</p>", noteDate: null, version: 1 };
  seedHeads.set(note.id, note);
  const device = await env.mount(<NoteEditorForm actorId="student-1" note={note} action={async () => ({})} />);
  await waitReady(device);
  await waitUntil(() => formOf(device).dataset.collabStatus === "connected", 3000, "연결돼야 합니다.");
  const mounts = editorMounts;
  await goOffline(env, device);
  await act(async () => setFragmentText(mountedDocs[0]!, "처음 권한 회수 전 입력"));
  tokenPolicy = { ...tokenPolicy, mode: "read" };
  tokenOffline = false;
  await act(async () => { env.browserWindow.dispatchEvent(new env.browserWindow.Event("online")); });
  await waitUntil(() => recoveredKeys(env).length > 0, 8000, "사본을 남겨야 합니다.");
  await waitUntil(() => titleOf(device).disabled && bodyOf(device)?.disabled === true, 4000, "읽기 전용으로 잠긴다");
  assert.equal(editorMounts, mounts, "편집기를 다시 만들지 않는다");
  assert.doesNotMatch(device.container.textContent ?? "", /노트를 불러오는 중/u, "로딩 화면으로 바뀌지 않는다");
  assert.doesNotMatch(fragmentText(rooms.get("note:note-1")!.storage.toDoc()), /권한 회수 전 입력/u, "읽기 연결은 room을 바꾸지 못한다");
});

test("권한이 없어지면(로그아웃·회수) 편집기와 칸이 입력을 받지 않고 다시 로그인 안내를 보인다", { concurrency: false }, async (context) => {
  const env = setupBrowser(context);
  const note = { id: "note-1", title: "제목", contentHtml: "<p>본문</p>", noteDate: null, version: 1 };
  seedHeads.set(note.id, note);
  const device = await env.mount(<NoteEditorForm actorId="student-1" note={note} action={async () => ({})} />);
  await waitReady(device);
  await waitUntil(() => formOf(device).dataset.collabStatus === "connected", 3000, "연결돼야 합니다.");
  tokenDenied = true;
  for (const socket of [...openSockets]) socket.closeFromServer(1006, "network");
  await waitUntil(() => formOf(device).dataset.collabStatus === "denied", 6000, "거부 상태가 돼야 합니다.");
  assert.equal(titleOf(device).disabled, true);
  assert.equal(bodyOf(device)?.disabled, true, "편집기도 잠긴다");
  assert.match(device.container.textContent ?? "", /다시 로그인/u);
});

test("저장 담당이 아닌 기기의 날짜 변경은 계속 필기해도 저장 담당이 짧은 기한 안에 한 번 저장한다", { concurrency: false }, async (context) => {
  const { COLLAB_ROOM_BACKED_SAVE } = await import("@/lib/collab/client/useCollabAutosave");
  const previous = { ...COLLAB_ROOM_BACKED_SAVE };
  COLLAB_ROOM_BACKED_SAVE.idleMs = 60_000;
  COLLAB_ROOM_BACKED_SAVE.maxWaitMs = 600_000;
  context.after(() => Object.assign(COLLAB_ROOM_BACKED_SAVE, previous));
  const env = setupBrowser(context);
  const date = "2026-12-17";
  const note = { id: "note-priority-date", title: "수업", contentHtml: "<p>공유 노트</p>", noteDate: new Date(date), version: 1 };
  seedHeads.set(note.id, note);
  const calls: SaveCall[] = [];
  const mount = async (device: SaveCall["device"]) => env.mount(<NoteEditorForm note={note} actorId={device}
    action={async (_state: object, data: FormData) => {
      calls.push({ device, data: Object.fromEntries(data) });
      return { success: true, note: { ...note, noteDate: new Date(String(data.get("noteDate"))), version: 2 } };
    }} />);
  const devices = [await mount("A"), await mount("B")];
  for (const device of devices) await waitReady(device);
  await waitUntil(
    () => devices.every((item) => formOf(item).dataset.collabStatus === "connected") &&
      devices.filter((item) => formOf(item).dataset.collabSaver === "true").length === 1,
    4000, "두 편집기가 연결되고 저장 담당이 선출된다",
  );
  const saver = devices.findIndex((item) => formOf(item).dataset.collabSaver === "true");
  const dateField = (device: Device) => device.container.querySelector<HTMLInputElement>('input[name="noteDate"]')!;
  const editor = devices[1 - saver]!;
  const doc = editorDocs.get(bodyOf(editor)!);
  assert.ok(doc);
  const { COLLAB_META } = await import("@/lib/collab/client/seed");
  await act(async () => { doc.getMap(COLLAB_META).set("noteDate", "2026-12-18"); });
  await waitUntil(() => dateField(devices[saver]!).value === "2026-12-18", 3000, "날짜가 저장 담당에게 동기화된다");
  for (let index = 0; calls.length === 0 && index < 30; index += 1) {
    await act(async () => {
      typeInto(env, titleOf(editor), `쓰는 중 ${index}`);
      await new Promise((resolve) => setTimeout(resolve, 100));
    });
  }
  assert.equal(calls.length, 1);
  assert.equal(calls[0]?.device, saver === 0 ? "A" : "B");
  assert.equal(calls[0]?.data.noteDate, "2026-12-18");
});

test("등록 후 오프라인 기기가 같은 문단에 더 쓴 글은 삭제를 합치기 전에 보관한다", async (context) => {
  const env = setupBrowser(context);
  const { useCollabFormDraft } = await import("@/lib/collab/client/useCollabFormDraft");
  const devices = new Map<string, ReturnType<typeof useCollabFormDraft<{ title: string }>>>();
  function Writer({ id }: { id: string }) {
    const draft = useCollabFormDraft({
      ownerId: "student-1", room: { draftKind: "post", scope: "new", ownerId: "student-1" },
      fields: { title: "" }, extensions: createFullEditorExtensions,
    });
    React.useEffect(() => { devices.set(id, draft); });
    return null;
  }
  const writer = (id: string) => devices.get(id)!;
  await env.mount(<Writer id="A" />);
  await waitUntil(() => Boolean(devices.get("A")?.operationId), 3000, "작성본 준비");
  await act(async () => setFragmentText(writer("A").collab.doc!, "등록할 글"));
  await waitUntil(() => !writer("A").collab.hasUnsentChanges(), 3000, "첫 문단 동기화");
  await env.mount(<Writer id="B" />);
  await waitUntil(() => devices.get("B")?.operationId === writer("A").operationId, 3000, "두 기기의 작업 id가 같다");
  const local = writer("B").collab.doc!;
  const paragraph = local.getXmlFragment("default").get(0);
  assert.ok(paragraph instanceof Y.XmlElement);
  const run = paragraph.get(0);
  assert.ok(run instanceof Y.XmlText);
  writer("A").markSubmitted();
  tokenOffline = true;
  await act(async () => { [...openSockets].at(-1)!.closeFromServer(1006, "offline"); });
  await waitUntil(() => writer("B").collab.status === "offline", 3000, "B만 연결 종료");
  await act(async () => {
    run.insert(run.length, " 오프라인 추가");
    writer("A").clearSubmitted();
  });
  await waitUntil(() => !writer("A").collab.hasUnsentChanges(), 3000, "A가 게시한 작성본을 비움");
  assert.equal(fragmentText(local), "등록할 글 오프라인 추가");
  tokenOffline = false;
  const storage = env.browserWindow.localStorage;
  const originalSet = storage.setItem;
  try {
    Object.defineProperty(storage, "setItem", { configurable: true, value(key: string, value: string) {
      if (key.startsWith("portal-collab-recovered:")) throw new Error("quota");
      originalSet(key, value);
    } });
    await act(async () => { env.browserWindow.dispatchEvent(new env.browserWindow.Event("online")); });
    await waitUntil(() => writer("B").collab.rebaseNotice === "lost", 4000, "보관 실패를 알린다");
    assert.equal(fragmentText(local), "등록할 글 오프라인 추가", "보관에 실패하면 삭제를 적용하지 않는다");
    assert.equal(writer("B").collab.hasUnsentChanges(), true);
  } finally {
    Object.defineProperty(storage, "setItem", { configurable: true, value: originalSet });
  }
  await act(async () => { env.browserWindow.dispatchEvent(new env.browserWindow.Event("online")); });
  await waitUntil(() => writer("B").collab.status === "connected", 4000, "다시 연결");
  assert.equal(fragmentText(local), "", "다음 작성본은 비워 둔다");
  assert.equal(recoveredKeys(env).length, 1);
  assert.match(env.browserWindow.localStorage.getItem(recoveredKeys(env)[0]!)!, /등록할 글 오프라인 추가/u);

  // 새 입력 없이 끊겨 있던 기기: 다른 기기가 그 글을 이어 써서 등록했으면 복구본 없이 비운다.
  await act(async () => setFragmentText(writer("B").collab.doc!, "앞부분"));
  await waitUntil(() => fragmentText(writer("A").collab.doc!) === "앞부분" && !writer("B").collab.hasUnsentChanges(), 3000, "앞부분 동기화");
  tokenOffline = true;
  await act(async () => { [...openSockets].at(-1)!.closeFromServer(1006, "offline"); });
  await waitUntil(() => writer("B").collab.status === "offline", 3000, "B만 다시 끊김");
  const shared = writer("A").collab.doc!.getXmlFragment("default").get(0);
  assert.ok(shared instanceof Y.XmlElement && shared.get(0) instanceof Y.XmlText);
  await act(async () => { (shared.get(0) as Y.XmlText).insert(3, "에 이어 쓴 글"); });
  await act(async () => { writer("A").markSubmitted(); writer("A").clearSubmitted(); });
  await waitUntil(() => !writer("A").collab.hasUnsentChanges(), 3000, "이어 쓴 글을 등록하고 비움");
  assert.equal(fragmentText(writer("B").collab.doc!), "앞부분");
  tokenOffline = false;
  await act(async () => { env.browserWindow.dispatchEvent(new env.browserWindow.Event("online")); });
  await waitUntil(() => writer("B").collab.status === "connected" && fragmentText(writer("B").collab.doc!) === "", 4000, "등록된 앞부분은 조용히 비운다");
  assert.equal(recoveredKeys(env).length, 1, "이미 등록된 글은 복구본으로 남기지 않는다");
});

test("오프라인 답글을 실시간 문서 예산에서 밀어내도 로그아웃 전에 확인한다", async (context) => {
  const { browserWindow, mount } = setupBrowser(context);
  const indexedDb = Object.getOwnPropertyDescriptor(globalThis, "indexedDB");
  Object.defineProperty(globalThis, "indexedDB", { configurable: true, value: {} });
  context.after(() => {
    if (indexedDb) Object.defineProperty(globalThis, "indexedDB", indexedDb);
    else Reflect.deleteProperty(globalThis, "indexedDB");
  });
  const { PaneHost } = await import("@/components/app-shell/panes/PaneHost");
  const { NoteMountBudget, NoteMountBudgetContext } = await import("@/components/app-shell/tabs/note-mount-budget");
  const budget = new NoteMountBudget();
  const { RouteEntry } = await import("@/components/app-shell/tabs/RouteEntry");
  const { deferPaneNavigation } = await import("@/components/app-shell/panes/pane-navigation");
  const { useCollabFormDraft } = await import("@/lib/collab/client/useCollabFormDraft");
  const { default: StarterKit } = await import("@tiptap/starter-kit");
  type Draft = ReturnType<typeof useCollabFormDraft<{ attachment: string; attachmentUrl: string; attachmentObjectId: string }>>;
  const forms = new Map<string, Draft>();
  const actorId = "student-1";
  const text = "테스트 오프라인 답변";
  const first = "thread-offline";
  let loggedOut = false;
  context.after(() => { stalledUplink = false; tokenOffline = false; });
  function DraftProbe({ id }: { id: string }) {
    const draft = useCollabFormDraft({
      room: { draftKind: "qna-reply", ownerId: actorId, scope: id },
      ownerId: actorId,
      fields: { attachment: "", attachmentUrl: "", attachmentObjectId: "" },
      extensions: () => [StarterKit],
    });
    React.useEffect(() => { forms.set(id, draft); });
    return <p>{id}</p>;
  }
  function route(id: string) {
    const pathname = `/dashboard/qna/${id}`;
    return <PaneHost className="app-content" enabled workTabsEnabled workSplitEnabled actorId={actorId} pathname={pathname}>
      <RouteEntry route={{ kind: "page", actorId, pathname, readAt: 1, title: id, skeleton: "qna-thread", body: id === first ? <NoteMountBudgetContext.Provider value={budget}><DraftProbe id={id} /></NoteMountBudgetContext.Provider> : <p>다른 작업</p> }} />
    </PaneHost>;
  }
  const navigate = async (id: string, device?: Device) => {
    browserWindow.history.replaceState(null, "", `/dashboard/qna/${id}`);
    if (device) { await device.rerender(route(id)); return device; }
    return mount(route(id));
  };
  const device = await navigate(first);
  await waitUntil(() => Boolean(forms.get(first)?.ready), 5000, "Q&A 작성본 연결");
  const before = forms.get(first)!.collab.doc!;
  await waitUntil(() => Boolean(forms.get(first)?.operationId), 3000, "답글 등록 요청 준비");
  const draft = forms.get(first)!;
  await act(async () => {
    draft.setField("attachmentObjectId", "used");
    draft.setField("attachmentUrl", "/used");
    draft.markSubmitted("used");
    setFragmentText(before, "다른 기기에서 더 쓴 글");
    draft.clearSubmitted();
  });
  assert.equal(fragmentText(before), "다른 기기에서 더 쓴 글");
  assert.equal(forms.get(first)?.fields.attachmentObjectId, "");
  assert.equal(forms.get(first)?.fields.attachmentUrl, "");
  assert.notEqual(forms.get(first)?.operationId, draft.operationId);
  const firstProvider = forms.get(first)!.collab.provider!;
  context.mock.method(firstProvider, "awaitWritable", async () => false);
  tokenOffline = true;
  stalledUplink = true;
  await act(async () => {
    setFragmentText(before, text);
    forms.get(first)?.collab.provider?.setForeground(false);
  });
  await waitUntil(() => Boolean(forms.get(first)?.collab.hasUnsentChanges()), 3000, "미전송 답글");
  assert.equal(await forms.get(first)!.collab.preserveLocalDocument(), true, "IndexedDB 트랜잭션 완료를 재현해야 한다");
  await act(async () => {
    budget.register("second");
    budget.foreground("second", true);
  });
  assert.equal(budget.read("second"), "mounted");
  await navigate("thread-second", device);
  await act(async () => {
    budget.register("third");
    budget.foreground("third", true);
  });
  await waitUntil(() => budget.read("third") !== "waiting", 8000, "세 번째 작성본의 예산 판정");
  await act(async () => {
    const logout = () => { loggedOut = true; };
    if (!deferPaneNavigation("logout", logout)) logout();
  });
  assert.equal(loggedOut, false, "오프라인 답글이 있는 상태에서 즉시 로그아웃할 수 없다");
  assert.ok(paneButton("저장하고 로그아웃"));
  assert.equal(forms.get(first)?.collab.doc, before, "미전송 답글의 provider와 초안을 유지한다");
  assert.equal(budget.read("third"), "blocked", "이미 보이는 문서와 미전송 문서는 해제할 수 없다");
});

test("실제 노트와 게시물·답글 작성본은 승인된 단계의 스위치만 따라 토큰을 갱신한다", async (context) => {
  const env = setupBrowser(context);
  const { TabLocationContext } = await import("@/components/app-shell/tabs/tab-location");
  const { useCollabFormDraft } = await import("@/lib/collab/client/useCollabFormDraft");
  const { createCollabTokenHandler } = await import("@/lib/collab/token-handler");
  const { isWorkDocumentsEnabled } = await import("@/lib/work-tabs-rollout");
  const { isNotePaneEditingEnabled } = await import("@/lib/note-pane-rollout");
  const actorId = "admin-rollout";
  const original = [process.env.WORK_DOCUMENTS_ENABLED, process.env.NOTE_PANE_EDIT_ENABLED];
  context.after(() => {
    for (const [index, key] of ["WORK_DOCUMENTS_ENABLED", "NOTE_PANE_EDIT_ENABLED"].entries()) {
      if (original[index] === undefined) delete process.env[key];
      else process.env[key] = original[index];
    }
  });
  type ClientToken = { collab: true; key: string; mode: "read" | "write"; userId: string };
  const returned: { key: string; mode: "read" | "write"; renew: boolean }[] = [];
  const handler = createCollabTokenHandler({
    getActor: async () => ({ id: actorId, isAdmin: true, displayName: "관리자" }),
    getSecret: () => "synthetic-switch-test-secret-for-signing",
    isCollabAvailable: () => true,
    isWorkDocumentEnabled: () => isWorkDocumentsEnabled("admin"),
    isNotePaneEnabled: isNotePaneEditingEnabled,
    loaders: {
      findNote: async () => ({ authorId: actorId, studentId: "student-1", groupId: null, studentReadOnly: false, deletedAt: null, lifecycle: 0 }),
      findPost: async () => ({ authorId: actorId, deletedAt: null, lifecycle: 0 }),
      findGuidePage: async () => null,
      findQnaThread: async () => ({ studentId: "student-1", deletedAt: null }),
      findQnaReply: async () => ({ authorId: actorId, threadDeletedAt: null }),
      isActiveStudent: async () => true,
      isGroupMember: async () => false,
    },
  });
  tokenHandler = async (init) => {
    const request = new Request("https://portal.test/api/collab/token", init);
    const sent = await request.clone().json() as { renew?: boolean };
    const response = await handler(request);
    if (!response.ok) return response;
    const result = await response.json() as ClientToken;
    returned.push({ key: result.key, mode: result.mode, renew: sent.renew === true });
    return Response.json({ ...result, token: JSON.stringify(result) });
  };
  context.mock.timers.enable({ apis: ["setInterval"] });
  const tab = { tabId: "work-1" as const, href: "/dashboard/notes/note-1", active: true, visible: true,
    isCurrent: () => true, rename: () => {}, documentEditing: true };
  function Draft({ room }: { room: Parameters<typeof useCollabFormDraft>[0]["room"] }) {
    const draft = useCollabFormDraft({ room, ownerId: actorId, fields: { title: "초안" }, extensions: createFullEditorExtensions });
    return <span data-ready={draft.ready} data-mode={draft.collab.mode} />;
  }
  const note = { id: "note-1", title: "수업", contentHtml: "<p>편집 본문</p>", noteDate: null, version: 1 };
  seedHeads.set(note.id, note);
  function Note({ additional = false, legacy = false }: { additional?: boolean; legacy?: boolean }) {
    const body = <NoteEditorForm note={note} actorId={actorId} action={async () => ({})} panel={legacy ? { statusSlot: null, secondary: true } : undefined} />;
    return <TabLocationContext.Provider value={legacy ? null : { ...tab, additionalNote: additional }}>{body}</TabLocationContext.Provider>;
  }
  const cases = [
    { name: "단독 노트", lane: "base", body: <Note /> },
    { name: "게시물 수정", lane: "base", body: <Draft room={{ postId: "post-edit" }} /> },
    { name: "질문 답글", lane: "base", body: <Draft room={{ draftKind: "qna-reply", ownerId: actorId, scope: "thread-1" }} /> },
    { name: "답글 수정", lane: "base", body: <Draft room={{ draftKind: "qna-reply-edit", ownerId: actorId, scope: "reply-1" }} /> },
    { name: "새 게시물", lane: "work", body: <Draft room={{ draftKind: "post", ownerId: actorId, scope: "new" }} /> },
    { name: "두 번째 노트", lane: "work", body: <Note additional /> },
    { name: "기존 보조 노트", lane: "legacy", body: <Note legacy /> },
  ];
  for (const { name, lane, body } of cases) {
    for (const [work, legacy] of [["0", "1"], ["1", "0"], ["0", "0"]]) {
      process.env.WORK_DOCUMENTS_ENABLED = process.env.NOTE_PANE_EDIT_ENABLED = "1";
      const before = returned.length;
      const device = await env.mount(<TabLocationContext.Provider value={tab}>{body}</TabLocationContext.Provider>);
      await waitUntil(() => openSockets.size === 1 && returned.length === before + 1, 4000, name + " 첫 연결");
      await waitUntil(() => Boolean(device.container.querySelector('[data-collab-status="connected"], [data-ready="true"]')), 5000, name + " 시작");
      assert.equal(returned[before]?.mode, "write");
      const editor = bodyOf(device);
      const doc = editor && editorDocs.get(editor);
      process.env.WORK_DOCUMENTS_ENABLED = work;
      process.env.NOTE_PANE_EDIT_ENABLED = legacy;
      await act(async () => { context.mock.timers.tick(COLLAB_RENEW_INTERVAL_MS); });
      await waitUntil(() => returned.length > before + 1, 5000, name + " 토큰 갱신");
      assert.deepEqual(returned.at(-1), {
        key: returned[before]?.key,
        mode: (lane === "work" && work === "0") || (lane === "legacy" && legacy === "0") ? "read" : "write",
        renew: true,
      }, `${name} work=${work} legacy=${legacy}`);
      if (editor && lane === "base") {
        assert.equal(bodyOf(device), editor);
        assert.equal(editorDocs.get(editor), doc);
      }
      await device.unmount();
    }
  }
});

test("가이드 입력 직후 작업 탭을 전환하면 숨긴 문서의 저장을 시작하고 실패한 저장은 닫기 전에 확인한다", async (context) => {
  const env = setupBrowser(context);
  context.mock.module("next/dynamic", { defaultExport: () => EditorStub });
  const { GuideEditorForm } = await import("@/components/guide/GuideEditorForm");
  const { TabLocationContext } = await import("@/components/app-shell/tabs/tab-location");
  const { PaneGuards } = await import("@/components/app-shell/panes/pane-guards");
  const checks = new Set<import("@/components/app-shell/panes/pane-navigation").PaneLeaveCheck>();
  const saved: FormDataEntryValue[] = [];
  const page = { id: "guide-switch", title: "연습", contentHtml: "<p>본문</p>", version: 1 };
  function screen(visible: boolean) {
    return <PaneGuards.Provider value={{ side: "work-1", register: (check) => { checks.add(check); return () => checks.delete(check); } }}>
      <TabLocationContext.Provider value={{ tabId: "work-1", href: "/dashboard/guide/guide-switch/edit", active: visible, visible,
        isCurrent: () => visible, documentEditing: true, rename: () => {} }}>
        <GuideEditorForm page={page} actorId="student-1" action={async (_, data) => {
          saved.push(data.get("title")!);
          return { error: "저장 실패" };
        }} />
      </TabLocationContext.Provider>
    </PaneGuards.Provider>;
  }
  const device = await env.mount(screen(true));
  await waitReady(device);
  await waitUntil(() => formOf(device).dataset.collabSaver === "true", 4000, "가이드 저장 담당");
  await act(async () => typeInto(env, titleOf(device), "바꾼 제목"));
  await device.rerender(screen(false));
  assert.equal(saved.at(-1), "바꾼 제목");
  assert.equal([...checks][0]?.blocked(), true);
});

test("가이드 편집 제목은 장 제목을 따르고 업로드가 진행 중인 편집기는 대기로 보내지 않는다", async (context) => {
  const env = setupBrowser(context);
  tokenPolicy = { ...tokenPolicy, collab: false };
  context.mock.module("next/dynamic", { defaultExport: () => EditorStub });
  const { GuideEditorForm } = await import("@/components/guide/GuideEditorForm");
  const { NoteMountBudget, NoteMountBudgetContext } = await import("@/components/app-shell/tabs/note-mount-budget");
  const { TabLocationContext } = await import("@/components/app-shell/tabs/tab-location");
  const budget = new NoteMountBudget();
  const names: string[] = [];
  const rename = (title: string) => names.push(title);
  const page = { id: "guide-with-upload", title: "선곡 연습", contentHtml: "<p>본문</p>", version: 1 };
  function screen(visible: boolean) {
    return <NoteMountBudgetContext.Provider value={budget}>
      <TabLocationContext.Provider value={{
        tabId: "work-1", href: "/dashboard/guide/guide-with-upload/edit", active: visible, visible,
        isCurrent: () => visible, documentEditing: true, rename,
      }}>
        <GuideEditorForm page={page} actorId="student-1" action={async () => ({})} />
      </TabLocationContext.Provider>
    </NoteMountBudgetContext.Provider>;
  }
  const device = await env.mount(screen(true));
  await waitUntil(() => Boolean(device.container.querySelector('form[data-collab-status="solo"][aria-busy="false"]')), 5000, "가이드 편집 연결");
  assert.ok(bodyOf(device), device.container.textContent ?? "편집기 없음");
  const editor = bodyOf(device)!;
  const doc = editorDocs.get(editor);
  assert.equal(names.at(-1), "선곡 연습 · 편집");
  const uploading = editorUploads.get(editor);
  assert.ok(uploading);
  await act(async () => uploading(true));
  await device.rerender(screen(false));
  await act(async () => {
    budget.register("left", "note:left");
    budget.foreground("left", true);
    budget.register("right", "note:right");
    budget.foreground("right", true);
  });
  await waitUntil(() => budget.read("right") === "blocked", 5000, "두 번째 노트는 업로드 중인 가이드를 내리지 않는다");
  assert.equal(bodyOf(device), editor);
  assert.equal(editorDocs.get(editor), doc);
});

test("실제 노트의 보통 클릭 이동은 취소 때 provider를 유지하고 저장 응답 뒤에만 탭 본문을 교체한다", async (context) => {
  const env = setupBrowser(context);
  const { PaneHost } = await import("@/components/app-shell/panes/PaneHost");
  const { RouteEntry } = await import("@/components/app-shell/tabs/RouteEntry");
  const { NavigationProgress } = await import("@/components/app-shell/NavigationProgress");
  const { CollabProvider } = await import("@/lib/collab/client/provider");
  const { resolveNoteParent } = await import("@/components/notes/NoteDocumentChrome");
  const providers = new Set<InstanceType<typeof CollabProvider>>();
  const originalOn = CollabProvider.prototype.on;
  const spy = mock.method(CollabProvider.prototype, "on", function (this: InstanceType<typeof CollabProvider>, ...args: Parameters<typeof originalOn>) {
    providers.add(this);
    return originalOn.apply(this, args);
  });
  const notePath = "/dashboard/notes/note-1", guidePath = "/dashboard/guide";
  const note = { id: "note-1", title: "이동 전 노트", contentHtml: "<p>오늘 본문</p>", noteDate: null, version: 1 };
  seedHeads.set(note.id, note);
  const actorId = "student-1";
  const saved: string[] = [];
  let finishSave: (() => void) | undefined;
  let allowSave = false;
  const route = {
    kind: "note", pathname: notePath, actorId, readAt: 2,
    data: { note, actorId, action: async (_previous: UpdateNoteState, form: FormData): Promise<UpdateNoteState> => {
      const contentHtml = String(form.get("contentHtml"));
      if (!allowSave) await new Promise<void>((resolve) => { finishSave = resolve; });
      saved.push(contentHtml);
      return { success: true, note: { ...note, contentHtml, version: saved.length + 1 } };
    }, parent: resolveNoteParent("/dashboard/admin"), authorName: "작성자", canTrash: false,
      historyHref: notePath + "/history", updatedLabel: "오늘" },
  } as const;
  const guide = { kind: "guide", pathname: guidePath, actorId, readAt: 3, pages: [], data: { isAdmin: true } } as const;
  const operations: string[] = [];
  function Shell() {
    const [path, setPath] = React.useState(notePath);
    React.useEffect(() => {
      navigateRoute = (href, replace) => {
        operations.push(href);
        if (replace) window.history.replaceState(null, "", href);
        else window.history.pushState(null, "", href);
        setPath(window.location.pathname);
      };
    }, []);
    return <>
      <NavigationProgress />
      <a href={guidePath} onClick={(event) => { event.preventDefault(); testRouter.push(guidePath); }}>가이드로 이동</a>
      <PaneHost className="app-content" enabled workTabsEnabled workSplitEnabled workDocumentsEnabled workMemosEnabled actorId={actorId} pathname={path}>
        <RouteEntry route={path === notePath ? route : guide} />
      </PaneHost>
    </>;
  }
  context.after(() => { allowSave = true; finishSave?.(); spy.mock.restore(); navigateRoute = () => {}; });
  const device = await env.mount(<Shell />);
  await waitUntil(() => Boolean(formOf(device)), 4000, "작업 탭 편집 폼");
  await waitReady(device);
  const body = bodyOf(device)!;
  const doc = editorDocs.get(body)!;
  const tab = device.container.querySelector(".work-tab-screen[data-work-active]")?.getAttribute("data-work-surface");
  const launch = () => device.container.querySelector<HTMLAnchorElement>(`a[href="${guidePath}"]`)!.click();
  const click = async (label: string) => act(async () => { const button = paneButton(label); assert.ok(button, label); button.click(); });
  try {
    await act(async () => { setFragmentText(doc, "보통 클릭에서 보관할 한글 입력"); launch(); });
    await waitUntil(() => Boolean(finishSave), 4000, "이탈 확인의 저장 요청");
    assert.ok(paneButton("저장하고 이동"));
    assert.deepEqual(operations, []);
    await click("취소");
    assert.equal(bodyOf(device), body);
    assert.equal(editorDocs.get(body), doc);
    assert.equal(providers.size, 1);
    assert.equal(body.value, "보통 클릭에서 보관할 한글 입력");
    await act(async () => launch());
    await click("저장하고 이동");
    assert.ok(body.isConnected);
    assert.deepEqual(operations, []);
    assert.equal(saved.length, 0);
    allowSave = true;
    await act(async () => finishSave?.());
    await waitUntil(() => !body.isConnected, 7000, "저장 응답 후 편집기 교체");
    assert.ok(saved.some((html) => html.includes("보통 클릭에서 보관할 한글 입력")));
    assert.deepEqual(operations, [guidePath]);
    assert.equal(device.container.querySelector(".work-tab-screen[data-work-active]")?.getAttribute("data-work-surface"), tab);
    assert.equal(device.container.querySelectorAll(".work-tab-screen").length, 1);
    assert.equal(device.container.querySelector(".work-bar, [data-work-tabs], [data-work-mobile-trigger]"), null);
    assert.equal(providers.size, 1);
    assert.equal(rooms.get("note:note-1")?.sockets.size, 0);
  } finally {
    allowSave = true;
    finishSave?.();
  }
});

test("실제 노트를 끌기 분할하거나 상대 탭을 막대로 되돌려도 편집기·provider·미전송 입력은 유지한다", async (context) => {
  const env = setupBrowser(context);
  const { installWorkDragGeometry, workPointer } = await import("./work-tab-drag-fixture");
  const restoreGeometry = installWorkDragGeometry(env.browserWindow);
  const resize = Object.getOwnPropertyDescriptor(globalThis, "ResizeObserver");
  Object.defineProperty(globalThis, "ResizeObserver", { configurable: true, writable: true, value: class {
    constructor(private readonly notify: () => void) {}
    observe() { this.notify(); }
    disconnect() {}
  } });
  const size = Object.getOwnPropertyDescriptor(env.browserWindow.HTMLElement.prototype, "clientWidth");
  Object.defineProperty(env.browserWindow.HTMLElement.prototype, "clientWidth", { configurable: true, get: () => 1200 });
  const { PaneHost } = await import("@/components/app-shell/panes/PaneHost");
  const { RouteEntry } = await import("@/components/app-shell/tabs/RouteEntry");
  const { NavigationProgress } = await import("@/components/app-shell/NavigationProgress");
  const { deferPaneNavigation } = await import("@/components/app-shell/panes/pane-navigation");
  const { CollabProvider } = await import("@/lib/collab/client/provider");
  const { resolveNoteParent } = await import("@/components/notes/NoteDocumentChrome");
  const providers = new Set<InstanceType<typeof CollabProvider>>();
  const originalOn = CollabProvider.prototype.on;
  const spy = mock.method(CollabProvider.prototype, "on", function (this: InstanceType<typeof CollabProvider>, ...args: Parameters<typeof originalOn>) {
    providers.add(this);
    return originalOn.apply(this, args);
  });
  const notePath = "/dashboard/notes/note-1", guidePath = "/dashboard/guide";
  const note = { id: "note-1", title: "끌어 놓는 노트", contentHtml: "<p>오늘 본문</p>", noteDate: null, version: 1 };
  seedHeads.set(note.id, note);
  const actorId = "student-1";
  const route = { kind: "note", pathname: notePath, actorId, readAt: 2,
    data: { note, actorId, action: async (): Promise<UpdateNoteState> => ({ success: true, note }),
      parent: resolveNoteParent("/dashboard/admin"), authorName: "작성자", canTrash: false, historyHref: notePath + "/history", updatedLabel: "오늘" } } as const;
  const guide = { kind: "guide", pathname: guidePath, actorId, readAt: 3, pages: [], data: { isAdmin: true } } as const;
  function Shell() {
    const [path, setPath] = React.useState(notePath);
    React.useEffect(() => {
      navigateRoute = (href, replace) => {
        if (replace) window.history.replaceState(null, "", href);
        else window.history.pushState(null, "", href);
        setPath(window.location.pathname);
      };
    }, []);
    return <>
      <NavigationProgress />
      <button onClick={() => deferPaneNavigation("route", () => testRouter.push(guidePath), undefined, guidePath, undefined, undefined, undefined, "background")}>가이드 새 작업</button>
      <PaneHost className="app-content" enabled workTabsEnabled workSplitEnabled workDocumentsEnabled workMemosEnabled actorId={actorId} pathname={path}>
        <RouteEntry route={path === notePath ? route : guide} />
      </PaneHost>
    </>;
  }
  context.after(() => { spy.mock.restore(); navigateRoute = () => {}; });
  try {
    const device = await env.mount(<Shell />);
    await waitUntil(() => Boolean(formOf(device)), 4000, "실제 편집기");
    await waitReady(device);
    const body = bodyOf(device)!;
    const doc = editorDocs.get(body)!;
    const initialSocket = noteSocket(note.id);
    assert.equal(device.container.querySelector(".work-bar, [data-work-tabs], [data-work-mobile-trigger]"), null);
    await act(async () => { body.focus(); paneButton("가이드 새 작업")!.click(); });
    await waitUntil(() => Boolean(device.container.querySelector('.work-tabs-desktop [title="가이드"]')), 4000, "옆에 놓을 가이드");
    assert.ok(device.container.querySelector("[data-work-tabs]"));
    assert.equal(bodyOf(device), body);
    assert.equal(noteSocket(note.id), initialSocket);
    assert.equal(editorDocs.get(body), doc);
    assert.equal(providers.size, 1);
    assert.equal(document.activeElement, body);
    await act(async () => device.container.querySelector<HTMLButtonElement>('.work-tabs-desktop [title="가이드"]')!.click());
    await act(async () => device.container.querySelector<HTMLButtonElement>('.work-tabs-desktop [title="끌어 놓는 노트"]')!.click());
    await waitReady(device);
    await waitUntil(() => noteSocket(note.id)?.readyState === FakeWebSocket.OPEN, 4000, "원래 provider 연결");
    const socket = noteSocket(note.id);
    stalledUplink = true;
    await act(async () => { body.focus(); setFragmentText(doc, "분할 끌기 중 남길 미전송 입력"); });
    const browser = env.browserWindow;
    const drag = async (selector: string, x: number, y: number) => {
      const source = browser.document.querySelector(selector);
      assert.ok(source instanceof browser.HTMLElement);
      const rect = source.getBoundingClientRect();
      await act(async () => workPointer(browser, source, "pointerdown", rect.left + 8, rect.top + 8));
      await act(async () => workPointer(browser, browser, "pointermove", x, y));
      assert.ok(browser.document.querySelector("[data-work-drag-ghost]"));
      assert.equal(document.activeElement, body);
      assert.equal(editorDocs.get(body), doc);
      await act(async () => workPointer(browser, browser, "pointerup", x, y));
    };
    await drag('.work-tabs-desktop [title="끌어 놓는 노트"]', 240, 400);
    assert.ok(device.container.querySelector("[data-work-split]"));
    assert.equal(device.container.querySelector('.work-tab-screen[data-work-position="left"] textarea[data-editor-stub]'), body);
    assert.equal(providers.size, 1);
    assert.equal(noteSocket(note.id), socket);
    assert.equal(editorDocs.get(body), doc);
    assert.equal(body.value, "분할 끌기 중 남길 미전송 입력");
    assert.equal(editorMounts, 1);

    assert.equal(device.container.querySelector('.work-pane-heading'), null);
    await drag('.work-tabs-desktop [title="가이드"]', 1000, 20);
    assert.equal(Boolean(device.container.querySelector("[data-work-split]")), false);
    assert.equal(bodyOf(device), body);
    assert.equal(noteSocket(note.id), socket);
    assert.equal(providers.size, 1);
    assert.equal(editorMounts, 1);
    assert.equal(body.value, "분할 끌기 중 남길 미전송 입력");
    assert.equal(device.container.querySelectorAll(".work-tabs-desktop [data-work-select]").length, 2);
    await act(async () => device.container.querySelector<HTMLButtonElement>('.work-tabs-desktop button[aria-label="가이드 탭 닫기"]')!.click());
    assert.equal(device.container.querySelector(".work-bar, [data-work-tabs], [data-work-mobile-trigger]"), null);
    assert.equal(bodyOf(device), body);
    assert.equal(noteSocket(note.id), socket);
    assert.equal(providers.size, 1);
    assert.equal(editorMounts, 1);
    assert.equal(body.value, "분할 끌기 중 남길 미전송 입력");
  } finally {
    stalledUplink = false;
    restoreGeometry();
    if (resize) Object.defineProperty(globalThis, "ResizeObserver", resize); else Reflect.deleteProperty(globalThis, "ResizeObserver");
    if (size) Object.defineProperty(env.browserWindow.HTMLElement.prototype, "clientWidth", size);
    else Reflect.deleteProperty(env.browserWindow.HTMLElement.prototype, "clientWidth");
  }
});
