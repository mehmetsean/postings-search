// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { useSyncExternalStore } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fakeAccount, withAccount } from "@/test/account";
import { SearchApp } from "./SearchApp";

const nav = vi.hoisted(() => {
  let search = "";
  const listeners = new Set<() => void>();
  const set = (value: string) => {
    search = value.includes("?") ? value.split("?")[1]! : "";
    listeners.forEach((l) => l());
  };
  const push = vi.fn((href: string) => set(href));
  const replace = vi.fn((href: string) => set(href));
  return {
    get: () => search,
    set,
    subscribe: (l: () => void) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    push,
    replace,
    router: { push, replace },
  };
});

vi.mock("next/navigation", () => ({
  useRouter: () => nav.router,
  useSearchParams: () => {
    const text = useSyncExternalStore(nav.subscribe, nav.get, nav.get);
    return new URLSearchParams(text);
  },
}));

type Pending = { url: string; signal: AbortSignal | undefined; finish: (r: Response) => void };
let pending: Pending[] = [];

function hit(id: string, title: string, mark = false) {
  return {
    id,
    title,
    company: "Example Co",
    location: "Austin, TX",
    remote: "remote",
    seniority: "senior",
    salaryMin: null,
    salaryMax: null,
    currency: "USD",
    skills: ["sql"],
    postedDate: "2026-10-05",
    highlights: { title: mark ? [[{ text: title, mark: true }]] : [], description: [] },
  };
}

function body(hits: ReturnType<typeof hit>[], total = hits.length) {
  return {
    total,
    page: 1,
    pageSize: 10,
    hits,
    facets: {
      remote: [{ value: "remote", count: 2 }],
      seniority: [{ value: "senior", count: 2 }],
      skills: [{ value: "sql", count: 2 }],
    },
  };
}

function reply(index: number, payload: unknown, status = 200) {
  act(() => {
    pending[index]?.finish(new Response(JSON.stringify(payload), { status }));
  });
}

async function flush() {
  await act(async () => {
    await vi.advanceTimersByTimeAsync(0);
  });
}

