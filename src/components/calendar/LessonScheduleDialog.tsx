"use client";

import { NotifyStudentsOption, useNotifyStudents } from "@/components/push/NotifyStudentsOption";
import { useActionState, useEffect, useRef, useState, useId } from "react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { createGroupLesson, createLesson, type CreateLessonState } from "@/lib/actions/lessons";
import { createLessonUnifiedItem } from "@/lib/unified-item-normalization";
import type { UnifiedItem } from "@/lib/utils/unifiedItemUtils";
import {
  createGroupLessonItems,
  GROUP_CHOICE_PREFIX,
  groupLessonNotice,
  type QuickCreateGroupChoice,
  type QuickCreateStudentChoice,
} from "./CalendarQuickCreate";
import { findStudentLessonGroup, LessonRecipientChoice, LessonRecipientSummary, memberGroupLessonTagFor } from "./LessonRecipientChoice";
import { tagMemberGroupLesson, type MemberGroupLessonTag } from "@/lib/group-lesson-items";
import { LESSON_WITH_GROUP_FIELD } from "@/lib/lesson-group-rules";
import { NativeSelect } from "@/components/ui/native-select";

/** 관리자가 학생 일정 캘린더에서 바로 레슨을 예약한다(머리의 "레슨 예약", 좁은 화면 위쪽 막대의 +). */
export function LessonScheduleDialog({
  open,
  onOpenChange,
  studentId,
  spaceLabel,
  defaultStart,
  onSuccess,
  studentChoices,
  groupChoices = [],
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  studentId: string;
  spaceLabel: string;
  /** datetime-local 형식의 KST 시작 시각. */
  defaultStart?: string;
  onSuccess?: (item: UnifiedItem) => void;
  /** 관리자 일정 "전체 학생": 예약할 학생을 대화상자에서 먼저 고른다(필수). 서버 action이 활성 학생인지 다시 확인한다. */
  studentChoices?: readonly QuickCreateStudentChoice[];
  /**
   * studentChoices와 함께 쓰면 그룹을 고를 때 멤버마다 레슨이 하나씩 생긴다(캔버스 GroupLesson ②). 학생 한 명 화면에서는
   * 그 학생의 그룹을 찾아 "받는 학생"으로 그룹 전체를 고르게 한다(캔버스 UxReview1120Lessons ⑥).
   */
  groupChoices?: readonly QuickCreateGroupChoice[];
}) {
  const errorId = useId();
  const studentFieldId = useId();
  const startFieldId = useId();
  const [scheduledAt, setScheduledAt] = useState(defaultStart ?? "");
  const [chosenStudentId, setChosenStudentId] = useState("");
  const chosenStudent = studentChoices?.find((student) => student.id === chosenStudentId) ?? null;
  const groups = studentChoices ? groupChoices : [];
  const chosenGroup = groups.find((group) => `${GROUP_CHOICE_PREFIX}${group.id}` === chosenStudentId) ?? null;
  // 학생 한 명 화면: 그 학생이 그룹 멤버면 "받는 학생"으로 그룹 전체를 고를 수 있다(캔버스 UxReview1120Lessons ⑥).
  const memberGroup = studentChoices ? null : findStudentLessonGroup(groupChoices, studentId);
  const [withGroup, setWithGroup] = useState(false);
  // 예약 결과를 받은 학생과 그룹 표시. 대화상자를 연 채 선택을 바꿔도 이미 저장한 레슨의 값을 쓴다.
  const savedTargetRef = useRef<{ id: string; label: string; groupTag: MemberGroupLessonTag | null }>({
    id: studentId,
    label: spaceLabel,
    groupTag: null,
  });
  const handledLessonRef = useRef<string | null>(null);
  const push = useNotifyStudents();
  const [state, action, isPending] = useActionState<CreateLessonState, FormData>(
    async (previous, data) => {
      const targetId = studentChoices ? String(data.get("lessonStudentId") ?? "") : studentId;
      const group = groups.find((candidate) => `${GROUP_CHOICE_PREFIX}${candidate.id}` === targetId);
      if (group) {
        try {
          const result = await createGroupLesson(group.id, {}, data);
          if (!result.lessons) return { error: result.error ?? "그룹레슨을 예약하지 못했습니다." };
          onOpenChange(false);
          for (const item of createGroupLessonItems(result.lessons, group)) onSuccess?.(item);
          return {};
        } catch {
          return { error: "저장 결과를 확인하지 못했습니다. 일정을 확인한 뒤 다시 시도해 주세요." };
        }
      }
      const target = studentChoices
        ? studentChoices.find((student) => student.id === targetId)
        : { id: studentId, label: spaceLabel };
      if (!target) return { error: "레슨을 예약할 학생을 골라 주세요." };
      try {
        const result = await createLesson(target.id, previous, data);
        if (result.lesson) {
          savedTargetRef.current = {
            id: target.id,
            label: target.label,
            groupTag: memberGroup && data.get(LESSON_WITH_GROUP_FIELD) === "1" ? memberGroupLessonTagFor(memberGroup, target.id) : null,
          };
        }
        return result;
      } catch {
        return { error: "저장 결과를 확인하지 못했습니다. 일정을 확인한 뒤 다시 시도해 주세요." };
      }
    },
    {},
  );
  const [hasSubmitted, setHasSubmitted] = useState(false);
  const error = hasSubmitted && !isPending ? state.error : undefined;

  // 열 때나 열린 채로 기본 시각이 바뀔 때 입력을 새로 채운다. 이전 값과 렌더 중에 비교해 바로 맞춘다.
  const [resetSource, setResetSource] = useState({ open, defaultStart });
  if (resetSource.open !== open || resetSource.defaultStart !== defaultStart) {
    setResetSource({ open, defaultStart });
    if (open) {
      push.reset();
      setScheduledAt(defaultStart ?? "");
      setChosenStudentId("");
      setWithGroup(false);
      setHasSubmitted(false);
    }
  }

  useEffect(() => {
    if (!state.lesson || handledLessonRef.current === state.lesson.id) return;
    handledLessonRef.current = state.lesson.id;
    onOpenChange(false);
    const target = savedTargetRef.current;
    const created = createLessonUnifiedItem(
      { id: state.lesson.id, scheduledAt: new Date(state.lesson.scheduledAt) },
      { id: target.id, email: target.label, displayName: target.label },
    );
    onSuccess?.(target.groupTag ? tagMemberGroupLesson(created, target.groupTag) : created);
  }, [onOpenChange, onSuccess, state.lesson]);

  return (
    <Dialog open={open} onOpenChange={(nextOpen) => { if (!isPending) onOpenChange(nextOpen); }}>
      <DialogContent dismissible={!isPending}>
        <DialogHeader>
          <DialogTitle>레슨 예약</DialogTitle>
          <DialogDescription>
            {studentChoices
              ? `${chosenGroup ? `${chosenGroup.label} 그룹의` : chosenStudent ? `${chosenStudent.label} 학생의` : groups.length > 0 ? "대상을 고르고" : "학생을 고르고"} 레슨 날짜와 시간을 정하세요. 구독 캘린더에도 반영됩니다.`
              : `${spaceLabel} 학생의 레슨 날짜와 시간을 정하세요. 구독 캘린더에도 반영됩니다.`}
          </DialogDescription>
        </DialogHeader>
        <form action={action} onSubmit={() => setHasSubmitted(true)} className="flex flex-col gap-4" aria-busy={isPending}>
          {error ? (
            <p id={errorId} role="alert" className="rounded-touch bg-destructive-muted px-3.5 py-2 text-ui text-destructive">
              {error}
            </p>
          ) : null}
          {studentChoices ? (
            <label htmlFor={studentFieldId} className="flex flex-col gap-1.5 text-xs text-secondary-foreground">
              {groups.length > 0 ? "대상" : "학생"}
              <NativeSelect
                id={studentFieldId}
                name="lessonStudentId"
                required
                value={chosenStudentId}
                onChange={(event) => setChosenStudentId(event.target.value)}
                disabled={isPending}
                aria-describedby={error ? errorId : undefined}
                className="h-11 w-full rounded-touch px-3 text-base md:fine-hover:h-9 md:rounded-md md:px-2.5 md:fine-hover:text-ui"
              >
                <option value="">{groups.length > 0 ? "대상 고르기" : "학생 고르기"}</option>
                {groups.length > 0 ? (
                  <>
                    <optgroup label="그룹">
                      {groups.map((group) => (
                        <option key={group.id} value={`${GROUP_CHOICE_PREFIX}${group.id}`}>{group.label} ({group.members.length}명)</option>
                      ))}
                    </optgroup>
                    <optgroup label="학생">
                      {studentChoices.map((student) => (
                        <option key={student.id} value={student.id}>{student.label}</option>
                      ))}
                    </optgroup>
                  </>
                ) : studentChoices.map((student) => (
                  <option key={student.id} value={student.id}>{student.label}</option>
                ))}
              </NativeSelect>
              {chosenGroup ? <span className="text-xs text-muted-foreground">{groupLessonNotice(chosenGroup)}</span> : null}
            </label>
          ) : null}
          <label htmlFor={startFieldId} className="flex flex-col gap-1.5 text-xs text-secondary-foreground">
            레슨 날짜와 시간
            <Input
              id={startFieldId}
              name="scheduledAt"
              type="datetime-local"
              required
              value={scheduledAt}
              onChange={(event) => setScheduledAt(event.target.value)}
              disabled={isPending}
              aria-describedby={error ? errorId : undefined}
              className="font-mono md:px-2.5 md:text-xs"
            />
          </label>
          {memberGroup ? (
            <>
              <LessonRecipientChoice
                studentId={studentId}
                studentLabel={spaceLabel}
                group={memberGroup}
                withGroup={withGroup}
                onChange={setWithGroup}
                disabled={isPending}
              />
              {withGroup ? <input type="hidden" name={LESSON_WITH_GROUP_FIELD} value="1" /> : null}
            </>
          ) : null}
          <LessonRecipientSummary
            student={studentChoices ? chosenStudent?.label : spaceLabel}
            group={chosenGroup ?? (withGroup ? memberGroup : null)}
          />
          <NotifyStudentsOption choice={push} disabled={isPending} />
          <div className="flex flex-col-reverse gap-2 md:flex-row md:justify-end">
            <Button
              type="button"
              variant="outline"
              size="touch"
              className="md:h-8 md:rounded-md md:px-3.5 md:text-ui"
              onClick={() => onOpenChange(false)}
              disabled={isPending}
            >
              취소
            </Button>
            <Button type="submit" size="touch" className="md:h-8 md:rounded-md md:px-3.5 md:text-ui" disabled={isPending}>
              {isPending ? "저장 중..." : "레슨 저장"}
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
