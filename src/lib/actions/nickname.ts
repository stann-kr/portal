"use server";

import { and, eq, inArray, sql } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { createDb } from "@/db/client";
import { profiles } from "@/db/schema";
import { requirePortalAuth } from "@/lib/auth-guard";
import { isReadOnlyRequest } from "@/lib/request-write-gate";
import { STUDENT_VIEW_WRITE_MESSAGE } from "@/lib/student-view";

const TAKEN = "이미 쓰는 이름입니다.";

function nameKey(value: string) {
  return value.normalize("NFKC").replace(/\s/gu, "").toLowerCase();
}

// JS에서 유니코드 이름을 비교한 뒤 저장 직전까지 다른 사람의 이름이 그대로인지 같은 UPDATE에서 확인한다.
function otherNames(ownerId: string) {
  return sql<string>`(select json_group_array(json_array(display_name, nickname))
    from (select display_name, nickname from profiles
      where id <> ${ownerId} and (account_status IN ('ACTIVE', 'COMMUNITY') or role = 'admin') order by id))`;
}

/** 빈 문자열은 명시적으로 실명을 선택한 경우에만 보낸다. */
export async function saveNickname(value: string): Promise<{ success: true } | { error: string }> {
  if (await isReadOnlyRequest()) return { error: STUDENT_VIEW_WRITE_MESSAGE };
  const { user } = await requirePortalAuth();
  if (user.role !== "student") return { error: "학생만 설정할 수 있습니다." };
  if (typeof value !== "string" || /[\p{C}\p{Zl}\p{Zp}\p{Default_Ignorable_Code_Point}\u2800]/u.test(value)) {
    return { error: "줄바꿈과 보이지 않는 문자는 쓸 수 없습니다." };
  }
  const nickname = value.trim();
  if (value !== "" && (!nickname || [...nickname].length > 20 || !/[^\p{M}\s]/u.test(nickname))) {
    return { error: "활동명을 1~20자로 입력해 주세요." };
  }
  const db = createDb();
  const owner = and(eq(profiles.id, user.id), eq(profiles.role, "student"), inArray(profiles.accountStatus, ["ACTIVE", "COMMUNITY"]));
  const key = nameKey(nickname);
  if (key === "stann" || key === "stannlumo") return { error: TAKEN };
  for (let attempt = 0; attempt < 2; attempt++) {
    let unchanged;
    if (nickname) {
      const [row] = await db.select({ names: otherNames(user.id) }).from(profiles).where(owner);
      if (!row) break;
      const names: [string | null, string | null][] = JSON.parse(row.names);
      if (names.some((pair) => pair.some((name) => name && nameKey(name) === key))) return { error: TAKEN };
      unchanged = sql`${otherNames(user.id)} = ${row.names}`;
    }
    const [saved] = await db.update(profiles).set({ nickname }).where(and(owner, unchanged)).returning({ id: profiles.id });
    if (!saved) continue;
    revalidatePath("/", "layout");
    return { success: true };
  }
  return { error: "저장하지 못했습니다. 다시 시도해 주세요." };
}
