import assert from "node:assert/strict";
import { test, type TestContext } from "node:test";
import { act, useRef, useState, useTransition } from "react";
import {
  browser, CurriculumView, OverviewTab, GuidePageViewers, PasswordChangeControl, PasswordChangeForm,
  StudentPasswordResetControl, StudentInviteControl, StudentArchiveControl, LessonGroupDialog,
  StudentDeleteControl, ArchivedStudentsClient, ArchivedRecordRow, ArchivedStudentBanner, flashNotice,
  NewStudentPage, InviteSignup, confirmActionModule, CalendarFeedControl, guideAccessDefaults, LoginForm,
  routerReplacements, settle, render, button, press, escape, fill, inputValue, bindPortalMocks,
  portalMocks,
} from "./portal-interaction-fixture";

let {
  toggleModule, editModule, changePassword, resetPassword, createStudentAction, reissueInvite,
  archiveAction, restoreAction, saveGroup, removeGroup, deleteAction, inviteStatus, completeInviteAction,
  issueFeedUrl, guideAccessActions, login,
} = portalMocks;
bindPortalMocks({
  toggleModule: { get: () => toggleModule, set: (value) => { toggleModule = value; } },
  editModule: { get: () => editModule, set: (value) => { editModule = value; } },
  changePassword: { get: () => changePassword, set: (value) => { changePassword = value; } },
  resetPassword: { get: () => resetPassword, set: (value) => { resetPassword = value; } },
  createStudentAction: { get: () => createStudentAction, set: (value) => { createStudentAction = value; } },
  reissueInvite: { get: () => reissueInvite, set: (value) => { reissueInvite = value; } },
  archiveAction: { get: () => archiveAction, set: (value) => { archiveAction = value; } },
  restoreAction: { get: () => restoreAction, set: (value) => { restoreAction = value; } },
  saveGroup: { get: () => saveGroup, set: (value) => { saveGroup = value; } },
  removeGroup: { get: () => removeGroup, set: (value) => { removeGroup = value; } },
  deleteAction: { get: () => deleteAction, set: (value) => { deleteAction = value; } },
  inviteStatus: { get: () => inviteStatus, set: (value) => { inviteStatus = value; } },
  completeInviteAction: { get: () => completeInviteAction, set: (value) => { completeInviteAction = value; } },
  issueFeedUrl: { get: () => issueFeedUrl, set: (value) => { issueFeedUrl = value; } },
  guideAccessActions: { get: () => guideAccessActions, set: (value) => { guideAccessActions = value; } },
  login: { get: () => login, set: (value) => { login = value; } },
});

test("학생 상세 탭은 개요·노트·과제·디깅·Q&A 한 줄이고 하위 탭 줄이 없다(2026-12-17 평평한 메뉴)", async (context) => {
  const { StudentDetailTabs } = await import("@/components/admin/StudentDetailTabs");
  for (const activeTab of ["assignments", "digging"] as const) {
    await render(context, <StudentDetailTabs studentId="s-kim" activeTab={activeTab} counts={{ assignments: 2 }} />);
    const rows = [...browser.document.querySelectorAll('[aria-label="학생 상세"]')];
    const links = [...rows.at(-1)!.querySelectorAll("a")];
    assert.deepEqual(links.map((link) => link.textContent), ["개요", "노트", "과제, 피드백 대기 2건", "디깅", "1:1 질문"]);
    assert.deepEqual(links.map((link) => link.getAttribute("href")), [
      "/dashboard/admin/students/s-kim?tab=overview",
      "/dashboard/admin/students/s-kim/notes",
      "/dashboard/admin/students/s-kim?tab=assignments",
      "/dashboard/admin/students/s-kim?tab=digging",
      "/dashboard/admin/students/s-kim?tab=qna",
    ]);
    const current = links.filter((link) => link.hasAttribute("aria-current"));
    assert.equal(current.length, 1, activeTab);
    assert.equal(current[0]!.getAttribute("aria-current"), "page");
    assert.equal(current[0]!.getAttribute("href"), `/dashboard/admin/students/s-kim?tab=${activeTab}`);
    assert.equal(browser.document.querySelector('nav[aria-label$="하위 탭"]'), null);
  }
});

test("학생 상세 학생 고르기: 그룹 멤버를 그룹 이름 아래 묶고, 고르면 보고 있던 탭 그대로 그 학생 상세로 간다", async (context) => {
  const { StudentSwitcherMenu, StudentSwitcherSheet, buildStudentSwitcherSections } = await import("@/components/admin/StudentSwitcher");
  const students = [
    { id: "s-kim", name: "김학생" },
    { id: "s-park", name: "박학생" },
    { id: "s-lee", name: "이학생" },
    { id: "s-choi", name: "최학생" },
  ];
  const groups = [
    { id: "g-tue", name: "화요일반", memberIds: ["s-lee", "s-kim"] },
    // 수강 중인 멤버가 한 명뿐인 그룹은 묶지 않는다.
    { id: "g-solo", name: "혼자반", memberIds: ["s-choi"] },
  ];
  assert.deepEqual(
    buildStudentSwitcherSections(students, groups).map((section) => [section.label, section.students.map((student) => student.name)]),
    [["화요일반", ["김학생", "이학생"]], ["학생", ["박학생", "최학생"]]],
  );
  assert.deepEqual(buildStudentSwitcherSections(students, []).map((section) => section.label), [null], "그룹이 없으면 머리 없이 학생만");

  await render(context, <StudentSwitcherMenu studentId="s-kim" name="김학생" tab="assignments" students={students} groups={groups} />);
  const trigger = button("김학생, 다른 학생 고르기");
  await act(async () => {
    trigger.focus();
    trigger.dispatchEvent(new browser.KeyboardEvent("keydown", { key: "ArrowDown", bubbles: true }));
  });
  await settle();
  const menu = browser.document.querySelector('[role="menu"][aria-label="학생 고르기"]');
  assert.ok(menu);
  const options = [...menu.querySelectorAll("a")].filter((option) => option.getAttribute("role") === "menuitem");
  assert.deepEqual(options.map((option) => option.textContent), ["김학생", "이학생", "박학생", "최학생"]);
  assert.deepEqual(options.map((option) => option.getAttribute("href")), [
    "/dashboard/admin/students/s-kim?tab=assignments",
    "/dashboard/admin/students/s-lee?tab=assignments",
    "/dashboard/admin/students/s-park?tab=assignments",
    "/dashboard/admin/students/s-choi?tab=assignments",
  ]);
  assert.equal(options[0]!.getAttribute("aria-current"), "page");
  assert.match(menu.textContent ?? "", /^화요일반김학생이학생학생박학생최학생$/u);
  await escape();

  // 좁은 화면: 위쪽 막대 이름 버튼이 같은 목록을 아래 시트로 열고, 고르면 닫힌다.
  await render(context, <StudentSwitcherSheet studentId="s-park" name="박학생" tab="digging" students={students} groups={groups} />);
  await press("박학생, 다른 학생 고르기");
  const sheet = browser.document.querySelector('[role="dialog"]');
  assert.ok(sheet);
  assert.equal(sheet.querySelector("h2")?.textContent, "학생 고르기");
  const sheetLinks = [...(sheet.querySelector('nav[aria-label="학생 고르기"]')?.querySelectorAll("a") ?? [])];
  assert.equal(sheetLinks.find((link) => link.getAttribute("aria-current") === "page")?.textContent, "박학생");
  assert.equal(sheetLinks[1]!.getAttribute("href"), "/dashboard/admin/students/s-lee?tab=digging");
  assert.deepEqual([...sheet.querySelectorAll('[role="group"]')].map((group) => group.getAttribute("aria-label")), ["화요일반", "학생"]);
  await act(async () => {
    sheetLinks[1]!.addEventListener("click", (event) => event.preventDefault(), { once: true });
    sheetLinks[1]!.click();
  });
  await settle();
  assert.equal(browser.document.querySelector('[role="dialog"]'), null);
});

