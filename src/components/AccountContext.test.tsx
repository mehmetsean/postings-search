import { describe, expect, it } from "vitest";
import { offAccount } from "./AccountContext";

describe("offAccount", () => {
  it("has no token, no plan and does nothing", async () => {
    expect(await offAccount.getToken()).toBeNull();
    expect(offAccount.alerts).toBeNull();
    expect(await offAccount.signOut()).toBeNull();
  });
});
