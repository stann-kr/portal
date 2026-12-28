"use client";

import { useCallback, useImperativeHandle, useRef, useState, type Ref } from "react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { PRESS_ROW_CLASS } from "@/components/ui/plate";
import { getStudentViewChoice, type StudentViewChoice } from "@/lib/actions/studentView";
import { cn } from "@/lib/utils";
import { openStudentView } from "./student-view-navigation";
import { useStudentView } from "./StudentViewContext";

export type StudentViewPickerHandle = {
  /** `direct`: 지금 화면에 학생이 정해져 있으면 고르지 않고 바로 연다(계정 메뉴에서 켤 때). */
  open: (options?: { direct?: boolean }) => void;
};

type PickerState = { status: "loading" } | { status: "error" } | { status: "ready"; choice: StudentViewChoice };

/** "누구의 시선으로 볼까요?" 활성 학생을 고르면 이 탭을 그 학생의 화면으로 연다. */
export function StudentViewPicker({ controlRef }: { controlRef: Ref<StudentViewPickerHandle> }) {
  const view = useStudentView();
  const [open, setOpen] = useState(false);
  const [state, setState] = useState<PickerState>({ status: "loading" });
  const requestRef = useRef(0);

  const start = useCallback((direct: boolean) => {
    const request = ++requestRef.current;
    setState({ status: "loading" });
    setOpen(true);
    getStudentViewChoice(window.location.pathname, window.location.search).then((choice) => {
      if (request !== requestRef.current) return;
      const current = direct ? choice.students.find((student) => student.id === choice.current) : undefined;
      if (current) openStudentView(current.id, true);
      else setState({ status: "ready", choice });
    }).catch(() => {
      if (request === requestRef.current) setState({ status: "error" });
    });
  }, []);
  useImperativeHandle(controlRef, () => ({ open: (options) => start(options?.direct === true) }), [start]);

  return (
    <Dialog open={open} onOpenChange={(next) => { if (!next) requestRef.current += 1; setOpen(next); }}>
      <DialogContent aria-describedby={undefined}>
        <DialogHeader>
          <DialogTitle>누구의 시선으로 볼까요?</DialogTitle>
        </DialogHeader>
        {state.status === "loading" ? (
          <p role="status" className="py-3 text-body text-muted-foreground">학생을 불러오는 중입니다.</p>
        ) : state.status === "error" ? (
          <div role="alert" className="flex flex-wrap items-center gap-3 py-2 text-body">
            <span>학생을 불러오지 못했습니다.</span>
            <Button type="button" variant="outline" size="sm" onClick={() => start(false)}>다시 시도</Button>
          </div>
        ) : state.choice.students.length === 0 ? (
          <p className="py-3 text-body text-muted-foreground">수강 중인 학생이 없습니다.</p>
        ) : (
          <ul>
            {state.choice.students.map((student) => {
              const selected = student.id === view?.studentId;
              return (
                <li key={student.id} className="even:bg-row">
                  <button
                    type="button"
                    aria-current={selected || undefined}
                    disabled={selected}
                    onClick={() => openStudentView(student.id, student.ownsPage)}
                    className={cn(PRESS_ROW_CLASS, "flex min-h-11 w-full items-center justify-between gap-3 px-3.5 py-2.5 text-left text-body focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring")}
                  >
                    <span className="min-w-0 truncate">{student.name}</span>
                    {selected ? <span className="shrink-0 text-xs text-muted-foreground">보는 중</span> : null}
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </DialogContent>
    </Dialog>
  );
}
