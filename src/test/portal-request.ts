/**
 * 요청 하나를 실제 경로로 보낸다: proxy(Auth.js + 주소 규칙) → Next 요청 저장소(headers·cookies) → 부른 action·query.
 * 로그인은 실제로 서명한 session cookie이고, DB는 `getCloudflareContext()`가 주는 격리 D1을 `createDbContext()`가 읽는다.
 */
import "next/dist/server/node-environment-baseline";
import { encode } from "@auth/core/jwt";
import { eq } from "drizzle-orm";
import { NextRequest, type NextFetchEvent } from "next/server";
import { createRequestStoreForAPI } from "next/dist/server/async-storage/request-store";
import { workAsyncStorage, type WorkStore } from "next/dist/server/app-render/work-async-storage.external";
import { workUnitAsyncStorage } from "next/dist/server/app-render/work-unit-async-storage.external";
import { profiles } from "@/db/schema";
import { credentialFingerprint } from "@/lib/credential-fingerprint";
import type { IsolatedPortalD1 } from "@/test/isolated-d1";

export const ORIGIN = "http://localhost:3000";
const SECRET = "integration-test-secret-integration-test-secret";
const COOKIE = "authjs.session-token";
process.env.AUTH_SECRET = SECRET;
process.env.AUTH_URL = ORIGIN;
process.env.AUTH_TRUST_HOST = "true";

/** OpenNext가 요청마다 주는 Worker 환경 자리. */
export function setWorkerEnv(env: Record<string, unknown> | null): void {
  const slot = Symbol.for("__cloudflare-context__");
  const target = globalThis as unknown as Record<symbol, unknown>;
  if (env) target[slot] = { env, ctx: { waitUntil: (task: Promise<unknown>) => { void task; } }, cf: {} };
  else delete target[slot];
}

export async function seedLogin(db: IsolatedPortalD1["db"], id: string, role: "admin" | "student"): Promise<string> {
  const passwordHash = `hash-${id}`;
  await db.insert(profiles).values({ id, email: `${id}@example.test`, displayName: id, role, passwordHash });
  const token = await encode({
    salt: COOKIE,
    secret: SECRET,
    token: { sub: id, name: id, email: `${id}@example.test`, role, credentialFingerprint: credentialFingerprint(passwordHash) },
  });
  return `${COOKIE}=${token}`;
}

export async function archive(db: IsolatedPortalD1["db"], id: string): Promise<void> {
  await db.update(profiles).set({ accountStatus: "ARCHIVED" }).where(eq(profiles.id, id));
}

export type PortalRequest = { cookie: string; path?: string; method?: string; headers?: Record<string, string> };

/** proxy만 지난 응답(redirect 확인용). */
export async function throughProxy({ cookie, path = "/dashboard/student", method = "POST", headers = {} }: PortalRequest): Promise<{ response: Response; headers: Headers }> {
  const { default: proxy } = await import("@/proxy");
  const incoming = new Headers({ host: new URL(ORIGIN).host, cookie, ...headers });
  const response = await proxy(new NextRequest(new URL(path, ORIGIN), { method, headers: incoming }), {} as NextFetchEvent) ?? new Response(null);
  // Next는 proxy가 바꾼 요청 header를 응답 header에 실어 앱으로 넘긴다.
  const overridden = response.headers.get("x-middleware-override-headers");
  const forwarded = overridden === null ? incoming : new Headers();
  for (const name of overridden?.split(",") ?? []) {
    const value = response.headers.get(`x-middleware-request-${name}`);
    if (value !== null) forwarded.set(name, value);
  }
  return { response, headers: forwarded };
}

/** `skipProxy`: proxy가 지나지 않는 route(`/api/collab/token`). 끝난 뒤 실행할 일(`after`)도 같은 요청 안에서 마친다. */
export async function portalRequest<T>(request: PortalRequest, run: (headers: Headers) => Promise<T>, { skipProxy = false } = {}): Promise<T> {
  const passed = skipProxy
    ? new Headers({ host: new URL(ORIGIN).host, cookie: request.cookie, ...request.headers })
    : await throughProxy(request).then(({ response, headers }) => {
      if (response.headers.get("location")) throw new Error(`redirect: ${response.headers.get("location")}`);
      return headers;
    });
  const url = new URL(request.path ?? "/dashboard/student", ORIGIN);
  const store = createRequestStoreForAPI(
    new NextRequest(url, { method: request.method ?? "POST", headers: passed }),
    { pathname: url.pathname, search: url.search } as never, undefined as never, undefined, undefined as never, undefined,
  );
  const later: (() => Promise<unknown>)[] = [];
  const work = {
    route: url.pathname, incrementalCache: {}, pendingRevalidatedTags: [], isStaticGeneration: false,
    afterContext: { after: (task: () => Promise<unknown>) => { later.push(task); } },
  } as unknown as WorkStore;
  return workAsyncStorage.run(work, () => workUnitAsyncStorage.run(store, async () => {
    const result = await run(passed);
    for (const task of later) await task();
    return result;
  }));
}
