type LocationLike = Pick<Location, "origin" | "pathname" | "search" | "href">;

/** 로그인한 화면만. 파일·API·인증 주소는 미리 받지 않는다. */
const APP_PATH = /^\/(?:dashboard|community)(?:\/|$)/u;
/** 목록에서 여는 글 하나(노트·질문·게시물·제출). 목록·새 글·휴지통·이력은 아니다. */
const DOCUMENT_PATH = /^\/(?:community|dashboard\/(?:notes|qna|student\/assignments))\/(?!new$|trash$|surveys$|analysis$)[^/]+$/u;

/** 이 링크를 누르면 서버에서 새로 받을 앱 주소. 받을 것이 없으면 null. */
export function intentPrefetchHref(target: EventTarget | null, location: LocationLike): string | null {
  const anchor = (target as { closest?: (selector: string) => unknown } | null)?.closest?.("a[href]") as HTMLAnchorElement | null | undefined;
  if (!anchor) return null;
  if ((anchor.target && anchor.target !== "_self") || anchor.hasAttribute("download") || anchor.hasAttribute("data-progress-skip")) return null;
  let url: URL;
  try {
    url = new URL(anchor.getAttribute("href") ?? "", location.href);
  } catch {
    return null;
  }
  if (url.origin !== location.origin || !APP_PATH.test(url.pathname)) return null;
  if (url.pathname === location.pathname) {
    // 학생 홈의 구역 이동은 서버를 거치지 않는다(navigateWithinPage).
    if (url.search === location.search || url.pathname === "/dashboard/student") return null;
  }
  return `${url.pathname}${url.search}`;
}

export function isDocumentHref(href: string): boolean {
  return DOCUMENT_PATH.test(href.split("?")[0]!);
}
