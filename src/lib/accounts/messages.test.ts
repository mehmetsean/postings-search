import { describe, expect, it } from "vitest";
import { authMessage, authNoAnswer, noAnswer, saveFailed, saveMessage } from "./messages";

describe("authMessage", () => {
  it("names the common sign-in errors", () => {
    expect(authMessage({ code: "auth/invalid-credential" })).toBe("Email or password is wrong");
    expect(authMessage({ code: "auth/user-not-found" })).toBe("Email or password is wrong");
    expect(authMessage({ code: "auth/email-already-in-use" })).toBe("An account with this email exists. Use Sign in.");
    expect(authMessage({ code: "auth/weak-password" })).toBe("Use a password with at least 6 characters");
    expect(authMessage({ code: "auth/invalid-email" })).toBe("Enter a valid email address");
    expect(authMessage({ code: "auth/network-request-failed" })).toBe("The sign-in service cannot be reached");
  });

  it("gives one plain message for anything else", () => {
    for (const error of [{ code: "auth/other" }, new Error("x"), "text", null, undefined, 5, { code: 7 }]) {
      expect(authMessage(error)).toBe("Something went wrong, try again");
    }
  });
});

describe("timeout and save messages", () => {
  it("says there was no answer after a timeout", () => {
    expect(authMessage(new Error("timeout"))).toBe(authNoAnswer);
    expect(authNoAnswer).toBe("No answer from the service, try again");
    expect(noAnswer).toContain("may still have been made");
    expect(saveMessage(new Error("timeout"))).toBe(noAnswer);
  });

  it("says the save failed for any other error", () => {
    expect(saveMessage(new Error("permission-denied"))).toBe(saveFailed);
    expect(saveMessage("x")).toBe(saveFailed);
  });
});
