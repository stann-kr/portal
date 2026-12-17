/**
 * @file src/components/app-shell/panes/AuxiliaryPaneWorkspace.tsx
 * @description 노트 옆 보조 칸의 종류 선택(지난 노트·학생 요약·과제·일정)과 그룹 멤버 고르기,
 * 학생 요약·과제 제출·7일 일정의 읽기 상태와 오래된 응답 차단을 맡는다.
 */
"use client";

import { useCallback, useEffect, useRef, useState, type ReactNode, type RefObject } from "react";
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
  type AuxiliaryPaneKind,
  type AuxiliaryPaneOverrides,
} from "@/lib/pane-views";
import { cn } from "@/lib/utils";
import { PaneHeader } from "./PaneHeader";

type LoadStatus = "idle" | "loading" | "ready" | "denied" | "error";

type SubmissionsSubView =
  | { mode: "list"; cursor: PaneSubmissionCursor | null }
  | { mode: "detail"; assignmentId: string };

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
  const defaultKind: AuxiliaryPaneKind = enabledKinds.includes("note") ? "note" : (enabledKinds[0] ?? "note");
  const [kind, setKind] = useState<AuxiliaryPaneKind>(defaultKind);

  // 대상 학생 후보(개인 노트는 자동 확정, 그룹 노트는 멤버 선택 후 확정).
  const [target, setTarget] = useState<PaneTargetInfo | null>(null);
  const [targetStatus, setTargetStatus] = useState<LoadStatus>("idle");
  const [selectedStudent, setSelectedStudent] = useState<PaneStudentOption | null>(null);
  const targetSeqRef = useRef(0);

  // 각 보기별 상태와 응답 순번.
  const [viewStatus, setViewStatus] = useState<LoadStatus>("idle");
  const [summaryData, setSummaryData] = useState<StudentSummaryPaneData | null>(null);
  const [submissionsView, setSubmissionsView] = useState<SubmissionsSubView>({ mode: "list", cursor: null });
  const [submissionPage, setSubmissionPage] = useState<PaneSubmissionPage | null>(null);
  const [submissionDetail, setSubmissionDetail] = useState<PaneSubmissionDetail | null>(null);
  const [agendaStartKey, setAgendaStartKey] = useState<string | null>(null);
  const [agendaData, setAgendaData] = useState<StudentAgendaPaneData | null>(null);
  const [refreshTick, setRefreshTick] = useState(0);
  const viewSeqRef = useRef(0);

  // 최신 source를 ref로도 보관해 제자리 저장(new → note) 뒤에도 불필요한 리셋 없이 다음 요청에 반영한다.
  const sourceRef = useRef(source);
  useEffect(() => {
    sourceRef.current = source;
  }, [source]);

  const focusHeading = useCallback(() => {
    requestAnimationFrame(() => headingRef.current?.focus({ preventScroll: true }));
  }, [headingRef]);

  const clearViewPayloads = useCallback(() => {
    setSummaryData(null);
    setSubmissionPage(null);
    setSubmissionDetail(null);
    setAgendaData(null);
    setViewStatus("idle");
  }, []);

  const loadTarget = useCallback(() => {
    const seq = ++targetSeqRef.current;
    setTargetStatus("loading");
    void resolvePaneTarget(sourceRef.current).then(
      (result) => {
        if (seq !== targetSeqRef.current) return;
        if (result.status !== "ok") {
          setTarget(null);
          setSelectedStudent(null);
          setTargetStatus("denied");
          return;
        }
        setTarget(result.data);
        setTargetStatus("ready");
        if (!result.data.isGroup && result.data.defaultStudent) {
          setSelectedStudent(result.data.defaultStudent);
        }
      },
      () => {
        if (seq !== targetSeqRef.current) return;
        setTargetStatus("error");
      },
    );
  }, []);

  // 지난 노트 외 종류를 처음 고르면 서버에서 대상 학생/그룹 멤버 목록을 확인한다.
  useEffect(() => {
    if (kind === "note" || targetStatus !== "idle") return;
    loadTarget();
  }, [kind, targetStatus, loadTarget]);

  // 선택된 학생과 종류에 맞는 보조 데이터를 읽는다.
  useEffect(() => {
    if (kind === "note" || !selectedStudent) return;
    const studentId = selectedStudent.id;
    const seq = ++viewSeqRef.current;
    setViewStatus("loading");

    if (kind === "student") {
      void readStudentSummaryPane(sourceRef.current, studentId).then(
        (result) => {
          if (seq !== viewSeqRef.current) return;
          if (result.status !== "ok") {
            setSummaryData(null);
            setViewStatus("denied");
            return;
          }
          setSummaryData(result.data);
          setViewStatus("ready");
        },
        () => {
          if (seq !== viewSeqRef.current) return;
          setViewStatus("error");
        },
      );
      return;
    }

    if (kind === "submissions") {
      if (submissionsView.mode === "detail") {
        const assignmentId = submissionsView.assignmentId;
        void readSubmissionDetailPane(sourceRef.current, studentId, assignmentId).then(
          (result) => {
            if (seq !== viewSeqRef.current) return;
            if (result.status !== "ok") {
              setSubmissionDetail(null);
              setViewStatus("denied");
              return;
            }
            setSubmissionDetail(result.data);
            setViewStatus("ready");
          },
          () => {
            if (seq !== viewSeqRef.current) return;
            setViewStatus("error");
          },
        );
      } else {
        const cursor = submissionsView.cursor;
        void listStudentSubmissionsPane(sourceRef.current, studentId, cursor).then(
          (result) => {
            if (seq !== viewSeqRef.current) return;
            if (result.status !== "ok") {
              setSubmissionPage(null);
              setViewStatus("denied");
              return;
            }
            setSubmissionPage((previous) => (
              cursor && previous && previous.studentId === result.data.studentId
                ? { ...result.data, rows: [...previous.rows, ...result.data.rows] }
                : result.data
            ));
            setViewStatus("ready");
          },
          () => {
            if (seq !== viewSeqRef.current) return;
            setViewStatus("error");
          },
        );
      }
      return;
    }

    if (kind === "agenda") {
      void readStudentAgendaPane(sourceRef.current, studentId, agendaStartKey).then(
        (result) => {
          if (seq !== viewSeqRef.current) return;
          if (result.status !== "ok") {
            setAgendaData(null);
            setViewStatus("denied");
            return;
          }
          setAgendaData(result.data);
          setViewStatus("ready");
        },
        () => {
          if (seq !== viewSeqRef.current) return;
          setViewStatus("error");
        },
      );
    }
  }, [kind, selectedStudent, submissionsView, agendaStartKey, refreshTick]);

  const selectKind = (nextKind: AuxiliaryPaneKind) => {
    if (!isAuxiliaryPaneKindEnabled(nextKind, flagOverrides)) return;
    if (nextKind === kind) return;
    setKind(nextKind);
    if (nextKind === "submissions") {
      setSubmissionDetail(null);
      setSubmissionPage(null);
      setSubmissionsView({ mode: "list", cursor: null });
    }
    focusHeading();
  };

  const selectGroupMember = (member: PaneStudentOption) => {
    if (selectedStudent?.id === member.id) return;
    // 학생 전환 시 이전 학생 본문이 새 이름 아래 남지 않게 즉시 비운다.
    clearViewPayloads();
    setSubmissionsView({ mode: "list", cursor: null });
    setAgendaStartKey(null);
    setSelectedStudent(member);
    focusHeading();
  };

  const openMemberPicker = () => {
    clearViewPayloads();
    setSelectedStudent(null);
    setSubmissionsView({ mode: "list", cursor: null });
    setAgendaStartKey(null);
    focusHeading();
  };

  const openSubmissionDirectly = (assignmentId: string) => {
    if (!isAuxiliaryPaneKindEnabled("submissions", flagOverrides)) return;
    setSubmissionDetail(null);
    setSubmissionsView({ mode: "detail", assignmentId });
    setKind("submissions");
    focusHeading();
  };

  const openNoteDirectly = (noteId: string) => {
    if (!isAuxiliaryPaneKindEnabled("note", flagOverrides)) return;
    setKind("note");
    noteView.onOpenNote(noteId);
    focusHeading();
  };

  const triggerManualRefresh = () => {
    if (viewStatus === "loading") return;
    if (kind === "submissions" && submissionsView.mode === "list" && submissionsView.cursor !== null) {
      setSubmissionPage(null);
      setSubmissionsView({ mode: "list", cursor: null });
      return;
    }
    setRefreshTick((value) => value + 1);
  };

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
                  onClick={() => selectKind(entry)}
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
                <Button type="button" variant="outline" size="sm" onClick={openMemberPicker} className="min-h-11 md:fine-hover:min-h-8">
                  다른 멤버
                </Button>
              ) : null}
              <Button
                type="button"
                variant="outline"
                size="sm"
                aria-disabled={viewStatus === "loading"}
                onClick={triggerManualRefresh}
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
              <Button type="button" variant="outline" size="sm" onClick={loadTarget}>다시 시도</Button>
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
                      onClick={() => selectGroupMember(member)}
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
                onOpenSubmissions={canShowSubmissions ? () => selectKind("submissions") : undefined}
                onOpenSubmission={canShowSubmissions ? openSubmissionDirectly : undefined}
                onOpenAgenda={canShowAgenda ? () => selectKind("agenda") : undefined}
              />
            ) : null}

            {kind === "submissions" ? (
              submissionsView.mode === "detail"
                ? (submissionDetail && submissionDetail.id === submissionsView.assignmentId && submissionDetail.studentId === selectedStudent?.id ? (
                    <SubmissionPane
                      key={submissionDetail.id}
                      detail={submissionDetail}
                      onBackToList={() => {
                        setSubmissionDetail(null);
                        setSubmissionPage(null);
                        setSubmissionsView({ mode: "list", cursor: null });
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
                        setSubmissionDetail(null);
                        setSubmissionsView({ mode: "detail", assignmentId });
                        focusHeading();
                      }}
                      onMore={() => {
                        if (!submissionPage.next) return;
                        setSubmissionsView({ mode: "list", cursor: submissionPage.next });
                      }}
                    />
                  ) : null)
            ) : null}

            {kind === "agenda" && agendaData && agendaData.studentId === selectedStudent?.id ? (
              <AgendaPane
                key={`${agendaData.studentId}:${agendaData.startKey}`}
                agenda={agendaData}
                pending={viewStatus === "loading"}
                onNavigateWeek={(nextStartKey) => setAgendaStartKey(nextStartKey)}
                onOpenNote={canShowNote ? openNoteDirectly : undefined}
                onOpenSubmission={canShowSubmissions ? openSubmissionDirectly : undefined}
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
                  <Button type="button" variant="outline" size="sm" onClick={triggerManualRefresh}>다시 시도</Button>
                ) : null}
              </div>
            ) : null}
          </div>
        )}
      </div>
    </>
  );
}