test("학생 허브 왼쪽 목록: 학생을 바꿔도 보고 있던 탭에 머물고, 고른 줄은 aria-current, 찾기로 거르며 학생 상세에만 둔다", async (context) => {
  const { StudentHubRail } = await import("@/components/admin/hub/StudentHubRail");
  const students = [
    { id: "s-kim", name: "김학생", pendingFeedbackCount: 1, openQnaCount: 0 },
    { id: "s-lee", name: "이학생", pendingFeedbackCount: 0, openQnaCount: 2 },
    { id: "s-park", name: "박학생", pendingFeedbackCount: 0, openQnaCount: 0 },
  ];
  const groups = [{ id: "g-tue", name: "화요 그룹", memberIds: ["s-kim", "s-lee"] }];
  const start = `${browser.location.pathname}${browser.location.search}`;
  context.after(() => browser.history.replaceState(null, "", start));
  const rail = () => browser.document.querySelector('aside[aria-label="학생 고르기"]');
  const links = () => [...(rail()?.querySelectorAll("a") ?? [])].map((link) => [link.textContent, link.getAttribute("href"), link.getAttribute("aria-current")]);
  const rerender = () => act(async () => root.render(<StudentHubRail students={students} groups={groups} archivedCount={2} />));

  // 학생 한 명의 디깅 탭: 다른 학생도 디깅 탭으로 간다.
  browser.history.replaceState(null, "", "/dashboard/admin/students/s-kim?tab=digging");
  const root = await render(context, <StudentHubRail students={students} groups={groups} archivedCount={2} />);
  assert.deepEqual(links(), [
    ["김학생, 피드백 1", "/dashboard/admin/students/s-kim?tab=digging", "page"],
    ["이학생, 질문 2", "/dashboard/admin/students/s-lee?tab=digging", null],
    ["박학생", "/dashboard/admin/students/s-park?tab=digging", null],
    ["수강생 추가", "/dashboard/admin/students/new", null],
    ["수강 종료한 학생2", "/dashboard/admin/students/archived", null],
  ]);
  assert.deepEqual([...rail()!.querySelectorAll('[role="group"]')].map((group) => group.querySelector("p")?.textContent), ["화요 그룹", "개인"]);
  assert.doesNotMatch(rail()!.textContent ?? "", /전체 학생/u);

  // 노트 탭은 학생 노트 주소로 바꾼다.
  browser.history.replaceState(null, "", "/dashboard/admin/students/s-lee/notes?q=eq");
  await rerender();
  assert.deepEqual(links()[2], ["박학생", "/dashboard/admin/students/s-park/notes", null]);
  assert.equal(links()[1]![2], "page");
  assert.equal(rail()!.querySelectorAll('[aria-current="page"]').length, 1);

  // 찾기: 맞는 학생만 남고 빈 그룹은 빠진다.
  const search = rail()!.querySelector('input[type="search"]') as unknown as HTMLInputElement;
  const setter = Object.getOwnPropertyDescriptor(browser.HTMLInputElement.prototype, "value")!.set!;
  await act(async () => {
    setter.call(search, "박");
    search.dispatchEvent(new browser.Event("input", { bubbles: true }) as unknown as Event);
  });
  await settle();
  assert.deepEqual(links().slice(0, 1).map((link) => link[0]), ["박학생"]);
  assert.deepEqual([...rail()!.querySelectorAll('[role="group"]')].map((group) => group.querySelector("p")?.textContent), ["개인"]);

  // 노트 작성과 모든 학생의 노트·과제·디깅(사이드바 항목)에는 목록을 두지 않는다.
  for (const url of ["/dashboard/admin/students/s-kim/notes/new", "/dashboard/admin/notes?student=", "/dashboard/admin/assignments", "/dashboard/admin/digging"]) {
    browser.history.replaceState(null, "", url);
    await rerender();
    assert.equal(rail(), null, url);
  }
});

test("curriculum rolls back failed optimistic completion and allows a successful retry", async (context) => {
  const pending = Promise.withResolvers<void>();
  toggleModule = async () => pending.promise;
  context.after(() => { pending.resolve(); toggleModule = async () => {}; });
  await render(context, <CurriculumView initialModules={[{ id: "module", weekNum: 1, title: "비트 매칭", description: null, isCompleted: false }]} />);
  assert.equal(button("완료 표시: 비트 매칭").getAttribute("aria-pressed"), "false");
  await press("완료 표시: 비트 매칭");
  assert.equal(browser.document.querySelector('[role="progressbar"]')?.getAttribute("aria-valuenow"), "100");
  assert.equal(button("완료 취소: 비트 매칭").disabled, true);
  await act(async () => pending.reject(new Error("offline")));
  await settle();
  assert.equal(browser.document.querySelector('[role="progressbar"]')?.getAttribute("aria-valuenow"), "0");
  assert.equal(button("완료 표시: 비트 매칭").getAttribute("aria-pressed"), "false");
  assert.ok(browser.document.querySelector('[role="alert"]'));
  toggleModule = async () => {};
  await press("완료 표시: 비트 매칭");
  assert.equal(button("완료 취소: 비트 매칭").getAttribute("aria-pressed"), "true");
  assert.equal(browser.document.querySelector('[role="alert"]'), null);
});

test("failed login keeps the email and return target and moves focus to the password", async (context) => {
  const submitted: { email: string; callbackUrl: string }[] = [];
  login = async (_previous, data) => {
    submitted.push({ email: String(data.get("email")), callbackUrl: String(data.get("callbackUrl")) });
    return { error: "이메일 또는 비밀번호가 올바르지 않습니다.", email: String(data.get("email")) };
  };
  context.after(() => { login = async () => ({}); });
  await render(context, <LoginForm callbackUrl="https://portal.test/dashboard/qna/thread-1" />);
  await fill("email", "student@example.com");
  await fill("password", "wrong-password");
  await press("로그인");
  assert.deepEqual(submitted, [{ email: "student@example.com", callbackUrl: "https://portal.test/dashboard/qna/thread-1" }]);
  assert.equal(inputValue("email"), "student@example.com");
  assert.match(browser.document.querySelector('[role="alert"]')?.textContent ?? "", /올바르지 않습니다/u);
  assert.equal(browser.document.activeElement, browser.document.getElementById("password"));
});

test("admin module edit keeps input on refusal and returns focus to the row after saving", async (context) => {
  const requests: [string, string, string | null, string | null][] = [];
  editModule = async (moduleId, studentId, _previous, data) => {
    requests.push([moduleId, studentId, data.get("weekNum") as string | null, data.get("title") as string | null]);
    return requests.length === 1 ? { error: "주차는 1부터 520 사이의 정수로 입력해 주세요." } : { success: true };
  };
  context.after(() => { editModule = async () => ({ success: true }); });
  await render(context, <OverviewTab studentId="student-1" showCurriculum lessons={[]} modules={[{ id: "module-1", weekNum: 1, title: "비트 매칭", isCompleted: true }]} />);
  await press("비트 매칭 모듈 수정");
  assert.equal(browser.document.activeElement, browser.document.getElementById("module-edit-module-1-title"));
  await fill("module-edit-module-1-title", "EQ 전환");
  await press("저장");
  assert.match(browser.document.querySelector('[role="alert"]')?.textContent ?? "", /주차는/u);
  assert.equal((browser.document.getElementById("module-edit-module-1-title") as unknown as HTMLInputElement).value, "EQ 전환");
  await press("저장");
  await act(async () => { await new Promise((resolve) => browser.requestAnimationFrame(() => resolve(undefined))); });
  assert.deepEqual(requests, [["module-1", "student-1", "1", "EQ 전환"], ["module-1", "student-1", "1", "EQ 전환"]]);
  assert.equal(browser.document.getElementById("module-edit-module-1-title"), null);
  assert.equal(browser.document.activeElement, browser.document.getElementById("module-edit-trigger-module-1"));
});

test("password change keeps typed values on a refused field and confirms success without leaving secrets", async (context) => {
  const submitted: string[] = [];
  changePassword = async (_previous, data) => {
    submitted.push(String(data.get("currentPassword")));
    return submitted.length === 1
      ? { error: "현재 비밀번호가 올바르지 않습니다.", field: "currentPassword" }
      : { success: true };
  };
  context.after(() => { changePassword = async () => ({ success: true }); });
  await render(context, <PasswordChangeControl />);
  await press("비밀번호 변경");
  const inputs = () => [...browser.document.querySelectorAll('[role="dialog"] input[type="password"]')]
    .filter((element) => element instanceof browser.HTMLInputElement) as InstanceType<typeof browser.HTMLInputElement>[];
  assert.equal(inputs().length, 3);
  const setter = Object.getOwnPropertyDescriptor(browser.HTMLInputElement.prototype, "value")?.set;
  for (const [index, value] of ["wrong-password", "second-password", "second-password"].entries()) {
    await act(async () => {
      setter?.call(inputs()[index], value);
      inputs()[index].dispatchEvent(new browser.Event("input", { bubbles: true }));
    });
  }
  const submit = () => browser.document.querySelector('[role="dialog"] button[type="submit"]') as InstanceType<typeof browser.HTMLButtonElement>;
  await act(async () => submit().click());
  await settle();
  assert.match(browser.document.querySelector('[role="dialog"] [role="alert"]')?.textContent ?? "", /현재 비밀번호가 올바르지 않습니다/u);
  assert.equal(browser.document.activeElement, inputs()[0]);
  assert.equal(inputs()[0].getAttribute("aria-invalid"), "true");
  assert.deepEqual(inputs().map((input) => input.value), ["wrong-password", "second-password", "second-password"]);

  await act(async () => {
    setter?.call(inputs()[0], "first-password");
    inputs()[0].dispatchEvent(new browser.Event("input", { bubbles: true }));
  });
  await act(async () => submit().click());
  await settle();
  assert.deepEqual(submitted, ["wrong-password", "first-password"]);
  assert.match(browser.document.querySelector('[role="dialog"] [role="status"]')?.textContent ?? "", /비밀번호를 변경했습니다/u);
  assert.equal(inputs().length, 0, "the success view no longer holds the typed passwords");
});

test("required password change asks for the temporary password and enters the portal once saved", async (context) => {
  const submitted: string[][] = [];
  changePassword = async (_previous, data) => {
    submitted.push(["currentPassword", "newPassword", "confirmPassword"].map((name) => String(data.get(name))));
    return { success: true };
  };
  context.after(() => { changePassword = async () => ({ success: true }); });
  let entered = 0;
  await render(context, <PasswordChangeForm variant="required" accountEmail="student@example.test" onDone={() => { entered += 1; }} />);
  const labels = [...browser.document.querySelectorAll("label")].map((label) => label.textContent);
  assert.deepEqual(labels, ["임시 비밀번호", "새 비밀번호", "새 비밀번호 확인"]);
  // 암호 관리자가 새 비밀번호를 이 계정으로 저장하도록 보이지 않는 사용자 이름 칸을 둔다.
  const username = browser.document.querySelector('form input[autocomplete="username"]');
  assert.ok(username instanceof browser.HTMLInputElement);
  assert.equal(username.value, "student@example.test");
  assert.equal(username.hidden, true);
  for (const [name, value] of [["currentPassword", "abcd-efgh-jkmn"], ["newPassword", "my-new-password"], ["confirmPassword", "my-new-password"]]) {
    await fill(name, value);
  }
  await press("새 비밀번호 저장");
  assert.deepEqual(submitted, [["abcd-efgh-jkmn", "my-new-password", "my-new-password"]]);
  assert.match(browser.document.querySelector('[role="status"]')?.textContent ?? "", /새 비밀번호를 저장했습니다\. 포탈로 이동합니다/u);
  assert.equal(browser.document.querySelectorAll('input[type="password"]').length, 0);
  assert.equal(entered, 1, "the saved login opens the portal without another click");
  await settle();
  assert.equal(entered, 1, "re-renders never navigate twice");
});

