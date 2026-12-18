import assert from "node:assert/strict";
import { after, before, mock, test, type TestContext } from "node:test";
import { eq } from "drizzle-orm";
import { lessonGroupMembers, lessonGroups, privateNotes, profiles } from "@/db/schema";
import type { AuthSession } from "@/lib/auth-guard";
import { createIsolatedPortalD1, type IsolatedPortalD1 } from "@/test/isolated-d1";

let activeDb: IsolatedPortalD1["db"];
let session: AuthSession | null;
let actions: typeof import("@/lib/actions/noteReferences");
mock.module("@/auth", { namedExports: { auth: async () => session } });
mock.module("@/db/client", {
  namedExports: {
    createDb: () => activeDb,
    createDbContext: () => ({ kind: "d1", db: activeDb }),
  },
});
before(async () => { actions = await import("@/lib/actions/noteReferences"); });
after(() => mock.restoreAll());

function signIn(id: string, role: "admin" | "student") {
  session = { expires: "2099-01-01T00:00:00.000Z", user: { id, role, email: `${id}@example.com`, name: id, image: null } };
}

const date = new Date("2026-12-09T12:00:00Z");

async function setup(t: TestContext) {
  const isolated = await createIsolatedPortalD1();
  activeDb = isolated.db;
  t.after(() => isolated.dispose());
  await activeDb.insert(profiles).values([
    { id: "admin", role: "admin", email: "admin@example.com" },
    ...["a", "b", "c", "d"].map((id) => ({ id, role: "student" as const, email: `${id}@example.com`, displayName: `학생 ${id}` })),
  ]);
  await activeDb.insert(lessonGroups).values([{ id: "group-a", name: "A" }, { id: "group-b", name: "B" }]);
  await activeDb.insert(lessonGroupMembers).values([
    { groupId: "group-a", studentId: "a" }, { groupId: "group-a", studentId: "b" },
    { groupId: "group-b", studentId: "c" },
  ]);
  const note = (id: string, studentId = "a", fields: Partial<typeof privateNotes.$inferInsert> = {}) =>
    ({ id, title: id, studentId, authorId: "admin", createdAt: date, updatedAt: date, contentHtml: "<p>저장된 본문</p>", ...fields });
  await activeDb.insert(privateNotes).values([
    note("primary"), note("trashed", "a", { deletedAt: date }), note("member", "b"), note("outsider", "c"),
    note("group-primary", "a", { groupId: "group-a" }), note("foreign-group", "c", { groupId: "group-b" }),
  ]);
  for (let i = 0; i < 12; i += 1) {
    await activeDb.insert(privateNotes).values(note(`past-${String(i).padStart(2, "0")}`));
  }
  signIn("admin", "admin");
}

const personal = { kind: "note", noteId: "primary" } as const;
const group = { kind: "note", noteId: "group-primary" } as const;
const denied = { status: "denied" };

test("personal note list is cursor paginated, omits own, trashed and group notes, and returns no bodies", async (t) => {
  await setup(t);
  const first = await actions.listNoteReferences(personal);
  assert.equal(first.status, "ok");
  if (first.status !== "ok") return;
  assert.deepEqual(first.data.rows.map(({ id }) => id), ["past-11", "past-10", "past-09", "past-08", "past-07", "past-06", "past-05", "past-04", "past-03", "past-02"]);
  assert.ok(first.data.rows.every((row) => !("contentHtml" in row)));
  assert.ok(first.data.next);
  const next = await actions.listNoteReferences(personal, first.data.next);
  assert.equal(next.status, "ok");
  if (next.status !== "ok") return;
  assert.deepEqual(next.data.rows.map(({ id }) => id), ["past-01", "past-00"]);
  assert.equal(next.data.next, null);
});

test("administrator can read only the saved snapshot in the current student's scope", async (t) => {
  await setup(t);
  const result = await actions.readNoteReference(personal, "past-11");
  assert.deepEqual(result, { status: "ok", data: {
    id: "past-11", title: "past-11", studentId: "a", studentName: "학생 a", noteDate: null, createdAt: date, updatedAt: date, contentHtml: "<p>저장된 본문</p>",
  } });
  assert.deepEqual(await actions.readNoteReference(personal, "primary"), { status: "duplicate" });
  for (const id of ["member", "outsider", "trashed", "group-primary", "missing"]) {
    assert.deepEqual(await actions.readNoteReference(personal, id), denied);
  }
  assert.deepEqual(await actions.listNoteReferences({ kind: "note", noteId: "trashed" }), denied);
  assert.deepEqual(await actions.readNoteReference({ kind: "note", noteId: "missing" }, "past-11"), denied);
  await activeDb.update(privateNotes).set({ deletedAt: date }).where(eq(privateNotes.id, "past-11"));
  assert.deepEqual(await actions.readNoteReference(personal, "past-11"), denied);
  signIn("a", "student");
  assert.deepEqual(await actions.listNoteReferences(personal), denied);
  assert.deepEqual(await actions.readNoteReference(personal, "past-10"), denied);
  session = null;
  assert.deepEqual(await actions.listNoteReferences(personal), denied);
});

