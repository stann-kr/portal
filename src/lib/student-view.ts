/**
 * "학생 시선으로 보기"(관리자가 학생이 받는 화면을 보기 전용으로 보는 탭)의 표시.
 * 원본은 그 탭 주소의 `?viewAs=<학생 id>`뿐이다. 쿠키·localStorage에 두지 않아 다른 탭은 관리자 그대로다.
 * 표시는 권한을 넓히지 않는다. 받아들일지는 `auth-guard.ts`가 DB로 확인한 관리자에게만 정한다.
 */
export const STUDENT_VIEW_PARAM = "viewAs";
/** 보기 탭의 fetch가 붙이는 표시(주소가 빠진 요청의 안전장치). */
export const STUDENT_VIEW_HEADER = "x-portal-student-view";
/** proxy가 요청 주소의 `viewAs`를 옮겨 적는 header. server component·action은 요청 주소를 읽을 수 없다. */
export const STUDENT_VIEW_URL_HEADER = "x-portal-student-view-url";
export const STUDENT_VIEW_WRITE_MESSAGE = "학생 시선에서는 저장하지 않습니다.";
/** 보기 전용으로 거절한 action 오류의 digest. production은 문구를 지우고 digest만 화면으로 보낸다. */
export const STUDENT_VIEW_ERROR_DIGEST = "STUDENT_VIEW_READ_ONLY";
/** 켜기 전 화면. 이 탭의 sessionStorage에만 둔다. */
export const STUDENT_VIEW_RETURN_KEY = "portal:student-view:return-to";

const STUDENT_ID = /^[A-Za-z0-9_-]{1,64}$/u;

export function isStudentViewId(value: string): boolean {
  return STUDENT_ID.test(value);
}

/** 주소의 `viewAs`. 없으면 null, 있으면 모양이 틀려도 그대로 돌려준다(틀린 표시를 "표시 없음"으로 보지 않는다). */
export function studentViewParam(search: string | URLSearchParams): string | null {
  return new URLSearchParams(search).get(STUDENT_VIEW_PARAM);
}

export type StudentViewSignal = { kind: "none" } | { kind: "student"; studentId: string } | { kind: "invalid" };

type HeaderReader = { get(name: string): string | null };

/** 같은 origin에서 온 Referer의 `viewAs`. */
function refererParam(headers: HeaderReader): string | null {
  const referer = headers.get("referer");
  if (!referer) return null;
  try {
    const url = new URL(referer);
    const hosts = [headers.get("host"), headers.get("x-forwarded-host")];
    return hosts.includes(url.host) ? studentViewParam(url.searchParams) : null;
  } catch {
    return null;
  }
}

/** 주소·header·Referer 가운데 하나라도 가리키면 표시가 있는 요청이다. 서로 다르거나 모양이 틀리면 거절한다. */
export function readStudentViewSignal(headers: HeaderReader): StudentViewSignal {
  const found = [headers.get(STUDENT_VIEW_URL_HEADER), headers.get(STUDENT_VIEW_HEADER), refererParam(headers)]
    .filter((value): value is string => value !== null);
  if (found.length === 0) return { kind: "none" };
  const [studentId] = found;
  return found.every((value) => value === studentId) && isStudentViewId(studentId!)
    ? { kind: "student", studentId: studentId! }
    : { kind: "invalid" };
}

/** 앱 안 주소에 보기 표시를 붙인다. 다른 사이트 주소·hash만 있는 주소는 그대로 둔다. */
export function withStudentView(href: string, studentId: string | null): string {
  if (!studentId || href.startsWith("#")) return href;
  const inApp = href.startsWith("/") && !href.startsWith("//");
  if (!inApp && !href.startsWith("?")) return href;
  const hashAt = href.indexOf("#");
  const hash = hashAt >= 0 ? href.slice(hashAt) : "";
  const path = hashAt >= 0 ? href.slice(0, hashAt) : href;
  const searchAt = path.indexOf("?");
  const params = new URLSearchParams(searchAt >= 0 ? path.slice(searchAt) : "");
  if (params.get(STUDENT_VIEW_PARAM) === studentId) return href;
  params.set(STUDENT_VIEW_PARAM, studentId);
  return `${searchAt >= 0 ? path.slice(0, searchAt) : path}?${params}${hash}`;
}

/** 지금 탭이 보기 탭이면 그 학생 id. 서버 렌더에서는 null이다(서버가 그린 링크는 `useStudentViewHref`가 붙인다). */
export function currentStudentViewId(): string | null {
  return typeof window === "undefined" ? null : studentViewParam(window.location.search);
}

/** 라우터·history로 옮기는 주소가 이 탭의 보기 표시를 잃지 않게 한다. 관리자 탭에서는 그대로다. */
export function keepStudentView(href: string): string {
  return withStudentView(href, currentStudentViewId());
}
