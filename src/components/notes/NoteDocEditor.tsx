"use client";

import { useState } from "react";
import type { NoteMemoDateState } from "@/components/lesson/DatedMemoSlot";
import { Eye } from "lucide-react";
import { MobileTopBar } from "@/components/app-shell/AppSidebar";
import type { UpdateNoteState } from "@/lib/actions/privateNotes";
import { DeleteNoteButton } from "./DeleteNoteButton";
import { NoteBreadcrumb, NoteDocumentStrip, NoteGroupShareLine, NoteHistoryLink, NoteProperty, type NoteParent } from "./NoteDocumentChrome";
import { NoteEditorForm } from "./NoteEditorForm";
import { NoteLessonFrame, type NoteInstructorTools } from "./NoteLessonFrame";
import { formatNoteUpdated } from "./note-display";
import { NoteReferenceButton } from "./NoteReferencePicker";
import { NoteDateMemoButton } from "./NoteDateMemoButton";

/**
 * 노트 문서 편집 화면(NoteDoc·MobileNoteDoc 보드). 넓은 화면은 위치·저장 상태·변경 이력·더 보기 줄을,
 * 좁은 화면은 셸 위쪽 막대를 뒤로·저장 상태·변경 이력·더 보기로 덮어쓴다.
 * 셸 위쪽 막대를 쓰는 조립은 이 화면에만 두고, `NoteEditorForm`은 캘린더 패널에서도 그대로 쓰도록 셸에 의존하지 않는다.
 * 관리자에게는 수업 도구(타이머·비밀 메모)를 옆에 두고, 누구에게나 본문의 녹음 링크로 [시점] 재생 칸을 보인다.
 */
export function NoteDocEditor({
  note,
  actorId,
  action,
  focusBodyEnd,
  parent,
  historyHref,
  authorName,
  updatedLabel: initialUpdatedLabel,
  instructor,
  groupShareLine,
  canTrash,
  studentViews,
  canOpenReference,
}: {
  note: { id: string; title: string; contentHtml: string; noteDate: Date | null; version: number };
  actorId: string;
  action: (previous: UpdateNoteState, formData: FormData) => Promise<UpdateNoteState>;
  focusBodyEnd?: boolean;
  /** 돌아갈 화면(위치 줄의 상위 항목·좁은 화면 뒤로). */
  parent: NoteParent;
  historyHref: string;
  authorName: string;
  updatedLabel: string;
  /** 관리자 화면에서만 서버가 넘긴다. 학생에게는 수업 도구와 메모를 그리지 않는다. */
  instructor?: NoteInstructorTools;
  /** 그룹 노트면 머리 안내 줄 문구. */
  groupShareLine?: string | null;
  /**
   * 휴지통 이동을 보일지(서버의 `canManageNoteLifecycle`). 학생이 Stann이 만든 자기 노트를 함께 쓸 때는 false라
   * 더 보기 메뉴(지금은 휴지통 이동 하나뿐)를 그리지 않는다(2026-11-23).
   */
  canTrash: boolean;
  /**
   * 학생 열람(관리자 화면에서만 서버가 넘긴다, 0044): 개인 노트는 그 학생, 그룹 노트는 멤버마다 이름과 마지막으로 연 때.
   * `viewed`가 null이면 아직 열지 않았다.
   */
  studentViews?: { id: string; name: string; viewed: string | null }[] | null;
  canOpenReference?: boolean;
}) {
  // 자동 저장은 route를 다시 렌더하지 않으므로 "수정" 줄은 저장 응답의 시각으로 여기서 맞춘다.
  const [updatedLabel, setUpdatedLabel] = useState(initialUpdatedLabel);
  const [memoDateState, setMemoDateState] = useState<NoteMemoDateState>();
  return (
    <NoteLessonFrame noteId={note.id} actorId={actorId} instructor={instructor ? { ...instructor, memo: { ...instructor.memo, dateState: memoDateState } } : undefined}>
      {(toolsButton) => (
        <NoteEditorForm
          note={note}
          actorId={actorId}
          action={action}
          focusBodyEnd={focusBodyEnd}
          onMemoDateChange={instructor ? setMemoDateState : undefined}
          onSaved={(saved) => {
            if (saved.updatedAt) setUpdatedLabel(formatNoteUpdated(saved.updatedAt, Date.now()));
          }}
          document={{
            authorName,
            updatedLabel,
            header: <>
              {canOpenReference ? (
                <div className="flex flex-wrap gap-2">
                  <NoteReferenceButton source={{ kind: "note", noteId: note.id }} scopeKey={note.id} />
                  {instructor ? <NoteDateMemoButton config={{ ...instructor.memo, dateState: memoDateState }}
                    studentId={instructor.studentId} noteId={note.id} /> : null}
                </div>
              ) : null}
              {groupShareLine ? <NoteGroupShareLine>{groupShareLine}</NoteGroupShareLine> : null}
            </>,
            renderExtraProperties: studentViews && studentViews.length > 0
              ? () => (
                  <NoteProperty icon={Eye} label="학생 열람">
                    <span className="flex min-w-0 flex-wrap gap-x-3 gap-y-0.5 py-1" data-testid="note-student-views">
                      {studentViews.map((view) => (
                        <span key={view.id} className="whitespace-nowrap">
                          {view.name} · <span className={view.viewed ? undefined : "text-muted-foreground"}>{view.viewed ?? "아직 안 봄"}</span>
                        </span>
                      ))}
                    </span>
                  </NoteProperty>
                )
              : undefined,
            renderBars: ({ status, title, version }) => (
              <>
                <MobileTopBar
                  hideTitle
                  back={{ href: parent.href, label: parent.backLabel }}
                  actions={
                    <>
                      {status}
                      {toolsButton("touch")}
                      <NoteHistoryLink href={historyHref} compact />
                      {canTrash ? (
                        <DeleteNoteButton noteId={note.id} version={version ?? note.version} presentation="menu" size="touch" />
                      ) : null}
                    </>
                  }
                />
                <NoteDocumentStrip start={<NoteBreadcrumb parent={parent} current={title} />}>
                  {status}
                  {toolsButton("sm")}
                  <NoteHistoryLink href={historyHref} />
                  {canTrash ? (
                    <DeleteNoteButton noteId={note.id} version={version ?? note.version} presentation="menu" />
                  ) : null}
                </NoteDocumentStrip>
              </>
            ),
          }}
        />
      )}
    </NoteLessonFrame>
  );
}
