import { useId } from "react";
import type { ReactNode } from "react";
import { NotesDatabaseLayout } from "./NotesDatabase";
import { NotesPageHeader } from "./NotesPageHeader";
import { NoteSearch } from "./NoteSearch";
import { NotesStudentFilter } from "./NotesStudentFilter";
import { AllNotesTable } from "./AllNotesTable";
import { buttonClassName } from "@/components/ui/button";
import { LayoutLink } from "@/components/ui/layout-link";
import { SkeletonText } from "@/components/ui/skeleton";
import { Plus, Trash2 } from "lucide-react";

export function MyNotesLayout({ children }: { children: ReactNode }) {
  return <div className="flex max-w-[1080px] flex-col gap-6 px-5 pb-8 pt-4 md:box-content md:px-[clamp(20px,4.5vw,64px)] md:pb-20 md:pt-14 md:mx-auto">{children}</div>;
}

export function MyNotesLoading({ query }: { query: string }) {
  return (
    <MyNotesLayout>
      <NotesPageHeader eyebrow="내 스페이스" />
      <NotesDatabaseLayout query={query} showViews={false} />
    </MyNotesLayout>
  );
}

export const ALL_NOTES_PATH = "/dashboard/admin/notes";

type AllNotesData = {
  newNote: { href: string; label: string };
  students: { id: string; label: string }[];
  selectedStudentId: string | null;
  selectedLabel: string | null;
  countLabel: string;
  returnTo: string;
  filterOnlyHref: string;
};

export function AllNotesLayout({ data, query, children }: { data?: AllNotesData; query: string; children?: ReactNode }) {
  const searchId = useId();
  const { selectedStudentId = null, selectedLabel, newNote, students, countLabel, filterOnlyHref } = data ?? {};
  return (
    <div className="px-5 pb-8 pt-6 md:px-[clamp(20px,4.5vw,64px)] md:pb-20 md:pt-10">
      <div className="flex max-w-[1080px] flex-col gap-5 md:mx-auto md:gap-6">
        <header className="flex flex-wrap items-end justify-between gap-4 max-md:sr-only">
          <div className="flex min-w-0 flex-col gap-1">
            <p className="hidden text-xs text-muted-foreground md:block">전체 학생</p>
            <h1 className="sr-only text-display font-semibold tracking-display text-foreground md:not-sr-only">전체 노트</h1>
          </div>
          <LayoutLink href={newNote?.href} aria-label={newNote?.label} className={buttonClassName({ className: "hidden md:inline-flex" })}>
            <Plus className="size-3.5" strokeWidth={1.8} aria-hidden="true" />새 노트
          </LayoutLink>
        </header>

        <section aria-label="전체 노트" className="flex flex-col gap-1 md:gap-6">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <NotesStudentFilter
              action={ALL_NOTES_PATH}
              pending={!data}
              students={students ?? []}
              selectedStudentId={selectedStudentId}
              query={query}
              remember={data ? "notes" : undefined}
            />
            <NoteSearch
              id={searchId}
              action={ALL_NOTES_PATH}
              query={query}
              hiddenFields={selectedStudentId ? { student: selectedStudentId } : undefined}
              clearHref={filterOnlyHref}
            />
          </div>
          <div className="flex min-h-11 items-center justify-between gap-3 md:min-h-0">
            <p className="text-ui text-muted-foreground md:text-xs">
              {data ? <span role="status">{countLabel}</span> : <SkeletonText />}{" "}
              <span id={`${searchId}-scope`} className="sr-only">전체 기간에서 띄어 쓴 단어를 모두 포함한 노트를 찾습니다.</span>
            </p>
            {/* 학생을 골라 두면 그 학생의 휴지통, 아니면 그룹 노트 휴지통을 고르는 첫 화면을 연다. */}
            <LayoutLink
              href={!data ? undefined : selectedStudentId
                ? `/dashboard/notes/trash?studentId=${encodeURIComponent(selectedStudentId)}&returnTo=${encodeURIComponent(data.returnTo)}`
                : `/dashboard/notes/trash?returnTo=${encodeURIComponent(data.returnTo)}`}
              className="inline-flex min-h-11 shrink-0 items-center gap-1.5 px-2 text-ui text-secondary-foreground hover:bg-plate-key hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring md:fine-hover:min-h-8 md:text-xs"
            >
              <Trash2 className="size-3.5" strokeWidth={1.6} aria-hidden="true" />
              {selectedStudentId && selectedLabel ? `${selectedLabel} 휴지통` : "휴지통"}
            </LayoutLink>
          </div>
          {data ? children : <AllNotesTable pending />}
        </section>
      </div>
    </div>
  );
}
