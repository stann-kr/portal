import assert from "node:assert/strict";
import { test } from "node:test";
import { act } from "react";
import { createAccountAssignmentDraftSyncStorageKey } from "@/lib/local-owner-keys";
import { createDocumentDraftKey, createFormDraftDataSignature, serializeFormDraft } from "@/lib/form-draft";
import { LiveAnnouncer } from "@/components/ui/live-announcer";
import {
  browser, TimelineFeedback, AssignmentView, AssignmentDetailClient, reviewControls, AssignmentTaskForm,
  AssignmentRecurrenceForm, routerReplacements, settle, render, button, press, feedbackField, fill,
  inputValue, bindPortalMocks, portalMocks,
} from "./portal-interaction-fixture";

let {
  saveAssignment, loadAssignments, removeAssignment, editFreeSubmission, saveFeedback, editFeedback,
  markReviewed, saveTaskSubmission, createTask, updateTask, updateRecurrence, createRecurrence,
  loadTasks, getAccountDraft, saveAccountDraft,
} = portalMocks;
bindPortalMocks({
  saveAssignment: { get: () => saveAssignment, set: (value) => { saveAssignment = value; } },
  loadAssignments: { get: () => loadAssignments, set: (value) => { loadAssignments = value; } },
  removeAssignment: { get: () => removeAssignment, set: (value) => { removeAssignment = value; } },
  editFreeSubmission: { get: () => editFreeSubmission, set: (value) => { editFreeSubmission = value; } },
  saveFeedback: { get: () => saveFeedback, set: (value) => { saveFeedback = value; } },
  editFeedback: { get: () => editFeedback, set: (value) => { editFeedback = value; } },
  markReviewed: { get: () => markReviewed, set: (value) => { markReviewed = value; } },
  saveTaskSubmission: { get: () => saveTaskSubmission, set: (value) => { saveTaskSubmission = value; } },
  createTask: { get: () => createTask, set: (value) => { createTask = value; } },
  updateTask: { get: () => updateTask, set: (value) => { updateTask = value; } },
  updateRecurrence: { get: () => updateRecurrence, set: (value) => { updateRecurrence = value; } },
  createRecurrence: { get: () => createRecurrence, set: (value) => { createRecurrence = value; } },
  loadTasks: { get: () => loadTasks, set: (value) => { loadTasks = value; } },
  getAccountDraft: { get: () => getAccountDraft, set: (value) => { getAccountDraft = value; } },
  saveAccountDraft: { get: () => saveAccountDraft, set: (value) => { saveAccountDraft = value; } },
});

test("feedback failure keeps the time and text; only a confirmed save clears them", async (context) => {
  let refreshes = 0;
  const operationIds: unknown[] = [];
  saveFeedback = async (_id, _previous, data) => { operationIds.push(data.get("operationId")); return { error: "내용을 확인해 주세요." }; };
  context.after(() => { saveFeedback = async () => ({}); });
  const screen = () => <TimelineFeedback assignmentId="assignment" actorId="admin-1" feedbackList={[]} isAdmin onRefresh={() => { refreshes++; }} />;
  const root = await render(context, screen());
  await fill(feedbackField("timeMarker").id, "01:30");
  await fill(feedbackField("content").id, "전환 지점에서 저음을 천천히 교환해 주세요.");
  await press("추가");
  assert.equal(feedbackField("timeMarker").value, "01:30");
  assert.match(feedbackField("content").value, /저음을/);
  assert.equal(refreshes, 0);
  assert.ok(operationIds[0]);
  await act(async () => root.render(<div />));
  await act(async () => root.render(screen()));
  await settle();
  saveFeedback = async (_id, _previous, data) => { operationIds.push(data.get("operationId")); throw new Error("response lost"); };
  await press("추가");
  const modes: unknown[] = [];
  saveFeedback = async (_id, _previous, data) => {
    operationIds.push(data.get("operationId"));
    modes.push(data.get("pushMode"));
    return { success: true };
  };
  const choice = () => [...browser.document.querySelectorAll("input")].find((input) => input.type === "checkbox");
  assert.equal(choice()?.checked, true);
  await act(async () => choice()!.click());
  await press("추가");
  assert.deepEqual(operationIds, [operationIds[0], operationIds[0], operationIds[0]], "실패·remount 후 재시도는 같은 제출이다");
  assert.equal(feedbackField("content").value, "");
  assert.equal(refreshes, 1);
  assert.equal(choice()?.checked, true, "저장 뒤에는 다시 켜진다");
  await fill(feedbackField("timeMarker").id, "01:30");
  await fill(feedbackField("content").id, "전환 지점에서 저음을 천천히 교환해 주세요.");
  await press("추가");
  assert.notEqual(operationIds[3], operationIds[0], "성공 뒤 의도적인 새 피드백은 새 제출이다");
  assert.deepEqual(modes, ["silent", "send"]);
});

test("feedback time can be filled from the current playback position", async (context) => {
  let position: number | null | Promise<number> = null;
  const screen = <TimelineFeedback assignmentId="position" actorId="admin-1" feedbackList={[]} isAdmin readPlaybackPosition={async () => position} />;
  const root = await render(context, screen);
  await press("현재 위치");
  assert.match(browser.document.querySelector('[role="alert"]')?.textContent ?? "", /재생 위치를 읽지 못했습니다/u);
  assert.equal(inputValue("timeMarker"), "");
  position = 2715.9;
  await press("현재 위치");
  assert.equal(inputValue("timeMarker"), "45:15", "초 단위 내림으로 MM:SS를 채운다");
  assert.equal(browser.document.activeElement, feedbackField("content"), "이어서 피드백 내용을 입력한다");
  assert.equal(browser.document.querySelector('[role="alert"]'), null);

  // 위치를 기다리는 동안 쓴 본문은 늦은 응답이 옛 값으로 덮어 보관하지 않는다.
  let answer: (seconds: number) => void = () => undefined;
  position = new Promise((resolve) => { answer = resolve; });
  await press("현재 위치");
  await fill(feedbackField("content").id, "기다리며 쓴 본문");
  await act(async () => answer(60));
  await settle();
  assert.equal(inputValue("timeMarker"), "01:00");
  await act(async () => root.render(<div />));
  await act(async () => root.render(screen));
  await settle();
  assert.deepEqual([inputValue("timeMarker"), inputValue("content")], ["01:00", "기다리며 쓴 본문"]);
});

test("과제 믹스를 들으며 시점만 찍어 두고, 나중에 고른 시점으로 피드백을 쓰면 그 시점이 목록에서 빠진다", async (context) => {
  browser.localStorage.clear();
  let position: number | null = 83.7;
  const seeks: number[] = [];
  saveFeedback = async () => ({ success: true });
  context.after(() => { saveFeedback = async () => ({}); });
  const screen = () => (
    <TimelineFeedback
      assignmentId="marks"
      actorId="admin-1"
      feedbackList={[]}
      isAdmin
      onSeek={(seconds) => { seeks.push(seconds); }}
      readPlaybackPosition={async () => position}
    />
  );
  const root = await render(context, screen());
  await press("시점 찍어 두기");
  position = 30;
  // 입력 칸에 있어도 Option+M으로 찍는다.
  await act(async () => {
    feedbackField("content").dispatchEvent(
      new browser.KeyboardEvent("keydown", { code: "KeyM", key: "µ", altKey: true, bubbles: true }),
    );
  });
  await settle();
  await press("시점 찍어 두기");
  const chips = () => [...browser.document.querySelectorAll('ul[aria-label="찍어 둔 시점"] li button:first-child')].map((element) => element.textContent);
  assert.deepEqual(chips(), ["00:30", "01:23"], "같은 시점은 한 번만, 시간순으로 남는다");
  assert.equal(inputValue("timeMarker"), "", "찍어 두기는 작성 중인 시점을 바꾸지 않는다");

  // 다시 열어도 이 기기에 남아 있다.
  await act(async () => root.render(<div />));
  await act(async () => root.render(screen()));
  await settle();
  assert.deepEqual(chips(), ["00:30", "01:23"]);

  await press("01:23 시점으로 피드백 쓰기");
  assert.equal(inputValue("timeMarker"), "01:23");
  assert.deepEqual(seeks, [83], "고른 시점부터 다시 들을 수 있다");
  assert.equal(browser.document.activeElement, feedbackField("content"));
  await fill(feedbackField("content").id, "여기서 하이를 너무 빨리 열었어요.");
  await press("추가");
  assert.deepEqual(chips(), ["00:30"], "쓴 시점은 목록에서 빠진다");
  await press("00:30 찍어 둔 시점 지우기");
  assert.equal(browser.document.querySelector('ul[aria-label="찍어 둔 시점"]'), null);
});

test("feedback draft survives leaving the assignment before submitting", async (context) => {
  browser.localStorage.clear();
  const screen = (actorId = "admin-1", assignmentId = "feedback-draft-assignment") => <TimelineFeedback assignmentId={assignmentId} actorId={actorId} feedbackList={[]} isAdmin />;
  const root = await render(context, screen());
  await fill(feedbackField("timeMarker").id, "01:30");
  await fill(feedbackField("content").id, "다음 전환에서는 저음을 천천히 바꿔주세요.");
  await act(async () => root.render(<div />));
  await act(async () => root.render(screen("admin-2")));
  await settle();
  assert.equal(inputValue("content"), "");
  await act(async () => root.render(screen("admin-1", "other-assignment")));
  await settle();
  assert.equal(inputValue("content"), "");
  await act(async () => root.render(screen()));
  await settle();
  assert.equal(feedbackField("timeMarker").value, "01:30");
  assert.match(feedbackField("content").value, /저음을/);
  saveFeedback = async () => ({ success: true });
  context.after(() => { saveFeedback = async () => ({}); });
  await press("추가");
  await act(async () => root.render(<div />));
  await act(async () => root.render(screen()));
  await settle();
  assert.equal(inputValue("content"), "");
  assert.equal(inputValue("timeMarker"), "");
});

function taskInput(name: string, value?: string) {
  const field = browser.document.querySelector(`input[name="${name}"]${value ? `[value="${value}"]` : ""}`);
  assert.ok(field instanceof browser.HTMLInputElement);
  return field;
}

test("두 학생 탭의 과제 폼에서 받는 학생 이름을 누르면 보이는 폼만 바뀐다", async (context) => {
  const options = ["가", "나", "다"].map((name) => ({ id: name, name }));
  await render(context, <>{["가", "나"].map((studentId) =>
    <section key={studentId} hidden={studentId === "가"}>
      <AssignmentTaskForm actorId="admin-tabs" studentId={studentId} studentOptions={options} onDone={() => {}} onCancel={() => {}} />
    </section>)}</>);
  const boxes = [...browser.document.querySelectorAll('input[name="alsoStudentId"][value="다"]')];
  const [hidden, visible] = boxes;
  assert.ok(hidden instanceof browser.HTMLInputElement && visible instanceof browser.HTMLInputElement);
  const label = visible.closest("label");
  assert.ok(label instanceof browser.HTMLLabelElement);
  assert.equal(browser.document.getElementById(label.htmlFor) === visible, true);
  await act(async () => label.click());
  assert.deepEqual([hidden.checked, visible.checked], [false, true]);
});

