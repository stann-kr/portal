"use client";

import type { ComponentProps } from "react";
import NextLink from "next/link";
import { useStudentView } from "@/components/student-view/StudentViewContext";
import { withStudentView } from "@/lib/student-view";

/** 앱 안 링크. 관리자가 학생 시선으로 보는 탭에서는 주소에 보기 표시를 이어 붙이고, 그 밖에는 `next/link` 그대로다. */
export default function Link({ href, ...props }: ComponentProps<typeof NextLink>) {
  const view = useStudentView();
  return <NextLink href={view && typeof href === "string" ? withStudentView(href, view.studentId) : href} {...props} />;
}
