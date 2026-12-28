import { access, readFile, readdir } from "node:fs/promises";
import { join, relative } from "node:path";

const repositoryRoot = process.cwd();
const sourceRoot = join(repositoryRoot, "src");
const failures = [];

async function collectFiles(directory, suffix) {
  const entries = await readdir(directory, { withFileTypes: true });
  const nested = await Promise.all(entries.map(async (entry) => {
    const path = join(directory, entry.name);
    if (entry.isDirectory()) return collectFiles(path, suffix);
    return entry.isFile() && entry.name.endsWith(suffix) ? [path] : [];
  }));
  return nested.flat();
}

function repoPath(path) {
  return relative(repositoryRoot, path).replaceAll("\\", "/");
}

function findLine(text, index) {
  return text.slice(0, index).split("\n").length;
}

const tsxFiles = await collectFiles(sourceRoot, ".tsx");
// Tailwind 4 silently drops color utilities without a matching theme token.
const globalStyles = await readFile(join(sourceRoot, "app", "globals.css"), "utf8");
const definedColorTokens = new Set([...globalStyles.matchAll(/--color-([a-z0-9-]+)\s*:/gu)].map((match) => match[1]));
const foregroundUtilityPattern = /(?<![\w-])(?:bg|text|border|ring|fill|stroke|outline|decoration|divide|placeholder|caret)-([a-z]+(?:-[a-z]+)*-foreground)(?![\w-])/gu;
const mainOwners = [];
const workTabBodies = (/^src\/components\/(?:app-shell\/(?:tabs\/WorkTabContent|CollabNotifyRefresh|RouteAutoRefresh)|guide\/(?:GuideReadingScreen|GuideShell|GuideReader|GuidePageNav|GuideNewPageButton|GuideDeleteButton|GuidePageViewers|GuideArticle|GuideNoteQuoteDialog)|community\/(?:AnnouncementList|PostChannelMove|PostEditForm|RestorePostRevisionButton|CommentForm|CommentEditForm)|qna\/(?:ThreadDetailClient|ThreadList|QnaLayout|QnaReplyEditForm)|notes\/(?:NoteDocEditor|NoteEditorForm|RestoreNoteRevisionButton|DeleteNoteButton|NoteLessonFrame|NoteReferencePicker|NoteDateMemoButton)|admin-portal\/(?:AdminPortalClient|LessonGroupDialog)|admin\/(?:OverviewTab|hub\/StudentHubRail|assignments\/AdminAssignmentsPanel|calendar-sync\/(?:ConnectionCard|MappingForm|ICloudConnectForm))|student-portal\/(?:CalendarSection|UnifiedItemDetailPanel)|lesson\/(?:NoteStudentAccessControl|InstructorLessonPanel|DatedMemoSlot|InstructorMemoEditor|RecordingDock))\.tsx$/u);
const workRouteClients = /^src\/app\/\(app\)\/community\/(?:CommunityClient|\[postId\]\/PostDetailClient)\.tsx$/u;
const auxiliaryEditorFiles = new Set([
  "src/components/notes/NotePane.tsx",
  "src/components/notes/NoteEditorForm.tsx",
  "src/components/notes/NoteDateField.tsx",
  "src/components/editor/FullEditor.tsx",
]);
const forbiddenPatterns = [
  { label: "hardcoded hex color", pattern: /#[0-9a-f]{3,8}\b/giu },
  { label: "raw semantic Tailwind color", pattern: /\b(?:text|bg|border|ring)-(?:red|orange|amber|yellow|lime|green|emerald|teal|cyan|sky|blue|indigo|violet|purple|fuchsia|pink|rose|gray|slate|zinc|neutral|stone)-[0-9]{2,3}(?:\/\d{1,3})?\b/gu },
  { label: "unbounded overlay shadow", pattern: /\bshadow-2xl\b/gu },
];

for (const file of tsxFiles) {
  const text = await readFile(file, "utf8");
  const path = repoPath(file);
  if ((workTabBodies.test(path) || workRouteClients.test(path)) && /(?:from\s*|import\s*\()(["'])next\/navigation\1/u.test(text)) {
    failures.push(`${path}: work tab bodies use the tab location and active-tab refresh`);
  }
  // 학생 시선 탭의 표시(viewAs)를 잃지 않도록 앱 안 링크는 한 wrapper만 쓴다. useLinkStatus 같은 named import는 그대로 둔다.
  if (path !== "src/components/ui/app-link.tsx" && /^import\s+\w+[^;\n]*from\s*["']next\/link["']/mu.test(text)) {
    failures.push(`${path}: use @/components/ui/app-link instead of next/link`);
  }
  // 서버 화면의 이동도 표시를 잃지 않게 한 helper만 쓴다. server action(.ts)은 보기 요청을 그 앞에서 거절한다.
  if (path !== "src/components/student-view/redirect-page.tsx" && /^(?:im|ex)port\s*\{[^}]*\b(?:permanentRedirect|redirect)\b[^}]*\}\s*from\s*["']next\/navigation["']/mu.test(text)) {
    failures.push(`${path}: use redirectPage instead of redirect from next/navigation`);
  }
  const auxiliaryPaneFile = /^src\/components\/(?:app-shell\/panes\/|notes\/(?:NoteReference|NotePane\.tsx)|lesson\/DateMemoPane)/u.test(path);
  if (auxiliaryPaneFile && /\b(?:AppShell|MobileTopBar)\b|<main\b/u.test(text)) {
    failures.push(`${path}: the reference pane shares the app shell, main landmark and top bar`);
  }
  if (auxiliaryPaneFile && /\.refresh\s*\(/u.test(text)) {
    failures.push(`${path}: a reference pane must not refresh the app route`);
  }
  if (auxiliaryEditorFiles.has(path) &&
      /addEventListener\s*\(\s*["'`]key(?:down|up|press)["'`]|\bid\s*=\s*(?:["']|\{\s*["'`])/u.test(text)) {
    failures.push(`${path}: the auxiliary editor uses local keyboard handling and generated DOM IDs`);
  }
  if (path.endsWith("/PaneDivider.tsx") && ![
    'role="separator"', "aria-label=", "aria-controls=", "tabIndex={0}",
    "aria-valuemin=", "aria-valuemax=", "aria-valuenow=", "ArrowLeft", "ArrowRight", "Home", "End", "Escape",
  ].every((token) => text.includes(token))) {
    failures.push(`${path}: the divider needs a focusable named separator with its keyboard range`);
  }
  for (const match of text.matchAll(/<main\b/gu)) {
    mainOwners.push(`${repoPath(file)}:${findLine(text, match.index ?? 0)}`);
  }
  for (const match of text.matchAll(foregroundUtilityPattern)) {
    if (!definedColorTokens.has(match[1])) {
      failures.push(`${repoPath(file)}:${findLine(text, match.index ?? 0)} undefined color token: ${match[0]}`);
    }
  }
  for (const { label, pattern } of forbiddenPatterns) {
    pattern.lastIndex = 0;
    for (const match of text.matchAll(pattern)) {
      failures.push(`${repoPath(file)}:${findLine(text, match.index ?? 0)} ${label}: ${match[0]}`);
    }
  }
}

// 판별 누름 톤(2026-12-17): 줄무늬 줄의 hover가 바탕·줄무늬와 같아지지 않게 한다. 줄무늬(even:bg-row·[..even..]:bg-row)와
// 같은 class 문자열에 hover:bg-muted·row·background·transparent·selected를 두지 않고 ui/plate.ts의 PRESS_ROW_CLASS(press-row)를 쓴다.
// hover:bg-[unset]은 홀수 줄 hover를 없애므로 어디에도 쓰지 않는다.
// 아래 목록은 이 계약을 넣을 때(2026-12-17) 다른 작업 영역에 남아 있던 곳이다. 고치면 목록에서 지운다.
const stripeHoverPending = new Set([
]);
const stringLiteralPattern = /"[^"\n]*"|`[^`]*`/gu;
const stripePattern = /(?<![\w-])(?:even|\[[^\]\s]*nth-child\(even\)[^\]\s]*\]):bg-row\b/u;
const sameToneHoverPattern = /(?<![\w-])hover:bg-(?:muted|row|background|transparent|selected)(?![\w-])/u;
for (const file of [...tsxFiles, ...await collectFiles(sourceRoot, ".ts")]) {
  const path = repoPath(file);
  if (/\.test\.tsx?$|\/src\/test\//u.test(path) || stripeHoverPending.has(path)) continue;
  const text = await readFile(file, "utf8");
  for (const match of text.matchAll(/(?<![\w-])hover:bg-\[unset\]/gu)) {
    failures.push(`${path}:${findLine(text, match.index ?? 0)} row hover removed (hover:bg-[unset]); use PRESS_ROW_CLASS`);
  }
  for (const match of text.matchAll(stringLiteralPattern)) {
    if (stripePattern.test(match[0]) && sameToneHoverPattern.test(match[0])) {
      failures.push(`${path}:${findLine(text, match.index ?? 0)} striped row hover can equal a stripe tone; use PRESS_ROW_CLASS (ui/plate.ts)`);
    }
  }
}

// 고정 DOM id 금지(D-04, 2026-12-19): 숨긴 작업 탭도 DOM에 남으므로(WorkspaceHost hidden·inert) 문자열 리터럴 id는 탭 사이에서 겹치고,
// aria-labelledby·htmlFor가 다른(숨은) 탭의 요소를 가리킨다. tsx의 id·htmlFor·aria-labelledby·aria-describedby·aria-controls 값은
// useId()(또는 그것에서 만든 template)로 만든다. 허용: 문서에 하나뿐인 셸 id와 작업 탭 밖 공개 화면의 앵커.
// 아래 대기 목록은 이 계약을 넣을 때(2026-12-19) 다른 작업 영역에 남아 있던 파일이다. 고치면 목록에서 지운다.
{
  const allowedLiteralIds = new Set(["main-content", "portal-primary-pane"]);
  const literalIdFiles = new Set(["src/app/lesson/page.tsx", "src/app/global-error.tsx"]);
  const literalIdPending = new Set([
    "src/app/(app)/dashboard/admin/assignments/page.tsx",
    "src/app/(app)/dashboard/admin/categories/ChannelLayout.tsx",
    "src/app/(app)/dashboard/admin/digging/page.tsx",
    "src/app/(app)/dashboard/admin/students/new/NewStudentFormPage.tsx",
    "src/app/(app)/dashboard/notes/[noteId]/page.tsx",
    "src/components/admin-portal/AccountErasureCleanupControl.tsx",
    "src/components/admin-portal/LessonGroupDialog.tsx",
    "src/components/admin-portal/MediaCleanupControl.tsx",
    "src/components/admin-portal/OperationsLayout.tsx",
    "src/components/admin-portal/WorkQueueLayout.tsx",
    "src/components/admin/ActivityLayout.tsx",
    "src/components/admin/calendar-sync/CalendarSyncLayout.tsx",
    "src/components/admin/CreateTargetPicker.tsx",
    "src/components/admin/StudentTabLayout.tsx",
    "src/components/auth/LoginForm.tsx",
    "src/components/auth/OwnerlessLegacyDraftCleanup.tsx",
    "src/components/digging/AddTrackInlineForm.tsx",
    "src/components/digging/ColumnManager.tsx",
    "src/components/digging/TrackTools.tsx",
    "src/components/feedback/MixAnalysisReview.tsx",
    "src/components/lesson/AdminMemoBoard.tsx",
    "src/components/lesson/MemoLayout.tsx",
    "src/components/push/NotificationSettingsControl.tsx",
    "src/components/push/PushPromptBanner.tsx",
    "src/components/student-portal/AssignmentView.tsx",
  ]);
  const literalIdPattern = /(?<![\w-])(?:id|htmlFor|aria-labelledby|aria-describedby|aria-controls)=(?:"([^"]*)"|\{\s*(?:"([^"]*)"|'([^']*)'|`([^`$]*)`)\s*\})/gu;
  for (const file of tsxFiles) {
    const path = repoPath(file);
    if (/\.test\.tsx$|^src\/test\//u.test(path) || literalIdFiles.has(path) || literalIdPending.has(path)) continue;
    const text = await readFile(file, "utf8");
    // idPrefix를 삼항식의 한 갈래에서만 고정해도 같은 종류의 폼끼리 충돌한다.
    for (const match of text.matchAll(/\b(?:const|let)\s+idPrefix\s*=\s*([^;]+);/gu)) {
      if (/(?:^|[?:])\s*(?:"[^"]*"|'[^']*'|`[^`$]*`)\s*(?:$|:)/u.test(match[1])) {
        failures.push(`${path}:${findLine(text, match.index ?? 0)} literal DOM idPrefix (use useId())`);
      }
    }
    for (const match of text.matchAll(literalIdPattern)) {
      const value = match[1] ?? match[2] ?? match[3] ?? match[4] ?? "";
      if (value.split(/\s+/u).every((id) => allowedLiteralIds.has(id))) continue;
      failures.push(`${path}:${findLine(text, match.index ?? 0)} literal DOM id (use useId(); work tabs keep hidden tabs mounted): ${match[0]}`);
    }
  }
}

// 셸 안 화면 영역이 문서를 늘리지 않는다(2026-12-17 하단 빈 띠): 안쪽 스크롤 영역의 absolute 숨은 상자가 문서 기준으로 놓이지 않게
// 화면 영역이 위치 기준(relative)이고 넘침을 자른다(overflow-clip).
{
  const sidebar = await readFile(join(sourceRoot, "components", "app-shell", "AppSidebar.tsx"), "utf8");
  const appContent = /export const APP_CONTENT_CLASS = "([^"]*)"/u.exec(sidebar)?.[1] ?? "";
  for (const token of ["app-content", "relative", "overflow-clip"]) {
    if (!appContent.split(/\s+/u).includes(token)) failures.push(`src/components/app-shell/AppSidebar.tsx APP_CONTENT_CLASS must include ${token} (document must not scroll past the shell)`);
  }
  const skeleton = await readFile(join(sourceRoot, "components", "app-shell", "AppShellSkeleton.tsx"), "utf8");
  if (!skeleton.includes("className={APP_CONTENT_CLASS}")) failures.push("src/components/app-shell/AppShellSkeleton.tsx must use APP_CONTENT_CLASS");
}

// 사이드바 레일 접기(2026-12-17): 왼쪽 오프셋은 고정 md:left-60·15rem·240px 대신 --app-sidebar-width를 쓰고,
// 모든 PanelToggle과 수업 도구 토글은 접근 가능한 이름과 ARIA 관계를 누락하지 않는다.
{
  const stripJsComments = (source) => source.replace(/\/\*[\s\S]*?\*\//gu, (m) => m.replace(/[^\n]/gu, " ")).replace(/(^|[^:])\/\/[^\n]*/gu, (m, prefix) => `${prefix}${" ".repeat(m.length - prefix.length)}`);
  const playerCssPath = join(sourceRoot, "components", "player", "player.css");
  const playerCssRaw = await readFile(playerCssPath, "utf8");
  const playerCss = playerCssRaw.replace(/\/\*[\s\S]*?\*\//gu, (m) => m.replace(/[^\n]/gu, " "));
  for (const rule of playerCss.matchAll(/\.mini-player[^{]*\{[^}]*\}/gu)) {
    const block = rule[0];
    const match = /(?:^|[;{\s])left\s*:\s*[^;{}]*\b(?:15rem|240px)\b/u.exec(block);
    if (match) {
      failures.push(`src/components/player/player.css:${findLine(playerCss, (rule.index ?? 0) + match.index)} hardcoded .mini-player sidebar left offset; use var(--app-sidebar-width)`);
    }
  }
  const sidebarOffsetFiles = new Set([
    "src/components/app-shell/AppSidebar.tsx",
    "src/components/app-shell/AppShellSkeleton.tsx",
    "src/components/lesson/InstructorLessonPanel.tsx",
    "src/components/lesson/RecordingDock.tsx",
    "src/components/notes/NoteLessonFrame.tsx",
    "src/components/player/MiniPlayer.tsx",
  ]);
  const allNonTestSourceFiles = [...tsxFiles, ...await collectFiles(sourceRoot, ".ts")]
    .filter((file) => !/\.test\.tsx?$|\/src\/test\//u.test(file.replaceAll("\\", "/")));
  for (const file of allNonTestSourceFiles) {
    const raw = await readFile(file, "utf8");
    const codeOnly = stripJsComments(raw);
    const rel = repoPath(file);
    if (sidebarOffsetFiles.has(rel)) {
      for (const match of codeOnly.matchAll(/(?<![\w-])md:left-(?:60|\[(?:15rem|240px)\])(?![\w-])/gu)) {
        failures.push(`${rel}:${findLine(codeOnly, match.index ?? 0)} hardcoded ${match[0]} sidebar offset; use var(--app-sidebar-width)`);
      }
    }
    if (!file.endsWith(".tsx")) continue;
    for (const match of codeOnly.matchAll(/<PanelToggle\b[\s\S]*?\/>/gu)) {
      const tag = match[0];
      const hasStaticLabel = /\blabel="[^"\s][^"]*"/u.test(tag);
      const hasDynamicLabel = /\blabel=\{(?!\s*(?:""|''|``|undefined|null)\s*\})[^}]+\}/u.test(tag);
      if (!hasStaticLabel && !hasDynamicLabel) {
        failures.push(`${rel}:${findLine(codeOnly, match.index ?? 0)} PanelToggle is missing a non-empty accessible label prop`);
      }
    }
  }
  const panelToggleSource = await readFile(join(sourceRoot, "components", "ui", "PanelToggle.tsx"), "utf8");
  if (
    !panelToggleSource.includes("aria-label={label}")
    || !panelToggleSource.includes("aria-expanded={expanded}")
    || !panelToggleSource.includes("aria-controls={controls}")
  ) {
    failures.push("src/components/ui/PanelToggle.tsx must set aria-label={label}, aria-expanded={expanded}, and aria-controls={controls}");
  }
  const lessonToolsButtonSource = await readFile(join(sourceRoot, "components", "notes", "LessonToolsButton.tsx"), "utf8");
  if (!lessonToolsButtonSource.includes("aria-expanded={open}") || !lessonToolsButtonSource.includes("aria-controls={controls}")) {
    failures.push("src/components/notes/LessonToolsButton.tsx must preserve aria-expanded={open} and aria-controls={controls}");
  }
}

// Destructive and confirm steps use the in-page cancel-first ConfirmPanel, not blocking browser dialogs.
const nativeDialogPattern = /(?<![\w.$])(?:window\.)?(?:confirm|alert|prompt)\(/gu;
for (const file of tsxFiles.filter((path) => !/\.test\.tsx$|\/src\/test\//u.test(path.replaceAll("\\", "/")))) {
  const text = await readFile(file, "utf8");
  for (const match of text.matchAll(nativeDialogPattern)) {
    failures.push(`${repoPath(file)}:${findLine(text, match.index ?? 0)} native browser dialog (use ConfirmPanel): ${match[0]}`);
  }
}

// Worker SSR runs in UTC: display dates must go through the explicit KST formatter.
// calendar-sync/types.ts는 화면 표시가 아니라 외부 캘린더 TZID 시각을 UTC로 바꾸는 계산에만 Intl을 쓴다.
const dateFormatOwners = new Set([
  "src/lib/kst-format.ts",
  "src/lib/date-input.ts",
  "src/lib/calendar-sync/types.ts",
]);
const rawDateFormatPattern = /\.toLocale(?:Date|Time)String\(|\.toLocaleString\(\s*["']ko-KR["']|new Intl\.DateTimeFormat\(|from ["']date-fns["']/gu;
const sourceFiles = [...tsxFiles, ...await collectFiles(sourceRoot, ".ts")]
  .filter((file) => !/\.test\.tsx?$|\/src\/test\//u.test(file.replaceAll("\\", "/")));
for (const file of sourceFiles) {
  if (dateFormatOwners.has(repoPath(file))) continue;
  const text = await readFile(file, "utf8");
  for (const match of text.matchAll(rawDateFormatPattern)) {
    failures.push(`${repoPath(file)}:${findLine(text, match.index ?? 0)} raw date formatting (use formatKst): ${match[0]}`);
  }
}

// Screen readers and browser tabs identify a route by its title (WCAG 2.4.2).
// Pages that render UI declare one themselves or through their segment layout.
const metadataExportPattern = /export\s+(?:const\s+metadata\b|(?:async\s+)?function\s+generateMetadata\b)/u;
for (const file of tsxFiles.filter((path) => /\/src\/app\/.*\/?page\.tsx$/u.test(path.replaceAll("\\", "/")))) {
  const text = await readFile(file, "utf8");
  if (!/return\s*[(<]/u.test(text) || metadataExportPattern.test(text)) continue;
  const layoutPath = join(file, "..", "layout.tsx");
  const layoutText = await readFile(layoutPath, "utf8").catch(() => "");
  if (!metadataExportPattern.test(layoutText)) {
    failures.push(`${repoPath(file)} page title missing: export metadata from the page or its segment layout`);
  }
}

// global-error.tsx replaces the root layout when it fails, so the two main landmarks never render together.
const layoutMainOwners = mainOwners.filter((owner) => !owner.startsWith("src/app/global-error.tsx:"));
if (layoutMainOwners.length !== 1 || !layoutMainOwners[0]?.startsWith("src/app/layout.tsx:")) {
  failures.push(`main landmark owner must be src/app/layout.tsx only; found ${mainOwners.join(", ") || "none"}`);
}

const requiredRouteStates = [
  "src/app/error.tsx",
  "src/app/global-error.tsx",
  "src/app/(app)/dashboard/loading.tsx",
  "src/app/(app)/dashboard/error.tsx",
  "src/app/(app)/community/loading.tsx",
  "src/app/(app)/community/error.tsx",
];
for (const requiredPath of requiredRouteStates) {
  try {
    await access(join(repositoryRoot, requiredPath));
  } catch {
    failures.push(`required route state missing: ${requiredPath}`);
  }
}

// 입력 표면(채운 바탕 + 아래 2px 선)은 ui/input.tsx의 FIELD_SURFACE_CLASS·FIELD_BOX_CLASS와
// Input·Textarea·NativeSelect만 정의한다. 복사본은 초점 링·날짜 :focus 보정·터치 16px·틀린 칸 표시를 놓친다.
const fieldSurfaceExceptions = new Map([
]);
const fieldSurfaceFiles = [...tsxFiles, ...(await collectFiles(sourceRoot, ".ts"))];
for (const file of fieldSurfaceFiles) {
  const path = repoPath(file);
  if (path.startsWith("src/components/ui/") || fieldSurfaceExceptions.has(path)) continue;
  const lines = (await readFile(file, "utf8")).split("\n");
  lines.forEach((line, index) => {
    const tokens = new Set(line.match(/[^\s"'`]+/gu) ?? []);
    if (tokens.has("border-b-2") && tokens.has("border-input") && tokens.has("bg-muted")) {
      failures.push(`${path}:${index + 1} input surface rewritten; merge FIELD_SURFACE_CLASS/FIELD_BOX_CLASS or use Input·Textarea·NativeSelect (ui/input.tsx)`);
    }
  });
}

// 본문 틀·글자 단계(2026-12-23): 화면 여백과 제목은 ui/page-frame.tsx(PageFrame·PageHeader·BackLink)만 정의한다.
// 복사본 약 30개에서 제목 높이·크기와 돌아가기 모양이 갈라졌다. 글자 크기는 globals.css 단계만 쓰고(배지 숫자 11px 예외),
// Tailwind 기본 text-sm(14/20)은 text-body(14/22)와 줄높이가 달라 쓰지 않는다.
{
  const pageGutter = "md:px-[clamp(20px,4.5vw,64px)]";
  const gutterOwners = new Set(["src/components/ui/page-frame.tsx", "src/components/guide/GuideShell.tsx"]);
  // 공개 소개 화면과 노트 문서 제목은 앱 글자 단계 밖의 큰 글자를 쓴다.
  const textSizeExceptions = new Set(["src/app/lesson/page.tsx", "src/components/notes/NoteDocumentChrome.tsx"]);
  for (const file of tsxFiles) {
    const path = repoPath(file);
    if (/\.test\.tsx$|^src\/test\//u.test(path)) continue;
    const text = await readFile(file, "utf8");
    if (!gutterOwners.has(path) && text.includes(pageGutter)) {
      failures.push(`${path}:${findLine(text, text.indexOf(pageGutter))} page gutter rewritten; use PageFrame (ui/page-frame.tsx)`);
    }
    if (textSizeExceptions.has(path)) continue;
    for (const match of text.matchAll(/(?<![\w-])text-(?:sm|\[(?!11px)[\d.]+(?:px|rem)\])(?![\w-])/gu)) {
      failures.push(`${path}:${findLine(text, match.index ?? 0)} text size outside the type scale: ${match[0]}`);
    }
  }
}

if (failures.length > 0) {
  console.error("UI contract check: FAIL");
  for (const failure of failures) console.error(`- ${failure}`);
  process.exitCode = 1;
} else {
  console.log(`UI contract check: PASS (${tsxFiles.length} TSX files, one main owner, route states and page titles present)`);
}
