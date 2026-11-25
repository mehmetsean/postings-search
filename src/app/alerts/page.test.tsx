import { describe, expect, it, vi } from "vitest";

const m = vi.hoisted(() => ({ config: null as null | { host: string } }));
vi.mock("@/lib/accounts/config", () => ({
  get config() {
    return m.config;
  },
}));
vi.mock("next/navigation", () => ({
  notFound: () => {
    throw new Error("NEXT_NOT_FOUND");
  },
}));

import AlertsPage from "./page";

describe("AlertsPage", () => {
  it("gives the 404 page when accounts are off", () => {
    m.config = null;
    expect(() => AlertsPage()).toThrow("NEXT_NOT_FOUND");
  });

  it("renders when accounts are on", () => {
    m.config = { host: "127.0.0.1" };
    expect(AlertsPage()).toBeTruthy();
  });
});