test("student password reset confirms first and shows the temporary password only once", async (context) => {
  const issued: string[] = [];
  resetPassword = async (studentId) => { issued.push(studentId); return `temp-${issued.length}`; };
  context.after(() => { resetPassword = async () => "abcd-efgh-jkmn"; });

  const root = await render(context, <StudentPasswordResetControl studentId="student-1" />);
  await press("임시 비밀번호 발급");
  assert.deepEqual(issued, [], "issuing expires the student's password, so it never runs on the first click");
  assert.equal(browser.document.activeElement?.textContent, "취소");
  assert.match(browser.document.body.textContent ?? "", /모든 기기의 로그인이 즉시 만료됩니다/u);
  await press("임시 비밀번호 발급 확인");
  assert.deepEqual(issued, ["student-1"]);
  assert.equal(browser.document.querySelector("code")?.textContent, "temp-1");
  button("임시 비밀번호 다시 발급");

  await act(async () => root.render(<StudentPasswordResetControl key="pending" studentId="student-2" changePending />));
  assert.equal(browser.document.querySelector("code"), null, "a reloaded screen never shows an earlier temporary password");
  assert.match(browser.document.body.textContent ?? "", /학생이 아직 바꾸지 않았습니다/u);
  await press("임시 비밀번호 다시 발급");
  await press("임시 비밀번호 발급 확인");
  assert.deepEqual(issued, ["student-1", "student-2"]);
  assert.equal(browser.document.querySelector("code")?.textContent, "temp-2");
  await act(async () => root.render(<StudentPasswordResetControl key="pending" studentId="student-2" changePending={false} />));
  assert.doesNotMatch(browser.document.body.textContent ?? "", /학생이 아직 바꾸지 않았습니다/u);
  assert.equal(browser.document.querySelector("code"), null);
  button("임시 비밀번호 발급");
  await act(async () => root.render(<StudentPasswordResetControl key="pending" studentId="student-2" changePending />));
  assert.equal(browser.document.querySelector("code"), null, "다른 곳에서 다시 발급해도 만료된 원문은 나타나지 않는다");
});

test("creating a student shows the signup link once and starts a fresh form for the next student", async (context) => {
  const submitted: string[][] = [];
  createStudentAction = async (_previous, data) => {
    submitted.push([String(data.get("displayName")), String(data.get("email")), String(data.get("password"))]);
    return { created: { studentId: "student-9", displayName: "민지", email: "minji@example.com", invitePath: "/invite#student-9.secret-value", emailStatus: "sent" } };
  };
  context.after(() => { createStudentAction = async () => ({}); });
  await render(context, <NewStudentPage />);
  assert.equal(browser.document.querySelector('input[name="password"]'), null, "the admin never sets the student's password");
  await fill("displayName", "민지");
  await fill("email", "minji@example.com");
  await press("계정 만들고 초대");
  assert.deepEqual(submitted, [["민지", "minji@example.com", "null"]]);
  assert.equal(browser.document.querySelector("code")?.textContent, "https://portal.test/invite#student-9.secret-value");
  assert.match(browser.document.body.textContent ?? "", /minji@example\.com로 가입 링크를 보냈습니다/u, "메일을 보냈다고 알리고 링크도 남긴다");
  assert.equal(browser.document.activeElement?.tagName, "H1", "만든 결과 제목으로 초점을 옮긴다");
  const detail = [...browser.document.querySelectorAll("a")].find((link) => link.textContent === "학생 상세로 이동");
  assert.equal(detail?.getAttribute("href"), "/dashboard/admin/students/student-9?tab=overview");
  await press("다른 수강생 추가");
  assert.equal(browser.document.querySelector("code"), null, "the link is not shown again");
  assert.equal((browser.document.querySelector('input[name="displayName"]') as InstanceType<typeof browser.HTMLInputElement> | null)?.value, "");
});

test("signup link checks the token, lets the student set a password and enters the portal once", async (context) => {
  const statusCalls: string[] = [];
  const submitted: string[][] = [];
  inviteStatus = async (token) => { statusCalls.push(token); return { status: "valid", displayName: "민지", email: "minji@example.com" }; };
  completeInviteAction = async (_previous, data) => {
    submitted.push(["token", "newPassword", "confirmPassword"].map((name) => String(data.get(name))));
    return submitted.length === 1 ? { error: "비밀번호 확인이 일치하지 않습니다.", field: "confirmPassword" } : { success: true };
  };
  context.after(() => {
    inviteStatus = async () => ({ status: "invalid" });
    completeInviteAction = async () => ({ success: true });
  });
  let entered = 0;
  await render(context, <InviteSignup readToken={() => "student-9.secret-value"} onSignedIn={() => { entered += 1; }} />);
  assert.deepEqual(statusCalls, ["student-9.secret-value"]);
  assert.match(browser.document.querySelector("h1")?.textContent ?? "", /민지님, 환영합니다/u);
  assert.match(browser.document.body.textContent ?? "", /minji@example\.com/u);
  const passwordInputs = () => [...browser.document.querySelectorAll('input[type="password"]')] as InstanceType<typeof browser.HTMLInputElement>[];
  await fill(passwordInputs()[0].id, "minji-pass-1");
  await fill(passwordInputs()[1].id, "different-1");
  await press("가입 완료");
  assert.equal(browser.document.activeElement, passwordInputs()[1]);
  assert.equal(passwordInputs()[1].getAttribute("aria-invalid"), "true");
  await fill(passwordInputs()[1].id, "minji-pass-1");
  await press("가입 완료");
  assert.deepEqual(submitted.at(-1), ["student-9.secret-value", "minji-pass-1", "minji-pass-1"]);
  assert.match(browser.document.querySelector('[role="status"]')?.textContent ?? "", /가입을 마쳤습니다/u);
  assert.equal(entered, 1);
  await settle();
  assert.equal(entered, 1);
});

test("signup link explains an expired or missing token without showing the form", async (context) => {
  inviteStatus = async () => ({ status: "expired" });
  context.after(() => { inviteStatus = async () => ({ status: "invalid" }); });
  const root = await render(context, <InviteSignup readToken={() => "student-9.old"} onSignedIn={() => undefined} />);
  assert.equal(browser.document.querySelector("h1")?.textContent, "가입 링크가 만료됐습니다");
  assert.equal(browser.document.querySelector('input[type="password"]'), null);
  assert.equal(browser.document.activeElement, browser.document.querySelector("h1"));
  await act(async () => root.render(<InviteSignup key="missing" readToken={() => ""} onSignedIn={() => undefined} />));
  await settle();
  assert.equal(browser.document.querySelector("h1")?.textContent, "가입 링크를 열 수 없습니다");
});

test("signup link reissue confirms first while a link is live and shows the new link once", async (context) => {
  const issued: string[] = [];
  reissueInvite = async (studentId) => { issued.push(studentId); return { invitePath: `/invite#${studentId}.new-${issued.length}`, email: "student@example.com", emailStatus: issued.length === 1 ? "sent" : "failed" }; };
  context.after(() => { reissueInvite = async () => ({ invitePath: "/invite#student-1.secret", email: "student@example.com", emailStatus: "sent" }); });
  const root = await render(context, <StudentInviteControl studentId="student-live" expiresAt={new Date("2026-10-21T03:00:00.000Z")} expired={false} />);
  assert.match(browser.document.body.textContent ?? "", /10월 21일/u);
  await press("가입 링크 다시 발급");
  assert.deepEqual(issued, [], "a live link is not broken on the first click");
  assert.equal(browser.document.activeElement?.textContent, "취소");
  await press("가입 링크 다시 발급 확인");
  assert.equal(browser.document.querySelector("code")?.textContent, "https://portal.test/invite#student-live.new-1");
  assert.match(browser.document.body.textContent ?? "", /student@example\.com로 가입 링크를 보냈습니다/u);

  await act(async () => root.render(<StudentInviteControl studentId="student-live" expiresAt={new Date("2026-10-21T03:00:00.000Z")} expired />));
  assert.match(browser.document.body.textContent ?? "", /가입 링크가 만료됐습니다/u);
  assert.equal(browser.document.querySelector("code"), null);
  await act(async () => root.render(<StudentInviteControl key="expired" studentId="student-old" expiresAt={new Date("2026-10-01T03:00:00.000Z")} expired />));
  assert.match(browser.document.body.textContent ?? "", /가입 링크가 만료됐습니다/u);
  await press("가입 링크 다시 발급");
  assert.deepEqual(issued, ["student-live", "student-old"], "an expired link has nothing to break, so it is issued directly");
  assert.match(browser.document.body.textContent ?? "", /메일을 보내지 못했습니다\. 아래 링크를 학생에게 직접 전달해 주세요/u, "a failed email still leaves the link to hand over");
});

