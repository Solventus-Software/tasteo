#!/usr/bin/env node
/**
 * Domain write-ownership lint (docs/domain/DOMAIN_SPEC.md section 11).
 *
 * Rule: writes to owned tables and to state-machine fields happen only inside
 * `convex/lib/domain/**` application services. Screens, handlers and peers
 * request facts; they do not patch status.
 *
 * Today thousands of writes violate this, so the rule is a ratchet: every
 * existing violation is recorded in `domain-writes.baseline.json`, keyed by
 * file and kind. The check fails when a file gains a violation it did not
 * have, or a new file violates. As the migration moves writes into the domain
 * layer, run `--update-baseline` to shrink the baseline. It may never grow.
 *
 * Detected kinds:
 *   insert:<table>       ctx.db.insert("<owned table>", ...)
 *   status-write:<field> ctx.db.patch(id, { status | payment_status | is_available ... })
 *   delete               ctx.db.delete(...)   (ledgers are append-only)
 *
 * Usage:
 *   node scripts/lint/domain-writes.mjs               check against baseline
 *   node scripts/lint/domain-writes.mjs --update-baseline
 *   node scripts/lint/domain-writes.mjs --report      print every violation
 */
import fs from "node:fs";
import path from "node:path";
import ts from "typescript";

const ROOT = path.resolve(new URL("../..", import.meta.url).pathname);
const CONVEX_DIR = path.join(ROOT, "convex");
const DOMAIN_DIR = path.join(CONVEX_DIR, "lib", "domain");
const BASELINE = path.join(ROOT, "scripts", "lint", "domain-writes.baseline.json");

/** Tables whose documents only the owning application service may write. */
const OWNED_TABLES = new Set([
  // Ordering
  "orders", "order_items", "order_item_options", "order_structured_menus",
  "order_structured_menu_selections", "order_history",
  // Sessions & Payments
  "table_sessions", "session_members", "session_split_plans",
  "session_payment_transactions", "session_payment_allocations", "restaurant_tables",
  // Register
  "register_shifts", "register_reports", "register_cash_entries",
  "register_cash_exits", "register_internal_consumptions",
  // Inventory
  "ingredients", "inventory_adjustments", "ingredient_cost_history",
  "item_recipes", "item_recipe_items", "option_recipe_items",
  // Invoicing
  "invoice_series", "invoices", "invoice_items", "invoice_audit_log", "customers",
  // Domain infra
  "domain_events", "policy_failures",
]);

/** State-machine fields only an application service may patch. */
const STATUS_FIELDS = new Set([
  "status",
  "payment_status",
  "is_available",
  "current_stock_quantity",
  "last_number",
  "closed_at",
]);

const SKIP_DIRS = [
  path.join(CONVEX_DIR, "_generated"),
  path.join(CONVEX_DIR, "migrations"),
  path.join(CONVEX_DIR, "seed"),
];

function listSourceFiles(dir, out = []) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      if (SKIP_DIRS.some((s) => full.startsWith(s))) continue;
      if (entry.name === "__tests__") continue;
      listSourceFiles(full, out);
    } else if (entry.name.endsWith(".ts") && !entry.name.includes(".test.")) {
      out.push(full);
    }
  }
  return out;
}

function isDbCall(node, method) {
  // matches <anything>.db.<method>(...)
  if (!ts.isCallExpression(node)) return false;
  const callee = node.expression;
  if (!ts.isPropertyAccessExpression(callee)) return false;
  if (callee.name.text !== method) return false;
  const obj = callee.expression;
  return ts.isPropertyAccessExpression(obj) && obj.name.text === "db";
}

function objectLiteralKeys(node) {
  if (!node || !ts.isObjectLiteralExpression(node)) return [];
  const keys = [];
  for (const prop of node.properties) {
    if (ts.isPropertyAssignment(prop) || ts.isShorthandPropertyAssignment(prop)) {
      const name = prop.name;
      if (ts.isIdentifier(name) || ts.isStringLiteral(name)) keys.push(name.text);
    }
  }
  return keys;
}

