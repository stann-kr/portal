import * as Y from "yjs";
import * as syncProtocol from "y-protocols/sync";
import * as encoding from "lib0/encoding";
import * as decoding from "lib0/decoding";
import {
  COLLAB_CLOSE_EXPIRED,
  COLLAB_CLOSE_RESET,
  COLLAB_CLOSE_TOO_LARGE,
  COLLAB_MAX_MESSAGE_BYTES,
  COLLAB_MAX_ROOM_BYTES,
  COLLAB_MESSAGE_AWARENESS,
  COLLAB_MESSAGE_CONTROL,
  COLLAB_MESSAGE_SYNC,
  COLLAB_CLOSE_GONE,
  COLLAB_CLOSE_STALE,
  COLLAB_LEASE_SECONDS,
  type CollabClientControlMessage,
  type CollabControlMessage,
  type CollabMode,
} from "./protocol";
import type { CollabTokenClaims } from "./token";
import { collabSavedMarker } from "./saved-marker";

/**
 * 문서 room의 동기화 규칙. Durable Object(document-room.ts)가 저장소와 소켓을 넘겨 쓰고,
 * 단위 테스트는 메모리 구현으로 같은 규칙을 검증한다.
 *
 * - 쓰기 권한 소켓의 update만 문서에 반영한다. 읽기 소켓은 step1(상태 요청)만 처리한다.
 * - 반영된 update는 즉시 저장한 뒤 다른 소켓에 전달한다. 저장이 실패하면 전달하지 않는다.
 * - update 로그가 쌓이면 하나의 snapshot으로 압축한다.
 * - 쓰기 소켓이 보낸 update는 저장한 뒤 그 소켓에 누적 개수(ack)를 알린다. 클라이언트는 이것으로 "서버 확인분"을 안다.
 * - 노트·게시물 room의 세대(epoch)는 D1 lifecycle 표지(마지막 복원 revision)이고 서버가 소유한다. 복원은 상태를 비우지 않고
 *   같은 문서에 적용하는 한 update다: `restoreBegin`(기준 S 영속화) → `restoreHold`(지금 상태 C, 잠시 들어오는 update를 큐에 보관)
 *   → `restoreApply`(lifecycle이 더 클 때만 update·lifecycle을 한 번에 저장하고 알린 뒤 큐 배출). 입력·연결은 막지 않는다.
 * - 연결은 토큰 lease까지만 유효하고, 더 새 토큰의 `renew`로만 연장된다(권한 회수·강등).
 */
export type RoomSocketAttachment = {
  userId: string;
  mode: CollabMode;
  /** 이 소켓의 room key(renew 토큰 확인용). */
  key: string;
  connectedAt: number;
  /** 권한 lease 끝(ms). 지나면 닫는다. renew로만 늘어난다. */
  validUntil: number;
  /** 마지막으로 받은 토큰의 발급 시각(ms). 더 새 토큰만 renew로 받는다. */
  leaseIat: number;
  /** 읽기로 강등됐다. 같은 연결은 다시 쓰기로 올리지 않는다. */
  downgraded?: boolean;
  /** 이 소켓이 알린 awareness client id. 연결이 끊기면 지운다. */
  awarenessClientIds: number[];
  /**
   * 이 소켓이 알린 awareness 상태(커서 위치는 뺀 이름·색·저장 담당)와 clock. room이 메모리에서 내려갔다 깨어나도
   * 새로 들어온 사람이 이미 있는 사람·저장 담당을 알게 한다(클라이언트는 15초마다 같은 상태를 다시 보내지 않는다).
   */
  presence?: Record<string, { c: number; s: string }>;
  /** 이 소켓에서 받아 저장한 update 개수(ack). */
  applied: number;
};

export interface RoomSocket {
  send(data: Uint8Array | string): void;
  close(code: number, reason: string): void;
  getAttachment(): RoomSocketAttachment | null;
  setAttachment(value: RoomSocketAttachment): void;
}

export type StoredRoomState = {
  /** 문서 세대. 노트·게시물은 D1 lifecycle 표지, 그 밖은 reset 횟수. */
  epoch: number;
  snapshot: Uint8Array | null;
  updates: Uint8Array[];
  /** 알림 순번과 마지막 알림 시각(ms). */
  seq?: number;
  changedAt?: number;
  /** 저장 담당이 마지막으로 저장했다고 알린 state vector. */
  savedSv?: Uint8Array | null;
  /** 진행 중인 복원 기록(준비 때의 기준 상태 S). */
  restoreIntent?: RestoreIntent | null;
  /** 마지막으로 받아들인 저장 뒤 내용을 바꾼 사용자 id(토큰의 사용자, 처음 바꾼 순서). */
  contributors?: string[];
  /**
   * 편집자별로 그 사람이 만든 update의 끝(Yjs client id → clock). 저장한 스냅샷의 state vector가 이것을 모두 덮으면
   * 그 사람은 그 버전에 기록됐다. 없는 편집자(이전 형식·room이 메모리에서 내려간 뒤)는 room 상태와 같은 저장에서만 뺀다.
   */
  contributorClocks?: ContributorClocks;
  /** 관리자가 학생 편집을 막은 시각(ms, 사용자별). 그보다 먼저 발급된 쓰기 토큰은 읽기로 받는다. */
  downgradedAt?: Record<string, number>;
};

export type ContributorClocks = Record<string, Record<string, number>>;

export type RestoreIntent = { id: string; at: number; base: Uint8Array };

export interface RoomStorage {
  load(): StoredRoomState;
  appendUpdate(update: Uint8Array): void;
  /** snapshot을 바꾸고 update 로그를 비운다. 한 transaction이어야 한다. */
  replaceWithSnapshot(snapshot: Uint8Array): void;
  /** 저장 상태(문서·savedSv)를 모두 지우고 새 epoch를 기록한다. */
  reset(nextEpoch: number): void;
  /** 상태를 지우지 않고 epoch(lifecycle)만 기록한다. */
  setEpoch?(epoch: number): void;
  setRestoreIntent?(intent: RestoreIntent | null): void;
  /** 여러 쓰기를 한 transaction으로 묶는다(없으면 그냥 실행). */
  transact?<T>(task: () => T): T;
  setSeq?(seq: number, changedAt: number): void;
  setSavedSv?(sv: Uint8Array | null): void;
  setContributors?(ids: readonly string[], clocks?: ContributorClocks): void;
  setDowngradedAt?(value: Record<string, number>): void;
}