test("confirm panel starts on cancel, closes on Escape, and stays open only while the confirmed action runs", async (context) => {
  const { ConfirmPanel, useConfirmAction } = confirmActionModule;
  let runs = 0;
  let release: () => void = () => undefined;
  function Harness() {
    const confirm = useConfirmAction();
    const [isPending, startTransition] = useTransition();
    return <div>
      <button type="button" aria-expanded={confirm.isOpen} onClick={(event) => confirm.request(event.currentTarget)}>위험 작업</button>
      {confirm.isOpen ? <ConfirmPanel confirm={confirm} message="되돌릴 수 없습니다." confirmLabel="작업 확인" pendingLabel="처리 중..." pending={isPending}
        onConfirm={() => startTransition(async () => {
          runs += 1;
          await new Promise<void>((resolve) => { release = resolve; });
        })} /> : null}
    </div>;
  }
  await render(context, <Harness />);
  const panel = () => browser.document.querySelector('[role="group"][aria-labelledby]');

  await press("위험 작업");
  assert.equal(browser.document.activeElement?.textContent, "취소");
  assert.equal(button("위험 작업").getAttribute("aria-expanded"), "true");
  await act(async () => {
    browser.document.activeElement?.dispatchEvent(new browser.KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
  });
  assert.equal(panel(), null);
  assert.equal(browser.document.activeElement, button("위험 작업"), "Esc returns focus to the trigger");
  assert.equal(runs, 0);

  await press("위험 작업");
  await press("작업 확인");
  assert.equal(runs, 1);
  assert.ok(panel(), "the confirmation stays visible while the action is pending");
  assert.equal(button("처리 중...").disabled, true);
  assert.equal(button("취소").disabled, true);
  await act(async () => release());
  await settle();
  assert.equal(panel(), null);
  assert.equal(browser.document.activeElement, button("위험 작업"));
});

test("calendar feed replacement asks before expiring the student's existing subscription", async (context) => {
  const issued: string[] = [];
  issueFeedUrl = async (studentId) => { issued.push(studentId); return `/api/calendar/feed?token=token-${issued.length}`; };
  context.after(() => { issueFeedUrl = async () => "/api/calendar/feed?token=test"; });

  const first = await render(context, <CalendarFeedControl studentId="new-student" issuedAt={null} />);
  assert.match(browser.document.body.textContent ?? "", /구독 URL발급 전/u);
  await press("구독 URL 발급");
  assert.deepEqual(issued, ["new-student"], "a first URL has no subscription to break");
  assert.equal(browser.document.querySelector("code")?.textContent, "https://portal.test/api/calendar/feed?token=token-1");
  await press("구독 URL 다시 발급");
  assert.deepEqual(issued, ["new-student"], "replacing the URL just issued also asks first");
  await press("취소");

  await act(async () => first.render(<CalendarFeedControl key="subscribed" studentId="subscribed-student" issuedAt={new Date("2026-10-01T01:30:00.000Z")} />));
  assert.match(browser.document.body.textContent ?? "", /10월 1일 발급 · 사용 중/u);
  assert.equal(browser.document.querySelector("code"), null, "a reloaded screen never shows the earlier URL");
  await press("구독 URL 다시 발급");
  assert.deepEqual(issued, ["new-student"]);
  assert.equal(browser.document.activeElement?.textContent, "취소");
  await press("구독 URL 다시 발급 확인");
  assert.deepEqual(issued, ["new-student", "subscribed-student"]);
  assert.equal(browser.document.querySelector("code")?.textContent, "https://portal.test/api/calendar/feed?token=token-2");
  await act(async () => first.render(<CalendarFeedControl key="subscribed" studentId="subscribed-student" issuedAt={null} />));
  assert.match(browser.document.body.textContent ?? "", /구독 URL발급 전/u);
  assert.equal(browser.document.querySelector("code"), null);
  button("구독 URL 발급");
});

function mockGuideAccess(context: TestContext, overrides: Partial<typeof guideAccessDefaults>) {
  guideAccessActions = { ...guideAccessDefaults, ...overrides };
  context.after(() => { guideAccessActions = { ...guideAccessDefaults }; });
}

function guidePages() {
  return [{ id: "guide-1", title: "장비 소개" }, { id: "guide-2", title: "음원 관리" }];
}

test("admin overview guide section saves each choice at once, in click order, and falls back to the saved value on failure", async (context) => {
  const calls: string[] = [];
  let failNext = false;
  mockGuideAccess(context, {
    getStudentGuideAccess: async () => {
      calls.push("read");
      return { setting: "SELECTED", pageIds: ["guide-1"], pages: guidePages() };
    },
    setStudentGuideAccessSetting: async (studentId, setting) => {
      calls.push(`setting:${studentId}:${setting}`);
      return { ok: true };
    },
    setStudentGuideAccessPage: async (studentId, pageId, open) => {
      calls.push(`page:${studentId}:${pageId}:${open}`);
      if (!failNext) return { ok: true };
      failNext = false;
      return { ok: false, error: "가이드 페이지를 찾을 수 없습니다. 이미 삭제되었을 수 있습니다." };
    },
  });

  const root = await render(context, <OverviewTab
    studentId="student-1"
    modules={[]}
    lessons={[]}
    guideAccess={{ setting: "CLOSED", pageIds: [], pages: guidePages() }}
  />);
  const section = browser.document.querySelector('[aria-labelledby$="-guide-access-heading"]');
  assert.ok(section, "the guide section sits in the overview");
  const text = () => section.textContent ?? "";
  const group = section.querySelector('[role="radiogroup"]');
  assert.equal(browser.document.getElementById(group?.getAttribute("aria-labelledby") ?? "")?.textContent, "가이드 열람");
  const checked = () => [...section.querySelectorAll('[role="radio"]')].filter((radio) => radio.getAttribute("aria-checked") === "true").map((radio) => radio.textContent);
  const boxes = () => [...section.querySelectorAll('input[type="checkbox"]')] as unknown as HTMLInputElement[];
  assert.deepEqual(checked(), ["닫힘"]);
  assert.match(text(), /열람닫힘/u);
  assert.match(text(), /닫힘이면 학생 메뉴에 가이드가 보이지 않습니다\./u);
  assert.equal(boxes().length, 0, "the page list only opens for 선택");
  assert.doesNotMatch(text(), /저장됨/u);

  await press("전체");
  await settle();
  assert.deepEqual(calls, ["setting:student-1:ALL"]);
  assert.match(text(), /열람전체 · 2개 페이지/u);
  assert.match(text(), /나중에 만든 페이지도 함께 열립니다\./u);
  assert.match(section.querySelector('[role="status"]')?.textContent ?? "", /저장됨/u);

  await press("선택");
  await settle();
  assert.match(text(), /열람선택 · 2개 중 0개/u);
  assert.match(text(), /고른 페이지가 없으면 학생에게는 닫힘과 같습니다\./u);
  assert.equal(section.querySelector("legend")?.textContent, "열어 줄 페이지");
  assert.deepEqual(boxes().map((box) => [box.parentElement?.textContent, box.checked]), [["장비 소개", false], ["음원 관리", false]]);

  await act(async () => { boxes()[1].click(); });
  await settle();
  assert.deepEqual(calls.slice(1), ["setting:student-1:SELECTED", "page:student-1:guide-2:true"]);
  assert.match(text(), /열람선택 · 2개 중 1개/u);
  assert.doesNotMatch(text(), /닫힘과 같습니다/u);

  // 저장이 실패하면 서버에 저장된 값을 다시 읽어 화면을 맞추고 이유를 알린다.
  failNext = true;
  await act(async () => { boxes()[1].click(); });
  await settle();
  assert.deepEqual(calls.slice(3), ["page:student-1:guide-2:false", "read"]);
  assert.deepEqual(boxes().map((box) => box.checked), [true, false], "the screen follows what the server holds");
  assert.match(section.querySelector('[role="alert"]')?.textContent ?? "", /가이드 페이지를 찾을 수 없습니다/u);
  assert.doesNotMatch(section.querySelector('[role="status"]')?.textContent ?? "", /저장됨/u);
  await act(async () => root.render(<OverviewTab studentId="student-1" modules={[]} lessons={[]}
    guideAccess={{ setting: "ALL", pageIds: [], pages: guidePages().slice(0, 1) }} />));
  assert.match(text(), /열람전체 · 1개 페이지/u);
  assert.deepEqual(checked(), ["전체"]);
});

test("admin overview guide section keeps a failure and re-reads when the next choice is saved during the re-read", async (context) => {
  const calls: string[] = [];
  let holdNextRead = false;
  let releaseRead: (() => void) | null = null;
  const pages = guidePages();
  // 서버: '선택'으로 바꾸는 저장은 실패해 닫힘이 남고, 페이지 체크 저장은 성공한다.
  const serverPageIds = new Set<string>();
  mockGuideAccess(context, {
    getStudentGuideAccess: async () => {
      calls.push("read");
      if (holdNextRead) {
        holdNextRead = false;
        await new Promise<void>((resolve) => { releaseRead = resolve; });
      }
      return { setting: "CLOSED", pageIds: [...serverPageIds], pages };
    },
    setStudentGuideAccessSetting: async (studentId, setting) => {
      calls.push(`setting:${studentId}:${setting}`);
      return { ok: false, error: "가이드 열람 설정을 저장하지 못했습니다. 다시 시도해 주세요." };
    },
    setStudentGuideAccessPage: async (studentId, pageId, open) => {
      calls.push(`page:${studentId}:${pageId}:${open}`);
      if (open) serverPageIds.add(pageId);
      else serverPageIds.delete(pageId);
      return { ok: true };
    },
  });

  const root = await render(context, <OverviewTab studentId="student-1" modules={[]} lessons={[]} guideAccess={{ setting: "CLOSED", pageIds: [], pages }} />);
  const section = browser.document.querySelector('[aria-labelledby$="-guide-access-heading"]');
  assert.ok(section);
  const checked = () => [...section.querySelectorAll('[role="radio"]')].filter((radio) => radio.getAttribute("aria-checked") === "true").map((radio) => radio.textContent);
  const boxes = () => [...section.querySelectorAll('input[type="checkbox"]')] as unknown as HTMLInputElement[];

  // '선택' 저장이 실패해 서버 값을 다시 읽는 동안, 화면에 먼저 나타난 페이지를 체크한다.
  holdNextRead = true;
  await press("선택");
  await settle();
  assert.deepEqual(calls, ["setting:student-1:SELECTED", "read"]);
  await act(async () => root.render(<OverviewTab studentId="student-1" modules={[]} lessons={[]}
    guideAccess={{ setting: "CLOSED", pageIds: [], pages }} />));
  assert.deepEqual(checked(), ["선택"], "저장 중 받은 이전 서버 값으로 고른 항목을 덮지 않는다");
  await act(async () => { boxes()[0].click(); });
  await settle();
  assert.equal(section.querySelector('[role="status"]')?.textContent, "저장 중…");

  releaseRead!();
  await settle();
  assert.deepEqual(calls, ["setting:student-1:SELECTED", "read", "page:student-1:guide-1:true", "read"], "the later save ends with another re-read");
  assert.deepEqual(checked(), ["닫힘"], "the screen follows what the server holds");
  assert.match(section.querySelector('[role="alert"]')?.textContent ?? "", /가이드 열람 설정을 저장하지 못했습니다/u, "the first failure is still reported");
  assert.doesNotMatch(section.querySelector('[role="status"]')?.textContent ?? "", /저장됨/u);
});

test("guide page viewers panel opens selected students in click order, sends ALL and CLOSED students to the detail page, and follows the server on failure", async (context) => {
  const calls: string[] = [];
  let failNext = false;
  const server = new Map<string, { setting: "CLOSED" | "ALL" | "SELECTED"; open: boolean; openCount: number }>([
    ["student-a", { setting: "ALL", open: true, openCount: 3 }],
    ["student-b", { setting: "SELECTED", open: true, openCount: 2 }],
    ["student-c", { setting: "SELECTED", open: false, openCount: 0 }],
    ["student-d", { setting: "CLOSED", open: false, openCount: 0 }],
  ]);
  const names: Record<string, string> = { "student-a": "학생 A", "student-b": "학생 B", "student-c": "학생 C", "student-d": "학생 D" };
  const snapshot = () => ({
    pageId: "guide-1",
    totalPages: 3,
    students: [...server].map(([studentId, value]) => ({
      studentId, name: names[studentId]!, setting: value.setting, canView: value.open, openCount: value.openCount,
    })),
  });
  mockGuideAccess(context, {
    getGuidePageViewers: async (pageId) => { calls.push(`read:${pageId}`); return snapshot(); },
    setStudentGuideAccessPage: async (studentId, pageId, open) => {
      calls.push(`page:${studentId}:${pageId}:${open}`);
      if (failNext) {
        failNext = false;
        return { ok: false, error: "가이드 페이지를 찾을 수 없습니다. 이미 삭제되었을 수 있습니다." };
      }
      const current = server.get(studentId)!;
      server.set(studentId, { ...current, open, openCount: current.openCount + (open ? 1 : -1) });
      return { ok: true };
    },
  });

  await render(context, <GuidePageViewers pageTitle="장비 소개" initial={snapshot()} />);
  assert.equal(button("열람 학생 2명").getAttribute("aria-haspopup"), "dialog");
  await press("열람 학생 2명");
  assert.deepEqual(calls, ["read:guide-1"], "the panel reads the latest list when it opens");
  const dialog = browser.document.querySelector('[role="dialog"]');
  assert.ok(dialog);
  assert.equal(dialog.querySelector("h2")?.textContent, "이 페이지를 볼 수 있는 학생");
  assert.equal(dialog.querySelector("p")?.textContent, "장비 소개 · 학생 4명 중 2명");
  assert.equal(dialog.querySelector("legend")?.textContent, "선택 학생 · 체크하면 이 페이지가 열립니다");
  const rows = () => [...dialog.querySelectorAll("label")].map((row) => [row.textContent, (row.querySelector("input") as unknown as HTMLInputElement).checked]);
  assert.deepEqual(rows(), [["학생 B3개 중 2개 열림", true], ["학생 C3개 중 0개 열림 · 닫힘과 같음", false]]);
  const others = [...dialog.querySelectorAll("li")];
  assert.deepEqual(others.map((row) => row.textContent), ["✓학생 A전체학생 상세 →", "–학생 D닫힘학생 상세 →"]);
  assert.deepEqual(
    others.map((row) => [row.querySelector("a")?.getAttribute("href"), row.querySelector("a")?.getAttribute("aria-label")]),
    [["/dashboard/admin/students/student-a?tab=overview", "학생 A 학생 상세"], ["/dashboard/admin/students/student-d?tab=overview", "학생 D 학생 상세"]],
  );
  assert.equal(dialog.querySelectorAll('input[type="checkbox"]').length, 2, "ALL and CLOSED students have no checkbox here");

  await act(async () => { (dialog.querySelectorAll('input[type="checkbox"]')[1] as unknown as HTMLInputElement).click(); });
  await settle();
  assert.deepEqual(calls.slice(1), ["page:student-c:guide-1:true"]);
  assert.deepEqual(rows()[1], ["학생 C3개 중 1개 열림", true]);
  assert.equal(dialog.querySelector("p")?.textContent, "장비 소개 · 학생 4명 중 3명");
  assert.equal(dialog.querySelector('[role="status"]')?.textContent, "저장됨");
  assert.equal(button("열람 학생 3명").getAttribute("aria-expanded"), "true");

  // 저장이 실패하면 서버에 저장된 값을 다시 읽어 화면을 맞추고 이유를 알린다.
  failNext = true;
  await act(async () => { (dialog.querySelectorAll('input[type="checkbox"]')[0] as unknown as HTMLInputElement).click(); });
  await settle();
  assert.deepEqual(calls.slice(2), ["page:student-b:guide-1:false", "read:guide-1"]);
  assert.deepEqual(rows()[0], ["학생 B3개 중 2개 열림", true], "the panel follows what the server holds");
  assert.match(dialog.querySelector('[role="alert"]')?.textContent ?? "", /가이드 페이지를 찾을 수 없습니다/u);
  assert.equal(dialog.querySelector('[role="status"]')?.textContent, "");

  await escape();
  assert.equal(browser.document.querySelector('[role="dialog"]'), null);
  assert.equal(browser.document.activeElement?.textContent, "열람 학생 3명", "closing returns focus to the header button");
});

test("guide page viewers panel still reports a failed save when another student is checked while it re-reads", async (context) => {
  const calls: string[] = [];
  let failNext = false;
  let holdNextRead = false;
  let releaseRead: (() => void) | null = null;
  const server = new Map<string, { open: boolean; openCount: number }>([
    ["student-b", { open: true, openCount: 2 }],
    ["student-c", { open: false, openCount: 0 }],
  ]);
  const names: Record<string, string> = { "student-b": "학생 B", "student-c": "학생 C" };
  const snapshot = () => ({
    pageId: "guide-1",
    totalPages: 3,
    students: [...server].map(([studentId, value]) => ({
      studentId, name: names[studentId]!, setting: "SELECTED" as const, canView: value.open, openCount: value.openCount,
    })),
  });
  mockGuideAccess(context, {
    getGuidePageViewers: async (pageId) => {
      calls.push(`read:${pageId}`);
      if (holdNextRead) {
        holdNextRead = false;
        await new Promise<void>((resolve) => { releaseRead = resolve; });
      }
      return snapshot();
    },
    setStudentGuideAccessPage: async (studentId, pageId, open) => {
      calls.push(`page:${studentId}:${pageId}:${open}`);
      if (failNext) {
        failNext = false;
        return { ok: false, error: "가이드 페이지를 찾을 수 없습니다. 이미 삭제되었을 수 있습니다." };
      }
      const current = server.get(studentId)!;
      server.set(studentId, { open, openCount: current.openCount + (open ? 1 : -1) });
      return { ok: true };
    },
  });

  await render(context, <GuidePageViewers pageTitle="장비 소개" initial={snapshot()} />);
  await press("열람 학생 1명");
  const dialog = browser.document.querySelector('[role="dialog"]');
  assert.ok(dialog);
  const boxes = () => [...dialog.querySelectorAll('input[type="checkbox"]')] as unknown as HTMLInputElement[];

  // 학생 B 저장이 실패해 서버 값을 다시 읽는 동안 학생 C를 체크한다.
  failNext = true;
  holdNextRead = true;
  await act(async () => { boxes()[0].click(); });
  await settle();
  await act(async () => { boxes()[1].click(); });
  await settle();
  assert.deepEqual(calls.slice(1), ["page:student-b:guide-1:false", "read:guide-1"], "the next save waits for the re-read");
  assert.equal(dialog.querySelector('[role="status"]')?.textContent, "저장 중…");

  releaseRead!();
  await settle();
  assert.deepEqual(calls.slice(1), [
    "page:student-b:guide-1:false",
    "read:guide-1",
    "page:student-c:guide-1:true",
    "read:guide-1",
  ]);
  assert.match(dialog.querySelector('[role="alert"]')?.textContent ?? "", /가이드 페이지를 찾을 수 없습니다/u, "B's failure is still reported");
  assert.equal(dialog.querySelector('[role="status"]')?.textContent, "");
  assert.deepEqual(boxes().map((box) => box.checked), [true, true], "the panel follows what the server holds");
});

test("guide page viewers panel says when there are no students yet", async (context) => {
  mockGuideAccess(context, { getGuidePageViewers: async () => ({ pageId: "guide-1", totalPages: 1, students: [] }) });
  await render(context, <GuidePageViewers pageTitle="장비 소개" initial={{ pageId: "guide-1", totalPages: 1, students: [] }} />);
  await press("열람 학생 0명");
  const dialog = browser.document.querySelector('[role="dialog"]');
  assert.equal(dialog?.querySelector("p")?.textContent, "장비 소개");
  assert.match(dialog?.textContent ?? "", /아직 학생이 없습니다\./u);
  assert.equal(dialog?.querySelector("fieldset"), null);
});

function overviewModules() {
  return [
    { id: "module-1", weekNum: 1, title: "장비와 신호 흐름", isCompleted: true },
    { id: "module-2", weekNum: 2, title: "BPM 매칭", isCompleted: false },
  ];
}

function overviewAccountProps() {
  return { referenceTime: new Date("2026-10-26T03:00:00.000Z"), calendarFeedIssuedAt: new Date("2026-10-14T01:00:00.000Z"), account: { kind: "temporary" as const } };
}

test("admin overview shows the curriculum ledger with its progress count only when the switch is on", async (context) => {
  await render(context, <OverviewTab
    studentId="student-1"
    showCurriculum
    modules={overviewModules()}
    lessons={[]}
  />);
  const heading = browser.document.querySelector('[id$="-curriculum-heading"]');
  assert.match(heading?.textContent ?? "", /커리큘럼\s*1 \/ 2/u);
});

test("admin overview gathers account rows first, keeps each issue button in order, and orders lessons next → later → past", async (context) => {
  await render(context, <OverviewTab
    studentId="student-1"
    {...overviewAccountProps()}
    modules={overviewModules()}
    lessons={[
      { id: "lesson-past", scheduledAt: new Date("2026-10-21T10:00:00.000Z") },
      { id: "lesson-later", scheduledAt: new Date("2026-11-04T10:00:00.000Z") },
      { id: "lesson-next", scheduledAt: new Date("2026-10-28T10:00:00.000Z") },
    ]}
  />);
  // 커리큘럼은 숨김 스위치가 꺼져 있으면 그리지 않는다. 켠 상태는 아래 테스트가 확인한다.
  assert.equal(browser.document.querySelector('[id$="-curriculum-heading"]'), null);
  assert.doesNotMatch(browser.document.body.textContent ?? "", /커리큘럼|모듈 추가|장비와 신호 흐름/u);
  const lessonRows = [...browser.document.querySelectorAll('[aria-labelledby$="-lessons-heading"] li')].map((row) => row.textContent ?? "");
  assert.deepEqual(lessonRows.map((text) => text.slice(0, 15)), ["10.28 (수) 19:00", "11.04 (수) 19:00", "10.21 (수) 19:00"]);
  assert.match(lessonRows[0], /다음 레슨/u);
  assert.match(lessonRows[2], /지난 레슨/u);
});

test("admin overview mixes connected calendar events into upcoming lessons without a delete button", async (context) => {
  const referenceTime = new Date("2026-10-26T03:00:00.000Z");
  await render(context, <OverviewTab
    studentId="student-1"
    referenceTime={referenceTime}
    modules={[]}
    lessons={[
      { id: "lesson-past", scheduledAt: new Date("2026-10-21T10:00:00.000Z") },
      { id: "lesson-later", scheduledAt: new Date("2026-11-04T10:00:00.000Z") },
    ]}
    connectedLessons={[
      { id: "GOOGLE:a", title: "정기 수업", scheduledAt: new Date("2026-10-31T05:00:00.000Z"), sourceLabel: "Google Calendar" },
    ]}
  />);
  const rows = [...browser.document.querySelectorAll('[aria-labelledby$="-lessons-heading"] li')];
  assert.deepEqual(rows.map((row) => (row.textContent ?? "").slice(0, 15)), ["10.31 (토) 14:00", "11.04 (수) 19:00", "10.21 (수) 19:00"]);
  assert.match(rows[0].textContent ?? "", /다음 레슨 · 정기 수업 · Google Calendar/u);
  assert.equal(rows[0].querySelector("button"), null);
  assert.ok(rows[1].querySelector('button[aria-label$="레슨 삭제"]'));
});

test("admin overview account rows keep their order", async (context) => {
  await render(context, <OverviewTab
    studentId="student-1"
    {...overviewAccountProps()}
    modules={[]}
    lessons={[]}
  />);

  const account = browser.document.querySelector('[aria-labelledby$="-account-heading"] > div:last-of-type');
  assert.ok(account);
  const order = (element: { className: string }) => element.className.split(/\s+/u).find((name) => /^order-\d$/u.test(name));
  const children = [...account.children];
  const rowFor = (label: string) => children.find((child) => child.tagName === "P" && child.textContent?.startsWith(label));
  assert.equal(order(rowFor("가입")!), "order-1");
  assert.match(rowFor("가입")?.textContent ?? "", /임시 비밀번호를 학생이 아직 바꾸지 않았습니다/u);
  const actionOrder = children.filter((child) => child.querySelector("button")).map((child) => [child.querySelector("button")?.textContent, order(child)]);
  assert.deepEqual(actionOrder, [["임시 비밀번호 다시 발급", "order-2"]], "tab order follows the visual button order");
  // 구독 URL은 계정이 아니라 캘린더 구역의 "캘린더 내보내기"에 있다(IA-04). 오른쪽 구역 순서는 계정 → 캘린더 → 가이드 열람.
  const calendar = browser.document.querySelector('[aria-labelledby$="-calendar-heading"]');
  assert.match(calendar?.textContent ?? "", /캘린더 동기화.*레슨 캘린더 가져오기.*캘린더 내보내기.*구독 URL10월 14일 발급 · 사용 중/u);
  assert.equal(calendar?.querySelector("button")?.textContent, "구독 URL 다시 발급");

  await press("레슨 예약");
  assert.equal(browser.document.activeElement, browser.document.querySelector('input[name="scheduledAt"]'), "the revealed form takes focus");
  await act(async () => {
    browser.document.activeElement?.dispatchEvent(new browser.KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
  });
  await act(async () => { await new Promise((resolve) => browser.requestAnimationFrame(() => resolve(undefined))); });
  assert.equal(browser.document.querySelector('input[name="scheduledAt"]'), null);
  assert.equal(browser.document.activeElement, button("레슨 예약"), "Esc returns focus to the add button");
});

test("학생 개요 캘린더 구역은 이 학생으로 대상을 고정해 캘린더를 연결하고, 계정이 없으면 동기화 화면으로 보낸다(IA-01)", async (context) => {
  const saved: FormData[] = [];
  const connection = { id: "conn-1", provider: "GOOGLE" as const, accountLabel: "stann@example.test", status: "ACTIVE" as const, mapping: null };
  const sync = { availability: { encryptionConfigured: true, googleConfigured: true }, connections: [connection], lessonCalendarProvider: "ICLOUD" as const };
  const mapped = { ...sync, connections: [{ ...connection, mapping: { id: "m-1", remoteCalendarName: "김학생 레슨", lastSyncedAt: null, lastError: null } }] };
  portalMocks.calendarSyncTarget = async () => mapped;
  portalMocks.saveCalendarMapping = async (_previous, data) => { saved.push(data); return { success: "캘린더를 연결하고 첫 동기화를 마쳤습니다." }; };
  context.after(() => {
    portalMocks.calendarSyncTarget = async () => ({ ...sync, connections: [], lessonCalendarProvider: null });
    portalMocks.saveCalendarMapping = async () => ({ success: "" });
  });
  const root = await render(context, <OverviewTab studentId="student-1" studentName="김학생" calendarSync={sync} modules={[]} lessons={[]} />);
  const calendar = () => browser.document.querySelector('[aria-labelledby$="-calendar-heading"]')?.textContent ?? "";
  assert.match(calendar(), /iCloud 캘린더 연결됨/u, "레슨 캘린더 가져오기는 제공자 이름만 보인다");
  await press("캘린더 연결");
  assert.equal(browser.document.querySelector("select[name=target]"), null, "대상은 고르지 않는다");
  await press("캘린더 목록 불러오기");
  const select = browser.document.querySelector("select[name=remoteCalendarId]");
  assert.ok(select instanceof browser.HTMLSelectElement);
  await act(async () => {
    select.value = "cal-1";
    select.dispatchEvent(new browser.Event("change", { bubbles: true }));
  });
  await press("저장하고 동기화");
  await settle();
  assert.equal(saved.length, 1);
  assert.equal(saved[0].get("target"), "student:student-1");
  assert.equal(saved[0].get("connectionId"), "conn-1");
  assert.match(calendar(), /김학생 레슨 · 아직 동기화 전/u, "저장 뒤 이 학생 상태만 다시 읽는다");

  await act(async () => root.render(<OverviewTab key="none" studentId="student-1" calendarSync={{ ...sync, connections: [] }} modules={[]} lessons={[]} />));
  const link = [...browser.document.querySelectorAll("a")].find((anchor) => anchor.textContent?.includes("먼저 캘린더 동기화에서 계정 연결"));
  assert.equal(link?.getAttribute("href"), "/dashboard/admin/calendar-sync");
});

test("그룹 해제는 창 안 확인을 거치고, 쓰이는 그룹 노트가 남아 막히면 그 개수를 알리며, 저장·해제 결과는 목록 위 한 줄로 남긴다", async (context) => {
  const removals: string[] = [];
  removeGroup = async (groupId) => {
    removals.push(groupId);
    return removals.length === 1
      ? { ok: false, error: "그룹 노트 3개가 아직 쓰이고 있어 해제할 수 없습니다. 그룹 노트를 휴지통에 넣은 뒤 해제해 주세요(휴지통 노트는 그대로 보존됩니다)." }
      : { ok: true };
  };
  saveGroup = async () => ({ ok: true, id: "group-1" });
  context.after(() => {
    removeGroup = async () => ({ ok: true });
    saveGroup = async () => ({ ok: true });
  });
  const group = { id: "group-1", name: "화요일반", memberIds: ["student-1", "student-2"] };
  const students = [{ id: "student-1", label: "김학생" }, { id: "student-2", label: "이학생" }];
  function GroupScreen() {
    const [open, setOpen] = useState(true);
    const [notice, setNotice] = useState<string | null>(null);
    const noticeRef = useRef<HTMLParagraphElement>(null);
    return (
      <div>
        <p ref={noticeRef} role="status" tabIndex={-1} data-testid="group-notice">{notice ?? ""}</p>
        <button type="button" onClick={() => setOpen(true)}>그룹 다시 열기</button>
        {open ? (
          <LessonGroupDialog
            open
            onOpenChange={setOpen}
            group={group}
            groups={[group]}
            students={students}
            onDone={setNotice}
            focusAfterDissolve={() => noticeRef.current?.focus()}
          />
        ) : null}
      </div>
    );
  }
  await render(context, <GroupScreen />);
  const dialog = () => browser.document.querySelector('[role="dialog"]');
  const notice = () => browser.document.querySelector('[data-testid="group-notice"]');

  // 저장은 바로 하고 결과를 목록 위에 남긴다.
  await press("저장");
  assert.equal(dialog(), null);
  assert.equal(notice()?.textContent, "화요일반을 저장했습니다.");
  await press("그룹 다시 열기");

  // "그룹 해제"는 바로 실행하지 않고 창 안에 확인을 펼친다. 초점은 확인의 취소에서 시작한다.
  await press("그룹 해제");
  assert.equal(removals.length, 0);
  assert.equal(button("그룹 해제").getAttribute("aria-expanded"), "true");
  const panel = () => dialog()?.querySelector('[role="group"]');
  assert.equal(
    panel()?.querySelector("p")?.textContent,
    "화요일반을 해제할까요? 멤버의 레슨·과제·노트는 학생별로 그대로 남고, 그룹 캘린더 연결(Google·iCloud)은 풀립니다. 휴지통의 그룹 노트는 30일 보존 기간 동안 그룹 휴지통에 남습니다.",
  );
  assert.equal(browser.document.activeElement?.textContent, "취소");
  assert.ok(panel()?.contains(browser.document.activeElement));

  // 확인에서 누른 Esc는 창이 아니라 확인만 닫는다.
  await act(async () => {
    // 브라우저의 keydown처럼 취소할 수 있는 이벤트로 보낸다(창은 취소된 Esc를 무시한다).
    browser.document.activeElement?.dispatchEvent(new browser.KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true }));
  });
  await settle();
  assert.ok(dialog(), "창은 열려 있다");
  assert.equal(panel(), null);
  assert.equal(browser.document.activeElement?.textContent, "그룹 해제");

  // 휴지통 밖 그룹 노트가 남아 막히면 개수를 알리고 창은 그대로 둔다(휴지통 노트는 해제를 막지 않는다, 0039).
  await press("그룹 해제");
  await press("해제");
  assert.deepEqual(removals, ["group-1"]);
  assert.equal(
    dialog()?.querySelector('[role="alert"]')?.textContent,
    "그룹 노트 3개가 아직 쓰이고 있어 해제할 수 없습니다. 그룹 노트를 휴지통에 넣은 뒤 해제해 주세요(휴지통 노트는 그대로 보존됩니다).",
  );
  assert.equal(panel(), null, "확인은 닫힌다");

  // 해제하면 창을 닫고, 사라질 그룹 줄 대신 결과 줄로 초점을 옮긴다.
  await press("그룹 해제");
  await press("해제");
  await settle();
  assert.deepEqual(removals, ["group-1", "group-1"]);
  assert.equal(dialog(), null);
  assert.equal(notice()?.textContent, "화요일반을 해제했습니다.");
  assert.equal(browser.document.activeElement, notice());

  group.memberIds = ["student-1"];
  await press("그룹 다시 열기");
  await fill("lesson-group-name", "화요 저녁반");
  await press("저장");
  assert.equal(notice()?.textContent, "화요 저녁반을 저장했습니다.");
});

