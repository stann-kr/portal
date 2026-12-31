import { COMMUNITY_BOARD_TYPES } from "@/lib/community-location";
import { isCurriculumVisible } from "@/lib/curriculum-visibility";
import { parsePastRows } from "@/lib/past-rows";
import { parseCalendarDateParam } from "@/lib/portal-location";
import type { AppRole } from "../navigation";
import { workResource, type TabKey, type WorkFlags } from "./tab-state";

type QueryCheck = (value: string) => boolean;
type RouteEntry = {
  pattern: RegExp;
  label: string | ((url: URL) => string);
  role: AppRole;
  minimumRem: number;
  leave: "document" | "form" | "none";
  effects: string;
  query: Readonly<Record<string, QueryCheck>>;
  requiredContext?: boolean;
};
const id = /^[A-Za-z0-9_-]{1,160}$/u;
const isId = (value: string) => id.test(value);
const date = (value: string) => parseCalendarDateParam(value) !== null;
const oneOf = (...values: string[]): QueryCheck => (value) => values.includes(value);
const status = oneOf("ALL", "OPEN", "ANSWERED", "CLOSED");
const source = { fromNote: isId, fromStudent: isId, fromGroup: isId };
const student = { student: isId };
/** 지난 줄 "더 보기"로 펼친 줄 수(30 단위, 상한 600). */
const past = { past: (value: string) => String(parsePastRows(value)) === value };
const board = { boardType: oneOf(...COMMUNITY_BOARD_TYPES), category: (value: string) => value.length <= 60 && /^[a-z0-9]+(?:-[a-z0-9]+)*$/u.test(value) };

// Identity always comes from workResource, the same resolver used for navigation.
// Only these fields may cross the device-storage boundary. No free text, hashes,
// nested return links, cursor payloads, OAuth results, or one-time commands.
const ADMIN_SECTION_LABEL: Readonly<Record<string, string>> = { work: "업무함", students: "학생", schedule: "일정" };
const route = (pattern: RegExp, label: RouteEntry["label"], leave: RouteEntry["leave"], effects: string,
  query: RouteEntry["query"] = {}, requiredContext = false): RouteEntry =>
  ({ pattern, label, role: "admin", minimumRem: 30, leave, effects, query, requiredContext });
const studentRoute = (pattern: RegExp, label: RouteEntry["label"], leave: RouteEntry["leave"], effects: string,
  query: RouteEntry["query"] = {}): RouteEntry => ({ ...route(pattern, label, leave, effects, query), role: "student" });
const studentHomeLabel = (url: URL) => {
  if (url.searchParams.get("section") !== "workspace") return "홈";
  const view = url.searchParams.get("view");
  return view === "assignments" ? "과제" : view === "curriculum" && isCurriculumVisible() ? "커리큘럼" : "캘린더";
};

