import assert from "node:assert/strict";
import { after, before, mock, test, type TestContext } from "node:test";
import { Window } from "happy-dom";
import React, { act } from "react";
import { createRoot } from "react-dom/client";
import * as Y from "yjs";
import { Editor } from "@tiptap/core";
import { createDocumentDraftKey } from "@/lib/form-draft";
import { EMPTY_LESSON_STRUCTURE } from "@/components/lesson/lesson-structure";
import { createFullEditorExtensions } from "@/components/editor/full-editor-extensions";
import { QNA_STATUS_LABELS } from "@/lib/qna-status";

type MockEditorProps = {
  collaboration?: { doc: Y.Doc };
  ariaLabel?: string;
  contentVersion?: number;
  disabled?: boolean;
  footer?: React.ReactNode;
  initialContent?: string;
  onDirty?: (readLatestHtml: () => string) => void;
};

/** 저장 버튼이 있는 form은 그 버튼을, 저장 버튼 없이 자동 저장하는 노트 form은 form 제출을 같은 조작으로 다룬다. */
type SubmitControl = { click(): void; focus(): void; readonly disabled: boolean };
function submitControl(container: Element): SubmitControl {
  const button = container.querySelector<HTMLButtonElement>('button[type="submit"]');
  if (button) return button;
  const form = container.querySelector<HTMLFormElement>("form");
  assert.ok(form, "제출할 form이 있어야 합니다.");
  return {
    click: () => form.requestSubmit(),
    focus: () => form.querySelector<HTMLElement>('[name="title"]')?.focus(),
    get disabled() {
      return form.getAttribute("aria-busy") === "true";
    },
  };
}
/** 노트 제목도 textarea라서 본문 편집기는 제목이 아닌 textarea로 찾는다. */
const BODY_FIELD = 'textarea:not([name="title"])';

/** 공동 편집 문서의 본문 글자(문단 텍스트 이음). 실제 편집기 대신 Y.Doc 본문을 textarea로 보여 준다. */
function collabFragmentText(doc: Y.Doc): string {
  return doc
    .getXmlFragment("default")
    .toArray()
    .map((node) => (node instanceof Y.XmlElement ? node.toArray().map((child) => (child instanceof Y.XmlText ? child.toString() : "")).join("") : ""))
    .join("\n");
}

