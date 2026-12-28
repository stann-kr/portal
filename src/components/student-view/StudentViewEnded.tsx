"use client";

import { Button } from "@/components/ui/button";
import { leaveStudentView } from "./student-view-navigation";

/** 볼 학생이 없을 때(수강 종료·삭제·잘못된 주소). 관리자 화면으로 저절로 넘어가지 않고 여기서 끝낸다. */
export function StudentViewEnded() {
  return (
    <div className="flex min-h-[60dvh] w-full flex-1 flex-col items-center justify-center gap-4 px-5 text-center">
      <h1 className="text-xl font-semibold">학생 시선 보기가 끝났습니다</h1>
      <p className="text-body text-muted-foreground">수강이 끝났거나 찾을 수 없는 학생입니다.</p>
      <Button type="button" size="touch" onClick={leaveStudentView}>관리자로 돌아가기</Button>
    </div>
  );
}