test("여러 학생 과제 내기는 고른 학생·작성 정보를 이 기기에 보관해, 일부 실패 뒤 새로고침해 다시 내도 같은 학생·operationId로 보낸다", async (context) => {
  browser.localStorage.clear();
  const sent: { operationId: string; alsoStudentIds: string[]; title: string }[] = [];
  let reply: Awaited<ReturnType<typeof createTask>> = { error: "학생 2 과제를 저장하지 못했습니다. 다시 내 주세요." };
  createTask = async (_studentId, _previous, data) => {
    sent.push({ operationId: String(data.get("operationId")), alsoStudentIds: data.getAll("alsoStudentId").map(String), title: String(data.get("title")) });
    return reply;
  };
  context.after(() => { createTask = async () => ({}); });
  const options = [{ id: "s-1", name: "학생 1" }, { id: "s-2", name: "학생 2" }, { id: "s-3", name: "학생 3" }];
  const form = () => <AssignmentTaskForm actorId="admin-multi" studentId="s-1" studentOptions={options as never} onDone={() => {}} onCancel={() => {}} />;
  const root = await render(context, form());
  await settle();
  await fill("title", "킥 정리");
  await fill("dueDate", "2026-12-01");
  await act(async () => { taskInput("alsoStudentId", "s-2").click(); });
  await settle();
  await press("2명에게 과제 내기");
  await settle();
  assert.equal(sent.length, 1);
  assert.deepEqual(sent[0]?.alsoStudentIds, ["s-2"]);
  assert.match(browser.document.querySelector('[role="alert"]')?.textContent ?? "", /다시 내 주세요/u);

  // 새로고침: 폼을 다시 그리면 보관본에서 제목·학생·작성 정보를 되살린다.
  await act(async () => root.render(<></>));
  await settle();
  await act(async () => root.render(form()));
  await settle();
  assert.equal(inputValue("title"), "킥 정리");
  assert.equal(taskInput("alsoStudentId", "s-2").checked, true, "고른 학생이 남는다");
  assert.equal(taskInput("alsoStudentId", "s-3").checked, false);
  reply = { success: true };
  await press("2명에게 과제 내기");
  await settle();
  assert.equal(sent.length, 2);
  assert.deepEqual(sent[1], sent[0], "같은 학생·같은 operationId로 다시 보내 학생별로 한 번만 저장된다");
});

test("보관해 둔 \"다른 학생에게도 내기\"에서 그 뒤 고를 수 없게 된 학생은 되살리지 않는다", async (context) => {
  browser.localStorage.clear();
  createTask = async () => ({ error: "다시 내 주세요." });
  context.after(() => { createTask = async () => ({}); });
  const form = (options: { id: string; name: string }[]) => <AssignmentTaskForm actorId="admin-archived" studentId="s-1" studentOptions={options as never} onDone={() => {}} onCancel={() => {}} />;
  const root = await render(context, form([{ id: "s-1", name: "학생 1" }, { id: "s-2", name: "학생 2" }, { id: "s-3", name: "학생 3" }]));
  await settle();
  await fill("title", "킥 정리");
  await act(async () => { taskInput("alsoStudentId", "s-2").click(); });
  await settle();
  assert.ok(button("2명에게 과제 내기"));

  // 학생 2가 수강 종료돼 목록에서 빠진 뒤 다시 연다.
  await act(async () => root.render(<></>));
  await settle();
  await act(async () => root.render(form([{ id: "s-1", name: "학생 1" }, { id: "s-3", name: "학생 3" }])));
  await settle();
  assert.equal(inputValue("title"), "킥 정리", "나머지 작성 내용은 되살린다");
  assert.ok(button("과제 내기"), "고를 수 없는 학생은 인원에 세지 않는다");
});

test("그룹 멤버 학생의 과제 내기는 \"받는 학생\"으로 그룹 멤버를 한 번에 고른다", async (context) => {
  browser.localStorage.clear();
  const sent: string[][] = [];
  createTask = async (_studentId, _previous, data) => {
    sent.push(data.getAll("alsoStudentId").map(String));
    return { success: true };
  };
  context.after(() => { createTask = async () => ({}); });
  const options = [{ id: "s-1", name: "김학생" }, { id: "s-2", name: "이학생" }, { id: "s-3", name: "박학생" }];
  await render(context, <AssignmentTaskForm actorId="admin-group" studentId="s-1" studentOptions={options as never} lessonGroup={{ name: "화요일반", memberIds: ["s-1", "s-2"] }} onDone={() => {}} onCancel={() => {}} />);
  await settle();
  const radio = (label: string) => [...browser.document.querySelectorAll('[role="radio"]')].find((element) => element.textContent === label) as unknown as HTMLElement;
  assert.equal(radio("김학생만").getAttribute("aria-checked"), "true");
  assert.match(browser.document.body.textContent ?? "", /받는 학생 · 김학생 \(1명\)/u);
  await act(async () => { radio("화요일반 전체 (2명)").click(); });
  await settle();
  assert.equal(radio("화요일반 전체 (2명)").getAttribute("aria-checked"), "true");
  assert.equal(taskInput("alsoStudentId", "s-2").checked, true);
  assert.equal(taskInput("alsoStudentId", "s-3").checked, false);
  assert.match(browser.document.body.textContent ?? "", /김학생 · 이학생에게 각각 들어갑니다/u);
  assert.ok(browser.document.body.textContent?.includes("받는 학생 · 화요일반 (2명)"));
  await fill("title", "8마디 전환");
  await fill("dueDate", "2026-12-01");
  await press("2명에게 과제 내기");
  await settle();
  assert.deepEqual(sent, [["s-2"]]);
});

function recordSubmissionFields(sent: Record<string, FormDataEntryValue | null>[], fields: string[]) {
  return async (_studentId: string, _previous: unknown, data: FormData) => {
    sent.push(Object.fromEntries(fields.map((field) => [field, data.get(field)])));
    return { success: true };
  };
}

test("과제 내기는 마감 날짜를 정하거나 \"마감 없음\"을 골라야 하고, 마감 없음은 마감 칸을 비활성으로 두어 보내지 않는다", async (context) => {
  browser.localStorage.clear();
  const sent: Record<string, FormDataEntryValue | null>[] = [];
  createTask = recordSubmissionFields(sent, ["noDue", "dueDate", "dueTime"]);
  context.after(() => { createTask = async () => ({}); });
  await render(context, <AssignmentTaskForm actorId="admin-nodue" studentId="s-1" onDone={() => {}} onCancel={() => {}} />);
  await settle();
  await fill("title", "자유 연습");
  const dueDate = () => taskInput("dueDate");
  assert.equal(dueDate().required, true, "마감 없음을 고르지 않으면 날짜가 필요하다");
  await act(async () => { taskInput("noDue").click(); });
  await settle();
  assert.equal(dueDate().disabled, true);
  assert.equal(dueDate().required, false);
  assert.equal(taskInput("dueTime").disabled, true);
  await press("과제 내기");
  await settle();
  assert.deepEqual(sent, [{ noDue: "1", dueDate: null, dueTime: null }]);
});

test("정기 과제의 \"마감 없음\"은 마감 시각 칸을 비우고 비활성으로 두며 noDue만 보낸다", async (context) => {
  browser.localStorage.clear();
  const sent: Record<string, FormDataEntryValue | null>[] = [];
  createRecurrence = recordSubmissionFields(sent, ["noDue", "dueTime"]);
  context.after(() => { createRecurrence = async () => ({ error: "테스트 미설정" }); });
  await render(context, <AssignmentRecurrenceForm actorId="admin-nodue-rule" studentId="s-1" referenceTime={new Date("2026-11-27T00:00:00.000Z")} onDone={() => {}} onCancel={() => {}} />);
  await settle();
  const dateGrid = browser.document.querySelector('input[name="startDate"]')?.parentElement?.parentElement;
  assert.ok(dateGrid?.classList.contains("@min-[348px]:grid-cols-2"));
  assert.ok(dateGrid?.classList.contains("@min-[528px]:grid-cols-3"));
  assert.deepEqual([...dateGrid!.querySelectorAll("input, select")].map((field) => field.getAttribute("name")),
    ["intervalWeeks", "startDate", "dueTime", "endDate", "maxOccurrences"]);
  const weekdays = [...browser.document.querySelectorAll('input[name="weekdays"]')];
  assert.deepEqual(weekdays.map((day) => day.getAttribute("value")), ["1", "2", "3", "4", "5", "6", "0"]);
  assert.ok(weekdays[0]?.parentElement?.parentElement?.classList.contains("@min-[344px]:flex"));
  await fill("title", "매일 기록");
  await act(async () => { (browser.document.querySelector('input[name="weekdays"][value="1"]') as unknown as HTMLInputElement).click(); });
  await act(async () => { taskInput("noDue").click(); });
  await settle();
  const dueTime = taskInput("dueTime");
  assert.equal(dueTime.disabled, true);
  assert.equal(dueTime.value, "");
  assert.match(browser.document.body.textContent ?? "", /마감 없이 열려 있습니다/u);
  await press("정기 과제 만들기");
  await settle();
  assert.deepEqual(sent, [{ noDue: "1", dueTime: null }]);
});

