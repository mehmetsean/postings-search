import { describe, expect, it } from "vitest";
import { isHttpUrl, postedLabel, remoteLabel, salaryText, seniorityLabel } from "./format";

describe("salaryText", () => {
  it("shows a range", () => {
    expect(salaryText(68000, 84000, "USD")).toBe("USD 68,000 to 84,000");
  });

  it("shows one number when both are equal", () => {
    expect(salaryText(70000, 70000, "EUR")).toBe("EUR 70,000");
  });

  it("says not listed when both are null", () => {
    expect(salaryText(null, null, "USD")).toBe("Salary not listed");
  });

  it("handles one side only", () => {
    expect(salaryText(50000, null, "GBP")).toBe("GBP from 50,000");
    expect(salaryText(null, 90000, "GBP")).toBe("GBP up to 90,000");
  });

  it("shows zero as a number, not as missing", () => {
    expect(salaryText(0, 0, "USD")).toBe("USD 0");
  });
});

describe("isHttpUrl", () => {
  it("accepts http and https", () => {
    expect(isHttpUrl("https://example.com/a")).toBe(true);
    expect(isHttpUrl("HTTP://example.com")).toBe(true);
  });

  it.each(["javascript:alert(1)", "data:text/html,x", "ftp://example.com", "//example.com", "", " https://example.com"])("rejects %j", (value) => {
    expect(isHttpUrl(value)).toBe(false);
  });
});

describe("labels", () => {
  it("names remote policies", () => {
    expect(remoteLabel("onsite")).toBe("On site");
    expect(remoteLabel("hybrid")).toBe("Hybrid");
    expect(remoteLabel("remote")).toBe("Remote");
  });

  it("capitalizes a seniority", () => {
    expect(seniorityLabel("senior")).toBe("Senior");
  });

  it("writes the posted date", () => {
    expect(postedLabel("2026-10-02")).toBe("Posted 2026-10-02");
  });

  it("keeps an unknown remote value as is", () => {
    expect(remoteLabel("moon")).toBe("moon");
  });
});
