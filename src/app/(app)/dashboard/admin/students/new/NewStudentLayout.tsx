"use client";

import { useId, type ReactNode } from "react";
import { Button, buttonClassName } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { BackLink, PageFrame, PageHeader } from "@/components/ui/page-frame";
import { LayoutLink } from "@/components/ui/layout-link";
import { ErrorText } from "@/components/ui/error-text";

export const STUDENTS_HREF = "/dashboard/admin?section=students";
/** 이 화면의 버튼: 넓은 화면 36px, 좁은 화면 44px(모서리 0). */
export const PAGE_BUTTON_CLASS = "h-11 text-body md:h-9 md:text-ui";
const FIELD_LABEL_CLASS = "label-ko text-muted-foreground";

type Field = "displayName" | "email";

export function NewStudentFields({ form }: {
  form?: {
    action: (data: FormData) => void;
    isPending: boolean;
    error?: string;
    fields: Record<Field, string>;
    update: (key: Field) => React.ChangeEventHandler<HTMLInputElement>;
  };
}) {
  // 불러오는 화면의 같은 폼이 DOM에 남아 있어도 label이 이 칸을 가리키게 한다.
  const id = useId();
  const isPending = form?.isPending ?? false;
  return (
    <form action={form?.action} className="flex flex-col gap-5 bg-panel p-4 md:p-5" aria-busy={isPending}>
      {form?.error && !isPending && (
        <ErrorText id={`${id}-new-student-error`} role="alert" className="bg-destructive-muted px-3.5 py-3">
          {form.error}
        </ErrorText>
      )}

      <div className="flex flex-col gap-1.5">
        <label htmlFor={`${id}-displayName`} className={FIELD_LABEL_CLASS}>이름</label>
        <Input
          id={`${id}-displayName`}
          name="displayName"
          type="text"
          placeholder="예: 김민준"
          required
          maxLength={60}
          autoFocus={!!form}
          value={form?.fields.displayName}
          onChange={form?.update("displayName")}
          disabled={isPending}
          className="md:h-10"
        />
      </div>

      <div className="flex flex-col gap-1.5">
        <label htmlFor={`${id}-email`} className={FIELD_LABEL_CLASS}>이메일</label>
        <Input
          id={`${id}-email`}
          name="email"
          type="email"
          placeholder="student@example.com"
          required
          autoComplete="off"
          value={form?.fields.email}
          onChange={form?.update("email")}
          disabled={isPending}
          aria-describedby={`${id}-email-help`}
          className="md:h-10"
        />
        <p id={`${id}-email-help`} className="text-xs text-muted-foreground">
          학생이 로그인할 때 쓰는 주소입니다. 계정을 만들면 이 주소로 가입 링크를 보내고, 학생이 그 링크에서 비밀번호를 정합니다.
        </p>
      </div>

      <div className="flex justify-end gap-2 pt-2 max-md:[&>*]:flex-1">
        <LayoutLink
          href={form ? STUDENTS_HREF : undefined}
          aria-disabled={isPending}
          tabIndex={isPending ? -1 : undefined}
          className={buttonClassName({ variant: "outline", className: PAGE_BUTTON_CLASS })}
        >
          취소
        </LayoutLink>
        <Button type="submit" disabled={isPending} className={`${PAGE_BUTTON_CLASS} md:px-4`}>
          {isPending ? "초대 중..." : "계정 만들고 초대"}
        </Button>
      </div>
    </form>
  );
}

export function NewStudentLayout({ created, children }: { created?: ReactNode; children?: ReactNode }) {
  return (
    <PageFrame width="form" back>
        {created ?? (
          <>
            <PageHeader
              back={<BackLink href={children ? STUDENTS_HREF : undefined}>학생</BackLink>}
              title="수강생 추가"
              description="새 수강생 계정을 만들고 가입 링크를 이메일로 보냅니다."
            />
            {children ?? <NewStudentFields />}
          </>
        )}
    </PageFrame>
  );
}
