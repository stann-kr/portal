import { keepStudentView } from "@/lib/student-view";
import { guardAppNavigation } from "./panes/pane-navigation";
import {
  BookOpen,
  BookOpenText,
  CalendarDays,
  CircleHelp,
  FilePlay,
  FileText,
  House,
  Inbox,
  type LucideIcon,
  MessageSquare,
  Music,
  NotebookPen,
  Users,
} from "lucide-react";
import { CALENDAR_SYNC_ADMIN_PATH } from "@/lib/calendar-sync/google-oauth-result";
import { isCurriculumVisible } from "@/lib/curriculum-visibility";
import { pastRowsParam } from "@/lib/past-rows";

export type AppRole = "admin" | "student";

/** 운영 도구. 사이드바가 아니라 계정 메뉴에서 연다(캔버스 Simplify1216 ①). 캘린더 동기화 설정은 그 하위 화면이다. */
export const ADMIN_OPERATIONS_HREF = "/dashboard/admin/operations";

/** 관리자 전체 노트(학생 필터로 한 학생만 볼 수 있다). 사이드바 "노트"와 일정 머리줄 "전체 노트 보기"가 연다. */
const ADMIN_NOTES_HREF = "/dashboard/admin/notes";

/** 관리자 전체 과제(피드백 대기·아직 안 낸 과제·지난 과제, 학생 필터). 사이드바 "과제"와 업무함 "전체 과제"가 연다. */
export const ADMIN_ASSIGNMENTS_HREF = "/dashboard/admin/assignments";

/** 관리자 디깅(학생들이 디깅한 날과 피드백 여부, 학생 필터). 사이드바 "디깅"이 연다(캔버스 FlowGaps1123 ②). */
export const ADMIN_DIGGING_HREF = "/dashboard/admin/digging";

/** 관리자 메모(노트 없이 학생·날짜마다 남기는 메모, 날짜 먼저 고르기). 사이드바 "메모"와 업무함 레슨 줄 "메모"가 연다(캔버스 MemoNav1127, 2026-12-17 사용자 결정으로 사이드바에 다시 둔다). */
export const ADMIN_MEMOS_HREF = "/dashboard/admin/memos";

/** 메모 화면 주소. 날짜가 오늘이면 주소에 남기지 않는다(새로고침하면 그날의 오늘로 연다). */
export function buildAdminMemoHref({ date, studentId, today, pastRows }: { date?: string; studentId?: string | null; today?: string; pastRows?: number }): string {
  const params = new URLSearchParams();
  if (date && date !== today) params.set("date", date);
  if (studentId) params.set("student", studentId);
  const past = pastRows ? pastRowsParam(pastRows) : null;
  if (past) params.set("past", past);
  const query = params.toString();
  return query ? `${ADMIN_MEMOS_HREF}?${query}` : ADMIN_MEMOS_HREF;
}

/** 대상(학생·그룹)을 먼저 고른 뒤 이미 있는 작성 화면을 여는 고르기 화면(캔버스 AdminUx1123 ①). */
export const ADMIN_NOTE_PICKER_HREF = `${ADMIN_NOTES_HREF}/new`;
export const ADMIN_ASSIGNMENT_PICKER_HREF = `${ADMIN_ASSIGNMENTS_HREF}/new`;

/** 학생·관리자가 같은 주소로 여는 공용 가이드. */
const GUIDE_HREF = "/dashboard/guide";

const STUDENT_WORKSPACE_HREF = "/dashboard/student?section=workspace";
const STUDENT_ASSIGNMENTS_VIEW_HREF = `${STUDENT_WORKSPACE_HREF}&view=assignments`;
const STUDENT_DIGGING_HREF = "/dashboard/student/digging";
const QNA_HREF = "/dashboard/qna";
const COMMUNITY_HREF = "/community";
const ADMIN_STUDENTS_HREF = "/dashboard/admin?section=students";
const ADMIN_STUDENT_DETAIL_PREFIX = "/dashboard/admin/students";

