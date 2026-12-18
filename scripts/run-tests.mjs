import { spawnSync } from "node:child_process";
import { createRequire } from "node:module";
import { integrationSuites, testInventory } from "./test-suites.mjs";

const require = createRequire(import.meta.url);
const tsx = require.resolve("tsx/cli");
const [mode, ...args] = process.argv.slice(2);

function run(label, files, { integration = true, namePattern, extraArgs = [] } = {}) {
  const flags = integration ? ["--experimental-test-module-mocks", "--test", "--test-concurrency=1"] : ["--test"];
  if (namePattern) flags.push(`--test-name-pattern=${namePattern}`);
  console.log(`[${label}] ${files.length}개 파일`);
  const started = performance.now();
  const result = spawnSync(process.execPath, [tsx, ...flags, ...extraArgs, ...files], { stdio: "inherit" });
  console.log(`[${label}] ${(performance.now() - started).toFixed(0)}ms · 종료 코드 ${result.status ?? 1}`);
  if (result.error) throw result.error;
  if (result.signal) console.error(`테스트 프로세스가 ${result.signal} 신호로 종료되었습니다.`);
  return result.status ?? 1;
}

function runSelectedD1() {
  const paths = args.filter((arg) => !arg.startsWith("--test-name-pattern="));
  const patterns = args.filter((arg) => arg.startsWith("--test-name-pattern="));
  if (!paths.length || patterns.length > 1 || paths.some((path) => !integrationSuites.d1.includes(path))) {
    throw new Error("사용법: npm run test:int:d1 -- src/test/<등록된 D1 파일>.integration.ts [--test-name-pattern=정규식]");
  }
  return run("test:int:d1", [...new Set(paths)], { namePattern: patterns[0]?.slice("--test-name-pattern=".length) });
}

function main() {
  const inventory = testInventory();
  if ((mode === "tabs" || mode === "collab") && args.length) throw new Error(`지원되지 않는 인수: ${args.join(" ")}`);
  switch (mode) {
    case "unit":
      return run("test", inventory.unit, { integration: false, extraArgs: args });
    case "serial": {
      // Run both groups even if the first reports a failure. The complete
      // integration command retains the full coverage and serial scheduling.
      let status = 0;
      for (const [group, files] of Object.entries(integrationSuites)) {
        const result = run(`test:integration:${group}`, files, { extraArgs: args });
        status ||= result;
      }
      return status;
    }
    case "dom":
    case "d1":
      return run(`test:integration:${mode}`, integrationSuites[mode], { extraArgs: args });
    case "tabs":
      return run("test:int:tabs", ["src/test/portal-interactions.integration.tsx", "src/test/collab-editor.integration.tsx"], {
        namePattern: "작업 탭|일반 작업 클릭|분할 비활성 칸|복원 redirect|재방문 제안|한 작업의 선택기|빈 작업은 막대|끌기 미리보기|실제 노트를 끌기 분할|실제 노트의 보통 클릭 이동|일반 이동|탭 없는 업무함|작업 본문",
      });
    case "collab":
      // This high-risk harness has sequence-dependent setup in filtered runs.
      // Preserve the full editor suite until its fixture isolation is improved.
      return run("test:int:collab", ["src/test/collab-editor.integration.tsx"]);
    case "d1-selected":
      return runSelectedD1();
    default:
      throw new Error(`알 수 없는 테스트 묶음: ${mode ?? "(없음)"}`);
  }
}

try {
  process.exitCode = main();
} catch (error) {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
}
