"use client";

/**
 * "+ 만들기" 하나(캔버스 Simplify1216 ⑤). 넓은 화면은 사이드바 맨 위 버튼, 좁은 화면은 위쪽 막대 +가 같은 목록을 연다.
 * 목록은 Radix 메뉴(방향키·Esc·화면 읽기), 대상 고르기와 작성은 Radix 대화상자다. 메뉴나 창을 닫으면 초점은 연 버튼으로 돌아온다.
 * 작성기는 이미 있는 것을 쓴다: 노트·질문·글쓰기·자유 제출·수강생 추가는 그 화면으로, 디깅 트랙·일정·레슨 예약은 지금 화면 위
 * 대화상자로(AddTrackDialog·EventFormDialog·LessonScheduleDialog), Stann의 수업 노트·과제 내기는 같은 창에서 학생·그룹을 고른다.
 */
import { useCommunityMember } from "@/components/app-shell/CommunityMember";
import { useCallback, useRef, useState, type ReactNode } from "react";
import Link from "@/components/ui/app-link";
import { usePathname } from "next/navigation";
import * as DropdownMenu from "@radix-ui/react-dropdown-menu";
import { Plus } from "lucide-react";
import { useProgressRouter } from "@/components/app-shell/NavigationProgress";
import { navigateWithinPage } from "@/components/app-shell/navigation";
import { RailTooltip } from "./RailTooltip";
import { Button, buttonClassName } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { SkeletonRows, SkeletonText } from "@/components/ui/skeleton";
import { AddTrackDialog } from "@/components/digging/AddTrackDialog";
import { EventFormDialog } from "@/components/calendar/EventFormDialog";
import { LessonScheduleDialog } from "@/components/calendar/LessonScheduleDialog";
import type { QuickCreateGroupChoice, QuickCreateStudentChoice } from "@/components/calendar/CalendarQuickCreate";
import type { DiggingColumnType } from "@/db/schema";
import { getOrSeedColumns } from "@/lib/actions/digging";
import { blockBusyNavigation } from "@/lib/hooks/useBusyNavigationGuard";
import { requestFreeSubmissionFocus } from "@/lib/free-submission-focus";
import { getCreateMenuTargets } from "@/lib/actions/createMenu";
import type { CreateMenuTargets } from "@/lib/admin-create-targets";
import {
  CREATE_MENU_ITEMS,
  createItemHref,
  createMenuReturnTo,
  createTargetHref,
  resolveCreatePresetStudentId,
  type CreateItemId,
  type CreateMenuRole,
} from "@/lib/create-menu";
import { announceDiggingTrackCreated } from "@/lib/digging-track-events";
import { nextFullHour, toKstDateTimeInputValue } from "@/lib/date-input";

type DiggingColumn = { id: string; name: string; columnType: DiggingColumnType; options: string | null | undefined };
type OpenDialog = "digging" | "event" | "lesson" | "lesson-note" | "assignment" | null;
type Loaded<T> = { status: "idle" | "loading" } | { status: "ready"; value: T } | { status: "failed" };

export type CreateMenuVariant = "sidebar" | "topbar";

/** 구역을 주소로만 바꾸는 학생 포탈 화면(PortalShell). */
const STUDENT_PORTAL_PATH = "/dashboard/student";

/** 사이드바 버튼: 캔버스의 36px 선 버튼, 터치 기기는 44px. */
const SIDEBAR_TRIGGER_CLASS = buttonClassName({ variant: "outline", className: "h-9 w-full shrink-0 font-medium" });
/** 레일(64px) 만들기 버튼: 44×44 정사각 누름 영역. */
const RAIL_TRIGGER_CLASS = buttonClassName({ variant: "outline", className: "size-11 shrink-0 p-0" });
/** 위쪽 막대 +: 44px 정사각. */
export const TOPBAR_CREATE_CLASS =
  "flex size-11 shrink-0 items-center justify-center rounded-touch text-foreground hover:bg-plate-key focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring data-[state=open]:bg-muted";
const MENU_ITEM_CLASS =
  "flex min-h-11 cursor-default select-none items-center gap-2.5 rounded-md px-2.5 py-1.5 outline-none data-[highlighted]:bg-plate-hi";
