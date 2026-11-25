import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, it, vi } from "vitest";
import { codes, findDashes, listFiles, main } from "./check-dashes.mjs";

const ch = (code) => String.fromCharCode(code);
const dir = mkdtempSync(path.join(os.tmpdir(), "dashes-test-"));

function temp(name, content) {
  const file = path.join(dir, name);
  writeFileSync(file, content);
  return file;
}

function quiet(fn) {
  const log = vi.spyOn(console, "log").mockImplementation(() => {});
  const err = vi.spyOn(console, "error").mockImplementation(() => {});
  try {
    return fn(err);
  } finally {
    log.mockRestore();
    err.mockRestore();
  }
}

describe("findDashes", () => {
  it("accepts plain text and hyphens", () => {
    expect(findDashes("a - b\nc-d")).toEqual([]);
  });

  it("reports line numbers for en and em dashes", () => {
    expect(findDashes(`ok\na ${ch(0x2013)} b\nok\nc ${ch(0x2014)} d`)).toEqual([2, 4]);
  });

  it("reports every code in the list", () => {
    expect(codes).toHaveLength(23);
    for (const code of codes) {
      expect(findDashes(`a${ch(code)}b`)).toEqual([1]);
    }
  });

  it("covers the named characters", () => {
    for (const code of [0x2012, 0x2015, 0x2212, 0x2e3a, 0x2e3b, 0x202a, 0x202e, 0x2066, 0x2069, 0x200e, 0x200f]) {
      expect(codes).toContain(code);
    }
  });

  it("reports characters that normalize to a dash", () => {
    expect(findDashes(`a${ch(0xfe58)}b`)).toEqual([1]);
  });
});

describe("main", () => {
  it("returns 0 for a clean file", () => {
    expect(quiet(() => main([temp("clean.txt", "plain text\n")]))).toBe(0);
  });

  it("returns the count for a bad file", () => {
    const file = temp("bad.txt", `one\ntwo ${ch(0x2014)}\n`);
    quiet((err) => {
      expect(main([file])).toBe(1);
      expect(err).toHaveBeenCalledWith(`${file}:2: dash or hidden character`);
    });
  });

  it("checks a file that has a NUL byte", () => {
    const file = temp("nul.txt", `a\0b ${ch(0x2014)}`);
    expect(quiet(() => main([file]))).toBe(1);
  });

  it("reports a file that is not UTF-8", () => {
    const file = temp("latin.txt", Buffer.from([0x61, 0xff, 0x62]));
    quiet((err) => {
      expect(main([file])).toBe(1);
      expect(err).toHaveBeenCalledWith(`${file}: not valid UTF-8`);
    });
  });

  it("reports a BOM at the start of a file", () => {
    const file = temp("bom.txt", `${ch(0xfeff)}text`);
    expect(quiet(() => main([file]))).toBe(1);
  });

  it("skips binary extensions and the lock file", () => {
    const lock = path.join(mkdtempSync(path.join(dir, "lock-")), "package-lock.json");
    writeFileSync(lock, ch(0x2014));
    const files = ["a.png", "a.ico", "a.woff", "a.woff2", "a.pdf", "a.svgz"].map((n) =>
      temp(n, Buffer.from([0xff, 0xfe])),
    );
    expect(quiet(() => main([lock, ...files]))).toBe(0);
  });

  it("checks the file name", () => {
    const file = temp(`name${ch(0x2013)}x.txt`, "plain\n");
    quiet((err) => {
      expect(main([file])).toBe(1);
      expect(err).toHaveBeenCalledWith(`${file}: dash or hidden character in file name`);
    });
  });
});

describe("listFiles", () => {
  const repo = mkdtempSync(path.join(os.tmpdir(), "dashes-repo-"));
  const git = (...args) => execFileSync("git", args, { cwd: repo });
  git("init", "-q");
  writeFileSync(path.join(repo, "keep.txt"), "a");
  writeFileSync(path.join(repo, "gone.txt"), "b");
  git("add", "keep.txt", "gone.txt");
  rmSync(path.join(repo, "gone.txt"));
  writeFileSync(path.join(repo, `new${ch(0x2014)}file.txt`), "c");

  it("skips deleted files and keeps untracked ones with raw names", () => {
    expect(listFiles(repo).sort()).toEqual([`new${ch(0x2014)}file.txt`, "keep.txt"].sort());
  });

  it("skips a directory link but reads a file link", () => {
    const linked = mkdtempSync(path.join(os.tmpdir(), "dashes-links-"));
    const run = (...args) => execFileSync("git", args, { cwd: linked });
    run("init", "-q");
    mkdirSync(path.join(linked, "folder"));
    writeFileSync(path.join(linked, "folder", "inner.txt"), "plain\n");
    writeFileSync(path.join(linked, "bad.txt"), `x ${ch(0x2014)}\n`);
    symlinkSync("folder", path.join(linked, "dirlink"));
    symlinkSync("bad.txt", path.join(linked, "filelink"));
    run("add", "dirlink", "filelink", "bad.txt");
    const at = (name) => path.join(linked, name);
    expect(listFiles(linked)).toContain("dirlink");
    quiet((err) => {
      expect(main([at("dirlink"), at("folder")])).toBe(0);
      expect(main([at("filelink")])).toBe(1);
      expect(err).toHaveBeenCalledWith(`${at("filelink")}:1: dash or hidden character`);
    });
  });

  it("lists tracked files of this repo", () => {
    expect(listFiles()).toContain("package.json");
  });
});
