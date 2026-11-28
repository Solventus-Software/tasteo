#!/usr/bin/env node
/**
 * pnpm setup:local: a working local Tasteo with only a free Clerk account.
 *
 *  - checks Node and installs dependencies if needed
 *  - asks for the two Clerk keys (or reads --clerk-publishable-key / --clerk-secret-key,
 *    or CLERK_PUBLISHABLE_KEY / CLERK_SECRET_KEY)
 *  - creates the "convex" JWT template in that Clerk instance if it is missing
 *  - writes .env.local
 *  - starts a local Convex backend (no Convex account) and sets its variables
 *
 * Then run `pnpm dev:local`. Safe to run again: existing values are kept.
 */
import { spawn, spawnSync } from "node:child_process";
import { connect } from "node:net";
import { randomBytes } from "node:crypto";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { createInterface } from "node:readline/promises";
import { stdin, stdout, argv, env, exit } from "node:process";

const ENV_FILE = ".env.local";
const APP_URL = "http://localhost:3000";
const TEMPLATE_CLAIMS = {
  aud: "convex",
  name: "{{user.full_name}}",
  email: "{{user.primary_email_address}}",
  email_verified: "{{user.email_verified}}",
  given_name: "{{user.first_name}}",
  family_name: "{{user.last_name}}",
  picture: "{{user.image_url}}",
};

const say = (text = "") => console.log(text);
const step = (text) => console.log(`\n▸ ${text}`);
const fail = (text) => {
  console.error(`\n✖ ${text}`);
  exit(1);
};

function flag(name) {
  const index = argv.indexOf(`--${name}`);
  return index > -1 ? argv[index + 1] : undefined;
}

function run(command, args, options = {}) {
  const result = spawnSync(command, args, { stdio: options.quiet ? "pipe" : "inherit", encoding: "utf8", ...options });
  return { ok: result.status === 0, output: `${result.stdout ?? ""}${result.stderr ?? ""}` };
}

function readEnvFile() {
  if (!existsSync(ENV_FILE)) return new Map();
  const values = new Map();
  for (const line of readFileSync(ENV_FILE, "utf8").split("\n")) {
    const match = line.match(/^([A-Z0-9_]+)=(.*)$/);
    if (match) values.set(match[1], match[2]);
  }
  return values;
}

/** Sets keys in .env.local, keeping every other line as it is. */
function writeEnvFile(updates) {
  const lines = existsSync(ENV_FILE) ? readFileSync(ENV_FILE, "utf8").split("\n") : [];
  const pending = new Map(Object.entries(updates));
  const next = lines.map((line) => {
    const key = line.match(/^([A-Z0-9_]+)=/)?.[1];
    if (key && pending.has(key)) {
      const value = pending.get(key);
      pending.delete(key);
      return `${key}=${value}`;
    }
    return line;
  });
  for (const [key, value] of pending) next.push(`${key}=${value}`);
  writeFileSync(ENV_FILE, `${next.join("\n").replace(/\n+$/, "")}\n`);
}

/** pk_test_<base64("domain$")> → https://domain */
function issuerFromPublishableKey(key) {
  const encoded = key.replace(/^pk_(test|live)_/, "");
  const decoded = Buffer.from(encoded, "base64").toString("utf8").replace(/\$$/, "");
  if (!/^[a-z0-9.-]+$/i.test(decoded)) fail("That publishable key does not look like a Clerk key (pk_test_…).");
  return `https://${decoded}`;
}

async function clerk(secretKey, path, init = {}) {
  const response = await fetch(`https://api.clerk.com/v1${path}`, {
    ...init,
    headers: { Authorization: `Bearer ${secretKey}`, "Content-Type": "application/json", ...init.headers },
  });
  const body = await response.json().catch(() => ({}));
  if (!response.ok) {
    const message = body?.errors?.[0]?.long_message ?? body?.errors?.[0]?.message ?? response.statusText;
    throw new Error(`Clerk API ${response.status}: ${message}`);
  }
  return body;
}

