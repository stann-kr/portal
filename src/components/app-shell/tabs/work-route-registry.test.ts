import assert from "node:assert/strict";
import { readdirSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { restorableWorkRoute, STUDENT_WORK_ROUTE_REGISTRY } from "./work-route-registry";

const NON_WORK_ROUTES = {
  "/": "인증 세션별 홈 이동",
  "/dashboard": "역할별 홈 이동",
  "/dashboard/calendar": "역할별 정식 캘린더 이동",
  "/dashboard/admin/students/[id]/digging": "학생 상세의 디깅 탭으로 이동",
  "/dashboard/student/assignments": "학생 workspace 과제 보기 별칭",
  "/dashboard/student/curriculum": "학생 workspace 커리큘럼 별칭",
  "/dashboard/student/assignments/analysis/[taskId]": "관리자는 해당 제출 상세로 이동",
  "/dashboard/qna/new": "관리자는 Q&A 목록으로 이동",
  "/dashboard/student": "학생 전용 홈",
  "/dashboard/records": "커뮤니티 멤버 본인용 지난 기록",
  "/dashboard/student/digging": "학생 전용 디깅",
  "/dashboard/student/notes": "학생 전용 노트 목록",
  "/dashboard/student/notes/new": "학생 전용 노트 작성",
  "/account/password": "인증 및 비밀번호 변경",
  "/invite": "가입 링크와 인증",
  "/login": "인증",
  "/lesson": "공개 레슨 안내",
  "/privacy": "공개 개인정보 안내",
} as const;

function pages(dir: string, prefix = ""): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    if (entry.isDirectory()) return pages(join(dir, entry.name), `${prefix}/${entry.name}`);
    return entry.name === "page.tsx" ? [prefix.split("/").filter((part) => !part.startsWith("(")).join("/") || "/"] : [];
  });
}

test("현재 모든 page 파일은 관리자 작업 등록표 또는 명시적 예외에 대응한다", () => {
  const routes = pages("src/app");
  const exceptions = new Set(Object.keys(NON_WORK_ROUTES));
  const flags = { admin: true, documents: true, memos: true };
  for (const path of routes) {
    const sample = path.replace(/\[date\]/gu, "2026-12-18").replace(/\[[^\]]+\]/gu, "fixture-id") + (path.endsWith("/snapshot") ? "?fromNote=source-id" : "");
    if (exceptions.delete(path)) assert.equal(restorableWorkRoute(sample, flags), null, `예외가 저장 대상이 됨: ${path}`);
    else assert.ok(restorableWorkRoute(sample, flags), `등록표에 없는 정식 화면: ${path}`);
  }
  assert.deepEqual([...exceptions], [], "삭제된 경로는 예외 목록에서도 정리한다");
});

test("학생 등록표는 학생이 여는 화면만 받고 관리자 화면은 서버가 준 스위치와 관계없이 거부한다", () => {
  const closed = ["/dashboard/guide/trash", "/dashboard/guide/[pageId]/edit", "/dashboard/guide/[pageId]/history", "/dashboard/notes/[noteId]/snapshot",
    "/community/surveys/new", "/community/surveys/[surveyId]/edit"];
  const aliases = ["/dashboard/student/assignments", "/dashboard/student/curriculum"];
  for (const path of pages("src/app")) {
    const sample = path.replace(/\[date\]/gu, "2026-12-18").replace(/\[[^\]]+\]/gu, "fixture-id") + (path.endsWith("/snapshot") ? "?fromNote=source-id" : "");
    const student = /^\/(?:community|dashboard\/(?:student|notes|guide|qna|drafts))(?:\/|$)/u.test(path) &&
      !closed.includes(path) && !aliases.includes(path);
    const route = restorableWorkRoute(sample, { role: "student", documents: true, memos: true, admin: true });
    assert.equal(Boolean(route), student, path);
    const member = { role: "student" as const, member: true, documents: true, guideClosed: true };
    const allowed = path === "/dashboard/student" || path === "/dashboard/records" || path === "/dashboard/drafts" ||
      (student && path.startsWith("/community"));
    assert.equal(Boolean(restorableWorkRoute(sample, member)), allowed, path);
  }
  assert.ok(STUDENT_WORK_ROUTE_REGISTRY.every((item) => item.role === "student"));
  assert.doesNotMatch(STUDENT_WORK_ROUTE_REGISTRY.map(({ pattern }) => pattern.source).join(" "), /admin|memos|snapshot/u);
  const member = { role: "student" as const, member: true, documents: true };
  for (const href of ["/dashboard/student?section=workspace&view=assignments", "/dashboard/student?view=calendar", "/dashboard/qna/new"]) {
    assert.equal(restorableWorkRoute(href, member), null);
  }
  assert.equal(restorableWorkRoute("/dashboard/guide/page", member)?.resource, "guide");
  assert.equal(restorableWorkRoute("/dashboard/records?tab=qna", member)?.label, "지난 기록");
  const label = (href: string) => restorableWorkRoute(href, { role: "student", documents: true })?.label;
  assert.deepEqual(["", "?section=workspace&view=daily", "?section=workspace&view=assignments"].map((query) => label(`/dashboard/student${query}`)), ["홈", "캘린더", "과제"]);
});
