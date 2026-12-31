import { resolvePortalLocation } from "@/lib/portal-location";
import type { AppRole } from "../navigation";

export const RETAINED_TAB_LIMIT = 6;
export const OPEN_TAB_LIMIT = 8;
export const GUIDE_ROOT = "/dashboard/guide";
export type TabId = `work-${number}`;
export type TabKey = "guide" | "community" | "qna" | "memo-board" | "new-note-picker" | "new-post" |
  "surveys" | "new-survey" | `survey:${string}` | `survey-edit:${string}` |
  `note:${string}` | `post:${string}` | `thread:${string}` | `new-note:${string}` |
  `guide-edit:${string}` | `history:${string}` | `trash:${string}` | `day-memo:${string}` |
  `home:${string}` | "records" | "my-notes" | "digging" | "drafts" | "new-question" | `analysis:${string}` |
  `admin:${string}` | `student:${string}` | `archived-student:${string}` | `member-student:${string}` | `submission:${string}`;

export type WorkFlags = { member?: boolean; guideClosed?: boolean; role?: AppRole; documents?: boolean; memos?: boolean; admin?: boolean };

/** 마지막 탭을 닫으면 돌아가는, 탭 없이도 보이는 첫 화면. */
export const WORK_HOME: Readonly<Record<AppRole, { resource: TabKey; href: string; searches: readonly string[] }>> = {
  admin: { resource: "admin:work", href: "/dashboard/admin", searches: ["", "?section=work"] },
  student: { resource: "home:today", href: "/dashboard/student", searches: ["", "?section=today"] },
};

const STUDENT_SCREENS: Readonly<Record<string, TabKey>> = {
  "/dashboard/student/notes": "my-notes",
  "/dashboard/student/notes/new": "new-note:me",
  "/dashboard/student/digging": "digging",
  "/dashboard/drafts": "drafts",
  "/dashboard/qna/new": "new-question",
  "/community/new": "new-post",
};

/** 학생에게만 있는 화면과, 학생이 열 수 없어 탭으로도 만들지 않는 화면을 먼저 가른다. undefined면 공용 규칙을 따른다. */
function studentResource(path: string, search?: string): TabKey | null | undefined {
  if (path === "/dashboard/student") {
    const query = new URLSearchParams(search);
    const { section, view } = resolvePortalLocation("student", { section: query.get("section") ?? undefined, view: query.get("view") ?? undefined });
    return section === "today" ? "home:today" : view === "assignments" || view === "curriculum" ? `home:${view}` : "home:calendar";
  }
  if (Object.hasOwn(STUDENT_SCREENS, path)) return STUDENT_SCREENS[path];
  const submission = decodeSegment(/^\/dashboard\/student\/assignments\/([^/]+)$/u.exec(path)?.[1]);
  if (submission) return `submission:${submission}`;
  const analysis = decodeSegment(/^\/dashboard\/student\/assignments\/analysis\/([^/]+)$/u.exec(path)?.[1]);
  if (analysis) return `analysis:${analysis}`;
  // 관리자 화면, 지난 노트 저장본, 가이드 편집·이력·휴지통, 설문 만들기·고치기.
  if (/^\/dashboard\/admin(?:\/|$)|^\/dashboard\/notes\/[^/]+\/snapshot$|^\/dashboard\/guide\/(?:trash$|[^/]+\/)|^\/community\/surveys\/(?:new$|[^/]+\/edit$)/u.test(path)) return null;
  return undefined;
}