function setCollabFragmentText(doc: Y.Doc, text: string): void {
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

let activeEditDoc: Y.Doc | undefined;
function MockCollabEditor({ collaboration, ariaLabel = "문서 내용", disabled = false, footer }: MockEditorProps & { collaboration: { doc: Y.Doc } }) {
  const { doc } = collaboration;
  const [value, setValue] = React.useState(() => collabFragmentText(doc));
  React.useEffect(() => {
    activeEditDoc = doc;
    const sync = () => setValue(collabFragmentText(doc));
    doc.on("update", sync);
    return () => doc.off("update", sync);
  }, [doc]);
  return (
    <div>
      <textarea
        aria-label={ariaLabel}
        value={value}
        disabled={disabled}
        onChange={(event) => setCollabFragmentText(doc, event.currentTarget.value)}
      />
      {footer}
    </div>
  );
}

function MockFullEditor(props: MockEditorProps) {
  if (props.collaboration) return <MockCollabEditor {...props} collaboration={props.collaboration} />;
  return <MockPlainEditor {...props} />;
}

function MockPlainEditor({
  ariaLabel = "문서 내용",
  contentVersion = 0,
  disabled = false,
  footer,
  initialContent = "",
  onDirty,
}: MockEditorProps) {
  const latestHtmlRef = React.useRef(initialContent);
  // 실제 편집기처럼 본문을 스스로 들고 있어, form action이 끝난 뒤 React의 form reset에 지워지지 않는다.
  // 명시적 교체(contentVersion·initialContent 변경)만 표시값을 바꾼다.
  const [value, setValue] = React.useState(initialContent);
  const [applied, setApplied] = React.useState({ contentVersion, initialContent });
  if (applied.contentVersion !== contentVersion || applied.initialContent !== initialContent) {
    setApplied({ contentVersion, initialContent });
    setValue(initialContent);
  }

  React.useEffect(() => {
    latestHtmlRef.current = initialContent;
  }, [contentVersion, initialContent]);

  return (
    <div>
      <textarea
        aria-label={ariaLabel}
        data-content-version={contentVersion}
        value={value}
        disabled={disabled}
        onChange={() => undefined}
        onInput={(event) => {
          latestHtmlRef.current = event.currentTarget.value;
          setValue(event.currentTarget.value);
          onDirty?.(() => latestHtmlRef.current);
        }}
      />
      {footer}
    </div>
  );
}

type MockLinkProps = Omit<
  React.AnchorHTMLAttributes<HTMLAnchorElement>,
  "href"
> & {
  href: string | { pathname?: string };
};

const MockLink = React.forwardRef<HTMLAnchorElement, MockLinkProps>(
  ({ href, ...props }, ref) => (
    <a
      ref={ref}
      href={typeof href === "string" ? href : (href.pathname ?? "#")}
      {...props}
    />
  ),
);
MockLink.displayName = "MockLink";

const actionCalls = {
  post: 0,
  qnaInline: 0,
  qnaReply: 0,
  qnaThread: 0,
};

const router = {
  push: () => undefined,
  refresh: () => undefined,
  replace: () => undefined,
};
let restoreNote: typeof import("@/lib/actions/privateNotes").restorePrivateNoteRevision = async () => ({ success: true });
let readRevision: typeof import("@/lib/actions/privateNotes").getPrivateNoteRevisionContent = async () => null;
let changeNoteLifecycle: typeof import("@/lib/actions/privateNotes").trashPrivateNote = async () => ({ success: true });
let loadPanelNote: typeof import("@/lib/actions/privateNotes").getPrivateNote = async () => null;
let readNoteRecord: typeof import("@/lib/actions/privateNotes").getPrivateNoteIncludingTrash = async () => null;
let savePanelNote: typeof import("@/lib/actions/privateNotes").updatePrivateNote = async () => ({});
let restorePost: typeof import("@/lib/actions/posts").restorePostRevision = async () => ({ success: true });
let changePostLifecycle: typeof import("@/lib/actions/posts").restorePost = async () => ({ success: true, purged: false });
let editReply: typeof import("@/lib/actions/qna").editQnaReply = async () => ({ ok: false, error: "미설정" });
let saveQnaReply: typeof import("@/lib/actions/qna").createQnaReply = async () => ({});
let saveQnaThread: typeof import("@/lib/actions/qna").createQnaThread = async () => ({});
let saveQnaInline: typeof import("@/lib/actions/qna").createQnaThreadInline = async () => ({});
let saveNewPost: typeof import("@/lib/actions/posts").createPost = async () => ({});
let savePostEdit: typeof import("@/lib/actions/posts").updatePostContent = async () => ({});
const POST_SEED_NOT_READY = async () => { throw new Error("게시본 조회를 준비하지 않은 테스트입니다."); };
let loadPostSeed: typeof import("@/lib/actions/posts").getPostCollabSeed = POST_SEED_NOT_READY;
let changeQnaStatus: typeof import("@/lib/actions/qna").updateThreadStatus = async () => ({ success: true, currentRevision: 2 });
let changeQnaLifecycle: typeof import("@/lib/actions/qna").trashQnaThread = async () => ({ success: true, currentRevision: 2 });
let notePageRole: "student" | "admin" = "student";
let notePageData: Awaited<ReturnType<typeof import("@/lib/actions/privateNotes").getPrivateNotes>> = [];
let qnaPageData: Awaited<ReturnType<typeof import("@/lib/actions/qna").getQnaThreadList>>["threads"] = [];
const qnaSearchCalls: string[] = [];
let qnaTrashPageData: Awaited<ReturnType<typeof import("@/lib/actions/qna").getTrashedQnaThreads>> = [];
const notePageTargets: string[] = [];

mock.module("@/lib/auth-guard", { namedExports: {
  getActiveAuthSession: async () => ({ user: { id: `${notePageRole}-search`, role: notePageRole } }),
  getPortalSession: async () => ({ user: { id: `${notePageRole}-search`, role: notePageRole } }),
} });
mock.module("next/headers", { namedExports: {
  cookies: async () => ({ get: () => undefined }),
  headers: async () => new Headers(),
} });
mock.module("@/lib/actions/all-notes", { namedExports: {
  getAllStudentNotes: async () => ({ students: [], selectedStudentId: null, notes: [], continued: false, nextCursor: null }),
} });
mock.module("@/lib/actions/students", { namedExports: {
  getStudentById: async (id: string) => ({ id, role: "student", displayName: "대상 학생" }),
  getStudentWorkCounts: async () => ({ pendingFeedbackCount: 0, openQnaCount: 0 }),
  getStudentOptions: async () => [],
  getStudentHubRoster: async () => [],
  getArchivedStudentCount: async () => 0,
} });

// 학생이 패널에서 노트를 열면 열람(관리자만 보기, 0044)을 남긴다.
const recordedNoteViews: string[] = [];
const emptyMemo = { memoId: null, contentHtml: "", version: 0, updatedAt: null };
let readMemo: typeof import("@/lib/actions/instructorMemos").getInstructorMemo = async () => emptyMemo;
let readMemoHead: typeof import("@/lib/actions/instructorMemos").getNoteMemoHead = async () => null;
let mergeMemo: typeof import("@/lib/actions/instructorMemos").mergeLegacyNoteMemoAction = async () => ({ ok: false, error: "fixture" });
let readMemoDayNotes: typeof import("@/lib/actions/lesson-notes").getMemoDayNotes = async () => ({ notes: [], hasMore: false });
let sharedLessonEditor: Editor | null = null;
mock.module("@/components/lesson/useLessonNoteStructure", { namedExports: {
  useLessonNoteEditor: () => sharedLessonEditor,
  useLessonNoteStructure: () => EMPTY_LESSON_STRUCTURE,
} });
mock.module("@/lib/actions/lesson-notes", { namedExports: {
  getLessonNoteIdsForStudent: async () => ({}),
  getDayLessonNotes: async () => [],
  getMemoDayNotes: (...args: Parameters<typeof readMemoDayNotes>) => readMemoDayNotes(...args),
} });
let saveMemo: typeof import("@/lib/actions/instructorMemos").saveInstructorMemoAction = async () => ({ ok: false, error: "fixture" });
mock.module("@/lib/actions/instructorMemos", { namedExports: {
  getInstructorMemo: (...args: Parameters<typeof readMemo>) => readMemo(...args),
  getInstructorMemoRevisions: async () => [],
  getRecentPaneMemoDates: async () => [],
  getDatedInstructorMemos: async () => [],
  getNoteMemoHead: (...args: Parameters<typeof readMemoHead>) => readMemoHead(...args),
  mergeLegacyNoteMemoAction: (...args: Parameters<typeof mergeMemo>) => mergeMemo(...args),
  saveInstructorMemoAction: (...args: Parameters<typeof saveMemo>) => saveMemo(...args),
} });
mock.module("@/lib/actions/noteViews", { namedExports: {
  recordNoteView: async (noteId: string) => { recordedNoteViews.push(noteId); },
  // 관리자 학생 상세 노트 목록: 선택한 학생이 old-note를 연 기록 하나.
  getNoteViews: async () => ({ "old-note": [{ studentId: "student-selected", lastViewedAt: new Date("2020-01-02T00:00:00Z") }] }),
} });

mock.module("@/lib/actions/privateNotes", { namedExports: {
  getPrivateNoteRevisionContent: (...args: Parameters<typeof readRevision>) => readRevision(...args),
  restorePrivateNoteRevision: (...args: Parameters<typeof restoreNote>) => restoreNote(...args),
  trashPrivateNote: (...args: Parameters<typeof changeNoteLifecycle>) => changeNoteLifecycle(...args),
  restorePrivateNote: (...args: Parameters<typeof changeNoteLifecycle>) => changeNoteLifecycle(...args),
  purgePrivateNote: (...args: Parameters<typeof changeNoteLifecycle>) => changeNoteLifecycle(...args),
  getPrivateNotes: async (studentId: string) => { notePageTargets.push(studentId); return notePageData; },
  // 그룹에 속하지 않은 학생: 그룹 노트 범위 보기를 두지 않는다.
  getStudentGroupNotes: async () => null,
  getPrivateNote: (...args: Parameters<typeof loadPanelNote>) => loadPanelNote(...args),
  getPrivateNoteIncludingTrash: (...args: Parameters<typeof readNoteRecord>) => readNoteRecord(...args),
  getPrivateNoteHead: async () => null,
  updatePrivateNote: (...args: Parameters<typeof savePanelNote>) => savePanelNote(...args),
} });

// Radix는 import 시점에 `globalThis.document`가 있어야 layout effect(Portal mount·Presence)를 켠다. 이 suite는
// 컴포넌트를 먼저 import하고 test마다 DOM 전역을 설치하므로 실제 브라우저처럼 layout effect를 쓰게 고정한다.
mock.module("@radix-ui/react-use-layout-effect", {
  namedExports: { useLayoutEffect: React.useLayoutEffect },
});
mock.module("next/dynamic", {
  defaultExport: () => MockFullEditor,
});
mock.module("@/components/editor/FullEditor", { namedExports: { FullEditor: MockFullEditor, createFullEditorExtensions } });
mock.module("next/link", {
  defaultExport: MockLink,
  // 학생 상세 탭(TabPendingMark)이 이동 중 표시를 읽는다. 이 suite에서는 이동이 바로 끝난다.
  namedExports: { useLinkStatus: () => ({ pending: false }) },
});
mock.module("next/navigation", {
  namedExports: {
    useRouter: () => router,
    usePathname: () => window.location.pathname,
    // 학생 상세 노트 탭 머리(StudentDetailTopBar)가 주소의 탭·편집 상태를 읽는다.
    useSearchParams: () => new URLSearchParams(),
    notFound: () => { throw new Error("notFound"); },
    redirect: (path: string) => { throw new Error(`redirect:${path}`); },
  },
});
mock.module("@/lib/actions/posts", {
  namedExports: {
    getTrashedPosts: async () => [{ id: "trashed-post", title: "보관된 글", version: 1, authorId: "student-1",
      deletedAt: new Date(), purgeEligibleAt: new Date(Date.now() + 86400000), restoreLocked: false }],
    restorePostRevision: (...args: Parameters<typeof restorePost>) => restorePost(...args),
    restorePost: (...args: Parameters<typeof changePostLifecycle>) => changePostLifecycle(...args),
    purgePost: (...args: Parameters<typeof changePostLifecycle>) => changePostLifecycle(...args),
    createPost: async (...args: Parameters<typeof saveNewPost>) => {
      actionCalls.post += 1;
      return saveNewPost(...args);
    },
    updatePostContent: (...args: Parameters<typeof savePostEdit>) => savePostEdit(...args),
    getPostCollabSeed: (...args: Parameters<typeof loadPostSeed>) => loadPostSeed(...args),
  },
});
mock.module("@/lib/actions/surveys", { namedExports: {
  getTrashedSurveys: async () => [], changeTrashedSurvey: async () => ({ success: true }),
} });
mock.module("@/lib/actions/categories", {
  namedExports: {
    getCategories: async () => [],
  },
});
mock.module("@/lib/actions/qna", {
  namedExports: {
    getQnaThreadList: async (query = "") => {
      qnaSearchCalls.push(query);
      return {
        threads: qnaPageData,
        studentOptions: notePageRole === "admin" ? [{ id: "student-1", label: "학생" }, { id: "student-2", label: "다른 학생 · 수강 종료" }] : [],
      };
    },
    getTrashedQnaThreads: async () => qnaTrashPageData,
    editQnaReply: (...args: Parameters<typeof editReply>) => editReply(...args),
    createQnaReply: async (...args: Parameters<typeof saveQnaReply>) => {
      actionCalls.qnaReply += 1;
      return saveQnaReply(...args);
    },
    createQnaThread: async (...args: Parameters<typeof saveQnaThread>) => {
      actionCalls.qnaThread += 1;
      return saveQnaThread(...args);
    },
    createQnaThreadInline: async (...args: Parameters<typeof saveQnaInline>) => {
      actionCalls.qnaInline += 1;
      return saveQnaInline(...args);
    },
    updateThreadStatus: (...args: Parameters<typeof changeQnaStatus>) => changeQnaStatus(...args),
    trashQnaThread: (...args: Parameters<typeof changeQnaLifecycle>) => changeQnaLifecycle(...args),
    restoreQnaThread: (...args: Parameters<typeof changeQnaLifecycle>) => changeQnaLifecycle(...args),
    purgeQnaThread: (...args: Parameters<typeof changeQnaLifecycle>) => changeQnaLifecycle(...args),
  },
});
const MOCK_UPLOADED_MEDIA_ID = "5b0c2f0e-3c1d-4d8e-9a51-6f0a1c2b3d4e";
const abandonedUploads: string[] = [];
mock.module("@/lib/actions/upload", {
  namedExports: {
    requestMediaUpload: async () => ({ success: false, error: "업로드 테스트 미설정" }),
    completeMediaUploadAction: async () => ({ success: false, error: "업로드 테스트 미설정" }),
    abandonMediaUpload: async (mediaObjectId: string) => { abandonedUploads.push(mediaObjectId); },
    processPendingMediaDeletions: async () => undefined,
  },
});
mock.module("@/components/upload/FileUploader", {
  namedExports: {
    FileUploader: ({
      disabled,
      onUploadingChange,
      onUploadComplete,
    }: {
      disabled?: boolean;
      onUploadingChange?: (isUploading: boolean) => void;
      onUploadComplete?: (upload: { deliveryUrl: string; mediaObjectId: string }) => void;
    }) => (
      <>
        <button
          data-testid="upload-start"
          disabled={disabled}
          onClick={() => onUploadingChange?.(true)}
          type="button"
        >
          업로드 시작
        </button>
        <button
          data-testid="upload-complete"
          disabled={disabled}
          onClick={() => onUploadComplete?.({
            deliveryUrl: `/api/media/${MOCK_UPLOADED_MEDIA_ID}`,
            mediaObjectId: MOCK_UPLOADED_MEDIA_ID,
          })}
          type="button"
        >
          업로드 완료 흉내
        </button>
      </>
    ),
  },
});
mock.module("@/components/qna/AttachmentField", {
  namedExports: {
    AttachmentField: ({
      disabled,
      onUploadingChange,
    }: {
      disabled?: boolean;
      onUploadingChange?: (isUploading: boolean) => void;
    }) => (
      <div>
        <input name="attachmentUrl" type="hidden" value="" readOnly />
        <button
          data-testid="upload-start"
          disabled={disabled}
          onClick={() => onUploadingChange?.(true)}
          type="button"
        >
          업로드 시작
        </button>
      </div>
    ),
  },
});
mock.module("@/components/qna/ReplyCard", {
  namedExports: {
    ReplyCard: () => <div data-testid="reply-card" />,
  },
});

let NewPostForm: typeof import("@/components/community/NewPostForm").NewPostForm;
let PostEditForm: typeof import("@/components/community/PostEditForm").PostEditForm;
let NewQnaForm: typeof import("@/components/qna/NewQnaForm").NewQnaForm;
let QnaSlideForm: typeof import("@/components/qna/QnaSlideForm").QnaSlideForm;
let ThreadDetailClient: typeof import("@/components/qna/ThreadDetailClient").ThreadDetailClient;
let RestoreNoteRevisionButton: typeof import("@/components/notes/RestoreNoteRevisionButton").RestoreNoteRevisionButton;
let DeleteNoteButton: typeof import("@/components/notes/DeleteNoteButton").DeleteNoteButton;
let NoteTrashActions: typeof import("@/components/notes/NoteTrashActions").NoteTrashActions;
let RestorePostRevisionButton: typeof import("@/components/community/RestorePostRevisionButton").RestorePostRevisionButton;
let PostTrashActions: typeof import("@/components/community/PostTrashActions").PostTrashActions;
let QnaThreadLifecycleActions: typeof import("@/components/qna/QnaThreadLifecycleActions").QnaThreadLifecycleActions;
let NoteFullForm: typeof import("@/components/notes/NoteFullForm").NoteFullForm;
let UnifiedNoteDetail: typeof import("@/components/student-portal/UnifiedNoteDetail").UnifiedNoteDetail;
let StudentNotesPage: typeof import("@/app/(app)/dashboard/student/notes/page").default;
let AdminStudentNotesPage: typeof import("@/app/(app)/dashboard/admin/(hub)/students/[id]/notes/page").default;
let QnaPage: typeof import("@/app/(app)/dashboard/qna/page").default;
let QnaTrashPage: typeof import("@/app/(app)/dashboard/qna/trash/page").default;
let ThreadList: typeof import("@/components/qna/ThreadList").ThreadList;

before(async () => {
  ({ PostEditForm } = await import("@/components/community/PostEditForm"));
  ({ DeleteNoteButton } = await import("@/components/notes/DeleteNoteButton"));
  ({ NoteTrashActions } = await import("@/components/notes/NoteTrashActions"));
  ({ RestorePostRevisionButton } = await import("@/components/community/RestorePostRevisionButton"));
  ({ PostTrashActions } = await import("@/components/community/PostTrashActions"));
  ({ QnaThreadLifecycleActions } = await import("@/components/qna/QnaThreadLifecycleActions"));
  ({ default: QnaTrashPage } = await import("@/app/(app)/dashboard/qna/trash/page"));
  ({ UnifiedNoteDetail } = await import("@/components/student-portal/UnifiedNoteDetail"));
  [
    { NewPostForm },
    { NewQnaForm },
    { QnaSlideForm },
    { ThreadDetailClient },
    { RestoreNoteRevisionButton },
    { NoteFullForm },
    { default: StudentNotesPage },
    { default: AdminStudentNotesPage },
    { default: QnaPage },
    { ThreadList },
  ] = await Promise.all([
    import("@/components/community/NewPostForm"),
    import("@/components/qna/NewQnaForm"),
    import("@/components/qna/QnaSlideForm"),
    import("@/components/qna/ThreadDetailClient"),
    import("@/components/notes/RestoreNoteRevisionButton"),
    import("@/components/notes/NoteFullForm"),
    import("@/app/(app)/dashboard/student/notes/page"),
    import("@/app/(app)/dashboard/admin/(hub)/students/[id]/notes/page"),
    import("@/app/(app)/dashboard/qna/page"),
    import("@/components/qna/ThreadList"),
  ]);
});

after(() => {
  mock.restoreAll();
});

const GLOBAL_BINDINGS = [
  "window",
  "document",
  "navigator",
  "CustomEvent",
  "StorageEvent",
  "Event",
  "Node",
  "Element",
  "HTMLElement",
  "HTMLFormElement",
  "HTMLInputElement",
  "HTMLTextAreaElement",
  "FormData",
  "KeyboardEvent",
  "MutationObserver",
  "getComputedStyle",
  "requestAnimationFrame",
  "cancelAnimationFrame",
  "IS_REACT_ACT_ENVIRONMENT",
  "React",
] as const;

type GlobalBinding = (typeof GLOBAL_BINDINGS)[number];

function installBrowserGlobals(browserWindow: Window): () => void {
  const previousDescriptors = new Map<
    GlobalBinding,
    PropertyDescriptor | undefined
  >();
  const bindings: Record<GlobalBinding, unknown> = {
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
  };

  for (const name of GLOBAL_BINDINGS) {
    previousDescriptors.set(name, Object.getOwnPropertyDescriptor(globalThis, name));
    Object.defineProperty(globalThis, name, {
      configurable: true,
      writable: true,
      value: bindings[name],
    });
  }

  return () => {
    for (const name of [...GLOBAL_BINDINGS].reverse()) {
      const descriptor = previousDescriptors.get(name);
      if (descriptor) Object.defineProperty(globalThis, name, descriptor);
      else Reflect.deleteProperty(globalThis, name);
    }
  };
}

type FormHarness = {
  browserWindow: Window;
  container: HTMLElement;
  rerender: (element: React.ReactElement) => Promise<void>;
};

async function renderForm(
  context: TestContext,
  element: React.ReactElement,
  seed?: (storage: Storage) => void,
): Promise<FormHarness> {
  const browserWindow = new Window({ url: "https://portal.test/editor" });
  const restoreBrowserGlobals = installBrowserGlobals(browserWindow);
  // 실시간 공동 편집 binding이 없는 환경과 같다: 토큰 응답이 혼자 모드를 알려 websocket 없이 이 탭이 저장한다.
  const originalFetch = globalThis.fetch;
  globalThis.fetch = (async (input: RequestInfo | URL) => {
    if (String(input).endsWith("/api/collab/token")) {
      return Response.json({ collab: false, key: "solo", mode: "write", userId: "tester", displayName: "테스터" });
    }
    throw new Error(`unexpected fetch ${String(input)}`);
  }) as typeof fetch;
  seed?.(browserWindow.localStorage);
  const container = browserWindow.document.createElement("div");
  browserWindow.document.body.append(container);
  const root = createRoot(container as unknown as Element);

  context.after(async () => {
    await act(async () => root.unmount());
    browserWindow.close();
    restoreBrowserGlobals();
    globalThis.fetch = originalFetch;
  });

  await act(async () => {
    root.render(element);
  });

  return { browserWindow, container: container as unknown as HTMLElement, rerender: (next) => act(async () => root.render(next)) };
}

/** 취소 우선 2단계 확인 영역의 확인 버튼을 누른다. */
async function confirmAction(harness: FormHarness, label: string, scope: ParentNode = harness.container): Promise<void> {
  const button = [...scope.querySelectorAll<HTMLButtonElement>("button")].find((candidate) => candidate.textContent === label);
  assert.ok(button, `확인 버튼: ${label}`);
  await act(async () => button.click());
}

test("전체 노트 정식 경로는 켜진 관리자 작업에서만 등록하고 스위치가 꺼지면 검색 화면을 직접 그린다", async (context) => {
  const previousFlag = process.env.WORK_ADMIN_ENABLED;
  const previousRole = notePageRole;
  context.after(() => {
    if (previousFlag === undefined) delete process.env.WORK_ADMIN_ENABLED;
    else process.env.WORK_ADMIN_ENABLED = previousFlag;
    notePageRole = previousRole;
  });
  notePageRole = "admin";
  const { default: AdminAllNotesPage } = await import("@/app/(app)/dashboard/admin/notes/page");
  const { RouteEntryContext } = await import("@/components/app-shell/tabs/RouteEntry");
  const registered: string[] = [];
  const renderPage = async () => (
    <RouteEntryContext.Provider value={(route) => {
      if (route.kind === "page") registered.push(`${route.pathname}?${route.search} ${route.skeleton}`);
      return () => {};
    }}>
      {await AdminAllNotesPage({ searchParams: Promise.resolve({ q: "박자" }) })}
    </RouteEntryContext.Provider>
  );
  process.env.WORK_ADMIN_ENABLED = "1";
  const harness = await renderForm(context, await renderPage());
  assert.deepEqual(registered, [`/dashboard/admin/notes?q=${encodeURIComponent("박자")} all-notes`]);
  process.env.WORK_ADMIN_ENABLED = "0";
  await harness.rerender(await renderPage());
  assert.equal(registered.length, 1);
  assert.equal(harness.container.querySelector<HTMLInputElement>('input[name="q"]')?.value, "박자");
});

test("학생·관리자 노트 검색은 본문을 찾고 상세·작성·휴지통 왕복의 검색과 학생 문맥을 보존한다", { concurrency: false }, async (context) => {
  const harness = await renderForm(context, <div />);
  const date = new Date("2020-01-01T00:00:00Z");
  notePageData = [
    { id: "old-note", title: "오래된 레슨", contentHtml: "<p>비트<strong>매칭</strong> 연습</p>", authorName: "강사", authorId: "teacher", version: 1, noteDate: date, createdAt: date, updatedAt: date, groupId: null, studentReadOnly: false },
    { id: "other-note", title: "다른 기록", contentHtml: "<p>다른 본문</p>", authorName: "학생", authorId: "student-search", version: 1, noteDate: null, createdAt: date, updatedAt: date, groupId: null, studentReadOnly: false },
  ];
  context.after(() => { notePageData = []; notePageTargets.length = 0; notePageRole = "student"; });
  for (const role of ["student", "admin"] as const) {
    notePageRole = role;
    const studentId = role === "student" ? "student-search" : "student-selected";
    const base = role === "student" ? "/dashboard/student/notes" : `/dashboard/admin/students/${studentId}/notes`;
    const page = (q: string) => role === "student"
      ? StudentNotesPage({ searchParams: Promise.resolve({ q }) })
      : AdminStudentNotesPage({ params: Promise.resolve({ id: studentId }), searchParams: Promise.resolve({ q }) });
    await harness.rerender(await page("비트매칭"));
    assert.equal(notePageTargets.at(-1), studentId);
    assert.match(harness.container.textContent ?? "", /전체 2개 중 1개/u);
    assert.equal(harness.container.querySelectorAll('ul[aria-label="노트 목록"] li').length, 1);
    // 학생 열람(0044)은 관리자 목록에만 보인다.
    if (role === "admin") assert.match(harness.container.textContent ?? "", /01\.02 09:00 열람/u);
    else assert.doesNotMatch(harness.container.textContent ?? "", /열람|안 봄/u);
    const form = harness.container.querySelector('form[role="search"]')!;
    assert.equal(form.getAttribute("action"), base);
    assert.equal(form.getAttribute("method"), "get");
    const input = form.querySelector<HTMLInputElement>('input[name="q"]')!;
    assert.equal(form.querySelector(`label[for="${input.id}"]`)?.textContent, "제목·본문 검색");
    assert.equal(input.value, "비트매칭");
    const links = [...harness.container.querySelectorAll<HTMLAnchorElement>("a")].map((link) => new URL(link.href, "https://portal.test"));
    const listHref = `${base}?q=${encodeURIComponent("비트매칭")}`;
    // 관리자 학생 노트는 머리의 "새 노트" 링크를 없앴다(탭마다 주 버튼 하나, 캔버스 Simplify1216 ③). 목록 끝 "새 노트" 줄이 같은 작성 화면을 연다.
    for (const path of ["/dashboard/notes/old-note", ...(role === "student" ? [`${base}/new`] : []), "/dashboard/notes/trash"]) {
      assert.equal(links.find((link) => link.pathname === path)?.searchParams.get("returnTo"), listHref);
    }
    if (role === "admin") assert.equal(links.find((link) => link.pathname === "/dashboard/notes/trash")?.searchParams.get("studentId"), studentId);
    input.value = "전송 전 다른 검색어";
    await harness.rerender(await page(""));
    assert.equal(harness.container.querySelector<HTMLInputElement>('input[name="q"]')?.value, "");
    assert.equal(harness.container.querySelectorAll('ul[aria-label="노트 목록"] li').length, 2);
    await harness.rerender(await page(`${"a".repeat(119)}😀`));
    assert.equal(harness.container.querySelector<HTMLInputElement>('input[name="q"]')?.value, "a".repeat(119));
    assert.match(harness.container.textContent ?? "", /검색 결과가 없습니다/u);
  }

  const first = await AdminStudentNotesPage({ params: Promise.resolve({ id: "student-first" }), searchParams: Promise.resolve({ q: "" }) });
  const second = await AdminStudentNotesPage({ params: Promise.resolve({ id: "student-second" }), searchParams: Promise.resolve({ q: "" }) });
  await harness.rerender(<>{first}{second}</>);
  const searches = Array.from(harness.container.querySelectorAll<HTMLFormElement>('form[role="search"]'));
  assert.equal(searches.length, 2);
  const searchIds = searches.map((form) => {
    const input = form.querySelector<HTMLInputElement>('input[name="q"]')!;
    assert.equal(form.querySelector<HTMLLabelElement>(`label[for="${input.id}"]`)?.control, input);
    assert.ok(form.closest("section")?.querySelector(`[id="${input.getAttribute("aria-describedby")}"]`));
    return input.id;
  });
  assert.notEqual(searchIds[0], searchIds[1]);
});

test("Q&A 목록은 URL 상태 필터와 상세·작성·휴지통의 복귀 문맥을 첫 렌더부터 보존한다", { concurrency: false }, async (context) => {
  const harness = await renderForm(context, <div />);
  const base = { version: 1, deletedAt: null, studentId: "student-1", studentName: "학생", studentEmail: null, createdAt: null, updatedAt: null };
  qnaPageData = [{ ...base, id: "thread-open", title: "새 질문", status: "OPEN" }, { ...base, id: "thread-answered", title: "지난 답변", status: "ANSWERED" }];
  context.after(() => { qnaPageData = []; notePageRole = "student"; });
  for (const role of ["student", "admin"] as const) {
    notePageRole = role;
    const parent = `/dashboard/${role}?section=${role === "admin" ? "work" : "today"}`;
    const page = (qnaStatus: string) => QnaPage({ searchParams: Promise.resolve({ returnTo: parent, qnaStatus }) });
    await harness.rerender(await page("ANSWERED"));
    // 상태 탭은 서버를 거치지 않는 화면 안 필터다(주소의 qnaStatus만 바꾼다).
    const group = harness.container.querySelector('[role="group"][aria-label="1:1 질문 상태 필터"]')!;
    assert.ok(group);
    const pressed = [...group.querySelectorAll("button")].filter((button) => button.getAttribute("aria-pressed") === "true");
    assert.equal(pressed.length, 1);
    assert.match(pressed[0].textContent ?? "", new RegExp(QNA_STATUS_LABELS.ANSWERED, "u"));
    const links = [...harness.container.querySelectorAll<HTMLAnchorElement>("a")].map((link) => new URL(link.href, "https://portal.test"));
    const details = links.filter((link) => link.pathname.startsWith("/dashboard/qna/thread-"));
    assert.equal(details.length, 1);
    assert.equal(details[0].pathname, "/dashboard/qna/thread-answered");
    const listHref = details[0].searchParams.get("returnTo")!;
    const list = new URL(listHref, "https://portal.test");
    assert.equal(list.searchParams.get("qnaStatus"), "ANSWERED");
    assert.equal(list.searchParams.get("returnTo"), parent);
    assert.equal(links.find((link) => link.pathname === "/dashboard/qna/trash")?.searchParams.get("returnTo"), listHref);
    if (role === "student") assert.equal(links.find((link) => link.pathname === "/dashboard/qna/new")?.searchParams.get("returnTo"), listHref);
    const allTab = [...group.querySelectorAll("button")].find((button) => (button.textContent ?? "").startsWith("전체"))!;
    await act(async () => allTab.click());
    assert.equal(harness.container.querySelectorAll('a[href^="/dashboard/qna/thread-"]').length, 2, "전체 탭은 서버를 거치지 않고 바로 두 대화를 보인다");
    // 머리의 휴지통 링크도 바꾼 탭(전체)으로 돌아오게 복귀 주소가 바뀐다.
    const trashLink = [...harness.container.querySelectorAll<HTMLAnchorElement>("a")].find((link) => new URL(link.href, "https://portal.test").pathname === "/dashboard/qna/trash")!;
    const trashBack = new URL(new URL(trashLink.href, "https://portal.test").searchParams.get("returnTo")!, "https://portal.test");
    assert.equal(trashBack.searchParams.get("qnaStatus"), null, "탭을 바꾼 뒤 휴지통에서 돌아오면 바꾼 탭");
  }
  await harness.rerender(<ThreadList threads={qnaPageData} isAdmin filter="ANSWERED" returnTo="/dashboard/admin/students/student-1?tab=qna#records" />);
  // 학생 상세 안 Q&A 칩: 상태를 바꿔도 주소의 tab·hash는 그대로 둔다.
  harness.browserWindow.history.replaceState(null, "", "/dashboard/admin/students/student-1?tab=qna&qnaStatus=ANSWERED#records");
  const closedChip = [...harness.container.querySelectorAll('[role="group"][aria-label="1:1 질문 상태 필터"] button')]
    .find((button) => (button.textContent ?? "").includes(QNA_STATUS_LABELS.CLOSED))! as HTMLButtonElement;
  await act(async () => closedChip.click());
  const chipUrl = new URL(harness.browserWindow.location.href);
  assert.equal(chipUrl.searchParams.get("tab"), "qna");
  assert.equal(chipUrl.searchParams.get("qnaStatus"), "CLOSED");
  assert.equal(chipUrl.hash, "#records");
  const answeredChip = [...harness.container.querySelectorAll('[role="group"][aria-label="1:1 질문 상태 필터"] button')]
    .find((button) => (button.textContent ?? "").includes(QNA_STATUS_LABELS.ANSWERED))! as HTMLButtonElement;
  await act(async () => answeredChip.click());
  const detail = new URL(harness.container.querySelector<HTMLAnchorElement>('a[href^="/dashboard/qna/"]')!.href, "https://portal.test");
  const back = new URL(detail.searchParams.get("returnTo")!, "https://portal.test");
  assert.equal(back.pathname, "/dashboard/admin/students/student-1");
  assert.equal(back.searchParams.get("tab"), "qna");
  assert.equal(back.searchParams.get("qnaStatus"), "ANSWERED");
});

test("Q&A 검색은 본문 미리보기·빈 결과에서도 검색과 상태·학생 복귀 문맥을 유지한다", { concurrency: false }, async (context) => {
  const harness = await renderForm(context, <div />);
  const thread = { id: "search-thread", title: "오래된 레슨 질문", version: 1, deletedAt: null, studentId: "student-1", studentName: "학생", studentEmail: null, createdAt: null, updatedAt: null, status: "ANSWERED" as const, searchPreview: "EQ & <리듬>을 조절한 답변" };
  context.after(() => { qnaPageData = []; qnaSearchCalls.length = 0; notePageRole = "student"; });
  for (const role of ["student", "admin"] as const) {
    notePageRole = role;
    qnaPageData = [thread];
    const parent = `/dashboard/${role}?section=work`;
    const page = (qnaQuery: string) => QnaPage({ searchParams: Promise.resolve({ qnaQuery, qnaStatus: "ANSWERED", returnTo: parent }) });
    await harness.rerender(await page("  EQ 리듬  "));
    assert.equal(qnaSearchCalls.at(-1), "EQ 리듬");
    const search = harness.container.querySelector<HTMLFormElement>('form[aria-label="1:1 질문 검색"]')!;
    assert.equal(search.getAttribute("role"), "search");
    const fields = new FormData(search);
    assert.equal(fields.get("qnaQuery"), "EQ 리듬");
    assert.equal(fields.get("qnaStatus"), "ANSWERED");
    assert.equal(fields.get("returnTo"), parent);
    // 검색 중 상태 탭을 바꾸면 검색어는 주소에 그대로 두고 qnaStatus만 바꾼다.
    harness.browserWindow.history.replaceState(null, "", "/dashboard/qna?qnaQuery=EQ+%EB%A6%AC%EB%93%AC&qnaStatus=ANSWERED");
    const openTab = [...harness.container.querySelectorAll('[role="group"][aria-label="1:1 질문 상태 필터"] button')]
      .find((button) => (button.textContent ?? "").includes(QNA_STATUS_LABELS.OPEN))! as HTMLButtonElement;
    await act(async () => openTab.click());
    const afterUrl = new URL(harness.browserWindow.location.href);
    assert.equal(afterUrl.searchParams.get("qnaQuery"), "EQ 리듬");
    assert.equal(afterUrl.searchParams.get("qnaStatus"), "OPEN");
    const answeredTab = [...harness.container.querySelectorAll('[role="group"][aria-label="1:1 질문 상태 필터"] button')]
      .find((button) => (button.textContent ?? "").includes(QNA_STATUS_LABELS.ANSWERED))! as HTMLButtonElement;
    await act(async () => answeredTab.click());
    assert.match(harness.container.textContent ?? "", /EQ & <리듬>을 조절한 답변/u);
    assert.equal(harness.container.querySelector("리듬"), null);
    const details = harness.container.querySelector<HTMLAnchorElement>('a[href^="/dashboard/qna/search-thread"]')!;
    const back = new URL(new URL(details.href, "https://portal.test").searchParams.get("returnTo")!, "https://portal.test");
    assert.equal(back.searchParams.get("qnaQuery"), "EQ 리듬");
    assert.equal(back.searchParams.get("qnaStatus"), "ANSWERED");
    assert.equal(back.searchParams.get("returnTo"), parent);
    const clear = [...harness.container.querySelectorAll<HTMLAnchorElement>("a")].find((link) => link.getAttribute("aria-label") === "검색어 지우기")!;
    const clearUrl = new URL(clear.href, "https://portal.test");
    assert.equal(clearUrl.searchParams.has("qnaQuery"), false);
    assert.equal(clearUrl.searchParams.get("qnaStatus"), "ANSWERED");
    qnaPageData = [];
    await harness.rerender(await page("없는 내용"));
    assert.match(harness.container.textContent ?? "", /검색 조건에 맞는 대화가 없습니다/u);
    assert.equal(harness.container.querySelector<HTMLInputElement>('input[name="qnaQuery"][type="search"]')?.value, "없는 내용");
    if (role === "admin") {
      await harness.rerender(await QnaPage({ searchParams: Promise.resolve({ qnaQuery: "결과 없음", qnaStatus: "ANSWERED", qnaStudent: "student-1" }) }));
      const reset = harness.container.querySelector<HTMLAnchorElement>('a[aria-label="검색어 지우기"]')!;
      const resetUrl = new URL(reset.href, "https://portal.test");
      assert.equal(resetUrl.searchParams.get("qnaStudent"), "student-1");
      assert.equal(resetUrl.searchParams.get("qnaStatus"), "ANSWERED");
      assert.equal(resetUrl.searchParams.has("qnaQuery"), false);
    }
    await harness.rerender(await page(""));
    assert.equal(harness.container.querySelector<HTMLInputElement>('input[name="qnaQuery"][type="search"]')?.value, "");
  }
  await harness.rerender(<ThreadList threads={[thread]} isAdmin filter="ANSWERED" query="EQ" returnTo="/dashboard/admin/students/student-1?tab=qna#records" />);
  const search = harness.container.querySelector<HTMLFormElement>('form[aria-label="1:1 질문 검색"]')!;
  assert.equal(new FormData(search).get("tab"), "qna");
  assert.equal(new FormData(search).get("qnaStatus"), "ANSWERED");
  const back = new URL(new URL(harness.container.querySelector<HTMLAnchorElement>('a[href^="/dashboard/qna/search-thread"]')!.href, "https://portal.test").searchParams.get("returnTo")!, "https://portal.test");
  assert.equal(back.pathname, "/dashboard/admin/students/student-1");
  assert.equal(back.searchParams.get("qnaQuery"), "EQ");
  assert.equal(back.hash, "#records");
});

test("Q&A 휴지통은 전달받은 검색·상태 문맥을 상세 왕복과 목록 복귀에 사용한다", { concurrency: false }, async (context) => {
  const parent = "/dashboard/admin/students/student-1?tab=qna&qnaStatus=ANSWERED&qnaQuery=EQ#records";
  notePageRole = "admin";
  qnaTrashPageData = [{ id: "trashed-thread", title: "보존된 대화", status: "ANSWERED", version: 4, createdAt: null, updatedAt: null, studentId: "student-1", studentName: "학생", studentEmail: null, restoreLocked: false, deletedAt: new Date(), purgeEligibleAt: new Date(Date.now() + 86400000) }];
  context.after(() => { qnaTrashPageData = []; notePageRole = "student"; });
  const page = (returnTo: string) => QnaTrashPage({ searchParams: Promise.resolve({ returnTo }) });
  const harness = await renderForm(context, <div />);
  await harness.rerender(await page(parent));
  const back = [...harness.container.querySelectorAll<HTMLAnchorElement>("a")].find((link) => link.textContent === "1:1 질문")!;
  assert.equal(back.getAttribute("href"), parent);
  const detail = new URL(harness.container.querySelector<HTMLAnchorElement>('a[href^="/dashboard/qna/trashed-thread"]')!.href, "https://portal.test");
  const trash = new URL(detail.searchParams.get("returnTo")!, "https://portal.test");
  assert.equal(trash.pathname, "/dashboard/qna/trash");
  assert.equal(trash.searchParams.get("returnTo"), parent);
  await harness.rerender(await page(trash.searchParams.get("returnTo")!));
  assert.equal(harness.container.querySelector<HTMLAnchorElement>("header a")?.getAttribute("href"), parent);
  await harness.rerender(await page("https://outside.example"));
  assert.equal(harness.container.querySelector<HTMLAnchorElement>("header a")?.getAttribute("href"), "/dashboard/qna");
  const { default: CommunityTrashPage } = await import("@/app/(app)/community/trash/page");
  const channel = "/community?boardType=GENERAL&category=practice";
  await harness.rerender(await CommunityTrashPage({ searchParams: Promise.resolve({ returnTo: channel }) }));
  assert.equal(harness.container.querySelector("header a")?.getAttribute("href"), channel);
  const post = new URL(harness.container.querySelector<HTMLAnchorElement>('a[href^="/community/trashed-post"]')!.href, "https://portal.test");
  assert.equal(new URL(post.searchParams.get("returnTo")!, "https://portal.test").searchParams.get("returnTo"), channel);
  await harness.rerender(await CommunityTrashPage({ searchParams: Promise.resolve({ returnTo: "//outside.example" }) }));
  assert.equal(harness.container.querySelector("header a")?.getAttribute("href"), "/community");
});

test("학생 Q&A 휴지통은 Stann이 지운 질문에 표시를 붙이고 복원 버튼을 빼 둔다", { concurrency: false }, async (context) => {
  const base = { status: "ANSWERED" as const, version: 4, createdAt: null, updatedAt: null, studentId: "student-1", studentName: "학생", studentEmail: null, deletedAt: new Date(), purgeEligibleAt: new Date(Date.now() + 864000000) };
  qnaTrashPageData = [
    { ...base, id: "own-trashed", title: "직접 지운 질문", restoreLocked: false },
    { ...base, id: "admin-trashed", title: "Stann이 지운 질문", restoreLocked: true },
  ];
  context.after(() => { qnaTrashPageData = []; });
  const harness = await renderForm(context, <div />);
  await harness.rerender(await QnaTrashPage({ searchParams: Promise.resolve({}) }));
  const rows = [...harness.container.querySelectorAll("li")];
  const own = rows.find((row) => row.textContent?.includes("직접 지운 질문"))!;
  const locked = rows.find((row) => row.textContent?.includes("Stann이 지운 질문"))!;
  assert.equal(own.textContent?.includes("Stann이 지움"), false);
  assert.equal(own.querySelectorAll("button").length, 1, "직접 지운 질문에는 복원 버튼이 있다.");
  assert.equal(locked.textContent?.includes("Stann이 지움"), true);
  assert.match(locked.textContent ?? "", /Stann이 지운 글은 Stann만 되살릴 수 있습니다\. .+까지 보관됩니다\./u);
  assert.equal(locked.querySelectorAll("button").length, 0, "Stann이 지운 질문에는 복원 버튼이 없다.");
  assert.ok(locked.querySelector("a"), "상세로 가는 링크는 남는다.");
});

test("새 노트의 날짜 메모를 저장 전 열고 그룹 멤버 전환 직전 입력을 원래 학생에게 저장한다", { concurrency: false }, async (context) => {
  const calls: Parameters<typeof saveMemo>[] = [];
  const previousSave = saveMemo;
  saveMemo = async (scope, input) => {
    calls.push([scope, input]);
    return { ok: true, memo: { memoId: "date-memo", version: 1, contentHtml: ` ${input.contentHtml}`, updatedAt: new Date() } };
  };
  context.after(() => { saveMemo = previousSave; });
  const kim = { studentId: "s-kim", name: "김학생" };
  const lee = { studentId: "s-lee", name: "이학생" };
  const memo = { groupId: null, legacyMemo: null, defaultDate: "2026-12-17", members: [kim] };
  const harness = await renderForm(context, (
    <NoteFullForm
      action={async () => ({})}
      actorId="admin-group-tools"
      studentId="s-kim"
      defaultDate="2026-12-17"
      returnTo="/dashboard/admin/students/s-kim/notes"
      instructor={{ studentId: "s-kim", memo }}
      groupInstructor={{ studentId: "s-kim", memo: { ...memo, groupId: "g-tue", members: [kim, lee] }, groupName: "화요일반" }}
      group={{ id: "g-tue", name: "화요일반", members: [{ id: "s-kim", name: "김학생" }, { id: "s-lee", name: "이학생" }] }}
      viewerIsAdmin
    />
  ));
  const panel = harness.container.querySelector("aside")!;
  const memoToggle = [...panel.querySelectorAll<HTMLButtonElement>("button[aria-expanded]")].find((button) => button.textContent?.includes("비공개 메모"))!;
  assert.equal(panel.querySelector("textarea"), null);
  await act(async () => memoToggle.click());
  const editor = panel.querySelector("textarea");
  assert.ok(editor);
  assert.match(panel.textContent ?? "", /김학생 · 12\.17 \(목\) · 나만 보기/u);
  assert.match(panel.textContent ?? "", /노트를 만들지 않아도 남습니다/u);
  await act(async () => memoToggle.click());
  assert.equal(panel.querySelector("textarea"), editor);
  await act(async () => memoToggle.click());
  await act(async () => harness.container.querySelector<HTMLInputElement>('input[name="note-location"][value="group"]')!.click());
  assert.equal(panel.querySelector("textarea"), editor, "같은 학생·날짜는 재마운트하지 않는다");
  const select = panel.querySelector<HTMLSelectElement>("select")!;
  assert.deepEqual([...select.options].map((option) => option.textContent), ["김학생", "이학생"]);
  await act(async () => {
    editor.value = "<p>멤버 전환 직전 입력</p>";
    editor.dispatchEvent(new window.Event("input", { bubbles: true }));
  });
  await act(async () => {
    select.value = "s-lee";
    select.dispatchEvent(new window.Event("change", { bubbles: true }));
  });
  assert.match(panel.textContent ?? "", /이학생 · 12\.17 \(목\) · 나만 보기/u);
  assert.deepEqual(calls, [[
    { kind: "date", studentId: "s-kim", date: "2026-12-17", noteContext: { groupId: "g-tue", newNoteStudentId: "s-kim" } },
    { contentHtml: "<p>멤버 전환 직전 입력</p>", baseVersion: 0 },
  ]]);
});

test("노트 이력은 펼친 버전만 읽고 실패하면 재시도하며 다시 열 때 본문을 재사용한다", { concurrency: false }, async (context) => {
  const { NoteRevisionDetails } = await import("@/components/notes/NoteRevisionDetails");
  const calls: [string, number][] = [];
  readRevision = async (noteId, revision) => {
    calls.push([noteId, revision]);
    if (calls.length === 1) throw new Error("offline");
    return "<p>일곱 번째 버전</p><script>unsafe()</script>";
  };
  context.after(() => { readRevision = async () => null; });
  const harness = await renderForm(context, <NoteRevisionDetails noteId="n1" revisionNumber={7} title="레슨" />);
  const details = harness.container.querySelector("details")!;
  const toggle = async (open: boolean) => act(async () => {
    details.open = open;
    details.dispatchEvent(new harness.browserWindow.Event("toggle") as unknown as Event);
  });
  assert.equal(calls.length, 0);
  await toggle(true);
  await waitForCondition(() => Boolean(details.querySelector('[role="alert"]')), "조회 오류가 보여야 한다");
  await confirmAction(harness, "다시 시도");
  await waitUntil(() => Boolean(details.querySelector(".rich-text")), 2000, "저장한 본문을 보여 줘야 한다");
  assert.equal(details.querySelector(".rich-text")?.textContent, "일곱 번째 버전");
  assert.equal(details.querySelector("script"), null);
  await toggle(false);
  await toggle(true);
  assert.deepEqual(calls, [["n1", 7], ["n1", 7]]);
});

test("관리자 노트 작성 화면의 휴지통 링크는 대상 학생과 검색 복귀 위치를 유지한다", { concurrency: false }, async (context) => {
  const returnTo = "/dashboard/admin/students/student-selected/notes?q=EQ";
  const harness = await renderForm(context, <NoteFullForm action={async () => ({})} actorId="admin-search" studentId="student-selected" returnTo={returnTo} spaceLabel="대상 학생" />);
  const link = [...harness.container.querySelectorAll<HTMLAnchorElement>("a")].find((anchor) => anchor.getAttribute("href")?.startsWith("/dashboard/notes/trash?"));
  assert.ok(link);
  const target = new URL(link.getAttribute("href")!, "https://portal.test");
  assert.equal(target.searchParams.get("studentId"), "student-selected");
  assert.equal(target.searchParams.get("returnTo"), returnTo);
});

test("노트 이력은 A→B→A를 새 복원 의도로 처리하고 전송 실패만 같은 ID로 재시도한다", { concurrency: false }, async (context) => {
  const requests: Parameters<typeof restoreNote>[] = [];
  let failNext = false;
  restoreNote = async (...args) => {
    requests.push(args);
    if (failNext) { failNext = false; throw new Error("offline"); }
    return { success: true, currentRevision: args[2] + 1 };
  };
  context.after(() => { restoreNote = async () => ({ success: true }); });
  const screen = (base: number) => <div>{[1, 2].map((target) => <section key={target} data-revision={target}><RestoreNoteRevisionButton noteId="note-history" baseRevision={base} revisionNumber={target} /></section>)}</div>;
  const harness = await renderForm(context, screen(2));
  const click = async (target: number) => {
    const section = harness.container.querySelector(`[data-revision="${target}"]`)!;
    await act(async () => section.querySelector<HTMLButtonElement>("button")!.click());
    await confirmAction(harness, "복원 확인", section);
  };
  await click(1);
  await harness.rerender(screen(3));
  await click(2);
  await harness.rerender(screen(4));
  await click(1);
  assert.deepEqual(requests.map((args) => [args[2], args[3]]), [[2, 1], [3, 2], [4, 1]]);
  assert.notEqual(requests[0]![1], requests[2]![1], "새 head 기준 복원은 이전 완료 요청 ID를 재사용하지 않는다");
  await harness.rerender(screen(5));
  failNext = true;
  await click(2);
  assert.match(harness.container.querySelector('[role="alert"]')?.textContent ?? "", /복원하지 못했습니다/);
  await click(2);
  assert.equal(requests[3]![1], requests[4]![1]);
  assert.equal(harness.container.querySelector('[role="alert"]'), null);
});

for (const kind of ["trash", "restore", "purge"] as const) {
  test(`노트 ${kind} 응답 유실은 편집 화면을 유지하고 같은 요청으로 재시도한다`, { concurrency: false }, async (context) => {
    const requests: Parameters<typeof changeNoteLifecycle>[] = [];
    changeNoteLifecycle = async (...args) => {
      requests.push(args);
      if (requests.length === 1) throw new Error("response lost");
      return { success: true };
    };
    context.after(() => { changeNoteLifecycle = async () => ({ success: true }); });
    const push = context.mock.method(router, "push");
    const refresh = context.mock.method(router, "refresh");
    const screen = (version: number) => <div>
      <textarea aria-label="보존할 편집 내용" defaultValue="아직 전송하지 않은 내용" />
      {kind === "trash" ? <DeleteNoteButton noteId="note-retry" version={version} /> :
        <NoteTrashActions noteId="note-retry" version={version} canRestore canPurge returnTo="/dashboard/notes/trash" />}
    </div>;
    const harness = await renderForm(context, screen(2));
    const find = () => [...harness.container.querySelectorAll<HTMLButtonElement>("button")].find((button) =>
      kind === "trash" ? button.getAttribute("aria-label") === "노트를 휴지통으로 이동" : button.textContent === (kind === "restore" ? "노트 복원" : "영구 삭제"))!;
    const run = async () => {
      await act(async () => find().click());
      if (kind !== "restore") await confirmAction(harness, kind === "trash" ? "휴지통 이동 확인" : "영구 삭제 확인");
    };
    await run();
    assert.match(harness.container.querySelector('[role="alert"]')?.textContent ?? "", /결과를 확인하지 못했습니다/u);
    assert.equal(harness.container.querySelector("textarea")?.value, "아직 전송하지 않은 내용");
    assert.equal(find().disabled, false);
    assert.equal(push.mock.callCount() + refresh.mock.callCount(), 0);
    await run();
    assert.equal(requests[0][1], requests[1][1]);
    assert.equal(harness.container.querySelector('[role="alert"]'), null);
    assert.equal(push.mock.callCount() + refresh.mock.callCount(), 1);
    await harness.rerender(screen(3));
    await run();
    assert.notEqual(requests[1][1], requests[2][1], "새 version은 새로운 mutation이다");
  });
}

test("게시물 복원은 응답 유실 재시도 ID를 보존하되 기준 revision 변경은 새 요청으로 구분한다", { concurrency: false }, async (context) => {
  const requests: Parameters<typeof restorePost>[] = [];
  restorePost = async (...args) => {
    requests.push(args);
    if (requests.length < 3) throw new Error("response lost");
    return { success: true };
  };
  context.after(() => { restorePost = async () => ({ success: true }); });
  const screen = (baseRevision: number) => <RestorePostRevisionButton postId="post-history" revisionNumber={1} baseRevision={baseRevision} />;
  const harness = await renderForm(context, screen(2));
  const click = async () => {
    await act(async () => harness.container.querySelector<HTMLButtonElement>("button")!.click());
    await confirmAction(harness, "복원 확인");
  };
  await click();
  assert.ok(harness.container.querySelector('[role="alert"]'));
  await click();
  assert.equal(requests[0][1], requests[1][1]);
  await harness.rerender(screen(3));
  await click();
  assert.notEqual(requests[1][1], requests[2][1]);
  assert.deepEqual(requests.map((args) => [args[2], args[3]]), [[2, 1], [2, 1], [3, 1]]);
  assert.equal(harness.container.querySelector('[role="alert"]'), null);
});

test("게시물 휴지통 복원 재시도는 같은 ID를 쓰고 다시 삭제된 새 version은 분리한다", { concurrency: false }, async (context) => {
  const requests: Parameters<typeof changePostLifecycle>[] = [];
  changePostLifecycle = async (...args) => { requests.push(args); throw new Error("response lost"); };
  context.after(() => { changePostLifecycle = async () => ({ success: true, purged: false }); });
  const screen = (version: number) => <PostTrashActions postId="post-trash-retry" version={version} deletedAt={new Date().toISOString()} canRestore canPurge={false} returnTo="/community" />;
  const harness = await renderForm(context, screen(2));
  const click = () => act(async () => harness.container.querySelector<HTMLButtonElement>("button")!.click());
  await click();
  assert.ok(harness.container.querySelector('[role="alert"]'));
  await click();
  assert.equal(requests[0][1], requests[1][1]);
  await harness.rerender(screen(4));
  await click();
  assert.notEqual(requests[1][1], requests[2][1]);
  assert.deepEqual(requests.map((args) => args[2]), [2, 2, 4]);
});

test("게시물 휴지통 화면을 연 채 보관 기간이 지나면 영구 삭제 버튼으로 바뀐다", { concurrency: false }, async (context) => {
  const retentionMilliseconds = 30 * 24 * 60 * 60 * 1000;
  // 만료 80ms 전에 화면을 열고, 서버 값이 만료 뒤 상태(canRestore=false, canPurge=true)로 갱신된 경우다.
  const deletedAt = new Date(Date.now() - retentionMilliseconds + 80).toISOString();
  const screen = (expiredOnServer: boolean) => <PostTrashActions postId="post-trash-expiry" version={2} deletedAt={deletedAt} canRestore={!expiredOnServer} canPurge={expiredOnServer} returnTo="/community" />;
  const harness = await renderForm(context, screen(false));
  const labels = () => [...harness.container.querySelectorAll("button")].map((button) => button.textContent?.trim());
  assert.deepEqual(labels(), ["게시물 복원"]);
  await harness.rerender(screen(true));
  await act(async () => { await new Promise((resolve) => setTimeout(resolve, 150)); });
  // 타이머가 기한보다 조금 일찍 깨면 남은 시간만큼 다시 기다린다. 그 갱신은 앞 act가 끝난 뒤에 예약된다.
  await act(async () => { await new Promise((resolve) => setTimeout(resolve, 50)); });
  assert.deepEqual(labels(), ["영구 삭제"]);
});

test("Q&A 휴지통 화면은 기한이 이미 지난 값으로 바뀌면 오래 기다리지 않고 영구 삭제 버튼을 보인다", { concurrency: false }, async (context) => {
  const retentionMilliseconds = 30 * 24 * 60 * 60 * 1000;
  const screen = (deletedAt: string | null, expiredOnServer: boolean) => <QnaThreadLifecycleActions threadId="qna-expiry" version={2} deletedAt={deletedAt} canRestore={!expiredOnServer} canPurge={expiredOnServer} returnTo="/dashboard/qna" />;
  const mountedAt = Date.now();
  const harness = await renderForm(context, screen(null, false));
  await act(async () => { await new Promise((resolve) => setTimeout(resolve, 400)); });
  // 화면을 연 뒤 시간이 흐른 다음, 그 사이(이미 지난 시각)에 보관 기간이 끝나는 삭제 시각으로 바뀐다.
  await harness.rerender(screen(new Date(mountedAt + 300 - retentionMilliseconds).toISOString(), true));
  await act(async () => { await new Promise((resolve) => setTimeout(resolve, 50)); });
  assert.ok([...harness.container.querySelectorAll("button")].some((button) => button.textContent?.includes("영구 삭제")));
});

for (const busyKind of ["upload", "reply", "lifecycle"] as const) {
  test(`Q&A ${busyKind} 작업 중에는 답변·첨부·휴지통 작업이 겹치지 않는다`, { concurrency: false }, async (context) => {
    let releaseReply!: (result: Awaited<ReturnType<typeof saveQnaReply>>) => void;
    let releaseLifecycle!: (result: Awaited<ReturnType<typeof changeQnaLifecycle>>) => void;
    let replyCalls = 0;
    let lifecycleCalls = 0;
    saveQnaReply = async () => { replyCalls += 1; return new Promise((resolve) => { releaseReply = resolve; }); };
    changeQnaLifecycle = async () => { lifecycleCalls += 1; return new Promise((resolve) => { releaseLifecycle = resolve; }); };
    context.after(() => {
      saveQnaReply = async () => ({});
      changeQnaLifecycle = async () => ({ success: true, currentRevision: 2 });
    });
    const push = context.mock.method(router, "push");
    const harness = await renderForm(context, <ThreadDetailClient actorId="student-busy" threadId="thread-busy" title="질문" status="OPEN" version={1} isAdmin={false} replies={[]} deletedAt={null} studentName="학생" createdAt={null} returnTo="/dashboard/qna" />);
    await writeCollabBody(harness, "전송할 답변");
    const form = harness.container.querySelector<HTMLFormElement>("form")!;
    const trash = [...harness.container.querySelectorAll<HTMLButtonElement>("button")].find((button) => button.getAttribute("aria-label") === "휴지통으로 이동")!;
    const upload = harness.container.querySelector<HTMLButtonElement>('[data-testid="upload-start"]')!;
    const submit = submitControl(harness.container);
    await waitForCondition(() => !submit.disabled, "답변 초안 준비");
    await act(async () => {
      if (busyKind === "upload") upload.click();
      else if (busyKind === "reply") form.requestSubmit();
      else trash.click();
    });
    if (busyKind === "lifecycle") await confirmAction(harness, "휴지통 이동 확인");
    assert.equal(trash.disabled, true);
    assert.equal(upload.disabled, true);
    assert.equal(submit.disabled, true);
    assert.equal(harness.container.querySelector("textarea")?.disabled, true);
    await act(async () => {
      trash.click();
      upload.click();
      form.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true }));
    });
    assert.equal(replyCalls, busyKind === "reply" ? 1 : 0);
    assert.equal(lifecycleCalls, busyKind === "lifecycle" ? 1 : 0);
    assert.equal(push.mock.callCount(), 0);
    await act(async () => {
      releaseReply?.({ error: "다시 시도해 주세요." });
      releaseLifecycle?.({ success: false, error: "다시 시도해 주세요." });
    });
    if (busyKind !== "upload") {
      assert.equal(trash.disabled, false);
      assert.equal(upload.disabled, false);
      assert.equal(submit.disabled, false);
    }
    assert.match(harness.container.querySelector("textarea")?.value ?? "", /전송할 답변/u);
  });
}

