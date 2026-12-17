/**
 * @file src/components/app-shell/panes/AuxiliaryPaneWorkspace.tsx
 * @description 노트 옆 보조 칸의 종류 선택(지난 노트·학생 요약·과제·일정)과 그룹 멤버 고르기,
 * 학생 요약·과제 제출·7일 일정의 읽기 상태와 오래된 응답 차단을 맡는다.
 */
"use client";

import { useEffect, useReducer, useRef, type ReactNode, type RefObject } from "react";
import { StudentSummaryPane } from "@/components/admin/StudentSummaryPane";
import { SubmissionListPane, SubmissionPane } from "@/components/admin/assignments/SubmissionPane";
import { AgendaPane } from "@/components/calendar/AgendaPane";
import { Button } from "@/components/ui/button";
import { ErrorText } from "@/components/ui/error-text";
import { PRESS_ROW_CLASS } from "@/components/ui/plate";
import type { NoteReferenceSource } from "@/lib/actions/noteReferences";
import {
  listStudentSubmissionsPane,
  readStudentAgendaPane,
  readStudentSummaryPane,
  readSubmissionDetailPane,
  resolvePaneTarget,
  type PaneStudentOption,
  type PaneSubmissionCursor,
  type PaneSubmissionDetail,
  type PaneSubmissionPage,
  type PaneTargetInfo,
  type StudentAgendaPaneData,
  type StudentSummaryPaneData,
} from "@/lib/actions/paneViews";
import { formatGroupLabel } from "@/lib/lesson-group-rules";
import {
  AUXILIARY_PANE_LABELS,
  PANE_EMPTY_MESSAGES,
  enabledAuxiliaryPaneKinds,
  isAuxiliaryPaneKindEnabled,
  resolveDefaultAuxiliaryPaneKind,
  type AuxiliaryPaneKind,
  type AuxiliaryPaneOverrides,
} from "@/lib/pane-views";
import { cn } from "@/lib/utils";
import { PaneHeader } from "./PaneHeader";

type LoadStatus = "idle" | "loading" | "ready" | "denied" | "error";

type SubmissionsSubView =
  | { mode: "list"; cursor: PaneSubmissionCursor | null }
  | { mode: "detail"; assignmentId: string };

type WorkspaceState = {
  kind: AuxiliaryPaneKind | null;
  target: PaneTargetInfo | null;
  targetStatus: LoadStatus;
  targetSeq: number;
  selectedStudent: PaneStudentOption | null;
  viewStatus: LoadStatus;
  viewSeq: number;
  summaryData: StudentSummaryPaneData | null;
  submissionsView: SubmissionsSubView;
  submissionPage: PaneSubmissionPage | null;
  submissionDetail: PaneSubmissionDetail | null;
  agendaStartKey: string | null;
  agendaData: StudentAgendaPaneData | null;
};

type WorkspaceAction =
  | { type: "select-kind"; kind: AuxiliaryPaneKind }
  | { type: "retry-target" }
  | { type: "settle-target"; seq: number; status: "ready"; target: PaneTargetInfo }
  | { type: "settle-target"; seq: number; status: "denied" | "error" }
  | { type: "select-member"; member: PaneStudentOption }
  | { type: "open-member-picker" }
  | { type: "open-submission"; assignmentId: string }
  | { type: "submissions-list"; cursor: PaneSubmissionCursor | null }
  | { type: "agenda-week"; startKey: string }
  | { type: "refresh" }
  | { type: "settle-summary"; seq: number; status: "ready"; data: StudentSummaryPaneData }
  | { type: "settle-summary"; seq: number; status: "denied" | "error" }
  | { type: "settle-submissions-list"; seq: number; status: "ready"; data: PaneSubmissionPage; append: boolean }
  | { type: "settle-submissions-list"; seq: number; status: "denied" | "error" }
  | { type: "settle-submission-detail"; seq: number; status: "ready"; data: PaneSubmissionDetail }
  | { type: "settle-submission-detail"; seq: number; status: "denied" | "error" }
  | { type: "settle-agenda"; seq: number; status: "ready"; data: StudentAgendaPaneData }
  | { type: "settle-agenda"; seq: number; status: "denied" | "error" };

