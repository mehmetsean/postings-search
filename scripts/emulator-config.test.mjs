import { describe, expect, it } from "vitest";
import { buildConfig, profilePorts } from "./emulator-config.mjs";

describe("profilePorts", () => {
  it("uses the default ports of each profile", () => {
    expect(profilePorts("start", {})).toEqual({ auth: 9099, firestore: 8080, hub: 4400, logging: 4500, socket: 9150 });
    expect(profilePorts("rules", {}).auth).toBe(9199);
    expect(profilePorts("e2e", {}).firestore).toBe(8280);
  });

  it("keeps the three profiles on different ports", () => {
    const all = ["start", "rules", "e2e"].flatMap((name) => Object.values(profilePorts(name, {})));
    expect(new Set(all).size).toBe(all.length);
  });

  it("reads the ports from the environment", () => {
    const ports = profilePorts("rules", { RULES_AUTH_PORT: "19099", RULES_FIRESTORE_PORT: "18080" });
    expect(ports.auth).toBe(19099);
    expect(ports.firestore).toBe(18080);
    expect(ports.hub).toBe(4410);
  });

  it("treats an empty value as unset", () => {
    expect(profilePorts("e2e", { E2E_AUTH_PORT: "" }).auth).toBe(9299);
  });

  it("rejects values that are not ports", () => {
    for (const bad of ["abc", "0", "70000", "1.5", "-1"]) {
      expect(() => profilePorts("start", { EMU_AUTH_PORT: bad })).toThrow(`EMU_AUTH_PORT must be a port number, got ${bad}`);
    }
  });

  it("rejects two services on one port", () => {
    expect(() => profilePorts("start", { EMU_AUTH_PORT: "8080" })).toThrow("Ports for start must all differ");
  });

  it("rejects an unknown profile", () => {
    expect(() => profilePorts("prod", {})).toThrow("Unknown profile prod");
  });
});

describe("buildConfig", () => {
  it("binds to loopback with the UI off and an absolute rules path", () => {
    const config = buildConfig(profilePorts("start", {}), "/repo");
    expect(config.firestore.rules).toBe("/repo/firestore.rules");
    expect(config.emulators.ui).toEqual({ enabled: false });
    expect(config.emulators.auth).toEqual({ host: "127.0.0.1", port: 9099 });
    expect(config.emulators.firestore).toEqual({ host: "127.0.0.1", port: 8080, websocketPort: 9150 });
  });
});
