import path from "node:path";

export const projectId = "demo-postings-search";

const profiles = {
  start: { prefix: "EMU", auth: 9099, firestore: 8080, hub: 4400, logging: 4500, socket: 9150 },
  rules: { prefix: "RULES", auth: 9199, firestore: 8180, hub: 4410, logging: 4510, socket: 9160 },
  e2e: { prefix: "E2E", auth: 9299, firestore: 8280, hub: 4420, logging: 4520, socket: 9170 },
};

function port(env, prefix, name, fallback) {
  const raw = env[`${prefix}_${name.toUpperCase()}_PORT`];
  if (raw === undefined || raw === "") return fallback;
  const value = Number(raw);
  if (!Number.isInteger(value) || value < 1 || value > 65535) {
    throw new Error(`${prefix}_${name.toUpperCase()}_PORT must be a port number, got ${raw}`);
  }
  return value;
}

export function profilePorts(name, env) {
  const profile = profiles[name];
  if (profile === undefined) throw new Error(`Unknown profile ${name}`);
  const ports = {
    auth: port(env, profile.prefix, "auth", profile.auth),
    firestore: port(env, profile.prefix, "firestore", profile.firestore),
    hub: port(env, profile.prefix, "hub", profile.hub),
    logging: port(env, profile.prefix, "logging", profile.logging),
    socket: port(env, profile.prefix, "socket", profile.socket),
  };
  if (new Set(Object.values(ports)).size !== 5) throw new Error(`Ports for ${name} must all differ`);
  return ports;
}

export function buildConfig(ports, root) {
  const host = "127.0.0.1";
  return {
    firestore: { rules: path.join(root, "firestore.rules") },
    emulators: {
      auth: { host, port: ports.auth },
      firestore: { host, port: ports.firestore, websocketPort: ports.socket },
      hub: { host, port: ports.hub },
      logging: { host, port: ports.logging },
      ui: { enabled: false },
      singleProjectMode: true,
    },
  };
}
