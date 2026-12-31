/**
 * @file src/components/admin/OverviewTab.tsx
 * @description 학생 상세 — 개요 탭(AdminStudentDetail·MobileAdminStudentDetail 보드).
 * 넓은 화면은 왼쪽 레슨 일정·학생 메모·커리큘럼, 오른쪽 계정·캘린더·가이드 열람(IA-04). 좁은 화면도 같은 순서라
 * 수업 중 자주 쓰는 학생 메모가 레슨 일정 바로 아래에 온다.
 * 커리큘럼은 src/lib/curriculum-visibility.ts 스위치가 켜졌을 때만 그린다.
 * 데이터는 RSC 부모(page.tsx)에서 props로 전달받음.
 */
"use client";

import { AccountColumn, AddLessonButton, HEADER_LINK_TARGET_CLASS, LESSON_DATE, LESSON_LINE, LessonColumn, LessonNoteLink, OverviewColumns } from "./StudentTabLayout";
import { RowIconAction } from "./RowActions";
import { ACCOUNT_PLACEMENT, AccountNotice, ARCHIVE_PLACEMENT, StudentAccountSection } from "./StudentAccountLayout";

import { useActionState, useEffect, useId, useRef, useState, useTransition, type ReactNode } from "react";
import Link from "@/components/ui/app-link";
import { useTabSearchParams } from "@/components/app-shell/tabs/tab-location";
import { Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  createModule,
  deleteModule,
  updateModule,
  type CreateModuleState,
} from "@/lib/actions/curriculum";
import {
  createLesson,
  deleteLesson,
  getLessonDeletion,
  type LessonDeletion,
  type CreateLessonState,
} from "@/lib/actions/lessons";
import { StudentCalendarSection } from "@/components/admin/calendar-sync/StudentCalendarSection";
import type { CalendarSyncTargetState } from "@/lib/actions/calendarSync";
import { GuidePracticeSummary } from "./GuidePracticeSummary";
import type { GuidePractice } from "@/lib/guide-practice";
import { StudentSettingSection } from "./StudentSettingSection";
import { GuideAccessControl } from "@/components/admin/GuideAccessControl";
import { StudentInviteControl } from "@/components/admin/StudentInviteControl";
import { StudentPasswordResetControl } from "@/components/admin/StudentPasswordResetControl";
import { MemberTransitionControl } from "./MemberTransitionControl";
import { StudentArchiveControl, type StudentArchiveUpcomingLessons } from "@/components/admin/StudentArchiveControl";
import { StudentDeleteControl } from "@/components/admin/StudentDeleteControl";
import type { StudentDeletionState } from "@/lib/student-deletion";
import { ConfirmPanel, useConfirmAction } from "@/components/ui/confirm-action";
import { GroupLessonBadge } from "@/components/calendar/GroupLessonBadge";
import { LESSON_WITH_GROUP_FIELD } from "@/lib/lesson-group-rules";
import type { StudentGuideAccessView } from "@/lib/actions/guideAccess";
import { formatKst } from "@/lib/kst-format";
import { isCurriculumVisible } from "@/lib/curriculum-visibility";
import { cn } from "@/lib/utils";
import { formatKstDot } from "@/lib/kst-format";
import { buildAdminStudentDetailHref } from "@/lib/student-space-routes";
import { buildGroupLessonNoteLink, buildLessonNoteLink } from "@/lib/lesson-note-links";
import { LayoutLink } from "@/components/ui/layout-link";
import { ExternalCalendarSyncKey, ExternalCalendarSyncResult, type ExternalCalendarSyncOutcome } from "@/components/admin-portal/ExternalCalendarSyncKey";
import {
  LEDGER_ADD_ROW_CLASS,
  LEDGER_HEADER_LINK_CLASS,
  LedgerEmptyRow,
  LedgerSection,
  LedgerSectionHeader,
} from "@/components/student-portal/today/HomeSection";

// ─── 타입 ──────────────────────────────────────────
interface Module {
  id: string;
  weekNum: number | null;
  title: string;
  isCompleted: boolean | null;
}

interface Lesson {
  id: string;
  scheduledAt: Date | null;
}

/** 학생에게 연결된 바깥 캘린더의 일정. 레슨으로 세지만 여기서 지우지 않는다. */
interface ConnectedLesson {
  id: string;
  title: string;
  scheduledAt: Date;
  sourceLabel: string;
}