test("수강 종료는 취소 우선 확인을 거치고, 성공하면 이동한 학생 목록에 결과 안내를 한 번 남긴다", async (context) => {
  const archived: string[] = [];
  let outcome: "error" | "redirect" | "throw" = "error";
  archiveAction = async (studentId) => {
    archived.push(studentId);
    if (outcome === "redirect") {
      throw Object.assign(new Error("NEXT_REDIRECT"), { digest: "NEXT_REDIRECT;push;/dashboard/admin?section=students;303;" });
    }
    if (outcome === "throw") throw new Error("network");
    return { ok: false, error: "이미 수강을 종료했거나 찾을 수 없는 학생입니다. 학생 목록을 새로 고쳐 주세요." };
  };
  context.after(() => {
    archiveAction = async () => ({ ok: false, error: "테스트 미설정" });
    flashNotice.clearFlashNotice(flashNotice.STUDENT_LIST_NOTICE_KEY);
  });
  const confirmButton = () => {
    const found = browser.document.querySelector('[role="group"] button[aria-describedby]');
    assert.ok(found instanceof browser.HTMLButtonElement, "확인 영역의 수강 종료 버튼");
    return found;
  };
  const confirmArchive = async () => {
    await press("수강 종료");
    await act(async () => confirmButton().click());
    await settle();
  };
  const alertText = () => browser.document.querySelector('[role="alert"]')?.textContent ?? null;
  const notice = () => flashNotice.peekFlashNotice(flashNotice.STUDENT_LIST_NOTICE_KEY);

  await render(context, <StudentArchiveControl studentId="student-1" studentName="김학생" />);
  assert.match(browser.document.body.textContent ?? "", /기록은 남고 언제든 복원할 수 있습니다/u);
  await press("수강 종료");
  assert.deepEqual(archived, [], "첫 누름은 확인만 연다");
  assert.equal(browser.document.activeElement?.textContent, "취소");
  assert.match(browser.document.body.textContent ?? "", /김학생의 수강을 종료할까요\? 모든 기기에서 로그아웃되고/u);
  assert.equal(button("수강 종료").getAttribute("aria-expanded"), "true");
  await press("취소");
  assert.equal(browser.document.querySelector('[role="group"]'), null);
  assert.equal(browser.document.activeElement?.textContent, "수강 종료", "닫으면 연 버튼으로 초점이 돌아온다");

  await confirmArchive();
  assert.deepEqual(archived, ["student-1"]);
  assert.match(alertText() ?? "", /이미 수강을 종료했거나/u, "서버가 거절한 이유를 보인다");
  assert.equal(notice(), null, "실패하면 목록 안내를 남기지 않는다");

  outcome = "throw";
  await confirmArchive();
  assert.match(alertText() ?? "", /수강을 종료하지 못했습니다/u);
  assert.equal(notice(), null);

  outcome = "redirect";
  await confirmArchive();
  assert.equal(alertText(), null, "redirect는 실패가 아니라 이동이다");
  assert.equal(notice(), "김학생의 수강을 종료했습니다.", "이동한 학생 목록이 처음 그릴 때 읽는다");
});