test("과제 고치기는 고치던 내용을 이 기기에 보관해 다시 열면 되살리고 고치기 시작한 version으로 보낸다. 그 사이 과제가 바뀌었으면 되살리기만 하고 저장을 막는다", async (context) => {
  browser.localStorage.clear();
  const sent: { version: string; title: string }[] = [];
  updateTask = async (_studentId, _taskId, _previous, data) => {
    sent.push({ version: String(data.get("version")), title: String(data.get("title")) });
    return { success: true, id: "t-1" };
  };
  context.after(() => { updateTask = async () => ({ error: "테스트 미설정" }); });
  const task = (version: number, title: string) => ({
    id: "t-1", title, descriptionHtml: "<p>원래 설명</p>", submissionFormat: "MIX", dueAt: null,
    occurrenceDate: null, recurrenceId: null, version, createdAt: new Date("2026-11-01T00:00:00Z"), submission: null,
  });
  let cancelled = 0;
  const recoveryNotice = () =>
    Array.from(browser.document.querySelectorAll('[role="status"]'))
      .map((element) => element.textContent ?? "")
      .find((text) => /복구 가능한 작성본/u.test(text)) ?? null;
  const form = (version: number, title: string) => (
    <AssignmentTaskForm key={`t-1:${version}`} actorId="admin-edit" studentId="s-1" task={task(version, title) as never} onDone={() => {}} onCancel={() => { cancelled += 1; }} />
  );
  const root = await render(context, form(3, "킥 정리"));
  await settle();
  await fill("title", "킥 정리 고침");
  await settle();

  // 저장하지 않고 화면을 떠났다가 다시 연다(새로고침·앱 안 이동).
  await act(async () => root.render(<></>));
  await settle();
  await act(async () => root.render(form(3, "킥 정리")));
  await settle();
  assert.equal(inputValue("title"), "킥 정리 고침", "고치던 제목이 되살아난다");
  // 되살린 값을 곧바로 다시 보관하지 않는다: 보관 지연(0.5초)이 지나도 되살렸다는 안내가 남는다.
  await act(async () => { await new Promise((resolve) => setTimeout(resolve, 700)); });
  assert.ok(
    Array.from(browser.document.querySelectorAll('[role="status"]')).some((element) => /저장되지 않은 작성 내용을 복원했습니다/u.test(element.textContent ?? "")),
    "되살린 뒤 '복원했습니다' 안내가 남는다",
  );
  // 되살린 뒤 고치면 다시 보관한다.
  await fill("title", "킥 정리 고침 2");
  await act(async () => { await new Promise((resolve) => setTimeout(resolve, 700)); });
  assert.match(browser.localStorage.getItem(createDocumentDraftKey("assignment-feedback", "admin-edit", "assignment-task-edit:t-1")) ?? "", /킥 정리 고침 2/u, "되살린 뒤 고친 내용도 보관된다");
  await fill("title", "킥 정리 고침");
  await settle();
  await press("저장");
  assert.deepEqual(sent, [{ version: "3", title: "킥 정리 고침" }]);

  // 저장한 뒤에는 보관본이 없다.
  await act(async () => root.render(<></>));
  await settle();
  await act(async () => root.render(form(4, "킥 정리 고침")));
  await settle();
  assert.equal(inputValue("title"), "킥 정리 고침");
  assert.equal(browser.document.querySelector('[role="alert"]'), null);
  assert.equal(recoveryNotice(), null, "닫혔다 다시 연 뒤 저장해도 앞 단계 내용이 복구본으로 남지 않는다");

  // 고치던 중 다른 곳에서 과제가 바뀌면(version 4 → 5) 고치던 내용은 되살리되 저장은 막는다.
  await fill("title", "이 기기에서 고치던 제목");
  await settle();
  await act(async () => root.render(<></>));
  await settle();
  await act(async () => root.render(form(5, "다른 기기에서 바꾼 제목")));
  await settle();
  assert.equal(inputValue("title"), "이 기기에서 고치던 제목", "고치던 내용을 잃지 않는다");
  assert.match(browser.document.querySelector('[role="alert"]')?.textContent ?? "", /다른 곳에서 바뀌어 이대로는 저장할 수 없습니다/u);
  assert.equal(button("저장").hasAttribute("disabled"), true);
  await act(async () => { (button("저장").closest("form") as unknown as HTMLFormElement).requestSubmit(); });
  await settle();
  assert.equal(sent.length, 1, "바뀐 과제를 모르고 덮어쓰지 않는다");

  // 취소하면 보관본을 버리고, 다시 열면 지금 과제에서 시작한다.
  await press("취소");
  assert.equal(cancelled, 1);
  await act(async () => root.render(<></>));
  await settle();
  await act(async () => root.render(form(5, "다른 기기에서 바꾼 제목")));
  await settle();
  assert.equal(inputValue("title"), "다른 기기에서 바꾼 제목");
  assert.equal(browser.document.querySelector('[role="alert"]'), null);
  assert.equal(recoveryNotice(), null, "취소 뒤 다시 열어도 복구본이 남지 않는다");
});

test("정기 과제를 고치는 동안 그 줄의 멈추기·삭제는 막는다", async (context) => {
  browser.localStorage.clear();
  const { AdminAssignmentsPanel } = await import("@/components/admin/assignments/AdminAssignmentsPanel");
  const rule = {
    id: "r-9", title: "주간 믹스", descriptionHtml: "<p>매주 연습</p>", submissionFormat: "MIX", weekdays: 0b0000010, intervalWeeks: 1,
    startDate: "2026-11-02", dueTime: "21:00", endDate: null, maxOccurrences: null, active: true, version: 2, pausedAt: null,
  };
  await render(context, <AdminAssignmentsPanel actorId="admin-p" studentId="s-1" tasks={[]} recurrences={[rule] as never} referenceTime={new Date("2026-11-13T03:00:00Z")} returnTo="/dashboard/admin" />);
  assert.equal(button("멈추기 — 주간 믹스").disabled, false);
  await press("주간 믹스 정기 과제 고치기");
  assert.equal(button("멈추기 — 주간 믹스").disabled, true, "고치는 동안 멈추기를 막는다");
  assert.equal(button("주간 믹스 정기 과제 삭제").disabled, true, "고치는 동안 삭제를 막는다");
});

test("정기 과제 고치기도 고치던 내용을 이 기기에 보관해 되살리고, 그 사이 규칙이 바뀌었으면 저장을 막는다", async (context) => {
  browser.localStorage.clear();
  const sent: { version: string; title: string }[] = [];
  updateRecurrence = async (_studentId, _recurrenceId, _previous, data) => {
    sent.push({ version: String(data.get("version")), title: String(data.get("title")) });
    return { success: true, id: "r-1" };
  };
  context.after(() => { updateRecurrence = async () => ({ error: "테스트 미설정" }); });
  const recurrence = (version: number, title: string) => ({
    id: "r-1", title, descriptionHtml: "<p>매주 연습</p>", submissionFormat: "MIX", weekdays: 0b0000010, intervalWeeks: 1,
    startDate: "2026-11-02", dueTime: "21:00", endDate: null, maxOccurrences: null, active: true, version,
  });
  const form = (version: number, title: string) => (
    <AssignmentRecurrenceForm key={`r-1:${version}`} actorId="admin-edit" studentId="s-1" recurrence={recurrence(version, title) as never} referenceTime={new Date("2026-11-13T03:00:00Z")} onDone={() => {}} onCancel={() => {}} />
  );
  const root = await render(context, form(2, "주간 믹스"));
  await settle();
  await fill("title", "주간 믹스 고침");
  await settle();
  await act(async () => root.render(<></>));
  await settle();

  // 그 사이 다른 곳에서 규칙이 바뀌었다(version 2 → 3).
  await act(async () => root.render(form(3, "다른 기기에서 바꾼 규칙")));
  await settle();
  assert.equal(inputValue("title"), "주간 믹스 고침", "고치던 내용을 잃지 않는다");
  assert.match(browser.document.querySelector('[role="alert"]')?.textContent ?? "", /다른 곳에서 바뀌어 이대로는 저장할 수 없습니다/u);
  assert.equal(button("저장").hasAttribute("disabled"), true);
  await act(async () => { (button("저장").closest("form") as unknown as HTMLFormElement).requestSubmit(); });
  await settle();
  assert.equal(sent.length, 0, "바뀐 규칙을 모르고 덮어쓰지 않는다");

  // 바뀐 것이 없었다면(같은 version) 고치기 시작한 version으로 보낸다.
  await act(async () => root.render(<></>));
  await settle();
  await act(async () => root.render(form(2, "주간 믹스")));
  await settle();
  assert.equal(inputValue("title"), "주간 믹스 고침");
  await press("저장");
  assert.deepEqual(sent, [{ version: "2", title: "주간 믹스 고침" }]);
});

test("자유 제출은 빈 폼의 두 입력에 오류를 연결하고 링크로 돌아가며 공백만 입력하면 오류를 유지한다", async (context) => {
  browser.localStorage.clear();
  await render(context, <AssignmentView actorId="student-empty" initialAssignments={[]} />);
  await settle();
  assert.match(browser.document.body.textContent ?? "", /배정된 과제가 없습니다/u);
  assert.equal(browser.document.getElementById("assignment-heading")?.textContent, "자유 제출");
  await press("제출");
  const link = browser.document.getElementById("assignment-media-url")!;
  const text = browser.document.getElementById("assignment-text")!;
  assert.ok(browser.document.activeElement === link, "링크에 초점을 둔다");
  for (const field of [link, text]) {
    assert.equal(field.getAttribute("aria-invalid"), "true");
    assert.ok(field.getAttribute("aria-describedby")?.includes("assignment-empty-error"));
  }
  const setText = async (value: string) => {
    const setter = Object.getOwnPropertyDescriptor(browser.HTMLTextAreaElement.prototype, "value")?.set;
    await act(async () => {
      setter?.call(text, value);
      text.dispatchEvent(new browser.Event("input", { bubbles: true }));
    });
  };
  await setText("  ");
  assert.ok(browser.document.getElementById("assignment-empty-error"));
  await setText("연습 기록");
  assert.equal(browser.document.getElementById("assignment-empty-error"), null);
  assert.equal(link.hasAttribute("aria-invalid"), false);
  assert.equal(text.getAttribute("aria-describedby"), "assignment-text-help");
  await setText("");
});

test("assignment errors retain the URL and a failed refresh retries without resubmission", async (context) => {
  let submissions = 0;
  saveAssignment = async () => ({ error: "지원하지 않는 링크입니다." });
  context.after(() => { saveAssignment = async () => ({}); loadAssignments = async () => []; });
  await render(context, <AssignmentView actorId="student-1" initialAssignments={[]} />);
  await fill("assignment-media-url", "https://example.test/mix");
  await press("제출");
  assert.equal((browser.document.getElementById("assignment-media-url") as unknown as HTMLInputElement).value, "https://example.test/mix");
  saveAssignment = async () => { submissions++; return { success: true, id: "saved" }; };
  loadAssignments = async () => { throw new Error("offline"); };
  await fill("assignment-media-url", "https://youtu.be/aqz-KE-bpKQ");
  await press("제출");
  assert.equal((browser.document.getElementById("assignment-media-url") as unknown as HTMLInputElement).value, "");
  assert.match(browser.document.querySelector('[role="alert"]')?.textContent ?? "", /제출은 완료/);
  loadAssignments = async () => [];
  await press("목록 다시 불러오기");
  assert.equal(submissions, 1);
  assert.equal(browser.document.querySelector('[role="alert"]'), null);
});