async function ensureJwtTemplate(secretKey) {
  const templates = await clerk(secretKey, "/jwt_templates");
  const list = Array.isArray(templates) ? templates : (templates.data ?? []);
  const existing = list.find((template) => template.name === "convex");
  if (existing) {
    const claims = existing.claims ?? {};
    if (claims.aud !== "convex" || !claims.email) {
      say('  A "convex" template exists but lacks aud=convex or email. Fix it in Clerk → JWT templates.');
    } else {
      say('  The "convex" JWT template is already there.');
    }
    return;
  }
  await clerk(secretKey, "/jwt_templates", {
    method: "POST",
    body: JSON.stringify({ name: "convex", claims: TEMPLATE_CLAIMS, lifetime: 3600, allowed_clock_skew: 5 }),
  });
  say('  Created the "convex" JWT template in your Clerk instance.');
}

const secret = () => randomBytes(32).toString("hex");

async function waitForPortFree(host, port, timeoutMs) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    if (!(await waitForPort(host, port, 0))) return true;
    await new Promise((resolve) => setTimeout(resolve, 500));
  }
  return false;
}

function waitForPort(host, port, timeoutMs) {
  const deadline = Date.now() + timeoutMs;
  return new Promise((resolve) => {
    const attempt = () => {
      const socket = connect({ host, port });
      socket.once("connect", () => {
        socket.destroy();
        resolve(true);
      });
      socket.once("error", () => {
        socket.destroy();
        if (Date.now() > deadline) resolve(false);
        else setTimeout(attempt, 500);
      });
    };
    attempt();
  });
}

