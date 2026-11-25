// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { fakeAccount, withAccount } from "@/test/account";
import { SavedLists } from "./SavedLists";

afterEach(cleanup);

const postings = [
  { postingId: "fx-0009-bi-dev", title: "BI Developer", company: "Northwind" },
  { postingId: "fx-0002-data-engineer", title: "Data Engineer", company: "Contoso" },
];
const searches = [
  { id: "s1", name: "Remote dbt", query: "q=dbt&remote=remote" },
  { id: "s2", name: "Everything", query: "" },
];

describe("SavedLists", () => {
  it("asks a signed-out visitor to sign in and lists nothing", () => {
    render(withAccount(fakeAccount({ status: "out", email: null, postings, searches }), <SavedLists />));
    expect(screen.getByRole("link", { name: "Sign in" }).getAttribute("href")).toBe("/signin");
    expect(screen.queryByText("BI Developer")).toBeNull();
    expect(screen.queryByRole("heading", { name: "Saved postings" })).toBeNull();
  });

  it("also asks when accounts are off", () => {
    render(withAccount(fakeAccount({ status: "off" }), <SavedLists />));
    expect(screen.getByRole("link", { name: "Sign in" })).toBeTruthy();
  });

  it("shows a loading line while the account loads", () => {
    render(withAccount(fakeAccount({ status: "loading" }), <SavedLists />));
    expect(screen.getByRole("status").textContent).toBe("Loading account");
  });

  it("says nothing is saved yet", () => {
    render(withAccount(fakeAccount(), <SavedLists />));
    expect(screen.getByText("No saved postings yet.")).toBeTruthy();
    expect(screen.getByText("No saved searches yet.")).toBeTruthy();
  });

  it("lists postings as links to the posting page and searches as links to the search page", () => {
    render(withAccount(fakeAccount({ postings, searches }), <SavedLists />));
    expect(screen.getByRole("link", { name: "BI Developer" }).getAttribute("href")).toBe("/postings/fx-0009-bi-dev");
    expect(screen.getByText("Northwind")).toBeTruthy();
    expect(screen.getByRole("link", { name: "Remote dbt" }).getAttribute("href")).toBe("/?q=dbt&remote=remote");
    expect(screen.getByRole("link", { name: "Everything" }).getAttribute("href")).toBe("/");
    expect(screen.getAllByRole("listitem")).toHaveLength(4);
  });

  it("removes the chosen posting and the chosen search", async () => {
    const account = fakeAccount({ postings, searches });
    render(withAccount(account, <SavedLists />));
    fireEvent.click(screen.getByRole("button", { name: "Remove Data Engineer" }));
    await waitFor(() => expect(account.removePosting).toHaveBeenCalledWith("fx-0002-data-engineer"));
    fireEvent.click(screen.getByRole("button", { name: "Remove Remote dbt" }));
    await waitFor(() => expect(account.removeSearch).toHaveBeenCalledWith("s1"));
  });

  it("shows the account problem when the account service did not answer", () => {
    render(withAccount(fakeAccount({ status: "failed", problem: "The account service did not answer. Reload the page to try again." }), <SavedLists />));
    expect(screen.getByRole("alert").textContent).toContain("did not answer");
  });

  it("shows Loading saved items until the first snapshots arrive, and no empty text", () => {
    render(withAccount(fakeAccount({ loaded: false }), <SavedLists />));
    expect(screen.getByRole("status").textContent).toBe("Loading saved items");
    expect(screen.queryByText("No saved postings yet.")).toBeNull();
    expect(screen.queryByRole("heading", { name: "Saved postings" })).toBeNull();
  });

  it("shows the problem instead of Loading when nothing loaded in time", () => {
    render(withAccount(fakeAccount({ loaded: false, problem: "Could not load your saved items" }), <SavedLists />));
    expect(screen.getByRole("alert").textContent).toBe("Could not load your saved items");
    expect(screen.queryByRole("status")).toBeNull();
    expect(screen.queryByText("No saved postings yet.")).toBeNull();
  });

  it("shows the load problem and a removal failure together", async () => {
    const removePosting = vi.fn(async () => "Could not save, try again");
    render(withAccount(fakeAccount({ postings, removePosting, problem: "Could not load your saved items" }), <SavedLists />));
    fireEvent.click(screen.getByRole("button", { name: "Remove BI Developer" }));
    await waitFor(() => expect(screen.getAllByRole("alert")).toHaveLength(2));
    expect(screen.getAllByRole("alert").map((a) => a.textContent)).toEqual(["Could not load your saved items", "Could not save, try again"]);
  });

  it("clears a removal message after a removal works", async () => {
    const removePosting = vi.fn().mockResolvedValueOnce("Could not save, try again").mockResolvedValueOnce(null);
    render(withAccount(fakeAccount({ postings, removePosting }), <SavedLists />));
    fireEvent.click(screen.getByRole("button", { name: "Remove BI Developer" }));
    await screen.findByRole("alert");
    fireEvent.click(screen.getByRole("button", { name: "Remove BI Developer" }));
    await waitFor(() => expect(screen.queryByRole("alert")).toBeNull());
  });

  it("shows a problem with loading and keeps the items it has", () => {
    render(withAccount(fakeAccount({ postings, problem: "Could not load your saved items" }), <SavedLists />));
    expect(screen.getByRole("alert").textContent).toBe("Could not load your saved items");
    expect(screen.getByRole("link", { name: "BI Developer" })).toBeTruthy();
  });

  it("shows no alert when there is no problem", () => {
    render(withAccount(fakeAccount({ postings }), <SavedLists />));
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("shows a failed removal", async () => {
    const removePosting = vi.fn(async () => "Could not save, try again");
    render(withAccount(fakeAccount({ postings, removePosting }), <SavedLists />));
    fireEvent.click(screen.getByRole("button", { name: "Remove BI Developer" }));
    expect((await screen.findByRole("alert")).textContent).toBe("Could not save, try again");
  });
});
