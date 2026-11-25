import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createStaticServer, resolveFile } from "./serve-static.mjs";

const root = path.resolve("/srv/out");

describe("resolveFile", () => {
  it("maps the base path to the index file", () => {
    expect(resolveFile("/postings-search/", "/postings-search", root)).toBe(path.join(root, "index.html"));
    expect(resolveFile("/postings-search", "/postings-search", root)).toBe(path.join(root, "index.html"));
  });

  it("maps a file under the base path", () => {
    expect(resolveFile("/postings-search/demo/postings.json", "/postings-search", root)).toBe(path.join(root, "demo", "postings.json"));
  });

  it("refuses a path outside the base, a dot dot path and bad escapes", () => {
    expect(resolveFile("/other/x.js", "/postings-search", root)).toBeNull();
    expect(resolveFile("/postings-searchx/a", "/postings-search", root)).toBeNull();
    expect(resolveFile("/postings-search/../secret", "/postings-search", root)).toBeNull();
    expect(resolveFile("/postings-search/%2e%2e/secret", "/postings-search", root)).toBeNull();
    expect(resolveFile("/postings-search/%zz", "/postings-search", root)).toBeNull();
  });
});

describe("createStaticServer", () => {
  let server;
  let url = "";

  beforeAll(async () => {
    const dir = mkdtempSync(path.join(process.env.TZ_SCRATCH ?? os.tmpdir(), "static-"));
    mkdirSync(path.join(dir, "demo"));
    writeFileSync(path.join(dir, "index.html"), "<p>home</p>");
    writeFileSync(path.join(dir, "404.html"), "<p>gone</p>");
    writeFileSync(path.join(dir, "demo", "postings.json"), "[]");
    server = createStaticServer(dir, "/postings-search");
    await new Promise((done) => server.listen(0, "127.0.0.1", done));
    url = `http://127.0.0.1:${server.address().port}`;
  });

  afterAll(() => new Promise((done) => server.close(done)));

  it("serves files with a type, and the 404 page for a missing file", async () => {
    const home = await fetch(`${url}/postings-search/`);
    expect([home.status, await home.text(), home.headers.get("content-type")]).toEqual([200, "<p>home</p>", "text/html; charset=utf-8"]);
    const data = await fetch(`${url}/postings-search/demo/postings.json`);
    expect([data.status, data.headers.get("content-type")]).toEqual([200, "application/json; charset=utf-8"]);
    const missing = await fetch(`${url}/postings-search/nope`);
    expect([missing.status, await missing.text()]).toEqual([404, "<p>gone</p>"]);
    expect((await fetch(`${url}/elsewhere`)).status).toBe(404);
    const folder = await fetch(`${url}/postings-search/demo`);
    expect([folder.status, await folder.text()]).toEqual([404, "<p>gone</p>"]);
  });
});
