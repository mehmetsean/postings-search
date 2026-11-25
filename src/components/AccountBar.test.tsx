// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { fakeAccount, withAccount } from "@/test/account";
import { AccountBar } from "./AccountBar";
import { offAccount } from "./AccountContext";

afterEach(cleanup);

describe("AccountBar", () => {
  it("shows nothing when accounts are off", () => {
    render(withAccount(offAccount, <AccountBar />));
    expect(screen.queryByRole("navigation")).toBeNull();
  });

  it("shows nothing while the account loads", () => {
    render(withAccount(fakeAccount({ status: "loading", email: null }), <AccountBar />));
    expect(screen.queryByRole("navigation")).toBeNull();
  });

  it("shows only a Sign in link when signed out", () => {
    render(withAccount(fakeAccount({ status: "out", email: null }), <AccountBar />));
    expect(screen.getByRole("link", { name: "Sign in" }).getAttribute("href")).toBe("/signin");
    expect(screen.queryByRole("link", { name: "Saved" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Sign out" })).toBeNull();
  });

  it("shows the email, the Saved link and Sign out when signed in", () => {
    const account = fakeAccount();
    render(withAccount(account, <AccountBar />));
    expect(screen.getByText("Signed in as ana@example.test")).toBeTruthy();
    expect(screen.getByRole("link", { name: "Saved" }).getAttribute("href")).toBe("/saved");
    fireEvent.click(screen.getByRole("button", { name: "Sign out" }));
    expect(account.signOut).toHaveBeenCalledTimes(1);
  });

  it("calls an anonymous user a guest", () => {
    render(withAccount(fakeAccount({ email: null }), <AccountBar />));
    expect(screen.getByText("Signed in as guest")).toBeTruthy();
  });
});
