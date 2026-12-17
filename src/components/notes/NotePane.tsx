"use client";

import { useCallback } from "react";
import { updatePrivateNote, type UpdateNoteState } from "@/lib/actions/privateNotes";
import type { NoteReferenceEditorSeed } from "@/lib/actions/noteReferences";
import { NoteEditorForm } from "./NoteEditorForm";

export function NotePane({ note, actorId, statusSlot, visible, background }: {
  note: NoteReferenceEditorSeed;
  actorId: string;
  statusSlot: HTMLDivElement | null;
  visible: boolean;
  background?: boolean;
}) {
  const save = useCallback((previous: UpdateNoteState, formData: FormData) =>
    updatePrivateNote(note.id, previous, formData), [note.id]);

  return (
    <NoteEditorForm note={note} actorId={actorId} action={save}
      panel={{ statusSlot, secondary: true, hidden: !visible, background }} />
  );
}
