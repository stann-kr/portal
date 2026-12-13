import {
  BookOpen,
  BookOpenText,
  CalendarDays,
  CircleHelp,
  NotebookPen,
  FilePlay,
  FileText,
  House,
  Inbox,
  type LucideIcon,
  MessageSquare,
  Music,
  SlidersVertical,
  Users,
} from "lucide-react";
import { CALENDAR_SYNC_ADMIN_PATH } from "@/lib/calendar-sync/google-oauth-result";
import { isCurriculumVisible } from "@/lib/curriculum-visibility";

export type AppRole = "admin" | "student";

/** 운영 도구. 캘린더 동기화 설정(CALENDAR_SYNC_ADMIN_PATH)은 운영 도구에서 들어가는 하위 화면이다. */
const ADMIN_OPERATIONS_HREF = "/dashboard/admin/operations";

/** 관리자 전체 노트(학생 필터로 한 학생만 볼 수 있다). 사이드바 "노트"와 일정 머리줄 "전체 노트 보기"가 연다. */
const ADMIN_NOTES_HREF = "/dashboard/admin/notes";

/** 관리자 전체 과제(피드백 대기·아직 안 낸 과제·최근 확인한 제출, 학생 필터). 사이드바 "과제"와 업무함 "전체 과제"가 연다. */
export const ADMIN_ASSIGNMENTS_HREF = "/dashboard/admin/assignments";

/** 관리자 디깅(학생들이 디깅한 날과 피드백 여부, 학생 필터). 사이드바 "디깅"이 연다(캔버스 FlowGaps1123 ②). */
export const ADMIN_DIGGING_HREF = "/dashboard/admin/digging";

/** 관리자 메모(노트 없이 학생·날짜마다 남기는 메모, 날짜 먼저 고르기). 사이드바 "메모"와 업무함 레슨 줄 "메모"가 연다(캔버스 MemoNav1127). */
export const ADMIN_MEMOS_HREF = "/dashboard/admin/memos";

/** 메모 화면 주소. 날짜가 오늘이면 주소에 남기지 않는다(새로고침하면 그날의 오늘로 연다). */
export function buildAdminMemoHref({ date, studentId, today }: { date?: string; studentId?: string | null; today?: string }): string {
  const params = new URLSearchParams();
  if (date && date !== today) params.set("date", date);
  if (studentId) params.set("student", studentId);
  const query = params.toString();
  return query ? `${ADMIN_MEMOS_HREF}?${query}` : ADMIN_MEMOS_HREF;
}

/** 대상(학생·그룹)을 먼저 고른 뒤 이미 있는 작성 화면을 여는 고르기 화면(캔버스 AdminUx1123 ①). */
export const ADMIN_NOTE_PICKER_HREF = `${ADMIN_NOTES_HREF}/new`;
export const ADMIN_ASSIGNMENT_PICKER_HREF = `${ADMIN_ASSIGNMENTS_HREF}/new`;

/** 학생·관리자가 같은 주소로 여는 공용 가이드. */
const GUIDE_HREF = "/dashboard/guide";

export type AppNavItem = {
  id: string;
  label: string;
  href: string;
  Icon: LucideIcon;
};

/**
 * 사이드바 메뉴. 같은 포탈 화면의 구역은 `?section=`·`?view=` 주소로 표현해
 * 새로고침·뒤로가기·공유가 같은 위치를 연다.
 */
