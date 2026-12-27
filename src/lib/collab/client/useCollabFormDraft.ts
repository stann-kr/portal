"use client";

import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import type { AnyExtension } from "@tiptap/core";
import { createCreationOperationId, parseCreationOperationId } from "@/lib/creation-operation";
import type { CollabDraftKind } from "../doc-key";
import { formatCollabDocKey } from "../doc-key";
import { collabDocHtml } from "./doc-html";
import { COLLAB_FRAGMENT, COLLAB_META } from "./seed";
import { SUBMITTED_DRAFT, SUBMITTED_STATE, submittedDraftMarker, submittedDraftState, useCollabDocument, type CollabDocumentState } from "./useCollabDocument";
import { useCollabLeaveGuard } from "./useCollabLeaveGuard";
import { usePaneLeaveCheck } from "@/components/app-shell/panes/pane-guards";
import { useWorkDraftBudget } from "@/components/app-shell/tabs/note-mount-budget";
import { useTabLocation } from "@/components/app-shell/tabs/tab-location";
import { useBusyNavigationGuard } from "@/lib/hooks/useBusyNavigationGuard";

/**
 * 버튼으로 등록하는 작성본(새 게시물·새 질문·답글, 게시물 수정)의 공동 편집 room.
 * 같은 사람이 여러 기기에서 열면 같은 작성본이 이어지고 선택창이 없다. 칸(제목·첨부 등)은 room `meta`에,
 * 본문은 Y.Doc에 둔다. 등록 요청 id(operationId)도 room에 두어 어느 기기에서 눌러도 한 번만 만들어진다.
 */
export type CollabFormFields = Record<string, string>;

export type CollabFormDraftOptions<F extends CollabFormFields> = {
  /** 새 글: `{ draftKind, ownerId, scope }`, 게시물 수정: `{ postId }`. null이면 연결하지 않는다. */
  room: { draftKind: CollabDraftKind; ownerId: string; scope: string } | { postId: string } | null;
  /** 기기 보관 계정(세션 사용자). */
  ownerId: string;
  /** 칸 기본값(빈 작성본·시드). */
  fields: F;
  /** 시드할 본문(게시물 수정은 게시본). */
  seedHtml?: string;
  seedVersion?: number;
  /** 연결된 상태에서 시드할 최신 서버 내용(lifecycle 포함). 없으면 처음 값으로 시드한다. */
  loadLatest?: () => Promise<{ html: string; fields: Partial<F>; version: number; lifecycle?: number } | null>;
  extensions: () => AnyExtension[];
  background?: boolean;
};

export type CollabFormDraft<F extends CollabFormFields> = {
  collab: CollabDocumentState;
  key: string | null;
  ready: boolean;
  /** 오프라인 기기 사본에 텍스트를 입력할 수 있다. 전송·업로드에는 canSubmit을 쓴다. */
  canEdit: boolean;
  canSubmit: boolean;
  needsReupload: boolean;
  budgetBlocked: boolean;
  retryBudget: () => void;
  setParkingBlocked: (busy: boolean) => void;
  fields: F;
  setField: <K extends keyof F & string>(name: K, value: string) => void;
  /** 200ms 늦게 따라오는 본문 HTML(버튼 활성 판단용). 제출은 `readHtml()`로 최신 값을 읽는다. */
  contentHtml: string;
  readHtml: () => string;
  operationId: string;
  /** 같은 요청 id가 다른 내용으로 이미 쓰였을 때 새 요청으로 나눈다. */
  rotateOperation: () => void;
  /** 등록 성공 뒤 모든 기기에서 작성본을 비운다. */
  clear: () => void;
  /** 등록 직전 내용 표시. `clearSubmitted`가 그 뒤 바뀐 입력을 지키는 기준이다. */
  markSubmitted: (uploadId?: string) => void;
  /** 바뀐 입력은 남기고, 직전 등록에서 사용한 첨부만 해제한 뒤 새 작업으로 넘긴다. */
  clearSubmitted: () => void;
  /** 편집기에 넘길 공동 편집 설정. */
  collaboration: { doc: NonNullable<CollabDocumentState["doc"]>; awareness: CollabDocumentState["provider"] extends infer P ? P extends { awareness: infer A } ? A | null : null : null; user: CollabDocumentState["user"] } | undefined;
};

const META_OPERATION = "operationId";
const META_REUPLOAD = "reuploadObjectId";

