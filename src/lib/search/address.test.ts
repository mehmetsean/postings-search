import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { remoteAddress } from "./address";

const secret = "test-secret-1";

function from(address?: string, proof: string | null = secret): Request {
  const headers: Record<string, string> = {};
  if (address !== undefined) headers["x-remote-address"] = address;
  if (proof !== null) headers["x-remote-secret"] = proof;
  return new Request("http://localhost/api/search", { headers });
}

beforeEach(() => {
  process.env.REMOTE_SECRET = secret;
});

afterEach(() => {
  delete process.env.REMOTE_SECRET;
});

describe("remoteAddress", () => {
  it("accepts IPv4 and IPv6 addresses with the right secret", () => {
    expect(remoteAddress(from("203.0.113.7"))).toBe("203.0.113.7");
    expect(remoteAddress(from("::1"))).toBe("::1");
    expect(remoteAddress(from("::ffff:127.0.0.1"))).toBe("::ffff:127.0.0.1");
  });

  it("uses unknown for a valid address without the secret", () => {
    expect(remoteAddress(from("203.0.113.7", null))).toBe("unknown");
  });

  it("uses unknown for a valid address with a wrong secret", () => {
    expect(remoteAddress(from("203.0.113.7", "guess"))).toBe("unknown");
    expect(remoteAddress(from("203.0.113.7", ""))).toBe("unknown");
  });

  it("uses unknown for a wrong secret of the same length", () => {
    const wrong = "test-secret-2";
    expect(wrong.length).toBe(secret.length);
    expect(remoteAddress(from("203.0.113.7", wrong))).toBe("unknown");
  });

  it("uses unknown when no secret is set on the server, even if the client sends an empty one", () => {
    delete process.env.REMOTE_SECRET;
    expect(remoteAddress(from("203.0.113.7", ""))).toBe("unknown");
    expect(remoteAddress(from("203.0.113.7"))).toBe("unknown");
  });

  it("uses unknown when the address header is missing", () => {
    expect(remoteAddress(from())).toBe("unknown");
  });

  it("uses unknown for a value that is not an address", () => {
    for (const bad of ["", "abc", "1.2.3", "1.2.3.4, 5.6.7.8", "1.2.3.4:80", "999.1.1.1", "a".repeat(5000)]) {
      expect(remoteAddress(from(bad))).toBe("unknown");
    }
  });

  it("ignores x-forwarded-for", () => {
    const request = new Request("http://localhost/", { headers: { "x-forwarded-for": "1.2.3.4", "x-remote-secret": secret } });
    expect(remoteAddress(request)).toBe("unknown");
  });
});
