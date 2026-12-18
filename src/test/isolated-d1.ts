import { cp, mkdtemp, readdir, readFile, rm, writeFile } from "node:fs/promises";
import { after } from "node:test";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { drizzle, type AnyD1Database } from "drizzle-orm/d1";
import { getPlatformProxy, type PlatformProxy } from "wrangler";
import * as schema from "@/db/schema";
import type { D1DrizzleDb } from "@/db/client";

const MIGRATION_FILE_PATTERN = /^\d{4}_.+\.sql$/u;
const MIGRATION_BREAKPOINT = "--> statement-breakpoint";

type TestBindings = {
  DB: AnyD1Database;
};

export type IsolatedPortalD1 = {
  binding: AnyD1Database;
  db: D1DrizzleDb;
  dispose: () => Promise<void>;
};

async function applyPortalMigrations(binding: AnyD1Database): Promise<void> {
  const migrationDirectory = join(process.cwd(), "drizzle");
  const migrationFiles = (await readdir(migrationDirectory))
    .filter((fileName) => MIGRATION_FILE_PATTERN.test(fileName))
    .sort();

  for (const migrationFile of migrationFiles) {
    const migrationSql = await readFile(join(migrationDirectory, migrationFile), "utf8");
    const statements = migrationSql
      .split(MIGRATION_BREAKPOINT)
      .map((statement) => statement.trim())
      .filter(Boolean);

    try {
      await binding.batch(statements.map((statement) => binding.prepare(statement)));
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      throw new Error(`${migrationFile} 적용 실패: ${message}`, { cause: error });
    }
  }
}

async function openIsolatedProxy(directory: string): Promise<PlatformProxy<TestBindings>> {
  const configPath = join(directory, "wrangler.test.jsonc");
  await writeFile(configPath, JSON.stringify({
    name: "portal-integration-test",
    main: "worker.mjs",
    compatibility_date: "2024-11-18",
    compatibility_flags: ["nodejs_compat"],
    d1_databases: [
      {
        binding: "DB",
        database_name: "portal-integration-test",
        database_id: "00000000-0000-0000-0000-000000000000",
      },
    ],
  }), "utf8");
  await writeFile(join(directory, "worker.mjs"), 'export default { fetch() { return new Response("integration test") } };\n', "utf8");
  return getPlatformProxy<TestBindings>({
    configPath,
    envFiles: [],
    persist: { path: join(directory, "state") },
    remoteBindings: false,
  });
}

// Each isolated test process owns a migrated template. Dispose its proxy before
// copying the entire local state directory, including any SQLite sidecars.
// Every case opens a new proxy on its own copy.
let template: Promise<string> | undefined;

async function createTemplate(): Promise<string> {
  const directory = await mkdtemp(join(tmpdir(), "portal-d1-template-"));
  try {
    const proxy = await openIsolatedProxy(directory);
    try {
      await applyPortalMigrations(proxy.env.DB);
    } finally {
      await proxy.dispose();
    }
    return directory;
  } catch (error) {
    await rm(directory, { recursive: true, force: true });
    throw error;
  }
}

after(async () => {
  const directory = await template?.catch(() => undefined);
  if (directory) await rm(directory, { recursive: true, force: true });
});

/**
 * production Wrangler 설정과 `.wrangler` persistence를 읽지 않는 일회성 D1이다.
 * 파일마다 migration을 적용한 템플릿은 닫힌 상태로 보관하고, case마다 OS temp의
 * 별도 복제본으로 proxy를 시작한다.
 */
export async function createIsolatedPortalD1(): Promise<IsolatedPortalD1> {
  const temporaryDirectory = await mkdtemp(join(tmpdir(), "portal-d1-integration-"));
  let proxy: PlatformProxy<TestBindings> | null = null;
  try {
    const source = await (template ??= createTemplate());
    await cp(join(source, "state"), join(temporaryDirectory, "state"), { recursive: true });
    proxy = await openIsolatedProxy(temporaryDirectory);
    return {
      binding: proxy.env.DB,
      db: drizzle(proxy.env.DB, { schema }),
      dispose: async () => {
        try {
          await proxy?.dispose();
        } finally {
          proxy = null;
          await rm(temporaryDirectory, { recursive: true, force: true });
        }
      },
    };
  } catch (error) {
    try {
      await proxy?.dispose();
    } finally {
      await rm(temporaryDirectory, { recursive: true, force: true });
    }
    throw error;
  }
}
