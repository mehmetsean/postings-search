import { describe, expect, it } from "vitest";
import { remoteAddress } from "./address";

function from(value?: string): Request {
  const headers: Record<string, string> = value === undefined ? {} : { "x-remote-address": value };
  return new Request("http://localhost/api/search", { headers });
}

describe("remoteAddress", () => {
  it("accepts IPv4 and IPv6 addresses", () => {
    expect(remoteAddress(from("203.0.113.7"))).toBe("203.0.113.7");
    expect(remoteAddress(from("::1"))).toBe("::1");
    expect(remoteAddress(from("::ffff:127.0.0.1"))).toBe("::ffff:127.0.0.1");
  });

  it("uses unknown when the header is missing", () => {
    expect(remoteAddress(from())).toBe("unknown");
  });

  it("uses unknown for a value that is not an address", () => {
    for (const bad of ["", "abc", "1.2.3", "1.2.3.4, 5.6.7.8", "1.2.3.4:80", "999.1.1.1", "a".repeat(5000)]) {
      expect(remoteAddress(from(bad))).toBe("unknown");
    }
  });

  it("ignores x-forwarded-for", () => {
    const request = new Request("http://localhost/", { headers: { "x-forwarded-for": "1.2.3.4" } });
    expect(remoteAddress(request)).toBe("unknown");
  });
});