export type AppNavItem = {
  id: string;
  label: string;
  href: string;
  Icon: LucideIcon;
};

/**
 * 학생 사이드바. 위쪽 탭·하위 탭 없이 갈 곳을 모두 사이드바에 바로 둔다(2026-12-17 사용자 결정 "서브메뉴들 전부 그냥 빼자").
 * 커리큘럼은 스위치가 켜졌을 때만 둔다(src/lib/curriculum-visibility.ts).
 */
export function studentNavItems(curriculumVisible: boolean = isCurriculumVisible()): readonly AppNavItem[] {
  return [
    { id: "today", label: "홈", href: "/dashboard/student?section=today", Icon: House },
    // 보기는 고정하지 않는다. 캘린더가 기기의 직전 보기(없으면 좁은 화면 일별·넓은 화면 달력)를 고른다.
    { id: "calendar", label: "캘린더", href: STUDENT_WORKSPACE_HREF, Icon: CalendarDays },
    { id: "assignments", label: "과제", href: STUDENT_ASSIGNMENTS_VIEW_HREF, Icon: FilePlay },
    { id: "digging", label: "디깅", href: STUDENT_DIGGING_HREF, Icon: Music },
    ...(curriculumVisible ? [{ id: "curriculum", label: "커리큘럼", href: `${STUDENT_WORKSPACE_HREF}&view=curriculum`, Icon: BookOpen }] : []),
    { id: "notes", label: "노트", href: "/dashboard/student/notes", Icon: FileText },
    { id: "qna", label: "1:1 질문", href: QNA_HREF, Icon: CircleHelp },
    { id: "community", label: "커뮤니티", href: COMMUNITY_HREF, Icon: MessageSquare },
    { id: "guide", label: "가이드", href: GUIDE_HREF, Icon: BookOpenText },
  ];
}

/**
 * 사이드바 메뉴(캔버스 Simplify1216 ①, 2026-12-17 사용자 결정: 묶음·위쪽 탭·하위 탭을 없애고 평평하게).
 * 메모는 수업 진도·다음 수업 참고로 자주 쓰므로 사이드바에 둔다(2026-12-17 사용자 결정 "너무 숨겨져 있다").
 * 운영 도구는 계정 메뉴에서 연다. 옛 주소는 그대로 열리고 자기 메뉴가 활성으로 보인다.
 */
export const APP_NAV_ITEMS: Record<AppRole, readonly AppNavItem[]> = {
  student: studentNavItems(),
  admin: [
    { id: "work", label: "업무함", href: "/dashboard/admin?section=work", Icon: Inbox },
    { id: "students", label: "학생", href: ADMIN_STUDENTS_HREF, Icon: Users },
    { id: "schedule", label: "일정", href: "/dashboard/admin?section=schedule", Icon: CalendarDays },
    { id: "memos", label: "메모", href: ADMIN_MEMOS_HREF, Icon: NotebookPen },
    { id: "notes", label: "노트", href: ADMIN_NOTES_HREF, Icon: FileText },
    { id: "assignments", label: "과제", href: ADMIN_ASSIGNMENTS_HREF, Icon: FilePlay },
    { id: "digging", label: "디깅", href: ADMIN_DIGGING_HREF, Icon: Music },
    { id: "qna", label: "1:1 질문", href: QNA_HREF, Icon: CircleHelp },
    { id: "community", label: "커뮤니티", href: COMMUNITY_HREF, Icon: MessageSquare },
    { id: "guide", label: "가이드", href: GUIDE_HREF, Icon: BookOpenText },
  ],
};

/**
 * 이 사용자에게 보일 메뉴. 가이드가 열리지 않은 학생에게는 "가이드"를 뺀다(주소로 직접 들어오면 안내만 보인다).
 */