interface OverviewTabProps {
  /** 이 학생의 그룹레슨 그룹. 있으면 모듈 추가에 "함께 추가"가 나온다. */
  lessonGroup?: OverviewLessonGroup | null;
  studentId: string;
  modules: Module[];
  lessons: Lesson[];
  /** 연결된 바깥 캘린더의 앞으로 일정(읽기 전용). */
  connectedLessons?: ConnectedLesson[];
  /** 학생 공개 iCal 구독 일정. 서버가 기다리지 않고 넘기며, 도착하면 레슨 일정에 합친다. */
  subscribedLessons?: Promise<ConnectedLesson[]>;
  readSubscribedLessons?: () => Promise<ConnectedLesson[]>;
  /** 현재 레슨 캘린더 구독 URL의 마지막 발급 시각. */
  calendarFeedIssuedAt?: Date | null;
  /** 이 학생의 캘린더 동기화 매핑·레슨 캘린더 가져오기 상태(캘린더 구역). 없으면 읽는 중으로 그린다. */
  calendarSync?: CalendarSyncTargetState | null;
  /** 레슨 일정 바로 아래 둘 학생 메모·날짜별 메모(서버가 그린다). */
  memos?: ReactNode;
  /** 학생 계정 상태. 가입 대기면 만료 시각과 서버가 판단한 만료 여부를 함께 받는다. */
  account?:
    | { kind: "active" | "temporary" }
    | { kind: "invite"; expiresAt: Date; expired: boolean };
  /** 이 학생의 가이드 열람 설정과 가이드 페이지 목록. 없으면 "가이드" 구획을 그리지 않는다. */
  guideAccess?: StudentGuideAccessView;
  guidePractice?: GuidePractice | null;
  /** 확인 문구에 쓰는 학생 이름(없으면 이메일). 있으면 계정 구역 맨 아래에 '수강 종료'를 둔다. */
  studentName?: string;
  /** 가입 전 학생의 삭제 상태(StudentArchive 5번). 없으면 가입한 학생처럼 수강 종료만 둔다. */
  deletion?: StudentDeletionState;
  /** 지난 레슨·다음 레슨을 가르는 서버 기준 시각. 없으면 화면을 연 시각을 쓴다. */
  referenceTime?: Date;
  /** 커리큘럼 구역을 그릴지. 기본값은 숨김 스위치를 따른다. */
  showCurriculum?: boolean;
  /**
   * "학생:KST 날짜" → 그 날짜 개인 노트 id, "group:그룹:KST 날짜" → 그 날 그룹 노트 id. 레슨 행의 수업 노트 링크가 있으면 열고
   * 없으면 새 노트로 간다. 그룹레슨 줄은 그룹 노트만 본다(캔버스 UxReview1120Policies ⑪).
   */
  lessonNoteIds?: Readonly<Record<string, string>>;
}

const FIELD_LABEL_CLASS = "text-xs font-medium text-secondary-foreground";

/** 추가 form을 연 버튼으로 초점을 돌려준다(form이 닫힌 뒤 버튼이 다시 그려진다). */
function focusAfterClose(id: string) {
  requestAnimationFrame(() => {
    const target = document.getElementById(id);
    if (!target?.closest("[hidden], [inert]")) target?.focus();
  });
}

// ─── 커리큘럼 추가 폼 ──────────────────────────────

// form action은 결과와 무관하게 uncontrolled 입력을 비우므로, 실패 시 입력을 지키려고 값을 제어하고 성공 때만 비운다.
/**
 * 학생 상세 개요의 그룹레슨 그룹: 이름과 함께하는 학생, 그리고 이 학생 레슨 중 멤버 모두 같은 시각인 레슨의 시작(epoch ms).
 */
export type OverviewLessonGroup = {
  /** 그룹레슨 줄의 그룹 노트 열쇠에 쓴다. */
  id: string;
  name: string;
  partners: { id: string; name: string }[];
  sharedLessonStarts?: readonly number[];
};