export const APP_NAV_ITEMS: Record<AppRole, readonly AppNavItem[]> = {
  student: [
    { id: "today", label: "홈", href: "/dashboard/student?section=today", Icon: House },
    // 보기는 고정하지 않는다. 캘린더가 기기의 직전 보기(없으면 좁은 화면 일별·넓은 화면 달력)를 고른다.
    { id: "calendar", label: "캘린더", href: "/dashboard/student?section=workspace", Icon: CalendarDays },
    { id: "notes", label: "노트", href: "/dashboard/student/notes", Icon: FileText },
    { id: "assignments", label: "과제", href: "/dashboard/student?section=workspace&view=assignments", Icon: FilePlay },
    // 커리큘럼은 스위치가 켜졌을 때만 메뉴에 둔다(src/lib/curriculum-visibility.ts).
    ...(isCurriculumVisible()
      ? [{ id: "curriculum", label: "커리큘럼", href: "/dashboard/student?section=workspace&view=curriculum", Icon: BookOpen }]
      : []),
    { id: "digging", label: "디깅", href: "/dashboard/student/digging", Icon: Music },
    { id: "guide", label: "가이드", href: GUIDE_HREF, Icon: BookOpenText },
    { id: "qna", label: "Q&A", href: "/dashboard/qna", Icon: CircleHelp },
    { id: "community", label: "커뮤니티", href: "/community", Icon: MessageSquare },
  ],
  admin: [
    { id: "work", label: "업무함", href: "/dashboard/admin?section=work", Icon: Inbox },
    { id: "students", label: "학생", href: "/dashboard/admin?section=students", Icon: Users },
    { id: "schedule", label: "일정", href: "/dashboard/admin?section=schedule", Icon: CalendarDays },
    { id: "notes", label: "노트", href: ADMIN_NOTES_HREF, Icon: FileText },
    { id: "assignments", label: "과제", href: ADMIN_ASSIGNMENTS_HREF, Icon: FilePlay },
    { id: "digging", label: "디깅", href: ADMIN_DIGGING_HREF, Icon: Music },
    { id: "memos", label: "메모", href: ADMIN_MEMOS_HREF, Icon: NotebookPen },
    { id: "guide", label: "가이드", href: GUIDE_HREF, Icon: BookOpenText },
    { id: "qna", label: "Q&A", href: "/dashboard/qna", Icon: CircleHelp },
    { id: "community", label: "커뮤니티", href: "/community", Icon: MessageSquare },
    { id: "operations", label: "운영 도구", href: ADMIN_OPERATIONS_HREF, Icon: SlidersVertical },
  ],
};

/**
 * 이 사용자에게 보일 메뉴. 가이드가 열리지 않은 학생에게는 "가이드"를 뺀다(주소로 직접 들어오면 안내만 보인다).
 */
export function visibleNavItems(role: AppRole, options: { guideHidden?: boolean } = {}): readonly AppNavItem[] {
  const items = APP_NAV_ITEMS[role];
  return role === "student" && options.guideHidden ? items.filter((item) => item.id !== "guide") : items;
}

type Location = { pathname: string; searchParams: URLSearchParams };