test("보이는 비활성 Q&A에서 답글 작성본을 열지 않고 질문 상태를 바꾼다", { concurrency: false }, async (context) => {
  const { TabLocationContext } = await import("@/components/app-shell/tabs/tab-location");
  const href = "/dashboard/qna/thread-read-status";
  const requests: Parameters<typeof changeQnaStatus>[] = [];
  changeQnaStatus = async (...args) => {
    requests.push(args);
    return { success: true, currentRevision: 2 };
  };
  context.after(() => { changeQnaStatus = async () => ({ success: true, currentRevision: 2 }); });
  const screen = (props: Partial<React.ComponentProps<typeof ThreadDetailClient>> = {}) => (
    <TabLocationContext.Provider value={{ tabId: "work-1", href, active: false, visible: true, isCurrent: () => false, rename: () => {} }}>
      <ThreadDetailClient actorId="admin-read-status" threadId="thread-read-status" title="질문" status="OPEN" version={1}
        isAdmin replies={[]} deletedAt={null} studentName="학생" createdAt={null} returnTo="/dashboard/qna" {...props} />
    </TabLocationContext.Provider>
  );
  const harness = await renderForm(context, screen());
  const buttons = [...harness.container.querySelectorAll<HTMLButtonElement>("button")];
  assert.ok(buttons.some((button) => button.textContent === "답글 쓰기"));
  assert.equal(harness.container.querySelector("textarea"), null);
  const status = buttons.find((button) => button.textContent === "답변 완료");
  assert.ok(status && !status.disabled);
  await act(async () => status.click());
  assert.deepEqual(requests.map(([id, next, , revision]) => [id, next, revision]), [["thread-read-status", "ANSWERED", 1]]);
  assert.equal(harness.container.querySelector("textarea"), null);

  // 업무함 "답하기"로 다시 들어오면 답글 칸이 열려 있고, 답해서 상태가 바뀌어도 닫히지 않는다. 초점은 옮기지 않는다.
  const composer = () => harness.container.querySelector("form textarea");
  await harness.rerender(screen({ openReply: true }));
  assert.ok(composer());
  assert.equal(document.activeElement === composer(), false);
  await harness.rerender(screen({ status: "ANSWERED", version: 2 }));
  assert.ok(composer());
});