test("예정 레슨이 남은 학생의 수강 종료 확인은 '예정 레슨 N개도 지우기'를 켠 채 열고, 고른 대로 보내고 결과를 안내한다", async (context) => {
  const calls: [string, boolean | undefined][] = [];
  archiveAction = async (studentId, deleteUpcomingLessons) => {
    calls.push([studentId, deleteUpcomingLessons]);
    throw Object.assign(new Error("NEXT_REDIRECT"), { digest: "NEXT_REDIRECT;push;/dashboard/admin?section=students;303;" });
  };
  context.after(() => {
    archiveAction = async () => ({ ok: false, error: "테스트 미설정" });
    flashNotice.clearFlashNotice(flashNotice.STUDENT_LIST_NOTICE_KEY);
  });
  const checkbox = () => {
    const found = browser.document.querySelector('[role="group"] input[type="checkbox"]');
    assert.ok(found instanceof browser.HTMLInputElement, "확인 안의 예정 레슨 지우기 칸");
    return found;
  };
  const confirmButton = () => {
    const found = browser.document.querySelector('[role="group"] button[aria-describedby]');
    assert.ok(found instanceof browser.HTMLButtonElement);
    return found;
  };
  const notice = () => flashNotice.peekFlashNotice(flashNotice.STUDENT_LIST_NOTICE_KEY);

  await render(
    context,
    <StudentArchiveControl
      studentId="student-1"
      studentName="김학생"
      upcomingLessons={{
        count: 4,
        preview: [
          { key: "l-1", label: "11.25 (화) 19:00", group: true },
          { key: "l-2", label: "12.02 (화) 19:00", group: false },
          { key: "l-3", label: "12.09 (화) 19:00", group: false },
        ],
        hasGroupLesson: true,
      }}
    />,
  );
  assert.equal(browser.document.querySelector('input[type="checkbox"]'), null, "확인을 열기 전에는 없다");
  await press("수강 종료");
  assert.equal(checkbox().checked, true, "기본은 켬");
  assert.equal(browser.document.activeElement?.textContent, "취소", "초점은 여전히 취소");
  const label = checkbox().closest("label")?.textContent ?? "";
  assert.match(label, /^예정 레슨 4개도 지우기/u);
  assert.match(label, /11\.25 \(화\) 19:00 그룹레슨 · 12\.02 \(화\) 19:00 · 12\.09 \(화\) 19:00 외 1개\. 학생 일정과 구독 캘린더에서도 사라집니다\. 그룹레슨은 김학생 몫만 지웁니다\./u);

  await act(async () => confirmButton().click());
  await settle();
  assert.deepEqual(calls, [["student-1", true]]);
  assert.equal(notice(), "김학생의 수강을 종료했습니다. 예정 레슨 4개를 지웠습니다.");

  // 끄고 종료하면 레슨은 남기고, 다시 열면 기본(켬)으로 돌아온다.
  flashNotice.clearFlashNotice(flashNotice.STUDENT_LIST_NOTICE_KEY);
  assert.equal(browser.document.querySelector('[role="group"]'), null, "보낸 뒤 확인은 닫힌다");
  await press("수강 종료");
  await act(async () => checkbox().click());
  assert.equal(checkbox().checked, false);
  await press("취소");
  await press("수강 종료");
  assert.equal(checkbox().checked, true, "확인을 다시 열면 켬으로 돌아온다");
  await act(async () => checkbox().click());
  await act(async () => confirmButton().click());
  await settle();
  assert.deepEqual(calls[1], ["student-1", false]);
  assert.equal(notice(), "김학생의 수강을 종료했습니다. 예정 레슨 4개는 남겨 두었고 복원하면 다시 보입니다.");
});