function AddModuleForm({
  studentId,
  nextWeek,
  lessonGroup,
  onClose,
}: {
  studentId: string;
  nextWeek: number;
  lessonGroup: OverviewLessonGroup | null;
  onClose: () => void;
}) {
  const fieldsId = useId();
  const [weekNum, setWeekNum] = useState(String(nextWeek));
  // 그룹 멤버에게도 함께 추가(캔버스 GroupLesson ③, 기본 켬). 낸 뒤로는 학생별 모듈이다.
  const [alsoGroup, setAlsoGroup] = useState(true);
  const partners = lessonGroup?.partners ?? [];
  const [title, setTitle] = useState("");
  const titleRef = useRef<HTMLInputElement>(null);
  const [state, action, isPending] = useActionState<CreateModuleState, FormData>(
    async (previous, data) => {
      try {
        const result = await createModule(studentId, previous, data);
        if (result.success) {
          setTitle("");
          setWeekNum(String(Number(data.get("weekNum")) + 1));
        }
        return result;
      } catch {
        return { error: "모듈을 추가하지 못했습니다. 다시 시도해 주세요." };
      }
    },
    {},
  );

  useEffect(() => {
    titleRef.current?.focus();
  }, []);

  return (
    <form
      action={action}
      aria-label="모듈 추가"
      aria-busy={isPending}
      className="flex flex-wrap items-end gap-2 bg-row px-3.5 py-3"
      onKeyDown={(event) => {
        if (event.key === "Escape" && !isPending) onClose();
      }}
    >
      <div className="flex flex-col gap-1">
        <label htmlFor={`${fieldsId}-module-week`} className={FIELD_LABEL_CLASS}>주차</label>
        <Input id={`${fieldsId}-module-week`} name="weekNum" type="number" min={1} max={520} step={1} placeholder="예: 1" className="w-24 font-mono" required value={weekNum} onChange={(event) => setWeekNum(event.target.value)} disabled={isPending} />
      </div>
      <div className="flex min-w-52 flex-1 flex-col gap-1">
        <label htmlFor={`${fieldsId}-module-title`} className={FIELD_LABEL_CLASS}>모듈 제목</label>
        <Input ref={titleRef} id={`${fieldsId}-module-title`} name="title" type="text" maxLength={120} placeholder="예: BPM 매칭 연습" required value={title} onChange={(event) => setTitle(event.target.value)} disabled={isPending} />
      </div>
      {lessonGroup && partners.length > 0 ? (
        <label htmlFor={`${fieldsId}-module-also-group`} className="flex min-h-11 w-full items-center gap-2 text-ui text-secondary-foreground md:min-h-7">
          <input
            id={`${fieldsId}-module-also-group`}
            type="checkbox"
            checked={alsoGroup}
            onChange={(event) => setAlsoGroup(event.target.checked)}
            disabled={isPending}
            className="size-4 shrink-0 accent-[var(--color-foreground)]"
          />
          {lessonGroup.name} {partners.map((partner) => partner.name).join(", ")}에게도 추가
        </label>
      ) : null}
      {alsoGroup ? partners.map((partner) => <input key={partner.id} type="hidden" name="alsoStudentId" value={partner.id} />) : null}
      <div className="flex gap-2">
        <Button type="button" variant="outline" className="h-11 rounded-touch md:h-9 md:rounded-md" onClick={onClose} disabled={isPending}>닫기</Button>
        <Button type="submit" className="h-11 rounded-touch md:h-9 md:rounded-md" disabled={isPending}>
          {isPending ? "추가 중..." : "추가"}
        </Button>
      </div>
      {state.error && (
        <p className="w-full text-xs text-destructive" role="alert">{state.error}</p>
      )}
    </form>
  );
}

// ─── 커리큘럼 수정 폼 ──────────────────────────────

/** 모듈 행 안에서 주차·제목을 고친다. 실패하면 입력을 유지하고 행 안에서 이유를 알린다. */
function EditModuleForm({
  studentId,
  curriculumModule,
  onClose,
}: {
  studentId: string;
  curriculumModule: Module;
  onClose: () => void;
}) {
  const [weekNum, setWeekNum] = useState(String(curriculumModule.weekNum ?? 1));
  const [title, setTitle] = useState(curriculumModule.title);
  const titleRef = useRef<HTMLInputElement>(null);
  const fieldId = `module-edit-${curriculumModule.id}`;
  const [state, action, isPending] = useActionState<CreateModuleState, FormData>(
    async (previous, data) => {
      try {
        const result = await updateModule(curriculumModule.id, studentId, previous, data);
        if (result.success) onClose();
        return result;
      } catch {
        return { error: "모듈을 수정하지 못했습니다. 다시 시도해 주세요." };
      }
    },
    {},
  );

  useEffect(() => {
    titleRef.current?.focus();
  }, []);

  return (
    <form
      action={action}
      aria-label={`${curriculumModule.title} 모듈 수정`}
      aria-busy={isPending}
      className="flex flex-wrap items-end gap-2"
      onKeyDown={(event) => {
        if (event.key === "Escape" && !isPending) onClose();
      }}
    >
      <div className="flex flex-col gap-1">
        <label htmlFor={`${fieldId}-week`} className={FIELD_LABEL_CLASS}>주차</label>
        <Input id={`${fieldId}-week`} name="weekNum" type="number" min={1} max={520} step={1} className="w-24 font-mono" required value={weekNum} onChange={(event) => setWeekNum(event.target.value)} disabled={isPending} />
      </div>
      <div className="flex min-w-52 flex-1 flex-col gap-1">
        <label htmlFor={`${fieldId}-title`} className={FIELD_LABEL_CLASS}>모듈 제목</label>
        <Input ref={titleRef} id={`${fieldId}-title`} name="title" type="text" maxLength={120} required value={title} onChange={(event) => setTitle(event.target.value)} disabled={isPending} />
      </div>
      <div className="flex gap-2">
        <Button type="button" variant="outline" className="h-11 rounded-touch md:h-9 md:rounded-md" onClick={onClose} disabled={isPending}>취소</Button>
        <Button type="submit" className="h-11 rounded-touch md:h-9 md:rounded-md" disabled={isPending}>{isPending ? "저장 중..." : "저장"}</Button>
      </div>
      {state.error ? <p className="w-full text-xs text-destructive" role="alert">{state.error}</p> : null}
    </form>
  );
}

// ─── 레슨 예약 폼 ──────────────────────────────────

