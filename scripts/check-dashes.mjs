import { execFileSync } from "node:child_process";
import { existsSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ranges = [
  [0x2012, 0x2015],
  [0x2212, 0x2212],
  [0x2e3a, 0x2e3b],
  [0x200b, 0x200f],
  [0x202a, 0x202e],
  [0x2060, 0x2060],
  [0x2066, 0x2069],
  [0xfeff, 0xfeff],
];

export const codes = ranges.flatMap(([from, to]) =>
  Array.from({ length: to - from + 1 }, (_, i) => from + i),
);
const bad = codes.map((code) => String.fromCharCode(code));
const binaryEndings = [".png", ".ico", ".woff", ".woff2", ".pdf", ".svgz"];

export function findDashes(text) {
  const lines = [];
  text.normalize("NFKC").split("\n").forEach((line, i) => {
    if (bad.some((ch) => line.includes(ch))) lines.push(i + 1);
  });
  return lines;
}

export function listFiles(cwd = process.cwd()) {
  const out = execFileSync("git", ["ls-files", "-z", "--cached", "--others", "--exclude-standard"], {
    cwd,
    encoding: "utf8",
  });
  return out.split("\0").filter((name) => name !== "" && existsSync(path.join(cwd, name)));
}

function isSkipped(name) {
  const lower = name.toLowerCase();
  return path.basename(lower) === "package-lock.json" || binaryEndings.some((e) => lower.endsWith(e));
}

function isFile(name) {
  try {
    return statSync(name).isFile();
  } catch {
    return false;
  }
}

function decode(bytes) {
  return new TextDecoder("utf-8", { fatal: true, ignoreBOM: true }).decode(bytes);
}

function checkOne(name) {
  const problems = [];
  if (findDashes(name).length > 0) problems.push(`${name}: dash or hidden character in file name`);
  if (isSkipped(name) || !isFile(name)) return problems;
  let text;
  try {
    text = decode(readFileSync(name));
  } catch {
    problems.push(`${name}: not valid UTF-8`);
    return problems;
  }
  for (const line of findDashes(text)) {
    problems.push(`${name}:${line}: dash or hidden character`);
  }
  return problems;
}

export function main(files = listFiles()) {
  let found = 0;
  for (const name of files) {
    for (const problem of checkOne(name)) {
      console.error(problem);
      found += 1;
    }
  }
  if (found === 0) console.log("dashes: ok");
  return found;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  process.exit(main() > 0 ? 1 : 0);
}
