/**
 * 주소를 만드는 곳(알림·Service Worker·홈 화면 앱·메뉴·링크 함수·화면 코드)이 예전 주소를 내지 않고, 실제로 있는 화면을 가리키는지 확인한다.
 * 예전 주소는 `legacyRedirectTarget`이 넘기는 것이다. 그 주소는 이미 보낸 알림·북마크를 위해 남겨 두지만 새로 만들지 않는다.
 */
import assert from "node:assert/strict";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative, sep } from "node:path";
import test from "node:test";
import { runInNewContext } from "node:vm";
import { pushMessages, type PushMessage } from "@/lib/push/messages";
import { legacyRedirectTarget } from "@/lib/legacy-dashboard-routes";
import { APP_NAV_ITEMS, studentNavItems, ADMIN_OPERATIONS_HREF, buildAdminMemoHref } from "@/components/app-shell/navigation";
import { STUDENT_DETAIL_TABS, buildAdminStudentDetailHref, assignmentTaskHref, buildHomeArrivalHref, buildStudentDiggingBoardHref } from "@/lib/student-space-routes";
import { adminCalendarItemHref, calendarItemHref } from "@/lib/portal-location";
import { ADMIN_WORK_QUEUE_PATH, buildAssignmentQueueHref } from "@/lib/admin-work-queue";
import { CREATE_MENU_ITEMS, createItemHref, createTargetHref } from "@/lib/create-menu";

const ROOT = process.cwd();
const APP_DIR = join(ROOT, "src", "app");

function walk(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    return statSync(path).isDirectory() ? walk(path) : [path];
  });
}

/** src/app의 page.tsx마다 주소 패턴. route group `(x)`는 주소에 없고, `[id]`는 한 조각이다. */
const PAGE_ROUTES = walk(APP_DIR)
  .filter((path) => path.endsWith(`${sep}page.tsx`))
  .map((path) => {
    const segments = relative(APP_DIR, path).split(sep).slice(0, -1).filter((segment) => !/^\(.*\)$/u.test(segment));
    const pattern = segments.map((segment) => (/^\[\.\.\..+\]$/u.test(segment) ? ".+" : /^\[.+\]$/u.test(segment) ? "[^/]+" : segment.replace(/[.*+?^${}()|[\]\\]/gu, "\\$&")));
    return { file: relative(ROOT, path), pattern: new RegExp(`^/${pattern.join("/")}$`, "u") };
  });

function pagesFor(pathname: string) {
  const path = pathname.length > 1 ? pathname.replace(/\/+$/u, "") : pathname;
  return PAGE_ROUTES.filter((route) => route.pattern.test(path));
}

/** 주소가 실제 화면을 가리키고, 두 역할 어느 쪽에서도 예전 주소로 넘겨지지 않는지. */
function assertLiveCanonical(href: string, label: string) {
  const url = new URL(href, "https://portal.test");
  assert.equal(url.origin, "https://portal.test", `${label}: 같은 출처 경로`);
  assert.ok(pagesFor(url.pathname).length > 0, `${label}: ${url.pathname} 화면이 있다`);
  for (const role of ["admin", "student"] as const) {
    assert.equal(legacyRedirectTarget({ role, pathname: url.pathname, search: url.search }), null, `${label}: ${href}는 예전 주소가 아니다(${role})`);
  }
}

test("route 표가 실제 page를 찾는다(검사 자체 확인)", () => {
  assert.ok(pagesFor("/dashboard/admin/students/s1").length > 0, "route group (hub) 아래 학생 상세");
  assert.ok(pagesFor("/dashboard/student/assignments/a1").length > 0);
  assert.equal(pagesFor("/dashboard/nowhere").length, 0);
});

