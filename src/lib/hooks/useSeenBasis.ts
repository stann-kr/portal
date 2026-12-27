/** 쓰기 시작할 때 화면에 보이던 기준값(제출 내용·과제 version)을 붙잡아 둔다. */
"use client";

import { useState } from "react";

/**
 * 쓰는 동안 화면이 뒤에서 새로 읽혀 `latest`가 바뀌어도 쓰기 시작할 때의 값을 돌려준다. 그래야 서버가 "그 사이 바뀜"을 안다.
 * 쓰는 내용이 없으면 늘 지금 값이다. 서버가 바뀌었다고 알린 뒤 `followLatest`를 부르면, 새로 읽은 값부터 다시 기준으로 삼는다.
 */
export function useSeenBasis(latest: string | undefined, writing: boolean): { basis: string | undefined; followLatest: () => void } {
  const [basis, setBasis] = useState(latest);
  const [following, setFollowing] = useState(false);
  if (!writing || following) {
    if (basis !== latest) setBasis(latest);
    if (following && (!writing || basis !== latest)) setFollowing(false);
  }
  return { basis, followLatest: () => setFollowing(true) };
}