/** renew 토큰 확인. DocumentRoom이 AUTH_SECRET으로 서명·만료·key를 확인해 claims를 돌려준다. */
export type RenewVerifier = (token: string, key: string) => Promise<CollabTokenClaims | null>;

/**
 * update 로그를 snapshot 하나로 접는 기준. 개수만 보면 큰 문서는 몇 백 글자마다 전체를 다시 쓰므로, 개수가 차도
 * 쌓인 바이트가 snapshot의 절반(최소 64 KiB)이 될 때까지 기다린다. 개수가 아주 많아지면(깨울 때 다시 적용할 양)
 * 크기와 관계없이 접는다.
 */
export const ROOM_COMPACT_UPDATE_COUNT = 200;
export const ROOM_COMPACT_MAX_UPDATE_COUNT = 1000;
export const ROOM_COMPACT_MIN_BYTES = 64 * 1024;
/** room 밖에서 바꾼 칸의 D1 version을 남기는 meta key 접미사(`noteDate@v`). 내용 칸이 아니다. */
export const COLLAB_META_VERSION_SUFFIX = "@v";
/** 진행 중인 복원 기록이 다른 복원을 막는 시간(action이 중간에 죽으면 이 뒤 새 복원이 기록을 바꿀 수 있다). */
export const ROOM_RESTORE_INTENT_MS = 60_000;
/** 복원 update를 만드는 동안 들어온 update를 큐에 보관하는 최대 시간. 지나면 큐를 배출하고 이번 적용은 거부한다. */
export const ROOM_RESTORE_HOLD_MS = 3000;

/**
 * 서버 쪽 awareness(커서·이름) 보관. y-protocols Awareness는 주기 timer를 돌려 DO hibernation을 막으므로
 * 인코딩된 상태만 client id별로 들고 있는다. 각 client id는 처음 알린 소켓만 쓸 수 있고,
 * 서버가 `user.userId`를 토큰의 사용자로 덮어쓰며 읽기 소켓의 `canSave`는 false로 바꾼다.
 */
type AwarenessEntry = { clock: number; state: string; socket: RoomSocket };

type AwarenessDecoded = { clientId: number; clock: number; state: string };

export function decodeAwarenessUpdate(update: Uint8Array): AwarenessDecoded[] {
  const decoder = decoding.createDecoder(update);
  const count = decoding.readVarUint(decoder);
  const entries: AwarenessDecoded[] = [];
  for (let index = 0; index < count; index += 1) {
    entries.push({
      clientId: decoding.readVarUint(decoder),
      clock: decoding.readVarUint(decoder),
      state: decoding.readVarString(decoder),
    });
  }
  return entries;
}

export function encodeAwarenessEntries(entries: readonly { clientId: number; clock: number; state: string }[]): Uint8Array {
  const encoder = encoding.createEncoder();
  encoding.writeVarUint(encoder, entries.length);
  for (const entry of entries) {
    encoding.writeVarUint(encoder, entry.clientId);
    encoding.writeVarUint(encoder, entry.clock);
    encoding.writeVarString(encoder, entry.state);
  }
  return encoding.toUint8Array(encoder);
}

/** 서버가 보장하는 awareness 내용: 사용자 id는 토큰 기준, 저장 담당 자격은 쓰기 소켓만. */
export function sanitizeAwarenessState(state: string, attachment: RoomSocketAttachment): string {
  if (state === "null") return state;
  let parsed: unknown;
  try {
    parsed = JSON.parse(state);
  } catch {
    return "null";
  }
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return "null";
  const value = parsed as Record<string, unknown>;
  const user = value.user && typeof value.user === "object" && !Array.isArray(value.user) ? (value.user as Record<string, unknown>) : {};
  return JSON.stringify({
    ...value,
    user: { ...user, userId: attachment.userId },
    canSave: attachment.mode === "write" && value.canSave === true,
  });
}
export const ROOM_COMPACT_BYTES = 1024 * 1024;

/** 소켓 attachment는 2 KiB까지라 남길 상태도 작게 둔다. */
const PRESENCE_MAX_CHARS = 600;

/**
 * 받아들인 awareness를 attachment에 남길 모양으로 바꾼다. 커서는 빼되 clock은 남겨 휴면 뒤 첫 퇴장도
 * 이미 받은 마지막 커서보다 새 통지로 처리되게 한다.
 */
function keptPresence(
  previous: RoomSocketAttachment["presence"],
  accepted: readonly AwarenessDecoded[],
): RoomSocketAttachment["presence"] {
  let next = previous;
  for (const { clientId, clock, state } of accepted) {
    const key = String(clientId);
    let kept: string | null = null;
    if (state !== "null") {
      try {
        const parsed = JSON.parse(state) as Record<string, unknown>;
        delete parsed.cursor;
        const text = JSON.stringify(parsed);
        kept = text.length <= PRESENCE_MAX_CHARS ? text : "null";
      } catch {
        kept = null;
      }
    }
    const current = next?.[key];
    if (kept === null) {
      if (!current) continue;
      next = { ...next };
      delete next[key];
      continue;
    }
    if (current?.s === kept && current.c === clock) continue;
    next = { ...(next ?? {}), [key]: { c: clock, s: kept } };
  }
  return next;
}

/** restoreApply가 저장을 끝낸 뒤 메모리 doc에 반영할 때의 origin(다시 저장하지 않고 모두에게 전달). */
const RESTORE_ORIGIN = Symbol("collab-restore");

function encodeStateVectorBase64(doc: Y.Doc): string {
  const bytes = Y.encodeStateVector(doc);
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary);
}

function encodeControl(message: CollabControlMessage): Uint8Array {
  const encoder = encoding.createEncoder();
  encoding.writeVarUint(encoder, COLLAB_MESSAGE_CONTROL);
  encoding.writeVarString(encoder, JSON.stringify(message));
  return encoding.toUint8Array(encoder);
}

function encodeSyncUpdate(update: Uint8Array): Uint8Array {
  const encoder = encoding.createEncoder();
  encoding.writeVarUint(encoder, COLLAB_MESSAGE_SYNC);
  syncProtocol.writeUpdate(encoder, update);
  return encoding.toUint8Array(encoder);
}

function encodeAwarenessMessage(entries: readonly { clientId: number; clock: number; state: string }[]): Uint8Array {
  const encoder = encoding.createEncoder();
  encoding.writeVarUint(encoder, COLLAB_MESSAGE_AWARENESS);
  encoding.writeVarUint8Array(encoder, encodeAwarenessEntries(entries));
  return encoding.toUint8Array(encoder);
}

