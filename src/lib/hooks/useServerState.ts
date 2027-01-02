"use client";

import { useState, type Dispatch, type SetStateAction } from "react";

/**
 * 서버가 준 값을 화면에서 바로 고쳐 보이는 state. 작업 탭은 본문을 마운트한 채 두므로 `useState(initial)`만 쓰면
 * 다시 받은 목록이 버려지고 처음 연 때의 내용이 남는다. 서버 값이 새로 오면 그 값으로 바꾼다.
 * `hold`인 동안(저장 중인 낙관적 변경)에는 미뤘다가 끝난 뒤 반영한다.
 */
export function useServerState<T>(server: T, hold = false): [T, Dispatch<SetStateAction<T>>] {
  const [value, setValue] = useState(server);
  const [applied, setApplied] = useState(server);
  if (applied !== server && !hold) {
    setApplied(server);
    setValue(server);
  }
  return [value, setValue];
}