export const WORK_ROUTE_REGISTRY: readonly RouteEntry[] = [
  route(/^\/dashboard\/admin$/u, (url) => ADMIN_SECTION_LABEL[url.searchParams.get("section") ?? ""] ?? "업무함", "none", "내부 조회만; 외부 구독·회차 생성은 명시적", {
    section: oneOf("work", "students", "schedule"), student: isId, date, view: oneOf("calendar", "daily", "all"), grid: oneOf("month", "week"),
    preset: oneOf("notes-lessons"), type: oneOf("EVENT", "NOTE", "DIGGING", "QNA", "ASSIGNMENT"),
  }),
  route(/^\/dashboard\/admin\/notes\/new$/u, "새 노트 선택", "none", "열람만"),
  route(/^\/dashboard\/admin\/students\/new$/u, "수강생 추가", "form", "명시적 계정 발급; 원문은 저장 안 함"),
  route(/^\/dashboard\/admin\/students\/members$/u, "커뮤니티 멤버", "none", "조회만"),
  route(/^\/dashboard\/admin\/students\/members\/[^/]+$/u, "커뮤니티 멤버", "form", "계정 관리·기록 조회", { tab: oneOf("notes", "assignments", "digging", "qna"), dig: oneOf("artist", "label") }),
  route(/^\/dashboard\/admin\/students\/archived$/u, "수강 종료 학생", "none", "열람만"),
  route(/^\/dashboard\/admin\/students\/archived\/[^/]+$/u, "수강 종료 기록", "none", "보관 권한 재확인", { tab: oneOf("notes", "assignments", "digging", "qna"), dig: oneOf("artist", "label") }),
  route(/^\/dashboard\/admin\/students\/[^/]+\/notes\/new$/u, "새 노트", "document", "기존 파생 작성본; 생성은 저장 시", { date, space: oneOf("personal", "group") }),
  route(/^\/dashboard\/admin\/students\/[^/]+\/notes$/u, "학생 노트", "none", "학생 접근 재확인"),
  route(/^\/dashboard\/admin\/students\/[^/]+$/u, "학생 상세", "form", "학생 접근 재확인; 조회 중 회차 생성 없음", { tab: oneOf("overview", "assignments", "digging", "qna"), dig: oneOf("artist", "label"), memoDate: date, qnaStatus: status }),
  route(/^\/dashboard\/admin\/assignments\/new$/u, "과제 대상 선택", "none", "열람만"),
  route(/^\/dashboard\/admin\/assignments$/u, "과제", "form", "조회 중 회차 생성 없음", { ...student, ...past }),
  route(/^\/dashboard\/student\/assignments\/[^/]+$/u, "제출 상세", "form", "제출 및 학생 소유 확인", student),
  route(/^\/dashboard\/admin\/memos\/day\/\d{4}-\d\d-\d\d\/[^/]+$/u, "하루 메모", "form", "학생·날짜·출발 노트 확인", source),
  route(/^\/dashboard\/admin\/memos$/u, "메모판", "form", "학생·날짜 확인", { date, ...student, ...past }),
  route(/^\/dashboard\/admin\/notes$/u, "전체 노트", "none", "조회만", student),
  route(/^\/dashboard\/admin\/digging$/u, "디깅", "none", "조회만", { ...student, ...past }),
  route(/^\/dashboard\/admin\/operations$/u, "운영 도구", "form", "조회만"),
  route(/^\/dashboard\/admin\/categories$/u, "커뮤니티 채널", "form", "조회만"),
  route(/^\/dashboard\/admin\/calendar-sync$/u, "캘린더 동기화", "form", "조회만; 외부 인증은 복원 안 함"),
  route(/^\/dashboard\/drafts$/u, "초안", "form", "계정 초안 조회"),
  route(/^\/dashboard\/notes\/[^/]+\/snapshot$/u, "지난 노트", "none", "출발 노트와 읽기 권한 재확인", source, true),
  route(/^\/(?:community|dashboard\/(?:notes|guide|qna))\/[^/]+\/history$/u, "변경 이력", "none", "이력 접근 재확인"),
  route(/^\/(?:community|dashboard\/(?:notes|guide|qna))\/trash$/u, "휴지통", "none", "휴지통 권한 재확인", { studentId: isId, groupId: isId }),
  route(/^\/dashboard\/notes\/[^/]+$/u, "노트", "document", "관리자 노트 접근 재확인; 학생 열람 기록 없음"),
  route(/^\/dashboard\/guide\/[^/]+\/edit$/u, "가이드 편집", "document", "쓰기 권한 재확인"),
  route(/^\/dashboard\/guide(?:\/[^/]+)?$/u, "가이드", "none", "열람 권한 재확인"),
  route(/^\/community\/new$/u, "새 게시물", "document", "기존 파생 작성본; 명시적 제출", board),
  route(/^\/community\/surveys$/u, "설문", "none", "조회만"),
  route(/^\/community\/surveys\/new$/u, "설문 만들기", "form", "기기 보관 작성본; 명시적 저장"),
  route(/^\/community\/surveys\/[^/]+$/u, "설문 결과", "none", "관리자 결과 조회; 열기·닫기는 명시적"),
  route(/^\/community\/surveys\/[^/]+\/edit$/u, "설문 고치기", "form", "기기 보관 작성본; 명시적 저장"),
  route(/^\/community\/[^/]+$/u, "게시물", "document", "열람·댓글 권한 재확인"),
  route(/^\/community$/u, "커뮤니티", "none", "조회만", board),
  route(/^\/dashboard\/qna\/[^/]+$/u, "질문 대화", "document", "대화·답글 권한 재확인"),
  route(/^\/dashboard\/qna$/u, "질문 목록", "none", "조회만", { qnaStatus: status, qnaStudent: isId }),
];

