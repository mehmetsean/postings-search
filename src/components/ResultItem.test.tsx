// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import type { Hit } from "@/lib/ui/response";
import { ResultItem } from "./ResultItem";

afterEach(cleanup);

const hit: Hit = {
  id: "fx-0001-ops-analyst",
  title: "Operations Analyst",
  company: "Example Logistics Co",
  location: "Columbus, OH",
  remote: "hybrid",
  seniority: "mid",
  salaryMin: 68000,
  salaryMax: 84000,
  currency: "USD",
  skills: ["sql", "excel"],
  postedDate: "2026-10-02",
  highlights: { title: [], description: [] },
};

function show(value: Hit, from = "") {
  return render(
    <ul>
      <ResultItem hit={value} from={from} />
    </ul>,
  );
}

describe("ResultItem", () => {
  it("shows every field", () => {
    show(hit);
    expect(screen.getByRole("link", { name: "Operations Analyst" }).getAttribute("href")).toBe("/postings/fx-0001-ops-analyst");
    expect(screen.getByText("Example Logistics Co, Columbus, OH")).toBeTruthy();
    expect(screen.getByText("Hybrid")).toBeTruthy();
    expect(screen.getByText("Mid")).toBeTruthy();
    expect(screen.getByText("USD 68,000 to 84,000")).toBeTruthy();
    expect(screen.getByText("Posted 2026-10-02")).toBeTruthy();
    expect(screen.getAllByRole("listitem").map((li) => li.textContent)).toContain("excel");
  });

  it("shows a heading and no link for a plain title", () => {
    render(
      <ul>
        <ResultItem hit={hit} from="" plainTitle />
      </ul>,
    );
    expect(screen.queryByRole("link")).toBeNull();
    expect(screen.getByRole("heading", { name: "Operations Analyst", level: 2 })).toBeTruthy();
  });

  it("says salary not listed for a null salary", () => {
    show({ ...hit, salaryMin: null, salaryMax: null });
    expect(screen.getByText("Salary not listed")).toBeTruthy();
  });

  it("keeps the search in the link", () => {
    show(hit, "q=dbt&page=2");
    expect(screen.getByRole("link").getAttribute("href")).toBe("/postings/fx-0001-ops-analyst?from=q%3Ddbt%26page%3D2");
  });

  it("marks the highlighted title and description pieces", () => {
    const { container } = show({
      ...hit,
      highlights: {
        title: [[{ text: "Operations", mark: true }, { text: " Analyst", mark: false }]],
        description: [[{ text: "weekly ", mark: false }, { text: "reports", mark: true }]],
      },
    });
    const marks = [...container.querySelectorAll("mark")].map((m) => m.textContent);
    expect(marks).toEqual(["Operations", "reports"]);
    expect(screen.getByRole("link").textContent).toBe("Operations Analyst");
  });
});
