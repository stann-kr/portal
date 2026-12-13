/** 입력란과 로딩 화면이 HTML 파서 없이도 서버와 같은 문자열을 쓴다. */
export const DOCUMENT_SEARCH_MAX_QUERY_LENGTH = 120;

export function normalizeDocumentSearchQuery(value: string | string[] | undefined): string {
  return (typeof value === "string" ? value : "").trim().slice(0, DOCUMENT_SEARCH_MAX_QUERY_LENGTH).replace(/[\uD800-\uDFFF]/gu, "");
}
