"use client";

import { useTabSearchParams } from "@/components/app-shell/tabs/tab-location";
import { PendingDiggingTabs, PendingTracks, PlaylistLayout } from "@/components/digging/DiggingLayout";
import { NotesDatabaseLayout } from "@/components/notes/NotesDatabase";
import { PendingThreads } from "@/components/qna/QnaLayout";
import { SkeletonRegion } from "@/components/ui/skeleton";
import { normalizeDocumentSearchQuery } from "@/lib/document-search-query";
import type { StudentDetailTab } from "@/lib/student-space-routes";
import { StudentDetailHead } from "./StudentDetailHead";
import { StudentDetailLayout, StudentNotesTab } from "./StudentDetailLayout";
import { AssignmentTabLoading, DIGGING_TAB_BODY, OverviewLoading, PendingDiggingDay } from "./StudentTabLayout";

export function StudentTabContentLoading({ tab, search }: { tab: StudentDetailTab; search: URLSearchParams }) {
  switch (tab) {
    case "overview":
      return <OverviewLoading />;
    case "assignments":
      return <AssignmentTabLoading />;
    case "digging":
      return (
        <div className={DIGGING_TAB_BODY}>
          <PendingDiggingDay />
          <PendingDiggingTabs />
          <PlaylistLayout headingId="pending-playlist" />
          <PendingTracks readonly />
        </div>
      );
    case "qna":
      return <div className="max-w-[880px]"><PendingThreads isAdmin detail search={search} /></div>;
    case "notes":
      return (
        <StudentNotesTab>
          <NotesDatabaseLayout showViews query={normalizeDocumentSearchQuery(search.get("q") ?? undefined)} />
        </StudentNotesTab>
      );
  }
}

export function StudentTabLoading({ tab }: { tab: StudentDetailTab }) {
  const search = new URLSearchParams(useTabSearchParams()?.toString());
  return (
    <SkeletonRegion label="탭 내용을 불러오는 중">
      <StudentTabContentLoading tab={tab} search={search} />
    </SkeletonRegion>
  );
}

export function StudentDetailLoading({ tab, search }: { tab: StudentDetailTab; search: URLSearchParams }) {
  return (
    <StudentDetailLayout head={<StudentDetailHead activeTab={tab} pending />}>
      <StudentTabContentLoading tab={tab} search={search} />
    </StudentDetailLayout>
  );
}
