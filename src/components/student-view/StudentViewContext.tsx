"use client";

import { createContext, useContext, useState, type ReactNode } from "react";
import { isolateStudentViewTab } from "./tab-isolation";

export type StudentView = { studentId: string; studentName: string; adminId: string };

const StudentViewContext = createContext<StudentView | null>(null);

/** 관리자가 학생 시선으로 보는 탭이면 그 학생, 아니면 null. */
export function useStudentView(): StudentView | null {
  return useContext(StudentViewContext);
}

/** 셸 전체를 감싼다. 안쪽 화면이 저장소를 만지거나 요청을 보내기 전에 이 탭을 먼저 격리한다. */
export function StudentViewProvider({ view, children }: { view: StudentView; children: ReactNode }) {
  useState(() => isolateStudentViewTab(view.studentId));
  return <StudentViewContext.Provider value={view}>{children}</StudentViewContext.Provider>;
}
