"use client";

import type { ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { RichTextContent } from "@/components/editor/RichTextContent";
import { Textarea } from "@/components/ui/textarea";
import { STUDENT_VIEW_WRITE_MESSAGE } from "@/lib/student-view";
import { cn } from "@/lib/utils";
import { useStudentView } from "./StudentViewContext";

/** 학생 시선에서는 안쪽 form의 입력칸·버튼을 모두 끄고 이유를 한 줄로 보인다. 그 밖에는 아무것도 하지 않는다. */
export function StudentViewLock({ className, children }: { className?: string; children: ReactNode }) {
  if (!useStudentView()) return children;
  return (
    <div className={cn("flex flex-col gap-2", className)}>
      <p className="text-ui text-muted-foreground">{STUDENT_VIEW_WRITE_MESSAGE}</p>
      <fieldset disabled className="contents">{children}</fieldset>
    </div>
  );
}

/**
 * 편집기가 있는 작성 화면의 모양. 편집기·공동 편집·초안을 열지 않고 꺼진 칸만 그린다.
 * `note`가 있으면(고치기) 저장된 글을 읽기 화면으로 보인다.
 */
export function StudentViewWriteShape({ title, body, submit, saved }: {
  title?: string;
  body: string;
  submit?: string;
  saved?: { title?: string; contentHtml: string };
}) {
  return (
    <div className="flex flex-col gap-4">
      {saved ? (
        <>
          {saved.title ? <h2 className="break-words text-2xl font-semibold">{saved.title}</h2> : null}
          <RichTextContent html={saved.contentHtml} />
        </>
      ) : (
        <>
          {title ? <Input disabled aria-label="제목" placeholder={title} /> : null}
          <Textarea disabled aria-label="내용" placeholder={body} rows={title ? 8 : 3} />
        </>
      )}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-ui text-muted-foreground">{STUDENT_VIEW_WRITE_MESSAGE}</p>
        {submit ? <Button type="button" disabled>{submit}</Button> : null}
      </div>
    </div>
  );
}