test("Q&A 충돌 응답의 version만 채택하지 않고 서버 상태와 답변 초안을 함께 유지한다", { concurrency: false }, async (context) => {
  const requests: Parameters<typeof changeQnaStatus>[] = [];
  changeQnaStatus = async (...args) => {
    requests.push(args);
    return args[3] === 1
      ? { success: false, conflictKind: "VERSION_CONFLICT", currentRevision: 2, error: "최신 상태를 확인해 주세요." }
      : { success: true, currentRevision: 3 };
  };
  context.after(() => { changeQnaStatus = async () => ({ success: true, currentRevision: 2 }); });
  const refresh = context.mock.method(router, "refresh");
  const screen = (status: "OPEN" | "CLOSED" | "ANSWERED", version: number) => <ThreadDetailClient actorId="admin-status" threadId="thread-status" title="질문" status={status} version={version} isAdmin replies={[]} deletedAt={null} studentName="학생" createdAt={null} returnTo="/dashboard/qna" />;
  const harness = await renderForm(context, screen("OPEN", 1));
  await writeCollabBody(harness, "아직 전송하지 않은 답변");
  const statusButton = (label: string) => [...harness.container.querySelectorAll<HTMLButtonElement>('[aria-label="스레드 상태 변경"] button')].find((button) => button.textContent === label)!;
  await waitForCondition(() => !statusButton("답변 완료").disabled, "상태 변경 폼이 준비돼야 합니다.");
  await act(async () => statusButton("답변 완료").click());
  assert.equal(refresh.mock.callCount(), 1);
  await act(async () => statusButton("답변 완료").click());
  assert.deepEqual(requests.map((args) => args[3]), [1, 1], "새 화면 snapshot 전에는 stale 상태와 최신 version을 조합하지 않는다");
  assert.equal(requests[0]![2], requests[1]![2]);
  await harness.rerender(screen("CLOSED", 2));
  assert.equal(statusButton("종료").getAttribute("aria-pressed"), "true");
  assert.match(harness.container.querySelector("textarea")?.value ?? "", /전송하지 않은 답변/);
  await act(async () => statusButton("답변 완료").click());
  assert.equal(requests[2]![3], 2);
  await harness.rerender(screen("ANSWERED", 3));
  assert.equal(statusButton("답변 완료").getAttribute("aria-pressed"), "true");
});

test("업무함에서 연 Q&A는 돌아가기가 업무함으로이고, 답한 뒤에만 다음 미답변 질문 줄이 보인다", { concurrency: false }, async (context) => {
  const screen = (props: Partial<React.ComponentProps<typeof ThreadDetailClient>>) => <ThreadDetailClient actorId="admin-queue" threadId="thread-queue" title="큐 포인트는 어디에 찍나요?" status="ANSWERED" version={1} isAdmin replies={[]} deletedAt={null} studentName="김학생" createdAt={null} returnTo="/dashboard/admin?section=work" {...props} />;
  const harness = await renderForm(context, screen({
    backToWorkQueue: true,
    queueNext: { remaining: 2, queueHref: "/dashboard/admin?section=work", next: { href: "/dashboard/qna/thread-2?from=work", label: "이학생 · 헤드폰 볼륨이 작아요" } },
  }));
  const back = harness.container.querySelector("header a");
  assert.equal(back?.textContent, "업무함");
  assert.equal(back?.getAttribute("href"), "/dashboard/admin?section=work");
  const next = harness.container.querySelector('nav[aria-label="다음 미답변 질문"]');
  assert.match(next?.textContent ?? "", /남은 미답변 질문 2건/u);
  assert.equal(next?.querySelector("a")?.getAttribute("href"), "/dashboard/qna/thread-2?from=work");
  assert.equal(next?.querySelector("a")?.textContent, "다음: 이학생 · 헤드폰 볼륨이 작아요");

  await harness.rerender(screen({ backToWorkQueue: true, queueNext: { remaining: 0, queueHref: "/dashboard/admin?section=work", next: null } }));
  assert.equal(harness.container.querySelector('nav[aria-label="다음 미답변 질문"]')?.textContent, "미답변 질문을 모두 처리했습니다 · 업무함으로 →");

  // Q&A 목록에서 열면 돌아가기가 목록이고 다음 질문 줄이 없다.
  await harness.rerender(screen({ returnTo: "/dashboard/qna" }));
  assert.equal(harness.container.querySelector("header a")?.textContent, "1:1 질문");
  assert.equal(harness.container.querySelector('nav[aria-label="다음 미답변 질문"]'), null);
});

test("Q&A 휴지통 충돌은 오래된 요청을 잠그고 전체 snapshot 재조회 뒤에만 새 요청을 허용한다", { concurrency: false }, async (context) => {
  const requests: Parameters<typeof changeQnaLifecycle>[] = [];
  let throwNext = true;
  changeQnaLifecycle = async (...args) => {
    requests.push(args);
    if (args[2] === 1) return { success: false, conflictKind: "VERSION_CONFLICT", currentRevision: 2, error: "최신 상태를 확인해 주세요." };
    if (throwNext) { throwNext = false; throw new Error("response lost"); }
    return { success: true, currentRevision: 3 };
  };
  context.after(() => { changeQnaLifecycle = async () => ({ success: true, currentRevision: 2 }); });
  const refresh = context.mock.method(router, "refresh", () => { throw new Error("offline"); });
  const screen = (version: number, isAdmin = true) => <ThreadDetailClient actorId="admin-lifecycle" threadId="thread-lifecycle" title="질문" status={version === 1 ? "OPEN" : "CLOSED"} version={version} isAdmin={isAdmin} replies={[]} deletedAt={null} studentName="학생" createdAt={null} returnTo="/dashboard/qna" />;
  const harness = await renderForm(context, screen(1));
  await writeCollabBody(harness, "보관 중인 답변");
  const find = (label: string) => [...harness.container.querySelectorAll<HTMLButtonElement>("button")].find((button) => (button.getAttribute("aria-label") ?? button.textContent) === label)!;
  const trashAndConfirm = async () => {
    await act(async () => find("휴지통으로 이동").click());
    await confirmAction(harness, "휴지통 이동 확인");
  };
  await trashAndConfirm();
  assert.equal(find("휴지통으로 이동").disabled, true);
  await act(async () => find("휴지통으로 이동").click());
  assert.equal(requests.length, 1);
  await act(async () => find("최신 상태 확인").click());
  assert.match(harness.container.textContent ?? "", /최신 상태를 불러오지 못했습니다/u);
  refresh.mock.mockImplementation(() => undefined);
  await act(async () => find("최신 상태 확인").click());
  assert.equal(refresh.mock.callCount(), 2);
  assert.equal(find("휴지통으로 이동").disabled, true, "현재 revision 숫자만으로 mutation을 열지 않는다");
  await harness.rerender(screen(2));
  assert.equal(find("휴지통으로 이동").disabled, false);
  assert.match(harness.container.querySelector("textarea")?.value ?? "", /보관 중인 답변/u);
  await trashAndConfirm();
  await trashAndConfirm();
  assert.deepEqual(requests.map((args) => args[2]), [1, 2, 2]);
  assert.notEqual(requests[0][1], requests[1][1]);
  assert.equal(requests[1][1], requests[2][1], "결과 불명확 재시도만 같은 operation을 유지한다");
  await harness.rerender(screen(2, false));
  await trashAndConfirm();
  assert.notEqual(requests[2][1], requests[3][1], "실제 권한 snapshot이 바뀌면 version이 같아도 새 요청이다");
});

/** 공동 편집 작성본 본문에 글을 써 넣는다(편집기 mock이 Y.Doc 본문을 textarea로 보여 준다). 버튼 활성 판단용 본문 지연(200ms)까지 기다린다. */
async function writeCollabBody(harness: FormHarness, text: string, selector = BODY_FIELD): Promise<void> {
  await waitUntil(() => {
    const field = harness.container.querySelector<HTMLTextAreaElement>(selector);
    return Boolean(field && !field.disabled);
  }, 3000, "공동 편집 본문 칸이 준비돼야 합니다.");
  const field = harness.container.querySelector<HTMLTextAreaElement>(selector)!;
  await act(async () => typeInto(harness, field, text));
  await act(async () => { await waitForRealTime(350); });
}

async function waitForCondition(
  condition: () => boolean,
  message: string,
): Promise<void> {
  for (let attempt = 0; attempt < 20; attempt += 1) {
    if (condition()) return;
    await act(async () => {
      await new Promise<void>((resolve) => setTimeout(resolve, 0));
    });
  }
  assert.fail(message);
}

function dispatchBlockedSaveShortcut(
  harness: FormHarness,
  target: Element,
): { requestSubmitCount: number; submitEventCount: number } {
  const form = harness.container.querySelector("form");
  assert.ok(form, "작성 폼이 필요합니다.");
  let requestSubmitCount = 0;
  let submitEventCount = 0;
  Object.defineProperty(form, "requestSubmit", {
    configurable: true,
    value: () => {
      requestSubmitCount += 1;
    },
  });
  form.addEventListener("submit", () => {
    submitEventCount += 1;
  });
  const shortcut = new harness.browserWindow.KeyboardEvent("keydown", {
    bubbles: true,
    cancelable: true,
    ctrlKey: true,
    key: "s",
  });

  act(() => target.dispatchEvent(shortcut as unknown as Event));

  assert.equal(shortcut.defaultPrevented, true);
  return { requestSubmitCount, submitEventCount };
}

function resetActionCalls(): void {
  actionCalls.post = 0;
  actionCalls.qnaInline = 0;
  actionCalls.qnaReply = 0;
  actionCalls.qnaThread = 0;
}

function assertNoPublicActionCalled(): void {
  assert.deepEqual(actionCalls, {
    post: 0,
    qnaInline: 0,
    qnaReply: 0,
    qnaThread: 0,
  });
}

class SaveErrorBoundary extends React.Component<{ children: React.ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() { return { failed: true }; }
  render() { return this.state.failed ? <p data-testid="save-error-boundary">편집 화면 오류</p> : this.props.children; }
}

for (const kind of ["new-post", "edit-post", "new-qna", "inline-qna", "qna-reply"] as const) {
  test(`${kind} 저장 예외 뒤 편집 화면·원문·요청 ID를 유지하고 같은 내용으로 재시도한다`, { concurrency: false }, async (context) => {
    const isEdit = kind === "edit-post";
    const isReply = kind === "qna-reply";
    const actorId = `retry-${kind}`;
    const resourceId = `resource-${kind}`;
    const snapshot = { title: "보존할 제목", body: "보존할 본문" };
    const base = { title: "서버 제목", contentHtml: "<p>서버 본문</p>" };
    const submitted: Record<string, FormDataEntryValue>[] = [];
    const action = async (_previous: object, data: FormData) => {
      submitted.push(Object.fromEntries(data));
      throw new Error("save response lost");
    };
    saveNewPost = action;
    savePostEdit = (_id, previous, data) => action(previous, data);
    saveQnaThread = action;
    saveQnaInline = action;
    saveQnaReply = (_id, previous, data) => action(previous, data);
    context.after(() => { saveNewPost = async () => ({}); savePostEdit = async () => ({}); saveQnaThread = async () => ({}); saveQnaInline = async () => ({}); saveQnaReply = async () => ({}); });
    const element = kind === "new-post"
      ? <NewPostForm actorId={actorId} isAdmin={false} defaultBoardType="GENERAL" defaultCategory="general" returnTo="/community" />
      : kind === "edit-post"
        ? <PostEditForm actorId={actorId} post={{ ...base, id: resourceId, version: 1 }} onCancel={() => undefined} onSaved={() => assert.fail("응답을 확인하지 않고 저장 성공을 알리면 안 됩니다.")} />
        : kind === "new-qna"
          ? <NewQnaForm actorId={actorId} returnTo="/dashboard/qna" />
          : kind === "inline-qna"
            ? <QnaSlideForm actorId={actorId} spaceLabel="내 스페이스" returnTo="/dashboard/qna" onClose={() => undefined} onSuccess={() => assert.fail("성공 미확인")} />
            : <ThreadDetailClient actorId={actorId} threadId={resourceId} title="질문" status="OPEN" version={1} isAdmin replies={[]} deletedAt={null} studentName="학생" createdAt={null} returnTo="/dashboard/qna" />;
    const harness = await renderForm(context, <SaveErrorBoundary>{element}</SaveErrorBoundary>);
    await writeCollabBody(harness, snapshot.body);
    if (!isReply) await typeIntoInput(harness, harness.container.querySelector<HTMLInputElement>('input[name="title"]')!, snapshot.title);
    const submit = () => submitControl(harness.container);
    await waitForCondition(() => !submit().disabled, "저장 버튼이 켜져야 합니다.");
    await act(async () => submit().click());
    assert.equal(harness.container.querySelector('[data-testid="save-error-boundary"]'), null, "저장 실패는 편집 subtree를 제거하면 안 됩니다.");
    assert.match(harness.container.querySelector('[role="alert"]')?.textContent ?? "", /저장 결과를 확인하지 못했습니다/u);
    if (!isReply) assert.equal(harness.container.querySelector<HTMLInputElement>('[name="title"]')?.value, snapshot.title);
    assert.equal(harness.container.querySelector<HTMLTextAreaElement>(BODY_FIELD)?.value, snapshot.body);
    assert.equal(submit().disabled, false);
    assert.equal(harness.container.querySelector("form")?.getAttribute("aria-busy"), "false");
    await act(async () => submit().click());
    assert.equal(submitted.length, 2);
    assert.ok(submitted[0]!.operationId, "요청 ID를 보낸다");
    // 게시물 수정은 기준 revision(CAS)이 중복 반영을 막으므로 시도마다 요청 ID를 새로 만든다. 나머지는 모두 같아야 한다.
    const comparable = (entry: Record<string, FormDataEntryValue>) => (isEdit ? { ...entry, operationId: "" } : entry);
    assert.deepEqual(comparable(submitted[1]!), comparable(submitted[0]!), "같은 내용으로 다시 보낸다");
  });
}

