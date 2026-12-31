/**
 * @file src/lib/auth-guard.ts
 * @description 서버 액션 공통 인증/인가 가드 유틸.
 * 모든 서버 액션에서 중복 정의되던 requireAuth / requireAdmin 패턴을 중앙화.
 */

import { cache } from "react";
import { auth } from "@/auth";
import {
  findActiveProfileById,
  findPortalProfileById,
  type ActiveProfile,
  type PortalProfile,
} from "@/lib/active-profile";
import { captureVerifiedSessionProfile } from "@/lib/verified-session-profile";
import { readRequestHeaders, rememberReadOnlyVerdict } from "@/lib/request-write-gate";
import { readStudentViewSignal } from "@/lib/student-view";
import type { Session } from "next-auth";

export type AuthSession = Session & {
  user: NonNullable<Session["user"]> & { id: string; nickname?: string | null };
  /** 관리자가 이 학생의 시선으로 보는 요청(보기 전용). `user`는 그 학생이다. */
  studentView?: true;
  /**
   * 수강이 끝난 커뮤니티 멤버(2026-12-31 사용자 결정). `requireAuth`·`getActiveAuthSession`은 멤버를 로그인 전처럼 거절하고,
   * 멤버에게 열어 준 곳만 `requirePortalAuth`·`getPortalSession`을 쓴다. role은 student로 남으므로 role만 보고 학생으로 다루지 않는다.
   */
  membership?: "community";
};

/**
 * 외부 auth provider 결과를 애플리케이션이 요구하는 인증 세션으로 좁힌다.
 */
export function assertAuthenticatedSession(
  session: Session | null | undefined,
): AuthSession {
  if (!session?.user?.id) throw new Error("Unauthorized");
  return session as AuthSession;
}

export type ActiveProfileLoader = (
  profileId: string,
) => Promise<ActiveProfile | null>;

export type PortalProfileLoader = (profileId: string) => Promise<PortalProfile | null>;

/**
 * 학생 대상 확인의 기본 profile 조회. 한 렌더(요청) 안에서 같은 학생을 여러 action·query가 확인해도 한 번만 읽는다.
 * React cache는 요청 범위에서만 memoize하므로 다른 요청(다음 action 호출)은 다시 읽는다.
 */
const findActiveProfileForRequest: ActiveProfileLoader = cache(
  (profileId: string) => findActiveProfileById(profileId),
);

/**
 * `resolveSignedInSession`이 이 요청에서 방금 DB(또는 JWT 갱신의 DB 확인)로 확인한 profile.
 * 같은 session 객체로 본인 학생 스페이스를 확인할 때 같은 행을 다시 읽지 않는다. 손으로 만든 session은 여기 없다.
 */
const verifiedSessionProfiles = new WeakMap<object, ActiveProfile>();

/**
 * 학생 스페이스를 대상으로 하는 route/action의 대상 profile 계약.
 * 존재하지 않거나 활성 학생이 아닌 profile은 같은 안전한 결과(null)로 좁힌다.
 */
export async function findStudentTarget(
  studentId: string,
  loadProfile: ActiveProfileLoader = findActiveProfileById,
): Promise<ActiveProfile | null> {
  const profile = await loadProfile(studentId);
  return profile?.role === "student" ? profile : null;
}

/** 관리자만 로그인 가능한 학생·멤버의 계정과 가이드 열람을 관리한다. 레슨 업무에는 쓰지 않는다. */
export async function requirePortalStudentAccount(studentId: string): Promise<PortalProfile> {
  await requireAdmin();
  const profile = typeof studentId === "string" && studentId ? await findPortalProfileById(studentId) : null;
  if (profile?.role !== "student") throw new Error("Student not found");
  return profile;
}

/**
 * 관리자 전용 학생 대상 action에서 실제 활성 학생 profile을 요구한다.
 */
export async function requireStudentTarget(
  studentId: string,
  loadProfile: ActiveProfileLoader = findActiveProfileForRequest,
): Promise<ActiveProfile> {
  await requireAdmin();
  const student = await findStudentTarget(studentId, loadProfile);
  if (!student) throw new Error("Student not found");
  return student;
}

/**
 * 본인 또는 관리자가 학생 스페이스를 읽거나 변경할 때 대상 role까지 검증한다.
 * 대상이 로그인한 학생 본인이고 session이 이 요청에서 활성 학생 profile로 확인된 것이면 그 profile을 쓴다
 * (수강 종료·삭제된 학생은 session 확인에서 이미 걸러진다). 그 밖에는 대상 profile을 읽는다.
 */