test("a free submission sends text without a link, refuses an empty form locally, and clears after success", async (context) => {
  const submissions: { mediaUrl: string; text: string }[] = [];
  const marker = createAccountAssignmentDraftSyncStorageKey("student-free", "free-submission:new");
  const otherTab = JSON.stringify({ version: 42, signature: "other", alternate: null });
  context.after(() => browser.localStorage.removeItem(marker));
  saveAssignment = async (_previous, data) => {
    submissions.push({ mediaUrl: String(data.get("mediaUrl")), text: String(data.get("text")) });
    browser.localStorage.setItem(marker, otherTab);
    return { success: true, id: "free-text" };
  };
  context.after(() => { saveAssignment = async () => ({}); loadAssignments = async () => []; });
  await render(context, <AssignmentView actorId="student-free" initialAssignments={[]} />);
  const textarea = browser.document.getElementById("assignment-text");
  assert.ok(textarea instanceof browser.HTMLTextAreaElement);
  assert.equal(browser.document.querySelector('label[for="assignment-text"]')?.textContent, "글 (선택)");
  await act(async () => { (textarea.form as unknown as HTMLFormElement).requestSubmit(); });
  await settle();
  assert.match(browser.document.querySelector('[role="alert"]')?.textContent ?? "", /링크나 글 중 하나 이상/u);
  assert.deepEqual(submissions, [], "빈 폼은 서버로 보내지 않는다");
  const setter = Object.getOwnPropertyDescriptor(browser.HTMLTextAreaElement.prototype, "value")?.set;
  await act(async () => {
    textarea.focus();
    setter?.call(textarea, "오늘 연습 기록");
    textarea.dispatchEvent(new browser.Event("input", { bubbles: true }));
  });
  await settle();
  assert.equal(browser.document.querySelector('[role="alert"]'), null, "입력하면 안내를 지운다");
  await act(async () => { (textarea.form as unknown as HTMLFormElement).requestSubmit(); });
  await settle();
  assert.deepEqual(submissions, [{ mediaUrl: "", text: "오늘 연습 기록" }]);
  assert.equal(browser.localStorage.getItem(marker), otherTab, "다른 탭의 저장 표시는 남긴다");
  assert.equal((browser.document.getElementById("assignment-text") as unknown as HTMLTextAreaElement).value, "");
  assert.match(browser.document.querySelector('[role="status"]')?.textContent ?? "", /제출했습니다/u);
});

test("a free submission resends the same operation id after a lost response and a new one after the text changes", async (context) => {
  const sent: { operationId: string; text: string }[] = [];
  let lose = true;
  saveAssignment = async (_previous, data) => {
    sent.push({ operationId: String(data.get("operationId") ?? ""), text: String(data.get("text")) });
    if (lose) throw new Error("connection lost");
    return { success: true, id: "free-retry" };
  };
  context.after(() => { saveAssignment = async () => ({}); loadAssignments = async () => []; });
  await render(context, <AssignmentView actorId="student-free-retry" initialAssignments={[]} />);
  const textarea = () => {
    const element = browser.document.getElementById("assignment-text");
    assert.ok(element instanceof browser.HTMLTextAreaElement);
    return element;
  };
  const setter = Object.getOwnPropertyDescriptor(browser.HTMLTextAreaElement.prototype, "value")?.set;
  const type = async (value: string) => {
    await act(async () => {
      textarea().focus();
      setter?.call(textarea(), value);
      textarea().dispatchEvent(new browser.Event("input", { bubbles: true }));
    });
    await settle();
  };
  const submit = async () => {
    await act(async () => { (textarea().form as unknown as HTMLFormElement).requestSubmit(); });
    await settle();
  };

  await type("오늘 연습 기록");
  await submit();
  assert.match(browser.document.querySelector('[role="alert"]')?.textContent ?? "", /제출 결과를 확인하지 못했습니다/u);
  assert.equal(textarea().value, "오늘 연습 기록", "입력은 그대로 남는다");
  await submit();
  assert.equal(sent.length, 2);
  assert.match(sent[0]!.operationId, /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/u, "작업 ID를 보낸다");
  assert.equal(sent[1]!.operationId, sent[0]!.operationId, "같은 내용을 다시 보내면 같은 작업 ID다");

  // 내용을 고치면 다른 제출이다.
  await type("오늘 연습 기록, 한 줄 더");
  lose = false;
  await submit();
  assert.equal(sent.length, 3);
  assert.notEqual(sent[2]!.operationId, sent[0]!.operationId);
  assert.match(sent[2]!.operationId, /^[0-9a-f-]{36}$/u);
});

test("a task submission Stann acknowledged shows 'Stann 확인함' and stays editable, while one with feedback is locked", async (context) => {
  const base = {
    title: "연습 일지", descriptionHtml: "<p>이번 주 연습</p>", submissionFormat: "TEXT" as const,
    dueAt: new Date(Date.now() + 86_400_000), occurrenceDate: null, recurrenceId: null, closedAt: null, version: 1, createdAt: new Date(),
  };
  const submission = (id: string, reviewedAt: Date | null) => ({ id, mediaUrl: null, textHtml: "<p>기록</p>", analysisJson: null, submittedAt: new Date(), updatedAt: null, reviewedAt, feedbackCount: 0 });
  const root = await render(context, <AssignmentView actorId="student-ack" initialAssignments={[
    { id: "free-ack", taskId: null, taskTitle: null, mediaUrl: "https://youtu.be/aqz-KE-bpKQ", hasText: false, submittedAt: new Date(), reviewedAt: new Date(), feedbackCount: 0 },
  ]} initialTasks={[
    { ...base, id: "task-ack", submission: submission("sub-ack", new Date()) },
    { ...base, id: "task-open", title: "열린 과제", submission: submission("sub-open", null) },
    { ...base, id: "task-fb", title: "피드백 받은 과제", submission: { ...submission("sub-fb", null), feedbackCount: 1 } },
  ]} />);
  const rowText = (title: string) => [...browser.document.querySelectorAll("li")].find((li) => li.textContent?.includes(title))?.textContent ?? "";
  const ackRow = rowText("연습 일지");
  assert.match(ackRow, /Stann 확인함/u);
  assert.match(ackRow, /제출 수정/u, "확인함만 있는 제출은 고칠 수 있다(고치면 다시 피드백 대기)");
  assert.doesNotMatch(rowText("피드백 받은 과제"), /제출 수정/u, "피드백이 달린 제출은 잠긴다");
  const openRow = rowText("열린 과제");
  assert.match(openRow, /피드백 대기/u);
  assert.match(openRow, /제출 수정/u);
  assert.match(rowText("YouTube 링크"), /Stann 확인함/u, "자유 제출 목록도 확인함을 보인다");

  await press("제출 수정");
  await fill("task-task-ack-text", "쓰던 글");
  await act(async () => root.render(<AssignmentView actorId="student-ack" initialAssignments={[]} initialTasks={[
    { ...base, id: "task-new", title: "새 연습", submission: null },
    { ...base, id: "task-ack", submission: { ...submission("sub-ack", null), feedbackCount: 1 } },
  ]} />));
  assert.match(rowText("새 연습"), /제출하기/u);
  assert.match(rowText("연습 일지"), /피드백 보기/u);
  assert.equal(rowText("YouTube 링크"), "");
  const field = browser.document.getElementById("task-task-ack-text");
  assert.ok(field instanceof browser.HTMLTextAreaElement);
  assert.equal(field.value, "쓰던 글");
  assert.equal(button("수정 저장").disabled, true);
  assert.match(rowText("연습 일지"), /피드백이 달려/u);
});

test("a received text task submits only the text field, keeps the draft on failure, and refreshes the task list", async (context) => {
  const task = {
    id: "task-text", title: "연습 일지", descriptionHtml: "<p>이번 주 연습</p>", submissionFormat: "TEXT" as const,
    dueAt: new Date(Date.now() + 86_400_000), occurrenceDate: null, recurrenceId: null, closedAt: null, version: 1, createdAt: new Date(), submission: null,
  };
  const submissions: { taskId: string; text: string; mediaUrl: unknown }[] = [];
  saveTaskSubmission = async (taskId, _previous, data) => {
    submissions.push({ taskId, text: String(data.get("text")), mediaUrl: data.get("mediaUrl") });
    return submissions.length === 1 ? { error: "제출하지 못했습니다." } : { success: true, id: "submission-1" };
  };
  let taskLoads = 0;
  loadTasks = async () => {
    taskLoads++;
    return [{ ...task, submission: { id: "submission-1", mediaUrl: null, textHtml: "<p>BPM 맞추기</p>", analysisJson: null, submittedAt: new Date(), updatedAt: null, reviewedAt: null, feedbackCount: 0 } }];
  };
  context.after(() => { saveTaskSubmission = async () => ({}); loadTasks = async () => []; });
  await render(context, <><LiveAnnouncer /><AssignmentView actorId="student-task" initialAssignments={[]} initialTasks={[task, { ...task, id: "closed", title: "끝난 과제", closedAt: new Date() }]} /></>);
  assert.match(browser.document.body.textContent ?? "", /받은 과제/);
  assert.match(browser.document.body.textContent ?? "", /받은 과제 2개 · 미제출 1개/);
  await press("제출하기");
  assert.equal(browser.document.querySelector('input[name="mediaUrl"][type="url"]:not(#assignment-media-url)'), null, "글 과제는 링크 칸이 없다");
  const textarea = browser.document.getElementById("task-task-text-text");
  assert.ok(textarea instanceof browser.HTMLTextAreaElement);
  const setter = Object.getOwnPropertyDescriptor(browser.HTMLTextAreaElement.prototype, "value")?.set;
  await act(async () => {
    textarea.focus();
    setter?.call(textarea, "BPM 맞추기");
    textarea.dispatchEvent(new browser.Event("input", { bubbles: true }));
  });
  await settle();
  await act(async () => { (textarea.form as unknown as HTMLFormElement).requestSubmit(); });
  await settle();
  assert.match(browser.document.querySelector('[role="alert"]')?.textContent ?? "", /제출하지 못했습니다/);
  assert.equal((browser.document.getElementById("task-task-text-text") as unknown as HTMLTextAreaElement).value, "BPM 맞추기", "실패하면 쓴 글을 지우지 않는다");
  await act(async () => { (textarea.form as unknown as HTMLFormElement).requestSubmit(); });
  await settle();
  assert.deepEqual(submissions.map(({ taskId, text, mediaUrl }) => [taskId, text, mediaUrl]), [["task-text", "BPM 맞추기", null], ["task-text", "BPM 맞추기", null]]);
  assert.equal(taskLoads, 1);
  assert.match(browser.document.body.textContent ?? "", /피드백 대기/);
  assert.equal(browser.document.getElementById("task-task-text-text"), null, "제출 뒤 폼을 닫는다");
  await settle();
  assert.match(browser.document.querySelector("[data-live-announcer]")?.textContent ?? "", /제출했습니다/u, "결과를 live 영역으로 알린다");
  assert.match(browser.document.activeElement?.textContent ?? "", /^제출 보기/u, "초점은 body가 아니라 그 줄의 다음 행동으로 간다");
});