function safeSend(socket: RoomSocket, data: Uint8Array | string): void {
  try {
    socket.send(data);
  } catch {
    // 이미 닫힌 소켓은 close 이벤트에서 정리된다.
  }
}

function safeClose(socket: RoomSocket, code: number, reason: string): void {
  try {
    socket.close(code, reason);
  } catch {
    // 이미 닫혔다.
  }
}

type RestoreHold = {
  id: string;
  /** 이 보관의 식별자. 만료된 보관에서 만든 update가 새 보관에 적용되지 않게 apply가 같은 값을 내야 한다. */
  token: string;
  /** 보관 중 받은 메시지(받은 순서대로 배출한다). */
  queue: Array<{ socket: RoomSocket; data: Uint8Array }>;
  timer: ReturnType<typeof setTimeout>;
};

export type RestoreBeginResult =
  | { ok: true; state: Uint8Array; clean: boolean; seeded: boolean; lifecycle: number }
  | { ok: false; reason: "busy" };

export type RestoreHoldResult =
  | { ok: true; state: Uint8Array; base: Uint8Array | null; lifecycle: number; seeded: boolean; token: string }
  | { ok: false; reason: "busy" };

export type RestoreApplyResult = { ok: true; applied: boolean; lifecycle: number } | { ok: false; reason: "expired" };

function bytesEqual(a: Uint8Array | null | undefined, b: Uint8Array | null | undefined): boolean {
  if (!a || !b || a.byteLength !== b.byteLength) return false;
  for (let index = 0; index < a.byteLength; index += 1) if (a[index] !== b[index]) return false;
  return true;
}

function base64ToBytes(value: string): Uint8Array | null {
  try {
    const binary = atob(value);
    const bytes = new Uint8Array(binary.length);
    for (let index = 0; index < binary.length; index += 1) bytes[index] = binary.charCodeAt(index);
    return bytes;
  } catch {
    return null;
  }
}

/**
 * "저장한 내용과 같은가"의 비교 값. state vector만으로는 삭제(같은 clock 안의 delete)를 구분하지 못하므로
 * delete set까지 포함한 Yjs snapshot을 쓴다. 클라이언트(`collabSavedMarker`)와 같은 식이다.
 */
export const roomSavedMarker = collabSavedMarker;

export type RoomConnectInput = {
  userId: string;
  mode: CollabMode;
  key?: string;
  /** lease 끝(ms). 없으면 지금 + lease. */
  validUntil?: number;
  leaseIat?: number;
  /** 토큰의 lifecycle 표지(노트·게시물). */
  lifecycle?: number | null;
};

/**
 * DO `room_blob` `contributors` 값. 이전 형식은 id 배열, 지금은 `{ ids, clocks }`다. 읽지 못하면 비운다
 * (편집자 기록은 버전 표시용이라 노트 열기를 막지 않는다).
 */
export function parseStoredContributors(text: string | null): { ids: string[]; clocks: ContributorClocks } {
  if (!text) return { ids: [], clocks: {} };
  try {
    const parsed = JSON.parse(text) as unknown;
    const record = parsed && typeof parsed === "object" && !Array.isArray(parsed) ? (parsed as Record<string, unknown>) : null;
    const raw = Array.isArray(parsed) ? parsed : Array.isArray(record?.ids) ? record.ids : [];
    const ids = raw.filter((id): id is string => typeof id === "string");
    const clocks: ContributorClocks = {};
    const source = record?.clocks;
    if (source && typeof source === "object" && !Array.isArray(source)) {
      for (const userId of ids) {
        const own = (source as Record<string, unknown>)[userId];
        if (!own || typeof own !== "object" || Array.isArray(own)) continue;
        const valid: Record<string, number> = {};
        for (const [client, clock] of Object.entries(own)) {
          if (/^\d+$/u.test(client) && typeof clock === "number" && Number.isSafeInteger(clock) && clock >= 0) valid[client] = clock;
        }
        clocks[userId] = valid;
      }
    }
    return { ids, clocks };
  } catch {
    return { ids: [], clocks: {} };
  }
}

/** DO `room_blob` `downgradedAt` 값(사용자 id → 막은 시각 ms). 읽지 못하면 비운다. */
export function parseStoredDowngradedAt(text: string | null): Record<string, number> {
  if (!text) return {};
  try {
    const parsed = JSON.parse(text) as unknown;
    const result: Record<string, number> = {};
    if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
      for (const [userId, at] of Object.entries(parsed)) if (typeof at === "number" && Number.isFinite(at)) result[userId] = at;
    }
    return result;
  } catch {
    return {};
  }
}

/** room 문서의 칸 map 이름(클라이언트 `COLLAB_META`와 같다). */
const COLLAB_ROOM_META = "meta";
/** 내용이 아닌 내부 칸(저장 표시·세대·생성 operation·시드). `server-restore.ts`의 INTERNAL_FIELDS와 같은 목록이다. */
const NON_CONTENT_META_KEYS = new Set(["seeded", "savedHash", "headVersion", "operationId", "lifecycle"]);
function isNonContentMetaKey(key: string): boolean {
  return NON_CONTENT_META_KEYS.has(key) || key.endsWith(COLLAB_META_VERSION_SUFFIX);
}

export class RoomCore {
  private doc: Y.Doc | null = null;
  private readonly awareness = new Map<number, AwarenessEntry>();
  private epoch = 0;
  private seq = 0;
  private changedAt = 0;
  private savedSv: Uint8Array | null = null;
  private contributors: string[] = [];
  private contributorClocks: ContributorClocks = {};
  private downgradedAt: Record<string, number> = {};
  private snapshotBytes = 0;
  private pendingUpdateBytes = 0;
  private pendingUpdateCount = 0;
  private intent: RestoreIntent | null = null;
  private holdSeq = 0;
  private hold: RestoreHold | null = null;

  constructor(
    private readonly storage: RoomStorage,
    private readonly sockets: () => RoomSocket[],
    private readonly now: () => number = Date.now,
    private readonly verifyRenew: RenewVerifier | null = null,
    /** lease 끝이 바뀌면 알린다(DocumentRoom이 alarm을 맞춘다). */
    private readonly onDeadline: ((deadline: number | null) => void) | null = null,
  ) {}

