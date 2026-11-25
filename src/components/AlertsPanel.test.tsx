// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fakeAccount, withAccount } from "@/test/account";
import { checkoutMessages } from "@/lib/billing/client";
import { AlertsPanel } from "./AlertsPanel";

const m = vi.hoisted(() => ({ push: vi.fn(), query: "", start: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: m.push }), useSearchParams: () => new URLSearchParams(m.query) }));
vi.mock("@/lib/billing/client", async (original) => ({ ...(await original<typeof import("@/lib/billing/client")>()), startCheckout: m.start }));

beforeEach(() => {
  m.query = "";
  m.push.mockReset();
  m.start.mockReset();
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe("AlertsPanel", () => {
  it("asks a signed-out visitor to sign in", () => {
    render(withAccount(fakeAccount({ status: "out", email: null }), <AlertsPanel />));
    expect(screen.getByRole("link", { name: "Sign in" }).getAttribute("href")).toBe("/signin");
    expect(screen.queryByRole("button", { name: "Upgrade to alerts" })).toBeNull();
  });

  it("shows loading and failed account states", () => {
    render(withAccount(fakeAccount({ status: "loading" }), <AlertsPanel />));
    expect(screen.getByRole("status").textContent).toBe("Loading account");
    cleanup();
    render(withAccount(fakeAccount({ status: "failed", problem: "The account service did not answer." }), <AlertsPanel />));
    expect(screen.getByRole("alert").textContent).toBe("The account service did not answer.");
  });

  it("shows Loading plan until the entitlement is known, or the problem", () => {
    render(withAccount(fakeAccount({ alerts: null }), <AlertsPanel />));
    expect(screen.getByRole("status").textContent).toBe("Loading plan");
    cleanup();
    render(withAccount(fakeAccount({ alerts: null, problem: "Could not load your saved items" }), <AlertsPanel />));
    expect(screen.getByRole("alert").textContent).toBe("Could not load your saved items");
  });

  it("shows the free plan with an Upgrade button", () => {
    render(withAccount(fakeAccount({ alerts: false }), <AlertsPanel />));
    expect(screen.getByText("Free plan")).toBeTruthy();
    expect(screen.getByText("Alerts are not active")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Upgrade to alerts" })).toBeTruthy();
  });

  it("shows the alerts plan with no Upgrade button when active", () => {
    render(withAccount(fakeAccount({ alerts: true }), <AlertsPanel />));
    expect(screen.getByText("Alerts plan")).toBeTruthy();
    expect(screen.getByText("Alerts are active")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Upgrade to alerts" })).toBeNull();
  });

  it("sends the token to checkout and opens the success path", async () => {
    m.start.mockResolvedValue({ ok: true, url: "/alerts?checkout=success&session=cs_test_1" });
    const account = fakeAccount();
    render(withAccount(account, <AlertsPanel />));
    fireEvent.click(screen.getByRole("button", { name: "Upgrade to alerts" }));
    await waitFor(() => expect(m.push).toHaveBeenCalledWith("/alerts?checkout=success&session=cs_test_1"));
    expect(m.start).toHaveBeenCalledWith("token-1");
  });

  it("disables the button while it waits and ignores a second click", async () => {
    let finish: (value: unknown) => void = () => {};
    m.start.mockReturnValue(new Promise((resolve) => (finish = resolve)));
    render(withAccount(fakeAccount(), <AlertsPanel />));
    const button = screen.getByRole("button", { name: "Upgrade to alerts" }) as HTMLButtonElement;
    fireEvent.click(button);
    await waitFor(() => expect(button.disabled).toBe(true));
    expect(screen.getByText("Starting checkout")).toBeTruthy();
    fireEvent.click(button);
    expect(m.start).toHaveBeenCalledTimes(1);
    await act(async () => finish({ ok: false, message: checkoutMessages.unavailable }));
    expect(button.disabled).toBe(false);
    expect(screen.getByRole("alert").textContent).toBe(checkoutMessages.unavailable);
    expect(m.push).not.toHaveBeenCalled();
  });

  it("shows a message when there is no token, and does not call checkout", async () => {
    const account = fakeAccount({ getToken: vi.fn(async () => null) });
    render(withAccount(account, <AlertsPanel />));
    fireEvent.click(screen.getByRole("button", { name: "Upgrade to alerts" }));
    await waitFor(() => expect(screen.getByRole("alert").textContent).toBe(checkoutMessages.signIn));
    expect(m.start).not.toHaveBeenCalled();
  });

  it("clears an old error when it tries again", async () => {
    m.start.mockResolvedValueOnce({ ok: false, message: checkoutMessages.failed }).mockReturnValueOnce(new Promise(() => {}));
    render(withAccount(fakeAccount(), <AlertsPanel />));
    fireEvent.click(screen.getByRole("button", { name: "Upgrade to alerts" }));
    await waitFor(() => expect(screen.getByRole("alert")).toBeTruthy());
    fireEvent.click(screen.getByRole("button", { name: "Upgrade to alerts" }));
    await waitFor(() => expect(screen.queryByRole("alert")).toBeNull());
  });

  it("says checkout was cancelled for the cancel state only while alerts are off", () => {
    m.query = "checkout=cancel";
    render(withAccount(fakeAccount({ alerts: false }), <AlertsPanel />));
    expect(screen.getByText("Checkout was cancelled. No payment was made.")).toBeTruthy();
    cleanup();
    render(withAccount(fakeAccount({ alerts: true }), <AlertsPanel />));
    expect(screen.queryByText(/cancelled/)).toBeNull();
  });

  it("waits for the confirmation after success, and ends the wait with an error after 10 seconds", async () => {
    vi.useFakeTimers();
    m.query = "checkout=success&session=cs_test_1";
    render(withAccount(fakeAccount({ alerts: false }), <AlertsPanel />));
    expect(screen.getByText("Checkout finished. Waiting for the confirmation.")).toBeTruthy();
    await act(async () => vi.advanceTimersByTimeAsync(9999));
    expect(screen.queryByRole("alert")).toBeNull();
    await act(async () => vi.advanceTimersByTimeAsync(1));
    expect(screen.getByRole("alert").textContent).toBe("Still no confirmation. Reload the page in a moment.");
    expect(screen.queryByText(/Waiting for the confirmation/)).toBeNull();
  });

  it("shows no waiting text when success comes with alerts already on", () => {
    m.query = "checkout=success&session=cs_test_1";
    render(withAccount(fakeAccount({ alerts: true }), <AlertsPanel />));
    expect(screen.queryByText(/Waiting/)).toBeNull();
    expect(screen.getByText("Alerts are active")).toBeTruthy();
  });

  it("shows no waiting text without the success query", () => {
    render(withAccount(fakeAccount({ alerts: false }), <AlertsPanel />));
    expect(screen.queryByText(/Waiting/)).toBeNull();
  });
});
