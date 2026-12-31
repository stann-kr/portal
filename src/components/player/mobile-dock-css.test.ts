import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import test from "node:test";

const root = process.cwd();
const read = (path: string) => readFileSync(join(root, path), "utf8");

test("좁은 화면 아래 입력줄은 미니 플레이어 위로 올라가고 홈 표시줄 여백은 미니 플레이어가 맡는다", () => {
  const css = read("src/components/player/player.css");
  // 셸 화면은 셸 안 화면 영역이 여백을 가진다. body에 두면 sticky 사이드바·위쪽 막대가 끝까지 내렸을 때 밀려 올라간다.
  assert.match(css, /html\[data-mini-player="on"\] \.app-content \{\s*padding-bottom: calc\(var\(--mini-player-height, 58px\) \+ env\(safe-area-inset-bottom\)\);/u);
  assert.match(css, /html\[data-mini-player="on"\] body:not\(:has\(\.app-content\)\) \{\s*padding-bottom: calc\(var\(--mini-player-height, 58px\) \+ env\(safe-area-inset-bottom\)\);/u);
  assert.doesNotMatch(css, /html\[data-mini-player="on"\] body \{/u);
  assert.match(read("src/components/app-shell/AppSidebar.tsx"), /export const APP_CONTENT_CLASS = "app-content [^"]*min-w-0 flex-1[^"]*"/u);
  for (const path of ["src/components/app-shell/AppSidebar.tsx", "src/components/app-shell/AppShellSkeleton.tsx"]) {
    assert.match(read(path), /className=\{APP_CONTENT_CLASS\}/u, path);
  }
  assert.match(
    css,
    /@media \(max-width: 47\.999rem\) \{\s*html\[data-mini-player="on"\] \.sticky-dock \{\s*bottom: calc\(var\(--mini-player-height, 58px\) \+ env\(safe-area-inset-bottom\)\);\s*padding-bottom: var\(--dock-pad, 0\.5rem\);/u,
  );
  // 댓글·답변 입력줄은 같은 표시와 같은 안전 영역 식을 쓴다.
  for (const path of ["src/components/qna/ThreadDetailClient.tsx", "src/app/(app)/community/[postId]/PostDetailClient.tsx"]) {
    const source = read(path);
    assert.match(source, /sticky-dock sticky bottom-0/u, path);
    assert.ok(source.includes("pb-[max(0.5rem,env(safe-area-inset-bottom))]"), path);
  }
  // 편집 서식 줄(fieldset): 화면 고정 + 키보드 높이만큼 위로, min-content 폭으로 넘치지 않게 줄어든다(B 묶음 ⑦).
  const editor = read("src/components/editor/FullEditor.tsx");
  assert.match(editor, /sticky-dock editor-dock fixed inset-x-0 bottom-\[var\(--keyboard-inset,0px\)\][^"]*\bmin-w-0\b/u);
  assert.match(css, /html\[data-mini-player="on"\] \.editor-dock \{\s*bottom: max\(var\(--keyboard-inset, 0px\), calc\(var\(--mini-player-height, 58px\) \+ env\(safe-area-inset-bottom\)\)\);/u);
});

test("iPhone 안전 영역: viewport-fit=cover와 위쪽 막대 높이에 상단 안전 영역을 더한다", () => {
  assert.match(read("src/app/layout.tsx"), /viewportFit: "cover"/u);
  assert.match(read("src/app/globals.css"), /--app-topbar-height: calc\(3\.25rem \+ var\(--app-safe-top, env\(safe-area-inset-top\)\) \+ var\(--student-view-band, 0px\)\);/u);
});

test("미니 플레이어 높이는 재어 둔 --mini-player-height를 쓰고, 58px를 직접 쓰지 않는다", () => {
  const css = read("src/components/player/player.css");
  const rules = css.replace(/\/\*[\s\S]*?\*\//gu, "").replace(/var\(--mini-player-height, 58px\)/gu, "");
  assert.doesNotMatch(rules, /\b58px\b/u);
  assert.match(css, /\.undo-toast-dock \{\s*bottom: calc\(var\(--mini-player-height, 58px\) \+ 12px \+ env\(safe-area-inset-bottom\)\);/u);
  const host = read("src/components/player/PersistentPlayerHost.tsx");
  assert.match(host, /new ResizeObserver\(measure\)/u);
  assert.match(host, /removeProperty\(MINI_PLAYER_HEIGHT_PROPERTY\)/u);
});

test("가로 화면 안전 영역: 본문·미니 플레이어·서랍·옆 패널이 노치 쪽 안쪽 여백을 둔다", () => {
  assert.match(read("src/app/globals.css"), /body \{[^}]*padding-left: env\(safe-area-inset-left\);\s*padding-right: env\(safe-area-inset-right\);/u);
  const css = read("src/components/player/player.css");
  assert.match(css, /\.mini-player \{[^}]*padding-left: env\(safe-area-inset-left\);\s*padding-right: env\(safe-area-inset-right\);/u);
  assert.match(css, /\.mini-video \{\s*position: fixed;\s*right: calc\(16px \+ env\(safe-area-inset-right\)\);/u);
  assert.match(read("src/components/app-shell/AppSidebar.tsx"), /portal-drawer [^"]*pl-\[calc\(0\.75rem\+env\(safe-area-inset-left\)\)\]/u);
  assert.match(read("src/components/student-portal/SlidePanel.tsx"), /portal-panel [^"]*pr-\[env\(safe-area-inset-right\)\]/u);
});

test("좁은 화면 위쪽 막대는 선 없이 패널 톤으로 본문과 나뉘고 높이가 --app-topbar-height와 같다", () => {
  const path = "src/components/app-shell/AppSidebar.tsx";
  assert.match(read("src/components/app-shell/AppShellSkeleton.tsx"), /<ShellTopBar role=\{role\} pending \/>/u);
  const source = read(path);
  assert.match(source, /<ShellTopBar\s+role=\{role\}/u);
  const header = /sticky top-\[var\(--student-view-band,0px\)\] z-30 box-content flex h-\[3\.25rem\][^"]*/u.exec(source)?.[0] ?? "";
  // 패밀리룩(2026-12-17): 1px 선·안쪽 그림자 대신 패널 톤. 테두리가 없어 높이가 52px + 안전 영역 그대로다.
  assert.ok(header.includes("bg-panel"), path);
  assert.doesNotMatch(header, /\bborder-b\b|shadow-\[inset/u, path);
});

test("미니 플레이어가 있으면 화면 높이를 꽉 쓰는 h-app 화면도 그만큼 줄인다", () => {
  const css = read("src/components/player/player.css");
  assert.match(css, /html\[data-mini-player="on"\] \.h-app \{\s*height: calc\(100dvh - var\(--app-topbar-height\) - var\(--mini-player-height, 58px\) - env\(safe-area-inset-bottom\)\);/u);
});

test("미니 플레이어가 있으면 수업 노트의 아래 수업 막대·녹음 재생 칸·넓은 화면 수업 도구 칸이 그 위로 올라간다", () => {
  const css = read("src/components/player/player.css");
  // 수업 막대와 미니 플레이어는 둘 다 아래 고정 z-30이라 올리지 않으면 막대 아래 줄(곡·전환·다음 곡)이 덮인다.
  assert.match(read("src/components/lesson/InstructorLessonPanel.tsx"), /"lesson-live-bar fixed inset-x-0 bottom-0 z-30/u);
  assert.match(css, /html\[data-mini-player="on"\] \{\s*--mini-player-offset: calc\(var\(--mini-player-height, 58px\) \+ env\(safe-area-inset-bottom\)\);/u);
  assert.match(css, /html\[data-mini-player="on"\] \.lesson-live-bar \{\s*bottom: var\(--mini-player-offset\);/u);
  // 휴대폰에서 편집 중이면 서식 줄(키보드 또는 미니 플레이어 위) 바로 위.
  assert.match(
    css,
    /html\[data-mini-player="on"\]\[data-editor-dock\] \.lesson-live-bar \{\s*bottom: calc\(max\(var\(--keyboard-inset, 0px\), var\(--mini-player-offset\)\) \+ var\(--editor-dock-height, 3rem\)\);/u,
  );
  assert.match(read("src/components/lesson/RecordingDock.tsx"), /sticky bottom-\[calc\(0\.75rem\+var\(--mini-player-offset,0px\)\)\]/u);
  // 휴대폰에서 편집 중이면 녹음 칸도 서식 줄 위, 관리자 노트는 수업 막대 위(서식 줄의 실제 높이만큼 같이).
  assert.match(read("src/components/lesson/RecordingDock.tsx"), /"lesson-recording-dock pointer-events-none sticky/u);
  assert.match(read("src/components/notes/NoteLessonFrame.tsx"), /"lesson-recording-dock-above-bar bottom-/u);
  assert.match(read("src/app/globals.css"), /html\[data-editor-dock\] \.lesson-recording-dock-above-bar \{\s*bottom: calc\(var\(--keyboard-inset, 0px\) \+ var\(--editor-dock-height, 3rem\) \+ 0\.5rem \+ var\(--lesson-live-height\)\);/u);
  assert.match(css, /html\[data-mini-player="on"\]\[data-editor-dock\] \.lesson-recording-dock-above-bar \{\s*bottom: calc\(max\(var\(--keyboard-inset, 0px\), var\(--mini-player-offset\)\) \+ var\(--editor-dock-height, 3rem\) \+ 0\.5rem \+ var\(--lesson-live-height\)\);/u);
  assert.match(read("src/components/notes/NoteLessonFrame.tsx"), /bottom-\[calc\(var\(--lesson-live-height\)\+0\.5rem\+var\(--mini-player-offset,0px\)\)\]/u);
  assert.match(read("src/components/notes/DocumentLayout.tsx"), /max-xl:pb-\[var\(--lesson-live-height\)\]/u);
  assert.match(read("src/components/lesson/InstructorLessonPanel.tsx"), /xl:h-\[calc\(100dvh-var\(--mini-player-offset,0px\)-var\(--work-sticky-offset,0px\)\)\]/u);
});

test("넓은 화면 왼쪽 레일 폭은 --app-sidebar-width 하나로 사이드바·미니 플레이어·수업 막대가 공유하고, 녹음 칸 우측 여백은 --lesson-panel-width를 따른다", () => {
  const globals = read("src/app/globals.css");
  assert.match(globals, /--app-sidebar-width:\s*0px;/u);
  assert.match(globals, /body\s*\{\s*--app-sidebar-width:\s*15rem;/u);
  assert.match(globals, /body:has\(\[data-nav-rail="collapsed"\]\)\s*\{\s*--app-sidebar-width:\s*4rem;/u);

  const playerCss = read("src/components/player/player.css");
  const playerRules = playerCss.replace(/\/\*[\s\S]*?\*\//gu, "");
  assert.doesNotMatch(playerRules, /\b15rem\b/u);
  assert.match(playerCss, /\.mini-player\s*\{\s*left:\s*calc\(var\(--app-sidebar-width\)\s*\+\s*env\(safe-area-inset-left\)\);/u);
  assert.match(playerCss, /@media \(prefers-reduced-motion: reduce\)\s*\{\s*\.mini-player\s*\{\s*transition: none;/u);

  const panel = read("src/components/lesson/InstructorLessonPanel.tsx");
  assert.doesNotMatch(panel, /\bmd:left-60\b/u);
  assert.match(panel, /md:left-\[calc\(var\(--app-sidebar-width\)\+env\(safe-area-inset-left\)\)\]/u);

  const frame = read("src/components/notes/NoteLessonFrame.tsx");
  assert.match(frame, /"--lesson-panel-width":\s*desktopFolded \|\| paneSplit \|\| !lessonSelected \? "0px" : "340px"/u,
    "접힌 도구·분할의 서랍·주 노트가 아닌 칸에서는 녹음 칸이 수업 도구 폭을 빼지 않는다");
  assert.match(frame, /xl:pr-\[calc\(1\.25rem\+var\(--lesson-panel-width\)\)\]/u);
});