const noteTitleValue = (container: HTMLElement) => container.querySelector<HTMLTextAreaElement>("textarea[name=title]")?.value;

test("캘린더 빠른 입력 제목은 저장된 초안이 없으면 새 노트 작성 화면에 채워진다", { concurrency: false }, async (context) => {
  const fresh = await renderForm(context, <NoteFullForm action={async () => ({})} actorId="quick-title" studentId="quick-title" returnTo="/dashboard/student" defaultTitle="레슨 복습" defaultDate="2026-10-30" />);
  await act(async () => { await new Promise((resolve) => setTimeout(resolve, 20)); });
  assert.equal(noteTitleValue(fresh.container), "레슨 복습");
  assert.equal(fresh.container.querySelector<HTMLInputElement>("input[name=noteDate]")?.value, "2026-10-30");
});



const panelNoteRecord = (authorId: string) => ({
  id: "panel-note",
  studentId: "student-1",
  authorId,
  title: "패널 노트",
  contentHtml: "<p>처음 본문</p>",
  noteDate: new Date("2026-10-30T00:00:00.000Z"),
  createdAt: new Date("2026-10-20T00:00:00.000Z"),
  updatedAt: new Date("2026-10-20T00:00:00.000Z"),
  version: 3,
  deletedAt: null,
  authorName: "학생",
  authorRole: authorId.startsWith("admin") ? "admin" : "student",
  groupId: null,
  studentReadOnly: false,
  group: null,
  // 서버가 정한 접근. 이 패널의 보는 사람은 노트 주인 student-1이다. 2026-11-23 사용자 결정으로 개인 노트는
  // 작성자와 관계없이 그 학생이 쓴다(이전에는 Stann이 만든 노트면 "read"). 휴지통 이동·복원은 작성자만.
  access: "write" as const,
  canManageLifecycle: authorId === "student-1",
});
const panelNoteItem = {
  id: "panel-note",
  type: "NOTE" as const,
  title: "패널 노트",
  date: new Date("2026-10-30T00:00:00.000Z"),
  metadata: { preview: "처음 본문", authorId: "student-1", noteDate: new Date("2026-10-30T00:00:00.000Z") },
  space: { studentId: "student-1", label: "학생" },
  source: { kind: "PORTAL" as const, entity: "PRIVATE_NOTE" as const, label: "포탈" },
};

test("캘린더 패널에서 작성자는 노트를 바로 고치고 저장 결과가 캘린더 항목에 반영된다", { concurrency: false }, async (context) => {
  const saved: Array<{ noteId: string; baseRevision: FormDataEntryValue | null; contentHtml: FormDataEntryValue | null }> = [];
  const updates: Array<{ title: string; preview: unknown }> = [];
  const busy: boolean[] = [];
  loadPanelNote = async () => panelNoteRecord("student-1");
  savePanelNote = async (noteId, _previous, formData) => {
    saved.push({ noteId, baseRevision: formData.get("baseRevision"), contentHtml: formData.get("contentHtml") });
    return { success: true, note: { id: noteId, title: "패널 노트", contentHtml: "<p>패널에서 고친 본문</p>", noteDate: new Date("2026-10-30T00:00:00.000Z"), version: 4 } };
  };
  context.after(() => {
    loadPanelNote = async () => null;
    savePanelNote = async () => ({});
  });
  const harness = await renderForm(context, <UnifiedNoteDetail
    item={panelNoteItem}
    returnTo="/dashboard/student"
    viewer={{ actorId: "student-1", role: "student" }}
    onItemUpdated={(item) => updates.push({ title: item.title, preview: item.metadata.preview })}
    onBusyChange={(value) => busy.push(value)}
  />);
  await waitForCondition(
    () => (harness.container.querySelector('[name="title"]') as unknown as HTMLTextAreaElement | null)?.value === "패널 노트",
    "패널이 노트 편집기를 연다.",
  );
  await writeCollabBody(harness, "패널에서 고친 본문");
  await act(async () => { submitControl(harness.container).click(); });
  await waitForCondition(() => updates.length > 0, "저장 결과가 캘린더 항목으로 전달된다.");
  assert.equal(saved[0]?.noteId, "panel-note");
  assert.equal(saved[0]?.baseRevision, "3", "불러온 revision을 기준으로 저장한다");
  assert.equal(saved[0]?.contentHtml, "<p>패널에서 고친 본문</p>");
  assert.deepEqual(updates.at(-1), { title: "패널 노트", preview: "패널에서 고친 본문" });
  assert.ok(busy.includes(true), "저장하는 동안 패널을 닫지 못하게 알린다");
  assert.equal(busy.at(-1), false);
  assert.match(harness.container.textContent ?? "", /전체 화면으로 열기/u);
  assert.ok(recordedNoteViews.includes("panel-note"), "학생이 패널에서 노트를 열면 열람을 남긴다");
});

// 2026-11-23 사용자 결정: 이전에는 Stann이 만든 노트가 학생 패널에서 읽기 전용이었다. 이제 노트 주인 학생은 바로 고친다.
test("캘린더 패널에서 Stann이 만든 내 노트도 학생이 바로 고친다", { concurrency: false }, async (context) => {
  loadPanelNote = async () => panelNoteRecord("admin-1");
  context.after(() => { loadPanelNote = async () => null; });
  const harness = await renderForm(context, <UnifiedNoteDetail
    item={panelNoteItem}
    returnTo="/dashboard/student"
    viewer={{ actorId: "student-1", role: "student" }}
  />);
  await waitForCondition(
    () => (harness.container.querySelector('[name="title"]') as unknown as HTMLTextAreaElement | null)?.value === "패널 노트",
    "패널이 노트 편집기를 연다.",
  );
  assert.doesNotMatch(harness.container.textContent ?? "", /읽기 전용/u);
});

test("패널에서 고치던 노트를 탭으로 열면 저장을 확인한 뒤 탭이 편집기를 받고 패널은 저장본으로 바뀐다", { concurrency: false }, async (context) => {
  const { NoteMountBudget, NoteMountBudgetContext } = await import("@/components/app-shell/tabs/note-mount-budget");
  const { TabLocationContext } = await import("@/components/app-shell/tabs/tab-location");
  const { NoteResourceOwners } = await import("@/components/app-shell/panes/resource-owners");
  const { NoteEditorForm } = await import("@/components/notes/NoteEditorForm");
  loadPanelNote = async () => panelNoteRecord("student-1");
  const saving = Promise.withResolvers<void>();
  savePanelNote = async (noteId) => { await saving.promise; return { success: true, note: { id: noteId, title: "패널 노트", contentHtml: "<p>패널에서 고친 본문</p>", noteDate: null, version: 4 } }; };
  context.after(() => { loadPanelNote = async () => null; savePanelNote = async () => ({}); });
  const budget = new NoteMountBudget();
  const note = { id: "panel-note", title: "패널 노트", contentHtml: "<p>패널 본문</p>", noteDate: null, version: 3 };
  const location = (id: number, visible: boolean) => ({ tabId: `work-${id}` as const, href: "/dashboard/student", active: visible, visible, isCurrent: () => visible, rename: (title: string) => { if (id === 1) assert.fail(`캘린더 탭 이름이 바뀌었다: ${title}`); } });
  const screen = (opened: boolean, calendar = true) => <NoteMountBudgetContext.Provider value={budget}><NoteResourceOwners.Provider value={{ secondaryId: null, workNotes: new Set(opened ? ["panel-note"] : []) }}>
    <TabLocationContext.Provider value={location(1, calendar)}><div data-panel=""><UnifiedNoteDetail item={panelNoteItem} returnTo="/dashboard/student" viewer={{ actorId: "student-1", role: "student" }} /></div></TabLocationContext.Provider>
    {opened ? <TabLocationContext.Provider value={location(2, true)}><div data-tab=""><NoteEditorForm note={note} actorId="student-1" action={async () => ({})} /></div></TabLocationContext.Provider> : null}
  </NoteResourceOwners.Provider></NoteMountBudgetContext.Provider>;
  const harness = await renderForm(context, screen(false));
  const editor = (scope: string) => harness.container.querySelector(`[data-${scope}] [name="title"]`);
  await waitForCondition(() => Boolean(editor("panel")), "학생은 패널에서 바로 고친다");
  await writeCollabBody(harness, "패널에서 고친 본문");
  await act(async () => { submitControl(harness.container).click(); });
  await harness.rerender((screen(true)));
  assert.ok(editor("panel") && !editor("tab"), "저장이 끝나기 전에는 자리를 넘기지 않는다");
  await act(async () => { saving.resolve(); });
  await waitForCondition(() => Boolean(editor("tab")) || Boolean(harness.container.querySelector("[data-tab] button")), "탭이 결과를 보인다");
  const retry = [...harness.container.querySelectorAll<HTMLButtonElement>("[data-tab] button")].find((button) => button.textContent === "다시 열기");
  if (retry) await act(async () => retry.click());
  await waitForCondition(() => Boolean(editor("tab")) && !editor("panel"), "정식 탭이 편집기를 받는다");
  assert.match(harness.container.querySelector("[data-panel] [data-note-saved-preview]")?.textContent ?? "", /패널에서 고친 본문/u);
  await harness.rerender((screen(false)));
  await waitForCondition(() => Boolean(editor("panel")), "탭을 닫으면 패널에서 다시 고친다");
  await harness.rerender((screen(false, false)));
  await waitForCondition(() => !editor("panel"), "감춰진 패널은 자리를 내놓는다");
});

test("노트 저장 실패가 폼 밖으로 옮긴 포커스를 가로채지 않는다", { concurrency: false }, async (context) => {
  let rejectSave!: (reason: Error) => void;
  const action = () => new Promise<never>((_resolve, reject) => { rejectSave = reject; });
  const harness = await renderForm(context, <NoteFullForm action={action} group={{ id: "class", name: "수업", members: [] }} defaultLocation="group" actorId="note-focus" studentId="note-focus" returnTo="/dashboard/student/notes" />);
  await writeCollabBody(harness, "보존할 본문");
  const title = harness.container.querySelector<HTMLTextAreaElement>('textarea[name="title"]')!;
  await act(async () => typeInto(harness, title, "원문"));
  const submit = submitControl(harness.container);
  await act(async () => { submit.focus(); submit.click(); });
  await waitForCondition(() => typeof rejectSave === "function", "자동 저장이 시작돼야 합니다.");
  const location = harness.container.querySelector<HTMLInputElement>('input[name="note-location"][value="personal"]');
  assert.ok(location?.disabled, "첫 생성 응답 전에는 저장 위치를 바꿀 수 없다");
  const elsewhere = harness.browserWindow.document.createElement("button");
  elsewhere.textContent = "다른 작업";
  harness.browserWindow.document.body.append(elsewhere);
  await act(async () => { elsewhere.focus(); rejectSave(new Error("offline")); });
  await waitForCondition(() => Boolean(harness.container.querySelector('[role="alert"]')), "저장 실패 안내가 보여야 합니다.");
  assert.ok(harness.browserWindow.document.activeElement === elsewhere);
});


for (const moveFocusElsewhere of [false, true]) {
  test(`Q&A 복원 뒤 ${moveFocusElsewhere ? "사용자가 옮긴 포커스를 보존한다" : "현재 동작 버튼으로 포커스를 이어간다"}`, { concurrency: false }, async (context) => {
    const deletedAt = new Date().toISOString();
    const screen = (restored: boolean) => <ThreadDetailClient actorId="restore-focus" threadId="restore-focus-thread" title="복원 질문" status="OPEN" version={restored ? 2 : 1} isAdmin={false} replies={[]} deletedAt={restored ? null : deletedAt} studentName="학생" createdAt={null} returnTo="/dashboard/qna" />;
    const harness = await renderForm(context, screen(false));
    const restoreButton = [...harness.container.querySelectorAll<HTMLButtonElement>("button")].find((button) => button.textContent === "질문 복원")!;
    await act(async () => { restoreButton.focus(); restoreButton.click(); });
    // 실제 브라우저는 요청 중 disabled가 된 버튼에서 포커스를 해제한다.
    restoreButton.blur();
    const elsewhere = harness.browserWindow.document.createElement("button");
    elsewhere.textContent = "다른 작업";
    harness.browserWindow.document.body.append(elsewhere);
    if (moveFocusElsewhere) elsewhere.focus();
    await harness.rerender(screen(true));
    const currentButton = [...harness.container.querySelectorAll<HTMLButtonElement>("button")].find((button) => button.getAttribute("aria-label") === "휴지통으로 이동")!;
    assert.ok(harness.browserWindow.document.activeElement === (moveFocusElsewhere ? elsewhere : currentButton), "복원 결과가 현재 키보드 작업 위치를 잃거나 가로채면 안 됩니다.");
  });
}








test("종료된 Q&A의 답글 입력은 잠기고 저장 단축키와 등록이 아무 요청도 만들지 않는다", { concurrency: false }, async (context) => {
  resetActionCalls();
  const screen = (status: "OPEN" | "CLOSED") => (
    <ThreadDetailClient
      actorId="closed-thread-shortcut-actor"
      createdAt="2026-08-05T00:00:00.000Z"
      isAdmin={false}
      replies={[]}
      returnTo="/dashboard/qna"
      status={status}
      version={1}
      deletedAt={null}
      studentName="학생"
      threadId="closed-thread-shortcut"
      title="종료된 스레드"
    />
  );
  const harness = await renderForm(context, screen("OPEN"));
  await writeCollabBody(harness, "종료 전에 작성한 본문");
  await harness.rerender(screen("CLOSED"));
  const editor = harness.container.querySelector<HTMLTextAreaElement>(BODY_FIELD);
  assert.ok(editor, "종료된 스레드도 작성 중이던 글은 보인다");
  assert.match(editor.value, /종료 전에 작성한 본문/u);
  assert.equal(editor.disabled, true);
  const dispatchResult = dispatchBlockedSaveShortcut(harness, editor);
  assert.deepEqual(dispatchResult, { requestSubmitCount: 0, submitEventCount: 0 });
  assert.equal(harness.container.querySelector('button[type="submit"]'), null);
  assertNoPublicActionCalled();
});




function closedThreadScreen(isAdmin: boolean) {
  return (
    <ThreadDetailClient
      actorId={isAdmin ? "closed-reply-admin" : "closed-reply-student"}
      createdAt="2026-08-05T00:00:00.000Z"
      isAdmin={isAdmin}
      replies={[]}
      returnTo="/dashboard/qna"
      status="CLOSED"
      version={1}
      deletedAt={null}
      studentName="학생"
      threadId={isAdmin ? "closed-reply-admin-thread" : "closed-reply-student-thread"}
      title="종료된 질문"
    />
  );
}

test("종료된 Q&A에서 학생은 답변 칸 없이 종료 안내만 본다", { concurrency: false }, async (context) => {
  const { container } = await renderForm(context, closedThreadScreen(false));
  await act(async () => { await waitForRealTime(50); });
  assert.equal(container.querySelector("form"), null, "학생은 종료된 질문에 답변 칸이 없다.");
  assert.equal(container.textContent?.includes("종료된 스레드입니다."), true);
  assert.equal(container.querySelector('[role="note"]'), null);
});

test("종료된 Q&A에서 Stann은 답변 칸이 열려 있어 바로 등록한다", { concurrency: false }, async (context) => {
  let replyCalls = 0;
  saveQnaReply = async () => { replyCalls += 1; return { success: true }; };
  context.after(() => { saveQnaReply = async () => ({}); });
  const admin = await renderForm(context, closedThreadScreen(true));
  const { container } = admin;
  assert.equal(container.textContent?.includes("종료된 스레드입니다."), false, "Stann에게는 종료 안내 대신 답변 칸을 보인다.");
  const notes = [...container.querySelectorAll('[role="note"]')].map((note) => note.textContent);
  assert.ok(notes.length > 0 && notes.every((text) => text === '종료된 질문입니다. 답변을 등록하면 "답변 완료"로 다시 열립니다.'));
  assert.equal(container.textContent?.includes("미전송 초안"), false);
  await writeCollabBody(admin, "종료된 질문에 다는 답변");
  const editor = container.querySelector<HTMLTextAreaElement>(BODY_FIELD)!;
  assert.equal(editor.disabled, false, "Stann의 답변 칸은 잠기지 않는다.");
  await waitForCondition(() => !submitControl(container).disabled, "답변 등록 버튼이 켜져야 합니다.");
  await act(async () => submitControl(container).click());
  assert.equal(replyCalls, 1, "종료된 질문에도 Stann의 답변은 등록 요청을 보낸다.");
});

/** 실제 시간이 걸리는 자동 저장(1.5초 idle)을 기다린다. */
async function waitForRealTime(ms: number): Promise<void> {
  await act(async () => {
    await new Promise<void>((resolve) => setTimeout(resolve, ms));
  });
}

async function waitUntil(condition: () => boolean, timeoutMs: number, message: string): Promise<void> {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    if (condition()) return;
    await waitForRealTime(50);
  }
  assert.fail(message);
}

/** 제어 textarea(제목)·mock 편집기(onInput) 모두에 값을 넣고 변경 흐름을 일으킨다. */
function typeInto(harness: FormHarness, element: HTMLTextAreaElement, value: string): void {
  const setter = Object.getOwnPropertyDescriptor(harness.browserWindow.HTMLTextAreaElement.prototype, "value")?.set;
  assert.ok(setter);
  // keyup 경로는 초점이 있는 요소의 값 변화만 읽는다.
  element.focus();
  setter.call(element, value);
  element.dispatchEvent(new harness.browserWindow.Event("input", { bubbles: true, cancelable: true }) as unknown as Event);
  element.dispatchEvent(new harness.browserWindow.Event("change", { bubbles: true }) as unknown as Event);
  // react-dom이 DOM 전역보다 먼저 load되면 input 대신 keyup에서 값 변화를 읽는다.
  element.dispatchEvent(new harness.browserWindow.KeyboardEvent("keyup", { bubbles: true }) as unknown as Event);
}




/** 서버 초안 fixture: 실제 서버처럼 canonical payload hash를 쓴다(휘발 필드는 호출자가 미리 뺀다). */

