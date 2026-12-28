import { readdirSync } from "node:fs";
import { join, relative, sep } from "node:path";

export const workspaceIntegrationSuites = [
  "src/test/portal-workspace-navigation.integration.tsx",
  "src/test/portal-workspace-restore.integration.tsx",
  "src/test/portal-workspace-tabs.integration.tsx",
];

// File type is independent of test environment. A new integration suite must
// explicitly belong to a group before it can enter the full integration run.
export const integrationSuites = {
  dom: [
    "src/test/collab-editor.integration.tsx",
    "src/test/create-menu.integration.tsx",
    "src/test/digging-playlist-section.integration.tsx",
    "src/test/document-form-shortcut.integration.tsx",
    "src/test/form-draft-hook.integration.tsx",
    "src/test/image-viewer.integration.tsx",
    "src/test/mention-input.integration.tsx",
    "src/test/portal-assignments.integration.tsx",
    "src/test/portal-calendar-create.integration.tsx",
    "src/test/portal-calendar.integration.tsx",
    "src/test/portal-digging.integration.tsx",
    "src/test/portal-editor-upload.integration.tsx",
    "src/test/portal-lesson-panes.integration.tsx",
    "src/test/portal-media-community.integration.tsx",
    "src/test/portal-shell-navigation.integration.tsx",
    "src/test/portal-students-account.integration.tsx",
    ...workspaceIntegrationSuites,
    "src/test/server-draft-sync.integration.tsx",
    "src/test/student-view-tab.integration.tsx",
    "src/test/theme-mode-menu.integration.tsx",
  ],
  d1: [
    "src/test/admin-all-students.integration.ts",
    "src/test/admin-assignments.integration.ts",
    "src/test/audio-peaks-route.integration.ts",
    "src/test/calendar-sync.integration.ts",
    "src/test/digging-playlists.integration.ts",
    "src/test/document-workflow.integration.ts",
    "src/test/flow-gaps.integration.ts",
    "src/test/group-notes.integration.ts",
    "src/test/guide-boundary.integration.ts",
    "src/test/guide-note-quote.integration.ts",
    "src/test/lesson-groups.integration.ts",
    "src/test/mentions.integration.ts",
    "src/test/note-read-only.integration.ts",
    "src/test/note-references.integration.ts",
    "src/test/post-channel-move.integration.ts",
    "src/test/push-events.integration.ts",
    "src/test/push-notices.integration.ts",
    "src/test/push-store.integration.ts",
    "src/test/push-test-action.integration.ts",
    "src/test/qna-reply-edit.integration.ts",
    "src/test/student-action-boundary.integration.ts",
    "src/test/student-archive.integration.ts",
    "src/test/student-home-arrivals.integration.ts",
    "src/test/student-view.integration.ts",
    "src/test/surveys.integration.ts",
  ],
};

const testFilename = /\.(test|integration)\.[^/]+$/u;
const unitFilename = /\.test\.(?:[cm]?[jt]s|[jt]sx)$/u;
const integrationFilename = /\.integration\.(?:[cm]?[jt]s|[jt]sx)$/u;

export function collectTestFiles(root = process.cwd()) {
  function walk(directory) {
    return readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
      const path = join(directory, entry.name);
      if (entry.isDirectory()) return walk(path);
      if (entry.isFile() && testFilename.test(entry.name)) return [relative(root, path).split(sep).join("/")];
      return [];
    });
  }
  return walk(join(root, "src")).sort();
}

export function inspectTestInventory(files, suites = integrationSuites) {
  const failures = [];
  const unit = files.filter((file) => unitFilename.test(file));
  const integration = files.filter((file) => integrationFilename.test(file));
  for (const file of files) {
    if (!unitFilename.test(file) && !integrationFilename.test(file)) failures.push(`지원되지 않는 테스트 파일: ${file}`);
  }
  const registered = Object.values(suites).flat();
  const registeredSet = new Set(registered);
  const integrationSet = new Set(integration);
  for (const file of registeredSet) {
    if (!integrationSet.has(file)) failures.push(`실행 목록에만 있는 통합 테스트: ${file}`);
    if (registered.filter((entry) => entry === file).length > 1) failures.push(`중복 등록된 통합 테스트: ${file}`);
  }
  for (const file of integration) {
    if (!registeredSet.has(file)) failures.push(`실행 목록에 등록되지 않은 통합 테스트: ${file}`);
  }
  return { unit, integration, failures };
}

export function testInventory() {
  const inventory = inspectTestInventory(collectTestFiles());
  if (inventory.failures.length) throw new Error(inventory.failures.join("\n"));
  return inventory;
}
