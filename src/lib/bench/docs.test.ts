import { execFileSync } from "node:child_process";
import { readFileSync, readdirSync, statSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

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

  it("says the hit count agreement the file prints", () => {
    const printed = /^agreement: (\d+) of (\d+) queries/m.exec(text);
    expect(printed).not.toBeNull();
    expect(readme).toContain(`${printed?.[1]} of ${printed?.[2]} queries`);
  });
});

describe("screenshots", () => {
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
