import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { waitMs, withTimeout } from "./timeout";

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

describe("withTimeout", () => {
  it("returns the value of a job that is quick enough", async () => {
    await expect(withTimeout(Promise.resolve(5))).resolves.toBe(5);
    expect(vi.getTimerCount()).toBe(0);
  });

  it("passes on the error of a job that fails", async () => {
    await expect(withTimeout(Promise.reject(new Error("boom")))).rejects.toThrow("boom");
    expect(vi.getTimerCount()).toBe(0);
  });

  it("fails after 10 seconds with no answer, and not before", async () => {
    const job = withTimeout(new Promise(() => {}));
    const seen = vi.fn();
    job.catch(seen);
    await vi.advanceTimersByTimeAsync(waitMs - 1);
    expect(seen).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1);
    expect(seen).toHaveBeenCalledTimes(1);
    await expect(job).rejects.toThrow("timeout");
  });

  it("uses the given limit", async () => {
    const job = withTimeout(new Promise(() => {}), 50);
    job.catch(() => {});
    await vi.advanceTimersByTimeAsync(50);
    await expect(job).rejects.toThrow("timeout");
  });
});