/** React 제어 input에 값을 넣고 change 흐름을 일으킨다. */
async function typeIntoInput(harness: FormHarness, input: HTMLInputElement, value: string): Promise<void> {
  // 초안 hook의 비동기 서버 동기화가 끝나기 전에 입력하면 복원이 입력을 덮을 수 있어 먼저 한 바퀴 기다린다.
  for (let tick = 0; tick < 3; tick += 1) {
    await act(async () => { await new Promise<void>((resolve) => setTimeout(resolve, 0)); });
  }
  const setter = Object.getOwnPropertyDescriptor(harness.browserWindow.HTMLInputElement.prototype, "value")?.set;
  assert.ok(setter);
  await act(async () => {
    input.focus();
    setter.call(input, value);
    input.dispatchEvent(new harness.browserWindow.Event("input", { bubbles: true }) as unknown as Event);
    input.dispatchEvent(new harness.browserWindow.Event("change", { bubbles: true }) as unknown as Event);
    // react-dom이 DOM 전역보다 먼저 load되면 input 대신 keyup에서 값 변화를 읽는다.
    input.dispatchEvent(new harness.browserWindow.KeyboardEvent("keyup", { bubbles: true }) as unknown as Event);
  });
}

function findRadio(container: ParentNode, label: string): HTMLButtonElement {
  const radio = [...container.querySelectorAll<HTMLButtonElement>('[role="radio"]')].find((candidate) => candidate.textContent === label);
  assert.ok(radio, `선택지: ${label}`);
  return radio;
}

const MIXSET_LINK_LABEL = "링크 (YouTube·SoundCloud)";
const MIXSET_LINK_SELECTOR = 'input[name="mixsetLinkUrl"]';

/** 믹스셋 작성 폼을 사용자가 쓰듯 채운다(제목·본문). 공동 작성본 room이 준비된 뒤에만 입력이 남는다. */
async function fillFeedbackPost(harness: FormHarness, title: string | null, body = "믹스셋 소개"): Promise<void> {
  await writeCollabBody(harness, body);
  if (title) await typeIntoInput(harness, harness.container.querySelector<HTMLInputElement>('input[name="title"]')!, title);
}

test("새 믹스셋은 업로드 파일을 보관한 채 링크 방식으로 바꾸고, 형식 오류를 알린 뒤 고른 방식의 값만 보낸다", { concurrency: false }, async (context) => {
  resetActionCalls();
  abandonedUploads.length = 0;
  const requests: Record<string, FormDataEntryValue>[] = [];
  saveNewPost = async (_previous, data) => {
    requests.push(Object.fromEntries(data));
    return { error: "테스트에서 등록하지 않습니다." };
  };
  context.after(() => { saveNewPost = async () => ({}); });
  const actorId = "mixset-mode-switch-actor";
  const harness = await renderForm(
    context,
    <NewPostForm actorId={actorId} defaultBoardType="FEEDBACK" defaultCategory="feedback" isAdmin={false} returnTo="/community" />,
  );
  const { container } = harness;
  await fillFeedbackPost(harness, `${actorId} 믹스셋`);
  assert.equal(findRadio(container, "오디오 파일").getAttribute("aria-checked"), "true", "믹스셋은 오디오 방식으로 시작한다.");
  assert.equal(container.querySelector(MIXSET_LINK_SELECTOR), null);

  await act(async () => container.querySelector<HTMLButtonElement>('[data-testid="upload-complete"]')!.click());
  assert.match(container.textContent ?? "", /업로드 완료/u);

  await act(async () => findRadio(container, MIXSET_LINK_LABEL).click());
  const linkInput = container.querySelector<HTMLInputElement>(MIXSET_LINK_SELECTOR);
  assert.ok(linkInput, "링크 방식에서는 링크 칸을 보인다.");
  assert.equal(linkInput.required, true);
  assert.equal(container.querySelector('input[name="mediaObjectId"]'), null, "링크 방식에서는 업로드 식별자를 보내지 않는다.");
  assert.equal(container.querySelector('input[name="mediaUrl"]'), null);
  assert.equal(container.querySelector("form")?.noValidate, true);
  assert.match(container.textContent ?? "", /업로드한 오디오 파일은 보관 중입니다/u);

  await typeIntoInput(harness, linkInput, "https://vimeo.com/123");
  await act(async () => submitControl(container).click());
  assert.equal(requests.length, 0, "형식이 틀린 링크는 보내지 않는다.");
  const alert = container.querySelector<HTMLElement>('[role="alert"]');
  assert.equal(alert?.textContent, "YouTube 영상 또는 SoundCloud 트랙·세트 링크만 올릴 수 있습니다.");
  assert.equal(linkInput.getAttribute("aria-invalid"), "true");
  assert.ok(linkInput.getAttribute("aria-describedby")?.split(" ").includes(alert!.id), "오류 문구를 링크 칸 설명에 연결한다.");
  assert.equal(harness.browserWindow.document.activeElement, linkInput, "오류가 난 링크 칸으로 초점을 옮긴다.");

  await typeIntoInput(harness, linkInput, "https://soundcloud.com/stann/sets/lesson-mix");
  assert.equal(container.querySelector('[role="alert"]'), null, "고치기 시작하면 오류를 지운다.");
  await act(async () => { await waitForRealTime(50); });

  await act(async () => submitControl(container).click());
  assert.equal(requests.length, 1);
  assert.equal(requests[0]!.mixsetLinkUrl, "https://soundcloud.com/stann/sets/lesson-mix");
  assert.equal("mediaObjectId" in requests[0]!, false);
  assert.equal("mediaUrl" in requests[0]!, false, "링크를 legacy mediaUrl 칸으로 보내지 않는다.");

  await act(async () => findRadio(container, "오디오 파일").click());
  assert.match(container.textContent ?? "", /업로드 완료/u, "오디오로 돌아오면 업로드한 파일이 그대로 있다.");
  assert.equal(container.querySelector(MIXSET_LINK_SELECTOR), null);
  assert.equal(container.querySelector<HTMLInputElement>('input[name="mediaObjectId"]')?.value, MOCK_UPLOADED_MEDIA_ID);
  assert.equal(container.querySelector("form")?.noValidate, false);
  await act(async () => submitControl(container).click());
  assert.equal(requests.length, 2);
  assert.equal(requests[1]!.mediaObjectId, MOCK_UPLOADED_MEDIA_ID);
  assert.equal("mixsetLinkUrl" in requests[1]!, false, "오디오 방식에서는 링크를 보내지 않는다.");
  assert.deepEqual(abandonedUploads, [], "방식 전환만으로 업로드 파일을 버리지 않는다.");
});

test("새 믹스셋을 링크 방식으로 게시하면 보관만 하던 업로드 파일은 게시 뒤 정리한다", { concurrency: false }, async (context) => {
  resetActionCalls();
  abandonedUploads.length = 0;
  const requests: Record<string, FormDataEntryValue>[] = [];
  saveNewPost = async (_previous, data) => {
    requests.push(Object.fromEntries(data));
    return { postId: "mixset-link-post" };
  };
  context.after(() => { saveNewPost = async () => ({}); });
  const actorId = "mixset-link-publish-actor";
  const harness = await renderForm(
    context,
    <NewPostForm actorId={actorId} defaultBoardType="FEEDBACK" defaultCategory="feedback" isAdmin={false} returnTo="/community" />,
  );
  const { container } = harness;
  await fillFeedbackPost(harness, `${actorId} 믹스셋`);
  await act(async () => container.querySelector<HTMLButtonElement>('[data-testid="upload-complete"]')!.click());
  await act(async () => findRadio(container, MIXSET_LINK_LABEL).click());
  await typeIntoInput(harness, container.querySelector<HTMLInputElement>(MIXSET_LINK_SELECTOR)!, "https://youtu.be/aqz-KE-bpKQ");
  assert.equal(findRadio(container, "믹스셋").getAttribute("aria-checked"), "true");

  await waitForCondition(() => !submitControl(container).disabled, "게시 버튼이 켜져야 합니다.");
  await act(async () => submitControl(container).click());
  await waitForCondition(() => abandonedUploads.length > 0, "링크로 게시하면 붙지 않은 업로드를 정리한다.");
  assert.equal(requests.length, 1);
  assert.equal(requests[0]!.mixsetLinkUrl, "https://youtu.be/aqz-KE-bpKQ");
  assert.equal(requests[0]!.boardType, "FEEDBACK");
  assert.equal("mediaObjectId" in requests[0]!, false);
  assert.deepEqual(abandonedUploads, [MOCK_UPLOADED_MEDIA_ID]);
});

test("새 게시물에서 믹스셋이 아닌 게시판으로 바꾸면 링크 칸과 링크 값을 함께 비운다", { concurrency: false }, async (context) => {
  resetActionCalls();
  const actorId = "mixset-board-switch-actor";
  const harness = await renderForm(
    context,
    <NewPostForm actorId={actorId} defaultBoardType="FEEDBACK" defaultCategory="feedback" isAdmin={false} returnTo="/community" />,
  );
  const { container } = harness;
  await fillFeedbackPost(harness, null);
  await act(async () => findRadio(container, MIXSET_LINK_LABEL).click());
  await typeIntoInput(harness, container.querySelector<HTMLInputElement>(MIXSET_LINK_SELECTOR)!, "https://youtu.be/aqz-KE-bpKQ");
  assert.ok(container.querySelector(MIXSET_LINK_SELECTOR));
  await act(async () => findRadio(container, "자유").click());
  assert.equal(container.querySelector(MIXSET_LINK_SELECTOR), null);
  assert.equal(container.querySelector('[role="radiogroup"] [role="radio"][aria-checked="true"]')?.textContent, "자유");
  await act(async () => findRadio(container, "믹스셋").click());
  assert.equal(findRadio(container, "오디오 파일").getAttribute("aria-checked"), "true");
  assert.equal(container.querySelector(MIXSET_LINK_SELECTOR), null);
});

test("게시물 수정 form은 mixsetLinkUrl prop이 없으면 링크 칸 없이 예전처럼 저장한다", { concurrency: false }, async (context) => {
  const post = { id: "post-plain", title: "일반 게시물", contentHtml: "<p>일반 본문</p>", version: 1 };
  const requests: Record<string, FormDataEntryValue>[] = [];
  savePostEdit = async (_id, _previous, data) => {
    requests.push(Object.fromEntries(data));
    return { success: true, post: { ...post, version: 2 } };
  };
  context.after(() => { savePostEdit = async () => ({}); });
  const harness = await renderForm(context, <PostEditForm actorId="post-plain-actor" post={post} mixsetLinkUrl={null} onCancel={() => undefined} onSaved={() => undefined} />);
  await waitUntil(() => Boolean(harness.container.querySelector(BODY_FIELD)) && !(submitControl(harness.container) as HTMLButtonElement).disabled, 3000, "수정 작업본이 열리고 저장할 수 있어야 합니다.");
  assert.equal(harness.container.querySelector(MIXSET_LINK_SELECTOR), null);
  assert.equal(harness.container.querySelector("form")?.noValidate, false);
  await act(async () => submitControl(harness.container).click());
  assert.equal(requests.length, 1);
  assert.equal("mixsetLinkUrl" in requests[0]!, false, "링크 칸이 없으면 매체를 바꾸지 않도록 칸을 보내지 않는다.");
});

test("게시물 수정 취소는 함께 쓰는 작업본을 되돌리지 않고 화면만 닫는다", { concurrency: false }, async (context) => {
  const post = { id: "post-cancel-close-only", title: "처음 제목", contentHtml: "<p>처음 본문</p>", version: 1 };
  let cancelled = 0;
  const harness = await renderForm(context, <PostEditForm actorId="post-cancel-actor" post={post} mixsetLinkUrl={null} onCancel={() => { cancelled += 1; }} onSaved={() => undefined} />);
  const { container } = harness;
  await waitUntil(() => Boolean(container.querySelector(BODY_FIELD)) && !container.querySelector<HTMLTextAreaElement>(BODY_FIELD)?.disabled, 3000, "수정 작업본이 열려야 합니다.");
  // 작업본은 다른 기기·다른 편집자와 함께 쓴다. 이 화면에서 넣었든 다른 화면에서 넣었든 같은 문서에 있다.
  typeInto(harness, container.querySelector<HTMLTextAreaElement>(BODY_FIELD)!, "다른 기기에서 넣은 문장");
  await act(async () => { await waitForRealTime(50); });

  const cancelButton = [...container.querySelectorAll<HTMLButtonElement>('button[type="button"]')].find((button) => button.textContent?.trim() === "취소");
  assert.ok(cancelButton, "취소 버튼이 있어야 합니다.");
  await act(async () => cancelButton.click());
  await act(async () => { await waitForRealTime(50); });

  assert.equal(cancelled, 1, "취소는 화면을 닫는다.");
  assert.equal(container.querySelector<HTMLTextAreaElement>(BODY_FIELD)?.value, "다른 기기에서 넣은 문장", "작업본 내용은 그대로 남는다.");
});

const REVERT_LABEL = "게시된 글로 되돌리기";
function buttonsByText(container: Element, text: string): HTMLButtonElement[] {
  return [...container.querySelectorAll<HTMLButtonElement>("button")].filter((button) => button.textContent?.trim() === text);
}

/** 되돌리기 테스트 공통: 수정 화면을 열고 작업본 본문을 바꾼 뒤 "게시된 글로 되돌리기" 확인을 연다. */
async function editPostThenOpenRevert(context: Parameters<typeof renderForm>[0], post: { id: string; title: string; contentHtml: string; version: number }) {
  let cancelled = 0;
  const harness = await renderForm(context, <PostEditForm actorId={`${post.id}-actor`} post={post} mixsetLinkUrl={null} onCancel={() => { cancelled += 1; }} onSaved={() => undefined} />);
  const { container } = harness;
  await waitUntil(() => Boolean(container.querySelector(BODY_FIELD)) && !container.querySelector<HTMLTextAreaElement>(BODY_FIELD)?.disabled, 3000, "수정 작업본이 열려야 합니다.");
  await act(async () => { await waitForRealTime(300); });
  assert.equal(buttonsByText(container, REVERT_LABEL).length, 0, "게시본과 같으면 되돌리기 버튼이 없다.");
  typeInto(harness, container.querySelector<HTMLTextAreaElement>(BODY_FIELD)!, "게시하지 않은 수정");
  await waitUntil(() => buttonsByText(container, REVERT_LABEL).length === 1, 3000, "게시한 뒤에 고친 내용이 있으면 되돌리기 버튼이 보여야 합니다.");
  await act(async () => buttonsByText(container, REVERT_LABEL)[0]!.click());
  return {
    harness,
    container,
    body: () => container.querySelector<HTMLTextAreaElement>(BODY_FIELD)?.value,
    title: () => container.querySelector<HTMLInputElement>('[name="title"]')?.value,
    cancelled: () => cancelled,
  };
}

test("게시된 글로 되돌리기는 확인을 거쳐 작업본을 최신 게시본으로 맞추고 수정 화면에 머문다", { concurrency: false }, async (context) => {
  const post = { id: "post-revert-latest", title: "처음 제목", contentHtml: "<p>처음 본문</p>", version: 1 };
  // 이 화면을 연 뒤 다른 기기가 v2를 게시했다. 옛 v1으로 되돌리면 다음 저장이 v2를 덮는다.
  let seedReads = 0;
  loadPostSeed = (async () => {
    seedReads += 1;
    return { ...post, title: "다른 기기가 게시한 제목", contentHtml: "<p>다른 기기가 게시한 본문</p>", version: 2, lifecycle: 0 };
  }) as unknown as typeof loadPostSeed;
  context.after(() => { loadPostSeed = POST_SEED_NOT_READY; });

  const view = await editPostThenOpenRevert(context, post);
  const { container } = view;
  const panel = container.querySelector<HTMLElement>('[role="group"]');
  assert.ok(panel, "확인 영역이 열려야 합니다.");
  assert.equal(panel.textContent?.includes("함께 고치던 사람이 넣은 내용도 사라지며 되살릴 수 없습니다."), true);
  const panelCancel = [...panel.querySelectorAll<HTMLButtonElement>("button")].find((button) => button.textContent?.trim() === "취소");
  assert.equal(view.harness.browserWindow.document.activeElement, panelCancel, "확인이 열리면 취소에 초점을 둔다.");
  const footerCancel = buttonsByText(container, "취소").find((button) => !panel.contains(button));
  assert.equal(footerCancel?.disabled, true, "확인이 열린 동안 아래 취소는 잠근다.");
  assert.equal((submitControl(container) as HTMLButtonElement).disabled, true, "확인이 열린 동안 저장은 잠근다.");

  // 확인에서 취소하면 아무것도 바뀌지 않는다.
  await act(async () => panelCancel!.click());
  assert.equal(container.querySelector('[role="group"]'), null);
  assert.equal(seedReads, 0, "확인 전에는 게시본을 읽지 않는다.");
  assert.equal(view.body(), "게시하지 않은 수정");

  await act(async () => buttonsByText(container, REVERT_LABEL)[0]!.click());
  const confirmButton = buttonsByText(container.querySelector<HTMLElement>('[role="group"]')!, REVERT_LABEL)[0];
  assert.ok(confirmButton);
  await act(async () => confirmButton.click());
  await waitUntil(() => view.body() === "다른 기기가 게시한 본문", 3000, "작업본 본문이 최신 게시본이 되어야 합니다.");
  assert.equal(view.title(), "다른 기기가 게시한 제목", "작업본 제목도 최신 게시본을 따른다.");
  await waitUntil(() => buttonsByText(container, REVERT_LABEL).length === 0, 3000, "되돌린 뒤에는 버튼과 확인 영역이 사라져야 합니다.");
  assert.equal(view.cancelled(), 0, "되돌린 뒤에도 수정 화면에 머문다.");
  assert.equal(view.harness.browserWindow.document.activeElement, container.querySelector('[name="title"]'), "사라진 버튼 대신 제목으로 초점을 옮긴다.");
});

test("게시된 글로 되돌리기는 최신 게시본을 읽지 못하면 작업본을 그대로 두고 알린다", { concurrency: false }, async (context) => {
  const post = { id: "post-revert-offline", title: "처음 제목", contentHtml: "<p>처음 본문</p>", version: 1 };
  loadPostSeed = async () => { throw new Error("offline"); };
  context.after(() => { loadPostSeed = POST_SEED_NOT_READY; });

  const view = await editPostThenOpenRevert(context, post);
  const { container } = view;
  await act(async () => buttonsByText(container.querySelector<HTMLElement>('[role="group"]')!, REVERT_LABEL)[0]!.click());
  await waitUntil(() => container.querySelector('[role="group"]') === null, 3000, "확인 영역이 닫혀야 합니다.");

  assert.equal(view.body(), "게시하지 않은 수정", "옛 게시본으로 되돌리지 않고 작업본을 남긴다.");
  assert.equal(container.textContent?.includes("게시된 글을 읽지 못해 되돌리지 않았습니다."), true);
  assert.equal(buttonsByText(container, REVERT_LABEL).length, 1, "다시 시도할 수 있게 버튼이 남는다.");
});