test("과제 목록은 계정에 임시 저장한 글을 \"작성 중\"·\"고치는 중\"과 이어 쓰기로 보인다", async (context) => {
  const draftAt = new Date("2026-11-23T12:40:00Z");
  const base = {
    descriptionHtml: "", occurrenceDate: null, recurrenceId: null, closedAt: null, version: 1, createdAt: new Date(),
    dueAt: new Date(Date.now() + 86_400_000),
  };
  const tasks = [
    { ...base, id: "draft-open", title: "연습 일지", submissionFormat: "TEXT" as const, submission: null, draftSavedAt: draftAt },
    { ...base, id: "draft-analysis", title: "믹스 분석", submissionFormat: "ANALYSIS" as const, submission: null, draftSavedAt: draftAt },
    {
      ...base, id: "draft-edit", title: "제출한 과제", submissionFormat: "TEXT" as const, draftSavedAt: draftAt,
      submission: { id: "sub-1", mediaUrl: null, textHtml: "<p>낸 글</p>", analysisJson: null, submittedAt: new Date(), updatedAt: null, reviewedAt: null, feedbackCount: 0 },
    },
    { ...base, id: "draft-none", title: "새 과제", submissionFormat: "TEXT" as const, submission: null, draftSavedAt: null },
  ];
  await render(context, <AssignmentView actorId="student-draft-list" initialAssignments={[]} initialTasks={tasks} />);
  const row = (id: string) => browser.document.getElementById(`task-row-${id}`);
  const rowText = (id: string) => row(id)?.textContent?.replace(/\s+/gu, " ") ?? "";
  assert.match(rowText("draft-open"), /작성 중 11\.23 21:40/u);
  assert.ok([...row("draft-open")!.querySelectorAll("button")].some((element) => element.textContent === "이어 쓰기"));
  assert.ok([...row("draft-analysis")!.querySelectorAll("a")].some((element) => element.textContent === "이어 쓰기"), "분석 쓰기 → 이어 쓰기");
  assert.match(rowText("draft-edit"), /고치는 중 11\.23 21:40/u);
  assert.ok([...row("draft-edit")!.querySelectorAll("button")].some((element) => element.textContent === "제출 수정"));
  assert.doesNotMatch(rowText("draft-none"), /작성 중|고치는 중/u);
  assert.ok([...row("draft-none")!.querySelectorAll("button")].some((element) => element.textContent === "제출하기"));
  const time = [...row("draft-open")!.querySelectorAll(".font-mono")].find((element) => element.textContent === "11.23 21:40");
  assert.ok(time, "시각은 Mono");
});

test("다른 기기에서 쓴 계정 사본은 이 기기에 올리지 않은 입력이 없으면 조용히 불러오고, 고친 글은 계정에 올린다", async (context) => {
  browser.localStorage.clear();
  context.after(() => browser.localStorage.clear());
  const saves: { key: string; payload: string; base: number | null }[] = [];
  getAccountDraft = async (key) => ({
    ok: true,
    draft: key === "task-submission:account-load"
      ? { payloadJson: JSON.stringify({ mediaUrl: "", text: "노트북에서 쓴 글" }), version: 3, updatedAt: new Date("2026-11-23T12:40:00Z") }
      : null,
  });
  saveAccountDraft = async (key, payload, base) => {
    saves.push({ key, payload, base });
    return { status: "saved", version: (base ?? 0) + 1, updatedAt: new Date("2026-11-23T12:45:00Z") };
  };
  context.after(() => {
    getAccountDraft = async () => ({ ok: true, draft: null });
    saveAccountDraft = async (_key, _payload, base) => ({ status: "saved", version: (base ?? 0) + 1, updatedAt: new Date() });
  });
  const task = {
    id: "account-load", title: "연습 일지", descriptionHtml: "", submissionFormat: "TEXT" as const,
    dueAt: null, occurrenceDate: null, recurrenceId: null, closedAt: null, version: 1, createdAt: new Date(), submission: null, draftSavedAt: new Date("2026-11-23T12:40:00Z"),
  };
  await render(context, <AssignmentView actorId="student-account-load" initialAssignments={[]} initialTasks={[task]} />);
  await press("이어 쓰기");
  await settle();
  const textarea = browser.document.getElementById("task-account-load-text") as unknown as HTMLTextAreaElement;
  assert.equal(textarea.value, "노트북에서 쓴 글");
  const status = () => browser.document.querySelector('[aria-label="임시 저장 상태"]')?.textContent?.replace(/\s+/gu, " ") ?? "";
  assert.match(status(), /다른 기기에서 쓴 내용을 불러왔습니다 ?· ?21:40/u);
  assert.equal(browser.document.querySelector('form [role="status"] button') === null, true, "고르는 줄이 없다");
  assert.equal(saves.length, 0, "불러온 글은 다시 올리지 않는다");

  const setter = Object.getOwnPropertyDescriptor(browser.HTMLTextAreaElement.prototype, "value")?.set;
  await act(async () => {
    textarea.focus();
    setter?.call(textarea, "노트북에서 쓴 글 + 폰에서 이어 씀");
    textarea.dispatchEvent(new browser.Event("input", { bubbles: true }) as unknown as Event);
  });
  await settle();
  assert.match(status(), /임시 저장 중/u);
  await act(async () => { await new Promise((resolve) => setTimeout(resolve, 1_600)); });
  await settle();
  assert.deepEqual(saves, [{ key: "task-submission:account-load", payload: JSON.stringify({ mediaUrl: "", text: "노트북에서 쓴 글 + 폰에서 이어 씀" }), base: 3 }]);
  assert.match(status(), /임시 저장됨 · 다른 기기에서도 이어 쓸 수 있어요 ?· ?21:45/u);
});

test("다른 탭에서 저장한 과제 글을 예전 탭으로 돌아왔다는 이유로 덮어쓰지 않는다", async (context) => {
  const owner = "student-focus";
  const key = "task-submission:focus";
  const previous = { getAccountDraft, saveAccountDraft };
  context.after(() => {
    ({ getAccountDraft, saveAccountDraft } = previous);
    browser.localStorage.clear();
  });
  const writes: string[] = [];
  let text = "먼저 쓴 글";
  getAccountDraft = async (id) => ({ ok: true, draft: id === key ? {
    payloadJson: JSON.stringify({ mediaUrl: "", text }), version: text === "먼저 쓴 글" ? 1 : 2, updatedAt: new Date(),
  } : null });
  saveAccountDraft = async (_, payload) => {
    writes.push(payload);
    return { status: "saved", version: 3, updatedAt: new Date() };
  };
  await render(context, <AssignmentView actorId={owner} initialAssignments={[]} initialTasks={[{
    id: "focus", title: "일지", descriptionHtml: "", submissionFormat: "TEXT", dueAt: null, occurrenceDate: null,
    recurrenceId: null, closedAt: null, version: 1, createdAt: new Date(), submission: null, draftSavedAt: new Date(),
  }]} />);
  await press("이어 쓰기");
  await settle();
  const field = browser.document.getElementById("task-focus-text");
  assert.ok(field instanceof browser.HTMLTextAreaElement);
  assert.equal(field.value, text);
  text = "다른 탭이 이어 쓴 글";
  browser.localStorage.setItem(createAccountAssignmentDraftSyncStorageKey(owner, key), JSON.stringify({
    version: 2, signature: createFormDraftDataSignature({ mediaUrl: "", text }), alternate: null,
  }));
  await act(async () => { browser.dispatchEvent(new browser.Event("focus")); });
  assert.deepEqual(writes, []);
});

test("이 기기에도 올리지 않은 다른 입력이 있으면 고를 때까지 올리지 않고, 고르지 않은 쪽은 되살릴 수 있다", async (context) => {
  browser.localStorage.clear();
  context.after(() => browser.localStorage.clear());
  const saves: { payload: string; base: number | null }[] = [];
  const remote = { payloadJson: JSON.stringify({ mediaUrl: "", text: "노트북에서 쓴 다른 글이 아주 길게 이어지는 경우에도 앞부분만 보입니다 끝" }), version: 2, updatedAt: new Date("2026-11-23T12:40:00Z") };
  getAccountDraft = async (key) => ({ ok: true, draft: key.startsWith("task-submission:conflict-") ? remote : null });
  saveAccountDraft = async (key, payload, base) => {
    if (key.startsWith("task-submission:")) saves.push({ payload, base });
    return { status: "saved", version: (base ?? 0) + 1, updatedAt: new Date("2026-11-23T12:50:00Z") };
  };
  context.after(() => {
    getAccountDraft = async () => ({ ok: true, draft: null });
    saveAccountDraft = async (_key, _payload, base) => ({ status: "saved", version: (base ?? 0) + 1, updatedAt: new Date() });
  });
  const task = (id: string) => ({
    id, title: "연습 일지", descriptionHtml: "", submissionFormat: "TEXT" as const,
    dueAt: null, occurrenceDate: null, recurrenceId: null, closedAt: null, version: 1, createdAt: new Date(), submission: null, draftSavedAt: null,
  });
  const textOf = (id: string) => (browser.document.getElementById(`task-${id}-text`) as unknown as HTMLTextAreaElement | null)?.value;
  const conflictRow = () => [...browser.document.querySelectorAll('form [role="status"]')]
    .find((element) => element.textContent?.includes("이 기기의 내용과 다릅니다"));

  // ① 그 내용으로 이어 쓰기: 이 기기 글은 보관본으로 남아 되살릴 수 있다.
  browser.localStorage.setItem(
    createDocumentDraftKey("assignment-feedback", "student-conflict", "task-submission:conflict-a"),
    serializeFormDraft({ mediaUrl: "", text: "폰에서 쓰던 글" }),
  );
  const root = await render(context, <AssignmentView actorId="student-conflict" initialAssignments={[]} initialTasks={[task("conflict-a")]} />);
  await press("제출하기");
  await settle();
  assert.equal(textOf("conflict-a"), "폰에서 쓰던 글");
  const row = conflictRow();
  assert.ok(row, "고르는 줄");
  assert.match(row.textContent ?? "", /다른 기기에서 21:40에 쓴 내용이 있어요\. 이 기기의 내용과 다릅니다\./u);
  assert.match(row.textContent ?? "", /“노트북에서 쓴 다른 글이 아주 길게 이어지는 경우에도 앞부분만 보입니다…”/u);
  assert.equal(row.querySelector(".font-mono")?.textContent, "21:40");
  assert.equal(saves.length, 0, "고를 때까지 올리지 않는다");
  const storage = browser.localStorage;
  const originalSet = storage.setItem;
  try {
    Object.defineProperty(storage, "setItem", { configurable: true, value(key: string, value: string) {
      if (key.includes("assignmentDraftSync") && value.includes("폰에서 쓰던 글")) throw new Error("quota");
      originalSet(key, value);
    } });
    await press("그 내용으로 이어 쓰기");
    assert.equal(textOf("conflict-a"), "폰에서 쓰던 글");
    assert.ok(conflictRow());
    assert.match(row.textContent ?? "", /보관하지 못했습니다/u);
  } finally {
    Object.defineProperty(storage, "setItem", { configurable: true, value: originalSet });
  }
  await press("그 내용으로 이어 쓰기");
  assert.equal(textOf("conflict-a"), JSON.parse(remote.payloadJson).text);
  assert.equal(conflictRow() === undefined, true, "고른 뒤에는 고르는 줄이 없다");
  assert.match(browser.document.body.textContent ?? "", /고르지 않은 이 기기에서 쓰던 내용/u);
  assert.equal(saves.length, 0, "계정 사본을 고르면 올릴 것이 없다");
  await press("되살리기");
  assert.equal(textOf("conflict-a"), "폰에서 쓰던 글");
  assert.match(browser.document.body.textContent ?? "", /고르지 않은 이 기기에서 쓰던 내용/u, "바꾼 쪽(계정 글)을 다시 보관한다");

  // ② 이 기기 내용 유지: 계정 사본 version을 기준으로 이 기기 글을 올리고, 덮인 계정 글은 보관본으로 남는다.
  await act(async () => root.render(<div />));
  saves.length = 0;
  browser.localStorage.setItem(
    createDocumentDraftKey("assignment-feedback", "student-conflict", "task-submission:conflict-b"),
    serializeFormDraft({ mediaUrl: "", text: "폰에서 쓰던 글 B" }),
  );
  await act(async () => root.render(<AssignmentView actorId="student-conflict" initialAssignments={[]} initialTasks={[task("conflict-b")]} />));
  await settle();
  await press("제출하기");
  await settle();
  assert.ok(conflictRow());
  await press("이 기기 내용 유지");
  await settle();
  assert.equal(textOf("conflict-b"), "폰에서 쓰던 글 B");
  assert.deepEqual(saves, [{ payload: JSON.stringify({ mediaUrl: "", text: "폰에서 쓰던 글 B" }), base: 2 }]);
  assert.match(browser.document.body.textContent ?? "", /고르지 않은 다른 기기에서 쓴 내용/u);
  await press("되살리기");
  assert.equal(textOf("conflict-b"), JSON.parse(remote.payloadJson).text);
});

