// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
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
    expect(screen.queryByRole("link", { name: "Alerts" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Sign out" })).toBeNull();
  });

  it("shows the email, the Saved link and Sign out when signed in", () => {
    const account = fakeAccount();
    render(withAccount(account, <AccountBar />));
    expect(screen.getByText("Signed in as ana@example.test")).toBeTruthy();
    expect(screen.getByRole("link", { name: "Saved" }).getAttribute("href")).toBe("/saved");
    expect(screen.getByRole("link", { name: "Alerts" }).getAttribute("href")).toBe("/alerts");
    fireEvent.click(screen.getByRole("button", { name: "Sign out" }));
    expect(account.signOut).toHaveBeenCalledTimes(1);
  });

  it("shows nothing when the account service did not answer", () => {
    render(withAccount(fakeAccount({ status: "failed", email: null }), <AccountBar />));
    expect(screen.queryByRole("navigation")).toBeNull();
  });

  it("disables Sign out while it waits and shows a failure", async () => {
    let finish: (value: string | null) => void = () => {};
    const signOut = vi.fn(() => new Promise<string | null>((resolve) => (finish = resolve)));
    render(withAccount(fakeAccount({ signOut }), <AccountBar />));
    const button = screen.getByRole("button", { name: "Sign out" }) as HTMLButtonElement;
    fireEvent.click(button);
    await waitFor(() => expect(button.disabled).toBe(true));
    fireEvent.click(button);
    expect(signOut).toHaveBeenCalledTimes(1);
    finish("No answer from the service, try again");
    expect((await screen.findByRole("alert")).textContent).toBe("No answer from the service, try again");
    expect(button.disabled).toBe(false);
  });

  it("clears the sign out message after a good sign out", async () => {
    const signOut = vi.fn().mockResolvedValueOnce("No answer from the service, try again").mockResolvedValueOnce(null);
    render(withAccount(fakeAccount({ signOut }), <AccountBar />));
    fireEvent.click(screen.getByRole("button", { name: "Sign out" }));
    await screen.findByRole("alert");
    fireEvent.click(screen.getByRole("button", { name: "Sign out" }));
    await waitFor(() => expect(screen.queryByRole("alert")).toBeNull());
  });

  it("calls an anonymous user a guest", () => {
    render(withAccount(fakeAccount({ email: null }), <AccountBar />));
    expect(screen.getByText("Signed in as guest")).toBeTruthy();
  });
});
