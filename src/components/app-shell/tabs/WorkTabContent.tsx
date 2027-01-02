"use client";

import { GuideShell } from "@/components/guide/GuideShell";
import { GuideReadingScreen } from "@/components/guide/GuideReadingScreen";
import { NoteDocEditor } from "@/components/notes/NoteDocEditor";
import { NoteViewRecorder } from "@/components/notes/NoteViewRecorder";
import { RouteAutoRefresh } from "../RouteAutoRefresh";
import type { WorkRoute } from "./RouteEntry";

export function WorkTabContent({ route }: { route: WorkRoute }) {
  if (route.kind === "page") return route.body;
  if (route.kind === "note") {
    return <>{route.recordView ? <NoteViewRecorder noteId={route.data.note.id} /> : null}<NoteDocEditor {...route.data} /></>;
  }
  return (
    <GuideShell pages={route.pages} canManage={route.data.isAdmin}>
      {/* 읽는 중에는 바꾸지 않고, 창으로 돌아올 때만 고친 본문을 받는다. */}
      <RouteAutoRefresh intervalMs={null} />
      <GuideReadingScreen {...route.data} />
    </GuideShell>
  );
}
