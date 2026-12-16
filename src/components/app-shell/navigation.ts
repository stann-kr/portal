import {
  BookOpenText,
  CalendarDays,
  FileText,
  GraduationCap,
  House,
  Inbox,
  type LucideIcon,
  MessagesSquare,
  Users,
} from "lucide-react";
import { CALENDAR_SYNC_ADMIN_PATH } from "@/lib/calendar-sync/google-oauth-result";
import { isCurriculumVisible } from "@/lib/curriculum-visibility";

export type AppRole = "admin" | "student";

/** 운영 도구. 사이드바가 아니라 계정 메뉴에서 연다(캔버스 Simplify1216 ①). 캘린더 동기화 설정은 그 하위 화면이다. */
export const ADMIN_OPERATIONS_HREF = "/dashboard/admin/operations";

/** 관리자 전체 노트(학생 필터로 한 학생만 볼 수 있다). "학생" 메뉴의 노트 탭과 일정 머리줄 "전체 노트 보기"가 연다. */
const ADMIN_NOTES_HREF = "/dashboard/admin/notes";

/** 관리자 전체 과제(피드백 대기·아직 안 낸 과제·최근 확인한 제출, 학생 필터). "학생" 메뉴의 과제 탭과 업무함 "전체 과제"가 연다. */
export const ADMIN_ASSIGNMENTS_HREF = "/dashboard/admin/assignments";

/** 관리자 디깅(학생들이 디깅한 날과 피드백 여부, 학생 필터). "학생" 메뉴의 디깅 탭이 연다(캔버스 FlowGaps1123 ②). */
export const ADMIN_DIGGING_HREF = "/dashboard/admin/digging";

/** 관리자 메모(노트 없이 학생·날짜마다 남기는 메모, 날짜 먼저 고르기). 업무함 레슨 줄 "메모"가 연다(캔버스 MemoNav1127·Simplify1216 ②). */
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

const STUDENT_WORKSPACE_HREF = "/dashboard/student?section=workspace";
const STUDENT_DIGGING_HREF = "/dashboard/student/digging";
const QNA_HREF = "/dashboard/qna";
const COMMUNITY_HREF = "/community";
const ADMIN_STUDENTS_HREF = "/dashboard/admin?section=students";

export type AppNavItem = {
  id: string;
  label: string;
  href: string;
  Icon: LucideIcon;
  /** 메뉴 오른쪽에 작게 적는 안쪽 탭 이름(캔버스 Simplify1216 ①). */
  hint?: string;
};

/**
 * 사이드바 메뉴. 학생 5개, Stann 5개(캔버스 Simplify1216 ①, 2026-12-16 사용자 결정).
 * 따로 있던 메뉴는 화면 위쪽 탭(SECTION_TABS)이 된다. 옛 주소는 그대로 열리고 묶음 메뉴가 활성으로 보인다.
 */
