// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { emptyState, type UiState } from "@/lib/ui/state";
import { Filters } from "./Filters";

afterEach(cleanup);

const facets = {
  remote: [{ value: "hybrid", count: 3 }],
  seniority: [{ value: "senior", count: 2 }],
  skills: [
    { value: "dbt", count: 2 },
    { value: "sql", count: 5 },
  ],
};

function show(state: UiState) {
  const change = vi.fn();
  render(<Filters state={state} facets={facets} change={change} />);
  return change;
}

describe("Filters", () => {
  it("shows no counts on any chip when counts is false", () => {
    render(<Filters state={emptyState} facets={facets} change={vi.fn()} counts={false} />);
    for (const name of ["Hybrid", "Senior", "dbt", "sql"]) {
      expect(screen.getByRole("button", { name })).toBeTruthy();
    }
    expect(screen.queryByRole("button", { name: /\(\d+\)/ })).toBeNull();
  });

  it("sets a remote value and unsets it again", () => {
    const change = show(emptyState);
    fireEvent.click(screen.getByRole("button", { name: "Hybrid (3)" }));
    expect(change).toHaveBeenLastCalledWith({ remote: "hybrid" });
    cleanup();
    const again = show({ ...emptyState, remote: "hybrid" });
    fireEvent.click(screen.getByRole("button", { name: "Hybrid (3)" }));
    expect(again).toHaveBeenLastCalledWith({ remote: undefined });
  });

  it("sets and unsets seniority", () => {
    const change = show(emptyState);
    fireEvent.click(screen.getByRole("button", { name: "Senior (2)" }));
    expect(change).toHaveBeenLastCalledWith({ seniority: "senior" });
    cleanup();
    const again = show({ ...emptyState, seniority: "senior" });
    fireEvent.click(screen.getByRole("button", { name: "Senior (2)" }));
    expect(again).toHaveBeenLastCalledWith({ seniority: undefined });
  });

  it("sets and unsets posted within", () => {
    const change = show(emptyState);
    fireEvent.click(screen.getByRole("button", { name: "30 days" }));
    expect(change).toHaveBeenLastCalledWith({ postedWithin: 30 });
    cleanup();
    const again = show({ ...emptyState, postedWithin: 30 });
    fireEvent.click(screen.getByRole("button", { name: "30 days" }));
    expect(again).toHaveBeenLastCalledWith({ postedWithin: undefined });
  });

  it("adds a skill in sorted order and removes one", () => {
    const change = show({ ...emptyState, skills: ["sql"] });
    fireEvent.click(screen.getByRole("button", { name: "dbt (2)" }));
    expect(change).toHaveBeenLastCalledWith({ skills: ["dbt", "sql"] });
    fireEvent.click(screen.getByRole("button", { name: "sql (5)" }));
    expect(change).toHaveBeenLastCalledWith({ skills: [] });
  });

  it("lists a chosen skill that the facets omit with count 0", () => {
    show({ ...emptyState, skills: ["rust"] });
    expect(screen.getByRole("button", { name: "rust (0)" }).getAttribute("aria-pressed")).toBe("true");
  });

  it("clears the salary range with empty boxes", () => {
    const change = show({ ...emptyState, salaryMin: 50000, salaryMax: 90000 });
    fireEvent.change(screen.getByLabelText("Minimum salary (USD)"), { target: { value: "" } });
    fireEvent.change(screen.getByLabelText("Maximum salary (USD)"), { target: { value: "" } });
    fireEvent.click(screen.getByRole("button", { name: "Apply salary" }));
    expect(change).toHaveBeenLastCalledWith({ salaryMin: undefined, salaryMax: undefined });
  });
});
