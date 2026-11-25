import { cpSync, mkdirSync } from "node:fs";
import { spawnSync } from "node:child_process";

const build = spawnSync("npx", ["next", "build"], { stdio: "inherit", env: { ...process.env, STATIC_DEMO: "1" } });
if (build.status !== 0) process.exit(build.status ?? 1);
mkdirSync("out/demo", { recursive: true });
cpSync("data/demo/postings.json", "out/demo/postings.json");
console.log("Static demo is in the out folder");