export async function requireStudentOwnerOrAdmin(
  session: AuthSession,
  studentId: string,
  loadProfile: ActiveProfileLoader = findActiveProfileForRequest,
): Promise<ActiveProfile> {
  assertOwnerOrAdmin(session, studentId);
  const verified = loadProfile === findActiveProfileForRequest ? verifiedSessionProfiles.get(session) : undefined;
  if (verified && verified.role === "student" && verified.id === studentId && session.user.id === studentId) {
    return verified;
  }
  const student = await findStudentTarget(studentId, loadProfile);
  if (!student) throw new Error("Student not found");
  return student;
}

/**
 * JWT session subject를 매 요청 DB profile과 대조하고 DB role을 권한 원본으로 쓴다.
 * (`loadProfile`은 DB에서 읽거나, 같은 호출의 JWT 갱신이 방금 DB에서 읽어 확인한 profile을 돌려준다.)
 * profile이 삭제되었거나 비활성 상태이면 stale JWT를 인증으로 승격하지 않는다.
 * 임시 비밀번호 session도 포함하므로 새 비밀번호 설정 화면과 action에서만 직접 쓴다.
 */
export async function resolveSignedInSession(
  session: Session | null | undefined,
  loadProfile: PortalProfileLoader = findPortalProfileById,
): Promise<AuthSession | null> {
  if (!session?.user?.id) return null;
  const profile = await loadProfile(session.user.id);
  if (!profile) return null;

  const resolved: AuthSession = {
    ...session,
    user: {
      ...session.user,
      id: profile.id,
      email: profile.email,
      name: profile.displayName,
      nickname: profile.nickname,
      role: profile.role,
    },
  };
  if (profile.membership) return { ...resolved, membership: profile.membership };
  verifiedSessionProfiles.set(resolved, profile);
  return resolved;
}

/**
 * 관리자가 발급한 임시 비밀번호로 로그인한 session은 새 비밀번호를 정하기 전까지
 * 어떤 page·action·route에서도 포탈 인증으로 승격하지 않는다.
 */
function withoutPendingPasswordChange(session: AuthSession | null): AuthSession | null {
  return session?.user.passwordChangeRequired ? null : session;
}

/** 커뮤니티 멤버는 따로 열어 준 곳(`getPortalSession`)이 아니면 로그인 전과 같다. */
function withoutCommunityMember(session: AuthSession | null): AuthSession | null {
  return session?.membership ? null : session;
}

/** 포탈 기능용 active session. */
export async function resolveActiveSession(
  session: Session | null | undefined,
  loadProfile: PortalProfileLoader = findPortalProfileById,
): Promise<AuthSession | null> {
  return withoutCommunityMember(withoutPendingPasswordChange(await resolveSignedInSession(session, loadProfile)));
}

/**
 * 인증 세션의 관리자 role을 검증한다.
 */
export function assertAdminSession(session: AuthSession): AuthSession {
  if (session.user.role !== "admin") throw new Error("Admin only");
  return session;
}

/**
 * 로그인 여부 확인. 미인증 시 에러 throw.
 * @returns 인증된 세션 객체
 */
export async function requireAuth(): Promise<AuthSession> {
  const session = await getActiveAuthSession();
  if (!session) throw new Error("Unauthorized");
  return session;
}

/**
 * 한 server component 렌더 안에서 layout·page·여러 query가 반복 호출해도 JWT 해석과
 * profile 재검증을 한 번만 수행한다. React cache는 렌더 요청 범위에서만 memoize하므로
 * server action·route handler 호출은 매번 다시 검증한다.
 *
 * `auth()`의 JWT 갱신이 이 호출 안에서 방금 DB에서 읽어 확인한 profile이 있으면 그 값을 쓴다
 * (같은 행을 요청마다 두 번 읽지 않는다). 갱신을 거치지 않았거나 session의 대상과 다르면 DB에서 읽는다.
 */
const resolveRequestSignedInSession = cache(
  async (): Promise<AuthSession | null> => {
    const { result: session, profile: verified } = await captureVerifiedSessionProfile(() => auth());
    return resolveSignedInSession(session, async (profileId) =>
      verified && verified.id === profileId ? verified : findPortalProfileById(profileId));
  },
);