test("알림 주소는 모두 지금 있는 정식 화면을 연다", () => {
  const at = new Date("2026-12-10T05:00:00Z");
  const messages: Record<string, PushMessage> = {
    feedbackAdded: pushMessages.feedbackAdded({ assignmentId: "a 1", title: "t" }),
    diggingFeedbackAdded: pushMessages.diggingFeedbackAdded({ dugOn: "2026-12-01" }),
    assignmentAcknowledged: pushMessages.assignmentAcknowledged({ assignmentId: "a1", title: "t" }),
    assignmentAssigned: pushMessages.assignmentAssigned({ taskId: "t1", title: "t", dueAt: null }),
    assignmentAssignedAnalysis: pushMessages.assignmentAssigned({ taskId: "t1", title: "t", dueAt: null, analysis: true }),
    assignmentSubmitted: pushMessages.assignmentSubmitted({ assignmentId: "a1", studentName: "s", title: "t" }),
    assignmentRevised: pushMessages.assignmentRevised({ assignmentId: "a1", studentName: "s", title: "t" }),
    questionCreated: pushMessages.questionCreated({ threadId: "q1", studentName: "s", title: "t" }),
    replyAdded: pushMessages.replyAdded({ threadId: "q1", authorName: "a", title: "t", toStudent: true }),
    lessonScheduled: pushMessages.lessonScheduled({ lessonId: "l1", scheduledAt: at, changed: false }),
    lessonMovedToAdmin: pushMessages.lessonScheduled({ lessonId: "l1", scheduledAt: at, changed: true, toAdmin: true, studentId: "s1", studentName: "s" }),
    lessonMovedToAdminNoStudent: pushMessages.lessonScheduled({ lessonId: "l1", scheduledAt: at, changed: true, toAdmin: true }),
    announcementPosted: pushMessages.announcementPosted({ postId: "p1", title: "t" }),
    announcementReminder: pushMessages.announcementReminder({ postId: "p1", title: "t" }),
    pushNotice: pushMessages.pushNotice({ noticeId: "n1", body: "b" }),
    communityPostCreated: pushMessages.communityPostCreated({ postId: "p1", authorName: "a", title: "t" }),
    commentAdded: pushMessages.commentAdded({ postId: "p1", commentId: "c1", authorName: "a", title: "t", toPostAuthor: true }),
    commentReplied: pushMessages.commentReplied({ postId: "p1", commentId: "c1", authorName: "a", title: "t" }),
    mentioned: pushMessages.mentioned({ postId: "p1", commentId: "c1", authorName: "a", excerpt: "e" }),
    mentionedPost: pushMessages.mentioned({ postId: "p1", commentId: null, authorName: "a", excerpt: "e" }),
    test: pushMessages.test(),
  };
  // 메시지 종류를 새로 만들면 여기에도 넣는다.
  const kinds = Object.keys(pushMessages).sort();
  const covered = new Set(Object.keys(messages).map((key) => key.replace(/(Analysis|ToAdmin.*|Post)$/u, "").replace(/^lessonMoved$/u, "lessonScheduled")));
  for (const kind of kinds) assert.ok(covered.has(kind), `알림 ${kind}의 주소도 확인한다`);
  for (const [label, message] of Object.entries(messages)) assertLiveCanonical(message.url, label);
  // 화면 안 자리로 가는 hash는 그 화면이 쓰는 id 모양이다.
  assert.match(messages.diggingFeedbackAdded!.url, /^\/dashboard\/student\/digging#digging-day-2026-12-01$/u);
  assert.match(messages.commentAdded!.url, /^\/community\/p1#comment-c1$/u);
});

test("Service Worker의 기본 주소와 홈 화면 앱 시작 주소는 살아 있는 화면이다", () => {
  const source = readFileSync(join(ROOT, "public", "sw.js"), "utf8");
  const context = { self: { location: { origin: "https://portal.test" }, addEventListener() {} }, URL, result: null as unknown };
  runInNewContext(`${source}\nresult = DEFAULT_URL;`, context);
  assertLiveCanonical(context.result as string, "sw DEFAULT_URL");
  const manifest = JSON.parse(readFileSync(join(ROOT, "public", "manifest.webmanifest"), "utf8")) as { start_url: string };
  assertLiveCanonical(manifest.start_url, "manifest start_url");
});

test("메뉴와 링크 함수는 예전 주소를 만들지 않는다", () => {
  for (const item of [...APP_NAV_ITEMS.admin, ...studentNavItems(true), ...studentNavItems(false)]) assertLiveCanonical(item.href, `메뉴 ${item.id}`);
  assertLiveCanonical(ADMIN_OPERATIONS_HREF, "운영 도구");
  assertLiveCanonical(buildAdminMemoHref({ date: "2026-12-01", studentId: "s1" }), "메모 보드");
  for (const tab of STUDENT_DETAIL_TABS) assertLiveCanonical(buildAdminStudentDetailHref("s 1", tab), `학생 상세 ${tab}`);
  assertLiveCanonical(assignmentTaskHref("t1"), "과제 펼치기");
  assertLiveCanonical(assignmentTaskHref("t1", { analysis: true, returnTo: "/dashboard/student" }), "분석 작성");
  assertLiveCanonical(buildStudentDiggingBoardHref("/dashboard/student"), "학생 디깅");
  for (const kind of ["assignmentFeedback", "diggingFeedback", "qnaAnswer"] as const) {
    assertLiveCanonical(buildHomeArrivalHref({ kind, id: kind === "diggingFeedback" ? "2026-12-01" : "x1" }, "/dashboard/student"), `홈 ${kind}`);
  }
  assertLiveCanonical(calendarItemHref("2026-12-01", "PORTAL:LESSON:l1"), "학생 캘린더 항목");
  assertLiveCanonical(adminCalendarItemHref("s1", "2026-12-01", "PORTAL:LESSON:l1"), "관리자 일정 항목");
  assertLiveCanonical(buildAssignmentQueueHref("a1", ADMIN_WORK_QUEUE_PATH), "업무함 과제");
  for (const role of ["admin", "student"] as const) {
    for (const item of CREATE_MENU_ITEMS[role]) {
      const href = createItemHref(role, item.id, "/dashboard");
      if (href) assertLiveCanonical(href, `+ 만들기 ${role} ${item.id}`);
    }
  }
  for (const item of ["lesson-note", "assignment"] as const) {
    assertLiveCanonical(createTargetHref(item, { kind: "student", id: "s1" }, "/dashboard/admin")!, `+ 만들기 대상 ${item}`);
  }
});

/**
 * 화면 코드에 예전 주소를 글자로 쓰지 않는다. 예전 주소를 넘기는 곳(규칙·proxy·안전망 page·셸 활성 표시)과 테스트만 예외다.
 */
test("화면 코드는 예전 주소를 글자로 만들지 않는다", () => {
  const allowed = new Set([
    "src/lib/legacy-dashboard-routes.ts",
    "src/auth.config.ts",
    "src/app/(app)/dashboard/calendar/page.tsx",
    "src/app/(app)/dashboard/student/curriculum/page.tsx",
    "src/app/(app)/dashboard/student/assignments/page.tsx",
    "src/app/(app)/dashboard/admin/(hub)/students/[id]/digging/page.tsx",
    // 로딩 화면 종류를 고르는 표: 예전 주소가 넘어가기 전 잠깐 보이는 뼈대를 맞춘다.
    "src/components/ui/route-skeleton-kind.ts",
  ]);
  const patterns: Array<[RegExp, string]> = [
    [/["'`]\/dashboard\/calendar(?:[?"'`#/]|$)/u, "/dashboard/calendar"],
    [/["'`]\/dashboard\/student\/curriculum/u, "/dashboard/student/curriculum"],
    // 과제 목록 주소 그대로(상세 `/assignments/<id>`는 정식). 주소가 그 아래인지 보는 startsWith는 만들기가 아니다.
    [/(?<!startsWith\()["'`]\/dashboard\/student\/assignments(?:\?|["'`])/u, "/dashboard/student/assignments 목록"],
    [/\/students\/[^"'`\s]*\/digging(?:[?"'`#]|$)/u, "학생 상세 /digging"],
    [/[?&]tab=notes\b/u, "?tab=notes"],
    [/[?&]create=(?:today|lesson)\b/u, "create=today|lesson"],
    [/section=(?:community|announcements)\b/u, "section=community|announcements"],
  ];
  const sources = [...walk(join(ROOT, "src")), join(ROOT, "public", "sw.js")]
    .filter((path) => /\.(?:ts|tsx|js)$/u.test(path))
    .map((path) => relative(ROOT, path).split(sep).join("/"))
    .filter((path) => !/\.test\.tsx?$|^src\/test\//u.test(path) && !allowed.has(path));
  const hits: string[] = [];
  for (const path of sources) {
    const lines = readFileSync(join(ROOT, path), "utf8").split("\n");
    lines.forEach((line, index) => {
      // 주석은 예전 주소를 설명할 수 있다.
      if (/^\s*(?:\/\/|\*|\/\*)/u.test(line)) return;
      for (const [pattern, name] of patterns) if (pattern.test(line)) hits.push(`${path}:${index + 1} ${name}`);
    });
  }
  assert.deepEqual(hits, []);
});