  private load(): { doc: Y.Doc } {
    if (this.doc) return { doc: this.doc };
    const state = this.storage.load();
    const doc = new Y.Doc({ gc: true });
    this.epoch = state.epoch;
    this.seq = state.seq ?? 0;
    this.changedAt = state.changedAt ?? 0;
    this.savedSv = state.savedSv ?? null;
    this.contributors = state.contributors ?? [];
    this.contributorClocks = state.contributorClocks ?? {};
    this.downgradedAt = state.downgradedAt ?? {};
    this.intent = state.restoreIntent ?? null;
    this.snapshotBytes = state.snapshot?.byteLength ?? 0;
    this.pendingUpdateBytes = 0;
    this.pendingUpdateCount = 0;
    if (state.snapshot) Y.applyUpdate(doc, state.snapshot);
    for (const update of state.updates) {
      Y.applyUpdate(doc, update);
      this.pendingUpdateBytes += update.byteLength;
      this.pendingUpdateCount += 1;
    }
    doc.on("update", (update: Uint8Array, origin: unknown, _doc: Y.Doc, transaction: Y.Transaction) =>
      this.onDocUpdate(update, origin, transaction),
    );
    this.doc = doc;
    this.restoreAwarenessOwnership();
    return { doc };
  }

  private onDocUpdate(update: Uint8Array, origin: unknown, transaction: Y.Transaction): void {
    // 복원 update는 restoreApply가 lifecycle과 같은 transaction에서 이미 저장했다.
    if (origin !== RESTORE_ORIGIN) this.storage.appendUpdate(update);
    this.pendingUpdateBytes += update.byteLength;
    this.pendingUpdateCount += 1;
    // 반영한 소켓(origin)을 뺀 나머지에 전달한다. 서버가 직접 바꾼 칸(set-meta)은 origin이 없어 모두에게 간다.
    const except = origin && typeof origin === "object" && "send" in origin ? (origin as RoomSocket) : null;
    // 바꾼 사람은 클라이언트가 아니라 연결 토큰의 사용자로 기록한다(저장 담당이 다른 사람이어도 버전 편집자가 맞게).
    if (except) this.noteContributor(except.getAttachment()?.userId, update, transaction);
    this.broadcast(encodeSyncUpdate(update), except);
    if (this.shouldCompact()) this.compact();
  }

  private shouldCompact(): boolean {
    if (this.pendingUpdateBytes >= ROOM_COMPACT_BYTES) return true;
    if (this.pendingUpdateCount >= ROOM_COMPACT_MAX_UPDATE_COUNT) return true;
    return (
      this.pendingUpdateCount >= ROOM_COMPACT_UPDATE_COUNT &&
      this.pendingUpdateBytes >= Math.max(ROOM_COMPACT_MIN_BYTES, this.snapshotBytes / 2)
    );
  }

  private noteContributor(userId: string | undefined, update: Uint8Array, transaction: Y.Transaction): void {
    if (!userId) return;
    // 실제로 바뀐 type·key로 판단한다(디코딩한 struct의 parent는 같은 칸을 다시 쓰면 비어 있다).
    // 저장 표시 같은 내부 meta 칸만 바뀐 update는 편집이 아니다. 지우기만 한 update도 바뀐 type이 있어 편집이다.
    const meta = transaction.doc.getMap(COLLAB_ROOM_META);
    const edited = [...transaction.changed].some(
      ([type, keys]) => (type as unknown) !== meta || [...keys].some((key) => key === null || !isNonContentMetaKey(key)),
    );
    if (!edited) return;
    const { structs } = Y.decodeUpdate(update);
    const own = { ...(this.contributorClocks[userId] ?? {}) };
    for (const struct of structs) {
      const client = String(struct.id.client);
      own[client] = Math.max(own[client] ?? 0, struct.id.clock + struct.length);
    }
    // 지우기는 state vector에 드러나지 않아 저장 스냅샷이 담았는지 알 수 없다. 닿을 수 없는 clock을 남겨
    // saved-upto로는 빼지 않고 room 상태와 같은 저장(setSavedSv)에서만 뺀다(과소 기록 방지).
    for (const client of transaction.deleteSet.clients.keys()) own[String(client)] = Number.MAX_SAFE_INTEGER;
    this.contributorClocks = { ...this.contributorClocks, [userId]: own };
    if (this.contributors.includes(userId)) return;
    this.contributors = [...this.contributors, userId];
    this.storage.setContributors?.(this.contributors, this.contributorClocks);
  }

  /** 저장한 스냅샷(sv)에 편집이 모두 들어간 사용자를 편집자 목록에서 뺀다(그 버전에 기록됐다). */
  private clearContributorsCoveredBy(sv: Uint8Array): void {
    if (this.contributors.length === 0) return;
    let saved: Map<number, number>;
    try {
      saved = Y.decodeStateVector(sv);
    } catch {
      return;
    }
    const remaining = this.contributors.filter((userId) => {
      const own = this.contributorClocks[userId];
      // 어디까지 바꿨는지 모르는 편집자는 room 상태와 같은 저장(setSavedSv)에서만 뺀다.
      if (!own || Object.keys(own).length === 0) return true;
      return Object.entries(own).some(([client, clock]) => (saved.get(Number(client)) ?? 0) < clock);
    });
    if (remaining.length === this.contributors.length) return;
    const clocks: ContributorClocks = {};
    for (const userId of remaining) if (this.contributorClocks[userId]) clocks[userId] = this.contributorClocks[userId];
    this.contributors = remaining;
    this.contributorClocks = clocks;
    this.storage.setContributors?.(remaining, clocks);
  }

  /** 마지막으로 받아들인 저장 뒤 내용을 바꾼 사용자. 저장 action이 버전 편집자로 쓴다. */
  readContributors(): string[] {
    this.load();
    return [...this.contributors];
  }

  /**
   * 열린 쓰기 연결 중 `userIds`의 것을 읽기로 내린다(관리자가 학생 편집을 막을 때). 토큰 갱신의 내리기와 같다:
   * 클라이언트에 mode를 알리고 저장 담당 자격을 거둔다. 새 연결은 토큰 발급이 D1 규칙으로 읽기를 준다.
   */
  downgradeUsers(userIds: readonly string[]): number {
    this.load();
    const targets = new Set(userIds);
    // 막은 시각을 남겨, 그 전에 받아 두었다가 뒤늦게 붙거나 갱신하는 쓰기 토큰도 읽기로 받는다.
    const at = this.now();
    const cutoff = at - COLLAB_LEASE_SECONDS * 1000 * 2;
    const next: Record<string, number> = {};
    for (const [userId, time] of Object.entries(this.downgradedAt)) if (time > cutoff) next[userId] = time;
    for (const userId of targets) next[userId] = at;
    this.downgradedAt = next;
    this.storage.setDowngradedAt?.(next);
    let count = 0;
    for (const socket of this.sockets()) {
      const attachment = socket.getAttachment();
      if (!attachment || attachment.mode !== "write" || !targets.has(attachment.userId)) continue;
      this.downgradeSocket(socket, attachment);
      count += 1;
    }
    return count;
  }

