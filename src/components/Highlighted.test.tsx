// @vitest-environment jsdom
import { cleanup, render } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { Highlighted } from "./Highlighted";

afterEach(cleanup);

describe("Highlighted", () => {
  it("wraps only marked segments in mark elements", () => {
    const { container } = render(
      <Highlighted
        segments={[
          { text: "Senior ", mark: false },
          { text: "Data", mark: true },
          { text: " Engineer", mark: false },
        ]}
      />,
    );
    const marks = container.querySelectorAll("mark");
    expect(marks).toHaveLength(1);
    expect(marks[0]?.textContent).toBe("Data");
    expect(container.textContent).toBe("Senior Data Engineer");
  });

  it("renders markup in a segment as text, never as elements", () => {
    const text = '<img src=x onerror="alert(1)"><script>alert(2)</script>';
    const { container } = render(<Highlighted segments={[{ text, mark: true }]} />);
    expect(container.querySelector("img")).toBeNull();
    expect(container.querySelector("script")).toBeNull();
    expect(container.querySelector("mark")?.textContent).toBe(text);
  });

  it("renders nothing for no segments", () => {
    const { container } = render(<Highlighted segments={[]} />);
    expect(container.innerHTML).toBe("");
  });
});