test("group scope contains current members' personal notes and checks draft membership on the server", async (t) => {
  await setup(t);
  assert.equal((await actions.readNoteReference(group, "member")).status, "ok");
  assert.equal((await actions.readNoteReference(group, "past-10")).status, "ok");
  for (const id of ["outsider", "foreign-group", "trashed"]) {
    assert.deepEqual(await actions.readNoteReference(group, id), denied);
  }
  assert.deepEqual(await actions.readNoteReference(group, "group-primary"), { status: "duplicate" });
  const draft = { kind: "new", studentId: "a", groupId: "group-a" } as const;
  assert.equal((await actions.readNoteReference(draft, "member")).status, "ok");
  assert.deepEqual(await actions.readNoteReference({ ...draft, groupId: "group-b" }, "outsider"), denied);
  assert.deepEqual(await actions.listNoteReferences({ ...draft, studentId: "admin", groupId: null }), denied);
  assert.deepEqual(await actions.listNoteReferences({ ...draft, studentId: "d", groupId: null }), { status: "ok", data: { rows: [], next: null } });
  await activeDb.update(profiles).set({ accountStatus: "ARCHIVED", archivedAt: date }).where(eq(profiles.id, "b"));
  assert.deepEqual(await actions.readNoteReference(group, "member"), denied);
  await activeDb.update(profiles).set({ accountStatus: "ACTIVE", archivedAt: null }).where(eq(profiles.id, "b"));
  await activeDb.delete(lessonGroupMembers).where(eq(lessonGroupMembers.studentId, "b"));
  assert.deepEqual(await actions.readNoteReference(group, "member"), denied);
  await activeDb.delete(lessonGroupMembers).where(eq(lessonGroupMembers.studentId, "a"));
  assert.deepEqual(await actions.listNoteReferences(draft), denied);
});

test("an existing personal note loses reference access when its student is archived or is no longer a student", async (t) => {
  await setup(t);
  assert.equal((await actions.listNoteReferences(personal)).status, "ok");
  assert.equal((await actions.readNoteReference(personal, "past-10")).status, "ok");

  await activeDb.update(profiles).set({ accountStatus: "ARCHIVED", archivedAt: date }).where(eq(profiles.id, "a"));
  assert.deepEqual(await actions.listNoteReferences(personal), denied);
  assert.deepEqual(await actions.readNoteReference(personal, "past-10"), denied);

  await activeDb.update(profiles).set({ accountStatus: "ACTIVE", archivedAt: null, role: "admin" }).where(eq(profiles.id, "a"));
  assert.deepEqual(await actions.listNoteReferences(personal), denied);
  assert.deepEqual(await actions.readNoteReference(personal, "past-10"), denied);
});

test("live editor admission rechecks membership, role, archive, trash and the separate rollout", async (t) => {
  const previous = process.env.NOTE_PANE_EDIT_ENABLED;
  t.after(() => {
    if (previous === undefined) delete process.env.NOTE_PANE_EDIT_ENABLED;
    else process.env.NOTE_PANE_EDIT_ENABLED = previous;
  });
  process.env.NOTE_PANE_EDIT_ENABLED = "true";
  await setup(t);
  const live = await actions.openNoteReferenceEditor(personal, "past-11");
  assert.equal(live.status, "ok");
  if (live.status === "ok") assert.equal(live.data.version, 1);
  assert.deepEqual(await actions.openNoteReferenceEditor(personal, "primary"), { status: "duplicate" });
  for (const id of ["member", "outsider", "trashed", "foreign-group"]) {
    assert.deepEqual(await actions.openNoteReferenceEditor(personal, id), denied);
  }
  assert.equal((await actions.openNoteReferenceEditor(group, "member")).status, "ok");
  await activeDb.delete(lessonGroupMembers).where(eq(lessonGroupMembers.studentId, "b"));
  assert.deepEqual(await actions.openNoteReferenceEditor(group, "member"), denied);
  await activeDb.update(profiles).set({ accountStatus: "ARCHIVED", archivedAt: date }).where(eq(profiles.id, "a"));
  assert.deepEqual(await actions.openNoteReferenceEditor(personal, "past-11"), denied);
  await activeDb.update(profiles).set({ accountStatus: "ACTIVE", archivedAt: null }).where(eq(profiles.id, "a"));
  await activeDb.update(privateNotes).set({ deletedAt: date }).where(eq(privateNotes.id, "past-11"));
  assert.deepEqual(await actions.openNoteReferenceEditor(personal, "past-11"), denied);
  signIn("a", "student");
  assert.deepEqual(await actions.openNoteReferenceEditor(personal, "past-10"), denied);
  signIn("admin", "admin");
  process.env.NOTE_PANE_EDIT_ENABLED = "false";
  assert.deepEqual(await actions.openNoteReferenceEditor(personal, "past-10"), denied);
  assert.equal((await actions.readNoteReference(personal, "past-10")).status, "ok");
});