export function visibleNavItems(role: AppRole, options: { guideHidden?: boolean; member?: boolean } = {}): readonly AppNavItem[] {
  if (role === "student" && options.member) return [
    { id: "today", label: "홈", href: "/dashboard/student", Icon: House },
    { id: "community", label: "커뮤니티", href: COMMUNITY_HREF, Icon: MessageSquare },
    { id: "records", label: "지난 기록", href: "/dashboard/records", Icon: FileText },
    ...(!options.guideHidden ? [{ id: "guide", label: "가이드", href: GUIDE_HREF, Icon: BookOpenText }] : []),
  ];
  const items = APP_NAV_ITEMS[role];
  return role === "student" && options.guideHidden ? items.filter((item) => item.id !== "guide") : items;
}

type Location = { pathname: string; searchParams: URLSearchParams };

const underPath = (pathname: string, base: string) => pathname === base || pathname.startsWith(`${base}/`);

/** 주소(쿼리 포함 가능)가 Stann 학생 상세(학생별 노트·과제 탭 포함)인지. 노트 문서는 `returnTo`로 어디서 열렸는지 안다. */
function isAdminStudentDetailPath(path: string | null): boolean {
  if (!path) return false;
  return underPath(path.split(/[?#]/u)[0], ADMIN_STUDENT_DETAIL_PREFIX);
}

/** 돌아갈 주소(`returnTo`)가 가리키는 관리자 메뉴. 학생 상세는 학생, 업무함·일정은 그 구역이다. */
function adminOriginNavItem(returnTo: string | null): string | null {
  if (!returnTo?.startsWith("/") || returnTo.startsWith("//")) return null;
  if (isAdminStudentDetailPath(returnTo)) return "students";
  const url = new URL(returnTo, "https://portal.invalid");
  if (url.pathname !== "/dashboard/admin") return null;
  const section = url.searchParams.get("section");
  return section === "students" || section === "schedule" ? section : "work";
}

/** 사이드바 메뉴 대신 계정 메뉴에서 여는 관리자 화면(운영 도구·캘린더 동기화)의 이름. 계정 줄에 현재 위치로 표시한다. */
export function accountMenuLocation(role: AppRole, pathname: string): string | null {
  if (role !== "admin") return null;
  if (underPath(pathname, ADMIN_OPERATIONS_HREF)) return "운영 도구";
  if (underPath(pathname, CALENDAR_SYNC_ADMIN_PATH)) return "캘린더 동기화";
  return null;
}

/**
 * 현재 주소가 어느 메뉴에 속하는지 정한다. 메뉴마다 자기 화면만 켜고, 상세·작성·휴지통 화면은 부모 메뉴를 켠다
 * (과제 상세→과제, 질문→1:1 질문(Stann이 업무함·학생에서 열면 그 메뉴), 게시물·채널 관리→커뮤니티, 노트 문서→노트, 학생 상세→학생, 달력·주·일·전체 보기→캘린더).
 * `curriculumVisible`은 테스트가 두 상태를 모두 확인할 때만 넘긴다.
 */
export function resolveActiveNavItem(
  role: AppRole,
  { pathname, searchParams }: Location,
  curriculumVisible: boolean = isCurriculumVisible(),
): string | null {
  const section = searchParams.get("section");
  if (role === "student") {
    if (pathname === "/dashboard/records") return "records";
    if (pathname === "/dashboard/student") {
      if (section !== "workspace") return "today";
      const view = searchParams.get("view");
      if (view === "assignments") return "assignments";
      // 숨긴 커리큘럼 주소는 화면처럼 캘린더로 본다.
      if (view === "curriculum" && curriculumVisible) return "curriculum";
      return "calendar";
    }
    if (pathname.startsWith("/dashboard/student/notes") || pathname.startsWith("/dashboard/notes")) return "notes";
    if (pathname.startsWith("/dashboard/student/assignments")) return "assignments";
    if (underPath(pathname, STUDENT_DIGGING_HREF)) return "digging";
  } else {
    if (pathname === "/dashboard/admin") {
      const ids = ["work", "students", "schedule"];
      if (section && ids.includes(section)) return section;
      return "work";
    }
    if (pathname === ADMIN_MEMOS_HREF) return "memos";
    // 학생 상세(학생별 노트·과제·디깅 탭)와 수강 종료한 학생은 학생 메뉴다.
    if (isAdminStudentDetailPath(pathname)) return "students";
    // 노트 문서는 학생 상세에서 열었으면 학생, 그 밖(전체 노트·업무함·일정)에서 열었으면 노트 메뉴다.
    if (pathname.startsWith("/dashboard/notes")) return isAdminStudentDetailPath(searchParams.get("returnTo")) ? "students" : "notes";
    if (underPath(pathname, ADMIN_NOTES_HREF)) return "notes";
    // 전체 과제는 과제 메뉴다. 제출 상세(학생 과제 주소를 함께 쓴다)는 들어온 곳(학생·업무함·일정)의 메뉴를 켜고, 그 밖은 과제다.
    if (underPath(pathname, ADMIN_ASSIGNMENTS_HREF)) return "assignments";
    if (pathname.startsWith("/dashboard/student/assignments")) return adminOriginNavItem(searchParams.get("returnTo")) ?? "assignments";
    if (underPath(pathname, ADMIN_DIGGING_HREF)) return "digging";
    // 커뮤니티 채널 관리는 커뮤니티에서 들어간다.
    if (pathname.startsWith("/dashboard/admin/categories")) return "community";
    // 운영 도구와 캘린더 동기화는 계정 메뉴에서 연다. 사이드바에는 활성 메뉴가 없다.
    if (pathname.startsWith(ADMIN_OPERATIONS_HREF) || pathname.startsWith(CALENDAR_SYNC_ADMIN_PATH)) return null;
  }
  if (underPath(pathname, GUIDE_HREF)) return "guide";
  if (underPath(pathname, QNA_HREF)) {
    // 관리자가 연 질문 상세(이력 포함)도 제출 상세처럼 들어온 곳(학생·업무함·일정)의 메뉴를 켠다. 목록·휴지통과 그 밖은 1:1 질문이다.
    const thread = role === "admin" && !["", "new", "trash"].includes(pathname.slice(QNA_HREF.length + 1).split("/")[0]);
    return (thread ? adminOriginNavItem(searchParams.get("returnTo")) : null) ?? "qna";
  }
  if (underPath(pathname, COMMUNITY_HREF)) return "community";
  return null;
}

/**
 * 좁은 화면 위쪽 막대(MobileSpec): 왼쪽은 메뉴 또는 뒤로, 가운데 제목, 오른쪽은 "+ 만들기".
 * 오른쪽 +는 화면마다 다른 곳으로 가지 않고 같은 "+ 만들기" 목록을 연다(캔버스 Simplify1216 ⑤). `create`는 그 +를 둘지만 정한다.
 */
export type MobileTopBarConfig = {
  title: string;
  back?: { href: string; label: string };
  create?: boolean;
};

const STUDENT_NOTES_HREF = "/dashboard/student/notes";
/** 주소에서 위쪽 막대의 기본값을 정한다. 화면이 더 정확한 제목·행동을 가지면 MobileTopBar로 덮어쓴다. */
export function resolveMobileTopBar(role: AppRole, location: Location): MobileTopBarConfig {
  const { pathname } = location;
  const navLabel = (id: string | null) => APP_NAV_ITEMS[role].find((item) => item.id === id)?.label ?? "Portal";

  if (pathname === "/dashboard/records") return { title: "지난 기록" };
  if (pathname === "/dashboard/admin/students/members") return { title: "커뮤니티 멤버", back: { href: ADMIN_STUDENTS_HREF, label: "학생 목록으로" } };
  if (pathname === "/dashboard/drafts") {
    return { title: "이전 초안 보관함", back: { href: role === "admin" ? "/dashboard/admin" : "/dashboard/student", label: "홈으로 돌아가기" } };
  }
  if (pathname === "/dashboard/student/notes/new" || /^\/dashboard\/admin\/students\/[^/]+\/notes\/new$/u.test(pathname)) {
    return { title: "새 노트", back: { href: role === "admin" ? ADMIN_NOTES_HREF : STUDENT_NOTES_HREF, label: "노트 목록으로" } };
  }
  if (pathname.startsWith("/dashboard/student/assignments/analysis/")) {
    return { title: "믹스셋 분석", back: { href: STUDENT_ASSIGNMENTS_VIEW_HREF, label: "과제 목록으로" } };
  }
  if (pathname.startsWith("/dashboard/qna")) {
    const back = { href: "/dashboard/qna", label: "1:1 질문 목록으로" };
    if (pathname === "/dashboard/qna") return { title: "1:1 질문", create: role === "student" || undefined };
    if (pathname === "/dashboard/qna/new") return { title: "새 질문 작성", back };
    if (pathname === "/dashboard/qna/trash") return { title: "휴지통", back };
    return { title: "1:1 질문", back };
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
    if (pathname === "/community") return { title: "커뮤니티", create: true };
    // 설문은 게시판 줄의 한 칸이라 커뮤니티 목록처럼 뒤로가 없다.
    if (pathname === "/community/surveys") return { title: "커뮤니티" };
    if (pathname === "/community/new") return { title: "새 게시물", back };
    if (pathname === "/community/trash") return { title: "휴지통", back };
    return { title: "커뮤니티", back };
  }

  if (role === "student") {
    if (pathname === "/dashboard/student") {
      // 포탈 화면 안의 보기는 사이드바 메뉴 이름(캘린더·과제·커리큘럼)을 제목으로 쓴다.
      const active = resolveActiveNavItem(role, location);
      if (active === "calendar") return { title: "캘린더", create: true };
      if (active !== "today") return { title: navLabel(active) };
      return { title: "홈", create: true };
    }
    if (pathname === STUDENT_NOTES_HREF) return { title: "노트", create: true };
    if (pathname.startsWith("/dashboard/student/notes") || pathname.startsWith("/dashboard/notes")) {
      return { title: "노트", back: { href: STUDENT_NOTES_HREF, label: "노트 목록으로" } };
    }
    if (pathname.startsWith("/dashboard/student/assignments/")) {
      return { title: "과제", back: { href: STUDENT_ASSIGNMENTS_VIEW_HREF, label: "과제 목록으로" } };
    }
    if (pathname.startsWith("/dashboard/student/digging")) return { title: "디깅" };
    return { title: navLabel(resolveActiveNavItem(role, location)) };
  }

  if (pathname === "/dashboard/admin") {
    const active = resolveActiveNavItem(role, location);
    if (active === "work" || active === "schedule") return { title: navLabel(active), create: true };
    if (active === "students") return { title: "학생", create: true };
    return { title: navLabel(active) };
  }
  if (pathname === ADMIN_NOTES_HREF) return { title: "노트", create: true };
  if (pathname === ADMIN_NOTE_PICKER_HREF) return { title: "새 노트", back: { href: ADMIN_NOTES_HREF, label: "노트 목록으로" } };
  if (pathname === ADMIN_ASSIGNMENTS_HREF) return { title: "과제", create: true };
  if (pathname === ADMIN_DIGGING_HREF) return { title: "디깅" };
  if (pathname === ADMIN_MEMOS_HREF) return { title: "메모" };
  if (pathname === ADMIN_OPERATIONS_HREF) return { title: "운영 도구" };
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
  if (pathname.startsWith("/dashboard/notes") && resolveActiveNavItem(role, location) === "notes") {
    return { title: "노트", back: { href: ADMIN_NOTES_HREF, label: "노트 목록으로" } };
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
export function navigateWithinPage(destination: string): boolean {
  const href = keepStudentView(destination);
  const target = new URL(href, window.location.href);
  if (target.pathname !== window.location.pathname) return false;
  guardAppNavigation(href, () => {
    if (`${target.pathname}${target.search}` !== `${window.location.pathname}${window.location.search}`) {
      window.history.pushState(window.history.state, "", `${target.pathname}${target.search}${target.hash}`);
    }
    window.dispatchEvent(new window.PopStateEvent("popstate", { state: window.history.state }));
  });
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