test("학생 삭제는 삭제할 수 있는 가입 전 학생에게만 보이고, 위험 색 확인을 거쳐 이동한 목록에 결과 안내를 남긴다", async (context) => {
  const deleted: string[] = [];
  let outcome: "error" | "redirect" = "error";
  deleteAction = async (studentId) => {
    deleted.push(studentId);
    if (outcome === "redirect") {
      throw Object.assign(new Error("NEXT_REDIRECT"), { digest: "NEXT_REDIRECT;push;/dashboard/admin?section=students;303;" });
    }
    return { ok: false, error: "가입했거나 기록이 생겨 삭제하지 않았습니다. 수강 종료를 쓰세요." };
  };
  context.after(() => {
    deleteAction = async () => ({ ok: false, error: "테스트 미설정" });
    flashNotice.clearFlashNotice(flashNotice.STUDENT_LIST_NOTICE_KEY);
  });
  const text = () => browser.document.body.textContent ?? "";
  const notice = () => flashNotice.peekFlashNotice(flashNotice.STUDENT_LIST_NOTICE_KEY);

  // 가입한 학생은 아무것도 그리지 않고, 가입 전인데 지울 수 없으면 버튼 대신 이유만 보인다.
  const renderOnly = async (deletion: Parameters<typeof StudentDeleteControl>[0]["deletion"]) => {
    const root = await render(context, <StudentDeleteControl studentId="student-1" studentName="김학생" deletion={deletion} />);
    const seen = { text: text(), hasButton: browser.document.querySelector("button") !== null };
    await act(async () => root.unmount());
    return seen;
  };
  assert.deepEqual(await renderOnly({ kind: "signed-up" }), { text: "", hasButton: false });
  const records = await renderOnly({ kind: "has-records" });
  assert.equal(records.hasButton, false);
  assert.match(records.text, /기록이 있어 삭제할 수 없습니다\. 기록을 남기려면 수강 종료를 쓰세요/u);
  const group = await renderOnly({ kind: "in-group", groupName: "화요반" });
  assert.equal(group.hasButton, false);
  assert.match(group.text, /그룹 '화요반'에 속해 있어 삭제할 수 없습니다\. 그룹에서 뺀 뒤 삭제하세요/u);

  await render(context, <StudentDeleteControl studentId="student-1" studentName="김학생" deletion={{ kind: "deletable" }} />);
  assert.match(text(), /가입 전이고 기록이 없어 삭제할 수 있습니다\. 삭제하면 되돌릴 수 없습니다/u);
  await press("학생 삭제");
  assert.deepEqual(deleted, [], "첫 누름은 확인만 연다");
  assert.equal(browser.document.activeElement?.textContent, "취소");
  const panel = browser.document.querySelector('[role="group"]');
  assert.ok(panel?.className.includes("bg-destructive-muted"), "되돌릴 수 없는 일이라 위험 면");
  assert.match(text(), /김학생을 삭제할까요\? 계정과 가입 링크, 발급한 캘린더 구독 URL과 가이드 공개 설정이 함께 지워지고 되돌릴 수 없습니다/u);
  await press("취소");
  assert.equal(browser.document.activeElement?.textContent, "학생 삭제", "닫으면 연 버튼으로 초점이 돌아온다");

  await press("학생 삭제");
  await act(async () => button("삭제").click());
  await settle();
  assert.deepEqual(deleted, ["student-1"]);
  assert.match(browser.document.querySelector('[role="alert"]')?.textContent ?? "", /가입했거나 기록이 생겨 삭제하지 않았습니다/u);
  assert.equal(notice(), null, "실패하면 목록 안내를 남기지 않는다");

  outcome = "redirect";
  await press("학생 삭제");
  await act(async () => button("삭제").click());
  await settle();
  assert.equal(browser.document.querySelector('[role="alert"]'), null, "redirect는 실패가 아니라 이동이다");
  assert.equal(notice(), "김학생을 삭제했습니다.");
});