test("게시물 수정 form은 링크 게시물에 링크 칸을 두고 검증·제출에 포함한다", { concurrency: false }, async (context) => {
  const post = { id: "post-mixset-link", title: "링크 믹스셋", contentHtml: "<p>링크 본문</p>", version: 1 };
  const requests: Record<string, FormDataEntryValue>[] = [];
  savePostEdit = async (_id, _previous, data) => {
    requests.push(Object.fromEntries(data));
    return { success: true, post: { ...post, title: String(data.get("title")), contentHtml: String(data.get("contentHtml")), version: 2, mediaUrl: String(data.get("mixsetLinkUrl") ?? "") } };
  };
  context.after(() => { savePostEdit = async () => ({}); });

  const actorId = "post-mixset-link-actor";
  const harness = await renderForm(
    context,
    <PostEditForm actorId={actorId} post={post} mixsetLinkUrl="https://www.youtube.com/watch?v=aqz-KE-bpKQ" onCancel={() => undefined} onSaved={() => undefined} />,
  );
  const { container } = harness;
  await waitUntil(() => Boolean(container.querySelector(MIXSET_LINK_SELECTOR)) && !container.querySelector<HTMLTextAreaElement>(BODY_FIELD)?.disabled, 3000, "수정 작업본이 열려야 합니다.");
  const linkInput = container.querySelector<HTMLInputElement>(MIXSET_LINK_SELECTOR);
  assert.ok(linkInput);
  assert.equal(linkInput.value, "https://www.youtube.com/watch?v=aqz-KE-bpKQ", "게시본의 링크로 작업본을 연다.");
  assert.equal(linkInput.required, true);
  assert.equal(container.querySelector(`label[for="${linkInput.id}"]`)?.textContent?.includes("믹스셋 링크"), true);
  assert.equal(container.querySelector("form")?.noValidate, true);

  await typeIntoInput(harness, linkInput, "");
  await act(async () => submitControl(container).click());
  assert.equal(requests.length, 0, "빈 링크는 저장하지 않는다.");
  const alert = container.querySelector<HTMLElement>('[role="alert"]');
  assert.equal(alert?.textContent, "믹스셋 링크를 입력해 주세요.");
  assert.ok(linkInput.getAttribute("aria-describedby")?.split(" ").includes(alert!.id));
  assert.equal(harness.browserWindow.document.activeElement, linkInput);

  await typeIntoInput(harness, linkInput, "https://soundcloud.com/stann/new-track");
  await act(async () => { await waitForRealTime(50); });
  await act(async () => submitControl(container).click());
  assert.equal(requests.length, 1);
  assert.equal(requests[0]!.mixsetLinkUrl, "https://soundcloud.com/stann/new-track");
  assert.equal(requests[0]!.title, post.title);
});

async function renderLinkTitleEdit(context: TestContext, post: React.ComponentProps<typeof PostEditForm>["post"], save: typeof savePostEdit) {
  savePostEdit = save;
  context.after(() => { savePostEdit = async () => ({}); });
  return renderForm(context, <PostEditForm actorId={`${post.id}-actor`} post={post} mixsetLinkUrl="https://youtu.be/aqz-KE-bpKQ"
    onCancel={() => undefined} onSaved={() => undefined} />);
}

test("링크 게시물 수정에서 제목을 비우고 Cmd/Ctrl+S로 저장하면 버튼 저장처럼 빈 제목을 알린다", { concurrency: false }, async (context) => {
  const post = { id: "post-mixset-link-empty-title", title: "링크 믹스셋", contentHtml: "<p>링크 본문</p>", version: 1 };
  const requests: Record<string, FormDataEntryValue>[] = [];
  const harness = await renderLinkTitleEdit(context, post, async (_id, _previous, data) => {
    requests.push(Object.fromEntries(data));
    return { success: true, post: { ...post, title: String(data.get("title")), version: 2, mediaUrl: String(data.get("mixsetLinkUrl") ?? "") } };
  });
  const { container } = harness;
  assert.equal(container.querySelector("form")?.noValidate, true, "링크 칸이 있으면 브라우저 필수 안내가 뜨지 않는다.");
  const titleInput = container.querySelector<HTMLInputElement>('input[name="title"]');
  assert.ok(titleInput);
  await typeIntoInput(harness, titleInput, "   ");
  const shortcut = new harness.browserWindow.KeyboardEvent("keydown", { bubbles: true, cancelable: true, ctrlKey: true, key: "s" });
  await act(async () => { titleInput.dispatchEvent(shortcut as unknown as Event); });
  assert.equal(shortcut.defaultPrevented, true);
  assert.equal(requests.length, 0, "빈 제목은 저장하지 않는다.");
  const alert = container.querySelector<HTMLElement>('[role="alert"]');
  assert.equal(alert?.textContent, "제목을 입력해 주세요.");
  assert.equal(titleInput.getAttribute("aria-invalid"), "true");
  assert.equal(titleInput.getAttribute("aria-describedby"), alert!.id);
  assert.equal(harness.browserWindow.document.activeElement, titleInput, "빈 제목 칸으로 초점을 옮긴다.");

  await typeIntoInput(harness, titleInput, "고친 제목");
  assert.equal(container.querySelector('[role="alert"]'), null, "제목을 쓰기 시작하면 안내를 지운다.");
  assert.equal(titleInput.getAttribute("aria-invalid"), null);
});

test("새 믹스셋 링크 방식에서 제목 없이 키보드로 제출하면 빈 제목을 알리고 게시하지 않는다", { concurrency: false }, async (context) => {
  resetActionCalls();
  const requests: Record<string, FormDataEntryValue>[] = [];
  saveNewPost = async (_previous, data) => {
    requests.push(Object.fromEntries(data));
    return { error: "테스트에서 등록하지 않습니다." };
  };
  context.after(() => { saveNewPost = async () => ({}); });
  const actorId = "mixset-link-empty-title-actor";
  const harness = await renderForm(
    context,
    <NewPostForm actorId={actorId} defaultBoardType="FEEDBACK" defaultCategory="feedback" isAdmin={false} returnTo="/community" />,
  );
  const { container } = harness;
  await fillFeedbackPost(harness, null);
  await act(async () => findRadio(container, MIXSET_LINK_LABEL).click());
  await typeIntoInput(harness, container.querySelector<HTMLInputElement>(MIXSET_LINK_SELECTOR)!, "https://youtu.be/aqz-KE-bpKQ");
  const form = container.querySelector("form");
  assert.equal(form?.noValidate, true);
  const titleInput = container.querySelector<HTMLInputElement>('input[name="title"]');
  assert.ok(titleInput);
  assert.equal(titleInput.value, "");
  // 버튼은 빈 제목에서 잠겨 브라우저가 암묵 제출을 하지 않는다. 링크 칸의 실제 Enter가 form에서 안내로 이어져야 한다.
  const linkInput = container.querySelector<HTMLInputElement>(MIXSET_LINK_SELECTOR);
  assert.ok(linkInput);
  const enter = new harness.browserWindow.KeyboardEvent("keydown", { key: "Enter", bubbles: true, cancelable: true });
  await act(async () => { linkInput.dispatchEvent(enter as unknown as Event); });
  assert.equal(enter.defaultPrevented, true);
  assert.equal(requests.length, 0, "빈 제목은 게시하지 않는다.");
  const alert = container.querySelector<HTMLElement>('[role="alert"]');
  assert.equal(alert?.textContent, "제목을 입력해 주세요.");
  assert.equal(titleInput.getAttribute("aria-invalid"), "true");
  assert.equal(titleInput.getAttribute("aria-describedby"), alert!.id);
  assert.equal(harness.browserWindow.document.activeElement, titleInput);

  await typeIntoInput(harness, titleInput, "금요일 믹스셋");
  assert.equal(container.querySelector('[role="alert"]'), null);
  await waitForCondition(() => !submitControl(container).disabled, "제목을 쓰면 게시 버튼이 켜져야 합니다.");
  await act(async () => submitControl(container).click());
  assert.equal(requests.length, 1);
  assert.equal(requests[0]!.title, "금요일 믹스셋");
});

test("링크 게시물 수정에서 제목을 비우고 링크 칸에서 Enter를 누르면 빈 제목을 알리고 저장하지 않는다", { concurrency: false }, async (context) => {
  const post = { id: "post-mixset-link-enter", title: "기준 제목", contentHtml: "<p>기준 본문</p>", version: 1 };
  const requests: Record<string, FormDataEntryValue>[] = [];
  const harness = await renderLinkTitleEdit(context, post, async (_id, _previous, data) => {
    requests.push(Object.fromEntries(data));
    return {};
  });
  const { container } = harness;
  const titleInput = container.querySelector<HTMLInputElement>('input[name="title"]');
  assert.ok(titleInput);
  await typeIntoInput(harness, titleInput, "");
  const linkInput = container.querySelector<HTMLInputElement>(MIXSET_LINK_SELECTOR);
  assert.ok(linkInput);
  const enter = new harness.browserWindow.KeyboardEvent("keydown", { key: "Enter", bubbles: true, cancelable: true });
  await act(async () => { linkInput.dispatchEvent(enter as unknown as Event); });
  assert.equal(enter.defaultPrevented, true);
  assert.equal(requests.length, 0);
  assert.equal(container.querySelector('[role="alert"]')?.textContent, "제목을 입력해 주세요.");
  assert.equal(harness.browserWindow.document.activeElement, titleInput);

  // 제목이 있으면 Enter를 가로채지 않는다(기존 암묵 제출 그대로).
  await typeIntoInput(harness, titleInput, "새 제목");
  const enterWithTitle = new harness.browserWindow.KeyboardEvent("keydown", { key: "Enter", bubbles: true, cancelable: true });
  await act(async () => { linkInput.dispatchEvent(enterWithTitle as unknown as Event); });
  assert.equal(enterWithTitle.defaultPrevented, false);
});

test("답글 고치기 성공 응답은 그사이 다른 기기에서 더 쓴 본문을 보존한다", { concurrency: false }, async (context) => {
  const { QnaReplyEditForm } = await import("@/components/qna/QnaReplyEditForm");
  const previous = editReply;
  context.after(() => { editReply = previous; });
  editReply = async (_, { contentHtml }) => {
    setCollabFragmentText(activeEditDoc!, "첫 문장과 둘째 문장");
    return { ok: true, contentHtml, editedAt: new Date() };
  };
  const harness = await renderForm(context, <QnaReplyEditForm actorId="edit-author" label="내 질문"
    reply={{ id: "edit-reply", contentHtml: "<p>처음</p>" }} onClose={() => undefined} />);
  await writeCollabBody(harness, "첫 문장");
  await act(async () => submitControl(harness.container).click());
  assert.equal(collabFragmentText(activeEditDoc!), "첫 문장과 둘째 문장");
  assert.match(String(activeEditDoc!.getMap("meta").get("baseHtml")), /첫 문장/u);
});

test("다른 기기가 먼저 게시한 새 문장을 오래된 제출본으로 자동 덮어쓰지 않는다", { concurrency: false }, async (context) => {
  const post = { id: "post-race", title: "제목", contentHtml: "<p>기준</p>", version: 1 };
  const requests: string[] = [];
  savePostEdit = async (_, __, data) => {
    requests.push(String(data.get("contentHtml")));
    setCollabFragmentText(activeEditDoc!, "두 문장");
    return { conflictKind: "VERSION_CONFLICT", conflictPost: { ...post, contentHtml: "<p>두 문장</p>", version: 2 } };
  };
  context.after(() => { savePostEdit = async () => ({}); });
  const harness = await renderForm(context, <PostEditForm actorId="post-race-actor" post={post}
    onCancel={() => undefined} onSaved={() => assert.fail("충돌")} />);
  await writeCollabBody(harness, "한 문장");
  await act(async () => submitControl(harness.container).click());
  assert.equal(requests.length, 1);
  assert.equal(collabFragmentText(activeEditDoc!), "두 문장");
});

test("링크 게시물의 게시본이 바뀌면 확인한 뒤 선택창 없이 최신 version 기준으로 내 링크를 한 번 더 저장한다", { concurrency: false }, async (context) => {
  const post = { id: "post-mixset-link-conflict", title: "기준 제목", contentHtml: "<p>기준 본문</p>", version: 1 };
  const latest = { ...post, title: "다른 화면 제목", contentHtml: "<p>다른 화면 본문</p>", version: 2, mediaUrl: "https://soundcloud.com/stann/latest-set" };
  const requests: Record<string, FormDataEntryValue>[] = [];
  let saved = 0;
  savePostEdit = async (_id, _previous, data) => {
    requests.push(Object.fromEntries(data));
    return requests.length === 1
      ? { error: "다른 화면에서 먼저 변경되었습니다.", conflictKind: "VERSION_CONFLICT", currentRevision: 2, conflictPost: latest }
      : { success: true, post: { ...latest, version: 3 } };
  };
  context.after(() => { savePostEdit = async () => ({}); });
  const harness = await renderForm(
    context,
    <PostEditForm actorId="post-mixset-link-conflict-actor" post={post} mixsetLinkUrl="https://youtu.be/aqz-KE-bpKQ" onCancel={() => undefined} onSaved={() => { saved += 1; }} />,
  );
  const { container } = harness;
  await waitUntil(() => Boolean(container.querySelector(MIXSET_LINK_SELECTOR)) && !container.querySelector<HTMLTextAreaElement>(BODY_FIELD)?.disabled, 3000, "수정 작업본이 열려야 합니다.");
  await typeIntoInput(harness, container.querySelector<HTMLInputElement>(MIXSET_LINK_SELECTOR)!, "https://soundcloud.com/stann/my-set");
  await waitForCondition(() => !submitControl(container).disabled, "저장 버튼이 켜져야 합니다.");
  await act(async () => submitControl(container).click());
  assert.equal(requests.length, 1, "작업본을 확인할 때까지 충돌한 요청을 자동으로 다시 보내지 않는다.");
  assert.match(container.textContent ?? "", /작업본을 확인/u);
  await act(async () => submitControl(container).click());
  await waitForCondition(() => saved === 1, "충돌 뒤 한 번 더 저장해 끝낸다.");
  assert.equal(requests.length, 2);
  assert.equal(requests[0]!.baseRevision, "1");
  assert.equal(requests[1]!.baseRevision, "2", "서버 최신 version을 기준으로 다시 저장한다.");
  assert.equal(requests[1]!.mixsetLinkUrl, "https://soundcloud.com/stann/my-set", "내 링크를 그대로 보낸다.");
  assert.doesNotMatch(container.textContent ?? "", /서버 최신본 사용|현재 초안으로 계속|더 최신 서버|계정 초안/u);

  // 편집 대상이 그대로인 변경은 기존 자동 재시도를 유지한다.
  savePostEdit = async (_id, _previous, data) => {
    requests.push(Object.fromEntries(data));
    return requests.length === 3
      ? { conflictKind: "VERSION_CONFLICT", conflictPost: { ...latest, version: 4, mediaUrl: "https://soundcloud.com/stann/my-set" } }
      : { success: true, post: { ...latest, version: 5 } };
  };
  await act(async () => submitControl(container).click());
  await waitForCondition(() => saved === 2, "게시 대상이 같을 때는 자동으로 한 번 더 저장한다.");
  assert.deepEqual(requests.slice(2).map((data) => data.baseRevision), ["3", "4"]);
});

test("비공개 메모의 Alt+N/F/M은 포커스를 지키고 접힌 메모의 시점은 공유 노트에 넣지 않는다", { concurrency: false }, async (context) => {
  const { InstructorLessonPanel } = await import("@/components/lesson/InstructorLessonPanel");
  const harness = await renderForm(context, <><div key="note" data-shared-note /></>);
  const shared = harness.container.querySelector<HTMLElement>("[data-shared-note]")!;
  const editor = new Editor({ element: shared, extensions: createFullEditorExtensions(), content: "<p>공유 본문</p>" });
  sharedLessonEditor = editor;
  try {
    await harness.rerender(<>
      <div key="note" data-shared-note />
      <InstructorLessonPanel noteId={null} studentId="qa-s" actorId="qa-admin-shortcuts" noteContainerRef={{ current: harness.container }} open onClose={() => {}} onOpen={() => {}}
        memo={{ groupId: null, legacyMemo: null, defaultDate: "2026-12-17", members: [{ studentId: "qa-s", name: "학생" }] }} />
    </>);
    const toggle = harness.container.querySelector<HTMLButtonElement>('button[aria-controls$="-memos"]')!;
    await act(async () => toggle.click());
    const memo = harness.container.querySelector<HTMLTextAreaElement>("[data-private-memo-editor] textarea")!;
    await act(async () => memo.focus());
    const snapshot = editor.getHTML();
    const press = async (code: string) => {
      const event = new window.KeyboardEvent("keydown", { code, altKey: true, bubbles: true, cancelable: true });
      await act(async () => document.activeElement?.dispatchEvent(event));
      return event;
    };
    for (const code of ["KeyN", "KeyF", "KeyM"]) {
      const event = await press(code);
      assert.equal(event.defaultPrevented, false, `${code}는 메모의 일반 입력에 맡긴다`);
      assert.equal(document.activeElement, memo);
      assert.equal(editor.getHTML(), snapshot);
    }
    // 이 가짜 편집기도 시점의 수신 후보로 찾게 만들어, 출발과 도착의 대상이 바뀌는 구간을 검증한다.
    Object.assign(memo, { editor });
    memo.classList.add("ProseMirror");
    Object.defineProperty(memo, "getClientRects", { value: () => [memo.getBoundingClientRect()] });
    await press("KeyR");
    assert.match(harness.container.textContent ?? "", /구간 끝/u);
    await act(async () => toggle.click());
    await press("KeyR");
    assert.match(harness.container.textContent ?? "", /구간을 넣을 곳이 바뀌었습니다/u);
    assert.equal(editor.getHTML(), snapshot);
    for (const code of ["KeyT", "KeyR"]) {
      await press(code);
      assert.equal(editor.getHTML(), snapshot);
      assert.match(harness.container.textContent ?? "", /메모를 열고 다시 눌러 주세요/u);
    }
    await act(async () => toggle.focus());
    assert.equal(document.activeElement, toggle);
    assert.equal((await press("KeyN")).defaultPrevented, true, "공유 노트의 기존 단축키는 계속 작동한다");
    assert.notEqual(editor.getHTML(), snapshot);
  } finally {
    editor.destroy();
    sharedLessonEditor = null;
  }
});

test("같은 메모는 편집기 하나를 유지하고 beforeunload와 소유권 인계에서 마지막 입력을 보관한다", { concurrency: false }, async (context) => {
  const { InstructorMemoEditor } = await import("@/components/lesson/InstructorMemoEditor");
  const props = { scope: { kind: "date" as const, studentId: "same-student", date: "2026-12-17" }, initial: emptyMemo, actorId: "same-actor", label: "동일 날짜 메모", placeholder: "" };
  const view = (first: boolean) => <>{first && <InstructorMemoEditor key="first" {...props} />}<InstructorMemoEditor key="second" {...props} /></>;
  const harness = await renderForm(context, view(true));
  const [first, second] = [...harness.container.querySelectorAll("[data-private-memo-editor]")];
  const input = first!.querySelector<HTMLTextAreaElement>("textarea")!;
  assert.ok(input);
  assert.equal(second!.querySelector("textarea"), null);
  assert.match(second!.textContent ?? "", /편집 중인 곳으로/u);
  const type = (value: string) => act(async () => {
    input.value = value;
    input.dispatchEvent(new window.Event("input", { bubbles: true }));
  });
  const key = createDocumentDraftKey("instructor-memo", props.actorId, "date:same-student:2026-12-17");
  await type("<p>페이지 이탈 직전 입력</p>");
  const storage = harness.browserWindow.localStorage;
  const put = storage.setItem;
  Object.defineProperty(storage, "setItem", { configurable: true, value: () => { throw new Error("storage unavailable"); } });
  const blocked = new window.Event("beforeunload", { cancelable: true });
  await act(async () => { window.dispatchEvent(blocked); });
  assert.equal(blocked.defaultPrevented, true, "직렬화되지 않은 글의 로컬 보관에 실패하면 창 닫기를 막는다");
  Object.defineProperty(storage, "setItem", { configurable: true, value: put });
  const allowed = new window.Event("beforeunload", { cancelable: true });
  await act(async () => { window.dispatchEvent(allowed); });
  assert.equal(allowed.defaultPrevented, false);
  assert.match(storage.getItem(key) ?? "", /페이지 이탈 직전 입력/u);
  await type("<p>편집기 인계 직전 입력</p>");
  await harness.rerender(view(false));
  assert.equal(second!.querySelector("textarea")?.value, "<p>편집기 인계 직전 입력</p>");
});