function initialWorkspaceState(defaultKind: AuxiliaryPaneKind | null): WorkspaceState {
  const needsTarget = defaultKind !== null && defaultKind !== "note";
  return {
    kind: defaultKind,
    target: null,
    targetStatus: needsTarget ? "loading" : "idle",
    targetSeq: needsTarget ? 1 : 0,
    selectedStudent: null,
    viewStatus: "idle",
    viewSeq: 0,
    summaryData: null,
    submissionsView: { mode: "list", cursor: null },
    submissionPage: null,
    submissionDetail: null,
    agendaStartKey: null,
    agendaData: null,
  };
}

function workspaceReducer(state: WorkspaceState, action: WorkspaceAction): WorkspaceState {
  switch (action.type) {
    case "select-kind": {
      if (action.kind === state.kind) return state;
      if (action.kind === "note") {
        return { ...state, kind: "note" };
      }
      const needTarget = state.targetStatus === "idle" || state.targetStatus === "error";
      const nextTargetSeq = needTarget ? state.targetSeq + 1 : state.targetSeq;
      const nextTargetStatus: LoadStatus = needTarget ? "loading" : state.targetStatus;
      const hasStudent = state.selectedStudent !== null;
      return {
        ...state,
        kind: action.kind,
        targetStatus: nextTargetStatus,
        targetSeq: nextTargetSeq,
        submissionsView: action.kind === "submissions" ? { mode: "list", cursor: null } : state.submissionsView,
        submissionPage: action.kind === "submissions" ? null : state.submissionPage,
        submissionDetail: action.kind === "submissions" ? null : state.submissionDetail,
        viewStatus: hasStudent ? "loading" : "idle",
        viewSeq: hasStudent ? state.viewSeq + 1 : state.viewSeq,
      };
    }
    case "retry-target":
      return {
        ...state,
        targetStatus: "loading",
        targetSeq: state.targetSeq + 1,
      };
    case "settle-target": {
      if (action.seq !== state.targetSeq) return state;
      if (action.status !== "ready") {
        return {
          ...state,
          target: null,
          selectedStudent: null,
          targetStatus: action.status,
          viewStatus: "idle",
        };
      }
      const autoStudent = !action.target.isGroup ? action.target.defaultStudent : null;
      const startView = autoStudent !== null && state.kind !== null && state.kind !== "note";
      return {
        ...state,
        target: action.target,
        targetStatus: "ready",
        selectedStudent: autoStudent,
        viewStatus: startView ? "loading" : "idle",
        viewSeq: startView ? state.viewSeq + 1 : state.viewSeq,
      };
    }
    case "select-member": {
      if (state.selectedStudent?.id === action.member.id) return state;
      // 학생 전환 시 이전 학생 본문이 새 이름 아래 남지 않게 즉시 비운다.
      return {
        ...state,
        selectedStudent: action.member,
        summaryData: null,
        submissionPage: null,
        submissionDetail: null,
        agendaData: null,
        submissionsView: { mode: "list", cursor: null },
        agendaStartKey: null,
        viewStatus: state.kind !== null && state.kind !== "note" ? "loading" : "idle",
        viewSeq: state.kind !== null && state.kind !== "note" ? state.viewSeq + 1 : state.viewSeq,
      };
    }
    case "open-member-picker":
      return {
        ...state,
        selectedStudent: null,
        summaryData: null,
        submissionPage: null,
        submissionDetail: null,
        agendaData: null,
        submissionsView: { mode: "list", cursor: null },
        agendaStartKey: null,
        viewStatus: "idle",
        viewSeq: state.viewSeq + 1,
      };
    case "open-submission":
      return {
        ...state,
        kind: "submissions",
        submissionDetail: null,
        submissionsView: { mode: "detail", assignmentId: action.assignmentId },
        viewStatus: state.selectedStudent ? "loading" : "idle",
        viewSeq: state.selectedStudent ? state.viewSeq + 1 : state.viewSeq,
      };
    case "submissions-list":
      return {
        ...state,
        submissionDetail: null,
        submissionPage: action.cursor ? state.submissionPage : null,
        submissionsView: { mode: "list", cursor: action.cursor },
        viewStatus: state.selectedStudent ? "loading" : "idle",
        viewSeq: state.selectedStudent ? state.viewSeq + 1 : state.viewSeq,
      };
    case "agenda-week":
      return {
        ...state,
        agendaStartKey: action.startKey,
        viewStatus: state.selectedStudent ? "loading" : "idle",
        viewSeq: state.selectedStudent ? state.viewSeq + 1 : state.viewSeq,
      };
    case "refresh": {
      if (!state.selectedStudent || state.kind === null || state.kind === "note" || state.viewStatus === "loading") return state;
      if (state.kind === "submissions" && state.submissionsView.mode === "list" && state.submissionsView.cursor !== null) {
        return {
          ...state,
          submissionPage: null,
          submissionsView: { mode: "list", cursor: null },
          viewStatus: "loading",
          viewSeq: state.viewSeq + 1,
        };
      }
      return {
        ...state,
        viewStatus: "loading",
        viewSeq: state.viewSeq + 1,
      };
    }
    case "settle-summary": {
      if (action.seq !== state.viewSeq) return state;
      if (action.status === "ready") {
        return { ...state, summaryData: action.data, viewStatus: "ready" };
      }
      return {
        ...state,
        summaryData: action.status === "denied" ? null : state.summaryData,
        viewStatus: action.status,
      };
    }
    case "settle-submissions-list": {
      if (action.seq !== state.viewSeq) return state;
      if (action.status === "ready") {
        const nextPage = action.append && state.submissionPage && state.submissionPage.studentId === action.data.studentId
          ? { ...action.data, rows: [...state.submissionPage.rows, ...action.data.rows] }
          : action.data;
        return { ...state, submissionPage: nextPage, viewStatus: "ready" };
      }
      return {
        ...state,
        submissionPage: action.status === "denied" ? null : state.submissionPage,
        viewStatus: action.status,
      };
    }
    case "settle-submission-detail": {
      if (action.seq !== state.viewSeq) return state;
      if (action.status === "ready") {
        return { ...state, submissionDetail: action.data, viewStatus: "ready" };
      }
      return {
        ...state,
        submissionDetail: action.status === "denied" ? null : state.submissionDetail,
        viewStatus: action.status,
      };
    }
    case "settle-agenda": {
      if (action.seq !== state.viewSeq) return state;
      if (action.status === "ready") {
        return { ...state, agendaData: action.data, viewStatus: "ready" };
      }
      return {
        ...state,
        agendaData: action.status === "denied" ? null : state.agendaData,
        viewStatus: action.status,
      };
    }
  }
}

