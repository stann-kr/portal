import { resolvePortalLocation } from "@/lib/portal-location";

/** 주소를 실제 화면에 대응시킨다. 같은 너비여도 제목·버튼·데이터 칸이 다르면 다른 화면이다. */
export const ROUTE_SKELETON_LABELS = {
  "generic": "화면을 불러오는 중",
  "work-queue": "업무함을 불러오는 중",
  "today": "오늘 할 일을 불러오는 중",
  "students": "학생 목록을 불러오는 중",
  "student-detail": "학생 정보를 불러오는 중",
  "student-notes": "학생 노트를 불러오는 중",
  "archived-detail": "수강 종료한 학생 정보를 불러오는 중",
  "assignment-list": "과제를 불러오는 중",
  "student-assignments": "과제를 불러오는 중",
  "digging-list": "디깅 기록을 불러오는 중",
  "archived-students": "수강 종료한 학생을 불러오는 중",
  "memos": "메모를 불러오는 중",
  "all-notes": "전체 노트를 불러오는 중",
  "notes": "노트 목록을 불러오는 중",
  "new-note": "새 노트를 불러오는 중",
  "pick-note": "노트 작성 대상을 불러오는 중",
  "pick-assignment": "과제 대상을 불러오는 중",
  "note": "노트를 불러오는 중",
  "drafts": "이전 초안 보관함을 불러오는 중",
  "qna": "1:1 질문을 불러오는 중",
  "qna-thread": "질문을 불러오는 중",
  "new-question": "새 질문을 불러오는 중",
  "community": "커뮤니티를 불러오는 중",
  "post": "게시물을 불러오는 중",
  "new-post": "새 게시물을 불러오는 중",
  "surveys": "설문 목록을 불러오는 중",
  "survey": "설문을 불러오는 중",
  "note-history": "노트 변경 이력을 불러오는 중",
  "qna-history": "1:1 질문 변경 이력을 불러오는 중",
  "post-history": "게시물 변경 이력을 불러오는 중",
  "guide-history": "가이드 변경 이력을 불러오는 중",
  "note-trash": "노트 휴지통을 불러오는 중",
  "qna-trash": "1:1 질문 휴지통을 불러오는 중",
  "post-trash": "게시물 휴지통을 불러오는 중",
  "guide-trash": "가이드 휴지통을 불러오는 중",
  "student-new": "수강생 추가를 불러오는 중",
  "operations": "운영 도구를 불러오는 중",
  "calendar-sync": "캘린더 동기화를 불러오는 중",
  "categories": "커뮤니티 채널을 불러오는 중",
  "board": "디깅 보드를 불러오는 중",
  "assignment": "과제를 불러오는 중",
  "analysis": "믹스셋 분석을 불러오는 중",
  "calendar": "일정을 불러오는 중",
  "calendar-admin": "일정을 불러오는 중",
  "guide-page": "가이드를 불러오는 중",
  "guide-edit": "가이드 편집을 불러오는 중",
  "login": "로그인을 불러오는 중",
  "password": "새 비밀번호 설정을 불러오는 중",
  "invite": "가입을 불러오는 중",
  "privacy": "개인정보 처리방침을 불러오는 중",
  "lesson-info": "레슨 안내를 불러오는 중",
} as const;

export type RouteSkeletonKind = keyof typeof ROUTE_SKELETON_LABELS;