export type StudentViewState =
  /** 보통 요청. 표시가 없거나, 실제로 로그인한 사람이 관리자가 아니다(표시를 무시한다). */
  | { kind: "none" }
  /** 관리자가 활성 학생의 시선으로 본다. `session`은 그 학생의 권한이고 `admin`은 실제로 로그인한 사람이다. */
  | { kind: "student"; admin: AuthSession; session: AuthSession }
  /** 표시는 있지만 볼 학생이 없다(없음·수강 종료·서로 다른 표시). 관리자 권한으로 되돌리지 않는다. */
  | { kind: "ended"; admin: AuthSession };

const studentViewByRequest = new WeakMap<object, Promise<StudentViewState>>();

async function decideStudentView(signal: ReturnType<typeof readStudentViewSignal>): Promise<StudentViewState> {
  const admin = withoutPendingPasswordChange(await resolveRequestSignedInSession());
  if (admin?.user.role !== "admin") return { kind: "none" };
  const student = signal.kind === "student" ? await findStudentTarget(signal.studentId, findActiveProfileForRequest) : null;
  if (!student) return { kind: "ended", admin };
  const session: AuthSession = {
    expires: admin.expires,
    user: { id: student.id, email: student.email, name: student.displayName, nickname: student.nickname, role: "student", image: null },
    studentView: true,
  };
  verifiedSessionProfiles.set(session, student);
  return { kind: "student", admin, session };
}

/**
 * "학생 시선으로 보기"의 유일한 판정. 실제 session을 DB로 확인한 관리자에게만 표시(주소·header·Referer)를 적용하고
 * 권한을 그 학생으로 좁힌다. 쓰기 거절(`request-write-gate.ts`)도 이 결과를 따른다.
 * 결과는 그 요청의 header 객체에 묶어 두므로 다른 요청과 섞이지 않는다.
 */
export async function resolveStudentView(): Promise<StudentViewState> {
  const requestHeaders = await readRequestHeaders();
  if (!requestHeaders) return { kind: "none" };
  const signal = readStudentViewSignal(requestHeaders);
  if (signal.kind === "none") return { kind: "none" };
  const known = studentViewByRequest.get(requestHeaders);
  if (known) return known;
  const decision = decideStudentView(signal);
  studentViewByRequest.set(requestHeaders, decision);
  // 판정하지 못한 요청(DB 일시 오류)은 다음 호출이 다시 묻는다.
  decision.then(
    (state) => rememberReadOnlyVerdict(requestHeaders, state.kind !== "none"),
    () => studentViewByRequest.delete(requestHeaders),
  );
  return decision;
}

/** 이 요청이 쓸 session. 보기 전용이면 그 학생, 볼 학생이 없으면 아무 권한도 주지 않는다. */
async function resolveRequestSession(): Promise<AuthSession | null> {
  const view = await resolveStudentView();
  if (view.kind === "student") return view.session;
  if (view.kind === "ended") return null;
  return resolveRequestSignedInSession();
}

/**
 * redirect/HTTP status를 직접 결정해야 하는 page와 route용 optional active session.
 */
export async function getActiveAuthSession(): Promise<AuthSession | null> {
  return withoutCommunityMember(await getPortalSession());
}

/**
 * 커뮤니티 멤버도 들어올 수 있는 page·route용 session. 멤버이면 `membership`이 붙는다.
 * 새로 쓰는 곳은 멤버에게 무엇을 보이고 막을지 함께 정한다.
 */
export async function getPortalSession(): Promise<AuthSession | null> {
  return withoutPendingPasswordChange(await resolveRequestSession());
}

/** 커뮤니티 멤버도 부를 수 있는 server action용. */
export async function requirePortalAuth(): Promise<AuthSession> {
  const session = await getPortalSession();
  if (!session) throw new Error("Unauthorized");
  return session;
}

/** 새 비밀번호 설정 화면과 login 분기용. 임시 비밀번호 session을 포함한다. */
export async function getSignedInSession(): Promise<AuthSession | null> {
  return resolveRequestSession();
}

/** 본인 비밀번호 변경 action용. 임시 비밀번호 session도 새 비밀번호를 정할 수 있다. */
export async function requireSignedInSession(): Promise<AuthSession> {
  const session = await getSignedInSession();
  if (!session) throw new Error("Unauthorized");
  return session;
}

/**
 * Admin 권한 확인. 미인증 또는 비관리자 시 에러 throw.
 * @returns 인증된 세션 객체
 */
export async function requireAdmin(): Promise<AuthSession> {
  return assertAdminSession(await requireAuth());
}

export function assertOwnerOrAdmin(
  session: AuthSession,
  ownerUserId: string,
): void {
  if (session.user.role !== "admin" && session.user.id !== ownerUserId) {
    throw new Error("Unauthorized");
  }
}
