const OPENABLE = new Set(["http:", "https:", "mailto:", "tel:"]);

export type EditorLinkTarget = {
  href: string;
  /** 포탈 안 주소면 앱 안에서 옮겨 갈 경로. */
  path: string | null;
  label: string;
};

/** 본문 링크를 열 수 있는 주소로 읽는다. 열 수 없는 주소(javascript: 등)는 null. */
export function resolveEditorLink(href: unknown, origin: string): EditorLinkTarget | null {
  if (typeof href !== "string" || !href.trim()) return null;
  let url: URL;
  try {
    url = new URL(href.trim(), origin);
  } catch {
    return null;
  }
  if (!OPENABLE.has(url.protocol)) return null;
  const path = url.origin === origin ? url.pathname + url.search + url.hash : null;
  return { href: url.href, path, label: path ? "포탈 안 링크" : url.host.replace(/^www\./u, "") || url.pathname };
}
