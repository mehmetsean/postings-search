// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { fakeAccount, withAccount } from "@/test/account";
import { SignInForm } from "./SignInForm";

const push = vi.hoisted(() => vi.fn());
vi.mock("next/navigation", () => ({ useRouter: () => ({ push }) }));

afterEach(() => {
  cleanup();
  push.mockClear();
});

function fill(email: string, password: string) {
  fireEvent.change(screen.getByLabelText("Email"), { target: { value: email } });
  fireEvent.change(screen.getByLabelText("Password"), { target: { value: password } });
}

describe("SignInForm", () => {
  it("signs in with the typed values and goes to the search page", async () => {
    const account = fakeAccount({ status: "out", email: null });
    render(withAccount(account, <SignInForm />));
    fill("ana@example.test", "secret1");
    fireEvent.click(screen.getByRole("button", { name: "Sign in" }));
    await waitFor(() => expect(push).toHaveBeenCalledWith("/"));
    expect(account.signIn).toHaveBeenCalledWith("ana@example.test", "secret1");
  });

  it("creates an account with the typed values", async () => {
    const account = fakeAccount({ status: "out", email: null });
    render(withAccount(account, <SignInForm />));
    fill("new@example.test", "secret2");
    fireEvent.click(screen.getByRole("button", { name: "Create account" }));
    await waitFor(() => expect(push).toHaveBeenCalledWith("/"));
    expect(account.signUp).toHaveBeenCalledWith("new@example.test", "secret2");
    expect(account.signIn).not.toHaveBeenCalled();
  });

  it("continues as a guest without a form value", async () => {
    const account = fakeAccount({ status: "out", email: null });
    render(withAccount(account, <SignInForm />));
    fireEvent.click(screen.getByRole("button", { name: "Continue as guest" }));
    await waitFor(() => expect(push).toHaveBeenCalledWith("/"));
    expect(account.guest).toHaveBeenCalledTimes(1);
  });

  it("shows the failure message and stays on the page", async () => {
    const account = fakeAccount({ status: "out", email: null, signIn: vi.fn(async () => "Email or password is wrong") });
    render(withAccount(account, <SignInForm />));
    fill("ana@example.test", "bad");
    fireEvent.click(screen.getByRole("button", { name: "Sign in" }));
    expect((await screen.findByRole("alert")).textContent).toBe("Email or password is wrong");
    expect(push).not.toHaveBeenCalled();
  });

  it("clears an old message after a good try", async () => {
    const signIn = vi.fn().mockResolvedValueOnce("Email or password is wrong").mockResolvedValueOnce(null);
    render(withAccount(fakeAccount({ status: "out", email: null, signIn }), <SignInForm />));
    fill("ana@example.test", "bad");
    fireEvent.click(screen.getByRole("button", { name: "Sign in" }));
    await screen.findByRole("alert");
    fireEvent.click(screen.getByRole("button", { name: "Sign in" }));
    await waitFor(() => expect(screen.queryByRole("alert")).toBeNull());
  });

  it("clears the failure message when the email or password is edited", async () => {
    render(withAccount(fakeAccount({ status: "out", email: null, signIn: vi.fn(async () => "Email or password is wrong") }), <SignInForm />));
    fill("ana@example.test", "bad");
    fireEvent.click(screen.getByRole("button", { name: "Sign in" }));
    await screen.findByRole("alert");
    fireEvent.change(screen.getByLabelText("Password"), { target: { value: "bad2" } });
    expect(screen.queryByRole("alert")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Sign in" }));
    await screen.findByRole("alert");
    fireEvent.change(screen.getByLabelText("Email"), { target: { value: "b@example.test" } });
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("ignores a second submit while the first one waits", async () => {
    let finish: (value: string | null) => void = () => {};
    const signIn = vi.fn(() => new Promise<string | null>((resolve) => (finish = resolve)));
    render(withAccount(fakeAccount({ status: "out", email: null, signIn }), <SignInForm />));
    fill("ana@example.test", "secret1");
    const form = screen.getByRole("button", { name: "Sign in" }).closest("form") as HTMLFormElement;
    fireEvent.submit(form);
    fireEvent.submit(form);
    expect(signIn).toHaveBeenCalledTimes(1);
    finish(null);
    await waitFor(() => expect(push).toHaveBeenCalledTimes(1));
  });

  it("replaces a no answer message with a sign in after a good try", async () => {
    const signIn = vi.fn().mockResolvedValueOnce("No answer from the service, try again").mockResolvedValueOnce(null);
    render(withAccount(fakeAccount({ status: "out", email: null, signIn }), <SignInForm />));
    fill("ana@example.test", "secret1");
    fireEvent.click(screen.getByRole("button", { name: "Sign in" }));
    expect((await screen.findByRole("alert")).textContent).toBe("No answer from the service, try again");
    fireEvent.click(screen.getByRole("button", { name: "Sign in" }));
    await waitFor(() => expect(push).toHaveBeenCalledWith("/"));
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("shows the problem when the account service did not answer", () => {
    render(withAccount(fakeAccount({ status: "failed", email: null, problem: "The account service did not answer. Reload the page to try again." }), <SignInForm />));
    expect(screen.getByRole("alert").textContent).toBe("The account service did not answer. Reload the page to try again.");
    expect(screen.queryByLabelText("Email")).toBeNull();
  });

  it("shows who is signed in instead of the form", () => {
    render(withAccount(fakeAccount(), <SignInForm />));
    expect(screen.getByText(/You are signed in as ana@example.test/)).toBeTruthy();
    expect(screen.queryByLabelText("Email")).toBeNull();
    expect(screen.getByRole("link", { name: "Back to search" }).getAttribute("href")).toBe("/");
  });

  it("names a guest when there is no email", () => {
    render(withAccount(fakeAccount({ email: null }), <SignInForm />));
    expect(screen.getByText(/You are signed in as guest/)).toBeTruthy();
  });

  it("shows a loading line while the account loads", () => {
    render(withAccount(fakeAccount({ status: "loading" }), <SignInForm />));
    expect(screen.getByRole("status").textContent).toBe("Loading account");
  });
});
