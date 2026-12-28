import { STUDENT_VIEW_RETURN_KEY, currentStudentViewId } from "@/lib/student-view";
import { studentViewDestination } from "@/lib/student-view-entry";
import { safeReturnPath } from "@/lib/safe-return-path";

/**
 * 켜기·학생 바꾸기·돌아가기는 문서를 새로 연다(라우터가 받아 둔 다른 권한의 화면을 남기지 않는다).
 * Referer를 보내지 않아야 앞 화면의 보기 표시가 다음 화면의 표시로 읽히지 않는다.
 */
function openDocument(href: string) {
  const link = document.createElement("a");
  link.href = href;
  link.rel = "noreferrer";
  link.referrerPolicy = "no-referrer";
  link.hidden = true;
  // 앱의 링크 처리(라우터·이동 막대·보기 표시 붙이기)를 거치지 않게 문서 밖에서 누른다.
  link.click();
}

export function openStudentView(studentId: string, sameStudent: boolean) {
  const { pathname, search, hash } = window.location;
  if (currentStudentViewId() === null) {
    try { window.sessionStorage.setItem(STUDENT_VIEW_RETURN_KEY, `${pathname}${search}${hash}`); } catch { /* 돌아갈 곳을 모르면 업무함으로 간다. */ }
  }
  openDocument(studentViewDestination({ pathname, search, studentId, sameStudent }));
}

export function leaveStudentView() {
  let saved: string | null = null;
  try { saved = window.sessionStorage.getItem(STUDENT_VIEW_RETURN_KEY); } catch { /* 저장소를 못 읽으면 업무함으로 간다. */ }
  const target = safeReturnPath(saved, "/dashboard/admin");
  openDocument(new URL(target, window.location.origin).searchParams.has("viewAs") ? "/dashboard/admin" : target);
}
