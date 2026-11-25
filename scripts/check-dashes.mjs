import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

const bad = [String.fromCharCode(0x2013), String.fromCharCode(0x2014)];

export function findDashes(text) {
  const lines = [];
  text.split("\n").forEach((line, i) => {
    if (bad.some((ch) => line.includes(ch))) lines.push(i + 1);
  });
  return lines;
}

function listFiles() {
  const out = execFileSync("git", ["ls-files", "--cached", "--others", "--exclude-standard"], {
    encoding: "utf8",
  });
  return out.split("\n").filter((name) => name !== "");
}

function main() {
  let found = 0;
  for (const name of listFiles()) {
    for (const line of findDashes(readFileSync(name, "utf8"))) {
      console.error(`${name}:${line}: dash character`);
      found += 1;
    }
  }
  if (found > 0) process.exit(1);
  console.log("dashes: ok");
}

if (process.argv[1] === fileURLToPath(import.meta.url)) main();
