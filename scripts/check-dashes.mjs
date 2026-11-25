import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const codes = [0x2013, 0x2014, 0x2015, 0x2212, 0x200b, 0x200c, 0x200d, 0x2060, 0xfeff];
const bad = codes.map((code) => String.fromCharCode(code));

export function findDashes(text) {
  const lines = [];
  text.normalize("NFKC").split("\n").forEach((line, i) => {
    if (bad.some((ch) => line.includes(ch))) lines.push(i + 1);
  });
  return lines;
}

export function listFiles() {
  const out = execFileSync("git", ["ls-files", "--cached", "--others", "--exclude-standard"], {
    encoding: "utf8",
  });
  return out.split("\n").filter((name) => name !== "");
}

function isSkipped(name, bytes) {
  return path.basename(name) === "package-lock.json" || bytes.includes(0);
}

export function main(files = listFiles()) {
  let found = 0;
  for (const name of files) {
    const bytes = readFileSync(name);
    if (isSkipped(name, bytes)) continue;
    for (const line of findDashes(bytes.toString("utf8"))) {
      console.error(`${name}:${line}: dash or hidden character`);
      found += 1;
    }
  }
  if (found === 0) console.log("dashes: ok");
  return found;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  process.exit(main() > 0 ? 1 : 0);
}