const TARGET_ROW_CLASS =
  "flex min-h-11 w-full items-center justify-between gap-3 rounded-md px-2.5 text-left text-ui text-foreground hover:bg-plate-key focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring";

/** 계정 확인을 기다리는 동안 같은 자리를 지키는 모양(누를 수 없다). */
export function CreateMenuPlaceholder({ variant, collapsed = false }: { variant: CreateMenuVariant; collapsed?: boolean }) {
  if (variant === "sidebar" && collapsed) {
    return (
      <span aria-hidden="true" data-create-menu-placeholder="rail" className={RAIL_TRIGGER_CLASS}>
        <Plus className="size-[18px]" strokeWidth={1.8} />
      </span>
    );
  }
  return variant === "sidebar" ? (
    <span aria-hidden="true" data-create-menu-placeholder="" className={SIDEBAR_TRIGGER_CLASS}>
      <Plus className="size-3.5" strokeWidth={1.8} />만들기
    </span>
  ) : (
    <span aria-hidden="true" data-create-menu-placeholder="topbar" className={TOPBAR_CREATE_CLASS}><Plus className="size-5" strokeWidth={1.6} /></span>
  );
}

export function CreateMenu({
  role,
  ownerId,
  displayName,
  variant,
  collapsed = false,
}: {
  role: CreateMenuRole;
  /** 학생 본인 id(디깅 트랙·일정의 주인). */
  ownerId: string;
  /** 학생 본인 표시 이름(일정 항목의 스페이스 이름). */
  displayName: string;
  variant: CreateMenuVariant;
  /** true면 64px 아이콘 레일에 맞춰 44×44 + 버튼으로 보인다. */
  collapsed?: boolean;
}) {
  const member = useCommunityMember();
  const router = useProgressRouter();
  const pathname = usePathname();
  const presetStudentId = role === "admin" ? resolveCreatePresetStudentId(pathname) : null;
  const triggerRef = useRef<HTMLButtonElement>(null);
  const pendingSelection = useRef<CreateItemId | null>(null);
  const [menuOpen, setMenuOpen] = useState(false);
  const [dialog, setDialog] = useState<OpenDialog>(null);
  const [dialogKey, setDialogKey] = useState(0);
  const [eventStart, setEventStart] = useState<string | undefined>(undefined);
  const [targets, setTargets] = useState<Loaded<CreateMenuTargets>>({ status: "idle" });
  const [columns, setColumns] = useState<Loaded<DiggingColumn[]>>({ status: "idle" });
  const targetsRequest = useRef<Promise<void> | null>(null);
  const columnsRequest = useRef<Promise<void> | null>(null);

  const loadTargets = useCallback(() => {
    if (role !== "admin") return Promise.resolve();
    // 메뉴를 열 때마다 새로 읽는다(오늘 레슨·학생이 바뀔 수 있다). 읽는 동안에는 이전 목록을 그대로 둔다.
    targetsRequest.current ??= getCreateMenuTargets()
      .then((value) => setTargets({ status: "ready", value }))
      .catch(() => setTargets((previous) => (previous.status === "ready" ? previous : { status: "failed" })))
      .finally(() => { targetsRequest.current = null; });
    setTargets((previous) => (previous.status === "ready" ? previous : { status: "loading" }));
    return targetsRequest.current;
  }, [role]);

  const loadColumns = useCallback(() => {
    if (role !== "student") return Promise.resolve();
    columnsRequest.current ??= getOrSeedColumns(ownerId)
      .then((rows) => setColumns({
        status: "ready",
        value: rows.map((row) => ({ id: row.id, name: row.name, columnType: row.columnType as DiggingColumnType, options: row.options, isDefault: row.isDefault })),
      }))
      .catch(() => setColumns({ status: "failed" }))
      .finally(() => { columnsRequest.current = null; });
    setColumns({ status: "loading" });
    return columnsRequest.current;
  }, [ownerId, role]);

  const changeMenuOpen = (open: boolean) => {
    setMenuOpen(open);
    // 메뉴를 열면 고를 때 필요한 것을 미리 읽어 둔다(Stann: 대상, 학생: 디깅 컬럼).
    if (!open) return;
    if (role === "admin") void loadTargets();
    else if (!member && columns.status !== "ready") void loadColumns();
  };

  const openDialog = (next: Exclude<OpenDialog, null>) => {
    setDialogKey((key) => key + 1);
    setDialog(next);
  };

  const navigate = (href: string) => {
    // 학생 포탈 한 화면 안(홈 → 과제 보기)은 주소만 바꾸고 화면이 주소를 다시 읽는다. 그 밖(학생 상세의 다른 탭처럼 서버가
    // 그리는 화면 포함)은 앱 안 이동으로 연다. 어느 쪽도 문서를 다시 받지 않는다.
    if (new URL(href, window.location.href).pathname === STUDENT_PORTAL_PATH && navigateWithinPage(href)) return;
    router.push(href);
  };

  const run = (id: CreateItemId) => {
    const returnTo = createMenuReturnTo(window.location.pathname, window.location.search);
    const href = createItemHref(role, id, returnTo);
    if (href) {
      if (blockBusyNavigation()) return;
      if (id === "free") requestFreeSubmissionFocus();
      navigate(href);
      return;
    }
    switch (id) {
      case "digging":
        openDialog("digging");
        void loadColumns();
        return;
      case "event":
        setEventStart(toKstDateTimeInputValue(nextFullHour()));
        openDialog("event");
        return;
      case "lesson":
        openDialog("lesson");
        void loadTargets();
        return;
      case "lesson-note":
      case "assignment": {
        // 학생 화면 안에서 열었으면 대상을 고르지 않고 그 학생의 작성 화면으로 간다.
        const preset = presetStudentId ? createTargetHref(id, { kind: "student", id: presetStudentId }, returnTo) : null;
        if (preset) {
          navigate(preset);
          return;
        }
        openDialog(id);
        void loadTargets();
        return;
      }
    }
  };

  const closeDialog = (open: boolean) => {
    if (open) return;
    setDialog(null);
    // 불러오는 창이 실제 작성 창으로 바뀌면 작성 창이 기억한 "돌아갈 곳"이 사라진 불러오는 창이라, 닫은 뒤 초점이
    // 문서 밖으로 빠진다. 그때만 + 만들기로 돌려놓는다(창이 제자리로 돌려놓은 초점은 건드리지 않는다).
    requestAnimationFrame(() => {
      const active = document.activeElement;
      if (!active || active === document.body) triggerRef.current?.focus();
    });
  };

  const refreshAfterCreate = () => router.refresh();

  const isRail = variant === "sidebar" && collapsed;
  const trigger = isRail ? (
    <Button ref={triggerRef} type="button" variant="outline" aria-label="만들기" className={RAIL_TRIGGER_CLASS} data-create-menu-trigger="">
      <Plus className="size-[18px]" strokeWidth={1.8} aria-hidden="true" />
    </Button>
  ) : variant === "sidebar" ? (
    <Button ref={triggerRef} type="button" variant="outline" className={SIDEBAR_TRIGGER_CLASS} data-create-menu-trigger="">
      <Plus className="size-3.5" strokeWidth={1.8} aria-hidden="true" />만들기
    </Button>
  ) : (
    <button ref={triggerRef} type="button" aria-label="만들기" className={TOPBAR_CREATE_CLASS} data-create-menu-trigger="">
      <Plus className="size-5" strokeWidth={1.6} aria-hidden="true" />
    </button>
  );

  const targetData = targets.status === "ready" ? targets.value : null;
  const presetStudent = presetStudentId ? targetData?.students.find((student) => student.id === presetStudentId) ?? null : null;
  const studentChoices: QuickCreateStudentChoice[] = targetData?.students.map((student) => ({ id: student.id, label: student.label })) ?? [];
  const groupChoices: QuickCreateGroupChoice[] = targetData?.groups.map((group) => ({
    id: group.id,
    label: group.label,
    members: group.memberIds.map((id) => ({ id, label: targetData.students.find((student) => student.id === id)?.label ?? "학생" })),
  })) ?? [];

  return (
    <>
      <DropdownMenu.Root open={menuOpen} onOpenChange={changeMenuOpen}>
        <RailTooltip enabled={isRail} suppressed={menuOpen} label="만들기" className={variant === "sidebar" && !isRail ? "w-full" : undefined}>
          <DropdownMenu.Trigger asChild>{trigger}</DropdownMenu.Trigger>
        </RailTooltip>
        <DropdownMenu.Portal>
          <DropdownMenu.Content
            side={isRail ? "right" : undefined}
            align={variant === "sidebar" ? "start" : "end"}
            sideOffset={isRail ? 8 : 6}
            collisionPadding={12}
            aria-label="만들기"
            onCloseAutoFocus={(event) => {
              const id = pendingSelection.current;
              pendingSelection.current = null;
              if (!id) return;
              // 메뉴의 초점 범위를 끝낸 뒤 다음 창을 연다. 창은 열 때 초점이 있던 이 버튼으로 초점을 돌려준다.
              event.preventDefault();
              triggerRef.current?.focus({ preventScroll: true });
              run(id);
            }}
            className="portal-menu z-50 w-64 max-h-[var(--radix-dropdown-menu-content-available-height)] overflow-y-auto bg-surface-elevated p-1 shadow-floating"
          >
            {CREATE_MENU_ITEMS[role].filter((item) => !member || item.id === "post").map((item) => (
              <DropdownMenu.Item
                key={item.id}
                data-create-item={item.id}
                onSelect={() => {
                  pendingSelection.current = item.id;
                }}
                className={MENU_ITEM_CLASS}
              >
                <span className="flex min-w-0 flex-1 flex-col">
                  <span className="text-ui text-foreground">{member ? "새 게시물" : item.label}</span>
                  <span className="text-xs text-muted-foreground">{item.description}</span>
                </span>
              </DropdownMenu.Item>
            ))}
          </DropdownMenu.Content>
        </DropdownMenu.Portal>
      </DropdownMenu.Root>

      {role === "student" && dialog === "digging" ? (
        columns.status === "ready" ? (
          <AddTrackDialog
            key={dialogKey}
            open
            onOpenChange={closeDialog}
            columns={columns.value}
            studentId={ownerId}
            spaceLabel={displayName}
            onTrackCreated={(track) => announceDiggingTrackCreated(track)}
            onSuccess={refreshAfterCreate}
          />
        ) : (
          <LoadingDialog
            title="트랙 추가"
            failed={columns.status === "failed"}
            onRetry={() => void loadColumns()}
            onOpenChange={closeDialog}
          />
        )
      ) : null}

      {role === "student" && dialog === "event" ? (
        <EventFormDialog
          key={dialogKey}
          open
          onOpenChange={closeDialog}
          defaultStart={eventStart}
          studentId={ownerId}
          spaceLabel={displayName}
          onSuccess={refreshAfterCreate}
        />
      ) : null}

      {role === "admin" && dialog === "lesson" ? (
        targetData && (!presetStudentId || presetStudent) ? (
          <LessonScheduleDialog
            key={dialogKey}
            open
            onOpenChange={closeDialog}
            // 학생 화면 안이면 그 학생으로 정해 둔다. 아니면 창 안에서 학생·그룹을 고른다(오늘 레슨이 있는 학생이 위).
            studentId={presetStudent?.id ?? ""}
            spaceLabel={presetStudent?.label ?? "학생"}
            defaultStart={toKstDateTimeInputValue(nextFullHour())}
            studentChoices={presetStudent ? undefined : studentChoices}
            groupChoices={groupChoices}
            onSuccess={refreshAfterCreate}
          />
        ) : (
          <LoadingDialog
            title="레슨 예약"
            failed={targets.status === "failed" || Boolean(targetData && presetStudentId && !presetStudent)}
            onRetry={() => void loadTargets()}
            onOpenChange={closeDialog}
          />
        )
      ) : null}

      {role === "admin" && (dialog === "lesson-note" || dialog === "assignment") ? (
        <TargetDialog
          key={dialogKey}
          item={dialog}
          targets={targets}
          onRetry={() => void loadTargets()}
          onOpenChange={closeDialog}
          hrefOf={(target) => createTargetHref(dialog, target, createMenuReturnTo(window.location.pathname, window.location.search))}
          onChoose={(href) => {
            setDialog(null);
            navigate(href);
          }}
        />
      ) : null}
    </>
  );
}

