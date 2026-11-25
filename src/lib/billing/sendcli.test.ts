import { createServer } from "node:http";
import { describe, expect, it } from "vitest";
import { buildEvent, sendEvent } from "./samples";
import { describeAnswer, describeFailure, webhookUrl } from "./sendcli";

describe("webhookUrl", () => {
  it("builds the webhook address for a local app", () => {
    expect(webhookUrl("http://127.0.0.1:3000")).toEqual({ url: "http://127.0.0.1:3000/api/stripe/webhook" });
    expect(webhookUrl("http://localhost:4000/")).toEqual({ url: "http://localhost:4000/api/stripe/webhook" });
  });

  it("gives one plain line and code 1 for an address that does not parse", () => {
    expect(webhookUrl("not a url")).toEqual({ code: 1, line: "APP_URL is not a valid address" });
    expect(webhookUrl("")).toEqual({ code: 1, line: "APP_URL is not a valid address" });
  });

  it("refuses an address that is not local with code 2", () => {
    expect(webhookUrl("https://example.com")).toEqual({ code: 2, line: "APP_URL must point to 127.0.0.1 or localhost" });
  });
});

describe("describeAnswer", () => {
  it("exits 0 for applied and duplicate", () => {
    expect(describeAnswer(200, '{"received":true,"result":"applied"}')).toEqual({ code: 0, line: '200 {"received":true,"result":"applied"}' });
    expect(describeAnswer(200, '{"received":true,"result":"duplicate"}').code).toBe(0);
  });

  it("exits 1 and says so for ignored", () => {
    const out = describeAnswer(200, '{"received":true,"result":"ignored"}');
    expect(out.code).toBe(1);
    expect(out.line).toBe('200 {"received":true,"result":"ignored"}\nIgnored: this event type does not change anything');
  });

  it("exits 1 for an error status and for text that is not JSON", () => {
    expect(describeAnswer(400, '{"error":"bad_signature"}')).toEqual({ code: 1, line: '400 {"error":"bad_signature"}' });
    expect(describeAnswer(200, "ok").code).toBe(0);
    expect(describeAnswer(502, "<html>").code).toBe(1);
  });
});

describe("describeFailure", () => {
  it("names a timeout", () => {
    expect(describeFailure(new DOMException("x", "TimeoutError"), "http://127.0.0.1:3000")).toBe("No answer from http://127.0.0.1:3000 in 15 seconds");
  });

  it("says a refused connection in one line, with no stack", async () => {
    const server = createServer();
    await new Promise<void>((done) => server.listen(0, "127.0.0.1", done));
    const address = server.address();
    const port = typeof address === "object" && address !== null ? address.port : 0;
    await new Promise<void>((done) => server.close(() => done()));
    const origin = `http://127.0.0.1:${port}`;
    const error = await sendEvent(`${origin}/api/stripe/webhook`, buildEvent("invoice.paid", "alice1", "evt_x"), "whsec_local").catch((e: unknown) => e);
    const line = describeFailure(error, origin);
    expect(line).toBe(`Could not reach ${origin} (ECONNREFUSED). Is the app running?`);
    expect(line).not.toContain("\n");
  });

  it("leaves out an odd cause code", () => {
    expect(describeFailure({ cause: { code: "bad\ncode" } }, "http://localhost:1")).toBe("Could not reach http://localhost:1. Is the app running?");
    expect(describeFailure(null, "http://localhost:1")).toBe("Could not reach http://localhost:1. Is the app running?");
  });
});