const KIND_LOADING_MESSAGES: Record<Exclude<AuxiliaryPaneKind, "note">, string> = {
  student: "학생 요약을 불러오는 중입니다.",
  submissions: "과제 제출을 불러오는 중입니다.",
  agenda: "7일 일정을 불러오는 중입니다.",
};

const KIND_ERROR_MESSAGES: Record<Exclude<AuxiliaryPaneKind, "note">, string> = {
  student: "학생 요약을 불러오지 못했습니다.",
  submissions: "과제 제출을 불러오지 못했습니다.",
  agenda: "7일 일정을 불러오지 못했습니다.",
};

const KIND_DENIED_MESSAGES: Record<Exclude<AuxiliaryPaneKind, "note">, string> = {
  student: "이 학생의 요약을 열 수 없습니다. 학생 상태와 노트 범위를 확인해 주세요.",
  submissions: "이 학생의 과제를 열 수 없습니다. 학생 상태와 노트 범위를 확인해 주세요.",
  agenda: "이 학생의 일정을 열 수 없습니다. 기간 범위와 학생 상태를 확인해 주세요.",
};

export function AuxiliaryPaneWorkspace({
  source,
  headingRef,
  onBack,
  onClose,
  onFoldSidebar,
  noteView,
  flagOverrides,
}: {
  source: NoteReferenceSource;
  headingRef: RefObject<HTMLHeadingElement | null>;
  onBack: () => void;
  onClose: () => void;
  onFoldSidebar?: () => void;
  noteView: {
    headerActions: ReactNode;
    body: ReactNode;
    onOpenNote: (noteId: string) => void;
  };
  /** 테스트 등에서 진입점 스위치를 재정의할 때만 사용한다. */
  flagOverrides?: AuxiliaryPaneOverrides;
}) {
  const enabledKinds = enabledAuxiliaryPaneKinds(flagOverrides);
  const defaultKind = resolveDefaultAuxiliaryPaneKind(flagOverrides);
  const [state, dispatch] = useReducer(workspaceReducer, defaultKind, initialWorkspaceState);

  const sourceRef = useRef(source);
  useEffect(() => {
    sourceRef.current = source;
  }, [source]);

  const focusHeading = () => {
    requestAnimationFrame(() => headingRef.current?.focus({ preventScroll: true }));
  };

  // 대상 학생/그룹 멤버 후보 확인.
  useEffect(() => {
    if (state.targetStatus !== "loading") return;
    let disposed = false;
    const seq = state.targetSeq;
    void resolvePaneTarget(sourceRef.current).then(
      (result) => {
        if (disposed) return;
        if (result.status !== "ok") dispatch({ type: "settle-target", seq, status: "denied" });
        else dispatch({ type: "settle-target", seq, status: "ready", target: result.data });
      },
      () => {
        if (!disposed) dispatch({ type: "settle-target", seq, status: "error" });
      },
    );
    return () => { disposed = true; };
  }, [state.targetStatus, state.targetSeq]);

  // 선택된 학생과 종류에 맞는 보조 데이터 읽기.
  useEffect(() => {
    if (state.viewStatus !== "loading" || state.kind === null || state.kind === "note" || !state.selectedStudent) return;
    let disposed = false;
    const seq = state.viewSeq;
    const studentId = state.selectedStudent.id;

    if (state.kind === "student") {
      void readStudentSummaryPane(sourceRef.current, studentId).then(
        (result) => {
          if (disposed) return;
          if (result.status !== "ok") dispatch({ type: "settle-summary", seq, status: "denied" });
          else dispatch({ type: "settle-summary", seq, status: "ready", data: result.data });
        },
        () => {
          if (!disposed) dispatch({ type: "settle-summary", seq, status: "error" });
        },
      );
      return () => { disposed = true; };
    }

    if (state.kind === "submissions") {
      if (state.submissionsView.mode === "detail") {
        void readSubmissionDetailPane(sourceRef.current, studentId, state.submissionsView.assignmentId).then(
          (result) => {
            if (disposed) return;
            if (result.status !== "ok") dispatch({ type: "settle-submission-detail", seq, status: "denied" });
            else dispatch({ type: "settle-submission-detail", seq, status: "ready", data: result.data });
          },
          () => {
            if (!disposed) dispatch({ type: "settle-submission-detail", seq, status: "error" });
          },
        );
      } else {
        const cursor = state.submissionsView.cursor;
        void listStudentSubmissionsPane(sourceRef.current, studentId, cursor).then(
          (result) => {
            if (disposed) return;
            if (result.status !== "ok") dispatch({ type: "settle-submissions-list", seq, status: "denied" });
            else dispatch({ type: "settle-submissions-list", seq, status: "ready", data: result.data, append: cursor !== null });
          },
          () => {
            if (!disposed) dispatch({ type: "settle-submissions-list", seq, status: "error" });
          },
        );
      }
      return () => { disposed = true; };
    }

    if (state.kind === "agenda") {
      void readStudentAgendaPane(sourceRef.current, studentId, state.agendaStartKey).then(
        (result) => {
          if (disposed) return;
          if (result.status !== "ok") dispatch({ type: "settle-agenda", seq, status: "denied" });
          else dispatch({ type: "settle-agenda", seq, status: "ready", data: result.data });
        },
        () => {
          if (!disposed) dispatch({ type: "settle-agenda", seq, status: "error" });
        },
      );
      return () => { disposed = true; };
    }
  }, [state.viewStatus, state.viewSeq, state.kind, state.selectedStudent, state.submissionsView, state.agendaStartKey]);

  const { kind, target, targetStatus, selectedStudent, viewStatus, summaryData, submissionsView, submissionPage, submissionDetail, agendaData } = state;
  if (kind === null) {
    return (
      <>
        <PaneHeader headingRef={headingRef} title="보조 보기" onBack={onBack} onClose={onClose} />
        <div className="pane-reference-content">
          <p role="status" className="text-ui text-muted-foreground">사용할 수 있는 보조 보기가 없습니다.</p>
        </div>
      </>
    );
  }
  const title = AUXILIARY_PANE_LABELS[kind];
  const canShowSubmissions = isAuxiliaryPaneKindEnabled("submissions", flagOverrides);
  const canShowAgenda = isAuxiliaryPaneKindEnabled("agenda", flagOverrides);
  const canShowNote = isAuxiliaryPaneKindEnabled("note", flagOverrides);
  const showNonNoteControls = kind !== "note" && selectedStudent !== null;
  const studentContextLabel = selectedStudent
    ? (target?.isGroup && target.groupName
        ? `${formatGroupLabel(target.groupName)} · ${selectedStudent.name}`
        : selectedStudent.name)
    : (target?.isGroup && target.groupName ? formatGroupLabel(target.groupName) : null);

  return (
    <>
      <PaneHeader headingRef={headingRef} title={title} onBack={onBack} onClose={onClose}>
        {onFoldSidebar ? (
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="pane-fold-key"
            onClick={() => {
              onFoldSidebar();
              headingRef.current?.focus({ preventScroll: true });
            }}
          >
            메뉴 접고 나란히 보기
          </Button>
        ) : null}

        {enabledKinds.length > 1 ? (
          <nav aria-label="옆에 열기 종류" className="scroll-row flex gap-0.5 overflow-x-auto pt-2">
            {enabledKinds.map((entry) => {
              const active = entry === kind;
              return (
                <button
                  key={entry}
                  type="button"
                  aria-pressed={active}
                  onClick={() => {
                    if (!isAuxiliaryPaneKindEnabled(entry, flagOverrides) || entry === kind) return;
                    dispatch({ type: "select-kind", kind: entry });
                    focusHeading();
                  }}
                  className={cn(
                    "inline-flex min-h-11 shrink-0 items-center whitespace-nowrap px-3 text-xs transition-colors duration-[var(--duration-fast)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring motion-reduce:transition-none md:fine-hover:min-h-8",
                    active
                      ? "bg-foreground font-medium text-background"
                      : "bg-plate-key text-secondary-foreground hover:bg-plate-key-hi hover:text-foreground",
                  )}
                >
                  {AUXILIARY_PANE_LABELS[entry]}
                </button>
              );
            })}
          </nav>
        ) : null}

        {kind === "note" ? noteView.headerActions : null}

        {showNonNoteControls ? (
          <div className="flex flex-wrap items-center justify-between gap-2 pt-2">
            {studentContextLabel ? (
              <p className="min-w-0 break-words text-xs font-medium text-secondary-foreground" data-testid="pane-student-context">
                {studentContextLabel}
              </p>
            ) : null}
            <div className="flex flex-wrap items-center gap-1.5">
              {target?.isGroup ? (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => {
                    dispatch({ type: "open-member-picker" });
                    focusHeading();
                  }}
                  className="min-h-11 md:fine-hover:min-h-8"
                >
                  다른 멤버
                </Button>
              ) : null}
              <Button
                type="button"
                variant="outline"
                size="sm"
                aria-disabled={viewStatus === "loading"}
                onClick={() => dispatch({ type: "refresh" })}
                className="min-h-11 aria-disabled:opacity-50 md:fine-hover:min-h-8"
              >
                새로 고침
              </Button>
            </div>
          </div>
        ) : null}
      </PaneHeader>

      <div className="pane-reference-content">
        {kind === "note" ? (
          noteView.body
        ) : targetStatus === "loading" || targetStatus === "idle" ? (
          <p role="status" className="text-ui text-muted-foreground">학생 정보를 확인하는 중입니다.</p>
        ) : targetStatus === "denied" || targetStatus === "error" ? (
          <div className="grid justify-items-start gap-2">
            <ErrorText role="status">
              {targetStatus === "error"
                ? "학생 정보를 불러오지 못했습니다."
                : "이 노트에서 보조 보기를 열 수 없습니다. 노트 상태와 학생 범위를 확인해 주세요."}
            </ErrorText>
            {targetStatus === "error" ? (
              <Button type="button" variant="outline" size="sm" onClick={() => dispatch({ type: "retry-target" })}>다시 시도</Button>
            ) : null}
          </div>
        ) : target && target.isGroup && !selectedStudent ? (
          <div className="grid min-w-0 gap-3" data-testid="pane-member-picker">
            <div className="grid gap-1">
              <h3 className="text-base font-semibold text-foreground">멤버 선택</h3>
              <p className="text-xs text-muted-foreground">
                {target.groupName ? `${formatGroupLabel(target.groupName)}에서 ` : ""}
                {title} 정보를 볼 학생을 선택해 주세요.
              </p>
            </div>
            {target.members.length === 0 ? (
              <p role="status" className="text-ui text-muted-foreground">{PANE_EMPTY_MESSAGES.groupMembers}</p>
            ) : (
              <ul className="rows-alt">
                {target.members.map((member) => (
                  <li key={member.id}>
                    <button
                      type="button"
                      onClick={() => {
                        dispatch({ type: "select-member", member });
                        focusHeading();
                      }}
                      className={cn(
                        PRESS_ROW_CLASS,
                        "flex min-h-11 w-full min-w-0 items-center justify-between gap-2 px-3 py-2.5 text-left focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring",
                      )}
                    >
                      <span className="break-words text-ui font-medium text-foreground">{member.name}</span>
                      <span className="shrink-0 text-xs text-muted-foreground">선택</span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>
        ) : (
          <div className="min-w-0" aria-busy={viewStatus === "loading"}>
            {kind === "student" && summaryData && summaryData.studentId === selectedStudent?.id ? (
              <StudentSummaryPane
                summary={summaryData}
                onOpenSubmissions={canShowSubmissions ? () => {
                  dispatch({ type: "select-kind", kind: "submissions" });
                  focusHeading();
                } : undefined}
                onOpenSubmission={canShowSubmissions ? (assignmentId) => {
                  dispatch({ type: "open-submission", assignmentId });
                  focusHeading();
                } : undefined}
                onOpenAgenda={canShowAgenda ? () => {
                  dispatch({ type: "select-kind", kind: "agenda" });
                  focusHeading();
                } : undefined}
              />
            ) : null}

            {kind === "submissions" ? (
              submissionsView.mode === "detail"
                ? (submissionDetail && submissionDetail.id === submissionsView.assignmentId && submissionDetail.studentId === selectedStudent?.id ? (
                    <SubmissionPane
                      key={submissionDetail.id}
                      detail={submissionDetail}
                      onBackToList={() => {
                        dispatch({ type: "submissions-list", cursor: null });
                        focusHeading();
                      }}
                    />
                  ) : null)
                : (submissionPage && submissionPage.studentId === selectedStudent?.id ? (
                    <SubmissionListPane
                      key={submissionPage.studentId}
                      page={submissionPage}
                      pending={viewStatus === "loading"}
                      onChoose={(assignmentId) => {
                        dispatch({ type: "open-submission", assignmentId });
                        focusHeading();
                      }}
                      onMore={() => {
                        if (!submissionPage.next) return;
                        dispatch({ type: "submissions-list", cursor: submissionPage.next });
                      }}
                    />
                  ) : null)
            ) : null}

            {kind === "agenda" && agendaData && agendaData.studentId === selectedStudent?.id ? (
              <AgendaPane
                key={agendaData.studentId}
                agenda={agendaData}
                pending={viewStatus === "loading"}
                onNavigateWeek={(nextStartKey) => dispatch({ type: "agenda-week", startKey: nextStartKey })}
                onOpenNote={canShowNote ? (noteId) => {
                  dispatch({ type: "select-kind", kind: "note" });
                  noteView.onOpenNote(noteId);
                  focusHeading();
                } : undefined}
                onOpenSubmission={canShowSubmissions ? (assignmentId) => {
                  dispatch({ type: "open-submission", assignmentId });
                  focusHeading();
                } : undefined}
              />
            ) : null}

            {viewStatus === "loading" ? (
              <p role="status" className="mt-2 text-ui text-muted-foreground">
                {KIND_LOADING_MESSAGES[kind]}
              </p>
            ) : null}

            {viewStatus === "error" || viewStatus === "denied" ? (
              <div className="grid justify-items-start gap-2 pt-2">
                <ErrorText role="status">
                  {viewStatus === "error" ? KIND_ERROR_MESSAGES[kind] : KIND_DENIED_MESSAGES[kind]}
                </ErrorText>
                {viewStatus === "error" ? (
                  <Button type="button" variant="outline" size="sm" onClick={() => dispatch({ type: "refresh" })}>다시 시도</Button>
                ) : null}
              </div>
            ) : null}
          </div>
        )}
      </div>
    </>
  );
}
