import assert from "node:assert/strict";
import { test } from "node:test";
import { decodeWorkSession, describeWorkSession, mergeWorkSession, WORK_RESUME_AGE, WORK_WINDOW_AGE, type WorkSession } from "./tab-session";
import { restorableWorkRoute, WORK_ROUTE_REGISTRY } from "./work-route-registry";
import type { Tabs } from "./tab-state";

const flags = { admin: true, memos: true, documents: true };
const now = 100 * WORK_RESUME_AGE;
const base: WorkSession = { version: 1, actorId: "admin-one", role: "admin", touchedAt: now,
  tabs: [{ href: "/dashboard/guide/p1", pinned: true }, { href: "/dashboard/admin/students/a?tab=overview", pinned: false }], active: 1, pair: [0, 1], ratio: 57 };
const decode = (value: unknown, actor = base.actorId, age = WORK_WINDOW_AGE) => decodeWorkSession(JSON.stringify(value), actor, flags, age, now);

test("기기 배치는 계정·역할·버전·8시간 창과 7일 재방문 경계를 확인한다", () => {
  assert.deepEqual(decode(base), base);
  assert.equal(decode(base, "other"), null);
  assert.equal(decode({ ...base, role: "student" }), null);
  assert.equal(decode({ ...base, version: 0 }), null);
  assert.equal(decode({ ...base, touchedAt: now + 1 }), null);
  assert.equal(decode({ ...base, touchedAt: now - WORK_WINDOW_AGE - 1 }), null);
  assert.ok(decode({ ...base, touchedAt: now - WORK_WINDOW_AGE - 1 }, base.actorId, WORK_RESUME_AGE));
  assert.equal(decode({ ...base, touchedAt: now - WORK_RESUME_AGE - 1 }, base.actorId, WORK_RESUME_AGE), null);
});

test("학생 배치는 학생 경로만 담고 관리자 배치·경로로는 되살아나지 않는다", () => {
  const student = { role: "student" as const, documents: true };
  const saved: WorkSession = { ...base, actorId: "student-one", role: "student", active: 0, pair: null, tabs: [{ href: "/dashboard/student?section=workspace&view=assignments", pinned: false }, { href: "/dashboard/student/notes/new", pinned: false }] };
  const read = (value: unknown, use = student) => decodeWorkSession(JSON.stringify(value), "student-one", use, WORK_WINDOW_AGE, now);
  assert.deepEqual(read(saved), saved);
  const member = { ...student, member: true, guideClosed: true };
  assert.equal(read(saved, member), null);
  const open = { href: "/community", pinned: false };
  const mixed = { ...saved, tabs: [...saved.tabs, open, { href: "/dashboard/guide/p1", pinned: false }], active: 2, pair: [1, 2] };
  for (const age of [WORK_WINDOW_AGE, WORK_RESUME_AGE]) {
    assert.deepEqual(decodeWorkSession(JSON.stringify(mixed), saved.actorId, member, age, now), { ...saved, tabs: [open] });
  }
  assert.equal(read({ ...saved, role: "admin" }), null);
  assert.equal(decodeWorkSession(JSON.stringify(saved), "student-one", flags, WORK_WINDOW_AGE, now), null);
  for (const href of ["/dashboard/admin", "/dashboard/admin/students/a", "/dashboard/admin/memos", "/dashboard/guide/p1/edit", "/dashboard/guide/trash", "/dashboard/notes/a/snapshot?fromNote=b", "/dashboard/qna?qnaStudent=a"]) {
    assert.equal(read({ ...saved, tabs: [{ href, pinned: false }] }), null, href);
  }
});

test("변조된 경로, 본문·제목·추가 필드·중복 작업·잘못된 분할을 거부한다", () => {
  for (const href of ["https://outside.test", "//outside.test", "/dashboard/notes/%2Fsecret", "/dashboard/notes/../guide", "/dashboard/notes/a?title=비밀", "/dashboard/notes/a?returnTo=%2Flogin", "/dashboard/admin/calendar-sync?google=ok", "/api/auth/session", "/dashboard/student", "/dashboard/notes/a#token", "/dashboard/admin/memos/day/2026-02-30/a", "/dashboard/notes/a/snapshot"]) {
    assert.equal(decode({ ...base, tabs: [{ href, pinned: true }, base.tabs[1]] }), null, href);
  }
  assert.equal(decode({ ...base, title: "개인 원문" }), null);
  assert.equal(decode({ ...base, tabs: [{ ...base.tabs[0], title: "개인 원문" }, base.tabs[1]] }), null);
  assert.equal(decode({ ...base, tabs: [base.tabs[0], { href: "/dashboard/guide/p2", pinned: false }] }), null);
  assert.equal(decode({ ...base, pair: [0, 0] }), null);
  assert.equal(decode({ ...base, ratio: 101 }), null);
  assert.equal(decode({ ...base, active: 2 }), null);
  assert.equal(decode({ ...base, tabs: [{ ...base.tabs[0], pinned: false }, { ...base.tabs[1], pinned: true }] }), null);
  assert.equal(decodeWorkSession("{not json", base.actorId, flags), null);
});

