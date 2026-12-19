import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import test from "node:test";

const appDir = join(process.cwd(), "src", "app");
const css = readFileSync(join(appDir, "globals.css"), "utf8");
const layout = readFileSync(join(appDir, "layout.tsx"), "utf8");

/** `selector {` 다음부터 짝이 맞는 `}`까지의 본문. */
function blockBody(source: string, selector: string, from = 0): string {
  const start = source.indexOf(`${selector} {`, from);
  assert.ok(start >= 0, `${selector} 블록이 있어야 한다`);
  let depth = 0;
  for (let index = source.indexOf("{", start); index < source.length; index += 1) {
    if (source[index] === "{") depth += 1;
    if (source[index] === "}") {
      depth -= 1;
      if (depth === 0) return source.slice(source.indexOf("{", start) + 1, index);
    }
  }
  assert.fail(`${selector} 블록이 닫혀야 한다`);
}

function declarations(body: string): string[] {
  return body
    .replace(/\/\*[\s\S]*?\*\//g, "")
    .split(";")
    .map((line) => line.trim())
    .filter(Boolean);
}

test("어두운 token은 시스템(data-theme 없음·light 아님)과 수동 다크에 같은 값으로 적용된다", () => {
  const media = blockBody(css, "@media (prefers-color-scheme: dark)");
  const systemDark = declarations(blockBody(media, ':root:not([data-theme="light"])'));
  const manualDark = declarations(blockBody(css, ':root[data-theme="dark"]'));
  assert.ok(systemDark.includes("color-scheme: dark"));
  assert.ok(systemDark.some((line) => line.startsWith("--color-background:")));
  assert.deepEqual(manualDark, systemDark);
  // 라이트를 고르면 기기 설정이 어두워도 기본(:root) 밝은 값과 color-scheme: light가 남아야 한다.
  assert.doesNotMatch(css, /@media \(prefers-color-scheme: dark\) \{\s*:root \{/);
  assert.match(blockBody(css, ":root"), /color-scheme: light/);
});

test("prefers-color-scheme는 globals.css의 어두운 token 블록 한 곳에서만 CSS로 쓴다", () => {
  assert.equal(css.match(/prefers-color-scheme/g)?.length, 1);
});

test("입력 영역 글꼴은 별칭(swap)을 쓰고 본문은 하나만 선언한다(입력 중 글자 깜빡임 회귀)", () => {
  // next/font로 같은 글꼴을 두 번 선언하면 family 이름이 같아 본문까지 swap이 된다. 본문 선언은 하나만 둔다.
  assert.equal(layout.match(/IBM_Plex_Sans_KR\(\{/g)?.length, 1);
  // 본문 한글은 미리 받지 않고 swap(크기 맞춘 대체 글꼴)이다. 페이지마다 조각 수백 개를 미리 받던 회귀를 막는다(D-02).
  assert.match(layout, /IBM_Plex_Sans_KR\(\{[^}]*display: "swap",\s*preload: false/);
  assert.match(layout, /<InputFontAlias \/>/);

  const inputVariable = css.match(/--font-sans-input:\s*([^;]+);/);
  assert.ok(inputVariable, "--font-sans-input이 정의돼야 한다");
  // 라틴은 Jost(swap)가 먼저, 한글은 입력 별칭(swap)으로 넘어간다(패밀리룩 정함 D).
  assert.match(inputVariable[1], /^var\(--font-jost\), "Portal Input Sans"/);
  assert.match(layout, /Jost\(\{[^}]*display: "swap"/);
  // 대체 목록에 block 글꼴이 끼면 그 글꼴을 받는 동안 다시 투명해진다.
  assert.doesNotMatch(inputVariable[1], /--font-plex-sans\)|--font-sans\b|"IBM Plex Sans KR"/);

  const ruleAt = css.search(/\{\s*font-family:\s*var\(--font-sans-input\);/);
  assert.ok(ruleAt >= 0, "입력 선택자에 --font-sans-input이 붙어야 한다");
  const head = css.slice(0, ruleAt);
  const selectorText = head.slice(Math.max(head.lastIndexOf("}"), head.lastIndexOf("*/") + 1, head.lastIndexOf("{")) + 1);
  const selectors = selectorText.split(",").map((selector) => selector.trim());
  for (const selector of ["input", "textarea", "select", "[contenteditable]", ".ProseMirror"]) {
    assert.ok(selectors.includes(selector), selector);
  }
});

test("루트 layout은 화면 모드 cookie로 data-theme과 theme-color를 첫 HTML에 그린다", () => {
  assert.match(layout, /export const dynamic = "force-dynamic"/);
  assert.match(layout, /data-theme=\{theme \?\? undefined\}/);
  assert.match(layout, /export async function generateViewport/);
  assert.doesNotMatch(layout, /export const viewport/);
});

test("패밀리룩 글꼴: 글자는 Jost → IBM Plex Sans KR, 숫자 자리(font-mono)는 tabular-nums, 고정폭은 코드 블록만", () => {
  assert.match(css, /--font-sans: var\(--font-jost\), var\(--font-plex-sans\)/);
  assert.match(css, /--font-mono: var\(--font-jost\), var\(--font-plex-sans\)/);
  assert.match(css, /--font-mono--font-feature-settings: "tnum";/);
  assert.match(css, /--font-code: var\(--font-plex-mono\)/);
  assert.match(css, /pre code \{[^}]*font-family: var\(--font-code\)/);
  assert.match(layout, /className=\{`\$\{jost\.variable\} \$\{plexSans\.variable\} \$\{plexMono\.variable\}`\}/);
});

test("패밀리룩 token: 모서리 0, 위험·오류는 호박색, 빨강은 highlight(지금·오늘)에만, 포커스는 글자색", () => {
  const theme = blockBody(css, "@theme");
  for (const radius of ["xs", "sm", "md", "touch", "lg", "xl"]) assert.match(theme, new RegExp(`--radius-${radius}: 0px;`));
  assert.match(theme, /--color-background: #fcfbf7;/);
  assert.match(theme, /--color-destructive: #7f5200;/);
  assert.match(theme, /--color-destructive-muted: #f6ecd8;/);
  assert.match(theme, /--color-highlight: #c23b22;/);
  assert.match(theme, /--color-ring: #1f1e1a;/);
  assert.match(theme, /--shadow-segment: none;/);
  const dark = blockBody(css, ':root[data-theme="dark"]');
  assert.match(dark, /--color-background: #0a0a0a;/);
  assert.match(dark, /--color-destructive: #e0a040;/);
  assert.match(dark, /--color-destructive-muted: #271e10;/);
  assert.match(dark, /--color-highlight: #f0574a;/);
  assert.match(dark, /--color-ring: #edebe6;/);
});

/** WCAG 상대 휘도 대비. 톤 구별(1.1:1 등)과 글자 대비(4.5:1)를 같은 식으로 잰다. */
function contrast(a: string, b: string): number {
  const luminance = (hex: string) => {
    const [r, g, bl] = [1, 3, 5].map((index) => parseInt(hex.slice(index, index + 2), 16) / 255)
      .map((value) => (value <= 0.03928 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4));
    return 0.2126 * r + 0.7152 * g + 0.0722 * bl;
  };
  const [x, y] = [luminance(a), luminance(b)];
  return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
}

function tokenMap(body: string): Map<string, string> {
  const map = new Map<string, string>();
  for (const line of declarations(body)) {
    const match = /^(--[a-z0-9-]+):\s*(#[0-9a-f]{6})$/u.exec(line);
    if (match) map.set(match[1], match[2]);
  }
  return map;
}

test("판별 누름 톤: 줄 hover는 바탕·줄무늬와, 키는 판과, 키 hover는 키와 구별되고 hover 줄 위 흐린 글자는 읽힌다", () => {
  const theme = tokenMap(blockBody(css, "@theme"));
  const lightPlates = tokenMap(blockBody(css, ":root", css.indexOf("--plate0-hi") - 200));
  const darkBody = tokenMap(blockBody(css, ':root[data-theme="dark"]'));
  const modes = [
    { name: "light", tones: new Map([...theme, ...lightPlates]) },
    { name: "dark", tones: darkBody },
  ];
  for (const { name, tones } of modes) {
    const get = (key: string) => {
      const value = tones.get(key);
      assert.ok(value, `${name} ${key}`);
      return value;
    };
    const plates = [
      { id: "plate0", base: get("--color-background") },
      { id: "plate1", base: get("--color-panel") },
      { id: "plate2", base: get("--color-row") },
      { id: "plate3", base: get("--color-muted") },
    ];
    const stripe = get("--color-row");
    for (const plate of plates) {
      const hi = get(`--${plate.id}-hi`);
      const key = get(`--${plate.id}-key`);
      const keyHi = get(`--${plate.id}-key-hi`);
      assert.ok(contrast(hi, plate.base) >= 1.1, `${name} ${plate.id} hover vs plate`);
      if (plate.id !== "plate3") assert.ok(contrast(hi, stripe) >= 1.1, `${name} ${plate.id} hover vs stripe`);
      assert.ok(contrast(key, plate.base) >= 1.15, `${name} ${plate.id} key vs plate`);
      assert.ok(contrast(keyHi, key) >= 1.1, `${name} ${plate.id} key hover vs key`);
      assert.ok(contrast(get("--color-foreground"), keyHi) >= 4.5, `${name} ${plate.id} key text`);
      if (plate.id !== "plate3") assert.ok(contrast(get("--color-muted-foreground"), hi) >= 4.5, `${name} ${plate.id} muted text on hover`);
      // hover 줄 안의 키는 hover 톤과 구별된다(키 톤 띠 위 줄은 hover로 알리는 목록에 쓰지 않는다).
      if (plate.id !== "plate3") assert.ok(contrast(get("--platehi-key"), hi) >= 1.15, `${name} ${plate.id} key on hovered row`);
    }
  }
  // 시스템 다크와 수동 다크가 같은 판 값을 쓴다(위 테스트가 전체 블록 동일성을 지킨다).
  assert.match(css, /@utility press-row \{/);
  assert.match(css, /@utility bg-row \{ --plate-hi: var\(--plate2-hi\);/);
});

test("패밀리룩 잔재: 성공은 초록 대신 글자색, 경고는 위험과 같은 호박색, 떠 있는 상자는 테두리·포커스 띠 없이 그 화면 모드의 그림자", () => {
  const blocks = [blockBody(css, "@theme"), blockBody(css, ':root:not([data-theme="light"])'), blockBody(css, ':root[data-theme="dark"]')];
  for (const block of blocks) {
    const tokens = new Map([...block.matchAll(/(--color-[a-z-]+):\s*(#[0-9a-f]{6})/giu)].map((m) => [m[1], m[2].toLowerCase()]));
    assert.ok(tokens.has("--color-success") && tokens.has("--color-foreground"));
    assert.equal(tokens.get("--color-success"), tokens.get("--color-foreground"));
    assert.equal(tokens.get("--color-warning"), tokens.get("--color-destructive"));
    assert.equal(tokens.get("--color-warning-muted"), tokens.get("--color-destructive-muted"));
  }
  const overlay = readFileSync(join(process.cwd(), "src", "components", "ui", "overlay-motion.css"), "utf8");
  assert.match(overlay, /\.portal-dialog \{[^}]*--tw-shadow: var\(--shadow-floating\)/u);
  assert.match(overlay, /\.portal-dialog:focus-visible \{[^}]*outline: none;[^}]*--tw-ring-offset-shadow: 0 0 #0000/u);
});
