import { execFileSync } from "node:child_process";

const base = process.argv[2] ?? "origin/main";
const diff = execFileSync("git", ["diff", "--numstat", "--no-renames", "-z", `${base}...HEAD`], { encoding: "utf8" });
const totals = { test: { added: 0, removed: 0, files: 0 }, other: { added: 0, removed: 0, files: 0 } };
const binary = [];
for (const row of diff.split("\0").filter(Boolean)) {
  const [added, removed, ...parts] = row.split("\t");
  const file = parts.join("\t");
  const category = /\.(test|integration)\.[^/]+$/u.test(file) || file.startsWith("src/test/") ? "test" : "other";
  totals[category].files += 1;
  if (added === "-" || removed === "-") { binary.push(file); continue; }
  totals[category].added += Number(added);
  totals[category].removed += Number(removed);
}
const { test, other } = totals;
console.log(`test 증감: 변경 파일 ${test.files} · 줄 +${test.added}/−${test.removed} (비test +${other.added}/−${other.removed}) · ${base}...HEAD${binary.length ? ` · binary ${binary.length}개 줄 집계 제외` : ""}`);