test("수강 종료한 학생은 확인 없이 바로 복원하고, 사라진 버튼 대신 결과 안내로 초점을 옮긴다", async (context) => {
  const restored: string[] = [];
  restoreAction = async (studentId) => {
    restored.push(studentId);
    return studentId === "student-2"
      ? { ok: true, name: "정학생" }
      : { ok: false, error: "이미 복원했거나 찾을 수 없는 학생입니다. 목록을 새로 고쳐 주세요." };
  };
  context.after(() => { restoreAction = async () => ({ ok: false, error: "테스트 미설정" }); });

  await render(context, <ArchivedStudentsClient students={[
    { id: "student-2", name: "정학생", email: "jung@example.com", archivedLabel: "11.18" },
    { id: "student-3", name: "student3@example.com", email: "student3@example.com", archivedLabel: "11.02" },
  ]} />);
  assert.match(browser.document.body.textContent ?? "", /2명 · 로그인할 수 없고 학생 목록·선택지에 보이지 않습니다/u);
  assert.equal(
    [...browser.document.querySelectorAll("a")].find((link) => link.textContent === "학생")?.getAttribute("href"),
    "/dashboard/admin?section=students",
  );
  await press("정학생 복원");
  assert.deepEqual(restored, ["student-2"], "확인 없이 바로 복원한다");
  const message = browser.document.querySelector('[aria-live="polite"] p');
  assert.equal(message?.textContent, "정학생을 복원했습니다. 다시 로그인할 수 있습니다.");
  assert.equal(browser.document.activeElement, message, "누른 행이 목록에서 빠지므로 결과 안내로 초점을 옮긴다");

  await press("student3@example.com 복원");
  assert.equal(browser.document.querySelector('[aria-live="polite"] p'), null);
  assert.match(browser.document.querySelector('[role="alert"]')?.textContent ?? "", /이미 복원했거나/u);
});

test("수강 종료한 학생 이름은 보기 전용 상세로 가고, 상세는 줄을 그 자리에서 펼치며 복원하면 학생 상세로 옮긴다", async (context) => {
  await render(context, <ArchivedStudentsClient students={[
    { id: "student-2", name: "정학생", email: "jung@example.com", archivedLabel: "11.18" },
  ]} />);
  const detailLinks = [...browser.document.querySelectorAll('a[href="/dashboard/admin/students/archived/student-2"]')];
  assert.equal(detailLinks.length, 2, "휴대폰 줄과 넓은 화면 이름이 같은 상세로 간다");
  for (const link of detailLinks) {
    assert.equal(link.querySelector("button"), null, "링크 안에 복원 버튼을 넣지 않는다");
    assert.match(link.textContent ?? "", /정학생/u);
  }
  await act(async () => browser.document.body.replaceChildren());

  const restored: string[] = [];
  restoreAction = async (studentId) => {
    restored.push(studentId);
    return restored.length === 1
      ? { ok: false, error: "이미 복원했거나 찾을 수 없는 학생입니다. 목록을 새로 고쳐 주세요." }
      : { ok: true, name: "정학생" };
  };
  context.after(() => { restoreAction = async () => ({ ok: false, error: "테스트 미설정" }); });
  routerReplacements.length = 0;
  await render(context, (
    <div>
      <ArchivedStudentBanner studentId="student-2" name="정학생" archivedLabel="11.18" />
      <ul>
        <ArchivedRecordRow title="15번째 수업" meta="11.11"><p>트랙 07</p></ArchivedRecordRow>
      </ul>
    </div>
  ));
  const note = browser.document.querySelector('[role="note"]');
  assert.equal(note?.textContent?.replace(/\s+/gu, " ").trim(), "수강 종료 · 보기 전용 · 11.18 종료. 로그인할 수 없고 고칠 수 없습니다.복원");
  assert.equal(browser.document.querySelectorAll("textarea, input, [contenteditable]").length, 0, "고칠 칸이 없다");

  const row = browser.document.querySelector("li > button[aria-expanded]");
  assert.ok(row instanceof browser.HTMLButtonElement);
  assert.equal(row.textContent, "15번째 수업11.11");
  assert.equal(row.getAttribute("aria-expanded"), "false");
  assert.equal(browser.document.body.textContent?.includes("트랙 07"), false);
  await act(async () => row.click());
  assert.equal(row.getAttribute("aria-expanded"), "true");
  const body = browser.document.getElementById(row.getAttribute("aria-controls") ?? "");
  assert.ok(body instanceof browser.HTMLElement);
  assert.equal(body.hidden, false);
  assert.equal(body.textContent, "트랙 07");
  await act(async () => row.click());
  assert.equal(body.hidden, true, "다시 누르면 접는다");

  await press("정학생 복원");
  await settle();
  assert.match(browser.document.querySelector('[role="alert"]')?.textContent ?? "", /이미 복원했거나/u);
  assert.deepEqual(routerReplacements, []);
  await press("정학생 복원");
  await settle();
  assert.deepEqual(restored, ["student-2", "student-2"]);
  assert.deepEqual(routerReplacements, ["/dashboard/admin/students/student-2"], "복원하면 다시 고칠 수 있는 학생 상세로 옮긴다");
});
