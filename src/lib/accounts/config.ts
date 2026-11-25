export type Config = { host: string; authPort: number; firestorePort: number };

type Raw = { use: string | undefined; auth: string | undefined; firestore: string | undefined };

function port(raw: string | undefined, fallback: number): number {
  const value = Number(raw);
  return raw !== undefined && Number.isInteger(value) && value >= 1 && value <= 65535 ? value : fallback;
}

export function readConfig(raw: Raw): Config | null {
  if (raw.use === undefined || raw.use === "") return null;
  return { host: "127.0.0.1", authPort: port(raw.auth, 9099), firestorePort: port(raw.firestore, 8080) };
}

export const config = readConfig({
  use: process.env.NEXT_PUBLIC_USE_EMULATORS,
  auth: process.env.NEXT_PUBLIC_AUTH_EMULATOR_PORT,
  firestore: process.env.NEXT_PUBLIC_FIRESTORE_EMULATOR_PORT,
});
