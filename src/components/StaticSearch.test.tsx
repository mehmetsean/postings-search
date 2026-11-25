// @vitest-environment jsdom
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import { StaticSearch } from "./StaticSearch";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn() }),
  useSearchParams: () => new URLSearchParams("q=dbt"),
}));

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("StaticSearch", () => {
  it.each([
    ["text that is not JSON", "not json"],
    ["JSON of the wrong shape", '{"postings": []}'],
    ["an empty list", "[]"],
  ])("shows the unavailable message for %s", async (_name, text) => {
    vi.stubGlobal("fetch", async () => new Response(text));
    render(<StaticSearch />);
    await waitFor(() => expect(screen.getByRole("alert").textContent).toContain("Search is unavailable"));
  });

  it("shows the unavailable message when the file is missing", async () => {
    vi.stubGlobal("fetch", async () => new Response("no", { status: 404 }));
    render(<StaticSearch />);
    await waitFor(() => expect(screen.getByRole("alert").textContent).toContain("Search is unavailable"));
  });

  it("loads the demo file once and shows plain titles from the in-browser search", async () => {
    const text = readFileSync("data/fixture/postings.json", "utf8");
    const calls: string[] = [];
    vi.stubGlobal("fetch", async (url: string) => {
      calls.push(url);
      return new Response(text);
    });
    render(<StaticSearch />);
    await waitFor(() => expect(screen.getByRole("status").textContent).toBe("2 postings found, page 1 of 1"));
    expect(calls).toEqual(["/demo/postings.json"]);
    expect(screen.getAllByRole("heading", { level: 2 }).map((h) => h.textContent)).toEqual(["Senior Data Engineer", "Analytics Engineer"]);
    expect(screen.queryAllByRole("link")).toHaveLength(0);
  });
});