test("a submission without feedback is deleted only after a cancel-first confirmation", async (context) => {
  const requests: string[] = [];
  removeAssignment = async (assignmentId) => {
    requests.push(assignmentId);
    return requests.length === 1
      ? { success: false, error: "피드백이 등록된 제출은 삭제할 수 없습니다. 필요하면 Stann에게 문의해 주세요." }
      : { success: true };
  };
  context.after(() => { removeAssignment = async () => ({ success: true }); routerReplacements.length = 0; });
  const listHref = "/dashboard/student?section=workspace&view=assignments";
  // 목록 행은 상세(타임라인 피드백) 화면으로 이동하고, 삭제는 상세 화면에서 한다.
  const root = await render(context, <AssignmentView actorId="student-1" initialAssignments={[{ id: "mistake", taskId: null, taskTitle: null, mediaUrl: "https://youtu.be/aqz-KE-bpKQ", hasText: false, submittedAt: new Date(), reviewedAt: null, feedbackCount: 0 }]} />);
  const listItem = [...browser.document.querySelectorAll("a")].find((element) => element.textContent?.includes("YouTube 링크"));
  assert.equal(listItem?.getAttribute("href"), `/dashboard/student/assignments/mistake?returnTo=${encodeURIComponent(listHref)}`);
  const detail = (feedbackList: { id: string; timeMarker: number; content: string; createdAt: Date | null }[], reviewedAt: Date | null = null) => (
    <AssignmentDetailClient
      assignmentId="mistake" actorId="student-1" mediaUrl="https://youtu.be/aqz-KE-bpKQ" textHtml={null} analysis={null} task={null} feedbackList={feedbackList} reviewedAt={reviewedAt}
      isAdmin={false} deleteReturnTo={listHref} title="YouTube 링크" submittedLabel="2026년 10월 18일 19:05 제출"
      submittedLabelShort="10월 18일 19:05 제출" breadcrumb={{ href: listHref, label: "과제" }} returnTo={listHref}
    />
  );
  await act(async () => root.render(detail([{ id: "reviewed", timeMarker: 90, content: "전환을 늦춰 보세요.", createdAt: null }])));
  assert.equal([...browser.document.querySelectorAll("button")].some((element) => element.textContent === "제출 삭제"), false, "a reviewed submission offers no deletion");
  await act(async () => root.render(detail([], new Date())));
  assert.equal([...browser.document.querySelectorAll("button")].some((element) => element.textContent === "제출 삭제"), false, "a submission Stann acknowledged offers no deletion");
  await act(async () => root.render(detail([])));
  await press("제출 삭제");
  assert.equal(browser.document.activeElement?.textContent, "취소", "focus starts on the safe choice");
  assert.deepEqual(requests, []);
  await press("취소");
  assert.equal(browser.document.activeElement?.textContent, "제출 삭제", "cancel returns focus to the trigger");
  assert.equal(browser.document.querySelector('[aria-label="제출 삭제 확인"]'), null);
  await press("제출 삭제");
  await press("삭제");
  assert.match(browser.document.querySelector('[role="alert"]')?.textContent ?? "", /피드백이 등록된 제출/u);
  assert.ok(browser.document.querySelector('[aria-label="제출 삭제 확인"]'), "the confirmation stays open after a refusal");
  assert.deepEqual(routerReplacements, []);
  await press("삭제");
  assert.deepEqual(requests, ["mistake", "mistake"]);
  assert.deepEqual(routerReplacements, [listHref], "a confirmed deletion returns to the list, which reloads without the submission");
});

test("a free submission without feedback is edited in place from the detail view with its current link and text", async (context) => {
  const requests: { id: string; mediaUrl: string; text: string }[] = [];
  editFreeSubmission = async (assignmentId, _previous, data) => {
    requests.push({ id: assignmentId, mediaUrl: String(data.get("mediaUrl")), text: String(data.get("text")) });
    return { success: true, id: assignmentId };
  };
  context.after(() => { editFreeSubmission = async () => ({ error: "테스트 미설정" }); });
  const listHref = "/dashboard/student?section=workspace&view=assignments";
  const detail = (feedbackList: { id: string; timeMarker: number | null; content: string; createdAt: Date | null }[], task: null | { id: string; title: string; descriptionHtml: string; formatLabel: string; dueLabel: string | null; late: boolean } = null, reviewedAt: Date | null = null) => (
    <AssignmentDetailClient
      assignmentId="free-1" actorId="student-edit" mediaUrl={null} textHtml={"<p>첫 문단</p><p>둘째 &lt;문단&gt;</p>"} analysis={null} task={task} feedbackList={feedbackList} reviewedAt={reviewedAt}
      isAdmin={false} deleteReturnTo={listHref} title="글 제출" submittedLabel="2026년 10월 18일 19:05 제출"
      submittedLabelShort="10월 18일 19:05 제출" breadcrumb={{ href: listHref, label: "과제" }} returnTo={listHref}
    />
  );
  const root = await render(context, detail([{ id: "reviewed", timeMarker: null, content: "좋아요", createdAt: null }]));
  const hasEditButton = () => [...browser.document.querySelectorAll("button")].some((element) => element.textContent === "제출 수정");
  assert.equal(hasEditButton(), false, "피드백이 달린 제출은 고칠 수 없다");
  await act(async () => root.render(detail([], { id: "task-1", title: "글 과제", descriptionHtml: "", formatLabel: "글", dueLabel: null, late: false })));
  const taskEditLink = () => [...browser.document.querySelectorAll("a")].find((element) => element.textContent === "제출 수정");
  assert.equal(hasEditButton(), false, "과제 제출은 이 화면이 아니라 과제 목록의 제출 폼에서 고친다");
  assert.equal(taskEditLink()?.getAttribute("href"), "/dashboard/student?section=workspace&view=assignments&task=task-1", "과제 제출의 제출 수정은 그 과제 폼을 펼친 목록으로 간다");
  await act(async () => root.render(detail([], null, new Date())));
  assert.ok(hasEditButton(), "Stann이 확인한 자유 제출도 고칠 수 있다");
  assert.match(browser.document.body.textContent ?? "", /고치면 다시 피드백 대기로 돌아갑니다/u);
  await act(async () => root.render(detail([], { id: "task-1", title: "글 과제", descriptionHtml: "", formatLabel: "글", dueLabel: null, late: false }, new Date())));
  assert.ok(taskEditLink(), "확인한 과제 제출도 고칠 수 있다");
  assert.match(browser.document.body.textContent ?? "", /고치면 다시 피드백 대기로 돌아갑니다/u);
  await act(async () => root.render(detail([{ id: "reviewed", timeMarker: null, content: "좋아요", createdAt: null }], { id: "task-1", title: "글 과제", descriptionHtml: "", formatLabel: "글", dueLabel: null, late: false })));
  assert.equal(taskEditLink(), undefined, "피드백이 달린 과제 제출은 고칠 수 없다");
  await act(async () => root.render(detail([])));
  await press("제출 수정");
  await settle();
  const textarea = browser.document.getElementById("free-submission-free-1-text") as unknown as HTMLTextAreaElement;
  assert.equal(textarea.value, "첫 문단\n\n둘째 <문단>");
  assert.equal((browser.document.getElementById("free-submission-free-1-media-url") as unknown as HTMLInputElement).value, "");
  await press("수정 저장");
  await settle();
  assert.deepEqual(requests, [{ id: "free-1", mediaUrl: "", text: "첫 문단\n\n둘째 <문단>" }]);
  assert.equal(browser.document.getElementById("free-submission-free-1-text"), null, "저장 뒤 폼을 닫는다");
  assert.ok(hasEditButton());
});

test("과제 확인함: 상세 머리는 피드백 대기·확인함·피드백 완료에 맞는 버튼만 두고, 학생 안내와 다음 항목 막대를 보인다", async (context) => {
  const { AssignmentReviewStatusRow, AssignmentAcknowledgedNotice, QueueNextBar } = reviewControls;
  const calls: [string, boolean][] = [];
  markReviewed = async (id, reviewed) => {
    calls.push([id, reviewed]);
    return reviewed ? { success: false, error: "피드백이 달린 제출은 확인함으로 표시하지 않습니다." } : { success: true, reviewedAt: null };
  };
  context.after(() => { markReviewed = async () => ({ success: true, reviewedAt: null }); });
  const reviewedAt = new Date("2026-11-08T23:20:00.000Z"); // KST 11월 9일 08:20

  const pending = await render(context, <AssignmentReviewStatusRow assignmentId="a1" feedbackCount={0} reviewedAt={null} />);
  assert.match(browser.document.body.textContent ?? "", /피드백 대기/u);
  await press("확인함으로 표시");
  await settle();
  assert.deepEqual(calls, [["a1", true]]);
  assert.match(browser.document.querySelector('[role="alert"]')?.textContent ?? "", /피드백이 달린 제출/u, "실패 이유를 알린다");

  await act(async () => pending.render(<AssignmentReviewStatusRow assignmentId="a1" feedbackCount={0} reviewedAt={reviewedAt} />));
  assert.match(browser.document.body.textContent ?? "", /확인함 · 11월 9일 08:20/u);
  assert.equal([...browser.document.querySelectorAll("button")].some((node) => node.textContent?.includes("확인함으로 표시")), false);
  await press("확인 취소");
  await settle();
  assert.deepEqual(calls.at(-1), ["a1", false]);

  await act(async () => pending.render(<AssignmentReviewStatusRow assignmentId="a1" feedbackCount={2} reviewedAt={reviewedAt} />));
  assert.match(browser.document.body.textContent ?? "", /피드백 완료 · 2/u);
  assert.equal(browser.document.querySelectorAll("button").length, 0, "피드백이 있으면 확인 버튼을 두지 않는다");

  await act(async () => pending.render(<>
    <AssignmentAcknowledgedNotice reviewedAt={reviewedAt} />
    <QueueNextBar queueNext={{ remaining: 3, queueHref: "/dashboard/admin?section=work", next: { href: "/dashboard/student/assignments/a2?from=work", label: "이학생 · 하우스 롱셋" } }} />
    <QueueNextBar queueNext={{ remaining: 0, queueHref: "/dashboard/admin?section=work", next: null }} />
  </>));
  const text = browser.document.body.textContent ?? "";
  assert.match(text, /Stann이 확인했습니다 · 11월 9일/u);
  assert.match(text, /따로 남긴 피드백은 없습니다\. 제출을 고치면 다시 피드백 대기로 돌아갑니다\./u);
  assert.match(text, /남은 피드백 대기 3건/u);
  const links = [...browser.document.querySelectorAll("a")].map((link) => [link.textContent, link.getAttribute("href")]);
  assert.deepEqual(links, [
    ["다음: 이학생 · 하우스 롱셋", "/dashboard/student/assignments/a2?from=work"],
    ["업무함으로 →", "/dashboard/admin?section=work"],
  ]);
  assert.match(text, /피드백 대기를 모두 처리했습니다/u);
});

