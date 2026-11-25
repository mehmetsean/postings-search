import { mkdtempSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { loadBulk, parseBulk, toOperations } from "./bulk";
import { loadFixture } from "./fixture";
import type { Posting } from "./posting";

const base: Posting = loadFixture()[0] as Posting;
const action = JSON.stringify({ index: { _index: "other", _id: "x" } });

function doc(id: string): string {
  return JSON.stringify({ ...base, id });
}

function pair(id: string): string {
  return `${action}\n${doc(id)}\n`;
}

const dir = mkdtempSync(path.join(os.tmpdir(), "bulk-test-"));

describe("parseBulk", () => {
  it("reads action and document pairs", () => {
    const entries = parseBulk(pair("test-0001-aaa") + pair("test-0002-bbb"), "mine");
    expect(entries.map((e) => e.posting.id)).toEqual(["test-0001-aaa", "test-0002-bbb"]);
  });

  it("uses the app index name, not the one in the action line", () => {
    const entries = parseBulk(pair("test-0001-aaa"), "mine");
    expect(entries).toHaveLength(1);
    expect(entries[0]?.index).toBe("mine");
  });

  it("accepts a file without a final newline and with CRLF", () => {
    const text = `${action}\r\n${doc("test-0001-aaa")}`;
    expect(parseBulk(text, "mine")).toHaveLength(1);
  });

  it("fails on an empty file", () => {
    expect(() => parseBulk("", "mine")).toThrow(new Error("Bulk file is empty"));
  });

  it("fails on an odd number of lines", () => {
    expect(() => parseBulk(pair("test-0001-aaa") + action + "\n", "mine")).toThrow(
      new Error("Bulk file has an odd number of lines"),
    );
  });

  it("fails on a bad JSON action line", () => {
    expect(() => parseBulk("{\n" + doc("test-0001-aaa") + "\n", "mine")).toThrow(
      new Error("Bulk line 1 is not valid JSON"),
    );
  });

  it("fails on a bad JSON document line", () => {
    expect(() => parseBulk(pair("test-0001-aaa") + action + "\n{oops\n", "mine")).toThrow(
      new Error("Bulk line 4 is not valid JSON"),
    );
  });

  it("fails when the action line has no index", () => {
    const bad = JSON.stringify({ create: { _index: "x" } });
    expect(() => parseBulk(`${bad}\n${doc("test-0001-aaa")}\n`, "mine")).toThrow(
      new Error("Bulk line 1: action line must be an index action"),
    );
  });

  it("fails when the index value is not an object", () => {
    for (const bad of ['{"index":"x"}', '{"index":null}', '{"index":[]}', "null", "[]", "5", '"index"']) {
      expect(() => parseBulk(`${bad}\n${doc("test-0001-aaa")}\n`, "mine")).toThrow(
        new Error("Bulk line 1: action line must be an index action"),
      );
    }
  });

  it("fails on a duplicate id with the line of the second document", () => {
    expect(() => parseBulk(pair("test-0001-aaa") + pair("test-0001-aaa"), "mine")).toThrow(
      new Error("Bulk line 4, field id: Duplicate id"),
    );
  });

  it("fails on a record that breaks the schema", () => {
    const text = `${action}\n${JSON.stringify({ ...base, seniority: "boss" })}\n`;
    expect(() => parseBulk(text, "mine")).toThrow(
      new Error("Bulk line 2, field seniority: Invalid option: expected one of \"intern\"|\"junior\"|\"mid\"|\"senior\"|\"staff\"|\"lead\""),
    );
  });

  it("fails on a document line that is not an object", () => {
    expect(() => parseBulk(`${action}\n[1]\n`, "mine")).toThrow(/^Bulk line 2, field \(record\): /);
  });
});

describe("toOperations", () => {
  it("makes an action and a document for each entry with the app index and the id", () => {
    const ops = toOperations(parseBulk(pair("test-0001-aaa") + pair("test-0002-bbb"), "mine"));
    expect(ops).toHaveLength(4);
    expect(ops[0]).toEqual({ index: { _index: "mine", _id: "test-0001-aaa" } });
    expect((ops[1] as Posting).id).toBe("test-0001-aaa");
    expect(ops[2]).toEqual({ index: { _index: "mine", _id: "test-0002-bbb" } });
  });
});

describe("loadBulk", () => {
  it("reads the NDJSON fixture", () => {
    const entries = loadBulk("mine");
    expect(entries).toHaveLength(24);
    expect(entries.every((e) => e.index === "mine")).toBe(true);
  });

  it("holds the same records as the JSON fixture", () => {
    const fromBulk = loadBulk("mine").map((e) => e.posting);
    expect(fromBulk).toEqual(loadFixture());
  });

  it("fails cleanly on a missing file", () => {
    expect(() => loadBulk("mine", path.join(dir, "missing.ndjson"))).toThrow(
      new Error("Fixture file cannot be read"),
    );
  });

  it("fails cleanly on non UTF-8 bytes", () => {
    const file = path.join(dir, "bytes.ndjson");
    writeFileSync(file, new Uint8Array([0x7b, 0xff, 0xfe, 0x7d, 0x0a]));
    expect(() => loadBulk("mine", file)).toThrow(new Error("Fixture file cannot be read"));
  });

  it("reads another file when a path is given", () => {
    const file = path.join(dir, "one.ndjson");
    writeFileSync(file, pair("test-0001-aaa"));
    expect(loadBulk("mine", file)).toHaveLength(1);
  });
});

const junk = fc.constantFrom(
  action,
  doc("test-0001-aaa"),
  "{}",
  "",
  "{oops",
  '{"index":{}}',
  '{"index":1}',
  JSON.stringify({ ...base, id: "x" }),
);

const chunk = fc.oneof(
  { weight: 4, arbitrary: fc.constantFrom("test-0001-aaa", "test-0002-bbb", "test-0003-ccc").map((id) => [action, doc(id)]) },
  { weight: 1, arbitrary: junk.map((line) => [line]) },
);

const clean = /^(Bulk file (is empty|has an odd number of lines)|Bulk line \d+( is not valid JSON|: action line must be an index action|, field .+))$/;

describe("parseBulk properties", () => {
  it("either loads or gives a clean error", () => {
    let loaded = 0;
    fc.assert(
      fc.property(fc.array(chunk, { maxLength: 4 }).map((list) => list.flat()), (lines) => {
        const text = lines.length === 0 ? "" : lines.join("\n") + "\n";
        try {
          const entries = parseBulk(text, "mine");
          expect(entries.length * 2).toBe(lines.length);
          loaded += 1;
        } catch (error) {
          expect((error as Error).message).toMatch(clean);
        }
      }),
      { numRuns: 300 },
    );
    expect(loaded).toBeGreaterThan(0);
  });

  it("gives a clean error for any text", () => {
    fc.assert(
      fc.property(fc.string({ unit: "binary" }), (text) => {
        try {
          parseBulk(text, "mine");
        } catch (error) {
          expect((error as Error).message).toMatch(clean);
        }
      }),
    );
  });

  it("loads every valid file with unique ids", () => {
    const ids = fc.uniqueArray(fc.stringMatching(/^[a-z0-9-]{8,20}$/), { minLength: 1, maxLength: 6 });
    fc.assert(
      fc.property(ids, (list) => {
        const entries = parseBulk(list.map(pair).join(""), "mine");
        expect(entries.map((e) => e.posting.id)).toEqual(list);
      }),
    );
  });
});
