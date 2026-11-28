#!/usr/bin/env node
/**
 * pnpm dev:local: the local Convex backend and the website together.
 * Run `pnpm setup:local` once first. Ctrl+C stops both.
 */
import { spawn } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { env, exit } from "node:process";

const envFile = existsSync(".env.local") ? readFileSync(".env.local", "utf8") : "";
if (!/^CONVEX_DEPLOYMENT=/m.test(envFile) || !/^NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY=pk_/m.test(envFile)) {
  console.error("Run `pnpm setup:local` first.");
  exit(1);
}

const processes = [
  ["convex", "npx", ["convex", "dev", "--typecheck", "disable", "--tail-logs", "disable"], { CONVEX_AGENT_MODE: "anonymous" }],
  ["web", "pnpm", ["dev"], {}],
];

const children = processes.map(([label, command, args, extraEnv]) => {
  const child = spawn(command, args, { env: { ...env, ...extraEnv }, stdio: ["ignore", "pipe", "pipe"] });
  const prefix = (chunk) =>
    chunk
      .toString()
      .split("\n")
      .filter((line) => line.trim())
      .forEach((line) => console.log(`[${label}] ${line}`));
  child.stdout.on("data", prefix);
  child.stderr.on("data", prefix);
  child.on("exit", (code) => {
    console.log(`[${label}] stopped (${code ?? "signal"})`);
    stop(code ?? 0);
  });
  return child;
});

let stopping = false;
function stop(code) {
  if (stopping) return;
  stopping = true;
  for (const child of children) child.kill("SIGTERM");
  setTimeout(() => exit(code), 500);
}

process.on("SIGINT", () => stop(0));
process.on("SIGTERM", () => stop(0));