// 학생이 저장 배치에서 되살릴 수 있는 화면 전부. 여기 없는 주소는 학생 탭이 되지 않는다.
export const STUDENT_WORK_ROUTE_REGISTRY: readonly RouteEntry[] = [
  studentRoute(/^\/dashboard\/records$/u, "지난 기록", "none", "커뮤니티 멤버 본인 기록만", { tab: oneOf("notes", "assignments", "digging", "qna"), dig: oneOf("artist", "label") }),
  studentRoute(/^\/dashboard\/student$/u, studentHomeLabel, "form", "본인 조회; 정식 진입에서만 과제 회차 준비", {
    section: oneOf("today", "workspace"), view: oneOf("calendar", "daily", "all", "assignments", "curriculum"), date, grid: oneOf("month", "week"),
    preset: oneOf("notes-lessons"), type: oneOf("EVENT", "NOTE", "DIGGING", "QNA", "ASSIGNMENT"),
  }),
  studentRoute(/^\/dashboard\/student\/notes\/new$/u, "새 노트", "document", "기존 파생 작성본; 생성은 저장 시", { date, space: oneOf("personal", "group") }),
  studentRoute(/^\/dashboard\/student\/notes$/u, "노트", "none", "본인·그룹 노트 조회"),
  studentRoute(/^\/dashboard\/student\/digging$/u, "디깅", "form", "본인 디깅 조회", { dig: oneOf("artist", "label") }),
  studentRoute(/^\/dashboard\/student\/assignments\/analysis\/[^/]+$/u, "믹스셋 분석", "form", "본인 과제 재확인"),
  studentRoute(/^\/dashboard\/student\/assignments\/[^/]+$/u, "제출 상세", "form", "제출 소유 확인"),
  studentRoute(/^\/dashboard\/drafts$/u, "초안", "form", "계정 초안 조회"),
  studentRoute(/^\/(?:community|dashboard\/(?:notes|qna))\/[^/]+\/history$/u, "변경 이력", "none", "이력 접근 재확인"),
  studentRoute(/^\/(?:community|dashboard\/(?:notes|qna))\/trash$/u, "휴지통", "none", "본인 휴지통"),
  studentRoute(/^\/dashboard\/notes\/[^/]+$/u, "노트", "document", "읽기·쓰기 재확인; 보이는 칸에서만 열람 기록"),
  studentRoute(/^\/dashboard\/guide(?:\/[^/]+)?$/u, "가이드", "none", "열람 권한 재확인"),
  studentRoute(/^\/community\/new$/u, "새 게시물", "document", "기존 파생 작성본; 명시적 제출", board),
  studentRoute(/^\/community\/surveys$/u, "설문", "none", "열린 설문 조회"),
  studentRoute(/^\/community\/surveys\/[^/]+$/u, "설문 응답", "form", "기기 보관 응답; 명시적 제출"),
  studentRoute(/^\/community\/[^/]+$/u, "게시물", "document", "보이는 칸에서만 읽음 기록"),
  studentRoute(/^\/community$/u, "커뮤니티", "none", "조회만", board),
  studentRoute(/^\/dashboard\/qna\/new$/u, "새 질문", "document", "기존 파생 작성본; 명시적 제출"),
  studentRoute(/^\/dashboard\/qna\/[^/]+$/u, "질문 대화", "document", "본인 질문 재확인"),
  studentRoute(/^\/dashboard\/qna$/u, "질문 목록", "none", "본인 질문 조회", { qnaStatus: status }),
];

export type RestorableRoute = { href: string; resource: TabKey; label: string };
export function restorableWorkRoute(href: string, flags: WorkFlags): RestorableRoute | null {
  if (typeof href !== "string" || href.length > 2048 || !href.startsWith("/") || href.startsWith("//") || /[\\\u0000-\u0020]/u.test(href)) return null;
  try {
    const url = new URL(href, "https://portal.invalid");
    if (url.origin !== "https://portal.invalid" || url.pathname !== href.split(/[?#]/u)[0]) return null;
    const actualPath = url.pathname.replace(/\/$/u, "");
    const pathname = /^\/dashboard\/admin\/students\/[^/]+$/u.test(actualPath) && !actualPath.endsWith("/new") &&
      !actualPath.endsWith("/members") && !actualPath.endsWith("/archived") && url.searchParams.getAll("tab").length === 1 && url.searchParams.get("tab") === "notes"
      ? `${actualPath}/notes` : actualPath;
    if (!pathname.split("/").slice(1).every((part) => isId(decodeURIComponent(part)))) return null;
    const resource = workResource(pathname + url.search, flags);
    const policy = (flags.role === "student" ? STUDENT_WORK_ROUTE_REGISTRY : WORK_ROUTE_REGISTRY).find((entry) => entry.pattern.test(pathname));
    if (!resource || !policy) return null;
    const query = new URLSearchParams();
    for (const [key, check] of Object.entries(policy.query)) {
      const values = url.searchParams.getAll(key);
      if (values.length === 1 && check(values[0]!)) query.set(key, values[0]!);
    }
    if (policy.requiredContext && (!query.has("fromNote") === !query.has("fromStudent"))) return null;
    if (query.has("fromNote") && query.has("fromStudent")) return null;
    if (query.has("fromGroup") && !query.has("fromNote") && !query.has("fromStudent")) return null;
    if (pathname.includes("/memos/day/") && !date(pathname.split("/")[5]!)) return null;
    query.sort();
    const canonical = pathname + (query.size ? `?${query}` : "");
    if (workResource(canonical, flags) !== resource) return null;
    return { href: canonical, resource, label: typeof policy.label === "function" ? policy.label(url) : policy.label };
  } catch {
    return null;
  }
}