export function workResource(href: string, { role = "admin", member, guideClosed, documents = false, memos = false, admin = false }: WorkFlags = {}): TabKey | null {
  const [pathname = "", search] = href.split("#", 1)[0]!.split("?");
  const path = pathname.replace(/\/$/u, "");
  if (role === "student") {
    if (member) {
      if (path === "/dashboard/records") return "records";
      if (path === "/dashboard/student") {
        const params = new URLSearchParams(search);
        for (const [key, value] of params) {
          if (key !== "notice" && key !== "notifications" && !(key === "section" && value === "today")) return null;
        }
        return "home:today";
      }
      if (path !== "/dashboard/drafts" && path !== "/community" && !path.startsWith("/community/") &&
          (guideClosed || !(path === GUIDE_ROOT || path.startsWith(GUIDE_ROOT + "/")))) return null;
    }
    const own = studentResource(path, search);
    if (own !== undefined) return own;
    admin = memos = false;
  }
  if (admin) {
    if (path === "/dashboard/admin") {
      const section = resolvePortalLocation("admin", { section: new URLSearchParams(search).get("section") ?? undefined }).section;
      return `admin:${section}`;
    }
    const index = /^\/dashboard\/admin\/(digging|notes|operations|categories|calendar-sync)$/u.exec(path)?.[1];
    if (index && !(index === "calendar-sync" && ["google", "message"].some((key) => new URLSearchParams(search).has(key)))) return `admin:${index}`;
    if (path === "/dashboard/drafts") return "admin:drafts";
    if (path === "/dashboard/admin/assignments") return "admin:assignments";
    if (path === "/dashboard/admin/assignments/new") return "admin:assignment-picker";
    const submission = decodeSegment(/^\/dashboard\/student\/assignments\/([^/]+)$/u.exec(path)?.[1]);
    if (submission) return `submission:${submission}`;
    if (path === "/dashboard/admin/students/members") return "admin:members";
    const memberId = decodeSegment(/^\/dashboard\/admin\/students\/members\/([^/]+)$/u.exec(path)?.[1]);
    if (memberId) return `member-student:${memberId}`;
    if (path === "/dashboard/admin/students/archived") return "admin:archive";
    const archived = decodeSegment(/^\/dashboard\/admin\/students\/archived\/([^/]+)$/u.exec(path)?.[1]);
    if (archived) return `archived-student:${archived}`;
    if (path === "/dashboard/admin/students/new") return "admin:new-student";
    const student = decodeSegment(/^\/dashboard\/admin\/students\/([^/]+)(?:\/notes)?$/u.exec(path)?.[1]);
    if (student) return `student:${student}`;
  }
  if (memos && path === "/dashboard/admin/memos") return "memo-board";
  if (memos) {
    const memo = /^\/dashboard\/admin\/memos\/day\/(\d{4}-\d\d-\d\d)\/([^/]+)$/u.exec(path);
    const studentId = decodeSegment(memo?.[2]);
    if (memo && studentId) return `day-memo:${studentId}`;
  }
  if (documents) {
    if (path === "/dashboard/admin/notes/new") return "new-note-picker";
    if (path === "/community/new") return "new-post";
    if (path === "/community/surveys/new") return "new-survey";
    const surveyEdit = decodeSegment(/^\/community\/surveys\/([^/]+)\/edit$/u.exec(path)?.[1]);
    if (surveyEdit) return `survey-edit:${surveyEdit}`;
    const draft = decodeSegment(/^\/dashboard\/admin\/students\/([^/]+)\/notes\/new$/u.exec(path)?.[1]);
    if (draft) return `new-note:${draft}`;
    const guide = decodeSegment(/^\/dashboard\/guide\/([^/]+)\/edit$/u.exec(path)?.[1]);
    if (guide) return `guide-edit:${guide}`;
    const snapshot = decodeSegment(/^\/dashboard\/notes\/([^/]+)\/snapshot$/u.exec(path)?.[1]);
    if (snapshot) return `note:${snapshot}`;
    const record = /^\/(community|dashboard\/(?:notes|guide|qna))\/(?:([^/]+)\/history|(trash))$/u.exec(path);
    if (record?.[3]) return `trash:${record[1]}`;
    const documentId = decodeSegment(record?.[2]);
    if (record && documentId) return `history:${record[1]}:${documentId}`;
  }
  // 서버 page(WorkPage)도 부르므로 client 모듈의 경로 함수를 쓰지 않는다.
  const noteId = decodeSegment(/^\/dashboard\/notes\/([^/]+)$/u.exec(path)?.[1]);
  if (noteId && noteId !== "trash") return `note:${noteId}`;
  if (path === GUIDE_ROOT || /^\/dashboard\/guide\/(?!trash$)[^/]+$/u.test(path)) return "guide";
  if (path === "/community") return "community";
  if (path === "/community/surveys") return "surveys";
  const survey = decodeSegment(/^\/community\/surveys\/([^/]+)$/u.exec(path)?.[1]);
  if (survey && survey !== "new") return `survey:${survey}`;
  if (path === "/dashboard/qna") return "qna";
  const detail = /^(\/community|\/dashboard\/qna)\/([^/]+)$/u.exec(path);
  if (detail) {
    try {
      const id = decodeURIComponent(detail[2]!);
      // 설문 목록(/community/surveys)은 위에서 먼저 가른다.
      if (!/^(new|trash|edit|surveys)$/u.test(id) && !id.includes("/")) return `${detail[1] === "/community" ? "post" : "thread"}:${id}`;
    } catch { return null; }
  }
  return null;
}

function decodeSegment(segment: string | undefined): string | null {
  if (!segment) return null;
  try {
    const value = decodeURIComponent(segment);
    return value.includes("/") ? null : value;
  } catch { return null; }
}

/** 학생 홈·캘린더·과제는 한 화면의 구역이다. 같은 탭에서 오갈 때는 본문을 다시 만들지 않는다. */
export function sameHome(first: string | null | undefined, second: string | null | undefined): boolean {
  return Boolean(first?.startsWith("home:") && second?.startsWith("home:"));
}

