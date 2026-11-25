import { describe, expect, it } from "vitest";
import { e2eRedisUrl } from "./env";

describe("e2eRedisUrl", () => {
  it("replaces the database number", () => {
    expect(e2eRedisUrl("redis://127.0.0.1:16379/1")).toBe("redis://127.0.0.1:16379/2");
    expect(e2eRedisUrl("redis://127.0.0.1:6379/0")).toBe("redis://127.0.0.1:6379/2");
  });

  it("adds the database number when the address has none", () => {
    expect(e2eRedisUrl("redis://127.0.0.1:6379")).toBe("redis://127.0.0.1:6379/2");
  });

  it("keeps the host, port and password", () => {
    expect(e2eRedisUrl("redis://:secret@cache.example:7000/5")).toBe("redis://:secret@cache.example:7000/2");
  });
});
