import { spawnSync } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { buildConfig, profilePorts, projectId } from "./emulator-config.mjs";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const [mode, ...rest] = process.argv.slice(2);

let profile = "start";
let command = "";
if (mode === "exec") {
  profile = rest[0] ?? "";
  command = rest.slice(1).join(" ");
  if (command === "") {
    console.error("Usage: node scripts/emulators.mjs exec <rules|e2e> <command>");
    process.exit(2);
  }
} else if (mode !== "start") {
  console.error("Usage: node scripts/emulators.mjs start | exec <rules|e2e> <command>");
  process.exit(2);
}

const ports = profilePorts(profile, process.env);
const folder = path.join(root, ".emulator");
mkdirSync(folder, { recursive: true });
const configFile = path.join(folder, `${profile}.json`);
writeFileSync(configFile, JSON.stringify(buildConfig(ports, root), null, 2));

const env = {
  ...process.env,
  NEXT_PUBLIC_USE_EMULATORS: "1",
  NEXT_PUBLIC_AUTH_EMULATOR_PORT: String(ports.auth),
  NEXT_PUBLIC_FIRESTORE_EMULATOR_PORT: String(ports.firestore),
  GCLOUD_PROJECT: projectId,
  FIREBASE_TOOLS_DISABLE_UPDATE_CHECK: "1",
  NO_UPDATE_NOTIFIER: "1",
};
const flags = ["--non-interactive", "--config", configFile, "--project", projectId, "--only", "auth,firestore"];
const args = mode === "start" ? ["firebase", "emulators:start", ...flags] : ["firebase", "emulators:exec", ...flags, command];
const result = spawnSync("npx", args, { cwd: root, env, stdio: "inherit" });
process.exit(result.status ?? 1);