function AddLessonForm({
  studentId,
  lessonGroup,
  onClose,
}: {
  studentId: string;
  lessonGroup: OverviewLessonGroup | null;
  onClose: () => void;
}) {
  const fieldsId = useId();
  const [scheduledAt, setScheduledAt] = useState("");
  // 그룹 멤버에게도 같은 시각 레슨(캔버스 UxReview1120Lessons ⑥, 기본 끔). 그룹은 서버가 이 학생의 소속으로 정한다.
  const [withGroup, setWithGroup] = useState(false);
  const partners = lessonGroup?.partners ?? [];
  const inputRef = useRef<HTMLInputElement>(null);
  const [state, action, isPending] = useActionState<CreateLessonState, FormData>(
    async (previous, data) => {
      try {
        const result = await createLesson(studentId, previous, data);
        if (result.success) {
          setScheduledAt("");
          setWithGroup(false);
        }
        return result;
      } catch {
        return { error: "레슨을 예약하지 못했습니다. 다시 시도해 주세요." };
      }
    },
    {},
  );

  useEffect(() => {
    inputRef.current?.focus();
  }, []);

  return (
    <form
      action={action}
      aria-label="레슨 예약"
      aria-busy={isPending}
      className="flex flex-wrap items-end gap-2 bg-row px-3.5 py-3"
      onKeyDown={(event) => {
        if (event.key === "Escape" && !isPending) onClose();
      }}
    >
      <div className="flex min-w-52 flex-1 flex-col gap-1">
        <label htmlFor={`${fieldsId}-lesson-scheduled-at`} className={FIELD_LABEL_CLASS}>레슨 날짜와 시간</label>
        <Input ref={inputRef} id={`${fieldsId}-lesson-scheduled-at`} name="scheduledAt" type="datetime-local" className="font-mono" required value={scheduledAt} onChange={(event) => setScheduledAt(event.target.value)} disabled={isPending} />
      </div>
      <div className="flex gap-2">
        <Button type="button" variant="outline" className="h-11 rounded-touch md:h-9 md:rounded-md" onClick={onClose} disabled={isPending}>닫기</Button>
        <Button type="submit" className="h-11 rounded-touch md:h-9 md:rounded-md" disabled={isPending}>
          {isPending ? "예약 중..." : "예약"}
        </Button>
      </div>
      {lessonGroup && partners.length > 0 ? (
        <label htmlFor={`${fieldsId}-lesson-with-group`} className="flex min-h-11 w-full items-center gap-2 text-ui text-secondary-foreground md:min-h-7">
          <input
            id={`${fieldsId}-lesson-with-group`}
            type="checkbox"
            name={LESSON_WITH_GROUP_FIELD}
            value="1"
            checked={withGroup}
            onChange={(event) => setWithGroup(event.target.checked)}
            disabled={isPending}
            className="size-4 shrink-0 accent-[var(--color-foreground)]"
          />
          {lessonGroup.name} {partners.map((partner) => partner.name).join(", ")}에게도 같은 시각 레슨 추가
        </label>
      ) : null}
      {state.error && (
        <p className="w-full text-xs text-destructive" role="alert">{state.error}</p>
      )}
    </form>
  );
}

// ─── 메인 컴포넌트 ────────────────────────────────

/**
 * 앞으로의 레슨은 가까운 순서, 지난 레슨은 그 뒤에 최근 순서로 둔다(보드의 다음 → 이후 → 지난).
 * 연결된 캘린더 일정은 앞으로의 레슨에 섞고 제목·출처를 함께 적는다(지울 수 없다).
 */
const NO_CONNECTED_LESSONS: ConnectedLesson[] = [];
/** 지난 레슨을 처음에 보이는 줄 수. 나머지는 펼쳐 본다(학생 메모가 첫 화면에 남게). */
const PAST_LESSON_PREVIEW_COUNT = 3;

function orderLessons(lessons: Lesson[], connected: ConnectedLesson[], now: number) {
  const dated = [
    ...lessons
      .filter((lesson): lesson is Lesson & { scheduledAt: Date } => lesson.scheduledAt !== null)
      .map((lesson) => ({ id: lesson.id, scheduledAt: lesson.scheduledAt, detail: "", connected: false })),
    ...connected.map((lesson) => ({
      id: `connected:${lesson.id}`,
      scheduledAt: lesson.scheduledAt,
      detail: `${lesson.title} · ${lesson.sourceLabel}`,
      connected: true,
    })),
  ].map((lesson) => ({ ...lesson, time: new Date(lesson.scheduledAt).getTime() }));
  const upcoming = dated.filter((lesson) => lesson.time >= now).sort((a, b) => a.time - b.time);
  const past = dated.filter((lesson) => lesson.time < now && !lesson.connected).sort((a, b) => b.time - a.time);
  const noteOf = (label: string, detail: string) => [label, detail].filter(Boolean).join(" · ");
  return [...upcoming.map((lesson, index) => ({ ...lesson, past: false, note: noteOf(index === 0 ? "다음 레슨" : "", lesson.detail) })),
    ...past.map((lesson) => ({ ...lesson, past: true, note: "지난 레슨" }))];
}

