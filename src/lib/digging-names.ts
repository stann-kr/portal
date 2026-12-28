import { toKstDateInputValue } from "@/lib/date-input";
import { DIGGING_LINK_MAX_LENGTH, parseDiggingDate, parseDiggingPlaylistNote } from "@/lib/digging-contract";

export const DIGGING_NAMES_MAX_COUNT = 100;
export const DIGGING_NAME_MAX_LENGTH = 200;
export const NAME_KIND = { artist: "아티스트", label: "레이블" } as const;
export type NameKind = keyof typeof NAME_KIND;
export type DiggingNameInput = {
  kind: NameKind;
  name: string;
  url?: string | null;
  note?: string | null;
  dugOn?: string | null;
};

const invalidLink = { ok: false, error: "사용자 정보와 포트가 없는 https 링크를 입력해 주세요." } as const;

export function parseDiggingName(input: DiggingNameInput) {
  const kind = input?.kind;
  if (kind !== "artist" && kind !== "label") return { ok: false, error: "종류를 골라 주세요." } as const;
  const name = typeof input.name === "string" ? input.name.trim().replace(/\s+/gu, " ") : "";
  if (!name || name.length > DIGGING_NAME_MAX_LENGTH || name.includes("\0")) {
    return { ok: false, error: "이름은 1자 이상 200자 이하로 입력해 주세요." } as const;
  }
  if (input.url != null && typeof input.url !== "string") return invalidLink;
  let url = input.url?.trim() || null;
  if (url) {
    // URL은 명시한 기본 포트(:443)와 빈 자격 증명을 지우므로 원문 authority도 확인한다.
    const authority = /^https:\/\/([^/?#]+)/iu.exec(url)?.[1];
    if (!authority || !/^(?:\[[\da-f:.]+\]|[^:@]+)$/iu.test(authority) || /[\\\s\p{Cc}]/u.test(url) || url.length > DIGGING_LINK_MAX_LENGTH) return invalidLink;
    try {
      const parsed = new URL(url);
      if (parsed.username || parsed.password || parsed.port || parsed.href.length > DIGGING_LINK_MAX_LENGTH) return invalidLink;
      url = parsed.href;
    } catch {
      return invalidLink;
    }
  }
  const note = parseDiggingPlaylistNote(input.note);
  if (!note.ok) return note;
  const today = toKstDateInputValue();
  const dugOn = parseDiggingDate(input.dugOn ?? today, today);
  if (!dugOn.ok) return dugOn;
  return { ok: true, value: { kind, name, url, note: note.value, dugOn: dugOn.value } } as const;
}