const ROUTES: ReadonlyArray<[RegExp, RouteSkeletonKind]> = [
  [/^\/dashboard\/admin\/students\/new$/u, "student-new"],
  [/^\/dashboard\/admin\/students\/archived$/u, "archived-students"],
  [/^\/dashboard\/admin\/students\/archived\/[^/]+$/u, "archived-detail"],
  [/^\/dashboard\/admin\/students\/[^/]+\/notes\/new$/u, "new-note"],
  [/^\/dashboard\/admin\/students\/[^/]+\/notes$/u, "student-notes"],
  [/^\/dashboard\/admin\/students\/[^/]+(?:\/digging)?$/u, "student-detail"],
  [/^\/dashboard\/admin\/assignments$/u, "assignment-list"],
  [/^\/dashboard\/admin\/assignments\/new$/u, "pick-assignment"],
  [/^\/dashboard\/admin\/digging$/u, "digging-list"],
  [/^\/dashboard\/admin\/notes$/u, "all-notes"],
  [/^\/dashboard\/admin\/notes\/new$/u, "pick-note"],
  [/^\/dashboard\/admin\/operations$/u, "operations"],
  [/^\/dashboard\/admin\/calendar-sync$/u, "calendar-sync"],
  [/^\/dashboard\/admin\/categories$/u, "categories"],
  [/^\/dashboard\/admin\/memos$/u, "memos"],
  [/^\/dashboard\/admin\/memos\/day\/[^/]+\/[^/]+$/u, "memos"],
  [/^\/dashboard\/student\/assignments\/analysis\/[^/]+$/u, "analysis"],
  [/^\/dashboard\/student\/assignments\/[^/]+$/u, "assignment"],
  [/^\/dashboard\/student\/assignments$/u, "student-assignments"],
  [/^\/dashboard\/student\/curriculum$/u, "calendar"],
  [/^\/dashboard\/student\/digging$/u, "board"],
  [/^\/dashboard\/student\/notes\/new$/u, "new-note"],
  [/^\/dashboard\/student\/notes$/u, "notes"],
  [/^\/dashboard\/notes\/trash$/u, "note-trash"],
  [/^\/dashboard\/notes\/[^/]+\/history$/u, "note-history"],
  [/^\/dashboard\/notes\/[^/]+\/snapshot$/u, "note"],
  [/^\/dashboard\/notes\/[^/]+$/u, "note"],
  [/^\/dashboard\/drafts$/u, "drafts"],
  [/^\/dashboard\/qna\/new$/u, "new-question"],
  [/^\/dashboard\/qna\/trash$/u, "qna-trash"],
  [/^\/dashboard\/qna\/[^/]+\/history$/u, "qna-history"],
  [/^\/dashboard\/qna\/[^/]+$/u, "qna-thread"],
  [/^\/dashboard\/qna$/u, "qna"],
  [/^\/dashboard\/guide\/trash$/u, "guide-trash"],
  [/^\/dashboard\/guide\/[^/]+\/history$/u, "guide-history"],
  [/^\/dashboard\/guide\/[^/]+\/edit$/u, "guide-edit"],
  [/^\/dashboard\/guide(?:\/[^/]+)?$/u, "guide-page"],
  [/^\/community\/new$/u, "new-post"],
  [/^\/community\/trash$/u, "post-trash"],
  [/^\/community\/surveys$/u, "surveys"],
  [/^\/community\/surveys\/[^/]+(?:\/edit)?$/u, "survey"],
  [/^\/community\/[^/]+\/history$/u, "post-history"],
  [/^\/community\/[^/]+$/u, "post"],
  [/^\/community$/u, "community"],
  [/^\/login$/u, "login"],
  [/^\/invite$/u, "invite"],
  [/^\/account\/password$/u, "password"],
  [/^\/privacy$/u, "privacy"],
  [/^\/lesson$/u, "lesson-info"],
];

export function resolveRouteSkeletonKind(pathname: string, search: URLSearchParams | string = ""): RouteSkeletonKind {
  const path = pathname.replace(/\/+$/u, "");
  if (path === "/dashboard/admin" || path === "/dashboard/student") {
    const params = typeof search === "string" ? new URLSearchParams(search) : search;
    const role = path === "/dashboard/admin" ? "admin" : "student";
    const { section, view } = resolvePortalLocation(role, {
      section: params.get("section") ?? undefined,
      view: params.get("view") ?? undefined,
    });
    if (section === "schedule") return "calendar-admin";
    if (section === "students") return "students";
    if (section === "workspace") return view === "assignments" ? "student-assignments" : "calendar";
    return role === "admin" ? "work-queue" : "today";
  }
  return ROUTES.find(([pattern]) => pattern.test(path))?.[1] ?? "generic";
}