export function OverviewTab({
  studentId,
  modules,
  lessons,
  connectedLessons: dbConnectedLessons = NO_CONNECTED_LESSONS,
  subscribedLessons,
  readSubscribedLessons,
  calendarFeedIssuedAt = null,
  calendarSync,
  memos,
  account = { kind: "active" },
  guideAccess,
  guidePractice,
  studentName,
  deletion = { kind: "signed-up" },
  referenceTime,
  showCurriculum = isCurriculumVisible(),
  lessonNoteIds,
  lessonGroup = null,
}: OverviewTabProps) {
  const searchParams = useTabSearchParams();
  const overviewId = useId();
  const rowEditing = searchParams?.get("edit") === "1";
  // 휴대폰은 위쪽 막대 더 보기의 "레슨·커리큘럼 편집"(`?edit=1`)일 때만 행 아이콘을 보인다. 넓은 화면은 항상 보인다(C-05).
  const rowIconClass = rowEditing ? undefined : "max-md:hidden";
  const [openedAt] = useState(() => Date.now());
  const [lateLessons, setLateLessons] = useState<ConnectedLesson[]>(NO_CONNECTED_LESSONS);
  const [subscriptionPending, loadSubscription] = useTransition();
  const [subscriptionStatus, setSubscriptionStatus] = useState<ExternalCalendarSyncOutcome | null>(null);
  const readSubscription = () => {
    if (!readSubscribedLessons) return;
    setSubscriptionStatus(null);
    loadSubscription(async () => {
      try {
        const lessons = await readSubscribedLessons();
        setLateLessons(lessons);
        setSubscriptionStatus({ tone: "status", message: lessons.length
          ? `레슨 캘린더에서 앞으로의 레슨 ${lessons.length}개를 읽었습니다.`
          : "레슨 캘린더에 앞으로의 레슨이 없습니다." });
      } catch {
        setSubscriptionStatus({ tone: "alert", message: "레슨 캘린더를 읽지 못했습니다. 잠시 뒤 다시 눌러 주세요." });
      }
    });
  };
  useEffect(() => {
    if (!subscribedLessons) return;
    let cancelled = false;
    void subscribedLessons.then((value) => {
      if (!cancelled) setLateLessons(value);
    }, () => undefined);
    return () => {
      cancelled = true;
    };
  }, [subscribedLessons]);
  const connectedLessons = lateLessons.length > 0 ? [...dbConnectedLessons, ...lateLessons] : dbConnectedLessons;
  const now = referenceTime?.getTime() ?? openedAt;
  const reference = new Date(now);
  const [isPending, startTransition] = useTransition();
  const [mutationError, setMutationError] = useState("");
  const [editingModuleId, setEditingModuleId] = useState<string | null>(null);
  const [addingModule, setAddingModule] = useState(false);
  const [addingLesson, setAddingLesson] = useState(false);
  const [showAllPast, setShowAllPast] = useState(false);
  // 삭제를 누른 지난 레슨. 확인하는 동안 접어도 그 줄은 남기고, 취소하면 그 줄의 삭제 버튼으로 초점이 돌아갈 수 있다.
  const [keptLessonId, setKeptLessonId] = useState<string | null>(null);
  const closeModuleEdit = (moduleId: string) => {
    setEditingModuleId(null);
    // 수정 form이 닫힌 뒤 같은 행의 수정 버튼으로 초점을 돌려준다.
    focusAfterClose(`module-edit-trigger-${moduleId}`);
  };

  const moduleDeleteConfirm = useConfirmAction<string>();
  const lessonDeleteConfirm = useConfirmAction<LessonDeletion>();
  const lessonDeletion = lessonDeleteConfirm.value;

  const handleDeleteModule = (moduleId: string) => {
    setMutationError("");
    startTransition(async () => {
      try {
        await deleteModule(moduleId, studentId);
      } catch {
        setMutationError("모듈을 삭제하지 못했습니다. 다시 시도해 주세요.");
      }
    });
  };

  const requestDeleteLesson = (trigger: HTMLButtonElement, lessonId: string, time: number) => {
    setMutationError("");
    setKeptLessonId(lessonId);
    startTransition(async () => {
      try {
        const next = await getLessonDeletion(lessonId, studentId, time);
        if (!next) return setMutationError("레슨이 바뀌었습니다. 일정을 다시 확인해 주세요.");
        lessonDeleteConfirm.request(trigger, next);
      } catch {
        setMutationError("삭제할 레슨을 확인하지 못했습니다. 다시 시도해 주세요.");
      }
    });
  };

  const handleDeleteLesson = (lessonId: string) => {
    if (!lessonDeletion) return;
    setMutationError("");
    startTransition(async () => {
      try {
        const result = await deleteLesson(lessonId, studentId, lessonDeletion);
        if (result?.error) setMutationError(result.error);
      } catch {
        setMutationError("레슨을 삭제하지 못했습니다. 다시 시도해 주세요.");
      }
    });
  };

  const completedCount = modules.filter((module) => module.isCompleted).length;
  const orderedLessons = orderLessons(lessons, connectedLessons, now);
  const pastLessons = orderedLessons.filter((lesson) => lesson.past);
  const olderPastIds = new Set(pastLessons.slice(PAST_LESSON_PREVIEW_COUNT).map((lesson) => lesson.id));
  const hiddenPastCount = showAllPast ? 0 : [...olderPastIds].filter((id) => id !== keptLessonId).length;
  const visibleLessons = hiddenPastCount === 0
    ? orderedLessons
    : orderedLessons.filter((lesson) => !olderPastIds.has(lesson.id) || lesson.id === keptLessonId);
  const togglePastLessons = () => {
    setShowAllPast(hiddenPastCount > 0);
    if (!lessonDeletion && !isPending) setKeptLessonId(null);
  };
  // 그룹레슨 줄: 멤버 모두 같은 시각인 포탈 레슨(캔버스 UxReview1120Lessons ⑤). 지우면 서버가 멤버 레슨을 함께 지운다.
  const groupLessonStarts = new Set(lessonGroup && lessonGroup.partners.length > 0 ? lessonGroup.sharedLessonStarts ?? [] : []);
  const scheduleHref = `/dashboard/admin?section=schedule&student=${encodeURIComponent(studentId)}`;
  // 수강 종료 확인의 '예정 레슨 N개도 지우기'(캔버스 UxReview1120Policies ⑨). 서버가 지우는 기준(지금 이후)과 같다.
  const upcomingPortalLessons = orderedLessons.filter((lesson) => !lesson.past && !lesson.connected);
  const archiveUpcomingLessons: StudentArchiveUpcomingLessons = {
    count: upcomingPortalLessons.length,
    preview: upcomingPortalLessons.slice(0, 3).map((lesson) => ({
      key: lesson.id,
      label: formatKstDot(lesson.scheduledAt, { weekday: true, time: true, referenceTime: reference }),
      group: groupLessonStarts.has(lesson.time),
    })),
    hasGroupLesson: upcomingPortalLessons.some((lesson) => groupLessonStarts.has(lesson.time)),
  };

  return (
    <OverviewColumns>
      {mutationError ? <p className="basis-full text-body text-destructive" role="alert">{mutationError}</p> : null}
      {rowEditing ? (
        <div className="flex items-center justify-between gap-3 rounded-lg bg-sidebar py-1 pl-4 pr-1 md:hidden">
          <p className="text-ui text-secondary-foreground">{showCurriculum ? "레슨·커리큘럼을" : "레슨을"} 고치거나 지울 수 있습니다.</p>
          <Link
            href={`/dashboard/admin/students/${encodeURIComponent(studentId)}?tab=overview`}
            replace
            className="flex h-11 shrink-0 items-center rounded-touch px-3 text-ui font-medium text-foreground hover:bg-plate-key focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            편집 완료
          </Link>
        </div>
      ) : null}

      {/* 레슨 일정 → 커리큘럼(두 폭 모두 같은 순서라 문서 순서가 화면 순서다). */}
      <LessonColumn>
        {/* 레슨 일정 */}
        <LedgerSection labelledBy={`${overviewId}-lessons-heading`}>
          <LedgerSectionHeader
            id={`${overviewId}-lessons-heading`}
            title="레슨 일정"
            aside={<div className="flex items-center md:gap-4">
              {/* 학생이 레슨 캘린더를 붙이지 않았으면(가져오기 연결 전) 다시 읽을 것이 없다. */}
              {readSubscribedLessons && calendarSync?.lessonCalendarProvider !== null ? <ExternalCalendarSyncKey pending={subscriptionPending} onSync={readSubscription} /> : null}
              <LayoutLink href={scheduleHref} className={cn(LEDGER_HEADER_LINK_CLASS, HEADER_LINK_TARGET_CLASS)}>캘린더에서 보기</LayoutLink>
            </div>}
          />
          <ExternalCalendarSyncResult result={subscriptionStatus} />
          {orderedLessons.length === 0 ? (
            <LedgerEmptyRow>등록된 레슨이 없습니다.</LedgerEmptyRow>
          ) : (
            <ul>
              {visibleLessons.map((l) => {
                const lessonLabel = formatKst(l.scheduledAt, { year: "numeric", month: "long", day: "numeric", hour: "2-digit", minute: "2-digit" });
                const groupLesson = !l.connected && lessonGroup !== null && groupLessonStarts.has(l.time);
                return (
                  <li key={l.id} className="group px-3.5 even:bg-row">
                    <div className={cn(LESSON_LINE, "max-sm:h-auto max-sm:min-h-14 max-sm:flex-wrap max-sm:gap-y-0 max-sm:py-1")}>
                      <span
                        className={cn(
                          LESSON_DATE, "max-sm:mr-auto",
                          l.past ? "text-muted-foreground" : "text-foreground",
                        )}
                      >
                        {formatKstDot(l.scheduledAt, { weekday: true, time: true, referenceTime: reference })}
                      </span>
                      {groupLesson && lessonGroup ? <GroupLessonBadge groupName={lessonGroup.name} className="shrink" /> : null}
                      <span className="min-w-0 flex-1 text-xs text-muted-foreground max-sm:order-last max-sm:line-clamp-2 max-sm:basis-full max-sm:break-words max-sm:empty:hidden sm:truncate">{l.note}</span>
                      {lessonNoteIds ? (() => {
                        const returnTo = buildAdminStudentDetailHref(studentId, "overview");
                        const lessonAt = new Date(l.scheduledAt);
                        // 그룹레슨 줄은 그 날 그룹 노트를 열고, 없으면 이 학생 그룹의 그룹 노트 새로 쓰기로 간다.
                        const link = groupLesson && lessonGroup
                          ? buildGroupLessonNoteLink({ groupId: lessonGroup.id, memberId: studentId, lessonAt, noteIds: lessonNoteIds, returnTo })
                          : buildLessonNoteLink({ studentId, lessonAt, noteIds: lessonNoteIds, returnTo });
                        return (
                          <LessonNoteLink
                            href={link.href}
                            label={`${lessonLabel}${groupLesson ? " 그룹레슨" : ""} ${link.existing ? "수업 노트 열기" : "수업 노트 쓰기"}`}
                            existing={link.existing}
                          />
                        );
                      })() : null}
                      {l.connected ? null : <RowIconAction
                        kind="delete"
                        onClick={(event) => requestDeleteLesson(event.currentTarget, l.id, l.time)}
                        disabled={isPending}
                        aria-expanded={lessonDeletion?.targets[0].lessonId === l.id && lessonDeletion.scheduledAt === l.time}
                        aria-label={`${lessonLabel} ${groupLesson ? "그룹레슨" : "레슨"} 삭제`}
                        className={rowIconClass}
                      />}
                    </div>
                    {lessonDeletion?.targets[0].lessonId === l.id && lessonDeletion.scheduledAt === l.time ? (
                      <ConfirmPanel
                        confirm={lessonDeleteConfirm}
                        message={lessonDeletion.targets.length > 1
                          ? `${lessonLabel} 그룹레슨을 삭제할까요? ${lessonDeletion.names.join(" · ")} 모두의 일정과 구독 캘린더에서 사라집니다.`
                          : `${lessonLabel} ${lessonDeletion.names[0]} 학생의 레슨을 삭제할까요? 구독 캘린더에서도 사라집니다.`}
                        confirmLabel="레슨 삭제 확인"
                        pendingLabel="삭제 중..."
                        pending={isPending}
                        onConfirm={() => handleDeleteLesson(l.id)}
                        className="mb-3"
                      />
                    ) : null}
                  </li>
                );
              })}
            </ul>
          )}
          {olderPastIds.size > 0 ? (
            <button type="button" className={LEDGER_ADD_ROW_CLASS} aria-expanded={hiddenPastCount === 0} onClick={togglePastLessons}>
              {hiddenPastCount > 0 ? `지난 레슨 ${hiddenPastCount}개 더 보기` : `지난 레슨 최근 ${PAST_LESSON_PREVIEW_COUNT}개만 보기`}
            </button>
          ) : null}

          {addingLesson ? (
            <AddLessonForm
              studentId={studentId}
              lessonGroup={lessonGroup}
              onClose={() => {
                setAddingLesson(false);
                focusAfterClose(`${overviewId}-lesson-add-trigger`);
              }}
            />
          ) : (
            <AddLessonButton id={`${overviewId}-lesson-add-trigger`} onAdd={() => setAddingLesson(true)} />
          )}
        </LedgerSection>

        {/* 학생 메모·날짜별 메모: 수업 중 자주 쓰므로 레슨 일정 바로 아래(좁은 화면에서 계정·캘린더 구역보다 먼저, IA-04). */}
        {memos ? <div className="flex min-w-0 flex-col">{memos}</div> : null}

        {/* 커리큘럼(숨김 스위치가 켜졌을 때만) */}
        {showCurriculum ? (
          <LedgerSection labelledBy={`${overviewId}-curriculum-heading`}>
            <LedgerSectionHeader
              id={`${overviewId}-curriculum-heading`}
              title="커리큘럼"
              count={modules.length > 0 ? `${completedCount} / ${modules.length}` : undefined}
            />
            {modules.length === 0 ? (
              <LedgerEmptyRow>등록된 모듈이 없습니다.</LedgerEmptyRow>
            ) : (
              <ul>
                {modules.map((m) => editingModuleId === m.id ? (
                  <li key={m.id} className="bg-row px-3.5 py-3">
                    <EditModuleForm studentId={studentId} curriculumModule={m} onClose={() => closeModuleEdit(m.id)} />
                  </li>
                ) : (
                  <li key={m.id} className="group px-3.5 even:bg-row">
                    <div className="flex min-h-12 items-center gap-3 md:min-h-11 md:gap-3.5">
                      <span
                        aria-hidden="true"
                        className={cn(
                          // 캔버스 lamp: 켜짐은 꽉 찬 네모, 꺼짐은 안쪽 1.5px 테(둥근 고리 대신).
                          "size-2.5 shrink-0",
                          m.isCompleted ? "bg-foreground" : "shadow-[inset_0_0_0_1.5px_var(--color-muted-foreground)]",
                        )}
                      />
                      <span className="sr-only">{m.isCompleted ? "완료" : "진행 전"}</span>
                      <span className="w-16 shrink-0 font-mono text-xs text-muted-foreground">
                        WEEK {String(m.weekNum ?? 0).padStart(2, "0")}
                      </span>
                      <span className={cn("min-w-0 flex-1 break-words py-2 text-md md:text-body", m.isCompleted && "text-muted-foreground line-through")}>
                        {m.title}
                      </span>
                      <RowIconAction
                        kind="edit"
                        id={`module-edit-trigger-${m.id}`}
                        onClick={() => setEditingModuleId(m.id)}
                        disabled={isPending}
                        aria-label={`${m.title} 모듈 수정`}
                        className={rowIconClass}
                      />
                      <RowIconAction
                        kind="delete"
                        onClick={(event) => moduleDeleteConfirm.request(event.currentTarget, m.id)}
                        disabled={isPending}
                        aria-expanded={moduleDeleteConfirm.value === m.id}
                        aria-label={`${m.title} 모듈 삭제`}
                        className={rowIconClass}
                      />
                    </div>
                    {moduleDeleteConfirm.value === m.id ? (
                      <ConfirmPanel
                        confirm={moduleDeleteConfirm}
                        message={`${m.title} 모듈을 삭제할까요? 학생의 진도 표시에서도 사라집니다.`}
                        confirmLabel="모듈 삭제 확인"
                        pendingLabel="삭제 중..."
                        pending={isPending}
                        onConfirm={() => handleDeleteModule(m.id)}
                        className="mb-3"
                      />
                  ) : null}
                </li>
              ))}
            </ul>
          )}

          {addingModule ? (
            <AddModuleForm
              studentId={studentId}
              nextWeek={modules.reduce((max, module) => Math.max(max, module.weekNum ?? 0), 0) + 1}
              lessonGroup={lessonGroup}
              onClose={() => {
                setAddingModule(false);
                focusAfterClose(`${overviewId}-module-add-trigger`);
              }}
            />
          ) : (
            <button id={`${overviewId}-module-add-trigger`} type="button" className={LEDGER_ADD_ROW_CLASS} onClick={() => setAddingModule(true)}>
              <Plus className="size-4 md:size-3.5" strokeWidth={1.8} aria-hidden="true" />
              모듈 추가
            </button>
          )}
        </LedgerSection>
        ) : null}
      </LessonColumn>

      {/* 오른쪽: 계정 → 캘린더 → 가이드 열람(IA-04). 계정은 가입 상태·조작(order 1·2)과 안내, 그 아래 수강 종료(order 6,
          캔버스 StudentArchive ①)와 가입 전 학생의 삭제·이유 안내(order 7, 5번)를 맨 끝에 둔다. */}
      <AccountColumn>
        <StudentAccountSection status={account.kind === "invite" ? "가입 전" : "가입 완료"} headingId={`${overviewId}-account-heading`}>
          {account.kind === "invite" ? (
            <StudentInviteControl
              studentId={studentId}
              referenceTime={reference}
              expiresAt={account.expiresAt}
              expired={account.expired}
              {...ACCOUNT_PLACEMENT}
            />
          ) : (
            <StudentPasswordResetControl
              studentId={studentId}
              referenceTime={reference}
              changePending={account.kind === "temporary"}
              {...ACCOUNT_PLACEMENT}
            />
          )}
          <AccountNotice invitation={account.kind === "invite"} />
          {studentName && account.kind !== "invite" ? <MemberTransitionControl studentId={studentId} name={studentName} from="ACTIVE" /> : null}
          {studentName ? (
            <StudentArchiveControl
              studentId={studentId}
              studentName={studentName}
              upcomingLessons={archiveUpcomingLessons}
              className={ARCHIVE_PLACEMENT}
            />
          ) : null}
          {studentName ? (
            <StudentDeleteControl studentId={studentId} studentName={studentName} deletion={deletion} className="order-7 mt-5" />
          ) : null}
        </StudentAccountSection>

        {/* 캘린더: 동기화·레슨 캘린더 가져오기·캘린더 내보내기(IA-01·IA-02). */}
        <StudentCalendarSection
          headingId={`${overviewId}-calendar-heading`}
          studentId={studentId}
          studentName={studentName}
          sync={calendarSync}
          feedIssuedAt={calendarFeedIssuedAt}
          referenceTime={reference}
        />

        {/* 가이드 열람: 이 학생이 가이드를 볼 수 있는지와 열어 줄 페이지(GuideAccess 보드). */}
        {guideAccess ? (
          <GuideAccessControl headingId={`${overviewId}-guide-access-heading`} studentId={studentId} studentName={studentName} initial={guideAccess} />
        ) : null}
        {guidePractice !== undefined ? (
          <StudentSettingSection
            headingId={`${overviewId}-guide-practice-heading`}
            title="가이드 연습"
            status={guidePractice ? `연습 ${guidePractice.results.length}건 · 미션 ${guidePractice.missions.length}건` : "기록 없음"}
          >
            <GuidePracticeSummary practice={guidePractice} referenceTime={referenceTime} />
          </StudentSettingSection>
        ) : null}
      </AccountColumn>
    </OverviewColumns>
  );
}