export const APP_NAV_ITEMS: Record<AppRole, readonly AppNavItem[]> = {
  student: [
    { id: "today", label: "홈", href: "/dashboard/student?section=today", Icon: House },
    // 보기는 고정하지 않는다. 캘린더가 기기의 직전 보기(없으면 좁은 화면 일별·넓은 화면 달력)를 고른다.
    { id: "lesson", label: "레슨", href: STUDENT_WORKSPACE_HREF, Icon: GraduationCap, hint: "캘린더·과제" },
    { id: "notes", label: "노트", href: "/dashboard/student/notes", Icon: FileText },
    { id: "talk", label: "소통", href: COMMUNITY_HREF, Icon: MessagesSquare, hint: "질문·커뮤니티" },
    { id: "guide", label: "가이드", href: GUIDE_HREF, Icon: BookOpenText },
  ],
  admin: [
    { id: "work", label: "업무함", href: "/dashboard/admin?section=work", Icon: Inbox },
    { id: "students", label: "학생", href: ADMIN_STUDENTS_HREF, Icon: Users },
    { id: "schedule", label: "일정", href: "/dashboard/admin?section=schedule", Icon: CalendarDays },
    { id: "talk", label: "소통", href: COMMUNITY_HREF, Icon: MessagesSquare, hint: "질문·커뮤니티" },
    { id: "guide", label: "가이드", href: GUIDE_HREF, Icon: BookOpenText },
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

const underPath = (pathname: string, base: string) => pathname === base || pathname.startsWith(`${base}/`);

/** 현재 주소가 어느 메뉴에 속하는지 정한다. 상세·작성·휴지통 화면도 상위 메뉴를 표시한다. */
export function resolveActiveNavItem(role: AppRole, { pathname, searchParams }: Location): string | null {
  const section = searchParams.get("section");
  if (role === "student") {
    if (pathname === "/dashboard/student") return section === "workspace" ? "lesson" : "today";
    if (pathname.startsWith("/dashboard/student/notes") || pathname.startsWith("/dashboard/notes")) return "notes";
    if (pathname.startsWith("/dashboard/student/assignments") || pathname.startsWith(STUDENT_DIGGING_HREF)) return "lesson";
  } else {
    if (pathname === "/dashboard/admin") {
      const ids = ["work", "students", "schedule"];
      if (section && ids.includes(section)) return section;
      return "work";
    }
    // 메모 보드는 업무함 레슨 줄에서 연다.
    if (pathname === ADMIN_MEMOS_HREF) return "work";
    // 전체 노트·과제·디깅과 거기서 연 문서·과제 상세(학생 과제 주소를 함께 쓴다)는 학생 메뉴의 탭이다.
    if (
      underPath(pathname, ADMIN_NOTES_HREF) ||
      underPath(pathname, ADMIN_ASSIGNMENTS_HREF) ||
      underPath(pathname, ADMIN_DIGGING_HREF) ||
      pathname.startsWith("/dashboard/student/assignments") ||
      pathname.startsWith("/dashboard/admin/students") ||
      pathname.startsWith("/dashboard/notes")
    ) {
      return "students";
    }
    // 커뮤니티 채널 관리는 커뮤니티에서 들어간다.
    if (pathname.startsWith("/dashboard/admin/categories")) return "talk";
    // 운영 도구와 캘린더 동기화는 계정 메뉴에서 연다. 사이드바에는 활성 메뉴가 없다.
    if (pathname.startsWith(ADMIN_OPERATIONS_HREF) || pathname.startsWith(CALENDAR_SYNC_ADMIN_PATH)) return null;
  }
  if (underPath(pathname, GUIDE_HREF)) return "guide";
  if (pathname.startsWith(QNA_HREF) || pathname.startsWith(COMMUNITY_HREF)) return "talk";
  return null;
}

export type SectionTab = { id: string; label: string; href: string };
/** 고른 탭 안의 하위 탭(과제 안의 "과제 · 디깅"). */
export type SectionSubTabs = { label: string; tabs: readonly SectionTab[]; activeId: string };
export type SectionTabGroup = { navId: string; label: string; tabs: readonly SectionTab[]; activeId: string; sub?: SectionSubTabs };

const STUDENT_ASSIGNMENTS_VIEW_HREF = `${STUDENT_WORKSPACE_HREF}&view=assignments`;

/** 학생 과제 탭의 하위 탭(2026-12-17 사용자 결정: 디깅은 과제 아래). 디깅은 자기 주소를 그대로 쓴다(데이터는 합치지 않는다). */
const STUDENT_ASSIGNMENT_SUB_TABS: readonly SectionTab[] = [
  { id: "assignments", label: "과제", href: STUDENT_ASSIGNMENTS_VIEW_HREF },
  { id: "digging", label: "디깅", href: STUDENT_DIGGING_HREF },
];

/** 학생 "레슨" 탭. 캘린더·과제·커리큘럼은 같은 포탈 화면의 보기이고, 디깅은 과제 탭의 하위 탭이다. */
function studentLessonTabs(): readonly SectionTab[] {
  return [
    { id: "calendar", label: "캘린더", href: STUDENT_WORKSPACE_HREF },
    { id: "assignments", label: "과제", href: STUDENT_ASSIGNMENTS_VIEW_HREF },
    // 커리큘럼은 스위치가 켜졌을 때만 둔다(src/lib/curriculum-visibility.ts).
    ...(isCurriculumVisible() ? [{ id: "curriculum", label: "커리큘럼", href: `${STUDENT_WORKSPACE_HREF}&view=curriculum` }] : []),
  ];
}

const TALK_TABS: readonly SectionTab[] = [
  { id: "qna", label: "1:1 질문", href: QNA_HREF },
  { id: "community", label: "커뮤니티", href: COMMUNITY_HREF },
];

/** Stann "학생" 탭. 전체 노트·과제 화면을 이 탭으로 열고, 디깅은 과제의 하위 탭이다. */
const ADMIN_STUDENT_TABS: readonly SectionTab[] = [
  { id: "list", label: "학생 목록", href: ADMIN_STUDENTS_HREF },
  { id: "notes", label: "노트", href: ADMIN_NOTES_HREF },
  { id: "assignments", label: "과제", href: ADMIN_ASSIGNMENTS_HREF },
];

const ADMIN_ASSIGNMENT_SUB_TABS: readonly SectionTab[] = [
  { id: "assignments", label: "과제", href: ADMIN_ASSIGNMENTS_HREF },
  { id: "digging", label: "디깅", href: ADMIN_DIGGING_HREF },
];

/**
 * 묶음 메뉴의 첫 화면(목록)이면 위쪽 탭을 돌려준다. 상세·작성·편집 화면에는 탭을 두지 않는다.
 * 탭 이동은 사이드바 메뉴와 같은 주소·같은 방식(같은 화면이면 주소만 바꾸기)을 쓴다.
 */
export function resolveSectionTabs(role: AppRole, { pathname, searchParams }: Location): SectionTabGroup | null {
  if (pathname === QNA_HREF || pathname === COMMUNITY_HREF) {
    return { navId: "talk", label: "소통", tabs: TALK_TABS, activeId: pathname === QNA_HREF ? "qna" : "community" };
  }
  if (role === "student") {
    const tabs = studentLessonTabs();
    const assignmentSub = (activeId: string): SectionSubTabs => ({ label: "과제", tabs: STUDENT_ASSIGNMENT_SUB_TABS, activeId });
    if (pathname === STUDENT_DIGGING_HREF) return { navId: "lesson", label: "레슨", tabs, activeId: "assignments", sub: assignmentSub("digging") };
    if (pathname === "/dashboard/student" && searchParams.get("section") === "workspace") {
      const view = searchParams.get("view");
      if (view === "assignments") return { navId: "lesson", label: "레슨", tabs, activeId: "assignments", sub: assignmentSub("assignments") };
      // 달력·일별·전체 보기는 모두 캘린더 탭이다. 숨긴 커리큘럼 주소는 화면처럼 캘린더로 본다.
      const activeId = view === "curriculum" && tabs.some((tab) => tab.id === view) ? view : "calendar";
      return { navId: "lesson", label: "레슨", tabs, activeId };
    }
    return null;
  }
  if (pathname === "/dashboard/admin" && searchParams.get("section") === "students") {
    return { navId: "students", label: "학생", tabs: ADMIN_STUDENT_TABS, activeId: "list" };
  }
  if (pathname === ADMIN_NOTES_HREF) return { navId: "students", label: "학생", tabs: ADMIN_STUDENT_TABS, activeId: "notes" };
  const assignmentSub = ADMIN_ASSIGNMENT_SUB_TABS.find((tab) => tab.href === pathname);
  return assignmentSub ? {
    navId: "students",
    label: "학생",
    tabs: ADMIN_STUDENT_TABS,
    activeId: "assignments",
    sub: { label: "과제", tabs: ADMIN_ASSIGNMENT_SUB_TABS, activeId: assignmentSub.id },
  } : null;
}

/** 좁은 화면 위쪽 막대(MobileSpec): 왼쪽은 메뉴 또는 뒤로, 가운데 제목, 오른쪽은 화면의 주 행동. */
export type MobileTopBarConfig = {
  title: string;
  back?: { href: string; label: string };
  action?: { href: string; label: string };
};

const STUDENT_NOTES_HREF = "/dashboard/student/notes";
const STUDENT_CALENDAR_HREF = STUDENT_WORKSPACE_HREF;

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
    if (pathname === "/dashboard/qna") return { title: "1:1 질문", action: role === "student" ? { href: "/dashboard/qna/new", label: "새 질문" } : undefined };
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
      // 레슨 묶음에서는 지금 탭 이름(캘린더·과제·커리큘럼)을 제목으로 쓴다.
      const lessonTab = resolveSectionTabs(role, location);
      if (lessonTab) {
        const tab = lessonTab.tabs.find((item) => item.id === lessonTab.activeId);
        if (lessonTab.activeId === "calendar") {
          return { title: "캘린더", action: { href: quickCreateHref(STUDENT_CALENDAR_HREF, "today", searchParams), label: "새로 만들기" } };
        }
        return { title: tab?.label ?? "레슨" };
      }
      return { title: "홈", action: { href: quickCreateHref(STUDENT_CALENDAR_HREF, "today"), label: "새로 만들기" } };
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
  // 메모 보드는 업무함 레슨 줄에서 열므로 좁은 화면에서도 업무함으로 돌아간다.
  if (pathname === ADMIN_MEMOS_HREF) return { title: "메모", back: { href: "/dashboard/admin?section=work", label: "업무함으로 돌아가기" } };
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
