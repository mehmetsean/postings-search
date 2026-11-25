import { mkdtempSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, it, vi } from "vitest";
import { findDashes, listFiles, main } from "./check-dashes.mjs";

const ch = (code) => String.fromCharCode(code);
const dir = mkdtempSync(path.join(os.tmpdir(), "dashes-test-"));

function temp(name, content) {
  const file = path.join(dir, name);
  writeFileSync(file, content);
  return file;
}

describe("findDashes", () => {
  it("accepts plain text and hyphens", () => {
    expect(findDashes("a - b\nc-d")).toEqual([]);
  });

  it("reports line numbers for en and em dashes", () => {
    expect(findDashes(`ok\na ${ch(0x2013)} b\nok\nc ${ch(0x2014)} d`)).toEqual([2, 4]);
  });

  it("reports the other dash like and hidden characters", () => {
    for (const code of [0x2015, 0x2212, 0x200b, 0x200c, 0x200d, 0x2060, 0xfeff]) {
      expect(findDashes(`a${ch(code)}b`)).toEqual([1]);
    }
  });

  it("reports characters that normalize to a dash", () => {
    expect(findDashes(`a${ch(0xfe58)}b`)).toEqual([1]);
  });
});

describe("main", () => {
  it("returns 0 for a clean file", () => {
    const log = vi.spyOn(console, "log").mockImplementation(() => {});
    expect(main([temp("clean.txt", "plain text\n")])).toBe(0);
    log.mockRestore();
  });

  it("returns the count for a bad file", () => {
    const err = vi.spyOn(console, "error").mockImplementation(() => {});
    const file = temp("bad.txt", `one\ntwo ${ch(0x2014)}\n`);
    expect(main([file])).toBe(1);
    expect(err).toHaveBeenCalledWith(`${file}:2: dash or hidden character`);
    err.mockRestore();
  });

  it("skips binary files and the lock file", () => {
    const log = vi.spyOn(console, "log").mockImplementation(() => {});
    const bin = temp("bin.dat", Buffer.concat([Buffer.from([0]), Buffer.from(ch(0x2014))]));
    const lock = path.join(mkdtempSync(path.join(dir, "lock-")), "package-lock.json");
    writeFileSync(lock, ch(0x2014));
    expect(main([bin, lock])).toBe(0);
    log.mockRestore();
  });

  it("lists tracked files", () => {
    expect(listFiles()).toContain("package.json");
  });
});
