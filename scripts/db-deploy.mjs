// Migration deploy: applies pending supabase/migrations to the database at SUPABASE_DB_URL.
// Workers Builds runs it before every production deploy (deploy command `npm run db:deploy && npx wrangler deploy`),
// so a missing secret, a failed guard or a failed push means no deploy. By hand, run it only from an up-to-date master.
// Zero dependencies on purpose. Run: SUPABASE_DB_URL=<session pooler URL> npm run db:deploy [-- --dry-run]
// SUPABASE_DB_URL holds the DB password, so this script never prints it, not even on errors.

import { spawnSync } from "node:child_process";
import path from "node:path";

const ROOT = path.resolve(import.meta.dirname, "..");
// The pinned devDependency CLI, by path: an older global `supabase` on PATH may not know --remote.
const SUPABASE_CLI = path.join(ROOT, "node_modules", ".bin", "supabase");

// Arguments aren't echoed back: a URL passed here by mistake would end up in the log.
const args = process.argv.slice(2);
if (args.some((arg) => arg !== "--dry-run")) {
  console.error("Unsupported argument. The only option is --dry-run (npm run db:deploy -- --dry-run).");
  process.exit(1);
}
const dryRun = args.includes("--dry-run");

const dbUrl = (process.env.SUPABASE_DB_URL ?? "").trim();
if (!dbUrl) {
  console.error(
    "SUPABASE_DB_URL is not set or empty. Set it to the Supabase Session pooler connection string " +
      "(password percent-encoded); in Workers Builds it is an encrypted Builds variable.",
  );
  process.exit(1);
}

// Spawns without a shell, so the URL is never shell-interpreted, and never logs the command line.
function run(command, commandArgs) {
  const result = spawnSync(command, commandArgs, { cwd: ROOT, stdio: "inherit" });
  if (result.error) {
    const hint = result.error.code === "ENOENT" ? " Run npm ci first." : "";
    console.error(`Could not start ${path.basename(command)} (${result.error.code ?? "unknown error"}).${hint}`);
    process.exit(1);
  }
  if (result.status === null) {
    console.error(`${path.basename(command)} was stopped by ${result.signal}.`);
    process.exit(1);
  }
  return result.status;
}

if (run(process.execPath, [path.join(ROOT, "scripts", "check-migrations.mjs")]) !== 0) {
  console.error("Destructive-migration guard failed, nothing pushed.");
  process.exit(1);
}

console.log(`${dryRun ? "Dry run: listing" : "Pushing"} pending migrations to the database at SUPABASE_DB_URL`);
// --remote=<url>, never the deprecated --db-url. --yes: hosted pushes need explicit confirmation, and a build has no TTY.
// --skip-vault: vault secrets in config.toml are for the local stack, never production.
process.exit(
  run(SUPABASE_CLI, ["db", "push", `--remote=${dbUrl}`, "--yes", "--skip-vault", ...(dryRun ? ["--dry-run"] : [])]),
);
