"use client";

import { useMemo } from "react";
import Link from "@/components/ui/app-link";
import { useTabSearchParams } from "@/components/app-shell/tabs/tab-location";
import * as DropdownMenu from "@radix-ui/react-dropdown-menu";
import { CalendarDays, Ellipsis, Pencil } from "lucide-react";
import { MobileTopBar } from "@/components/app-shell/AppSidebar";
import { isCurriculumVisible } from "@/lib/curriculum-visibility";
import { StudentSwitcherSheet } from "@/components/admin/StudentSwitcher";
import type { StudentOption } from "@/lib/actions/students";
import type { LessonGroupSummary } from "@/lib/lesson-group-rules";
import type { StudentDetailTab } from "@/lib/student-space-routes";

const ITEM_CLASS =
  "flex h-11 w-full cursor-default select-none items-center gap-2.5 rounded-touch px-3 text-md text-foreground outline-none data-[highlighted]:bg-plate-hi";

/**
 * 좁은 화면 학생 상세 위쪽 막대(MobileAdminStudentDetail 보드): 뒤로 "학생 목록으로" · 학생 · 더 보기.
 * 더 보기에는 탭 막대에 없는 이 학생의 바로가기(레슨 일정 편집, 캘린더)만 둔다. 새 노트·과제 내기는 그 탭 안의 주 버튼 하나로 연다
 * (캔버스 Simplify1216 ③).
 * 다른 학생이 있으면 제목 자리가 학생 이름 버튼이 되고, 누르면 학생 고르기가 아래 시트로 열린다(캔버스 UxReview1120Admin ③).
 */
export function StudentDetailTopBar({
  studentId,
  activeTab,
  switcher,
}: {
  studentId: string;
  /** `?tab=`이 아닌 주소에서 쓰는 화면(노트 탭)이면 그 탭. 없으면 주소의 탭을 따른다. */
  activeTab?: StudentDetailTab;
  switcher?: { name: string; tab: StudentDetailTab; students: StudentOption[]; groups: LessonGroupSummary[] } | null;
}) {
  const searchParams = useTabSearchParams();
  const onOverview = (activeTab ?? searchParams?.get("tab") ?? "overview") === "overview";
  const editing = searchParams?.get("edit") === "1";
  const actions = useMemo(() => (
    <DropdownMenu.Root>
      <DropdownMenu.Trigger asChild>
        <button
          type="button"
          aria-label="더 보기"
          className="flex size-11 shrink-0 items-center justify-center rounded-touch text-secondary-foreground hover:bg-plate-key focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring data-[state=open]:bg-muted"
        >
          <Ellipsis className="size-[18px]" strokeWidth={1.6} aria-hidden="true" />
        </button>
      </DropdownMenu.Trigger>
      <DropdownMenu.Portal>
        <DropdownMenu.Content
          align="end"
          sideOffset={4}
          collisionPadding={12}
          style={{ zIndex: "var(--z-dropdown)" }}
          className="portal-menu w-56 bg-surface-elevated p-1 shadow-floating"
        >
          {onOverview ? (
            <DropdownMenu.Item asChild className={ITEM_CLASS}>
              <Link
                href={`/dashboard/admin/students/${encodeURIComponent(studentId)}?tab=overview${editing ? "" : "&edit=1"}`}
                replace
              >
                <Pencil className="size-4 text-secondary-foreground" strokeWidth={1.6} aria-hidden="true" />
                {editing ? "편집 완료" : isCurriculumVisible() ? "레슨 일정·커리큘럼 편집" : "레슨 일정 편집"}
              </Link>
            </DropdownMenu.Item>
          ) : null}
          <DropdownMenu.Item asChild className={ITEM_CLASS}>
            <Link href={`/dashboard/admin?section=schedule&student=${encodeURIComponent(studentId)}`}>
              <CalendarDays className="size-4 text-secondary-foreground" strokeWidth={1.6} aria-hidden="true" />
              캘린더에서 보기
            </Link>
          </DropdownMenu.Item>
        </DropdownMenu.Content>
      </DropdownMenu.Portal>
    </DropdownMenu.Root>
  ), [editing, onOverview, studentId]);

  const titleSlot = useMemo(
    () => (switcher ? <StudentSwitcherSheet studentId={studentId} {...switcher} /> : undefined),
    [studentId, switcher],
  );

  return (
    <MobileTopBar
      title={switcher?.name ?? "학생"}
      back={{ href: "/dashboard/admin?section=students", label: "학생 목록으로" }}
      actions={actions}
      titleSlot={titleSlot}
    />
  );
}
