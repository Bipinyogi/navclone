/**
 * Ensures app/api route files never import low-level guard primitives.
 * Run: npm run check:api-guards
 */
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";

const API_ROOT = join(process.cwd(), "src/app/api");
const FORBIDDEN = [
  "guards-core",
  "guards.testing",
  "requireRole",
  "assertRole",
  "requireAuth",
];

function walk(dir: string): string[] {
  const out: string[] = [];
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) out.push(...walk(p));
    else if (p.endsWith(".ts") || p.endsWith(".tsx")) out.push(p);
  }
  return out;
}

let failed = 0;
for (const file of walk(API_ROOT)) {
  const rel = file.replace(process.cwd() + "/", "");
  const text = readFileSync(file, "utf8");
  for (const token of FORBIDDEN) {
    if (text.includes(token)) {
      console.log(`FAIL  ${rel} references forbidden guard symbol: ${token}`);
      failed += 1;
    }
  }
  // guards.ts must only import withRoleGuard (and types if any)
  const guardImports = text.match(
    /from\s+["']@\/lib\/auth\/guards["']/g,
  );
  if (guardImports) {
    const importBlock = text.match(
      /import\s+\{([^}]+)\}\s+from\s+["']@\/lib\/auth\/guards["']/,
    );
    if (importBlock) {
      const names = importBlock[1]
        .split(",")
        .map((s) => s.trim().split(/\s+as\s+/)[0].trim())
        .filter(Boolean);
      const bad = names.filter((n) => n !== "withRoleGuard");
      if (bad.length) {
        console.log(
          `FAIL  ${rel} imports from @/lib/auth/guards: ${bad.join(", ")} (only withRoleGuard allowed)`,
        );
        failed += 1;
      }
    }
  }
}

if (failed === 0) {
  console.log("PASS  app/api uses only withRoleGuard from @/lib/auth/guards");
  process.exit(0);
}
console.log(`\n${failed} forbidden guard import(s) in app/api`);
process.exit(1);
