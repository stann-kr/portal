import type { AnyD1Database } from "drizzle-orm/d1";

/**
 * 읽기만 하는 SQL인지. 모르는 모양은 쓰기로 본다.
 * SQLite의 CTE 본문에는 쓰기 문이 올 수 없으므로 `WITH`는 괄호 밖 첫 동사로 판단한다.
 */
export function isReadOnlySql(sql: string): boolean {
  let depth = 0;
  let verb: string | null = null;
  let withClause = false;
  // 주석·문자열·따옴표 이름은 건너뛰고 낱말·괄호·세미콜론만 본다.
  const tokens = /--[^\n]*|\/\*[\s\S]*?(?:\*\/|$)|'(?:[^']|'')*'|"(?:[^"]|"")*"|`(?:[^`]|``)*`|\[[^\]]*\]|[A-Za-z_][\w$]*|[();]/gu;
  for (const [token] of sql.matchAll(tokens)) {
    if (token.startsWith("--") || token.startsWith("/*")) continue;
    if (verb === "END") return false;
    if (token === "(") depth += 1;
    else if (token === ")") depth -= 1;
    else if (token === ";") {
      if (!verb) return false;
      verb = "END";
    } else if (!verb && /^[A-Za-z_]/u.test(token)) {
      const word = token.toUpperCase();
      if (!withClause && word === "WITH") withClause = true;
      else if (!withClause) verb = word;
      else if (depth === 0 && /^(?:SELECT|VALUES|INSERT|REPLACE|UPDATE|DELETE)$/u.test(word)) verb = word;
      if (verb && verb !== "SELECT" && verb !== "VALUES" && verb !== "EXPLAIN") return false;
    }
  }
  return verb !== null;
}

type Statement = ReturnType<AnyD1Database["prepare"]>;
type Gate = () => Promise<void>;

/** 실행 직전에 요청을 확인하는 쓰기 문. bind로 만든 문도 같은 확인을 거친다. */
class GatedStatement {
  constructor(readonly statement: Statement, private readonly gate: Gate) {}
  bind(...values: unknown[]) { return new GatedStatement(this.statement.bind(...values), this.gate); }
  async run(...args: unknown[]) { await this.gate(); return (this.statement.run as (...input: unknown[]) => unknown)(...args); }
  async all(...args: unknown[]) { await this.gate(); return (this.statement.all as (...input: unknown[]) => unknown)(...args); }
  async first(...args: unknown[]) { await this.gate(); return (this.statement.first as (...input: unknown[]) => unknown)(...args); }
  async raw(...args: unknown[]) { await this.gate(); return (this.statement.raw as (...input: unknown[]) => unknown)(...args); }
}

const gatedBindings = new WeakMap<object, AnyD1Database>();

/**
 * D1 binding을 감싸 쓰기 문을 실행하기 직전에 `gate`를 부른다. 읽기 문은 원래 statement 그대로다.
 * 감싼 객체에는 요청 상태가 없어 binding마다 하나를 함께 쓴다. `gate`가 부른 요청을 매번 다시 판정한다.
 */
export function gateD1Writes(binding: AnyD1Database, gate: Gate): AnyD1Database {
  const cached = gatedBindings.get(binding);
  if (cached) return cached;
  const gated = new Proxy(binding, {
    get(target, property) {
      if (property === "prepare") {
        return (sql: string) => {
          const statement = target.prepare(sql);
          return isReadOnlySql(sql) ? statement : new GatedStatement(statement, gate);
        };
      }
      if (property === "batch") {
        return async (statements: unknown[]) => {
          if (statements.some((statement) => statement instanceof GatedStatement)) await gate();
          return target.batch(statements.map((statement) =>
            statement instanceof GatedStatement ? statement.statement : statement) as never);
        };
      }
      if (property === "exec") {
        return async (sql: string) => {
          if (!isReadOnlySql(sql)) await gate();
          return target.exec(sql);
        };
      }
      const value = Reflect.get(target, property, target) as unknown;
      if (property === "withSession" && typeof value === "function") {
        return (...args: unknown[]) => gateD1Writes(value.apply(target, args) as AnyD1Database, gate);
      }
      return typeof value === "function" ? value.bind(target) : value;
    },
  });
  gatedBindings.set(binding, gated);
  return gated;
}
