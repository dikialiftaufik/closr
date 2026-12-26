import { spawnSync } from "node:child_process";
import { existsSync } from "node:fs";
import { resolve } from "node:path";

const rawArgs = process.argv.slice(2);
const args = [...rawArgs];

const isDbPush = args[0] === "db" && args[1] === "push";
const hasExplicitTargetOrHelp = args.some(
  (arg) =>
    arg === "--remote" ||
    arg.startsWith("--remote=") ||
    arg === "--local" ||
    arg === "--stack" ||
    arg.startsWith("--stack=") ||
    arg === "--help" ||
    arg === "-h",
);
const hasLinkedProject = existsSync(
  resolve(process.cwd(), "supabase", ".temp", "project-ref"),
);

// Supabase CLI v3 defaults `db push` to the local Docker stack unless `--remote` is passed.
// When a remote project is linked and no target flag is specified, default to `--remote`.
if (isDbPush && !hasExplicitTargetOrHelp && hasLinkedProject) {
  args.push("--remote");
}

const entryPath = resolve(
  process.cwd(),
  "node_modules",
  "supabase",
  "dist",
  "supabase.js",
);

const result = spawnSync(process.execPath, [entryPath, ...args], {
  stdio: "inherit",
});

if (result.error) {
  console.error(`Gagal menjalankan Supabase CLI: ${result.error.message}`);
  process.exit(1);
}

process.exit(result.status ?? 0);