beforeEach(() => {
  vi.useFakeTimers();
  pending = [];
  nav.set("/");
  nav.push.mockClear();
  nav.replace.mockClear();
  vi.stubGlobal(
    "fetch",
    (url: string, init?: RequestInit) =>
      new Promise<Response>((resolve) => {
        pending.push({ url, signal: init?.signal ?? undefined, finish: resolve });
      }),
  );
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("SearchApp states", () => {
  it("shows a loading state until the answer arrives", async () => {
    render(<SearchApp />);
    expect(screen.getByRole("status").textContent).toBe("Loading results");
    expect(screen.getByRole("region", { name: "Results" }).getAttribute("aria-busy")).toBe("true");
    reply(0, body([hit("fx-0001-a", "Data Analyst"), hit("fx-0002-b", "Data Engineer")]));
    await flush();
    expect(screen.getByRole("status").textContent).toBe("2 postings found, page 1 of 1");
    expect(screen.getByRole("region", { name: "Results" }).getAttribute("aria-busy")).toBe("false");
    expect(screen.getAllByRole("link").map((a) => a.textContent)).toEqual(["Data Analyst", "Data Engineer"]);
    expect(pending[0]?.url).toBe("/api/search?pageSize=10");
  });

  it("shows the empty state with a clear filters button", async () => {
    nav.set("/?q=zzzz&remote=remote");
    render(<SearchApp />);
    reply(0, body([]));
    await flush();
    expect(screen.getByText("No postings match")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Clear filters" }));
    expect(nav.push).toHaveBeenLastCalledWith("/", { scroll: false });
    expect(nav.get()).toBe("");
  });

  it.each([
    [429, "Too many searches, wait a moment"],
    [503, "Search is unavailable"],
    [500, "Something went wrong with the search"],
  ])("shows the message for status %i and retries", async (status, message) => {
    render(<SearchApp />);
    reply(0, { error: { code: "x", message: "m", field: "" } }, status);
    await flush();
    expect(screen.getByRole("alert").textContent).toContain(message);
    expect(screen.queryByText("No postings match")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(pending).toHaveLength(2);
    expect(screen.getByRole("status").textContent).toBe("Loading results");
    reply(1, body([hit("fx-0001-a", "Data Analyst")]));
    await flush();
    expect(screen.queryByRole("alert")).toBeNull();
    expect(screen.getByRole("status").textContent).toBe("1 posting found, page 1 of 1");
  });

  it("renders highlight marks from the answer", async () => {
    render(<SearchApp />);
    reply(0, body([hit("fx-0001-a", "Data Analyst", true)]));
    await flush();
    expect(document.querySelectorAll("mark")).toHaveLength(1);
  });

  it("shows page links when there is more than one page", async () => {
    nav.set("/?q=data&page=2");
    render(<SearchApp />);
    reply(0, { ...body([hit("fx-0001-a", "Data Analyst")], 24), page: 2 });
    await flush();
    expect(screen.getByRole("status").textContent).toBe("24 postings found, page 2 of 3");
    expect(screen.getByRole("link", { name: "Previous" }).getAttribute("href")).toBe("/?q=data");
    expect(screen.getByRole("link", { name: "Next" }).getAttribute("href")).toBe("/?q=data&page=3");
  });

  it("caps the page count and says so when results go past what can be paged", async () => {
    nav.set("/?q=data&page=100");
    render(<SearchApp />);
    reply(0, { ...body([hit("fx-0001-a", "Data Analyst")], 2500), page: 100 });
    await flush();
    expect(screen.getByRole("status").textContent).toBe("Showing the first 1000 of 2500 postings, page 100 of 100");
    expect(screen.queryByRole("link", { name: "Next" })).toBeNull();
    expect(screen.getByRole("link", { name: "Previous" }).getAttribute("href")).toBe("/?q=data&page=99");
  });

  it("offers Next before the cap and keeps the plain text at exactly 1000", async () => {
    nav.set("/?q=data&page=99");
    render(<SearchApp />);
    reply(0, { ...body([hit("fx-0001-a", "Data Analyst")], 1000), page: 99 });
    await flush();
    expect(screen.getByRole("status").textContent).toBe("1000 postings found, page 99 of 100");
    expect(screen.getByRole("link", { name: "Next" }).getAttribute("href")).toBe("/?q=data&page=100");
  });

  it("builds chips from the facets and pushes a filter to the URL", async () => {
    render(<SearchApp />);
    reply(0, body([hit("fx-0001-a", "Data Analyst")]));
    await flush();
    const chip = screen.getByRole("button", { name: "Remote (2)" });
    expect(chip.getAttribute("aria-pressed")).toBe("false");
    fireEvent.click(chip);
    expect(nav.push).toHaveBeenLastCalledWith("/?remote=remote", { scroll: false });
    expect(screen.getByRole("button", { name: "Remote (2)" }).getAttribute("aria-pressed")).toBe("true");
    expect(pending[1]?.url).toBe("/api/search?remote=remote&pageSize=10");
  });

  it("resets the page when a filter changes", async () => {
    nav.set("/?page=3");
    render(<SearchApp />);
    reply(0, body([hit("fx-0001-a", "Data Analyst")]));
    await flush();
    fireEvent.click(screen.getByRole("button", { name: "sql (2)" }));
    expect(nav.get()).toBe("skills=sql");
  });

  it("rejects a bad salary with a message and no navigation", async () => {
    render(<SearchApp />);
    reply(0, body([hit("fx-0001-a", "Data Analyst")]));
    await flush();
    fireEvent.change(screen.getByLabelText("Minimum salary (USD)"), { target: { value: "abc" } });
    fireEvent.click(screen.getByRole("button", { name: "Apply salary" }));
    expect(screen.getByRole("alert").textContent).toBe("Minimum salary must be a whole number from 0 to 10000000");
    expect(nav.push).not.toHaveBeenCalled();
  });

  it("applies a salary range to the URL", async () => {
    render(<SearchApp />);
    reply(0, body([hit("fx-0001-a", "Data Analyst")]));
    await flush();
    fireEvent.change(screen.getByLabelText("Minimum salary (USD)"), { target: { value: "50000" } });
    fireEvent.change(screen.getByLabelText("Maximum salary (USD)"), { target: { value: "90000" } });
    fireEvent.click(screen.getByRole("button", { name: "Apply salary" }));
    expect(nav.get()).toBe("salaryMin=50000&salaryMax=90000");
  });

  it("opens and closes the filter disclosure", async () => {
    render(<SearchApp />);
    const toggle = screen.getByRole("button", { name: "Filters" });
    expect(toggle.getAttribute("aria-expanded")).toBe("false");
    fireEvent.click(toggle);
    expect(toggle.getAttribute("aria-expanded")).toBe("true");
    expect(document.getElementById("filters-panel")?.className).toContain("open");
  });
});

describe("SearchApp edge cases", () => {
  it("shows a set filter with count 0 when the facets do not list it", async () => {
    nav.set("/?remote=hybrid");
    render(<SearchApp />);
    reply(0, body([hit("fx-0001-a", "Data Analyst")]));
    await flush();
    const chip = screen.getByRole("button", { name: "Hybrid (0)" });
    expect(chip.getAttribute("aria-pressed")).toBe("true");
  });

  it("says the page is past the last page and links to page 1", async () => {
    nav.set("/?q=sql&page=3");
    render(<SearchApp />);
    reply(0, { ...body([], 16), page: 3 });
    await flush();
    expect(screen.getByText("Page 3 is past the last page")).toBeTruthy();
    expect(screen.getByRole("link", { name: "Go to page 1" }).getAttribute("href")).toBe("/?q=sql");
    expect(screen.getByRole("status").textContent).toBe("16 postings found");
    expect(screen.queryByText("No postings match")).toBeNull();
  });

  it("does not push a history entry for Escape when the search is already empty", async () => {
    render(<SearchApp />);
    reply(0, body([hit("fx-0001-a", "Data Analyst")]));
    await flush();
    const box = screen.getByRole("textbox", { name: "Search postings" }) as HTMLInputElement;
    fireEvent.change(box, { target: { value: "dbt" } });
    fireEvent.keyDown(box, { key: "Escape" });
    expect(box.value).toBe("");
    await act(async () => vi.advanceTimersByTimeAsync(1000));
    expect(nav.push).not.toHaveBeenCalled();
    expect(nav.replace).not.toHaveBeenCalled();
  });

  it("keeps the typed text when a chip is clicked before the delay ends", async () => {
    render(<SearchApp />);
    reply(0, body([hit("fx-0001-a", "Data Analyst")]));
    await flush();
    fireEvent.change(screen.getByRole("textbox", { name: "Search postings" }), { target: { value: "dbt" } });
    await act(async () => vi.advanceTimersByTimeAsync(100));
    fireEvent.click(screen.getByRole("button", { name: "Remote (2)" }));
    expect(nav.get()).toBe("q=dbt&remote=remote");
    await act(async () => vi.advanceTimersByTimeAsync(1000));
    expect(nav.replace).not.toHaveBeenCalled();
  });

  it("keeps the typed text when the sort changes before the delay ends", async () => {
    render(<SearchApp />);
    reply(0, body([hit("fx-0001-a", "Data Analyst")]));
    await flush();
    fireEvent.change(screen.getByRole("textbox", { name: "Search postings" }), { target: { value: "dbt" } });
    fireEvent.change(screen.getByLabelText("Sort"), { target: { value: "date" } });
    expect(nav.get()).toBe("q=dbt&sort=date");
  });

  it("drops a waiting search when the address changes by navigation", async () => {
    nav.set("/?q=old");
    render(<SearchApp />);
    reply(0, body([hit("fx-0001-a", "Data Analyst")]));
    await flush();
    const box = screen.getByRole("textbox", { name: "Search postings" }) as HTMLInputElement;
    fireEvent.change(box, { target: { value: "newer" } });
    act(() => nav.set("/?remote=remote"));
    await act(async () => vi.advanceTimersByTimeAsync(1000));
    expect(nav.replace).not.toHaveBeenCalled();
    expect(nav.get()).toBe("remote=remote");
    expect(box.value).toBe("");
  });
});

describe("SearchApp typing", () => {
  async function settled() {
    render(<SearchApp />);
    reply(0, body([hit("fx-0001-a", "Data Analyst")]));
    await flush();
    pending = [];
  }

  function type(value: string) {
    fireEvent.change(screen.getByRole("textbox", { name: "Search postings" }), { target: { value } });
  }

  it("waits 250 ms after the last key, then searches once for the last text", async () => {
    await settled();
    type("d");
    await act(async () => vi.advanceTimersByTimeAsync(200));
    type("db");
    await act(async () => vi.advanceTimersByTimeAsync(200));
    type("dbt");
    await act(async () => vi.advanceTimersByTimeAsync(249));
    expect(pending).toHaveLength(0);
    expect(nav.replace).not.toHaveBeenCalled();
    await act(async () => vi.advanceTimersByTimeAsync(1));
    expect(nav.replace).toHaveBeenCalledTimes(1);
    expect(nav.get()).toBe("q=dbt");
    expect(pending.map((p) => p.url)).toEqual(["/api/search?q=dbt&pageSize=10"]);
  });

  it("keeps the older answer from replacing the newer one", async () => {
    await settled();
    type("sq");
    await act(async () => vi.advanceTimersByTimeAsync(250));
    type("sql");
    await act(async () => vi.advanceTimersByTimeAsync(250));
    expect(pending.map((p) => p.url)).toEqual(["/api/search?q=sq&pageSize=10", "/api/search?q=sql&pageSize=10"]);
    expect(pending[0]?.signal?.aborted).toBe(true);
    reply(1, body([hit("fx-0002-b", "Newer Answer")]));
    await flush();
    reply(0, body([hit("fx-0003-c", "Older Answer")]));
    await flush();
    expect(screen.getAllByRole("link").map((a) => a.textContent)).toEqual(["Newer Answer"]);
  });

  it("searches at once on Enter and does not search again after the delay", async () => {
    await settled();
    type("dbt");
    fireEvent.submit(screen.getByRole("search"));
    expect(nav.get()).toBe("q=dbt");
    expect(pending).toHaveLength(1);
    await act(async () => vi.advanceTimersByTimeAsync(1000));
    expect(pending).toHaveLength(1);
    expect(nav.replace).not.toHaveBeenCalled();
  });

  it("clears the box and the search on Escape", async () => {
    nav.set("/?q=dbt");
    render(<SearchApp />);
    reply(0, body([hit("fx-0001-a", "Data Analyst")]));
    await flush();
    const box = screen.getByRole("textbox", { name: "Search postings" }) as HTMLInputElement;
    expect(box.value).toBe("dbt");
    fireEvent.keyDown(box, { key: "Escape" });
    expect(box.value).toBe("");
    expect(nav.get()).toBe("");
  });

  it("follows the URL when the back button changes it, and keeps a trailing space while typing", async () => {
    await settled();
    type("data ");
    await act(async () => vi.advanceTimersByTimeAsync(250));
    const box = screen.getByRole("textbox", { name: "Search postings" }) as HTMLInputElement;
    expect(nav.get()).toBe("q=data");
    expect(box.value).toBe("data ");
    act(() => nav.set("/?q=other"));
    expect(box.value).toBe("other");
  });
});

describe("SearchApp failures and paging", () => {
  it("keeps the last facet chips after a failed search", async () => {
    render(<SearchApp />);
    reply(0, body([hit("fx-0001-a", "Data Analyst")]));
    await flush();
    fireEvent.click(screen.getByRole("button", { name: "sql (2)" }));
    reply(1, { error: { code: "x", message: "m", field: "" } }, 500);
    await flush();
    expect(screen.getByRole("status").textContent).toBe("Search failed");
    expect(screen.getByRole("button", { name: "Remote" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Senior" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "sql" }).getAttribute("aria-pressed")).toBe("true");
    expect(screen.queryByRole("button", { name: "Remote (2)" })).toBeNull();
    expect(screen.queryByRole("button", { name: "sql (2)" })).toBeNull();
  });

  it("shows the counts again after Try again succeeds", async () => {
    render(<SearchApp />);
    reply(0, { error: { code: "x", message: "m", field: "" } }, 500);
    await flush();
    expect(screen.queryByRole("button", { name: "Remote (2)" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    reply(1, body([hit("fx-0001-a", "Data Analyst")]));
    await flush();
    expect(screen.getByRole("button", { name: "Remote (2)" })).toBeTruthy();
  });

  it("shows the error after 10 seconds with no answer", async () => {
    render(<SearchApp />);
    await act(async () => vi.advanceTimersByTimeAsync(9999));
    expect(screen.getByRole("status").textContent).toBe("Loading results");
    await act(async () => vi.advanceTimersByTimeAsync(1));
    expect(pending[0]?.signal?.aborted).toBe(true);
    expect(screen.getByRole("status").textContent).toBe("Search failed");
    expect(screen.getByRole("alert").textContent).toContain("Something went wrong with the search");
    expect(screen.getByRole("button", { name: "Try again" })).toBeTruthy();
  });

  it.each(["Next", "Previous"])("moves focus to the result status when %s is clicked", async (name) => {
    nav.set("/?q=data&page=2");
    render(<SearchApp />);
    reply(0, { ...body([hit("fx-0001-a", "Data Analyst")], 24), page: 2 });
    await flush();
    const link = screen.getByRole("link", { name });
    link.focus();
    fireEvent.click(link);
    expect(document.activeElement).toBe(screen.getByRole("status"));
  });

  it("moves focus to the result status from the page 1 link", async () => {
    nav.set("/?q=sql&page=3");
    render(<SearchApp />);
    reply(0, { ...body([], 16), page: 3 });
    await flush();
    fireEvent.click(screen.getByRole("link", { name: "Go to page 1" }));
    expect(document.activeElement).toBe(screen.getByRole("status"));
  });

  it("keeps the typed text when a salary is applied before the delay ends", async () => {
    render(<SearchApp />);
    reply(0, body([hit("fx-0001-a", "Data Analyst")]));
    await flush();
    fireEvent.change(screen.getByRole("textbox", { name: "Search postings" }), { target: { value: "dbt" } });
    await act(async () => vi.advanceTimersByTimeAsync(100));
    fireEvent.change(screen.getByLabelText("Minimum salary (USD)"), { target: { value: "50000" } });
    fireEvent.click(screen.getByRole("button", { name: "Apply salary" }));
    expect(nav.get()).toBe("q=dbt&salaryMin=50000");
    await act(async () => vi.advanceTimersByTimeAsync(1000));
    expect(nav.replace).not.toHaveBeenCalled();
  });
});

describe("SearchApp with an account", () => {
  it("shows no save controls when accounts are off", async () => {
    render(<SearchApp />);
    reply(0, body([hit("fx-0001-a", "Data Analyst")]));
    await flush();
    expect(screen.queryByRole("button", { name: /^Save/ })).toBeNull();
    expect(screen.queryByLabelText("Name for this search")).toBeNull();
  });

  it("shows a Save button on each result when signed in", async () => {
    const account = fakeAccount();
    render(withAccount(account, <SearchApp />));
    reply(0, body([hit("fx-0001-a", "Data Analyst"), hit("fx-0002-b", "Data Engineer")]));
    await flush();
    expect(screen.getAllByRole("button", { name: /^Save (Data Analyst|Data Engineer)$/ })).toHaveLength(2);
    fireEvent.click(screen.getByRole("button", { name: "Save Data Engineer" }));
    await flush();
    expect(account.savePosting).toHaveBeenCalledWith({ id: "fx-0002-b", title: "Data Engineer", company: "Example Co" });
  });

  it("saves the current address bar search under a name", async () => {
    nav.set("/?q=dbt&remote=remote&page=2");
    const account = fakeAccount();
    render(withAccount(account, <SearchApp />));
    reply(0, body([hit("fx-0001-a", "Data Analyst")]));
    await flush();
    fireEvent.change(screen.getByLabelText("Name for this search"), { target: { value: "Remote dbt" } });
    fireEvent.click(screen.getByRole("button", { name: "Save this search" }));
    await flush();
    expect(account.saveSearch).toHaveBeenCalledWith("Remote dbt", "q=dbt&remote=remote&page=2");
  });
});

describe("SearchApp with its own fetch function", () => {
  it("asks the given function instead of the network and shows plain titles", async () => {
    const calls: string[] = [];
    const own = async (url: string) => {
      calls.push(url);
      return new Response(JSON.stringify(body([hit("gen-000001", "Data Analyst")])));
    };
    render(<SearchApp fetchFn={own} plainTitles />);
    await flush();
    expect(calls).toEqual(["/api/search?pageSize=10"]);
    expect(pending).toHaveLength(0);
    expect(screen.getByRole("heading", { name: "Data Analyst", level: 2 })).toBeTruthy();
    expect(screen.queryAllByRole("link")).toHaveLength(0);
  });

  it("uses the history API and no router push when history navigation is on", async () => {
    const push = vi.spyOn(window.history, "pushState");
    const replace = vi.spyOn(window.history, "replaceState");
    nav.set("/?q=data&page=2");
    render(<SearchApp historyNav />);
    reply(0, body([hit("fx-0001-a", "Data Analyst")], 25));
    await flush();
    fireEvent.click(screen.getByRole("button", { name: "Remote (2)" }));
    expect(push).toHaveBeenLastCalledWith(null, "", "?q=data&remote=remote");
    fireEvent.click(screen.getByRole("link", { name: "Previous" }));
    expect(push).toHaveBeenLastCalledWith(null, "", "?q=data");
    expect(screen.getByRole("link", { name: "Previous" }).getAttribute("href")).toBe("?q=data");
    expect(nav.push).not.toHaveBeenCalled();
    expect(nav.replace).not.toHaveBeenCalled();
    expect(replace).not.toHaveBeenCalled();
    push.mockRestore();
    replace.mockRestore();
  });

  it("replaces the history entry after typing when history navigation is on", async () => {
    const push = vi.spyOn(window.history, "pushState");
    const replace = vi.spyOn(window.history, "replaceState");
    render(<SearchApp historyNav />);
    reply(0, body([hit("fx-0001-a", "Data Analyst")]));
    await flush();
    fireEvent.change(screen.getByRole("textbox", { name: "Search postings" }), { target: { value: "dbt" } });
    await act(async () => vi.advanceTimersByTimeAsync(250));
    expect(replace).toHaveBeenLastCalledWith(null, "", "?q=dbt");
    expect(push).not.toHaveBeenCalled();
    expect(nav.replace).not.toHaveBeenCalled();
    push.mockRestore();
    replace.mockRestore();
  });

  it("goes back to the page path when Escape empties the search with history navigation on", async () => {
    const push = vi.spyOn(window.history, "pushState");
    nav.set("/?q=data");
    render(<SearchApp historyNav />);
    reply(0, body([hit("fx-0001-a", "Data Analyst")]));
    await flush();
    fireEvent.keyDown(screen.getByRole("textbox", { name: "Search postings" }), { key: "Escape" });
    expect(push).toHaveBeenLastCalledWith(null, "", window.location.pathname);
    expect(nav.push).not.toHaveBeenCalled();
    push.mockRestore();
  });
});

describe("SearchApp sort", () => {
  it("drops the sort from the URL when Relevance is picked again", async () => {
    nav.set("/?q=sql&sort=date");
    render(<SearchApp />);
    reply(0, body([hit("fx-0001-a", "Data Analyst")]));
    await flush();
    fireEvent.change(screen.getByRole("combobox", { name: "Sort" }), { target: { value: "relevance" } });
    expect(nav.push).toHaveBeenLastCalledWith("/?q=sql", { scroll: false });
    expect(nav.get()).toBe("q=sql");
  });
});
