import assert from "node:assert/strict";
import test from "node:test";
import { INITIAL_PANE_STATE, paneReducer, type PaneBinding, type PaneState } from "./pane-state";

const source: PaneBinding = { owner: "primary-a", scopeKey: "note-a", source: { kind: "note", noteId: "note-a" } };
const open = (state: PaneState = INITIAL_PANE_STATE, sequence = 1) => paneReducer(state, { type: "open", binding: source, sequence });
const request = (noteId: string, sequence: number) => ({ type: "request", request: { kind: "read", noteId }, sequence } as const);
const settle = (sequence: number) => ({ type: "settle", sequence, result: { kind: "error" } } as const);

test("already open reference takes focus without a new request, primary note cannot be selected", () => {
  const opened = open();
  const reading = paneReducer(opened, request("previous", 2));
  const primaryVisible = paneReducer(reading, { type: "select", selected: "primary" });
  const reopened = open(primaryVisible, 3);
  assert.equal(reopened.selected, "reference");
  assert.strictEqual(reopened.reference, reading.reference);
  const duplicate = paneReducer(reopened, request("note-a", 4));
  assert.strictEqual(duplicate.reference, reading.reference);
  assert.equal(duplicate.notice?.message, "지금 편집 중인 노트입니다.");
});

test("late responses cannot overwrite a newer request or reopen a closed pane", () => {
  const newer = paneReducer(paneReducer(open(), request("older", 2)), request("newer", 3));
  assert.strictEqual(paneReducer(newer, settle(2)), newer);
  assert.equal(paneReducer(newer, settle(3)).reference?.result?.kind, "error");
  const closed = paneReducer(newer, { type: "close" });
  assert.strictEqual(paneReducer(closed, settle(3)), INITIAL_PANE_STATE);
  const reopened = open(closed, 4);
  assert.strictEqual(paneReducer(reopened, settle(3)), reopened);
  assert.strictEqual(paneReducer(reopened, { type: "unmount", owner: "previous-primary" }), reopened);
  assert.strictEqual(paneReducer(reopened, { type: "unmount", owner: source.owner }), INITIAL_PANE_STATE);
});

test("draft first save preserves attachment, but changing storage scope or becoming the referenced note closes it", () => {
  const draft: PaneBinding = {
    owner: "draft",
    scopeKey: "new:student:personal",
    source: { kind: "new", studentId: "student", groupId: null },
  };
  const opened = paneReducer(INITIAL_PANE_STATE, { type: "open", binding: draft, sequence: 1 });
  const reading = paneReducer(opened, request("previous", 2));
  const saved = paneReducer(reading, { type: "source", binding: { ...draft, source: { kind: "note", noteId: "now-saved" } } });
  assert.equal(saved.reference?.sequence, 2);
  assert.deepEqual(saved.reference?.request, { kind: "read", noteId: "previous" });
  assert.deepEqual(saved.reference?.binding.source, { kind: "note", noteId: "now-saved" });
  const refreshed = paneReducer(saved, request("previous", 3));
  assert.deepEqual(refreshed.reference?.requestSource, { kind: "note", noteId: "now-saved" });
  const group = paneReducer(reading, { type: "source", binding: { ...draft, scopeKey: "new:student:group" } });
  assert.equal(group.reference, null);
  assert.match(group.notice?.message ?? "", /저장 위치/u);
  assert.strictEqual(paneReducer(group, { type: "unmount", owner: source.owner }), group);
  assert.equal(paneReducer(group, { type: "unmount", owner: draft.owner }).notice, null);
  const same = paneReducer(reading, { type: "source", binding: { ...draft, source: { kind: "note", noteId: "previous" } } });
  assert.equal(same.reference, null);
  assert.match(same.notice?.message ?? "", /편집 중인 노트/u);
  assert.equal(paneReducer(same, { type: "unmount", owner: draft.owner }).notice, null);
});

test("refresh retains a snapshot during loading and network errors, but clears it on denial or replacement", () => {
  const snapshot = {
    id: "previous", title: "지난 노트", studentId: "student-1", studentName: null, noteDate: null, contentHtml: "<p>본문</p>",
    createdAt: new Date(0), updatedAt: new Date(0),
  };
  const loaded = paneReducer(paneReducer(open(), request("previous", 2)), {
    type: "settle", sequence: 2, result: { kind: "read", snapshot },
  });
  const refreshing = paneReducer(loaded, request("previous", 3));
  assert.strictEqual(refreshing.reference?.snapshot, snapshot);
  const networkError = paneReducer(refreshing, settle(3));
  assert.strictEqual(networkError.reference?.snapshot, snapshot);
  const denied = paneReducer(paneReducer(networkError, request("previous", 4)), {
    type: "settle", sequence: 4, result: { kind: "denied" },
  });
  assert.equal(denied.reference?.snapshot, null);
  assert.equal(paneReducer(networkError, request("another", 5)).reference?.snapshot, null);
});
