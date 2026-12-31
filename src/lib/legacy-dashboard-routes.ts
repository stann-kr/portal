import { isCurriculumVisible } from "@/lib/curriculum-visibility";

export const STUDENT_LEGACY_REDIRECTS = {
  curriculum: "/dashboard/student?section=workspace&view=curriculum",
  assignments: "/dashboard/student?section=workspace&view=assignments",
} as const;

/** 예전 `/dashboard/student/curriculum` 주소. 커리큘럼이 숨겨져 있으면 학생 캘린더로 보낸다. */
export function getLegacyCurriculumRedirect(curriculumVisible = isCurriculumVisible()): string {
  return curriculumVisible ? STUDENT_LEGACY_REDIRECTS.curriculum : getLegacyCalendarRedirect("student");
}

export function getLegacyCalendarRedirect(role: "admin" | "student"): string {
  return role === "admin"
    ? "/dashboard/admin?section=schedule&view=calendar"
    : "/dashboard/student?section=workspace&view=calendar";
}

type LegacyRole = "admin" | "student";

/** 학생 상세 주소의 id 자리에 오지만 학생이 아닌 경로 조각. */
const NOT_STUDENT_IDS = new Set(["new", "archived", "members"]);

/** `keys`에 든 값만 옮긴다(여러 번 온 값은 모두). */
function copyParams(from: URLSearchParams, to: URLSearchParams, keys: readonly string[]): void {
  for (const key of keys) {
    for (const value of from.getAll(key)) to.append(key, value);
  }
}

/** `drop`에 든 값만 뺀 나머지를 그대로 둔다. */
function withoutParams(from: URLSearchParams, drop: readonly string[]): URLSearchParams {
  const next = new URLSearchParams();
  from.forEach((value, key) => {
    if (!drop.includes(key)) next.append(key, value);
  });
  return next;
}

function withQuery(pathname: string, params: URLSearchParams): string {
  const query = params.toString();
  return query ? `${pathname}?${query}` : pathname;
}

/**
 * 사용자가 아직 가지고 있을 수 있는 예전 주소(이미 보낸 알림·북마크·브라우저 기록)를 정식 주소로 바꾼다. 해당하지 않으면 null.
 * proxy(새로 열기), 셸의 메뉴 활성 표시(LoadingRole), 열린 앱의 알림 이동(ServiceWorkerNavigation)이 같은 규칙을 쓴다.
 * hash는 서버로 오지 않으므로 여기서 다루지 않는다. 브라우저는 redirect 뒤에도 원래 hash를 붙이고, 앱 안 이동은 부른 쪽이 다시 붙인다.
 * `role`을 모르면(알림 이동) 역할마다 도착지가 다른 주소는 null을 돌려 서버에 맡긴다.
 *
 * - `/dashboard/calendar` → 역할의 캘린더·일정(`date`·`item`, 관리자는 `student`도 넘긴다).
 * - `/dashboard/student/curriculum` → 학생 커리큘럼 보기(숨겨져 있으면 캘린더).
 * - `/dashboard/student/assignments` → 학생 과제 보기(`task`를 넘긴다).
 * - `/dashboard/admin/students/<id>/digging` → 학생 상세 디깅 탭(나머지 query를 넘긴다).
 * - `/dashboard/admin/students/<id>?tab=notes` → 학생 노트 화면(나머지 query를 넘긴다).
 * - 포탈 `?section=community`·`?section=announcements` → `/community`(검색어 `q`를 넘긴다).
 * - 포탈 `?create=today|lesson`(예전 위쪽 막대 +) → `create`만 뺀 같은 주소. 만들기는 이제 "+ 만들기" 목록이 연다.
 */
export function legacyRedirectTarget({
  role,
  pathname,
  search,
}: {
  role: LegacyRole | null;
  pathname: string;
  search: string;
}): string | null {
  const path = pathname.length > 1 ? pathname.replace(/\/+$/u, "") : pathname;
  const params = new URLSearchParams(search);

  if (path === "/dashboard/calendar") {
    if (!role) return null;
    const target = new URLSearchParams(role === "admin" ? { section: "schedule", view: "calendar" } : { section: "workspace", view: "calendar" });
    copyParams(params, target, role === "admin" ? ["student", "date", "item"] : ["date", "item"]);
    return withQuery(`/dashboard/${role}`, target);
  }
  if (path === "/dashboard/student/curriculum") return getLegacyCurriculumRedirect();
  if (path === "/dashboard/student/assignments") {
    const target = new URLSearchParams({ section: "workspace", view: "assignments" });
    copyParams(params, target, ["task"]);
    return withQuery("/dashboard/student", target);
  }

  const digging = /^\/dashboard\/admin\/students\/([^/]+)\/digging$/u.exec(path);
  if (digging && !NOT_STUDENT_IDS.has(digging[1]!)) {
    const target = new URLSearchParams({ tab: "digging" });
    withoutParams(params, ["tab"]).forEach((value, key) => target.append(key, value));
    return withQuery(`/dashboard/admin/students/${digging[1]}`, target);
  }
  const detail = /^\/dashboard\/admin\/students\/([^/]+)$/u.exec(path);
  if (detail && !NOT_STUDENT_IDS.has(detail[1]!) && params.get("tab") === "notes") {
    return withQuery(`/dashboard/admin/students/${detail[1]}/notes`, withoutParams(params, ["tab"]));
  }

  if (path === "/dashboard/student" || path === "/dashboard/admin") {
    const section = params.get("section");
    if (section === "community" || section === "announcements") {
      const target = new URLSearchParams(section === "announcements" ? { boardType: "ANNOUNCEMENT" } : {});
      copyParams(params, target, ["q"]);
      return withQuery("/community", target);
    }
    if (params.has("create")) return withQuery(path, withoutParams(params, ["create"]));
  }
  return null;
}

/**
 * 열린 앱 안에서 여는 주소(알림 누르기)를 정식 주소로 바꾸고 hash를 그대로 붙인다. 예전 주소가 아니면 그대로 돌려준다.
 * 서버 redirect를 거치면 앱 안 이동에서 hash(`#digging-day-날짜`)를 잃으므로 먼저 바꾼다.
 */
export function canonicalInAppHref(href: string, role: LegacyRole | null = null): string {
  const hashAt = href.indexOf("#");
  const hash = hashAt >= 0 ? href.slice(hashAt) : "";
  const withoutHash = hashAt >= 0 ? href.slice(0, hashAt) : href;
  const searchAt = withoutHash.indexOf("?");
  const pathname = searchAt >= 0 ? withoutHash.slice(0, searchAt) : withoutHash;
  const search = searchAt >= 0 ? withoutHash.slice(searchAt) : "";
  const target = legacyRedirectTarget({ role, pathname, search });
  return target ? `${target}${hash}` : href;
}
