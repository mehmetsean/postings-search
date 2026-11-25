// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import { parsePostings, type Posting } from "@/lib/posting";
import { maxResumeChars } from "@/lib/match/resume";
import { MatchPage } from "./MatchPage";

const postings = parsePostings(JSON.parse(readFileSync("data/fixture/postings.json", "utf8")));

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

function setup(load: () => Promise<Posting[]> = async () => postings) {
  const spy = vi.fn(load);
  render(<MatchPage load={spy} />);
  return spy;
}

function type(text: string) {
  fireEvent.change(screen.getByLabelText("Resume text"), { target: { value: text } });
}

describe("MatchPage", () => {
  it("loads the demo file by itself when no loader is given", async () => {
    const seen: string[] = [];
    vi.stubGlobal("fetch", async (url: string) => {
      seen.push(url);
      return new Response(JSON.stringify(postings));
    });
    render(<MatchPage />);
    type("sql");
    fireEvent.click(screen.getByRole("button", { name: "Match" }));
    await waitFor(() => expect(screen.getByRole("status").textContent).toMatch(/match/));
    expect(seen).toEqual(["/demo/postings.json"]);
  });

  it("turns off autocomplete and spell check and caps the box one above the limit", () => {
    setup();
    const box = screen.getByLabelText("Resume text");
    expect(box.getAttribute("autocomplete")).toBe("off");
    expect(box.getAttribute("spellcheck")).toBe("false");
    expect(box.getAttribute("maxlength")).toBe("20001");
  });

  it("shows ranked matches with their reasons as text", async () => {
    setup();
    type("Senior analyst with 8 years of experience. SQL, dbt, Python.");
    fireEvent.click(screen.getByRole("button", { name: "Match" }));
    await waitFor(() => expect(screen.getByRole("status").textContent).toMatch(/^\d+ matches?, highest score first$/));
    const items = screen.getAllByRole("listitem");
    expect(items.length).toBeGreaterThan(0);
    expect(items.length).toBeLessThanOrEqual(10);
    expect(items[0]?.textContent).toMatch(/Score \d+ of 100/);
    expect(items[0]?.textContent).toContain("Matched skills:");
    expect(items[0]?.textContent).toContain("Missing skills:");
    expect(items[0]?.textContent).toMatch(/You list 8 years|The posting lists no years/);
    expect(screen.getByText(/Skills: dbt, python, sql\. Years: 8\. Level: senior\./)).toBeTruthy();
  });

  it("moves focus to the status line when the matches are shown", async () => {
    setup();
    type("sql");
    fireEvent.click(screen.getByRole("button", { name: "Match" }));
    await waitFor(() => expect(document.activeElement).toBe(screen.getByRole("status")));
  });

  it("asks for text when the box is empty or only spaces", () => {
    const load = setup();
    fireEvent.click(screen.getByRole("button", { name: "Match" }));
    expect(screen.getByRole("alert").textContent).toBe("Paste your resume text first.");
    type("   \n ");
    fireEvent.click(screen.getByRole("button", { name: "Match" }));
    expect(screen.getByRole("alert").textContent).toBe("Paste your resume text first.");
    expect(load).not.toHaveBeenCalled();
  });

  it("shows an empty state when no known skill is found", async () => {
    setup();
    type("I like cooking and long walks");
    fireEvent.click(screen.getByRole("button", { name: "Match" }));
    await waitFor(() => expect(screen.getByRole("status").textContent).toBe("No matches"));
    expect(screen.getByText(/No known skills found in the text\. The matcher knows these skills: .*sql/)).toBeTruthy();
    expect(screen.queryAllByRole("listitem")).toHaveLength(0);
  });

  it("refuses text over the limit and accepts text at the limit", async () => {
    const load = setup();
    type("sql ".padEnd(maxResumeChars + 1, "x"));
    fireEvent.click(screen.getByRole("button", { name: "Match" }));
    expect(screen.getByRole("alert").textContent).toBe("The resume text is too long: 20,000 characters at most, and this one has 20,001.");
    expect(load).not.toHaveBeenCalled();
    type("sql ".padEnd(maxResumeChars, "x"));
    fireEvent.click(screen.getByRole("button", { name: "Match" }));
    await waitFor(() => expect(load).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(screen.getByRole("status").textContent).toMatch(/match/));
  });

  it("shows an error when the postings cannot be loaded, and loads again on the next try", async () => {
    let calls = 0;
    const load = setup(async () => {
      calls += 1;
      if (calls === 1) throw new Error("down");
      return postings;
    });
    type("sql");
    fireEvent.click(screen.getByRole("button", { name: "Match" }));
    await waitFor(() => expect(screen.getByRole("alert").textContent).toBe("Postings could not be loaded. Try again."));
    fireEvent.click(screen.getByRole("button", { name: "Match" }));
    await waitFor(() => expect(screen.getByRole("status").textContent).toMatch(/match/));
    expect(screen.queryByRole("alert")).toBeNull();
    expect(load).toHaveBeenCalledTimes(2);
  });

  it("loads the postings once for several matches", async () => {
    const load = setup();
    type("sql");
    fireEvent.click(screen.getByRole("button", { name: "Match" }));
    await waitFor(() => expect(screen.getByRole("status").textContent).toMatch(/match/));
    type("python");
    fireEvent.click(screen.getByRole("button", { name: "Match" }));
    await waitFor(() => expect(screen.getByText(/Skills: python\./)).toBeTruthy());
    expect(load).toHaveBeenCalledTimes(1);
  });

  it("shows the no overlap message when no posting lists the skill", async () => {
    setup(async () => [{ ...(postings[0] as Posting), skills: ["kafka"] }]);
    type("sql");
    fireEvent.click(screen.getByRole("button", { name: "Match" }));
    await waitFor(() => expect(screen.getByText("No posting shares a skill with your resume.")).toBeTruthy());
  });

  it("renders posting text as text, never as markup", async () => {
    const evil = { ...(postings[0] as Posting), title: "<img src=x> Zebra", skills: ["sql"] };
    setup(async () => [evil]);
    type("sql");
    fireEvent.click(screen.getByRole("button", { name: "Match" }));
    await waitFor(() => expect(screen.getByText("<img src=x> Zebra")).toBeTruthy());
    expect(document.querySelector("img")).toBeNull();
  });

  it("uses singular wording for one match", async () => {
    setup(async () => [{ ...(postings[0] as Posting), skills: ["sql"] }]);
    type("sql");
    fireEvent.click(screen.getByRole("button", { name: "Match" }));
    await waitFor(() => expect(screen.getByRole("status").textContent).toBe("1 match, highest score first"));
  });
});