  /** 주어진 사용자의 열린 연결에 바로 새 토큰을 받게 한다(학생 편집을 다시 열었을 때 화면이 곧 편집으로 바뀌게). */
  refreshUsers(userIds: readonly string[]): number {
    this.load();
    const targets = new Set(userIds);
    // 다시 열었으니 막은 시각을 지운다(Worker와 DO 시계 차이로 다시 연 뒤 받은 토큰까지 읽기로 받지 않게).
    if (userIds.some((userId) => userId in this.downgradedAt)) {
      const next = { ...this.downgradedAt };
      for (const userId of userIds) delete next[userId];
      this.downgradedAt = next;
      this.storage.setDowngradedAt?.(next);
    }
    let count = 0;
    for (const socket of this.sockets()) {
      const attachment = socket.getAttachment();
      if (!attachment || !targets.has(attachment.userId)) continue;
      safeSend(socket, encodeControl({ t: "refresh" }));
      count += 1;
    }
    return count;
  }

  /** 막은 시각보다 먼저 발급된 쓰기 토큰인지. */
  private issuedBeforeDowngrade(userId: string, issuedAt: number): boolean {
    const at = this.downgradedAt[userId];
    return typeof at === "number" && issuedAt < at;
  }

  private downgradeSocket(socket: RoomSocket, attachment: RoomSocketAttachment): RoomSocketAttachment {
    const next: RoomSocketAttachment = { ...attachment, mode: "read", downgraded: true };
    socket.setAttachment(next);
    safeSend(socket, encodeControl({ t: "mode", mode: "read" }));
    // 저장 담당 자격을 거둔다(다른 사람 화면의 선출도 바뀐다).
    const changed: AwarenessDecoded[] = [];
    for (const [clientId, entry] of this.awareness) {
      if (entry.socket !== socket || entry.state === "null") continue;
      const state = sanitizeAwarenessState(entry.state, next);
      const clock = entry.clock + 1;
      this.awareness.set(clientId, { clock, state, socket });
      changed.push({ clientId, clock, state });
    }
    if (changed.length > 0) this.broadcast(encodeAwarenessMessage(changed), null);
    return next;
  }

  private compact(): void {
    if (!this.doc) return;
    const snapshot = Y.encodeStateAsUpdate(this.doc);
    this.storage.replaceWithSnapshot(snapshot);
    this.snapshotBytes = snapshot.byteLength;
    this.pendingUpdateBytes = 0;
    this.pendingUpdateCount = 0;
    // 편집자별 위치는 새 편집자가 생길 때만 적는다. 접을 때 함께 남겨 room이 메모리에서 내려가도 대부분 이어지게 한다.
    if (this.contributors.length > 0) this.storage.setContributors?.(this.contributors, this.contributorClocks);
  }

  /** 현재 저장 크기 추정(snapshot + 압축 전 update). */
  get storedBytes(): number {
    return this.snapshotBytes + this.pendingUpdateBytes;
  }

  get currentEpoch(): number {
    this.load();
    return this.epoch;
  }

  /** 첫 열기에 줄 지금 상태. 시드 전이면 state가 null이고, 상한보다 크면 전체가 null이다(연결 뒤 동기화로 받는다). */
  readState(maxBytes: number): { epoch: number; state: Uint8Array | null } | null {
    const { doc } = this.load();
    if (!doc.getMap(COLLAB_ROOM_META).has("seeded")) return { epoch: this.epoch, state: null };
    const state = Y.encodeStateAsUpdate(doc);
    return state.byteLength > maxBytes ? null : { epoch: this.epoch, state };
  }

  get isHolding(): boolean {
    return this.hold !== null;
  }

  private restoreAwarenessOwnership(sockets = this.sockets()): void {
    for (const socket of sockets) {
      const attachment = socket.getAttachment();
      for (const clientId of attachment?.awarenessClientIds ?? []) {
        if (this.awareness.has(clientId)) continue;
        const kept = attachment?.presence?.[String(clientId)];
        const state = kept && attachment ? sanitizeAwarenessState(kept.s, attachment) : "null";
        this.awareness.set(clientId, { clock: kept?.c ?? 0, state, socket });
      }
    }
  }

  /** 다른 소켓에 전달한다. lease가 지난 소켓은 받기만 하더라도 닫는다. */
  private broadcast(message: Uint8Array, except: RoomSocket | null): void {
    for (const socket of this.sockets()) {
      if (socket === except) continue;
      if (this.isExpired(socket)) {
        safeClose(socket, COLLAB_CLOSE_EXPIRED, "expired");
        continue;
      }
      safeSend(socket, message);
    }
  }

  private isExpired(socket: RoomSocket): boolean {
    const attachment = socket.getAttachment();
    return !attachment || this.now() > attachment.validUntil;
  }

  /** 가장 이른 lease 끝(ms). 조용한 소켓도 제때 닫도록 alarm에 쓴다. */
  nextDeadline(): number | null {
    let deadline: number | null = null;
    for (const socket of this.sockets()) {
      const until = socket.getAttachment()?.validUntil;
      if (typeof until === "number" && (deadline === null || until < deadline)) deadline = until;
    }
    return deadline;
  }

  /** lease가 지난 소켓을 닫는다(alarm). */
  sweepExpired(): void {
    for (const socket of this.sockets()) {
      if (this.isExpired(socket)) safeClose(socket, COLLAB_CLOSE_EXPIRED, "expired");
    }
    this.onDeadline?.(this.nextDeadline());
  }

