// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { fakeAccount, withAccount } from "@/test/account";
import { offAccount } from "./AccountContext";
import { SaveSearch } from "./SaveSearch";

afterEach(cleanup);

function name(value: string) {
  fireEvent.change(screen.getByLabelText("Name for this search"), { target: { value } });
}

describe("SaveSearch", () => {
  it("renders nothing unless signed in", () => {
    for (const account of [offAccount, fakeAccount({ status: "loading" }), fakeAccount({ status: "out", email: null })]) {
      const view = render(withAccount(account, <SaveSearch search="q=dbt" />));
      expect(view.container.innerHTML).toBe("");
      view.unmount();
    }
  });

  it("saves the name with the current search and clears the box", async () => {
    const account = fakeAccount();
    render(withAccount(account, <SaveSearch search="q=dbt&remote=remote" />));
    name("Remote dbt");
    fireEvent.click(screen.getByRole("button", { name: "Save this search" }));
    await waitFor(() => expect(account.saveSearch).toHaveBeenCalledWith("Remote dbt", "q=dbt&remote=remote"));
    expect((await screen.findByRole("status")).textContent).toBe("Search saved");
    expect((screen.getByLabelText("Name for this search") as HTMLInputElement).value).toBe("");
  });

  it("shows the failure and keeps the name", async () => {
    const saveSearch = vi.fn(async () => "Give the search a name");
    render(withAccount(fakeAccount({ saveSearch }), <SaveSearch search="" />));
    name("x");
    fireEvent.click(screen.getByRole("button", { name: "Save this search" }));
    expect((await screen.findByRole("alert")).textContent).toBe("Give the search a name");
    expect((screen.getByLabelText("Name for this search") as HTMLInputElement).value).toBe("x");
    expect(screen.queryByRole("status")).toBeNull();
  });

  it("disables the button and ignores a second submit while waiting", async () => {
    let finish: (value: string | null) => void = () => {};
    const saveSearch = vi.fn(() => new Promise<string | null>((resolve) => (finish = resolve)));
    render(withAccount(fakeAccount({ saveSearch }), <SaveSearch search="q=a" />));
    name("a");
    const button = screen.getByRole("button", { name: "Save this search" }) as HTMLButtonElement;
    const form = button.closest("form") as HTMLFormElement;
    fireEvent.submit(form);
    fireEvent.submit(form);
    expect(saveSearch).toHaveBeenCalledTimes(1);
    await waitFor(() => expect(button.disabled).toBe(true));
    finish(null);
    await waitFor(() => expect(button.disabled).toBe(false));
  });

  it("clears the old message when the name changes", async () => {
    render(withAccount(fakeAccount(), <SaveSearch search="" />));
    name("a");
    fireEvent.click(screen.getByRole("button", { name: "Save this search" }));
    await screen.findByRole("status");
    name("b");
    expect(screen.queryByRole("status")).toBeNull();
  });

  it("limits the name box to 60 characters", () => {
    render(withAccount(fakeAccount(), <SaveSearch search="" />));
    expect(screen.getByLabelText("Name for this search").getAttribute("maxlength")).toBe("60");
  });
});