test("피드백 고치기: 관리자는 그 자리에서 내용·시점을 고치고, 취소하면 원래 줄로 돌아가며 실패는 입력을 남긴 채 알린다", async (context) => {
  const sent: unknown[][] = [];
  let reply: Awaited<ReturnType<typeof editFeedback>> = { success: false, error: "다른 화면에서 이 피드백이 먼저 바뀌었습니다. 새로고침한 뒤 다시 고쳐 주세요." };
  editFeedback = async (...args) => { sent.push(args); return reply; };
  context.after(() => { editFeedback = async () => ({ success: true }); });
  browser.localStorage.clear();
  const list = [{ id: "fb-1", timeMarker: 90, content: "처음 내용", createdAt: null }];
  await render(context, <TimelineFeedback assignmentId="edit-assignment" actorId="admin-edit" feedbackList={list} isAdmin />);

  await press("01:30 피드백 고치기");
  await settle();
  const form = browser.document.querySelector('form[aria-label="01:30 피드백 고치기"]');
  assert.ok(form, "고치기 줄이 열린다");
  const [timeInput, contentInput] = [...form.querySelectorAll("input")] as unknown as HTMLInputElement[];
  assert.equal(timeInput?.value, "01:30");
  assert.equal(contentInput?.value, "처음 내용");
  const setValue = (input: HTMLInputElement, value: string) => {
    const setter = Object.getOwnPropertyDescriptor(browser.HTMLInputElement.prototype, "value")?.set;
    setter?.call(input, value);
    input.dispatchEvent(new browser.Event("input", { bubbles: true }) as unknown as Event);
  };
  await act(async () => {
    setValue(timeInput!, "03:12");
    setValue(contentInput!, "하이햇 패턴이 바뀌는 지점에서 볼륨이 튐");
  });
  await press("저장");
  await settle();
  assert.deepEqual(sent, [["fb-1", { timeMarker: "03:12", content: "하이햇 패턴이 바뀌는 지점에서 볼륨이 튐" }, { content: "처음 내용", timeMarker: 90, timeMarkerEnd: null }]]);
  assert.match(browser.document.querySelector('[role="alert"]')?.textContent ?? "", /먼저 바뀌었습니다/u);
  const kept = browser.document.querySelectorAll('form[aria-label="01:30 피드백 고치기"] input')[1] as unknown as HTMLInputElement | undefined;
  assert.equal(kept?.value, "하이햇 패턴이 바뀌는 지점에서 볼륨이 튐", "실패해도 쓴 내용은 남는다");

  await press("취소");
  await settle();
  assert.equal(browser.document.querySelector('form[aria-label="01:30 피드백 고치기"]'), null);
  assert.match(browser.document.body.textContent ?? "", /처음 내용/u);

  reply = { success: true };
  await press("01:30 피드백 고치기");
  await settle();
  await press("저장");
  await settle();
  assert.equal(browser.document.querySelector('form[aria-label="01:30 피드백 고치기"]'), null, "저장하면 고치기 줄을 닫는다");
});

test("피드백 고치기: 고치는 사이 화면 값이 바뀌어도, 예전 보관본을 되살려도 시작한 값을 기준(expected)으로 보내 덮지 않는다", async (context) => {
  const sent: unknown[][] = [];
  editFeedback = async (...args) => { sent.push(args); return { success: false, error: "다른 화면에서 이 피드백이 먼저 바뀌었습니다. 새로고침한 뒤 다시 고쳐 주세요." }; };
  context.after(() => { editFeedback = async () => ({ success: true }); });
  browser.localStorage.clear();
  const listA = [{ id: "fb-cas", timeMarker: 90, content: "A 내용", createdAt: null }];
  const listB = [{ id: "fb-cas", timeMarker: 120, content: "B 내용", createdAt: null }];
  const setValue = (input: HTMLInputElement, value: string) => {
    const setter = Object.getOwnPropertyDescriptor(browser.HTMLInputElement.prototype, "value")?.set;
    setter?.call(input, value);
    input.dispatchEvent(new browser.Event("input", { bubbles: true }) as unknown as Event);
  };
  const root = await render(context, <TimelineFeedback assignmentId="cas-assignment" actorId="admin-cas" feedbackList={listA} isAdmin />);

  await press("01:30 피드백 고치기");
  await settle();
  const contentInput = browser.document.querySelectorAll('form[aria-label="01:30 피드백 고치기"] input')[1] as unknown as HTMLInputElement;
  assert.equal(contentInput.value, "A 내용");
  await act(async () => { setValue(contentInput, "A를 고친 내용"); });
  await settle();

  // 고치는 중에 다른 화면의 저장으로 props가 B로 새로 고쳐진다.
  await act(async () => root.render(<TimelineFeedback assignmentId="cas-assignment" actorId="admin-cas" feedbackList={listB} isAdmin />));
  await settle();
  assert.ok(browser.document.querySelector("form"), "고치기 줄은 그대로 열려 있다");
  await press("저장");
  await settle();
  assert.deepEqual(sent.at(-1), ["fb-cas", { timeMarker: "01:30", content: "A를 고친 내용" }, { content: "A 내용", timeMarker: 90, timeMarkerEnd: null }], "기준값은 시작한 A다(B가 아니다)");
  assert.match(browser.document.querySelector('[role="alert"]')?.textContent ?? "", /먼저 바뀌었습니다/u, "서버가 충돌로 거절한다");

  // 화면을 닫았다 B 값으로 다시 열어 이 기기의 예전 보관본(A 기준)을 되살려도 기준값은 A다.
  await act(async () => root.render(<></>));
  await settle();
  await act(async () => root.render(<TimelineFeedback assignmentId="cas-assignment" actorId="admin-cas" feedbackList={listB} isAdmin />));
  await settle();
  await press("02:00 피드백 고치기");
  await settle();
  const restored = browser.document.querySelectorAll('form[aria-label="02:00 피드백 고치기"] input')[1] as unknown as HTMLInputElement;
  assert.equal(restored.value, "A를 고친 내용", "보관본을 되살린다");
  await press("저장");
  await settle();
  assert.deepEqual(sent.at(-1)?.[2], { content: "A 내용", timeMarker: 90, timeMarkerEnd: null }, "되살린 보관본은 자기 기준값(A)으로 보내 충돌이 난다");
  assert.equal(sent.length, 2);
});

test("피드백 고치기: 기준값 없는 예전 보관본은 바로 저장하지 못하고, 지금 값과 비교해 '이 내용으로 바꾸기'를 고른 뒤에만 지금 값을 기준으로 보낸다", async (context) => {
  const sent: unknown[][] = [];
  editFeedback = async (...args) => { sent.push(args); return { success: true }; };
  context.after(() => { editFeedback = async () => ({ success: true }); });
  browser.localStorage.clear();
  // 기준값(expected)을 남기기 전 버전이 A를 고치던 보관본. 그 사이 서버 값은 B로 바뀌었다.
  browser.localStorage.setItem(
    createDocumentDraftKey("assignment-feedback", "admin-legacy", "edit:fb-legacy"),
    serializeFormDraft({ timeMarker: "01:30", content: "A를 고친 예전 내용" }),
  );
  const listB = [{ id: "fb-legacy", timeMarker: 120, content: "B 내용", createdAt: null }];
  await render(context, <TimelineFeedback assignmentId="legacy-assignment" actorId="admin-legacy" feedbackList={listB} isAdmin />);
  await press("02:00 피드백 고치기");
  await settle();

  const form = browser.document.querySelector('form[aria-label="02:00 피드백 고치기"]');
  assert.ok(form);
  const recovered = form.querySelector('section[aria-label="이전에 고치던 내용"]');
  assert.ok(recovered, "예전 보관본은 따로 보인다");
  assert.match(recovered.textContent ?? "", /지금 값02:00B 내용/u, "지금 값을 보인다");
  assert.match(recovered.textContent ?? "", /고치던 내용01:30A를 고친 예전 내용/u, "고치던 내용을 나란히 보인다");
  const inputs = [...form.querySelectorAll("input")] as unknown as HTMLInputElement[];
  assert.equal(inputs[1]?.value, "B 내용", "입력 칸은 지금 값 그대로다");
  const save = button("저장");
  assert.equal(save.hasAttribute("disabled"), true, "고르기 전에는 저장할 수 없다");
  await act(async () => { form.dispatchEvent(new browser.Event("submit", { bubbles: true, cancelable: true })); });
  await settle();
  assert.equal(sent.length, 0, "submit을 보내도 저장하지 않는다");

  await press("이 내용으로 바꾸기");
  await settle();
  assert.equal(form.querySelector('section[aria-label="이전에 고치던 내용"]'), null);
  const applied = [...form.querySelectorAll("input")] as unknown as HTMLInputElement[];
  assert.equal(applied[0]?.value, "01:30");
  assert.equal(applied[1]?.value, "A를 고친 예전 내용");
  await press("저장");
  await settle();
  assert.deepEqual(sent, [["fb-legacy", { timeMarker: "01:30", content: "A를 고친 예전 내용" }, { content: "B 내용", timeMarker: 120, timeMarkerEnd: null }]], "비교하고 고른 뒤에야 지금 값(B)을 기준으로 보낸다");
});

