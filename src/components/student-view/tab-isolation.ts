import { STUDENT_VIEW_ERROR_DIGEST, STUDENT_VIEW_HEADER, withStudentView } from "@/lib/student-view";

/** 이 탭에서 저장이 거절됐다. 위쪽 띠가 이유를 알린다. */
export const STUDENT_VIEW_BLOCKED_EVENT = "portal:student-view-blocked";

type Isolation = { studentId: string; storage: boolean; undo: () => void };
let current: Isolation | null = null;

function sameOrigin(url: string): boolean {
  try {
    return new URL(url, window.location.href).origin === window.location.origin;
  } catch {
    return false;
  }
}

/**
 * 같은 사이트로 보내는 모든 fetch(RSC·server action·API)에 보기 표시를 붙인다. 서버는 이 표시가 하나라도 있으면
 * 보기 전용으로 보므로, 주소에서 표시가 빠진 요청이 관리자 권한으로 실행되지 않는다.
 */
function markRequests(studentId: string): () => void {
  const original = window.fetch;
  const marked: typeof fetch = async (input, init) => {
    const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
    if (!sameOrigin(url)) return original.call(window, input, init);
    const headers = new Headers(init?.headers ?? (typeof input === "object" && "headers" in input ? input.headers : undefined));
    headers.set(STUDENT_VIEW_HEADER, studentId);
    const response = await original.call(window, input, { ...init, headers });
    if (headers.has("next-action")) {
      void response.clone().text().then((body) => {
        if (body.includes(STUDENT_VIEW_ERROR_DIGEST)) window.dispatchEvent(new Event(STUDENT_VIEW_BLOCKED_EVENT));
      }).catch(() => undefined);
    }
    return response;
  };
  window.fetch = marked;
  return () => { if (window.fetch === marked) window.fetch = original; };
}

/**
 * localStorage·sessionStorage 쓰기를 이 문서의 메모리에만 둔다. 읽기는 메모리에 없으면 실제 저장소를 본다.
 * 다른 탭의 초안·작업 배치·푸시 소유자는 그대로 남고 storage event도 생기지 않는다.
 */
function keepStorageInMemory(isolation: Isolation): () => void {
  const prototype = Object.getPrototypeOf(window.localStorage) as Storage;
  const { getItem, setItem, removeItem, clear } = prototype;
  const memory = new Map<Storage, Map<string, string | null>>([
    [window.localStorage, new Map()],
    [window.sessionStorage, new Map()],
  ]);
  const layer = (storage: Storage) => isolation.storage ? memory.get(storage) : undefined;
  prototype.getItem = function (key) {
    const values = layer(this);
    return values?.has(String(key)) ? values.get(String(key))! : getItem.call(this, key);
  };
  prototype.setItem = function (key, value) {
    const values = layer(this);
    if (values) values.set(String(key), String(value));
    else setItem.call(this, key, value);
  };
  prototype.removeItem = function (key) {
    const values = layer(this);
    if (values) values.set(String(key), null);
    else removeItem.call(this, key);
  };
  prototype.clear = function () {
    const values = layer(this);
    if (!values) { clear.call(this); return; }
    for (let index = 0; index < this.length; index += 1) values.set(this.key(index)!, null);
    for (const key of values.keys()) values.set(key, null);
  };
  return () => Object.assign(prototype, { getItem, setItem, removeItem, clear });
}

/** 공동 편집 기기 보관(IndexedDB)을 열거나 지우지 않는다. 읽는 쪽은 이미 "저장소를 쓸 수 없음"을 다룬다. */
function closeDeviceDatabases(isolation: Isolation): () => void {
  if (typeof IDBFactory === "undefined") return () => {};
  const prototype = IDBFactory.prototype;
  const { open, deleteDatabase } = prototype;
  const refuse = () => { throw new DOMException("학생 시선에서는 기기 저장소를 쓰지 않습니다.", "SecurityError"); };
  prototype.open = function (...args) { return isolation.storage ? refuse() : open.apply(this, args); };
  prototype.deleteDatabase = function (name) { return isolation.storage ? refuse() : deleteDatabase.call(this, name); };
  return () => Object.assign(prototype, { open, deleteDatabase });
}

/** 라우터를 거치지 않는 링크(새 탭·파일 열기)도 누르기 직전에 표시를 붙인다. */
function markLinks(studentId: string): () => void {
  const mark = (event: Event) => {
    const link = event.target instanceof Element ? event.target.closest("a[href]") : null;
    if (!(link instanceof HTMLAnchorElement) || link.origin !== window.location.origin || link.hasAttribute("download")) return;
    const path = `${link.pathname}${link.search}${link.hash}`;
    const next = withStudentView(path, studentId);
    if (next !== path && !link.getAttribute("href")!.startsWith("#")) link.setAttribute("href", next);
  };
  const events = ["click", "auxclick", "contextmenu"] as const;
  for (const name of events) document.addEventListener(name, mark, true);
  return () => { for (const name of events) document.removeEventListener(name, mark, true); };
}

/** 보기 탭의 문서 전체를 격리한다. 켜기·학생 바꾸기·돌아가기가 전체 문서 이동이라 이 문서가 끝날 때까지 유지한다. */
export function isolateStudentViewTab(studentId: string): void {
  if (typeof window === "undefined" || current) return;
  const isolation: Isolation = { studentId, storage: true, undo: () => {} };
  current = isolation;
  const undo = [markRequests(studentId), keepStorageInMemory(isolation), closeDeviceDatabases(isolation), markLinks(studentId)];
  isolation.undo = () => { for (const run of undo.reverse()) run(); };
}

/**
 * `work`가 도는 동안만 실제 저장소를 쓴다(동기 작업만). 로그아웃 잠금은 다른 탭이 봐야 하지만, 답을 기다리는 동안
 * 이 탭의 다른 저장까지 기기에 닿으면 안 된다. 보기 탭이 아니면 그대로 실행한다.
 */
export function withDeviceStorage<T>(work: () => T): T {
  if (!current?.storage) return work();
  current.storage = false;
  try {
    return work();
  } finally {
    current.storage = true;
  }
}

/** 로그아웃이 확정됐다. 이 기기에 남은 관리자 정보를 실제로 정리하도록 저장소 격리를 푼다. 이 문서는 곧 로그인 화면으로 떠난다. */
export function releaseStudentViewStorage(): void {
  if (current) current.storage = false;
}

/** test가 다음 문서처럼 다시 시작할 때만 쓴다. */
export function resetStudentViewTab(): void {
  current?.undo();
  current = null;
}
