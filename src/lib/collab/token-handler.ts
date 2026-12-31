import { authorizeCollabRequest, type CollabActor, type CollabDocumentLoaders } from "./authorize";
import { COLLAB_TOKEN_TTL_SECONDS, COLLAB_WS_PATH_PREFIX } from "./protocol";
import { signCollabToken } from "./token";
import type { CollabRoomState } from "./worker-route";

/**
 * `POST /api/collab/token` 처리. 세션·문서 권한을 확인한 뒤 짧은 연결 토큰을 준다.
 * 공동 편집 binding이 없는 환경(next dev)은 `{ collab: false }`로 혼자 모드를 알린다.
 */
/** 커서에 보일 이름과 색을 정하는 본인 정보. */
export type CollabIdentity = { userId: string; displayName: string };

export type CollabTokenResponse =
  | ({ collab: true; key: string; mode: "read" | "write"; token: string; path: string; expiresIn: number; room?: CollabRoomState } & CollabIdentity)
  | ({ collab: false; key: string; mode: "read" | "write" } & CollabIdentity);

export type CollabTokenHandlerDeps = {
  getActor(): Promise<(CollabActor & { displayName: string }) | null>;
  loaders: CollabDocumentLoaders;
  /** 학생 시선(보기 전용) 요청인지. room에 붙이지도 고치지도 않고 읽기만 알린다. */
  isReadOnly?(): Promise<boolean>;
  trackStudentEditing?(studentId: string, key: string): Promise<void>;
  getSecret(): string | undefined;
  isCollabAvailable(): boolean;
  isNotePaneEnabled?(): boolean;
  isWorkDocumentEnabled?(actor: CollabActor): boolean;
  /**
   * 권한 확인 뒤, room이 D1 lifecycle보다 뒤처졌으면(복원 commit 뒤 room 적용 전에 action이 끝남) 같은 문서에 복원을 다시 적용한다.
   * 실패해도 토큰은 준다(옛 lifecycle 저장은 거부되고 다음 발급이 다시 시도한다).
   */
  repairRoom?(key: string, lifecycle: number): Promise<void>;
  /** 이 기기에 보관본이 없는 첫 열기(`withState`)에 줄 room 상태. 권한을 확인한 뒤에만 부른다. */
  readRoomState?(key: string): Promise<CollabRoomState | null>;
};

const MAX_BODY_BYTES = 4096;

function json(body: unknown, status: number): Response {
  return Response.json(body, { status, headers: { "cache-control": "no-store" } });
}

export function createCollabTokenHandler(deps: CollabTokenHandlerDeps) {
  return async function POST(request: Request): Promise<Response> {
    const actor = await deps.getActor();
    if (!actor) return json({ error: "UNAUTHORIZED" }, 401);
    const origin = request.headers.get("Origin");
    if (origin && origin !== new URL(request.url).origin) return json({ error: "FORBIDDEN" }, 403);
    const raw = await request.text();
    if (raw.length > MAX_BODY_BYTES) return json({ error: "BAD_REQUEST" }, 400);
    let body: unknown;
    try {
      body = JSON.parse(raw);
    } catch {
      return json({ error: "BAD_REQUEST" }, 400);
    }
    if (!body || typeof body !== "object") return json({ error: "BAD_REQUEST" }, 400);
    const { key, createNote, renew, notePane, workDocument, withState } = body as {
      key?: unknown; createNote?: unknown; renew?: unknown; notePane?: unknown; workDocument?: unknown; withState?: unknown;
    };
    const readOnly = await deps.isReadOnly?.() === true;
    if (readOnly && (createNote !== undefined || (typeof key === "string" && key.startsWith("draft:")))) {
      return json({ error: "NOT_FOUND_OR_FORBIDDEN" }, 403);
    }
    const result = await authorizeCollabRequest(actor, { key, createNote, notePane }, deps.loaders);
    if (!result.ok) {
      if (result.reason === "BAD_REQUEST") return json({ error: "BAD_REQUEST" }, 400);
      // 휴지통: 열린 편집기는 그 자리에서 기다렸다가 되살리면 같은 문서로 다시 붙는다.
      if (result.reason === "TRASHED") return json({ error: "TRASHED" }, 410);
      return json({ error: "NOT_FOUND_OR_FORBIDDEN" }, 403);
    }
    // 진입을 끄면 이미 열린 보조 room은 다음 발급 때 읽기 권한으로 내려간다.
    const disabledPane = notePane === true && deps.isNotePaneEnabled?.() === false;
    const disabledWorkDocument = workDocument === true && deps.isWorkDocumentEnabled?.(actor) === false;
    const mode = readOnly || disabledPane || disabledWorkDocument ? "read" : result.mode;
    const secret = deps.getSecret();
    if (readOnly || !deps.isCollabAvailable() || !secret) {
      const response: CollabTokenResponse = {
        collab: false,
        key: result.key,
        mode,
        userId: actor.id,
        displayName: actor.displayName,
      };
      return json(response, 200);
    }
    // 연결 중 갱신(renew)은 room 점검을 건너뛴다: 1분마다 room을 한 번 더 부르지 않게 한다. 뒤처진 room은 저장이
    // 세대 불일치로 거부되면 클라이언트가 새로 붙고, 그 첫 발급이 고친다.
    const lifecycle = result.lifecycle ?? 0;
    const current = renew !== true && withState === true && deps.readRoomState
      ? await deps.readRoomState(result.key).catch(() => null)
      : null;
    // room이 D1 세대와 맞을 때만 상태를 싣는다. 뒤처졌으면 고치기만 하고 연결 뒤 동기화로 받는다.
    const room = current && current.epoch >= lifecycle ? current : undefined;
    if (renew !== true && !room && lifecycle > 0 && deps.repairRoom) {
      await deps.repairRoom(result.key, lifecycle).catch(() => undefined);
    }
    if (!actor.isAdmin && mode === "write") await deps.trackStudentEditing?.(actor.id, result.key);
    const token = await signCollabToken(
      { key: result.key, userId: actor.id, mode, lifecycle: result.lifecycle },
      secret,
    );
    const response: CollabTokenResponse = {
      collab: true,
      key: result.key,
      mode,
      token,
      path: `${COLLAB_WS_PATH_PREFIX}${encodeURIComponent(result.key)}`,
      expiresIn: COLLAB_TOKEN_TTL_SECONDS,
      ...(room ? { room } : {}),
      userId: actor.id,
      displayName: actor.displayName,
    };
    return json(response, 200);
  };
}
