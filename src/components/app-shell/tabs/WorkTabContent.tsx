"use client";

import { GuideShell } from "@/components/guide/GuideShell";
import { GuideReadingScreen } from "@/components/guide/GuideReadingScreen";
import { NoteDocEditor } from "@/components/notes/NoteDocEditor";
import type { WorkRoute } from "./RouteEntry";

export function WorkTabContent({ route }: { route: WorkRoute }) {
  return route.kind === "note" ? <NoteDocEditor {...route.data} /> : (
    <GuideShell pages={route.pages} canManage={route.data.isAdmin}>
      <GuideReadingScreen {...route.data} />
    </GuideShell>
  );
}