/** 같은 본문을 둔 채 탭의 구역(주소·제목·resource)만 옮긴다. 그 구역이 이미 열려 있으면 그 탭을 고른다. */
export function moveHomeSection<T>(state: Tabs<T>, id: TabId, target: { resource: TabKey; href: string; title: string }, historyIndex?: number): Tabs<T> {
  const tab = state.tabs.find((item) => item.id === id);
  if (state.active !== id || !tab || tab.resource === target.resource || !sameHome(tab.resource, target.resource)) return state;
  const open = state.tabs.find((item) => item.resource === target.resource);
  if (open?.entry) {
    const visit = state.visit + 1;
    return { active: open.id, visit, tabs: state.tabs.map((item) => item === open
      ? { ...open, href: target.href, visited: visit, history: tabHistory(open, target.href) } : item) };
  }
  // 아직 불러오지 않은 같은 구역 탭은 지금 본문이 대신한다.
  return { ...state, tabs: state.tabs.filter((item) => item !== open).map((item) => item === tab
    ? { ...tab, ...target, history: tabHistory(tab, target.href, historyIndex) } : item) };
}

export function isWorkNote(resource: TabKey) {
  return resource.startsWith("note:") || resource.startsWith("new-note:");
}

export function sameWorkPath(first: string, second: string): boolean {
  const normalize = (path: string) => path.replace(/\/$/u, "").split("/").map((part) => {
    try { return encodeURIComponent(decodeURIComponent(part)); }
    catch { return part; }
  }).join("/");
  return normalize(first) === normalize(second);
}

export type WorkTab<T> = {
  id: TabId;
  resource: TabKey;
  href: string;
  title: string;
  visited: number;
  entry: T | null;
  /** A saved note opened for editing through the gated reference workflow. */
  referenceEditor?: boolean;
  pinned?: boolean;
  parked?: boolean;
  /** A normal navigation replaces the screen without replacing the tab identity. */
  bodyVersion?: number;
  /** Unfetched descriptor admitted from device storage. */
  restored?: boolean;
  unavailable?: boolean;
  history?: { hrefs: string[]; index: number };
};
export type Tabs<T> = { tabs: WorkTab<T>[]; active: TabId | null; visit: number };
export type WorkPair = readonly [TabId, TabId];

export function registerTab<T>(state: Tabs<T>, route: Omit<WorkTab<T>, "visited">, historyIndex?: number): Tabs<T> {
  const existing = state.tabs.find((tab) => tab.resource === route.resource);
  if (!existing && state.tabs.length >= OPEN_TAB_LIMIT) return state;
  const visit = state.active === existing?.id ? state.visit : state.visit + 1;
  const tab = { ...existing, ...route, id: existing?.id ?? route.id, visited: visit, parked: false,
    history: tabHistory(existing, route.href, historyIndex) };
  const afterActive = state.tabs.findIndex(({ id, pinned }) => id === state.active && !pinned) + 1;
  const insert = afterActive || state.tabs.length;
  return {
    active: tab.id, visit,
    tabs: existing ? state.tabs.map((item) => item === existing ? tab : item) : [...state.tabs.slice(0, insert), tab, ...state.tabs.slice(insert)],
  };
}

export function tabHistory(tab: Pick<WorkTab<unknown>, "history" | "href"> | undefined, href: string, index?: number) {
  const previous = tab?.history;
  if (!previous) return { hrefs: [href], index: 0 };
  if (index !== undefined && previous.hrefs[index] === href) return { ...previous, index };
  if (tab?.href === href) return previous;
  const hrefs = [...previous.hrefs.slice(0, previous.index + 1), href].slice(-32);
  return { hrefs, index: hrefs.length - 1 };
}

/** Prefer the browser entry's recorded index, or the closest matching visit. */
export function tabTraversalIndex(tab: Pick<WorkTab<unknown>, "history">, href: string, hint?: number) {
  const history = tab.history;
  if (!history) return undefined;
  if (hint !== undefined && history.hrefs[hint] === href) return hint;
  if (history.hrefs[history.index] === href) return history.index;
  const back = history.index > 0 ? history.hrefs.lastIndexOf(href, history.index - 1) : -1;
  const forward = history.hrefs.indexOf(href, history.index + 1);
  if (back < 0) return forward < 0 ? undefined : forward;
  return forward < 0 || history.index - back <= forward - history.index ? back : forward;
}

export function pinTab<T>(state: Tabs<T>, id: string): Tabs<T> {
  return { ...state, tabs: state.tabs.map((tab) => tab.id === id ? { ...tab, pinned: !tab.pinned } : tab)
    .sort((a, b) => Number(Boolean(b.pinned)) - Number(Boolean(a.pinned))) };
}

