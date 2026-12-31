/**
 * @file src/components/drafts/legacy-draft-presence.ts
 * @description 이 기기에 이 계정의 이전 초안(보관함이 보이는 기기 초안·공동 편집 복구본)이 남아 있는지만 확인한다.
 * 계정 메뉴 "초안" 대화상자가 보관함 링크를 숨길지 정할 때 쓰며, 저장소에는 아무것도 쓰지 않는다.
 */
import { COLLAB_RECOVERED_PREFIX } from "@/lib/collab/client/local-store";
import { isLegacyArchiveDraft } from "@/lib/legacy-draft-content";
import type { LocalDocumentDraftSummary } from "@/lib/local-document-drafts";

/** 저장소를 읽지 못하면 null(보관함에서 오류를 확인할 수 있게 링크를 보인다). */
export function hasLocalLegacyDrafts(actorId: string, drafts: readonly LocalDocumentDraftSummary[], member = false): boolean | null {
  if (drafts.some((draft) => isLegacyArchiveDraft(draft))) return true;
  try {
    for (let index = 0; index < window.localStorage.length; index += 1) {
      const storageKey = window.localStorage.key(index);
      if (!storageKey?.startsWith(COLLAB_RECOVERED_PREFIX)) continue;
      try {
        const copy = JSON.parse(window.localStorage.getItem(storageKey) ?? "null") as { key?: unknown; userId?: unknown } | null;
        if (copy && typeof copy.key === "string" && copy.userId === actorId && (!member || /^(?:draft:)?post:/u.test(copy.key))) return true;
      } catch {
        // 깨진 복구본은 보관함에도 보이지 않는다.
      }
    }
    return false;
  } catch {
    return null;
  }
}
