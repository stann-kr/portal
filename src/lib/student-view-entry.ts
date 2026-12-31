import { STUDENT_VIEW_PARAM, withStudentView } from "@/lib/student-view";

const HOME = "/dashboard/student?section=today";
const CALENDAR = "/dashboard/student?section=workspace";
const ASSIGNMENTS = "/dashboard/student?section=workspace&view=assignments";
const DIGGING = "/dashboard/student/digging";
const NOTES = "/dashboard/student/notes";
const QNA = "/dashboard/qna";
const COMMUNITY = "/community";

/** 한 학생에게 속한 문서. 어느 학생 것인지는 서버가 읽는다. */
export type StudentOwnedPage = { kind: "note" | "assignment" | "qna"; id: string };

const segment = (value: string) => {
  try { return decodeURIComponent(value); } catch { return value; }
};

export function studentOwnedPage(pathname: string): StudentOwnedPage | null {
  const note = /^\/dashboard\/notes\/([^/]+)(?:\/(?:history|snapshot))?$/u.exec(pathname);
  if (note && note[1] !== "trash") return { kind: "note", id: segment(note[1]!) };
  const assignment = /^\/dashboard\/student\/assignments\/([^/]+)$/u.exec(pathname);
  if (assignment && assignment[1] !== "analysis") return { kind: "assignment", id: segment(assignment[1]!) };
  const thread = /^\/dashboard\/qna\/([^/]+)(?:\/history)?$/u.exec(pathname);
  if (thread && thread[1] !== "new" && thread[1] !== "trash") return { kind: "qna", id: segment(thread[1]!) };
  return null;
}

/** 주소에 이미 정해진 학생(학생 상세·하루 메모 주소, 목록의 `?student=`). */
export function studentIdInAdminUrl(pathname: string, search: string): string | null {
  const detail = /^\/dashboard\/admin\/students\/([^/]+)(?:\/|$)/u.exec(pathname);
  if (detail && detail[1] !== "new" && detail[1] !== "archived" && detail[1] !== "members") return segment(detail[1]!);
  const memo = /^\/dashboard\/admin\/memos\/day\/[^/]+\/([^/]+)$/u.exec(pathname);
  if (memo) return segment(memo[1]!);
  return new URLSearchParams(search).get("student") || null;
}

/** 학생 상세의 탭·노트 화면에 맞는 학생 화면. */
function fromStudentDetail(pathname: string, params: URLSearchParams): string {
  if (/^\/dashboard\/admin\/students\/[^/]+\/notes(?:\/|$)/u.test(pathname)) return NOTES;
  const tab = pathname.endsWith("/digging") ? "digging" : params.get("tab");
  if (tab === "notes") return NOTES;
  if (tab === "assignments") return ASSIGNMENTS;
  if (tab === "digging") return DIGGING;
  if (tab === "qna") return QNA;
  if (tab === "calendar" || tab === "schedule") return CALENDAR;
  return HOME;
}

/**
 * 관리자 화면에서 켤 때(또는 보던 화면에서 학생을 바꿀 때) 열 학생 화면(시안 "켰을 때 이동하는 화면").
 * `sameStudent`: 지금 문서가 고른 학생의 것인지. 다른 학생의 노트·제출·질문이면 그 종류의 목록을 연다.
 */
export function studentViewDestination({ pathname, search, studentId, sameStudent }: {
  pathname: string;
  search: string;
  studentId: string;
  sameStudent: boolean;
}): string {
  const params = new URLSearchParams(search);
  // 관리자 화면으로 돌아가는 주소와 앞 학생 표시는 옮기지 않는다.
  for (const key of ["returnTo", "from", "student", STUDENT_VIEW_PARAM]) params.delete(key);
  const same = () => (params.size > 0 ? `${pathname}?${params}` : pathname);
  const target = (): string => {
    const owned = studentOwnedPage(pathname);
    if (owned) {
      const encoded = encodeURIComponent(owned.id);
      if (owned.kind === "note") return sameStudent ? `/dashboard/notes/${encoded}` : NOTES;
      if (owned.kind === "assignment") return sameStudent ? `/dashboard/student/assignments/${encoded}` : ASSIGNMENTS;
      return sameStudent ? `${QNA}/${encoded}` : QNA;
    }
    if (/^\/dashboard\/admin\/students\/(?!new(?:\/|$)|archived(?:\/|$)|members(?:\/|$))[^/]+/u.test(pathname)) return fromStudentDetail(pathname, params);
    if (pathname === "/dashboard/admin") return params.get("section") === "schedule" ? CALENDAR : HOME;
    if (pathname.startsWith("/dashboard/admin/notes") || pathname.startsWith("/dashboard/notes")) return NOTES;
    if (pathname.startsWith("/dashboard/admin/assignments")) return ASSIGNMENTS;
    if (pathname.startsWith("/dashboard/admin/digging")) return DIGGING;
    if (pathname.startsWith(QNA)) return pathname === QNA ? same() : QNA;
    // 편집·이력·휴지통은 관리자 화면이므로 학생이 보는 글로 연다.
    const guide = /^\/dashboard\/guide(?:\/([^/]+))?/u.exec(pathname);
    if (guide) return guide[1] && guide[1] !== "trash" ? `/dashboard/guide/${guide[1]}` : "/dashboard/guide";
    const survey = /^\/community\/surveys(?:\/([^/]+))?/u.exec(pathname);
    if (survey) return survey[1] && survey[1] !== "new" ? `/community/surveys/${survey[1]}` : "/community/surveys";
    const post = /^\/community(?:\/([^/]+))?/u.exec(pathname);
    if (post) return post[1] && post[1] !== "new" && post[1] !== "trash" ? `/community/${post[1]}` : pathname === COMMUNITY ? same() : COMMUNITY;
    if (pathname === "/dashboard/student" || pathname === DIGGING) return same();
    if (pathname.startsWith(NOTES)) return NOTES;
    if (pathname.startsWith("/dashboard/student/assignments")) return ASSIGNMENTS;
    return HOME;
  };
  return withStudentView(target(), studentId);
}
