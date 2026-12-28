"use client";

import { GuideShell } from "@/components/guide/GuideShell";
import { GuideReadingScreen } from "@/components/guide/GuideReadingScreen";
import { NoteDocEditor } from "@/components/notes/NoteDocEditor";
import { NoteViewRecorder } from "@/components/notes/NoteViewRecorder";
import type { WorkRoute } from "./RouteEntry";

export function WorkTabContent({ route }: { route: WorkRoute }) {
  if (route.kind === "page") return route.body;
  if (route.kind === "note") {
    return <>{route.recordView ? <NoteViewRecorder noteId={route.data.note.id} /> : null}<NoteDocEditor {...route.data} /></>;
  }
  return (
    <GuideShell pages={route.pages} canManage={route.data.isAdmin}>
      <GuideReadingScreen {...route.data} />
    </GuideShell>
  );
}
