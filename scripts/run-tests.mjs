import { spawnSync } from "node:child_process";
import { createRequire } from "node:module";
import { integrationSuites, testInventory, workspaceIntegrationSuites } from "./test-suites.mjs";

const require = createRequire(import.meta.url);
const tsx = require.resolve("tsx/cli");
const cssHook = JSON.stringify(require.resolve("./test-css.cjs"));
const [mode, ...args] = process.argv.slice(2);
const integrationConcurrency = { dom: 3, d1: 3 };

function concurrencyLimit(concurrency) {
  const setting = process.env.PORTAL_TEST_CONCURRENCY;
  if (setting === undefined) return concurrency;
  const limit = Number(setting);
  if (!Number.isSafeInteger(limit) || limit < 1) throw new Error("PORTAL_TEST_CONCURRENCY는 양의 정수여야 합니다.");
  return Math.min(concurrency, limit);
}

function run(label, files, { integration = true, namePattern, extraArgs = [], concurrency = 1 } = {}) {
  // 파일별 프로세스 격리는 기본값이다. Node 22는 --test-isolation 옵션 이름을 받지 않는다.
  const flags = integration ? ["--experimental-test-module-mocks", "--test"] : ["--test"];
  const forwarded = [];
  for (let index = 0; index < extraArgs.length; index++) {
    const arg = extraArgs[index];
    if (integration && arg === "--test-concurrency") concurrency = Number(extraArgs[++index]);
    else if (integration && arg.startsWith("--test-concurrency=")) concurrency = Number(arg.slice("--test-concurrency=".length));
    else forwarded.push(arg);
  }
  if (integration && (!Number.isSafeInteger(concurrency) || concurrency < 1)) {
    throw new Error("--test-concurrency는 양의 정수여야 합니다.");
  }
  const limit = integration ? concurrencyLimit(concurrency) : undefined;
  if (integration) flags.push(`--test-concurrency=${limit}`);
  if (namePattern) flags.push(`--test-name-pattern=${namePattern}`);
  console.log(`[${label}] ${files.length}개 파일${integration ? ` · 동시 실행 ${limit}` : ""}`);
  const started = performance.now();
  const result = spawnSync(process.execPath, [tsx, ...flags, ...forwarded, ...files], {
    stdio: "inherit",
    env: { ...process.env, NODE_OPTIONS: `${process.env.NODE_OPTIONS ?? ""} --require=${cssHook}`.trim() },
  });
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
    case "integration":
    case "serial": {
      // Keep both groups in the full run even if the first reports a failure.
      let status = 0;
      for (const [group, files] of Object.entries(integrationSuites)) {
        const result = run(`test:integration:${group}`, files, {
          extraArgs: args,
          concurrency: mode === "serial" ? 1 : integrationConcurrency[group],
        });
        status ||= result;
      }
      return status;
    }
    case "dom":
    case "d1":
      return run(`test:integration:${mode}`, integrationSuites[mode], {
        extraArgs: args, concurrency: integrationConcurrency[mode],
      });
    case "tabs": {
      const workspace = run("test:int:tabs", workspaceIntegrationSuites, { concurrency: integrationConcurrency.dom });
      const collab = run("test:int:tabs:collab", ["src/test/collab-editor.integration.tsx"], {
        namePattern: "작업 탭|실제 노트를 끌기 분할|실제 노트의 보통 클릭 이동",
      });
      return workspace || collab;
    }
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
