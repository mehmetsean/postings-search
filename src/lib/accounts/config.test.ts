import { describe, expect, it } from "vitest";
import { readConfig } from "./config";

describe("readConfig", () => {
  it("is off when NEXT_PUBLIC_USE_EMULATORS is missing or empty", () => {
    expect(readConfig({ use: undefined, auth: "9099", firestore: "8080" })).toBeNull();
    expect(readConfig({ use: "", auth: undefined, firestore: undefined })).toBeNull();
  });

  it("uses the default ports when it is set alone", () => {
    expect(readConfig({ use: "1", auth: undefined, firestore: undefined })).toEqual({ host: "127.0.0.1", authPort: 9099, firestorePort: 8080 });
  });

  it("reads both ports", () => {
    expect(readConfig({ use: "1", auth: "9299", firestore: "8280" })).toEqual({ host: "127.0.0.1", authPort: 9299, firestorePort: 8280 });
  });

  it("falls back to the default for a bad port", () => {
    for (const bad of ["", "abc", "0", "70000", "1.5"]) {
      expect(readConfig({ use: "1", auth: bad, firestore: bad })).toEqual({ host: "127.0.0.1", authPort: 9099, firestorePort: 8080 });
    }
  });
});