  connect(socket: RoomSocket, input: RoomConnectInput): void {
    this.load();
    if (typeof input.lifecycle === "number") {
      if (input.lifecycle < this.epoch) {
        safeSend(socket, encodeControl({ t: "error", code: "stale" }));
        safeClose(socket, COLLAB_CLOSE_STALE, "stale");
        return;
      }
      // 아직 시드되지 않은 room은 지울 내용이 없으므로 D1 세대를 그대로 따른다(시드가 그 세대의 head로 채운다).
      // 시드된 room이 뒤처졌으면(복원 적용 전 action 중단) 토큰 route의 repair가 같은 문서에 복원을 적용한다.
      if (input.lifecycle > this.epoch && !this.isSeeded()) this.setEpoch(input.lifecycle);
    }
    const { doc } = this.load();
    const now = this.now();
    const mode = input.mode === "write" && this.issuedBeforeDowngrade(input.userId, input.leaseIat ?? 0) ? "read" : input.mode;
    socket.setAttachment({
      userId: input.userId,
      mode,
      key: input.key ?? "",
      connectedAt: now,
      validUntil: input.validUntil ?? now + COLLAB_LEASE_SECONDS * 1000,
      leaseIat: input.leaseIat ?? 0,
      awarenessClientIds: [],
      applied: 0,
    });
    safeSend(
      socket,
      encodeControl({ t: "hello", epoch: this.epoch, mode, seq: this.seq, ...(this.changedAt ? { changedAt: this.changedAt } : {}) }),
    );
    const encoder = encoding.createEncoder();
    encoding.writeVarUint(encoder, COLLAB_MESSAGE_SYNC);
    syncProtocol.writeSyncStep1(encoder, doc);
    safeSend(socket, encoding.toUint8Array(encoder));
    const live = Array.from(this.awareness.entries())
      .filter(([, entry]) => entry.state !== "null")
      .map(([clientId, entry]) => ({ clientId, clock: entry.clock, state: entry.state }));
    if (live.length > 0) safeSend(socket, encodeAwarenessMessage(live));
    this.onDeadline?.(this.nextDeadline());
  }

  message(socket: RoomSocket, data: Uint8Array): void {
    const attachment = socket.getAttachment();
    if (!attachment) {
      safeClose(socket, 1008, "no-session");
      return;
    }
    if (this.isExpired(socket)) {
      safeClose(socket, COLLAB_CLOSE_EXPIRED, "expired");
      return;
    }
    if (data.byteLength > COLLAB_MAX_MESSAGE_BYTES) {
      safeSend(socket, encodeControl({ t: "error", code: "too-large" }));
      safeClose(socket, COLLAB_CLOSE_TOO_LARGE, "too-large");
      return;
    }
    const { doc } = this.load();
    // 복원 update를 만드는 동안 받은 문서 변경은 큐에 두었다가 적용 뒤 같은 순서로 처리한다(입력·연결은 막지 않는다).
    if (this.hold && data.byteLength > 0 && data[0] === COLLAB_MESSAGE_SYNC && attachment.mode === "write") {
      this.hold.queue.push({ socket, data });
      return;
    }
    try {
      const decoder = decoding.createDecoder(data);
      const type = decoding.readVarUint(decoder);
      if (type === COLLAB_MESSAGE_SYNC) {
        this.handleSync(socket, attachment, decoder, doc);
      } else if (type === COLLAB_MESSAGE_AWARENESS) {
        this.handleAwareness(socket, attachment, decoder);
      } else if (type === COLLAB_MESSAGE_CONTROL) {
        const message = JSON.parse(decoding.readVarString(decoder)) as CollabClientControlMessage;
        if (!message || typeof message !== "object" || typeof message.t !== "string") throw new Error("bad control");
        this.handleClientControl(socket, attachment, message);
      } else {
        throw new Error("unknown message type");
      }
    } catch {
      safeSend(socket, encodeControl({ t: "error", code: "bad-message" }));
      safeClose(socket, 1007, "bad-message");
    }
  }

  private handleSync(
    socket: RoomSocket,
    attachment: RoomSocketAttachment,
    decoder: decoding.Decoder,
    doc: Y.Doc,
  ): void {
    const subtype = decoding.readVarUint(decoder);
    if (subtype === syncProtocol.messageYjsSyncStep1) {
      const encoder = encoding.createEncoder();
      encoding.writeVarUint(encoder, COLLAB_MESSAGE_SYNC);
      syncProtocol.readSyncStep1(decoder, encoder, doc);
      safeSend(socket, encoding.toUint8Array(encoder));
      return;
    }
    if (subtype !== syncProtocol.messageYjsSyncStep2 && subtype !== syncProtocol.messageYjsUpdate) {
      throw new Error("unknown sync message");
    }
    const update = decoding.readVarUint8Array(decoder);
    if (attachment.mode !== "write") {
      safeSend(socket, encodeControl({ t: "error", code: "read-only" }));
      return;
    }
    if (this.storedBytes + update.byteLength > COLLAB_MAX_ROOM_BYTES) {
      this.compact();
      if (this.storedBytes + update.byteLength > COLLAB_MAX_ROOM_BYTES) {
        safeSend(socket, encodeControl({ t: "error", code: "too-large" }));
        safeClose(socket, COLLAB_CLOSE_TOO_LARGE, "too-large");
        return;
      }
    }
    Y.applyUpdate(doc, update, socket);
    // 저장(appendUpdate)은 위 update 이벤트에서 끝났다. 받은 개수를 알려 클라이언트가 확인분을 갱신하게 한다.
    const applied = attachment.applied + 1;
    socket.setAttachment({ ...attachment, applied });
    safeSend(socket, encodeControl({ t: "ack", n: applied }));
  }

  private handleAwareness(socket: RoomSocket, attachment: RoomSocketAttachment, decoder: decoding.Decoder): void {
    const entries = decodeAwarenessUpdate(decoding.readVarUint8Array(decoder));
    const accepted: AwarenessDecoded[] = [];
    const owned = new Set(attachment.awarenessClientIds);
    for (const entry of entries) {
      const current = this.awareness.get(entry.clientId);
      // 다른 소켓이 쓰는 client id는 바꿀 수 없다(커서·저장 담당 위조 방지).
      if (current && current.socket !== socket) continue;
      if (current && entry.clock < current.clock) continue;
      const state = sanitizeAwarenessState(entry.state, attachment);
      this.awareness.set(entry.clientId, { clock: entry.clock, state, socket });
      owned.add(entry.clientId);
      accepted.push({ clientId: entry.clientId, clock: entry.clock, state });
    }
    const presence = keptPresence(attachment.presence, accepted);
    if (owned.size !== attachment.awarenessClientIds.length || presence !== attachment.presence) {
      socket.setAttachment({ ...attachment, awarenessClientIds: Array.from(owned), presence });
    }
    if (accepted.length === 0) return;
    this.broadcast(encodeAwarenessMessage(accepted), socket);
  }

  private handleClientControl(socket: RoomSocket, attachment: RoomSocketAttachment, message: CollabClientControlMessage): void {
    switch (message.t) {
      case "saved": {
        if (attachment.mode !== "write" || typeof message.sv !== "string") return;
        const sv = base64ToBytes(message.sv);
        // 저장한 내용이 지금 room 상태와 같을 때만 "저장됨"으로 기록한다.
        if (sv && bytesEqual(sv, roomSavedMarker(this.load().doc))) this.setSavedSv(sv);
        return;
      }
      case "saved-upto": {
        if (attachment.mode !== "write" || typeof message.sv !== "string") return;
        const sv = base64ToBytes(message.sv);
        if (sv) this.clearContributorsCoveredBy(sv);
        return;
      }
      case "renew": {
        if (typeof message.token !== "string" || !this.verifyRenew) return;
        void this.renew(socket, message.token);
        return;
      }
      default:
        throw new Error("unknown control");
    }
  }

