import { useId } from "react";
import type { ReactNode } from "react";
import { NotesDatabaseLayout } from "./NotesDatabase";
import { NotesPageHeader } from "./NotesPageHeader";
import { NoteSearch } from "./NoteSearch";
import { NotesStudentFilter } from "./NotesStudentFilter";
import { AllNotesTable } from "./AllNotesTable";
import { buttonClassName } from "@/components/ui/button";
import { LayoutLink } from "@/components/ui/layout-link";
import { PageFrame, PageHeader } from "@/components/ui/page-frame";
import { SkeletonText } from "@/components/ui/skeleton";
import { Plus, Trash2 } from "lucide-react";
import { cn } from "@/lib/utils";
import { LIST_FILTER_BAR_CLASS } from "./list-filter-bar";

export function MyNotesLayout({ children }: { children: ReactNode }) {
  return <PageFrame>{children}</PageFrame>;
}

export function MyNotesLoading({ query }: { query: string }) {
  return (
    <MyNotesLayout>
      <NotesPageHeader />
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
  // 학생을 골라 두면 그 학생의 휴지통, 아니면 그룹 노트 휴지통을 고르는 첫 화면을 연다.
  const trashHref = !data ? undefined : selectedStudentId
    ? `/dashboard/notes/trash?studentId=${encodeURIComponent(selectedStudentId)}&returnTo=${encodeURIComponent(data.returnTo)}`
    : `/dashboard/notes/trash?returnTo=${encodeURIComponent(data.returnTo)}`;
  const trash = (
    <>
      <Trash2 className="size-3.5" strokeWidth={1.6} aria-hidden="true" />
      {selectedStudentId && selectedLabel ? `${selectedLabel} 휴지통` : "휴지통"}
    </>
  );
  return (
    <PageFrame>
      <PageHeader
        title="전체 노트"
        className="max-md:sr-only"
        actions={(
          <>
            <LayoutLink href={trashHref} className={buttonClassName({ variant: "ghost", className: "hidden md:inline-flex" })}>{trash}</LayoutLink>
            <LayoutLink href={newNote?.href} aria-label={newNote?.label} className={buttonClassName({ className: "hidden md:inline-flex" })}>
              <Plus className="size-3.5" strokeWidth={1.8} aria-hidden="true" />새 노트
            </LayoutLink>
          </>
        )}
      />

      <section aria-label="전체 노트" className="flex flex-col gap-1 md:gap-7">
        <div className={cn(LIST_FILTER_BAR_CLASS, "max-md:gap-y-2")}>
          <NotesStudentFilter
            action={ALL_NOTES_PATH}
            pending={!data}
            students={students ?? []}
            selectedStudentId={selectedStudentId}
            query={query}
            remember={data ? "notes" : undefined}
          />
          {/* 좁은 화면은 검색 칸 아래에 개수와 휴지통을, 넓은 화면은 검색 칸 바로 왼쪽에 개수를 둔다. */}
          <div className="flex items-center justify-between gap-3 max-md:order-last max-md:w-full md:ml-auto">
            <p className="text-ui text-muted-foreground">
              {data ? <span role="status">{countLabel}</span> : <SkeletonText />}{" "}
              <span id={`${searchId}-scope`} className="sr-only">전체 기간에서 띄어 쓴 단어를 모두 포함한 노트를 찾습니다.</span>
            </p>
            <LayoutLink
              href={trashHref}
              className="-mr-2 inline-flex min-h-11 shrink-0 items-center gap-1.5 px-2 text-ui text-secondary-foreground hover:bg-plate-key hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring md:hidden"
            >
              {trash}
            </LayoutLink>
          </div>
          <NoteSearch
            id={searchId}
            action={ALL_NOTES_PATH}
            query={query}
            hiddenFields={selectedStudentId ? { student: selectedStudentId } : undefined}
            clearHref={filterOnlyHref}
          />
        </div>
        {data ? children : <AllNotesTable pending />}
      </section>
    </PageFrame>
  );
}
