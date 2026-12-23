"use client";

import { useRef, type ReactNode } from "react";
import { usePanelPreferences } from "@/components/app-shell/PanelPreferencesProvider";
import { DocumentEditorPending } from "@/components/editor/DocumentEditorLayout";
import { cn } from "@/lib/utils";
import { useDocumentTitleHeight } from "./useDocumentTitleHeight";
import { Eye, Lock } from "lucide-react";
import { buttonClassName } from "@/components/ui/button";
import { SkeletonBar, SkeletonCircle, SkeletonLines, SkeletonText } from "@/components/ui/skeleton";
import { GuideEditNotice, LESSON_PANEL_WIDTH, LessonColumns, NewNoteStrip, NoteFields } from "./DocumentLayout";
import { LessonToolsButton } from "./LessonToolsButton";
import { NOTE_TITLE_FIELD_CLASS, NoteDocumentBody, NoteDocumentStrip, NoteHistoryLink, NoteProperty } from "./NoteDocumentChrome";

function TitleField({ creating }: { creating?: boolean }) {
  const titleRef = useRef<HTMLTextAreaElement>(null);
  useDocumentTitleHeight(titleRef, "");
  return (
    <div className="relative flex">
      <textarea
        ref={titleRef}
        rows={1}
        readOnly
        aria-label="제목"
        placeholder="제목 없음"
        className={cn(NOTE_TITLE_FIELD_CLASS, !creating && "placeholder:text-transparent")}
      />
      {creating ? null : <SkeletonBar className="absolute top-1/2 h-6 w-[60%] -translate-y-1/2 md:h-8" />}
    </div>
  );
}

function DocumentStrip({ guide, tools }: { guide?: boolean; tools?: ReactNode }) {
  return (
    <NoteDocumentStrip start={(
      <div className="flex items-center gap-1.5 text-ui text-secondary-foreground">
        {guide ? "가이드" : "노트"} <span className="text-faint">/</span><SkeletonText />
      </div>
    )}>
      <SkeletonText className="w-20" />
      {tools}
      {guide ? (
        <span className={buttonClassName({ variant: "ghost" })}>
          <Eye className="size-3.5" />읽기 화면
        </span>
      ) : (
        <>
          <NoteHistoryLink />
          {/* 더 보기 메뉴의 사용 권한은 서버에서 확인한 뒤 정한다. */}
          <span className={buttonClassName({ variant: "ghost", size: "icon" })}><SkeletonCircle className="size-4" /></span>
        </>
      )}
    </NoteDocumentStrip>
  );
}

export function GuideEditLoading() {
  return (
    <>
      <DocumentStrip guide />
      <NoteDocumentBody>
        <TitleField />
        <GuideEditNotice />
        <DocumentEditorPending />
      </NoteDocumentBody>
    </>
  );
}

export function NoteLoading({ admin, creating }: { admin: boolean; creating: boolean }) {
  const { toolsFolded } = usePanelPreferences();
  const tools = admin && !toolsFolded ? (
    <aside className={`hidden flex-col gap-5 bg-panel p-4 xl:flex ${LESSON_PANEL_WIDTH}`}>
      <h2 className="inline-flex items-center gap-1.5 text-body font-semibold"><Lock className="size-3.5" />수업 도구</h2>
      <SkeletonLines />
    </aside>
  ) : null;
  const toolsButton = admin ? <LessonToolsButton size="sm" /> : null;
  return (
    <LessonColumns tools={tools} liveBarVisible={admin}>
      {creating ? (
        <NewNoteStrip status={<SkeletonText className="w-20" />} spaceLabel={admin ? <SkeletonText /> : "내 스페이스"} tools={toolsButton} />
      ) : <DocumentStrip tools={toolsButton} />}
      <NoteFields
        title={<TitleField creating={creating} />}
        date={<SkeletonText />}
        author={<SkeletonText className="w-16" />}
        updated={creating ? null : <SkeletonText />}
        extra={admin && !creating ? <NoteProperty icon={Eye} label="학생 열람"><SkeletonText /></NoteProperty> : null}
      >
        <DocumentEditorPending creating={creating} />
      </NoteFields>
    </LessonColumns>
  );
}