  private async renew(socket: RoomSocket, token: string): Promise<void> {
    const before = socket.getAttachment();
    if (!before || !this.verifyRenew) return;
    const claims = await this.verifyRenew(token, before.key).catch(() => null);
    const attachment = socket.getAttachment();
    if (!claims || !attachment || claims.u !== attachment.userId || claims.k !== attachment.key) return;
    // 더 새 토큰만 받는다. 같은 토큰을 다시 보내 lease를 늘릴 수 없다.
    if (claims.i <= attachment.leaseIat) return;
    if (this.isExpired(socket)) {
      safeClose(socket, COLLAB_CLOSE_EXPIRED, "expired");
      return;
    }
    if (typeof claims.e === "number" && claims.e < this.currentEpoch) {
      // D1보다 앞선 room 세대는 생기지 않는다. 옛 토큰이면 닫고 새 토큰으로 다시 붙게 한다.
      safeClose(socket, COLLAB_CLOSE_STALE, "stale");
      return;
    }
    // 정상 복원 중에는 같은 doc으로 반영을 기다린다. 적용 없이 준비 시간이 지났다면
    // 새 연결의 토큰 발급에서 D1 기준으로 room을 복구한다.
    if (typeof claims.e === "number" && claims.e > this.currentEpoch &&
        !this.hold && (!this.intent || this.now() - this.intent.at >= ROOM_RESTORE_INTENT_MS)) {
      safeClose(socket, COLLAB_CLOSE_STALE, "stale");
      return;
    }
    const renewed: RoomSocketAttachment = { ...attachment, validUntil: claims.l * 1000, leaseIat: claims.i };
    socket.setAttachment(renewed);
    const renewedMode = claims.m === "write" && this.issuedBeforeDowngrade(attachment.userId, claims.i) ? "read" : claims.m;
    if (attachment.mode === "write" && renewedMode === "read") this.downgradeSocket(socket, renewed);
    this.onDeadline?.(this.nextDeadline());
  }

  private setSavedSv(sv: Uint8Array | null): void {
    this.savedSv = sv;
    this.storage.setSavedSv?.(sv);
    // 받아들인 저장은 지금 room 상태와 같다: 그때까지 바꾼 사람은 그 버전에 기록됐다.
    if (sv && this.contributors.length > 0) {
      this.contributors = [];
      this.contributorClocks = {};
      this.storage.setContributors?.([], {});
    }
  }

  /** room 상태가 마지막 저장과 같은지(또는 아직 비어 있는지). */
  private isClean(): boolean {
    const { doc } = this.load();
    if (doc.store.clients.size === 0) return true;
    return bytesEqual(this.savedSv, roomSavedMarker(doc));
  }

  private isSeeded(): boolean {
    return this.load().doc.getMap("meta").has("seeded");
  }

  private setEpoch(epoch: number): void {
    this.epoch = epoch;
    this.storage.setEpoch?.(epoch);
  }

  private setIntent(intent: RestoreIntent | null): void {
    this.intent = intent;
    this.storage.setRestoreIntent?.(intent);
  }

  /**
   * 복원 준비: 지금 상태를 기준 S로 영속화하고 돌려준다. 입력·연결은 막지 않는다.
   * 다른 복원이 진행 중이면(기록이 아직 새것) busy.
   */
  restoreBegin(id: string): RestoreBeginResult {
    const { doc } = this.load();
    const now = this.now();
    if ((this.intent && this.intent.id !== id && now - this.intent.at < ROOM_RESTORE_INTENT_MS) || (this.hold && this.hold.id !== id)) {
      return { ok: false, reason: "busy" };
    }
    // 같은 작업의 재시도는 처음 남긴 기준 S를 그대로 쓴다(그 사이 입력이 기준에 들어가 복원에서 지워지지 않게).
    if (this.intent?.id === id) {
      return { ok: true, state: this.intent.base, clean: this.isClean(), seeded: this.isSeeded(), lifecycle: this.epoch };
    }
    const state = Y.encodeStateAsUpdate(doc);
    this.setIntent({ id, at: now, base: state });
    return { ok: true, state, clean: this.isClean(), seeded: this.isSeeded(), lifecycle: this.epoch };
  }

  /** 복원 준비를 취소한다(복원하지 않기로 함). 같은 id일 때만. */
  restoreAbort(id: string): void {
    this.load();
    if (this.intent?.id === id) this.setIntent(null);
    if (this.hold?.id === id) this.releaseHold();
  }

  /**
   * 복원 update를 만들 지금 상태 C를 돌려주고, 적용할 때까지(최대 ROOM_RESTORE_HOLD_MS) 들어오는 update를 큐에 보관한다.
   * 기준은 남아 있는 복원 기록(repair는 중단된 action의 기록을 이어받는다), 없으면 C다.
   */
  restoreHold(id: string): RestoreHoldResult {
    const { doc } = this.load();
    if (this.hold && this.hold.id !== id) return { ok: false, reason: "busy" };
    if (this.hold) clearTimeout(this.hold.timer);
    const queue = this.hold?.queue ?? [];
    this.holdSeq += 1;
    const hold: RestoreHold = {
      id,
      token: `${this.now()}-${this.holdSeq}`,
      queue,
      timer: setTimeout(() => {
        if (this.hold === hold) this.releaseHold();
      }, ROOM_RESTORE_HOLD_MS),
    };
    this.hold = hold;
    const base = this.intent ? this.intent.base : null;
    return { ok: true, state: Y.encodeStateAsUpdate(doc), base, lifecycle: this.epoch, seeded: this.isSeeded(), token: hold.token };
  }

