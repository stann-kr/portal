import { Eye } from "lucide-react";
import { NoteProperty } from "./NoteDocumentChrome";

export type NoteStudentViews = { id: string; name: string; viewed: string | null }[];

export function NoteStudentViewsProperty({ views }: { views: NoteStudentViews }) {
  if (!views.length) return null;
  return (
    <NoteProperty icon={Eye} label="학생 열람">
      <span className="flex min-w-0 flex-wrap gap-x-3 gap-y-0.5 py-1" data-testid="note-student-views">
        {views.map((view) => (
          <span key={view.id} className="whitespace-nowrap">
            {view.name} · <span className={view.viewed ? undefined : "text-muted-foreground"}>{view.viewed ?? "아직 안 봄"}</span>
          </span>
        ))}
      </span>
    </NoteProperty>
  );
}
