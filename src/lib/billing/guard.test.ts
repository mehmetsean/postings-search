import { describe, expect, it } from "vitest";
import { assertLocalAdmin } from "./guard";

const good = { FIRESTORE_EMULATOR_HOST: "127.0.0.1:8080", FIREBASE_AUTH_EMULATOR_HOST: "localhost:9099" };

describe("assertLocalAdmin", () => {
  it("accepts local hosts and a demo project", () => {
    expect(() => assertLocalAdmin(good, "demo-postings-search")).not.toThrow();
  });

  it("refuses a missing or remote Firestore host", () => {
    expect(() => assertLocalAdmin({ ...good, FIRESTORE_EMULATOR_HOST: undefined }, "demo-a")).toThrow("FIRESTORE_EMULATOR_HOST must be 127.0.0.1 or localhost with a port, got nothing");
    for (const host of ["firestore.googleapis.com:443", "10.0.0.5:8080", "127.0.0.1", "127.0.0.1:0", "127.0.0.1:99999", "evil.com:8080", "127.0.0.1.evil.com:8080", ":8080"]) {
      expect(() => assertLocalAdmin({ ...good, FIRESTORE_EMULATOR_HOST: host }, "demo-a")).toThrow(`FIRESTORE_EMULATOR_HOST must be 127.0.0.1 or localhost with a port, got ${host}`);
    }
  });

  it("refuses a missing or remote Auth host", () => {
    expect(() => assertLocalAdmin({ ...good, FIREBASE_AUTH_EMULATOR_HOST: undefined }, "demo-a")).toThrow("FIREBASE_AUTH_EMULATOR_HOST must be");
    expect(() => assertLocalAdmin({ ...good, FIREBASE_AUTH_EMULATOR_HOST: "auth.example.com:9099" }, "demo-a")).toThrow("FIREBASE_AUTH_EMULATOR_HOST must be");
  });

  it("refuses a project that does not start with demo-", () => {
    for (const project of ["postings-search", "", "Demo-a", "xdemo-a"]) {
      expect(() => assertLocalAdmin(good, project)).toThrow(`The project id must start with demo-, got ${project}`);
    }
  });
});
