/**
 * @file src/app/(app)/dashboard/admin/students/new/NewStudentFormPage.tsx
 * @description 학생 계정 생성 페이지 (Admin 전용, AdminStudentNew·AdminStudentCreated 보드).
 * 관리자는 이름·이메일만 입력하고 가입 링크를 받는다. 비밀번호는 학생이 링크에서 직접 정한다.
 */
"use client";

import { useActionState, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useTabTransientState } from "@/components/app-shell/tabs/tab-location";
import { Check } from "lucide-react";
import { InviteEmailStatusLine, inviteLinkNotice } from "@/components/admin/InviteEmailStatusLine";
import { OneTimeSecret } from "@/components/admin/OneTimeSecret";
import { Button, buttonClassName } from "@/components/ui/button";
import { NewStudentFields, NewStudentLayout, PAGE_BUTTON_CLASS } from "./NewStudentLayout";
import { createStudent, type CreateStudentState } from "@/lib/actions/students";

const initialState: CreateStudentState = {};

function CreatedStudent({
  created,
  onCreateAnother,
}: {
  created: NonNullable<CreateStudentState["created"]>;
  onCreateAnother: () => void;
}) {
  const headingRef = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    headingRef.current?.focus();
  }, []);
  const inviteUrl = typeof window !== "undefined" ? `${window.location.origin}${created.invitePath}` : created.invitePath;

  return (
    <section className="flex flex-col gap-4" aria-labelledby="created-student-heading">
      <span aria-hidden="true" className="flex size-9 items-center justify-center bg-muted text-foreground">
        <Check className="size-[18px]" strokeWidth={1.8} />
      </span>
      <h1
        id="created-student-heading"
        ref={headingRef}
        tabIndex={-1}
        className="break-words text-xl font-semibold tracking-display text-foreground focus:outline-none md:text-2xl"
      >
        {created.displayName} 학생 계정을 만들었습니다
      </h1>
      <InviteEmailStatusLine status={created.emailStatus} email={created.email} />
      <OneTimeSecret
        label="가입 링크"
        value={inviteUrl}
        notice={inviteLinkNotice(created.emailStatus, " 링크는 7일 동안 한 번 쓸 수 있고, 학생 상세에서 다시 발급할 수 있습니다.")}
      />
      <div className="flex flex-wrap gap-2 pt-2">
        <Link
          href={`/dashboard/admin/students/${encodeURIComponent(created.studentId)}?tab=overview`}
          className={buttonClassName({ variant: "outline", className: PAGE_BUTTON_CLASS })}
        >
          학생 상세로 이동
        </Link>
        <Button type="button" variant="ghost" className={PAGE_BUTTON_CLASS} onClick={onCreateAnother}>
          다른 수강생 추가
        </Button>
      </div>
    </section>
  );
}

function NewStudentForm({ onCreated }: { onCreated: (created: NonNullable<CreateStudentState["created"]>) => void }) {
  // form action은 결과와 무관하게 uncontrolled 입력을 비우므로 실패 뒤에도 값을 유지하도록 제어한다.
  const [fields, setFields] = useState({ displayName: "", email: "" });
  const [state, action, isPending] = useActionState<CreateStudentState, FormData>(
    async (previous, data) => {
      try {
        const result = await createStudent(previous, data);
        if (result.created) onCreated(result.created);
        return result;
      } catch {
        return { error: "계정을 만들지 못했습니다. 다시 시도해 주세요." };
      }
    },
    initialState,
  );
  const update = (key: keyof typeof fields) =>
    (event: React.ChangeEvent<HTMLInputElement>) =>
      setFields((current) => ({ ...current, [key]: event.target.value }));

  return <NewStudentFields form={{ action, isPending, error: state?.error, fields, update }} />;
}

export function NewStudentFormPage() {
  const [created, setCreated] = useTabTransientState<NonNullable<CreateStudentState["created"]>>();
  const [formKey, setFormKey] = useState(0);

  return (
    <NewStudentLayout
      created={created ? (
        <CreatedStudent
          created={created}
          onCreateAnother={() => {
            setCreated(null);
            setFormKey((key) => key + 1);
          }}
        />
      ) : null}
    >
      <NewStudentForm key={formKey} onCreated={setCreated} />
    </NewStudentLayout>
  );
}
