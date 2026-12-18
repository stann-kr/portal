import { readFileSync } from "node:fs";
import { integrationSuites, testInventory } from "./test-suites.mjs";

try {
  const { unit, integration } = testInventory();
  const scripts = JSON.parse(readFileSync("package.json", "utf8")).scripts;
  const expected = {
    test: "node scripts/run-tests.mjs unit",
    "test:integration": "node scripts/run-tests.mjs integration",
    "test:integration:serial": "node scripts/run-tests.mjs serial",
    "test:integration:dom": "node scripts/run-tests.mjs dom",
    "test:integration:d1": "node scripts/run-tests.mjs d1",
    "test:int:tabs": "node scripts/run-tests.mjs tabs",
    "test:int:collab": "node scripts/run-tests.mjs collab",
    "test:int:d1": "node scripts/run-tests.mjs d1-selected",
  };
  for (const [name, command] of Object.entries(expected)) {
    if (scripts[name] !== command) throw new Error(`npm script ${name}이 테스트 목록 실행기와 일치하지 않습니다: ${command}`);
  }
  console.log(`Test inventory check: PASS (unit ${unit.length}, integration ${integration.length}: DOM ${integrationSuites.dom.length}, D1 ${integrationSuites.d1.length})`);
} catch (error) {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
}
