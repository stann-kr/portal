import assert from "node:assert/strict";
import { readdirSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { restorableWorkRoute } from "./work-route-registry";

const NON_WORK_ROUTES = {
  "/": "인증 세션별 홈 이동",
  "/dashboard": "역할별 홈 이동",
  "/dashboard/calendar": "역할별 정식 캘린더 이동",
  "/dashboard/admin/students/[id]/digging": "학생 상세의 디깅 탭으로 이동",
  "/dashboard/student/assignments": "학생 workspace 과제 보기 별칭",
  "/dashboard/student/curriculum": "학생 workspace 커리큘럼 별칭",
  "/dashboard/student/assignments/analysis/[taskId]": "관리자는 해당 제출 상세로 이동; 학생 작성은 아직 미지원",
  "/dashboard/qna/new": "관리자는 Q&A 목록, 학생 작성은 아직 미지원",
  "/dashboard/student": "학생 홈은 이번 관리자 범위 밖",
  "/dashboard/student/digging": "학생 전용 디깅",
  "/dashboard/student/notes": "학생 전용 노트 목록",
  "/dashboard/student/notes/new": "학생 전용 노트 작성",
  "/account/password": "인증 및 비밀번호 변경",
  "/invite": "가입 링크와 인증",
  "/login": "인증",
  "/lesson": "공개 레슨 안내",
  "/privacy": "공개 개인정보 안내",
  "/community/surveys": "커뮤니티 설문 목록(작업 탭 밖)",
  "/community/surveys/new": "관리자 설문 만들기(작업 탭 밖)",
  "/community/surveys/[surveyId]": "설문 결과·응답(작업 탭 밖)",
  "/community/surveys/[surveyId]/edit": "관리자 설문 고치기(작업 탭 밖)",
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