test("메모 충돌에서 다른 기기를 택해도 이 기기의 글을 다시 열어 복원할 수 있다", async (context) => {
  const { InstructorMemoEditor } = await import("@/components/lesson/InstructorMemoEditor");
  const previous = saveMemo;
  context.after(() => { saveMemo = previous; });
  const conflict = { ...emptyMemo, contentHtml: "<p>다른 기기</p>", version: 1 };
  saveMemo = async () => ({ ok: false, error: "충돌", conflict });
  const controlRef = React.createRef<import("@/components/lesson/InstructorMemoEditor").MemoEditorControl>();
  const view = (initial: typeof conflict) => <InstructorMemoEditor scope={{ kind: "student", studentId: "student" }}
    initial={initial} actorId="memo-recovery" label="메모" placeholder="" controlRef={controlRef} />;
  const harness = await renderForm(context, view(emptyMemo));
  const field = () => harness.container.querySelector("textarea")!;
  await act(async () => typeInto(harness, field(), "<p>이 기기 원문</p>"));
  await act(async () => { await controlRef.current!.save(); });
  const storage = harness.browserWindow.localStorage;
  const put = storage.setItem;
  Object.defineProperty(storage, "setItem", { configurable: true, value: () => { throw new Error("quota"); } });
  await confirmAction(harness, "다른 기기 내용 불러오기");
  assert.equal(field().value, "<p>이 기기 원문</p>", "기기 보관이 실패하면 화면을 교체하지 않는다");
  Object.defineProperty(storage, "setItem", { configurable: true, value: put });
  await confirmAction(harness, "다른 기기 내용 불러오기");
  assert.equal(field().value, conflict.contentHtml);
  await harness.rerender(<></>);
  await harness.rerender(view(conflict));
  assert.match(harness.container.textContent ?? "", /이 기기 원문/u);
  await confirmAction(harness, "복원");
  await confirmAction(harness, "이 기기 메모로 바꾸기");
  assert.equal(field().value, "<p>이 기기 원문</p>");
  await act(async () => { await controlRef.current!.save(); });
  await confirmAction(harness, "지금 화면 내용 남기기");
  const writes: Parameters<typeof saveMemo>[1][] = [];
  saveMemo = async (_scope, input) => {
    writes.push(input);
    return { ok: true, memo: { ...conflict, version: 2, contentHtml: input.contentHtml } };
  };
  await act(async () => { await controlRef.current!.save(); });
  assert.deepEqual(writes, [{ contentHtml: "<p>이 기기 원문</p>", baseVersion: 1, forceNewRevision: true }]);
});

test("날짜 메모 저장 키는 해당 편집기에서만 처리하고 IME 조합과 Esc를 가로채지 않는다", { concurrency: false }, async (context) => {
  const { InstructorMemoEditor } = await import("@/components/lesson/InstructorMemoEditor");
  const previousSave = saveMemo;
  const recorded: string[] = [];
  saveMemo = async (_scope, input) => {
    recorded.push(input.contentHtml);
    return { ok: true, memo: { ...emptyMemo, contentHtml: input.contentHtml, version: recorded.length } };
  };
  context.after(() => { saveMemo = previousSave; });
  const scope = { kind: "date" as const, studentId: "editor-keys", date: "2026-12-17" };
  const harness = await renderForm(context, <div>
    <input aria-label="주 화면" />
    <InstructorMemoEditor scope={scope} initial={emptyMemo} actorId="memo-key-owner" label="날짜 메모" placeholder="" />
  </div>);
  const field = harness.container.querySelector<HTMLTextAreaElement>("textarea")!;
  const other = harness.container.querySelector<HTMLInputElement>("input")!;
  const type = async (value: string) => act(async () => {
    field.value = value;
    field.dispatchEvent(new window.Event("input", { bubbles: true }));
  });
  const key = async (element: HTMLElement, flags: KeyboardEventInit) => {
    const event = new window.KeyboardEvent("keydown", { key: "s", bubbles: true, cancelable: true, ...flags });
    await act(async () => { element.dispatchEvent(event); });
    return event.defaultPrevented;
  };
  await type("<p>첫 메모</p>");
  assert.equal(await key(field, { ctrlKey: true, isComposing: true }), true);
  assert.equal(await key(field, { metaKey: true, repeat: true }), true);
  assert.equal(await key(other, { ctrlKey: true }), false);
  assert.equal(await key(field, { key: "Escape" }), false);
  assert.deepEqual(recorded, []);
  assert.equal(await key(field, { ctrlKey: true }), true);
  await type("<p>둘째 메모</p>");
  assert.equal(await key(field, { metaKey: true }), true);
  assert.deepEqual(recorded, ["<p>첫 메모</p>", "<p>둘째 메모</p>"]);
});

test("날짜가 연달아 바뀌어 옛 head가 늦게 와도 닫았다 연 메모의 원래 초안을 유지한다", { concurrency: false }, async (context) => {
  const { DatedMemoSlot } = await import("@/components/lesson/DatedMemoSlot");
  const previous = { readMemo, readMemoHead, saveMemo };
  context.after(() => { ({ readMemo, readMemoHead, saveMemo } = previous); });
  const head = (date: string, version: number) => ({ date, version, groupId: null, createdAt: new Date("2026-12-17T00:00:00Z") });
  const initialHead = head("2026-12-17", 1);
  const late = Promise.withResolvers<ReturnType<typeof head>>();
  let target = initialHead;
  let delayNextRead = false;
  let oldReads = 0;
  const writes: Parameters<typeof saveMemo>[] = [];
  readMemoHead = async () => {
    if (delayNextRead) { delayNextRead = false; return late.promise; }
    return target;
  };
  readMemo = async (scope) => {
    if (scope.kind === "date" && scope.date === initialHead.date && scope.noteContext) {
      oldReads += 1;
      return target === initialHead ? emptyMemo : null;
    }
    return emptyMemo;
  };
  saveMemo = async (...args) => { writes.push(args); return { ok: false, error: "fixture" }; };
  const view = (date: string, version: number, visible = true) => <DatedMemoSlot noteId="note" anchorStudentId="s" actorId="a-date" visible={visible} reveal={() => {}}
    config={{ groupId: null, members: [{ studentId: "s", name: "학생" }], legacyMemo: null, initialHead, dateState: { candidate: date, version } }} />;
  const harness = await renderForm(context, view(initialHead.date, 1));
  await waitForCondition(() => Boolean(harness.container.querySelector("textarea")), "첫 날짜 편집기가 열린다");
  const editor = harness.container.querySelector<HTMLTextAreaElement>("textarea")!;
  await act(async () => {
    editor.value = "<p>원래 날짜의 마지막 입력</p>";
    editor.dispatchEvent(new window.Event("input", { bubbles: true }));
  });
  await harness.rerender(view(initialHead.date, 1, false));
  // 캘린더에서 옮겼지만 이 room은 아직 모른다. 구 문맥 GET은 null을 돌려줄 시점이다.
  target = head("2026-12-18", 2);
  delayNextRead = true;
  await harness.rerender(view(initialHead.date, 1));
  await act(async () => { await new Promise((resolve) => setTimeout(resolve, 5)); });
  assert.equal(harness.container.querySelector("textarea"), editor, "열린 입력기가 head 조회를 기다리는 동안 살아 있다");
  await harness.rerender(view("2026-12-18", 1));
  assert.equal(editor.disabled, true);
  assert.equal([...harness.container.querySelectorAll("button")].find((button) => button.textContent === "학생 전체")?.disabled, false);
  target = head("2026-12-19", 3);
  await harness.rerender(view("2026-12-19", 3));
  await waitUntil(() => harness.container.textContent?.includes("새 날짜 열기") ?? false, 2000, "dirty 메모에서 날짜 선택이 나온다");
  await act(async () => late.resolve(head("2026-12-18", 2)));
  assert.equal(harness.container.querySelector("textarea"), editor);
  assert.equal(oldReads, 1, "재열기와 날짜 대기 중 이미 연 원본은 재조회하지 않는다");
  await confirmAction(harness, "새 날짜 열기");
  const fresh = harness.container.querySelector<HTMLTextAreaElement>("textarea")!;
  assert.match(fresh.getAttribute("aria-label") ?? "", /2026-12-19/u);
  assert.equal(fresh.value, "");
  assert.deepEqual(writes, []);
  await confirmAction(harness, "이전 날짜 보기");
  await waitUntil(() => harness.container.querySelector("textarea")?.value.includes("원래 날짜의 마지막 입력") ?? false, 2000, "기존 날짜 초안을 찾는다");
  assert.match(harness.container.textContent ?? "", /이전 날짜의 날짜별 메모/u);
});

test("이 날 노트의 0·1·여러 건 링크와 조회 오류 대기 공간을 유지한다", { concurrency: false }, async (context) => {
  const { MemoDayNotes } = await import("@/components/lesson/MemoDayNotes");
  const previous = readMemoDayNotes;
  context.after(() => { readMemoDayNotes = previous; });
  const row = (id: string) => ({ id, title: id, groupId: null, updatedAt: new Date("2026-12-17T00:00:00Z") });
  const retry = Promise.withResolvers<Awaited<ReturnType<typeof readMemoDayNotes>>>();
  readMemoDayNotes = async (_student, date, page) => {
    if (date.endsWith("17")) return { notes: [], hasMore: false };
    if (date.endsWith("18")) return { notes: [row("one")], hasMore: false };
    if (page === 0) return { notes: [row("first"), row("second")], hasMore: true };
    if (page === 1) return { notes: [row("last")], hasMore: false };
    return retry.promise;
  };
  const view = (date: string) => <MemoDayNotes date={date} studentId="s" returnTo="/dashboard/admin/memos?student=s" />;
  const harness = await renderForm(context, view("2026-12-17"));
  assert.match(harness.container.querySelector("a")?.getAttribute("href") ?? "", /notes\/new\?date=2026-12-17/u);
  await harness.rerender(view("2026-12-18"));
  assert.match(harness.container.querySelector("a")?.getAttribute("href") ?? "", /notes\/one\?/u);
  await harness.rerender(view("2026-12-19"));
  await confirmAction(harness, "이 날 노트");
  assert.equal(harness.container.querySelectorAll("li").length, 2);
  const retryRead = readMemoDayNotes;
  readMemoDayNotes = async (...args) => args[2] === 1 ? null : retryRead(...args);
  await confirmAction(harness, "다음 10건");
  assert.match(harness.container.textContent ?? "", /노트 다시 불러오기/u);
  readMemoDayNotes = async () => retry.promise;
  await confirmAction(harness, "노트 다시 불러오기");
  assert.match(harness.container.textContent ?? "", /노트를 불러오는 중/u);
  await act(async () => retry.resolve({ notes: [row("last")], hasMore: false }));
  assert.deepEqual([...harness.container.querySelectorAll("li a")].map((link) => link.getAttribute("href")?.split("?")[0]), ["/dashboard/notes/last"]);
});

test("학생 노트 페이지는 관리자 메모를 읽거나 편집 도구에 싣지 않는다", { concurrency: false }, async (context) => {
  const { default: NotePage } = await import("@/app/(app)/dashboard/notes/[noteId]/page");
  const previous = { readNoteRecord, readMemo, notePageRole };
  context.after(() => { ({ readNoteRecord, readMemo, notePageRole } = previous); });
  notePageRole = "student";
  let memoReads = 0;
  readMemo = async () => {
    memoReads += 1;
    return { ...emptyMemo, contentHtml: "<p>학생에게 전달하면 안 되는 원문</p>" };
  };
  const now = new Date("2026-12-17T00:00:00Z");
  readNoteRecord = async (id) => ({
    id, studentId: "student-search", authorId: "admin", groupId: "g-1", title: "학생과 쓰는 노트", studentReadOnly: false,
    contentHtml: "<p>공유 원문</p>", noteDate: now, createdAt: now, updatedAt: now, deletedAt: null, version: 1,
    authorRole: "admin", authorName: "관리자", access: "write", canManageLifecycle: false,
    group: { id: "g-1", name: "그룹", members: [{ id: "student-search", name: "학생" }] },
  });
  const input = { params: Promise.resolve({ noteId: "shared-qa" }), searchParams: Promise.resolve({}) };
  const flag = process.env.STUDENT_WORK_TABS_ENABLED;
  context.after(() => { if (flag === undefined) delete process.env.STUDENT_WORK_TABS_ENABLED; else process.env.STUDENT_WORK_TABS_ENABLED = flag; });
  delete process.env.STUDENT_WORK_TABS_ENABLED;
  const { route } = (await NotePage(input)).props;
  assert.equal(route.recordView, true);
  for (const key of ["instructor", "studentViews", "canOpenReference"]) assert.equal(key in route.data, false, key);
  process.env.STUDENT_WORK_TABS_ENABLED = "0";
  const page = await NotePage(input);
  const harness = await renderForm(context, page);
  assert.equal(memoReads, 0);
  assert.equal(harness.container.querySelector("[data-private-memo-editor]"), null);
  assert.doesNotMatch(harness.container.textContent ?? "", /수업 도구|이전 노트 메모|학생에게 전달하면 안 되는 원문/u);
  assert.match(harness.container.textContent ?? "", /학생과 쓰는 노트/u);
});

test("그룹 합치기는 학생 확인 뒤 한 번 요청하고 답변까지 메모와 이탈을 잠근다", { concurrency: false }, async (context) => {
  const { DatedMemoSlot } = await import("@/components/lesson/DatedMemoSlot");
  const previous = { readMemoHead, mergeMemo };
  context.after(() => { ({ readMemoHead, mergeMemo } = previous); });
  const initialHead = { date: "2026-12-17", createdAt: new Date("2026-12-17T00:00:00Z"), version: 1, groupId: "group" };
  readMemoHead = async () => initialHead;
  const pending = Promise.withResolvers<Awaited<ReturnType<typeof mergeMemo>>>();
  const calls: Parameters<typeof mergeMemo>[0][] = [];
  mergeMemo = async (input) => { calls.push(input); return pending.promise; };
  const harness = await renderForm(context, <>
    <a href="#elsewhere">다른 위치</a>
    <DatedMemoSlot noteId="note" anchorStudentId="s" actorId="merge-admin" visible reveal={() => {}}
      config={{ groupId: "group", members: [{ studentId: "s", name: "학생" }], initialHead,
        legacyMemo: { ...emptyMemo, memoId: "legacy", contentHtml: "<p>이전 기록</p>" } }} />
  </>);
  await waitForCondition(() => Boolean(harness.container.querySelector("textarea")), "메모 편집 준비");
  await confirmAction(harness, "날짜 메모로 합치기");
  assert.deepEqual(calls, []);
  await confirmAction(harness, "학생 날짜 메모에 추가");
  assert.deepEqual(calls, [{ noteId: "note", groupId: "group", studentId: "s", date: initialHead.date, baseVersion: 0 }]);
  assert.equal(harness.container.querySelector("select")?.disabled, true);
  assert.equal(harness.container.querySelector("textarea")?.disabled, true);
  const link = new window.MouseEvent("click", { bubbles: true, cancelable: true });
  const unload = new window.Event("beforeunload", { cancelable: true });
  await act(async () => {
    harness.container.querySelector("a")?.dispatchEvent(link);
    window.dispatchEvent(unload);
  });
  assert.equal(link.defaultPrevented, true);
  assert.equal(unload.defaultPrevented, true);
  await act(async () => pending.resolve({ ok: true, memo: { ...emptyMemo, memoId: "merged", version: 1, contentHtml: "<p>합친 원문</p>" } }));
  assert.equal(harness.container.querySelector("textarea")?.value, "<p>합친 원문</p>");
  assert.match(harness.container.textContent ?? "", /합쳐짐/u);
});

test("탭 알림은 날짜 키만 보내고 먼저 도착한 최신 메모는 늦은 조회에 되감기지 않는다", { concurrency: false }, async (context) => {
  const { InstructorMemoEditor } = await import("@/components/lesson/InstructorMemoEditor");
  const previous = readMemo;
  const old = Promise.withResolvers<Awaited<ReturnType<typeof readMemo>>>();
  const latest = Promise.withResolvers<Awaited<ReturnType<typeof readMemo>>>();
  let reads = 0;
  readMemo = async () => (++reads === 1 ? old.promise : latest.promise);
  const actorId = "memo-channel";
  const scope = { kind: "date" as const, studentId: "student", date: "2026-12-17" };
  const channel = new BroadcastChannel(`instructor-memo:${actorId}`);
  context.after(() => { readMemo = previous; channel.close(); });
  const controlRef = React.createRef<import("@/components/lesson/InstructorMemoEditor").MemoEditorControl>();
  const harness = await renderForm(context, <InstructorMemoEditor scope={scope} actorId={actorId} initial={emptyMemo} label="메모" placeholder="" controlRef={controlRef} />);
  await act(async () => window.dispatchEvent(new window.Event("focus")));
  channel.postMessage("date:student:2026-12-17");
  await waitUntil(() => reads === 2, 2000, "포커스 및 같은 키 무효화 후 각각 읽는다");
  const snapshot = (version: number, label: string) => ({ ...emptyMemo, memoId: "shared", version, contentHtml: `<p>${label}</p>` });
  await act(async () => latest.resolve(snapshot(3, "최신")));
  await act(async () => old.resolve(snapshot(2, "이전")));
  assert.equal(harness.container.querySelector("textarea")?.value, "<p>최신</p>");
  const notice = Promise.withResolvers<unknown>();
  channel.addEventListener("message", (event) => notice.resolve(event.data), { once: true });
  await act(async () => controlRef.current?.apply(snapshot(4, "합친 원문"), true));
  assert.equal(await notice.promise, "date:student:2026-12-17");
});

test("학생 상세 날짜 메모는 낡은 날짜 응답이 늦게 도착해도 현재 날짜를 지킨다", { concurrency: false }, async (context) => {
  const { DatedInstructorMemos } = await import("@/components/lesson/DatedInstructorMemos");
  const previous = readMemo;
  context.after(() => { readMemo = previous; });
  const earlier = Promise.withResolvers<Awaited<ReturnType<typeof readMemo>>>();
  const later = Promise.withResolvers<Awaited<ReturnType<typeof readMemo>>>();
  readMemo = async (scope) => scope.kind === "date" && scope.date === "2026-12-18" ? earlier.promise : later.promise;
  const harness = await renderForm(context, <DatedInstructorMemos studentId="student" studentName="학생" actorId="detail-memo"
    today="2026-12-17" initialDate="2026-12-17" initialMemo={emptyMemo} initialList={[]} lessonDates={[]} />);
  const next = harness.container.querySelector<HTMLButtonElement>('button[aria-label="다음 날"]')!;
  await act(async () => next.click());
  await act(async () => next.click());
  await act(async () => later.resolve({ ...emptyMemo, version: 1, contentHtml: "<p>19일 메모</p>" }));
  await act(async () => earlier.resolve({ ...emptyMemo, version: 1, contentHtml: "<p>18일 메모</p>" }));
  assert.equal(harness.container.querySelector<HTMLInputElement>("#dated-memo-date")?.value, "2026-12-19");
  assert.equal(harness.container.querySelector("textarea")?.value, "<p>19일 메모</p>");
});

test("실제 표시한 학생 노트만 한 번 열람을 기록하고 분할의 초점 이동은 중복 기록하지 않는다", async (context) => {
  const { NoteViewRecorder } = await import("@/components/notes/NoteViewRecorder");
  const { TabLocationContext } = await import("@/components/app-shell/tabs/tab-location");
  const id = "note-visible-once";
  const screen = (active: boolean, visible: boolean) => <TabLocationContext.Provider value={{ tabId: "work-1", href: "/dashboard/notes/visible", active, visible, isCurrent: () => active, rename: () => {} }}><NoteViewRecorder noteId={id} /></TabLocationContext.Provider>;
  const count = () => recordedNoteViews.filter((value) => value === id).length;
  const harness = await renderForm(context, screen(false, false));
  assert.equal(count(), 0);
  await harness.rerender(screen(false, true));
  assert.equal(count(), 1);
  await harness.rerender(screen(true, true));
  await harness.rerender(screen(false, false));
  await harness.rerender(screen(true, true));
  assert.equal(count(), 1);
});
