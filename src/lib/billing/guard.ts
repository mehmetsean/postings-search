export type Env = Record<string, string | undefined>;

const localHosts = ["127.0.0.1", "localhost"];

function checkHost(name: string, value: string | undefined): void {
  const match = /^([^:]+):([1-9][0-9]{0,4})$/.exec(value ?? "");
  if (match === null || !localHosts.includes(String(match[1])) || Number(match[2]) > 65535) {
    throw new Error(`${name} must be 127.0.0.1 or localhost with a port, got ${value ?? "nothing"}`);
  }
}

export function assertLocalAdmin(env: Env, project: string): void {
  checkHost("FIRESTORE_EMULATOR_HOST", env.FIRESTORE_EMULATOR_HOST);
  checkHost("FIREBASE_AUTH_EMULATOR_HOST", env.FIREBASE_AUTH_EMULATOR_HOST);
  if (!project.startsWith("demo-")) throw new Error(`The project id must start with demo-, got ${project}`);
}
