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
