import { eq, getTableColumns, sql } from "drizzle-orm";
import { createDb, type DrizzleDb } from "@/db/client";
import { profiles } from "@/db/schema";
import type { UserRole } from "@/types/user";
import { credentialFingerprint } from "@/lib/credential-fingerprint";
import { isTemporaryPasswordHash } from "@/lib/password-storage";
import { ACTIVE_ACCOUNT_STATUS, COMMUNITY_ACCOUNT_STATUS } from "@/lib/student-status";

export type ActiveProfile = {
  id: string;
  email: string;
  displayName: string | null;
  nickname?: string | null;
  role: UserRole;
};

/**
 * 로그인할 수 있는 profile. `community`는 수강이 끝난 커뮤니티 멤버이며 학생 대상 기능의 ActiveProfile이 아니다.
 * 이 표시가 있는 값은 session 확인에만 쓰고 학생 권한 판단에 넘기지 않는다.
 */
export type PortalProfile = ActiveProfile & { membership?: "community" };

export type ActiveLoginProfile = PortalProfile & {
  passwordHash: string | null;
};

/** JWT 갱신 경계용 profile. 비밀번호 hash 대신 session 결합 지문과 임시 비밀번호 여부만 노출한다. */
export type ActiveSessionProfile = PortalProfile & {
  credentialFingerprint: string | null;
  passwordChangeRequired: boolean;
};

type ProfileRecord = Record<string, unknown>;

function isRecord(value: unknown): value is ProfileRecord {
  return typeof value === "object" && value !== null;
}

/**
 * DB profile row를 애플리케이션의 active account 계약으로 좁힌다.
 *
 * 학생 수강 종료(보관)는 `profiles.account_status`(0032)를 ARCHIVED로 바꿔 표현한다. password hash만 제외한
 * 동적 column projection이 이 필드를 함께 반환하며, ACTIVE 이외 값은 이 경계에서 fail-closed 된다
 * (로그인·session·학생 대상 action·캘린더 구독이 모두 여기를 지난다).
 */
export function parseActiveProfile(row: unknown): ActiveProfile | null {
  if (!isRecord(row)) return null;

  const id = row.id;
  const email = row.email;
  const displayName = row.displayName;
  const role = row.role;
  const accountStatus = row.accountStatus ?? row.account_status;

  if (
    typeof id !== "string" ||
    id.length === 0 ||
    typeof email !== "string" ||
    email.length === 0 ||
    (displayName !== null && typeof displayName !== "string") ||
    (role !== "admin" && role !== "student")
  ) {
    return null;
  }

  if (accountStatus !== undefined && accountStatus !== "ACTIVE") {
    return null;
  }

  return { id, email, displayName, role, nickname: typeof row.nickname === "string" ? row.nickname : null };
}

/** 로그인·session 확인 전용. 수강 중인 계정과 커뮤니티 멤버(학생 계정만)를 받고 그 밖의 상태는 거절한다. */
export function parsePortalProfile(row: unknown): PortalProfile | null {
  if (!isRecord(row)) return null;
  if ((row.accountStatus ?? row.account_status) !== COMMUNITY_ACCOUNT_STATUS) return parseActiveProfile(row);
  const profile = parseActiveProfile({ ...row, accountStatus: ACTIVE_ACCOUNT_STATUS });
  return profile?.role === "student" ? { ...profile, membership: "community" } : null;
}

export function parseActiveLoginProfile(
  row: unknown,
): ActiveLoginProfile | null {
  const profile = parsePortalProfile(row);
  if (!profile || !isRecord(row)) return null;
  const passwordHash = row.passwordHash;
  if (passwordHash !== null && typeof passwordHash !== "string") return null;
  return { ...profile, passwordHash };
}

const { passwordHash: sensitivePasswordHashColumn, ...activeProfileColumns } =
  getTableColumns(profiles);
void sensitivePasswordHashColumn;

export async function findActiveProfileById(
  profileId: string,
  db: DrizzleDb = createDb(),
): Promise<ActiveProfile | null> {
  if (!profileId) return null;
  const [row] = await db
    .select(activeProfileColumns)
    .from(profiles)
    .where(eq(profiles.id, profileId))
    .limit(1);
  return parseActiveProfile(row);
}

/** session 확인용: 수강 중인 계정과 커뮤니티 멤버. */
export async function findPortalProfileById(
  profileId: string,
  db: DrizzleDb = createDb(),
): Promise<PortalProfile | null> {
  if (!profileId) return null;
  const [row] = await db
    .select(activeProfileColumns)
    .from(profiles)
    .where(eq(profiles.id, profileId))
    .limit(1);
  return parsePortalProfile(row);
}

/**
 * 활성 학생 profile 전체. 학생 대상 action의 findStudentTarget과 같은 규칙(학생 role + 활성 계정)으로 고른다.
 * 수강 종료한 학생(ARCHIVED)은 여기 나오지 않는다.
 */
export async function listActiveStudentProfiles(
  db: DrizzleDb = createDb(),
): Promise<ActiveProfile[]> {
  const rows = await db
    .select(activeProfileColumns)
    .from(profiles)
    .where(eq(profiles.role, "student"));
  return rows.flatMap((row) => {
    const profile = parseActiveProfile(row);
    return profile?.role === "student" ? [profile] : [];
  });
}

export async function findActiveSessionProfileById(
  profileId: string,
  db: DrizzleDb = createDb(),
): Promise<ActiveSessionProfile | null> {
  if (!profileId) return null;
  const [row] = await db
    .select()
    .from(profiles)
    .where(eq(profiles.id, profileId))
    .limit(1);
  const profile = parseActiveLoginProfile(row);
  if (!profile) return null;
  const { passwordHash, ...activeProfile } = profile;
  return {
    ...activeProfile,
    credentialFingerprint: credentialFingerprint(passwordHash),
    passwordChangeRequired: isTemporaryPasswordHash(passwordHash),
  };
}

export async function findActiveProfileByEmail(
  email: string,
  db: DrizzleDb = createDb(),
): Promise<ActiveLoginProfile | null> {
  const normalized = email.trim();
  if (!normalized) return null;
  const [row] = await db
    .select()
    .from(profiles)
    .where(eq(profiles.email, normalized))
    .limit(1);
  if (row) return parseActiveLoginProfile(row);

  // 대소문자만 다르게 입력한 경우는 그런 계정이 정확히 하나일 때만 같은 계정으로 본다.
  const caseInsensitiveRows = await db
    .select()
    .from(profiles)
    .where(sql`lower(${profiles.email}) = ${normalized.toLowerCase()}`)
    .limit(2);
  return caseInsensitiveRows.length === 1
    ? parseActiveLoginProfile(caseInsensitiveRows[0])
    : null;
}