test("쓰기 경계는 허용 query만 기록하고 페이지 원문과 제목 및 일회성 값은 직렬화하지 않는다", () => {
  const state: Tabs<{ body: string }> = { active: "work-1", visit: 3, tabs: [
    { id: "work-1", resource: "student:a", href: "/dashboard/admin/students/a?tab=qna&qnaQuery=민감한검색&compose=assignment&returnTo=%2Fsecret", title: "개인 학생 이름", entry: { body: "비공개 원문" }, visited: 2 },
    { id: "work-2", resource: "note:n1", href: "/dashboard/notes/n1?focus=end&guideQuote=token#secret", title: "비공개 제목", entry: null, visited: 1 },
  ] };
  const saved = describeWorkSession(base.actorId, state, ["work-1", "work-2"], 47, flags, now);
  assert.ok(saved);
  const raw = JSON.stringify(saved);
  assert.deepEqual(saved.tabs, [{ href: "/dashboard/admin/students/a?tab=qna", pinned: false }, { href: "/dashboard/notes/n1", pinned: false }]);
  for (const secret of ["민감한검색", "비공개", "개인 학생 이름", "token", "secret", "compose"]) assert.ok(!raw.includes(secret));
  assert.deepEqual(decode(saved), saved);
  assert.equal(restorableWorkRoute("/dashboard/admin?section=schedule&grid=week&date=2026-12-18", flags)?.href, "/dashboard/admin?date=2026-12-18&grid=week&section=schedule");
  assert.equal(restorableWorkRoute("/dashboard/admin/students/a?tab=notes", flags)?.href, "/dashboard/admin/students/a/notes");
  assert.equal(restorableWorkRoute("/dashboard/admin/notes?q=secret&student=a&cursor=payload", flags)?.href, "/dashboard/admin/notes?student=a");
  assert.equal(restorableWorkRoute("/community?boardType=FEEDBACK&category=work-qa&q=secret&scope=all", flags)?.href, "/community?boardType=FEEDBACK&category=work-qa");
  assert.equal(restorableWorkRoute("/community/new?boardType=ANNOUNCEMENT&category=work-qa&returnTo=/login", flags)?.href, "/community/new?boardType=ANNOUNCEMENT&category=work-qa");
  assert.equal(restorableWorkRoute("/dashboard/admin/assignments?past=90&student=a", flags)?.href, "/dashboard/admin/assignments?past=90&student=a");
  for (const past of ["9000", "31", "x"]) assert.equal(restorableWorkRoute(`/dashboard/admin/digging?past=${past}`, flags)?.href, "/dashboard/admin/digging");
  assert.equal(restorableWorkRoute("/community?boardType=SECRET&category=%ED%95%99%EC%83%9D", flags)?.href, "/community");
  assert.equal(restorableWorkRoute("/dashboard/notes/a/snapshot?fromNote=b&returnTo=/login", flags)?.href, "/dashboard/notes/a/snapshot?fromNote=b");
  assert.equal(restorableWorkRoute("/dashboard/admin/memos/day/2026-12-18/a?fromNote=b", flags)?.href, "/dashboard/admin/memos/day/2026-12-18/a?fromNote=b");
  assert.equal(restorableWorkRoute("/dashboard/admin/students/a/notes/new?space=group&date=2026-12-18&title=secret", flags)?.href, "/dashboard/admin/students/a/notes/new?date=2026-12-18&space=group");
  assert.equal(restorableWorkRoute("/dashboard/admin/students/a", { admin: false }), null);
  assert.ok(WORK_ROUTE_REGISTRY.every((item) => item.role === "admin" && item.minimumRem === 30 && item.effects.length));
});