async function main() {
  say("Tasteo local setup\n");

  // 1. Node
  const major = Number(process.versions.node.split(".")[0]);
  if (![22, 24, 26].includes(major)) {
    fail(
      `Node ${process.versions.node}: the local Convex backend needs Node 22, 24 or 26.\n` +
        "  With nvm or fnm: `nvm use` / `fnm use` (this repo has an .nvmrc), then run `pnpm setup:local` again."
    );
  }

  // 2. Dependencies
  if (!existsSync("node_modules")) {
    step("Installing dependencies");
    if (!run("pnpm", ["install"]).ok) fail("pnpm install failed.");
  }

  // 3. Clerk keys
  step("Clerk (sign-in)");
  const current = readEnvFile();
  let publishableKey = flag("clerk-publishable-key") ?? env.CLERK_PUBLISHABLE_KEY ?? current.get("NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY");
  let secretKey = flag("clerk-secret-key") ?? env.CLERK_SECRET_KEY ?? current.get("CLERK_SECRET_KEY");
  const isPlaceholder = (value) => !value || /x{3}$/.test(value);
  if (isPlaceholder(publishableKey) || isPlaceholder(secretKey)) {
    say("  Create a free application at https://dashboard.clerk.com (email + password is enough),");
    say("  then open API keys and paste both keys here.");
    const prompt = createInterface({ input: stdin, output: stdout });
    if (isPlaceholder(publishableKey)) publishableKey = (await prompt.question("  Publishable key (pk_test_…): ")).trim();
    if (isPlaceholder(secretKey)) secretKey = (await prompt.question("  Secret key (sk_test_…): ")).trim();
    prompt.close();
  }
  if (!publishableKey?.startsWith("pk_")) fail("Missing Clerk publishable key.");
  if (!secretKey?.startsWith("sk_")) fail("Missing Clerk secret key.");
  const issuer = issuerFromPublishableKey(publishableKey);
  try {
    await ensureJwtTemplate(secretKey);
  } catch (error) {
    fail(`${error.message}\n  Check the secret key, or create a JWT template named "convex" by hand (see README).`);
  }

  // 4. .env.local
  step(`Writing ${ENV_FILE}`);
  writeEnvFile({
    NEXT_PUBLIC_APP_URL: APP_URL,
    NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY: publishableKey,
    CLERK_SECRET_KEY: secretKey,
    NEXT_PUBLIC_CLERK_SIGN_IN_URL: "/sign-in",
    NEXT_PUBLIC_CLERK_SIGN_UP_URL: "/sign-up",
    NEXT_PUBLIC_CLERK_AFTER_SIGN_IN_URL: "/post-auth",
    NEXT_PUBLIC_CLERK_AFTER_SIGN_UP_URL: "/post-auth",
  });

  // 5. Local Convex backend. The first push needs the auth variables, which
  //    can only be set once the deployment exists, so: create, set, push.
  step("Starting a local Convex backend (no Convex account needed)");
  const convexEnv = { ...env, CONVEX_AGENT_MODE: "anonymous" };
  const firstPush = run("npx", ["convex", "dev", "--once", "--typecheck", "disable"], { env: convexEnv, quiet: true });
  const deployment = readEnvFile().get("CONVEX_DEPLOYMENT");
  if (!deployment) fail(`Could not create the local Convex deployment:\n${firstPush.output.slice(-1500)}`);

  // Variables can only be set while the backend runs: keep it up meanwhile.
  const backendUrl = new URL(readEnvFile().get("NEXT_PUBLIC_CONVEX_URL") ?? "http://127.0.0.1:3210");
  // Own process group, so stopping it also stops the backend binary npx starts.
  const backend = spawn("npx", ["convex", "dev", "--typecheck", "disable", "--tail-logs", "disable"], {
    env: convexEnv,
    stdio: "ignore",
    detached: true,
  });
  const stopBackend = () => {
    try {
      process.kill(-backend.pid, "SIGTERM");
    } catch {
      // Already stopped.
    }
  };
  process.on("exit", stopBackend);
  if (!(await waitForPort(backendUrl.hostname, Number(backendUrl.port || 3210), 120_000))) {
    stopBackend();
    fail(`The local backend did not start at ${backendUrl.origin}.`);
  }

  const adminEmail = flag("admin-email") ?? env.TASTEO_ADMIN_EMAIL;
  const convexVars = {
    CLERK_JWT_ISSUER_DOMAIN: issuer,
    NEXT_PUBLIC_APP_URL: APP_URL,
    NEXT_PUBLIC_INVITE_ACCEPT_URL: `${APP_URL}/invite/accept`,
    NEXT_PUBLIC_CLIENT_OWNER_INVITE_ACCEPT_URL: `${APP_URL}/invite/client/accept`,
    ...(adminEmail ? { PLATFORM_ADMIN_EMAILS: adminEmail } : {}),
  };
  const existing = run("npx", ["convex", "env", "list"], { env: convexEnv, quiet: true }).output;
  for (const name of ["JWT_SECRET", "INVITATION_TOKEN_SECRET", "SECURITY_EVENT_SECRET", "TELEMETRY_INGEST_SECRET"]) {
    if (!new RegExp(`^${name}=`, "m").test(existing)) convexVars[name] = secret();
  }
  for (const [name, value] of Object.entries(convexVars)) {
    // The backend may still be pushing code: a write conflict clears on retry.
    let result;
    for (let attempt = 1; attempt <= 5; attempt++) {
      result = run("npx", ["convex", "env", "set", name, value], { env: convexEnv, quiet: true });
      if (result.ok || !/OptimisticConcurrency|503/.test(result.output)) break;
      await new Promise((resolve) => setTimeout(resolve, attempt * 1000));
    }
    if (!result.ok) fail(`Could not set ${name} on the local backend:\n${result.output.slice(-800)}`);
  }
  say(`  Set ${Object.keys(convexVars).length} variables on the local backend.`);
  stopBackend();
  if (!(await waitForPortFree(backendUrl.hostname, Number(backendUrl.port || 3210), 30_000))) {
    fail(`The local backend did not stop; free port ${backendUrl.port || 3210} and run this again.`);
  }

  const push = run("npx", ["convex", "dev", "--once", "--typecheck", "disable"], { env: convexEnv, quiet: true });
  if (!push.ok) fail(`The backend did not start:\n${push.output.slice(-1500)}`);
  say("  The local backend is ready.");

  say(`
✔ Done. Start Tasteo with:

    pnpm dev:local

Then open ${APP_URL}, sign up, and create your restaurant. Without Stripe or
email, guests pay at the register and invitations are shared with Copy link.
Everything is on: no plans or locks (FREE_TIER is unset).`);
}

main().catch((error) => fail(error?.stack ?? String(error)));