/** 주소(쿼리 포함 가능)가 관리자 전체 노트 목록인지. 노트 문서는 `returnTo`로 어디서 열렸는지 안다. */
function isAdminNotesPath(path: string | null): boolean {
  if (!path) return false;
  const pathname = path.split(/[?#]/u)[0];
  return pathname === ADMIN_NOTES_HREF || pathname.startsWith(`${ADMIN_NOTES_HREF}/`);
}

/** 현재 주소가 어느 메뉴에 속하는지 정한다. 상세·작성·휴지통 화면도 상위 메뉴를 표시한다. */
export function resolveActiveNavItem(role: AppRole, { pathname, searchParams }: Location): string | null {
  const section = searchParams.get("section");
  if (role === "student") {
    if (pathname === "/dashboard/student") {
      if (section === "workspace") {
        const view = searchParams.get("view") ?? "calendar";
        // 달력·일별·전체 보기는 모두 캘린더 메뉴다. 숨긴 커리큘럼 주소는 화면처럼 캘린더로 본다.
        if (view === "curriculum") return isCurriculumVisible() ? view : "calendar";
        return view === "assignments" ? view : "calendar";
      }
      return "today";
    }
    if (pathname.startsWith("/dashboard/student/notes") || pathname.startsWith("/dashboard/notes")) return "notes";
    if (pathname.startsWith("/dashboard/student/assignments")) return "assignments";
    if (pathname.startsWith("/dashboard/student/digging")) return "digging";
  } else {
    if (pathname === "/dashboard/admin") {
      const ids = ["work", "students", "schedule"];
      if (section && ids.includes(section)) return section;
      return "work";
    }
    // 전체 노트와, 거기서 연 노트 문서·변경 이력은 노트 메뉴다. 학생 상세에서 연 노트는 학생 메뉴로 남는다.
    if (isAdminNotesPath(pathname)) return "notes";
    if (pathname.startsWith("/dashboard/notes") && isAdminNotesPath(searchParams.get("returnTo"))) return "notes";
    // 전체 과제와, 관리자가 연 과제 상세(학생 과제 주소를 함께 쓴다)는 과제 메뉴다.
    if (pathname === ADMIN_ASSIGNMENTS_HREF || pathname.startsWith(`${ADMIN_ASSIGNMENTS_HREF}/`)) return "assignments";
    if (pathname.startsWith("/dashboard/student/assignments")) return "assignments";
    if (pathname === ADMIN_DIGGING_HREF || pathname.startsWith(`${ADMIN_DIGGING_HREF}/`)) return "digging";
    if (pathname === ADMIN_MEMOS_HREF) return "memos";
    if (pathname.startsWith("/dashboard/admin/students") || pathname.startsWith("/dashboard/notes")) return "students";
    if (
      pathname.startsWith(ADMIN_OPERATIONS_HREF) ||
      pathname.startsWith("/dashboard/admin/categories") ||
      pathname.startsWith(CALENDAR_SYNC_ADMIN_PATH)
    ) {
      return "operations";
    }
  }
  if (pathname === GUIDE_HREF || pathname.startsWith(`${GUIDE_HREF}/`)) return "guide";
  if (pathname.startsWith("/dashboard/qna")) return "qna";
  if (pathname.startsWith("/community")) return "community";
  return null;
}

/** 좁은 화면 위쪽 막대(MobileSpec): 왼쪽은 메뉴 또는 뒤로, 가운데 제목, 오른쪽은 화면의 주 행동. */
export type MobileTopBarConfig = {
  title: string;
  back?: { href: string; label: string };
  action?: { href: string; label: string };
};

const STUDENT_NOTES_HREF = "/dashboard/student/notes";
const STUDENT_CALENDAR_HREF = "/dashboard/student?section=workspace";
const ADMIN_STUDENTS_HREF = "/dashboard/admin?section=students";

/**
 * 빠른 만들기(학생 `create=today`)·레슨 예약(관리자 `create=lesson`)을 여는 주소. 캘린더가 `create` 값을 읽고 지운다.
 * 지금 보는 보기·학생 같은 주소 값은 그대로 두어 +를 눌러도 화면 문맥이 바뀌지 않는다.
 */
export function quickCreateHref(base: string, create: "today" | "lesson", keep?: URLSearchParams): string {
  const url = new URL(base, "http://portal.local");
  keep?.forEach((value, key) => {
    if (key !== "create") url.searchParams.set(key, value);
  });
  url.searchParams.set("create", create);
  return `${url.pathname}${url.search}`;
}

/** 주소에서 위쪽 막대의 기본값을 정한다. 화면이 더 정확한 제목·행동을 가지면 MobileTopBar로 덮어쓴다. */
export function resolveMobileTopBar(role: AppRole, location: Location): MobileTopBarConfig {
  const { pathname, searchParams } = location;
  const navLabel = (id: string | null) => APP_NAV_ITEMS[role].find((item) => item.id === id)?.label ?? "Portal";

  if (pathname === "/dashboard/drafts") {
    return { title: "이전 초안 보관함", back: { href: role === "admin" ? "/dashboard/admin" : "/dashboard/student", label: "홈으로 돌아가기" } };
  }
  if (pathname === "/dashboard/student/notes/new" || /^\/dashboard\/admin\/students\/[^/]+\/notes\/new$/u.test(pathname)) {
    return { title: "새 노트", back: { href: role === "admin" ? ADMIN_NOTES_HREF : STUDENT_NOTES_HREF, label: "노트 목록으로" } };
  }
  if (pathname.startsWith("/dashboard/student/assignments/analysis/")) {
    return { title: "믹스셋 분석", back: { href: `${STUDENT_CALENDAR_HREF}&view=assignments`, label: "과제 목록으로" } };
  }
  if (pathname.startsWith("/dashboard/qna")) {
    const back = { href: "/dashboard/qna", label: "Q&A 목록으로" };
    if (pathname === "/dashboard/qna") return { title: "Q&A", action: role === "student" ? { href: "/dashboard/qna/new", label: "새 질문" } : undefined };
    if (pathname === "/dashboard/qna/new") return { title: "새 질문 작성", back };
    if (pathname === "/dashboard/qna/trash") return { title: "휴지통", back };
    return { title: "Q&A", back };
  }
  if (pathname === GUIDE_HREF || pathname.startsWith(`${GUIDE_HREF}/`)) {
    const editMatch = /^\/dashboard\/guide\/([^/]+)\/edit$/u.exec(pathname);
    if (editMatch) return { title: "가이드 편집", back: { href: `${GUIDE_HREF}/${editMatch[1]}`, label: "가이드로 돌아가기" } };
    if (pathname === `${GUIDE_HREF}/trash`) {
      return { title: "가이드", back: { href: GUIDE_HREF, label: "가이드로 돌아가기" } };
    }
    const historyMatch = /^\/dashboard\/guide\/([^/]+)\/history$/u.exec(pathname);
    if (historyMatch) return { title: "가이드", back: { href: `${GUIDE_HREF}/${historyMatch[1]}`, label: "페이지로 돌아가기" } };
    return { title: "가이드" };
  }
  if (pathname.startsWith("/community")) {
    const back = { href: "/community", label: "커뮤니티 목록으로" };
    if (pathname === "/community") return { title: "커뮤니티", action: { href: "/community/new", label: "새 글" } };
    if (pathname === "/community/new") return { title: "새 게시물", back };
    if (pathname === "/community/trash") return { title: "휴지통", back };
    return { title: "커뮤니티", back };
  }

  if (role === "student") {
    if (pathname === "/dashboard/student") {
      const active = resolveActiveNavItem(role, location);
      if (active === "calendar") {
        return { title: "캘린더", action: { href: quickCreateHref(STUDENT_CALENDAR_HREF, "today", searchParams), label: "새로 만들기" } };
      }
      if (active === "today") return { title: "홈", action: { href: quickCreateHref(STUDENT_CALENDAR_HREF, "today"), label: "새로 만들기" } };
      return { title: navLabel(active) };
    }
    if (pathname === STUDENT_NOTES_HREF) return { title: "노트", action: { href: `${STUDENT_NOTES_HREF}/new`, label: "새 노트" } };
    if (pathname.startsWith("/dashboard/student/notes") || pathname.startsWith("/dashboard/notes")) {
      return { title: "노트", back: { href: STUDENT_NOTES_HREF, label: "노트 목록으로" } };
    }
    if (pathname.startsWith("/dashboard/student/assignments/")) {
      return { title: "과제", back: { href: "/dashboard/student?section=workspace&view=assignments", label: "과제 목록으로" } };
    }
    if (pathname.startsWith("/dashboard/student/digging")) return { title: "디깅 보드" };
    return { title: navLabel(resolveActiveNavItem(role, location)) };
  }

  if (pathname === "/dashboard/admin") {
    const active = resolveActiveNavItem(role, location);
    if (active === "work" || active === "schedule") {
      const student = searchParams.get("student");
      const keep = new URLSearchParams(student ? { student } : {});
      return { title: navLabel(active), action: { href: quickCreateHref("/dashboard/admin?section=schedule", "lesson", keep), label: "레슨 예약" } };
    }
    if (active === "students") return { title: "학생", action: { href: "/dashboard/admin/students/new", label: "수강생 추가" } };
    return { title: navLabel(active) };
  }
  if (pathname === ADMIN_NOTES_HREF) return { title: "전체 노트", action: { href: ADMIN_NOTE_PICKER_HREF, label: "새 노트" } };
  if (pathname === ADMIN_NOTE_PICKER_HREF) return { title: "새 노트", back: { href: ADMIN_NOTES_HREF, label: "노트 목록으로" } };
  if (pathname === ADMIN_ASSIGNMENTS_HREF) return { title: "과제", action: { href: ADMIN_ASSIGNMENT_PICKER_HREF, label: "과제 내기" } };
  if (pathname === ADMIN_DIGGING_HREF) return { title: "디깅" };
  if (pathname === ADMIN_MEMOS_HREF) return { title: "메모" };
  if (pathname === ADMIN_ASSIGNMENT_PICKER_HREF) return { title: "과제 내기", back: { href: ADMIN_ASSIGNMENTS_HREF, label: "과제로" } };
  if (pathname.startsWith("/dashboard/student/assignments/")) {
    return { title: "과제", back: { href: ADMIN_ASSIGNMENTS_HREF, label: "과제로" } };
  }
  if (pathname === "/dashboard/admin/students/new") return { title: "수강생 추가", back: { href: ADMIN_STUDENTS_HREF, label: "학생 목록으로" } };
  if (pathname === "/dashboard/admin/students/archived") {
    return { title: "수강 종료한 학생", back: { href: ADMIN_STUDENTS_HREF, label: "학생 목록으로" } };
  }
  if (pathname.startsWith("/dashboard/admin/students/archived/")) {
    return { title: "수강 종료한 학생", back: { href: "/dashboard/admin/students/archived", label: "수강 종료한 학생으로" } };
  }
  if (pathname.startsWith("/dashboard/admin/students/") || pathname.startsWith("/dashboard/notes")) {
    return { title: "학생", back: { href: ADMIN_STUDENTS_HREF, label: "학생 목록으로" } };
  }
  if (pathname.startsWith(CALENDAR_SYNC_ADMIN_PATH)) {
    return { title: "캘린더 동기화", back: { href: ADMIN_OPERATIONS_HREF, label: "운영 도구로 돌아가기" } };
  }
  if (pathname.startsWith("/dashboard/admin/categories")) {
    return { title: "커뮤니티 채널", back: { href: "/community", label: "커뮤니티로 돌아가기" } };
  }
  return { title: navLabel(resolveActiveNavItem(role, location)) };
}

/**
 * 같은 포탈 화면 안의 구역 이동은 서버를 다시 부르지 않는다. 주소만 바꾸고 popstate를 보내면
 * 포탈 구역과 워크스페이스 보기가 각자 주소를 다시 읽는다.
 */
export function navigateWithinPage(href: string): boolean {
  const target = new URL(href, window.location.href);
  if (target.pathname !== window.location.pathname) return false;
  if (`${target.pathname}${target.search}` !== `${window.location.pathname}${window.location.search}`) {
    window.history.pushState(window.history.state, "", `${target.pathname}${target.search}${target.hash}`);
  }
  window.dispatchEvent(new window.PopStateEvent("popstate", { state: window.history.state }));
  return true;
}

/** 사이드바 메뉴 옆 숫자 배지를 다는 메뉴(Stann 업무함). */
export const WORK_BADGE_NAV_ID = "work";

/** 업무함 숫자 배지 글자. 0 이하이면 숨기고(null) 99를 넘으면 "99+"로 줄인다. */
export function formatWorkBadge(count: number | null | undefined): { text: string; label: string } | null {
  if (!count || !Number.isFinite(count) || count <= 0) return null;
  const whole = Math.floor(count);
  return { text: whole > 99 ? "99+" : String(whole), label: `처리할 일 ${whole}건` };
}