test("복원은 실제 정식 화면을 유지하며 다른 descriptor에는 본문·제목을 생성하지 않는다", () => {
  const state: Tabs<{ body: string }> = { active: "work-1", visit: 1, tabs: [{ id: "work-1", resource: "guide", href: "/dashboard/guide/direct", title: "서버 제목", entry: { body: "서버 원문" }, visited: 1 }] };
  const next = mergeWorkSession(state, [
    { ...restorableWorkRoute(base.tabs[0]!.href, flags)!, id: "work-1", pinned: true },
    { ...restorableWorkRoute(base.tabs[1]!.href, flags)!, id: "work-2", pinned: false },
  ]);
  assert.equal(next.active, "work-1");
  assert.equal(next.tabs[0]?.href, "/dashboard/guide/direct");
  assert.equal(next.tabs[0]?.entry, state.tabs[0]?.entry);
  assert.deepEqual(next.tabs[1], { id: "work-2", resource: "student:a", href: base.tabs[1]!.href, title: "학생 상세", entry: null, visited: 0, parked: true, restored: true, pinned: false });
});

test("저장 거절은 현재 작업을 중단하지 않고 계정 전환과 로그아웃은 이전 배치를 지운다", async () => {
  const { bindWorkSessionOwner, endWorkSessionOwner, loadWorkSession, saveWorkSession, setResumeEnabled, WORK_SESSION_KEY, WORK_RESUME_KEY } = await import("./tab-session");
  const previous = Object.getOwnPropertyDescriptor(globalThis, "window");
  const createStorage = () => {
    const entries = new Map<string, string>();
    return { getItem: (key: string) => entries.get(key) ?? null, setItem: (key: string, value: string) => { entries.set(key, value); }, removeItem: (key: string) => { entries.delete(key); } };
  };
  const localStorage = createStorage();
  const sessionStorage = createStorage();
  try {
    Object.defineProperty(globalThis, "window", { configurable: true, value: { localStorage, sessionStorage, dispatchEvent: () => true } });
    const fresh = { ...base, touchedAt: Date.now() };
    bindWorkSessionOwner(base.actorId, "admin");
    setResumeEnabled(base.actorId, true);
    saveWorkSession(fresh, base.actorId, true);
    assert.deepEqual(loadWorkSession(base.actorId, flags), fresh);
    assert.deepEqual(loadWorkSession(base.actorId, flags, true), fresh);
    bindWorkSessionOwner("other", "admin");
    assert.equal(sessionStorage.getItem(WORK_SESSION_KEY), null);
    assert.equal(localStorage.getItem(WORK_RESUME_KEY), null);
    saveWorkSession(fresh, base.actorId, true);
    assert.equal(sessionStorage.getItem(WORK_SESSION_KEY), null, "이전 계정 응답은 다시 저장하지 못한다");
    bindWorkSessionOwner(base.actorId, "admin");
    saveWorkSession(fresh, base.actorId, false);
    bindWorkSessionOwner(base.actorId, "student");
    assert.equal(sessionStorage.getItem(WORK_SESSION_KEY), null, "같은 계정이라도 역할이 바뀌면 배치를 지운다");
    saveWorkSession({ ...fresh, role: "student", tabs: [{ href: "/community", pinned: false }], active: 0, pair: null }, base.actorId, false);
    bindWorkSessionOwner(base.actorId, "student");
    assert.ok(sessionStorage.getItem(WORK_SESSION_KEY));
    bindWorkSessionOwner(base.actorId, "student", false);
    assert.equal(sessionStorage.getItem(WORK_SESSION_KEY), null, "학생 스위치를 끄면 배치를 남기지 않는다");
    bindWorkSessionOwner(base.actorId, "admin");
    saveWorkSession(fresh, base.actorId, false);
    endWorkSessionOwner(base.actorId);
    saveWorkSession(fresh, base.actorId, true);
    assert.equal(sessionStorage.getItem(WORK_SESSION_KEY), null);
    Object.defineProperty(globalThis, "window", { configurable: true, value: {
      get localStorage() { throw new Error("denied"); }, get sessionStorage() { throw new Error("denied"); }, dispatchEvent: () => true,
    } });
    assert.doesNotThrow(() => bindWorkSessionOwner(base.actorId, "admin"));
    assert.doesNotThrow(() => saveWorkSession(fresh, base.actorId, true));
    assert.equal(loadWorkSession(base.actorId, flags), null);
  } finally {
    if (previous) Object.defineProperty(globalThis, "window", previous);
    else Reflect.deleteProperty(globalThis, "window");
  }
});