test("피드백 고치기: Esc는 줄만 닫고 고치던 내용은 이 기기에 남기며, 한글 조합 중 Esc는 무시한다", async (context) => {
  editFeedback = async () => ({ success: true });
  browser.localStorage.clear();
  const list = [{ id: "fb-esc", timeMarker: 90, content: "처음 내용", createdAt: null }];
  await render(context, <TimelineFeedback assignmentId="esc-assignment" actorId="admin-esc" feedbackList={list} isAdmin />);
  const setValue = (input: HTMLInputElement, value: string) => {
    const setter = Object.getOwnPropertyDescriptor(browser.HTMLInputElement.prototype, "value")?.set;
    setter?.call(input, value);
    input.dispatchEvent(new browser.Event("input", { bubbles: true }) as unknown as Event);
  };
  const escape = async (input: HTMLInputElement, isComposing: boolean) => {
    await act(async () => {
      input.dispatchEvent(new browser.KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true, isComposing }) as unknown as Event);
    });
    await settle();
  };
  const formSelector = 'form[aria-label="01:30 피드백 고치기"]';

  await press("01:30 피드백 고치기");
  await settle();
  const contentInput = browser.document.querySelectorAll(`${formSelector} input`)[1] as unknown as HTMLInputElement;
  await act(async () => { setValue(contentInput, "고치던 내용"); });
  await settle();

  await escape(contentInput, true);
  assert.ok(browser.document.querySelector(formSelector), "조합 중 Esc는 줄을 닫지 않는다");

  await escape(contentInput, false);
  assert.equal(browser.document.querySelector(formSelector), null, "Esc는 줄을 닫는다");

  await press("01:30 피드백 고치기");
  await settle();
  const reopened = browser.document.querySelectorAll(`${formSelector} input`)[1] as unknown as HTMLInputElement;
  assert.equal(reopened.value, "고치던 내용", "다시 열면 고치던 내용이 되살아난다");

  // 취소는 보관본까지 버린다.
  await press("취소");
  await settle();
  await press("01:30 피드백 고치기");
  await settle();
  assert.equal((browser.document.querySelectorAll(`${formSelector} input`)[1] as unknown as HTMLInputElement).value, "처음 내용");
});

test("피드백 고치기: 기준값 없는 예전 보관본을 버리면 지금 값에서 다시 고친다", async (context) => {
  const sent: unknown[][] = [];
  editFeedback = async (...args) => { sent.push(args); return { success: true }; };
  context.after(() => { editFeedback = async () => ({ success: true }); });
  browser.localStorage.clear();
  const key = createDocumentDraftKey("assignment-feedback", "admin-legacy-2", "edit:fb-legacy-2");
  browser.localStorage.setItem(key, serializeFormDraft({ timeMarker: "01:30", content: "예전 내용" }));
  await render(context, <TimelineFeedback assignmentId="legacy-assignment-2" actorId="admin-legacy-2" feedbackList={[{ id: "fb-legacy-2", timeMarker: 120, content: "B 내용", createdAt: null }]} isAdmin />);
  await press("02:00 피드백 고치기");
  await settle();
  await press("버리기");
  await settle();
  const form = browser.document.querySelector('form[aria-label="02:00 피드백 고치기"]');
  assert.ok(form);
  assert.equal(form.querySelector('section[aria-label="이전에 고치던 내용"]'), null);
  assert.equal(browser.localStorage.getItem(key), null, "버린 보관본은 이 기기에서도 지운다");
  assert.equal(button("저장").hasAttribute("disabled"), false);
  assert.equal(sent.length, 0);
});

test("제출 수정은 저장된 제출보다 오래된 이 기기 초안을 지우고 알리며, 더 새 초안은 그대로 복원한다", async (context) => {
  browser.localStorage.clear();
  editFreeSubmission = async () => ({ error: "테스트 미설정" });
  const listHref = "/dashboard/student?section=workspace&view=assignments";
  const savedAt = new Date("2026-11-14T03:00:00.000Z");
  const before = { getAccountDraft, saveAccountDraft };
  context.after(() => { ({ getAccountDraft, saveAccountDraft } = before); });
  const versions: (number | null)[] = [];
  getAccountDraft = async (key) => ({ ok: true, draft: key === "free-submission:free-stale"
    ? { payloadJson: JSON.stringify({ mediaUrl: "", text: "다른 기기에서 고친 글" }), version: 7, updatedAt: savedAt }
    : null });
  saveAccountDraft = async (_, __, base) => {
    versions.push(base);
    return { status: "saved", version: 8, updatedAt: new Date() };
  };
  const detail = (assignmentId: string, actorId: string) => (
    <AssignmentDetailClient
      key={`${assignmentId}:${actorId}`}
      assignmentId={assignmentId} actorId={actorId} mediaUrl={null} textHtml="<p>다른 기기에서 고친 글</p>" savedAt={savedAt} analysis={null} task={null} feedbackList={[]}
      isAdmin={false} deleteReturnTo={listHref} title="글 제출" submittedLabel="2026년 11월 14일 12:00 제출"
      submittedLabelShort="11월 14일 12:00 제출" breadcrumb={{ href: listHref, label: "과제" }} returnTo={listHref}
    />
  );
  const staleKey = createDocumentDraftKey("assignment-feedback", "student-stale", "free-submission:free-stale");
  browser.localStorage.setItem(staleKey, serializeFormDraft({ mediaUrl: "", text: "이 기기의 옛 초안" }, savedAt.getTime() - 60_000));
  const root = await render(context, detail("free-stale", "student-stale"));
  await press("제출 수정");
  await settle();
  const textarea = () => browser.document.getElementById("free-submission-free-stale-text") as unknown as HTMLTextAreaElement;
  assert.equal(textarea().value, "다른 기기에서 고친 글", "저장된 제출을 보인다");
  assert.match(browser.document.body.textContent ?? "", /다른 기기에서 고친 내용이 있습니다\. 이 기기에 남아 있던 이전 작성 내용은 지웠습니다\./u);
  assert.equal(browser.localStorage.getItem(staleKey), null, "오래된 초안은 남기지 않는다");
  assert.doesNotMatch(browser.document.body.textContent ?? "", /복구 가능한 작성본/u);

  // 다시 쓰기 시작하면 안내를 거두고 평소 임시 저장 문구로 돌아간다.
  const setter = Object.getOwnPropertyDescriptor(browser.HTMLTextAreaElement.prototype, "value")?.set;
  await act(async () => {
    textarea().focus();
    setter?.call(textarea(), "다른 기기에서 고친 글에 이어 씀");
    textarea().dispatchEvent(new browser.Event("input", { bubbles: true }) as unknown as Event);
  });
  await settle();
  assert.doesNotMatch(browser.document.body.textContent ?? "", /이전 작성 내용은 지웠습니다/u);
  await act(async () => textarea().blur());
  assert.deepEqual(versions, [7], "제출과 같은 이전 사본의 실제 버전으로 한 번만 갱신한다");
  await press("닫기");

  // 이 기기 초안이 더 새것이면 지금처럼 복원한다.
  const freshKey = createDocumentDraftKey("assignment-feedback", "student-fresh", "free-submission:free-fresh");
  browser.localStorage.setItem(freshKey, serializeFormDraft({ mediaUrl: "", text: "방금 쓰던 초안" }, savedAt.getTime() + 60_000));
  await act(async () => root.render(detail("free-fresh", "student-fresh")));
  await settle();
  await press("제출 수정");
  await settle();
  assert.equal((browser.document.getElementById("free-submission-free-fresh-text") as unknown as HTMLTextAreaElement).value, "방금 쓰던 초안");
  assert.match(browser.document.body.textContent ?? "", /저장되지 않은 작성 내용을 복원했습니다/u);
  assert.doesNotMatch(browser.document.body.textContent ?? "", /이전 작성 내용은 지웠습니다/u);
  assert.notEqual(browser.localStorage.getItem(freshKey), null);
});

test("제출 폼 링크 칸의 Enter는 제출하지 않고 글 칸으로 넘어간다", async (context) => {
  browser.localStorage.clear();
  editFreeSubmission = async () => ({ error: "테스트 미설정" });
  const listHref = "/dashboard/student?section=workspace&view=assignments";
  await render(context, (
    <AssignmentDetailClient
      assignmentId="free-enter" actorId="student-enter" mediaUrl="https://youtu.be/dQw4w9WgXcQ" textHtml={null} savedAt={new Date("2026-11-14T03:00:00.000Z")}
      analysis={null} task={null} feedbackList={[]} isAdmin={false} deleteReturnTo={listHref} title="링크 제출"
      submittedLabel="2026년 11월 14일 12:00 제출" submittedLabelShort="11월 14일 12:00 제출" breadcrumb={{ href: listHref, label: "과제" }} returnTo={listHref}
    />
  ));
  const media = browser.document.querySelector('[class*="@min-[720px]:grid-cols-"]');
  assert.ok(media?.parentElement?.parentElement?.classList.contains("@container"), "공통 본문 틀이 container다");
  assert.ok(media?.firstElementChild?.classList.contains("md:@min-[720px]:sticky"));
  assert.equal(media?.firstElementChild?.classList.contains("md:sticky"), false, "한 열에 독립적인 고정 규칙을 두지 않는다");
  assert.ok(media?.classList.contains("md:@min-[720px]:gap-7"));
  assert.ok(media?.classList.contains("md:@min-[900px]:gap-10"));
  await press("제출 수정");
  await settle();
  const link = browser.document.getElementById("free-submission-free-enter-media-url") as unknown as HTMLInputElement;
  assert.ok(link, "링크 칸");
  link.focus();
  const enter = new browser.KeyboardEvent("keydown", { key: "Enter", bubbles: true, cancelable: true });
  await act(async () => { link.dispatchEvent(enter as unknown as Event); });
  assert.equal(enter.defaultPrevented, true, "Enter로 암묵 제출하지 않는다");
  assert.equal(browser.document.activeElement?.id, "free-submission-free-enter-text", "글 칸으로 넘어간다");
  assert.equal(link.getAttribute("enterkeyhint"), "next");
});

test("받은 과제 제출 수정도 다른 기기에서 제출한 뒤 남은 이 기기 초안을 지우고 알린다", async (context) => {
  browser.localStorage.clear();
  const submittedAt = new Date("2026-11-14T03:00:00.000Z");
  const task = {
    id: "task-stale", title: "연습 일지", descriptionHtml: "<p>이번 주 연습</p>", submissionFormat: "TEXT" as const,
    dueAt: new Date(Date.now() + 86_400_000), occurrenceDate: null, recurrenceId: null, closedAt: null, version: 1, createdAt: new Date(),
    submission: { id: "submission-stale", mediaUrl: null, textHtml: "<p>다른 기기에서 낸 글</p>", analysisJson: null, submittedAt, updatedAt: null, reviewedAt: null, feedbackCount: 0 },
  };
  const key = createDocumentDraftKey("assignment-feedback", "student-task-stale", "task-submission:task-stale");
  browser.localStorage.setItem(key, serializeFormDraft({ mediaUrl: "", text: "내기 전에 이 기기에서 쓰던 글" }, submittedAt.getTime() - 3_600_000));
  await render(context, <AssignmentView actorId="student-task-stale" initialAssignments={[]} initialTasks={[task]} />);
  await press("제출 수정");
  await settle();
  const textarea = browser.document.getElementById("task-task-stale-text");
  assert.ok(textarea instanceof browser.HTMLTextAreaElement);
  assert.equal(textarea.value, "다른 기기에서 낸 글");
  assert.match(browser.document.body.textContent ?? "", /다른 기기에서 고친 내용이 있습니다\. 이 기기에 남아 있던 이전 작성 내용은 지웠습니다\./u);
  assert.equal(browser.localStorage.getItem(key), null);
});