  /**
   * 복원 update를 적용한다. hold가 이 id로 유효하고 target이 지금 lifecycle보다 클 때만:
   * 모든 소켓에 `restored`를 알린 뒤 update·lifecycle·기록 삭제를 한 transaction으로 저장·전달하고 큐를 배출한다.
   * target이 같거나 작으면(이미 적용) 적용하지 않고 성공으로 끝낸다.
   */
  restoreApply(id: string, target: number, update: Uint8Array, token?: string): RestoreApplyResult {
    const { doc } = this.load();
    if (!this.hold || this.hold.id !== id || (token !== undefined && token !== this.hold.token)) return { ok: false, reason: "expired" };
    if (!Number.isSafeInteger(target) || target <= this.epoch) {
      this.setIntent(null);
      this.releaseHold();
      return { ok: true, applied: false, lifecycle: this.epoch };
    }
    // 먼저 저장(update·lifecycle·기록 삭제를 한 transaction)하고, 성공한 뒤에만 메모리·소켓에 반영한다.
    // 저장이 실패하면 메모리 doc·세대는 그대로라 재시도가 같은 조건으로 다시 적용한다.
    const persist = () => {
      if (update.byteLength > 0) this.storage.appendUpdate(update);
      this.storage.setEpoch?.(target);
      this.storage.setRestoreIntent?.(null);
    };
    if (this.storage.transact) this.storage.transact(persist);
    else persist();
    this.epoch = target;
    this.intent = null;
    const base = encodeStateVectorBase64(doc);
    // 시드 전 room(빈 update)은 문서가 바뀌지 않는다. 세대만 알려(empty) 시드가 새 세대 head로 이어지게 한다.
    this.broadcast(encodeControl({ t: "restored", id, lifecycle: target, base, ...(update.byteLength === 0 ? { empty: true } : {}) }), null);
    if (update.byteLength > 0) Y.applyUpdate(doc, update, RESTORE_ORIGIN);
    this.releaseHold();
    return { ok: true, applied: true, lifecycle: target };
  }

  private releaseHold(): void {
    const hold = this.hold;
    if (!hold) return;
    clearTimeout(hold.timer);
    this.hold = null;
    for (const entry of hold.queue) this.message(entry.socket, entry.data);
  }

  /** 소켓이 닫히면 그 소켓의 커서를 다른 사람 화면에서 지운다. 마지막 연결이면 메모리 상태를 내려놓는다. */
  disconnect(socket: RoomSocket): void {
    // 휴면 복귀 후 첫 이벤트가 close/error이면 닫힌 소켓은 목록에서 이미 제외됐을 수 있다.
    if (!this.doc) this.restoreAwarenessOwnership([socket]);
    const removed: AwarenessDecoded[] = [];
    for (const [clientId, entry] of this.awareness) {
      if (entry.socket !== socket) continue;
      this.awareness.delete(clientId);
      removed.push({ clientId, clock: entry.clock + 1, state: "null" });
    }
    if (removed.length > 0) this.broadcast(encodeAwarenessMessage(removed), socket);
    if (this.hold) this.hold.queue = this.hold.queue.filter((entry) => entry.socket !== socket);
    if (this.sockets().every((other) => other === socket) && !this.hold) this.destroy();
  }

  /** 메모리 상태를 정리한다(다음 연결에서 저장소로부터 다시 읽는다). */
  destroy(): void {
    this.doc?.destroy();
    this.doc = null;
    this.awareness.clear();
  }

  private resetTo(nextEpoch: number, except: RoomSocket | null = null): number {
    if (this.hold) {
      clearTimeout(this.hold.timer);
      this.hold = null;
    }
    this.intent = null;
    this.storage.reset(nextEpoch);
    this.destroy();
    this.epoch = nextEpoch;
    this.savedSv = null;
    this.contributors = [];
    this.contributorClocks = {};
    this.snapshotBytes = 0;
    this.pendingUpdateBytes = 0;
    this.pendingUpdateCount = 0;
    const message = encodeControl({ t: "reset", epoch: nextEpoch });
    for (const socket of this.sockets()) {
      if (socket === except) continue;
      safeSend(socket, message);
      safeClose(socket, COLLAB_CLOSE_RESET, "reset");
    }
    return nextEpoch;
  }

  /** 저장 상태를 지우고 epoch를 올린 뒤 모든 연결에 알리고 닫는다(lifecycle이 없는 가이드·작성본). */
  reset(): number {
    this.load();
    return this.resetTo(this.epoch + 1);
  }

  /** 연결을 모두 닫는다. keep이면 상태를 보존한다(휴지통 — 복구하면 그대로 이어진다). */
  closeAll(keep: boolean): void {
    this.load();
    if (!keep) {
      this.resetTo(this.epoch + 1);
      return;
    }
    for (const socket of this.sockets()) safeClose(socket, COLLAB_CLOSE_GONE, "gone");
  }

  /** room 밖에서 바뀐 칸을 room에 반영한다. 아직 시드되지 않은 room은 건드리지 않는다(시드가 새 head를 읽는다). */
  setMeta(field: string, value: string, epoch?: number, version?: number): boolean {
    const { doc } = this.load();
    // 늦게 도착한 옛 세대의 변경(복원 전 날짜 이동)은 새 세대에 적용하지 않는다.
    if (typeof epoch === "number" && epoch !== this.epoch) return false;
    const meta = doc.getMap("meta");
    if (!meta.has("seeded")) return false;
    // 같은 세대 안에서도 늦게 도착한 옛 변경은 무시한다: 그 칸의 마지막 반영 version과 저장 담당이 알린 head version보다 새 것만.
    const versionKey = `${field}${COLLAB_META_VERSION_SUFFIX}`;
    if (typeof version === "number") {
      const fieldVersion = meta.get(versionKey);
      const headVersion = meta.get("headVersion");
      if ((typeof fieldVersion === "number" && version <= fieldVersion) || (typeof headVersion === "number" && version < headVersion)) {
        return false;
      }
    }
    if (meta.get(field) === value && typeof version !== "number") return true;
    const wasClean = this.isClean();
    doc.transact(() => {
      meta.set(field, value);
      if (typeof version === "number") meta.set(versionKey, version);
    }, null);
    // D1에 이미 반영된 값이므로, 저장된 상태였다면 그대로 저장된 상태로 둔다.
    if (wasClean) this.setSavedSv(roomSavedMarker(doc));
    return true;
  }

  /** 알림 room: 순번을 올리고 모두에게 알린다. */
  notify(): number {
    this.load();
    this.seq += 1;
    this.changedAt = this.now();
    this.storage.setSeq?.(this.seq, this.changedAt);
    this.broadcast(encodeControl({ t: "changed", seq: this.seq }), null);
    return this.seq;
  }
}

/** WebSocket close 코드는 1005·1006 같은 예약 코드를 다시 보낼 수 없다. */
export function normalizeCloseCode(code: number): number {
  if (code === 1000 || (code >= 3000 && code <= 4999)) return code;
  if (code >= 1001 && code <= 1014 && code !== 1004 && code !== 1005 && code !== 1006) return code;
  return 1000;
}
