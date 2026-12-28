"use client";

import { useEffect, useRef, useState } from "react";
import { WORK_OWNER_KEY } from "@/components/app-shell/tabs/tab-session";
import { STUDENT_VIEW_WRITE_MESSAGE } from "@/lib/student-view";
import { StudentViewPicker, type StudentViewPickerHandle } from "./StudentViewPicker";
import { leaveStudentView } from "./student-view-navigation";
import { useStudentView } from "./StudentViewContext";
import { STUDENT_VIEW_BLOCKED_EVENT } from "./tab-isolation";

const BLOCKED_MS = 4_000;
const KEY = "inline-flex h-11 shrink-0 items-center justify-center whitespace-nowrap px-3 text-ui font-medium focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-background fine-hover:h-8";

/** 화면 맨 위에 붙는 띠(시안 ②): 누구의 시선인지, 보기만 되는지, 학생 바꾸기와 돌아가기. */
export function StudentViewBand() {
  const view = useStudentView();
  const picker = useRef<StudentViewPickerHandle>(null);
  const [blocked, setBlocked] = useState(false);
  const adminId = view?.adminId;

  useEffect(() => {
    let timer: number | undefined;
    const show = () => {
      setBlocked(true);
      window.clearTimeout(timer);
      timer = window.setTimeout(() => setBlocked(false), BLOCKED_MS);
    };
    window.addEventListener(STUDENT_VIEW_BLOCKED_EVENT, show);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener(STUDENT_VIEW_BLOCKED_EVENT, show);
    };
  }, []);

  // 다른 탭에서 로그아웃하거나 계정을 바꾸면, 또는 뒤로 가기로 얼어 있던 문서가 돌아오면 서버에 다시 묻는다.
  useEffect(() => {
    if (!adminId) return;
    const changed = (event: StorageEvent) => {
      if (event.key === WORK_OWNER_KEY && event.newValue !== adminId) window.location.reload();
    };
    const shown = (event: PageTransitionEvent) => { if (event.persisted) window.location.reload(); };
    window.addEventListener("storage", changed);
    window.addEventListener("pageshow", shown);
    return () => {
      window.removeEventListener("storage", changed);
      window.removeEventListener("pageshow", shown);
    };
  }, [adminId]);

  if (!view) return null;
  return (
    <>
      <section
        aria-label="학생 시선"
        className="student-view-band fixed inset-x-0 top-0 z-[35] flex items-center gap-3 bg-foreground pl-[max(1rem,env(safe-area-inset-left))] pr-[max(0.5rem,env(safe-area-inset-right))] text-ui text-background md:pr-4"
      >
        <p className="flex min-w-0 flex-1 flex-col md:flex-row md:items-center md:gap-3">
          <span className="truncate font-semibold">{view.studentName} 시선</span>
          <span role="status" className="truncate max-md:text-xs">{blocked ? STUDENT_VIEW_WRITE_MESSAGE : "보기만 됩니다"}</span>
        </p>
        <div className="flex shrink-0 gap-1.5">
          <button type="button" onClick={() => picker.current?.open()} className={`${KEY} shadow-[inset_0_0_0_1px_var(--color-muted-foreground)]`}>
            학생 바꾸기
          </button>
          <button type="button" onClick={leaveStudentView} className={`${KEY} bg-background text-foreground`}>
            관리자로 돌아가기
          </button>
        </div>
      </section>
      <StudentViewPicker controlRef={picker} />
    </>
  );
}
