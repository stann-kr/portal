/**
 * @file proxy.ts
 * @description NextAuth.js 인증 proxy(Next.js 16에서 middleware가 proxy로 바뀜).
 * Next.js App Router는 `src/proxy.ts`를 자동으로 인식하고 Node.js runtime에서 실행한다.
 * JWT 존재 기반 coarse redirect만 담당한다.
 * profile 존재·현재 role 검증은 각 server entry의 active-profile gate가 담당한다.
 */
import NextAuth from "next-auth";
import { NextResponse, type NextFetchEvent, type NextRequest } from "next/server";
import { LOADING_ROLE_HEADER } from "./lib/loading-role";
import { authConfig } from "./auth.config";
import { withoutSessionRefreshOnMutation } from "./lib/middleware-session-cookie";
import { SESSION_SCOPE_COOKIE, withBrowserScopedSessionCookies } from "./lib/session-persistence";
import { readStudentViewSignal, STUDENT_VIEW_URL_HEADER, studentViewParam } from "./lib/student-view";

// `export default auth`로 쓰던 middleware 형태다. auth overload 타입은 이 호출 형태를 표현하지 않는다.
const authProxy = NextAuth({
  ...authConfig,
  callbacks: {
    ...authConfig.callbacks,
    async authorized(params) {
      const { request, auth } = params;
      // 이 header는 proxy만 적는다. 밖에서 온 값은 판정에 쓰이기 전에 지운다.
      const headers = new Headers(request.headers);
      headers.delete(STUDENT_VIEW_URL_HEADER);
      const { method, nextUrl } = request;
      const result = await authConfig.callbacks.authorized({ auth, request: { method, nextUrl, headers } as typeof request });
      const viewAs = studentViewParam(request.nextUrl.searchParams);
      // server component·action은 요청 주소를 읽지 못한다. "학생 시선" 표시만 header로 옮긴다.
      if (viewAs !== null) headers.set(STUDENT_VIEW_URL_HEADER, viewAs);
      const marked = viewAs !== null || request.headers.has(STUDENT_VIEW_URL_HEADER);
      // 기존 허용·차단·redirect를 그대로 따른다. 첫 HTML의 글자와 배치에만 쓸 역할을
      // 요청에 덮어쓴다. 실제 사용자와 권한은 AppShell과 각 page가 DB에서 다시 판정한다.
      if (result !== true || request.method !== "GET" || !/^\/(?:dashboard|community)(?:\/|$)/u.test(request.nextUrl.pathname)) {
        return result === true && marked ? NextResponse.next({ request: { headers } }) : result;
      }
      const student = auth?.user?.role !== "admin" || readStudentViewSignal(headers).kind !== "none";
      const member = auth?.user?.role === "student" && auth.user.communityHint;
      headers.set(LOADING_ROLE_HEADER, member ? "community" : student ? "student" : "admin");
      return NextResponse.next({ request: { headers } });
    },
  },
}).auth as unknown as (
  request: NextRequest,
  event: NextFetchEvent,
) => Promise<Response>;

export default async function proxy(request: NextRequest, event: NextFetchEvent) {
  const response = withoutSessionRefreshOnMutation(request.method, await authProxy(request, event));
  // '로그인 유지'를 끈 session은 만료를 늘린 갱신 cookie도 브라우저 session cookie로 둔다.
  return withBrowserScopedSessionCookies(request.cookies.get(SESSION_SCOPE_COOKIE)?.value, response);
}

export const config = {
  /**
   * 정적 파일, 이미지 최적화 경로, favicon 제외.
   * /api/auth/** 는 NextAuth 인증 콜백 경로이므로 반드시 proxy에서 제외.
   * 미포함 시 /api/auth/callback/credentials 가 보호 대상이 되어 redirect loop 발생.
   * /api/calendar-connections/google/notify 는 Google이 로그인 없이 POST하는 변경 알림이다.
   * route가 channel token으로 직접 검증한다(같은 경로의 start·callback은 계속 보호한다).
   * /api/collab/token 은 route가 세션을 직접 확인해 401/403을 돌려준다. 로그인 화면으로 보내면(307) 열린 편집기가
   * 로그아웃·권한 회수를 "오프라인"으로 오인해 연결을 닫지 못한다.
   * sw.js·manifest.webmanifest 는 홈 화면 추가와 웹 푸시용 공개 파일이다. 로그인 전에도 받아야 하고,
   * 로그인 화면으로 보내면 Service Worker 등록이 실패한다.
   * licenses/·vendor/ 는 제3자 구성요소 고지·라이선스 전문과 그 구성요소의 교체 가능한 WebAssembly 파일(LAME)이다.
   * LGPL 고지는 로그인 없이도 읽을 수 있어야 한다.
   */
  matcher: [
    "/((?!_next/static|_next/image|favicon.ico|sw\\.js$|manifest\\.webmanifest$|licenses/|vendor/|api/auth|api/calendar-connections/google/notify(?:/?$)|api/collab/token(?:/?$)|.*\\.(?:svg|png|jpg|jpeg|gif|webp)$).*)",
  ],
};
