import { DocumentSearchInput } from "@/components/ui/document-search-input";
import { SoftGetForm } from "@/components/ui/soft-get-form";
import type { PrivateNoteListItem } from "./PrivateNoteList";

import {
  getDocumentSearchExcerpt,
  getDocumentSearchWords,
  getSearchableDocumentText,
} from "@/lib/document-search";
export { normalizeDocumentSearchQuery as getNoteSearchQuery } from "@/lib/document-search-query";

export function searchPrivateNotes<T extends PrivateNoteListItem>(notes: T[], query: string): (T & { searchPreview?: string })[] {
  const words = getDocumentSearchWords(query);
  if (!words.length) return notes;
  return notes.flatMap((note) => {
    const body = getSearchableDocumentText(note.contentHtml);
    const lowerBody = body.toLowerCase();
    const searchText = `${note.title.normalize("NFKC").toLowerCase()} ${lowerBody}`;
    if (!words.every((word) => searchText.includes(word))) return [];
    return [{ ...note, searchPreview: getDocumentSearchExcerpt(body, words) }];
  });
}

/**
 * database toolbar 안의 서버 검색. 제출(Enter)하면 `?q=`로 전체 기간의 제목·본문을 다시 찾는다.
 * 넓은 화면은 260px·32px, 좁은 화면은 전체 폭 44px 입력(Notes·MobileNotes 보드).
 */
export function NoteSearch({ id, action, query, hiddenFields, clearHref = action }: {
  /** 입력 id. 설명은 `${id}-scope`로 붙으므로 그 설명을 그리는 화면이 같은 id를 넘긴다. */
  id: string;
  action: string;
  query: string;
  /** 검색과 함께 지킬 다른 주소 값(전체 노트의 학생 필터 등). GET form은 action의 query를 버리므로 따로 싣는다. */
  hiddenFields?: Readonly<Record<string, string>>;
  /** "검색어 지우기" 주소. 다른 필터를 지키려면 넘긴다. */
  clearHref?: string;
}) {
  return (
    <SoftGetForm action={action} role="search" aria-label="노트 검색" className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1 max-md:w-full">
      {hiddenFields
        ? Object.entries(hiddenFields).map(([name, value]) => <input key={name} type="hidden" name={name} value={value} />)
        : null}
      <DocumentSearchInput
        id={id}
        name="q"
        label="제목·본문 검색"
        query={query}
        placeholder="제목·본문 검색"
        clearHref={clearHref}
        className="md:w-[260px]"
      />
    </SoftGetForm>
  );
}