export function useCollabFormDraft<F extends CollabFormFields>(options: CollabFormDraftOptions<F>): CollabFormDraft<F> {
  const { room } = options;
  const key = room ? ("postId" in room ? formatCollabDocKey({ kind: "post", id: room.postId }) : formatCollabDocKey({ kind: "draft", ...room })) : null;
  const tab = useTabLocation();
  const [workDocument] = useState<true | undefined>(() =>
    tab?.documentEditing && room && "draftKind" in room && room.draftKind === "post" && room.scope === "new" ? true : undefined);
  const foreground = (tab?.visible ?? tab?.active ?? true) && !(tab && options.background);
  const foregroundRef = useRef(foreground);
  const parkingBlocked = useRef(false);
  const setParkingBlocked = useCallback((busy: boolean) => { parkingBlocked.current = busy; }, []);
  const parkRef = useRef<() => Promise<boolean>>(async () => false);
  const park = useCallback(() => parkRef.current(), []);
  const budget = useWorkDraftBudget(tab ? key : null, foreground, park);
  const admitted = budget.admission === "mounted";
  const request = useMemo(() => (key && admitted ? { key, workDocument } : null), [admitted, key, workDocument]);
  const optionsRef = useRef(options);
  useEffect(() => {
    optionsRef.current = options;
  });
  const collab = useCollabDocument({
    offlineWritable: true,
    foreground,
    request,
    storageKey: admitted ? key : null,
    ownerId: options.ownerId,
    user: { name: "", colorIndex: 0 },
    extensions: options.extensions,
    getSeed: async (_reason, { online }) => {
      if (!key) return null;
      // 연결돼 있으면 최신 서버 내용(lifecycle 포함)으로 시드한다.
      const loadLatest = optionsRef.current.loadLatest;
      const latest = loadLatest && online ? await loadLatest().catch(() => null) : null;
      if (loadLatest && online && !latest) return null;
      if (latest) {
        return {
          key,
          version: latest.version,
          lifecycle: latest.lifecycle,
          html: latest.html,
          fields: { ...optionsRef.current.fields, ...latest.fields },
        };
      }
      return {
        key,
        version: optionsRef.current.seedVersion ?? 0,
        html: optionsRef.current.seedHtml ?? "",
        fields: optionsRef.current.fields,
      };
    },
  });
  const { doc } = collab;
  const provider = collab.provider;
  useLayoutEffect(() => { foregroundRef.current = foreground; }, [foreground]);
  useEffect(() => { if (tab) provider?.setForeground(foreground); }, [foreground, provider, tab]);
  const save = async () => {
    if (!collab.hasUnsentChanges()) return true;
    if (!provider) return false;
    provider.setForeground(true);
    try {
      return await provider.awaitWritable() && await provider.awaitAcked();
    } finally {
      provider.setForeground(foregroundRef.current);
    }
  };
  useLayoutEffect(() => {
    // Logout clears this account's local data. Keep the provider and its leave
    // check until all input has reached the room.
    parkRef.current = async () => !parkingBlocked.current && await save() &&
      !parkingBlocked.current && !collab.hasUnsentChanges();
  });
  usePaneLeaveCheck(tab && key ? {
    kind: "draft",
    label: "실시간 작성본",
    blocked: collab.hasUnsentChanges,
    save,
    mayPreserveDraft: () => Boolean(doc),
    preserveDraft: collab.preserveLocalDocument,
  } : undefined);

  const subscribeMeta = useCallback(
    (onChange: () => void) => {
      if (!doc) return () => {};
      const meta = doc.getMap(COLLAB_META);
      meta.observe(onChange);
      return () => meta.unobserve(onChange);
    },
    [doc],
  );
  const fieldNames = Object.keys(options.fields).sort().join("\u0000");
  const metaSnapshot = useSyncExternalStore(
    subscribeMeta,
    () => {
      const defaults = optionsRef.current.fields;
      if (!doc || doc.isDestroyed) return JSON.stringify([defaults, "", false]);
      const meta = doc.getMap(COLLAB_META);
      const values: Record<string, string> = {};
      for (const name of Object.keys(defaults)) {
        const value = meta.get(name);
        values[name] = typeof value === "string" ? value : defaults[name];
      }
      const operation = meta.get(META_OPERATION);
      const upload = values.attachmentObjectId || values.mediaObjectId;
      return JSON.stringify([values, typeof operation === "string" ? operation : "", Boolean(upload && meta.get(META_REUPLOAD) === upload)]);
    },
    () => JSON.stringify([optionsRef.current.fields, "", false]),
  );
  const [fields, operationId, needsReupload] = useMemo(() => JSON.parse(metaSnapshot) as [F, string, boolean], [metaSnapshot]);
  void fieldNames;

  // 등록 요청 id가 없으면 하나 만든다. 여러 기기가 동시에 만들어도 room에서 하나로 수렴한다.
  useEffect(() => {
    if (!doc || !collab.ready || collab.mode !== "write") return;
    if (parseCreationOperationId(doc.getMap(COLLAB_META).get(META_OPERATION))) return;
    doc.getMap(COLLAB_META).set(META_OPERATION, createCreationOperationId());
  }, [collab.mode, collab.ready, doc, operationId]);

  const setField = useCallback(
    (name: string, value: string) => {
      if (!doc || doc.isDestroyed) return;
      const meta = doc.getMap(COLLAB_META);
      if (meta.get(name) !== value) meta.set(name, value);
    },
    [doc],
  );

  const extensionsRef = useRef(options.extensions);
  const readHtml = useCallback(() => (doc && !doc.isDestroyed ? collabDocHtml(doc, extensionsRef.current()) : ""), [doc]);
  const [contentHtml, setContentHtml] = useState("");
  useEffect(() => {
    if (!doc || !collab.ready) return;
    let timer: ReturnType<typeof setTimeout> | null = null;
    const capture = () => {
      timer = null;
      setContentHtml(readHtml());
    };
    const handle = () => {
      if (!timer) timer = setTimeout(capture, 200);
    };
    timer = setTimeout(capture, 0);
    doc.on("update", handle);
    return () => {
      doc.off("update", handle);
      if (timer) clearTimeout(timer);
    };
  }, [collab.ready, doc, readHtml]);

  const rotateOperation = useCallback(() => {
    if (doc && !doc.isDestroyed) doc.getMap(COLLAB_META).set(META_OPERATION, createCreationOperationId());
  }, [doc]);

  const clear = useCallback(() => {
    if (!doc || doc.isDestroyed) return;
    doc.transact(() => {
      const fragment = doc.getXmlFragment(COLLAB_FRAGMENT);
      if (fragment.length > 0) fragment.delete(0, fragment.length);
      const meta = doc.getMap(COLLAB_META);
      for (const [name, value] of Object.entries(optionsRef.current.fields)) meta.set(name, value);
      meta.delete(META_REUPLOAD);
      meta.set(META_OPERATION, createCreationOperationId());
    });
  }, [doc]);

  const submittedRef = useRef<{ key: string; operationId: string; uploadId?: string } | null>(null);
  const snapshotKey = useCallback(() => {
    if (!doc || doc.isDestroyed) return "";
    const meta = doc.getMap(COLLAB_META);
    const values = Object.keys(optionsRef.current.fields).map((name) => meta.get(name));
    return JSON.stringify([values, readHtml()]);
  }, [doc, readHtml]);
  const markSubmitted = useCallback((uploadId?: string) => {
    submittedRef.current = { key: snapshotKey(), operationId, uploadId };
  }, [operationId, snapshotKey]);
  const clearSubmitted = useCallback(() => {
    const submitted = submittedRef.current;
    submittedRef.current = null;
    if (!doc || doc.isDestroyed || !submitted) return;
    const meta = doc.getMap(COLLAB_META);
    // 다른 기기가 앞서 성공 처리한 다음 작성본은 건드리지 않는다.
    if (meta.get(META_OPERATION) !== submitted.operationId) return;
    if (submitted.key === snapshotKey()) {
      doc.transact(() => {
        const state = submittedDraftState(doc);
        meta.set(SUBMITTED_DRAFT, submittedDraftMarker(doc, readHtml()));
        meta.set(SUBMITTED_STATE, state);
        clear();
      });
      return;
    }
    doc.transact(() => {
      const isQna = "attachmentObjectId" in optionsRef.current.fields;
      const idField = isQna ? "attachmentObjectId" : "mediaObjectId";
      const id = meta.get(idField);
      if (id && id === submitted.uploadId) {
        meta.set(idField, "");
        meta.set(isQna ? "attachmentUrl" : "mediaUrl", "");
      } else if (id) {
        // 그 사이 올린 별도 파일은 이전 작업에 묶여 있어 다음 글에는 다시 올려야 한다.
        meta.set(META_REUPLOAD, id);
      }
      rotateOperation();
    });
  }, [clear, doc, readHtml, rotateOperation, snapshotKey]);

  useCollabLeaveGuard(() => !tab && collab.hasUnsentChanges());

  const solo = collab.status === "solo";
  const collaboration = useMemo(
    () => (doc ? { doc, awareness: solo ? null : collab.provider?.awareness ?? null, user: collab.user } : undefined),
    [collab.provider, collab.user, doc, solo],
  ) as CollabFormDraft<F>["collaboration"];

  return {
    collab,
    key,
    ready: collab.ready,
    canEdit: collab.ready && collab.status !== "denied" && collab.status !== "trashed" &&
      (collab.mode === "write" || (collab.mode === null && collab.status === "offline")),
    canSubmit: collab.ready && collab.mode === "write" && (collab.status === "connected" || solo),
    needsReupload,
    budgetBlocked: budget.admission === "blocked",
    retryBudget: budget.retry,
    setParkingBlocked,
    fields,
    setField,
    contentHtml,
    readHtml,
    operationId,
    rotateOperation,
    clear,
    markSubmitted,
    clearSubmitted,
    collaboration,
  };
}

export function useCollabDraftBusy(busy: boolean, setParkingBlocked: (busy: boolean) => void) {
  useBusyNavigationGuard(busy);
  useLayoutEffect(() => { setParkingBlocked(busy); }, [busy, setParkingBlocked]);
}
