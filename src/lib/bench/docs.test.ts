import { execFileSync } from "node:child_process";
import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { maxWindow } from "../ui/state";
import { benchQueries } from "./bench";

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "..", "..");
const readme = readFileSync(path.join(root, "README.md"), "utf8");

type Row = { name: string; requests: string; p50: string; p95: string };

function benchRows(text: string): Row[] {
  const rows: Row[] = [];
  for (const line of text.split("\n")) {
    const m = /^(\S.*?)\s{2,}(\d+)\s+([0-9]+\.[0-9])\s+([0-9]+\.[0-9])$/.exec(line);
    if (m !== null) rows.push({ name: m[1] as string, requests: m[2] as string, p50: m[3] as string, p95: m[4] as string });
  }
  return rows;
}

function readmeRows(): Row[] {
  const block = /<!-- bench:start -->([\s\S]*?)<!-- bench:end -->/.exec(readme)?.[1] ?? "";
  const rows: Row[] = [];
  for (const line of block.split("\n")) {
    const cells = line.split("|").map((cell) => cell.trim());
    if (cells.length === 6 && /^[0-9]+$/.test(cells[2] ?? "")) {
      rows.push({ name: cells[1] as string, requests: cells[2] as string, p50: cells[3] as string, p95: cells[4] as string });
    }
  }
  return rows;
}