function LoadingDialog({ title, failed, onRetry, onOpenChange }: {
  title: string;
  failed: boolean;
  onRetry: () => void;
  onOpenChange: (open: boolean) => void;
}) {
  return (
    <Dialog open onOpenChange={onOpenChange}>
      <DialogContent aria-busy={!failed}>
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription>{failed ? "필요한 정보를 불러오지 못했습니다." : "불러오는 중입니다."}</DialogDescription>
        </DialogHeader>
        {failed ? (
          <Button type="button" variant="outline" onClick={onRetry} className="max-md:h-11">다시 시도</Button>
        ) : (
          <SkeletonText className="w-40" />
        )}
      </DialogContent>
    </Dialog>
  );
}

type TargetChoice = Parameters<typeof createTargetHref>[1];

/**
 * 수업 노트·과제 내기의 대상 고르기(같은 창). 그룹 노트는 함께 보는 노트 하나, 그룹 과제는 학생마다 따로 받는 과제라
 * 그룹 칸 제목에서 구분해 보여 준다. 오늘 레슨이 있는 학생·그룹이 맨 위다.
 */
function TargetDialog({ item, targets, onRetry, onOpenChange, hrefOf, onChoose }: {
  item: "lesson-note" | "assignment";
  targets: Loaded<CreateMenuTargets>;
  onRetry: () => void;
  onOpenChange: (open: boolean) => void;
  hrefOf: (target: TargetChoice) => string | null;
  onChoose: (href: string) => void;
}) {
  const note = item === "lesson-note";
  const data = targets.status === "ready" ? targets.value : null;
  const row = (key: string, label: string, meta: string, target: TargetChoice, aria: string) => {
    const href = hrefOf(target);
    if (!href) return null;
    return (
      <li key={key}>
        <Link
          href={href}
          data-progress-skip=""
          aria-label={aria}
          className={TARGET_ROW_CLASS}
          onClick={(event) => {
            if (event.defaultPrevented || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
            event.preventDefault();
            onChoose(href);
          }}
        >
          <span className="min-w-0 truncate font-medium">{label}</span>
          <span className="shrink-0 truncate text-xs text-muted-foreground">{meta}</span>
        </Link>
      </li>
    );
  };
  return (
    <Dialog open onOpenChange={onOpenChange}>
      <DialogContent aria-busy={targets.status === "loading" || targets.status === "idle"}>
        <DialogHeader>
          <DialogTitle>{note ? "누구의 수업 노트를 쓸까요?" : "누구에게 과제를 낼까요?"}</DialogTitle>
          <DialogDescription>{note ? "오늘 레슨이 있는 학생이 위에 있어요." : "학생마다 따로 받고 각자 제출해요."}</DialogDescription>
        </DialogHeader>
        {targets.status === "failed" && !data ? (
          <div className="flex flex-col gap-3">
            <p className="text-ui text-muted-foreground">학생 목록을 불러오지 못했습니다.</p>
            <Button type="button" variant="outline" onClick={onRetry} className="w-fit max-md:h-11">다시 시도</Button>
          </div>
        ) : !data ? (
          <ul aria-label="불러오는 중"><SkeletonRows className={TARGET_ROW_CLASS} /></ul>
        ) : data.students.length === 0 ? (
          <p className="text-ui text-muted-foreground">수강 중인 학생이 없습니다. 먼저 수강생을 추가해 주세요.</p>
        ) : (
          <div className="flex flex-col gap-4">
            {data.groups.length > 0 ? (
              <TargetSection title={note ? "그룹 노트" : "그룹 과제"} hint={note ? "함께 보는 노트 하나" : "학생마다 따로 받음"}>
                {data.groups.map((group) => row(
                  `group-${group.id}`,
                  group.label,
                  group.meta,
                  { kind: "group", memberIds: group.memberIds },
                  `${group.label} ${note ? "그룹 노트" : "그룹 과제"}${group.todayAt !== null ? `, ${group.meta.split(" · ")[0]}` : ""}`,
                ))}
              </TargetSection>
            ) : null}
            <TargetSection title="학생">
              {data.students.map((student) => row(
                `student-${student.id}`,
                student.label,
                student.meta,
                { kind: "student", id: student.id },
                `${student.label}, ${student.meta}`,
              ))}
            </TargetSection>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}

function TargetSection({ title, hint, children }: { title: string; hint?: string; children: ReactNode }) {
  return (
    <section className="flex flex-col gap-1">
      <h3 className="flex items-baseline gap-2 px-2.5 label-ko text-secondary-foreground">
        {title}
        {hint ? <span className="font-normal text-muted-foreground">{hint}</span> : null}
      </h3>
      <ul className="flex flex-col">{children}</ul>
    </section>
  );
}