function scanFile(file) {
  const text = fs.readFileSync(file, "utf8");
  const sf = ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true);
  const violations = [];
  const rel = path.relative(ROOT, file);

  function visit(node) {
    if (isDbCall(node, "insert")) {
      const tableArg = node.arguments[0];
      if (tableArg && ts.isStringLiteral(tableArg) && OWNED_TABLES.has(tableArg.text)) {
        violations.push({ kind: `insert:${tableArg.text}`, line: lineOf(sf, node) });
      }
    } else if (isDbCall(node, "patch") || isDbCall(node, "replace")) {
      for (const key of objectLiteralKeys(node.arguments[1])) {
        if (STATUS_FIELDS.has(key)) {
          violations.push({ kind: `status-write:${key}`, line: lineOf(sf, node) });
        }
      }
    } else if (isDbCall(node, "delete")) {
      violations.push({ kind: "delete", line: lineOf(sf, node) });
    }
    ts.forEachChild(node, visit);
  }
  visit(sf);
  return { file: rel, violations };
}

function lineOf(sf, node) {
  return sf.getLineAndCharacterOfPosition(node.getStart(sf)).line + 1;
}

function summarize(results) {
  // { [file]: { [kind]: count } }
  const summary = {};
  for (const { file, violations } of results) {
    if (violations.length === 0) continue;
    summary[file] = {};
    for (const v of violations) summary[file][v.kind] = (summary[file][v.kind] ?? 0) + 1;
  }
  return summary;
}

function main() {
  const args = new Set(process.argv.slice(2));
  // convex/domain.ts is the domain runtime (async policy runner); it owns policy_failures.
  const DOMAIN_RUNTIME = path.join(CONVEX_DIR, "domain.ts");
  const files = listSourceFiles(CONVEX_DIR).filter((f) => !f.startsWith(DOMAIN_DIR) && f !== DOMAIN_RUNTIME);
  const results = files.map(scanFile);
  const summary = summarize(results);

  if (args.has("--report")) {
    for (const { file, violations } of results) {
      for (const v of violations) console.log(`${file}:${v.line}  ${v.kind}`);
    }
    const total = results.reduce((n, r) => n + r.violations.length, 0);
    console.log(`\n${total} write(s) outside convex/lib/domain across ${Object.keys(summary).length} file(s)`);
    return;
  }

  if (args.has("--update-baseline")) {
    fs.writeFileSync(BASELINE, JSON.stringify(summary, null, 2) + "\n");
    const total = Object.values(summary).reduce(
      (n, kinds) => n + Object.values(kinds).reduce((a, b) => a + b, 0),
      0
    );
    console.log(`baseline written: ${total} write(s) in ${Object.keys(summary).length} file(s)`);
    return;
  }

  if (!fs.existsSync(BASELINE)) {
    console.error(`No baseline at ${path.relative(ROOT, BASELINE)}. Run with --update-baseline first.`);
    process.exit(2);
  }
  const baseline = JSON.parse(fs.readFileSync(BASELINE, "utf8"));
  const failures = [];
  for (const [file, kinds] of Object.entries(summary)) {
    for (const [kind, count] of Object.entries(kinds)) {
      const allowed = baseline[file]?.[kind] ?? 0;
      if (count > allowed) {
        failures.push(`${file}: ${kind} ${count} (baseline ${allowed})`);
      }
    }
  }
  if (failures.length > 0) {
    console.error("Domain write-ownership violations outside convex/lib/domain (spec section 11):");
    for (const f of failures) console.error(`  ${f}`);
    console.error("\nMove the write into an application service under convex/lib/domain/, or, only for");
    console.error("legacy code you are not migrating yet, run: node scripts/lint/domain-writes.mjs --update-baseline");
    process.exit(1);
  }
  console.log("domain-writes: no new violations");
}

main();