export function moveTab<T>(state: Tabs<T>, id: string, target: string): Tabs<T> {
  const from = state.tabs.findIndex((tab) => tab.id === id);
  const to = state.tabs.findIndex((tab) => tab.id === target);
  const tab = state.tabs[from];
  if (!tab || to < 0 || from === to || Boolean(tab.pinned) !== Boolean(state.tabs[to]?.pinned)) return state;
  const tabs = state.tabs.filter((item) => item !== tab);
  tabs.splice(to, 0, tab);
  return { ...state, tabs };
}

export function replaceWorkPane(pair: WorkPair, source: TabId, destination: TabId): WorkPair {
  if (pair.includes(destination)) return pair;
  return pair[0] === source ? [destination, pair[1]] : [pair[0], destination];
}

export function removeTab<T>(state: Tabs<T>, id: string): Tabs<T> {
  return { ...state, active: state.active === id ? null : state.active, tabs: state.tabs.filter((tab) => tab.id !== id) };
}

export function mostRecentTab<T>(tabs: readonly WorkTab<T>[], except: string) {
  return tabs.filter((tab) => tab.id !== except).reduce<WorkTab<T> | undefined>(
    (latest, tab) => !latest || tab.visited > latest.visited ? tab : latest, undefined,
  );
}

export type WorkDropZone = "left" | "center" | "right";
export type WorkDropDestination = WorkDropZone | "bar";

/** The middle fifth selects a single task. The outer areas place it in a pane. */
export function workDropZone(rect: Pick<DOMRect, "left" | "right" | "top" | "bottom">, x: number, y: number): WorkDropZone | null {
  if (rect.right <= rect.left || rect.bottom <= rect.top || x < rect.left || x > rect.right || y < rect.top || y > rect.bottom) return null;
  const position = (x - rect.left) / (rect.right - rect.left);
  return position < 0.4 ? "left" : position > 0.6 ? "right" : "center";
}

/** A layout change never removes a tab or replaces its body. Keep the current
 * address whenever that task remains visible and the new pane is loaded. */
export function workDropLayout<T>(state: Tabs<T>, pair: WorkPair | null, id: TabId, destination: WorkDropDestination, documentsEnabled: boolean): {
  pair: WorkPair | null; select: TabId | null;
} | null {
  const target = state.tabs.find((tab) => tab.id === id);
  const active = state.tabs.find((tab) => tab.id === state.active);
  if (!target || !active) return null;
  const visible = pair?.includes(active.id) ? pair : null;
  if (destination === "center") {
    if (!visible && active.id === id) return null;
    return { pair: null, select: active.id === id ? null : id };
  }
  if (destination === "bar") {
    if (!visible?.includes(id)) return null;
    const remaining = visible.find((member) => member !== id)!;
    return { pair: null, select: remaining === active.id ? null : remaining };
  }
  const side = destination === "left" ? 0 : 1;
  let next: WorkPair;
  if (visible) {
    next = visible[side] === id ? visible : visible.includes(id) ? [visible[1], visible[0]]
      : side === 0 ? [id, visible[1]] : [visible[0], id];
  } else {
    const partner = active.id !== id ? active : mostRecentTab(state.tabs.filter((tab) =>
      !tab.unavailable && (documentsEnabled || !isWorkNote(target.resource) || !isWorkNote(tab.resource))), id);
    if (!partner) return null;
    next = side === 0 ? [id, partner.id] : [partner.id, id];
  }
  const members = next.map((member) => state.tabs.find((tab) => tab.id === member));
  if (members.some((member) => !member) || !documentsEnabled && members.every((member) => member && isWorkNote(member.resource))) return null;
  const unloaded = members.find((member) => member && !member.entry && !member.unavailable);
  const select = !next.includes(active.id) ? id : unloaded?.id ?? null;
  if (next === visible && !select) return null;
  return { pair: next, select };
}

/** Explain an invalid drop using the same layout contract as the drop itself. */
export function workDropReason<T>(state: Tabs<T>, pair: WorkPair | null, id: TabId, destination: WorkDropZone, documentsEnabled: boolean): string {
  const visible = state.active && pair?.includes(state.active) ? pair : null;
  if (!documentsEnabled && (["left", "right"] as const).some((side) =>
    !workDropLayout(state, pair, id, side, false) && workDropLayout(state, pair, id, side, true))) {
    return "문서 작업이 꺼져 두 노트를 나란히 볼 수 없습니다.";
  }
  if (!visible && state.active === id && !state.tabs.some((tab) => tab.id !== id && !tab.unavailable)) {
    return "나란히 보려면 다른 작업 탭을 먼저 열어 주세요.";
  }
  if (destination === "center") return "이미 한 화면으로 열려 있습니다.";
  if (visible?.[destination === "left" ? 0 : 1] === id) return "이미 이 칸에 열려 있습니다.";
  return "나란히 볼 다른 작업이 필요합니다.";
}