describe("README numbers", () => {
  const file = /docs\/bench\/(\d{4}-\d{2}-\d{2})\.txt/.exec(readme)?.[0] ?? "";
  const text = file === "" ? "" : readFileSync(path.join(root, file), "utf8");

  it("names a bench file that exists and records the date, machine and command", () => {
    expect(file).not.toBe("");
    expect(text).toContain("command: npm run bench");
    expect(text).toMatch(/^date: \d{4}-\d{2}-\d{2}$/m);
    expect(text).toMatch(/^machine: Mac, /m);
    expect(text).not.toMatch(/serial/i);
  });

  it("quotes every table row exactly as the bench file prints it", () => {
    const quoted = readmeRows();
    const printed = benchRows(text);
    expect(quoted.length).toBeGreaterThanOrEqual(4);
    expect(printed.length).toBe(quoted.length);
    for (const row of quoted) expect(printed).toContainEqual(row);
  });

  it("says the same hit count on every benchmark query, as the file prints", () => {
    const printed = /^agreement: (\d+) of (\d+) queries/m.exec(text);
    expect(readme).toContain(`Elasticsearch and the in-memory scan return the same hit count on ${printed?.[1]} of ${printed?.[2]} benchmark queries.`);
  });

  it("points every relative markdown link in the README to a file that exists", () => {
    const links = [...readme.matchAll(/\]\((?!https?:|#|mailto:)([^)#\s]+)/g)].map((m) => m[1] as string);
    expect(links).toContain("docs/checks.md");
    for (const link of links) expect(existsSync(path.join(root, link)), link).toBe(true);
  });

  it("says the hit count agreement the file prints", () => {
    const printed = /^agreement: (\d+) of (\d+) queries/m.exec(text);
    expect(printed).not.toBeNull();
    expect(readme).toContain(`${printed?.[1]} of ${printed?.[2]} queries`);
  });
});

describe("numbers in the README prose", () => {
  const file = /docs\/bench\/\d{4}-\d{2}-\d{2}\.txt/.exec(readme)?.[0] ?? "";
  const text = readFileSync(path.join(root, file), "utf8");

  it("quotes the scan p50 and says it is above the one at a time route row", () => {
    const rows = benchRows(text);
    const scan = rows.find((row) => row.name.startsWith("scan"));
    const serial = rows.find((row) => row.name === "route, no cache, one at a time");
    expect(scan).toBeDefined();
    expect(serial).toBeDefined();
    expect(rows.filter((row) => row.name.startsWith("route")).length).toBe(3);
    expect(readme).toContain(`p50 of the scan (${scan?.p50} ms, one query at a time) is higher than the p50 of route, no cache, one at a time (${serial?.p50} ms)`);
    expect(readme).toContain("depend on machine load");
    expect(Number(scan?.p50)).toBeGreaterThan(Number(serial?.p50));
  });

  it("quotes the Numbers summary from the saved files", () => {
    const rows = benchRows(text);
    const serial = rows.find((row) => row.name === "route, no cache, one at a time");
    const hit = rows.find((row) => row.name === "route, redis cache hit");
    const evalText = readFileSync(path.join(root, "docs", "eval", "match.txt"), "utf8");
    const matcher = /^matcher\s+\S+\s+\S+\s+(\S+)$/m.exec(evalText)?.[1];
    const share = /^share only\s+\S+\s+\S+\s+(\S+)$/m.exec(evalText)?.[1];
    expect(serial).toBeDefined();
    expect(hit).toBeDefined();
    expect(matcher).toBeDefined();
    expect(share).toBeDefined();
    expect(readme).toContain(`one at a time, 100,000 postings: p50 ${serial?.p50} ms. With a Redis cache hit: p50 ${hit?.p50} ms.`);
    expect(readme).toContain(`hit@10 on 500 synthetic resumes: ${matcher}, against ${share} for share only.`);
    expect(readme).toContain("All numbers are from synthetic data, saved from one run on one Mac");
  });

  it("quotes the sizes, the query count, the repeats and the concurrency the file prints", () => {
    const header = /^queries: (\d+) fixed queries, concurrency (\d+), (\d+) repeats each/m.exec(text);
    const records = /^records: (\d+) synthetic postings/m.exec(text);
    expect(header).not.toBeNull();
    expect(Number(header?.[1])).toBe(benchQueries.length);
    expect(readme).toContain(`runs ${header?.[1]} fixed queries`);
    expect(readme).toContain(`concurrency ${header?.[2]} with ${header?.[3]} repeats each`);
    expect(readme).toContain(`loads ${Number(records?.[1]).toLocaleString("en-US")} generated records`);
  });

  it("quotes how many queries have text and how many do not", () => {
    const lines = text.split("\n").filter((line) => /(ids same|ids not compared|IDS DIFFERENT)$/.test(line));
    expect(lines).toHaveLength(benchQueries.length);
    const withText = lines.filter((line) => line.endsWith("ids not compared")).length;
    const without = lines.filter((line) => line.endsWith("ids same")).length;
    expect(withText + without).toBe(benchQueries.length);
    expect(withText).toBe(benchQueries.filter((q) => q.includes("q=")).length);
    expect(readme).toContain(`the ${without} queries without text`);
    expect(readme).toContain(`the ${withText} queries with text`);
  });

  it("quotes the demo size and the page cap that the code and the data have", () => {
    const demo = JSON.parse(readFileSync(path.join(root, "data", "demo", "postings.json"), "utf8")) as unknown[];
    expect(readme).toContain(`a prebuilt file of ${demo.length} synthetic postings`);
    expect(readme).toContain(`--count ${demo.length} --seed 2026`);
    const spec = readFileSync(path.join(root, "docs", "spec.md"), "utf8");
    expect(spec).toContain(`capped at ${maxWindow}`);
    expect(spec).toContain(`"Showing the first ${maxWindow} of N postings`);
  });
});

describe("screenshots", () => {
  function chunkNames(file: string): string[] {
    const bytes = readFileSync(file);
    expect(bytes.subarray(0, 8).toString("hex")).toBe("89504e470d0a1a0a");
    const names: string[] = [];
    let at = 8;
    while (at < bytes.length) {
      names.push(bytes.subarray(at + 4, at + 8).toString("latin1"));
      at += 12 + bytes.readUInt32BE(at);
    }
    expect(at).toBe(bytes.length);
    return names;
  }

  it("has only IHDR, IDAT and IEND chunks in each PNG", () => {
    const folder = path.join(root, "docs", "screenshots");
    const files = readdirSync(folder);
    expect(files.length).toBe(2);
    for (const name of files) {
      const names = chunkNames(path.join(folder, name));
      expect(names[0]).toBe("IHDR");
      expect(names[names.length - 1]).toBe("IEND");
      expect(names.length).toBeGreaterThan(2);
      expect(names.every((n) => ["IHDR", "IDAT", "IEND"].includes(n))).toBe(true);
    }
  });

  const folder = path.join(root, "docs", "screenshots");

  it("holds two PNG files under 300 KB and the README shows both with alt text", () => {
    const files = readdirSync(folder);
    expect(files.sort()).toEqual(["static-demo-desktop.png", "static-demo-phone.png"]);
    for (const name of files) {
      expect(statSync(path.join(folder, name)).size).toBeLessThan(300 * 1024);
      expect(readme).toMatch(new RegExp(`!\\[[^\\]]{5,100}\\]\\(docs/screenshots/${name}\\)`));
    }
  });

  it("has no other raster image in the repository", () => {
    const tracked = execFileSync("git", ["ls-files"], { cwd: root, encoding: "utf8" }).split("\n");
    const images = tracked.filter((name) => /\.(png|jpe?g|gif|webp|heic|bmp|tiff?)$/i.test(name));
    expect(images.sort()).toEqual(["docs/screenshots/static-demo-desktop.png", "docs/screenshots/static-demo-phone.png"]);
  });
});
