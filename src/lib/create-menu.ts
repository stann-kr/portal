/**
 * "+ 만들기" 한 곳(캔버스 Simplify1216 ⑤): 역할별 항목과 각 항목이 여는 작성 화면.
 * 넓은 화면은 사이드바 맨 위 버튼, 좁은 화면은 위쪽 막대 +가 같은 목록을 연다. 화면(작성기)은 이미 있는 것을 그대로 쓴다.
 * - 주소로 여는 항목(노트·질문·글쓰기·자유 제출·수강생 추가)은 그 작성 화면으로 간다. 작성 화면이 local draft·이탈 보호를 맡는다.
 * - 대화상자로 여는 항목(디깅 트랙·일정·레슨 예약)은 지금 화면 위에서 바로 연다.
 * - Stann의 수업 노트·과제 내기는 같은 창에서 학생·그룹을 고른다. 학생 화면 안이면 그 학생으로 정해져 있다.
 */
import { buildAdminAssignmentComposeHref, buildAdminNoteComposeHref } from "@/lib/admin-create-links";
import { buildNoteCreateHref } from "@/lib/note-create-route";

export type CreateMenuRole = "admin" | "student";

export type StudentCreateItemId = "note" | "qna" | "digging" | "free" | "event" | "post";
export type AdminCreateItemId = "lesson-note" | "lesson" | "assignment" | "post" | "student";
export type CreateItemId = StudentCreateItemId | AdminCreateItemId;

/** route: 주소로 연다. dialog: 지금 화면 위 대화상자. target: 대상(학생·그룹)을 고른 뒤 주소로 연다. */
export type CreateItemAction = "route" | "dialog" | "target";

export type CreateMenuItem = { id: CreateItemId; label: string; description: string; action: CreateItemAction };

export const CREATE_MENU_ITEMS: Record<CreateMenuRole, readonly CreateMenuItem[]> = {
  student: [
    { id: "note", label: "노트 쓰기", description: "연습·레슨 기록", action: "route" },
    { id: "qna", label: "질문하기", description: "Stann에게 1:1 질문", action: "route" },
    { id: "digging", label: "디깅 트랙 추가", description: "입력창 바로 열기", action: "dialog" },
    { id: "free", label: "자유 제출", description: "링크·글 제출", action: "route" },
    { id: "event", label: "일정 추가", description: "연습·공연 등", action: "dialog" },
    { id: "post", label: "글쓰기", description: "커뮤니티", action: "route" },
  ],
  admin: [
    { id: "lesson-note", label: "수업 노트", description: "학생·그룹 노트", action: "target" },
    { id: "lesson", label: "레슨 예약", description: "학생·그룹 레슨", action: "dialog" },
    { id: "assignment", label: "과제 내기", description: "학생마다 따로 받음", action: "target" },
    { id: "post", label: "공지·글쓰기", description: "커뮤니티", action: "route" },
    { id: "student", label: "수강생 추가", description: "가입 링크 만들기", action: "route" },
  ],
};

/** 학생 과제 탭의 자유 제출 칸을 열고 초점을 두라는 주소 값(`compose=free`). 과제 화면이 읽고 지운다. */
export const FREE_SUBMISSION_COMPOSE = "free";
export const STUDENT_FREE_SUBMISSION_HREF = `/dashboard/student?section=workspace&view=assignments&compose=${FREE_SUBMISSION_COMPOSE}`;

const ADMIN_STUDENT_PATH = /^\/dashboard\/admin\/students\/([^/?#]+)(?:\/|$)/u;
const NOT_STUDENT_IDS = new Set(["new", "archived"]);

/**
 * 학생 화면(`/dashboard/admin/students/[id]`와 그 아래 노트 화면) 안이면 그 학생 id. 거기서 연 만들기는 대상을 고르지 않는다.
 * 수강생 추가·수강 종료 목록 주소는 학생 화면이 아니다.
 */
export function resolveCreatePresetStudentId(pathname: string): string | null {
  const match = ADMIN_STUDENT_PATH.exec(pathname);
  if (!match) return null;
  let id: string;
  try {
    id = decodeURIComponent(match[1]);
  } catch {
    return null;
  }
  return id && !NOT_STUDENT_IDS.has(id) ? id : null;
}

/** 만들기를 연 화면. 작성 화면이 저장하거나 닫으면 이리로 돌아온다. 한 번 쓰는 값(create·compose·returnTo)은 남기지 않는다. */
export function createMenuReturnTo(pathname: string, search: string): string {
  const params = new URLSearchParams(search);
  for (const key of ["create", "compose", "returnTo"]) params.delete(key);
  const query = params.toString();
  return `${pathname}${query ? `?${query}` : ""}`;
}

/** 주소로 여는 항목의 주소. 대화상자·대상 고르기 항목은 null. */
export function createItemHref(role: CreateMenuRole, id: CreateItemId, returnTo: string): string | null {
  const back = encodeURIComponent(returnTo);
  if (role === "student") {
    switch (id) {
      case "note":
        return buildNoteCreateHref({ pathname: "/dashboard/student/notes/new", returnTo, returnFallback: "/dashboard/student/notes" });
      case "qna":
        return `/dashboard/qna/new?returnTo=${back}`;
      case "free":
        return STUDENT_FREE_SUBMISSION_HREF;
      case "post":
        return `/community/new?returnTo=${back}`;
      default:
        return null;
    }
  }
  switch (id) {
    case "post":
      return `/community/new?returnTo=${back}`;
    case "student":
      return "/dashboard/admin/students/new";
    default:
      return null;
  }
}

export type CreateTargetChoice = { kind: "student"; id: string } | { kind: "group"; memberIds: readonly string[] };

/**
 * 고른 대상의 작성 화면.
 * - 수업 노트: 학생은 그 학생 노트, 그룹은 함께 보는 그룹 노트 하나(첫 멤버의 composer를 그룹 노트로).
 * - 과제 내기: 학생은 그 학생 과제 탭 폼, 그룹은 같은 폼에서 그룹 전체를 받는 학생으로 골라 둔다(학생마다 따로 생긴다).
 */
export function createTargetHref(item: "lesson-note" | "assignment", target: CreateTargetChoice, returnTo: string): string | null {
  const studentId = target.kind === "student" ? target.id : target.memberIds[0];
  if (!studentId) return null;
  const group = target.kind === "group";
  if (item === "lesson-note") return buildAdminNoteComposeHref(studentId, { group, returnTo });
  const href = buildAdminAssignmentComposeHref(studentId, returnTo);
  return group ? `${href}&recipients=group` : href;
}
