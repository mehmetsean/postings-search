import { setAlertsEntitlement, uidPattern } from "../accounts/entitlement";
import type { Action } from "./events";

export type Tx = {
  get(ref: unknown): Promise<{ exists: boolean; data(): unknown }>;
  set(ref: unknown, data: unknown): unknown;
};

export type Db = {
  doc(path: string): unknown;
  runTransaction<T>(job: (tx: Tx) => Promise<T>): Promise<T>;
};

export const eventPath = (eventId: string) => `billingEvents/${eventId}`;
export const statePath = (uid: string) => `billingState/${uid}`;

export type Result = "applied" | "duplicate" | "stale";

function lastCreated(data: unknown): number {
  const value = typeof data === "object" && data !== null && "lastCreated" in data ? data.lastCreated : null;
  return typeof value === "number" ? value : -1;
}

export async function applyAction(db: Db, action: Extract<Action, { kind: "set" }>, now: Date): Promise<Result> {
  if (!uidPattern.test(action.uid)) throw new Error("Invalid uid");
  return db.runTransaction(async (tx) => {
    const seen = await tx.get(db.doc(eventPath(action.eventId)));
    if (seen.exists) return "duplicate";
    const state = await tx.get(db.doc(statePath(action.uid)));
    tx.set(db.doc(eventPath(action.eventId)), { uid: action.uid, type: action.type, created: action.created, processedAt: now });
    if (action.created < lastCreated(state.data())) return "stale";
    tx.set(db.doc(statePath(action.uid)), { lastCreated: action.created });
    const writer = {
      doc: (path: string) => ({
        set: async (data: unknown) => {
          tx.set(db.doc(path), data);
        },
      }),
    };
    await setAlertsEntitlement(writer, action.uid, action.active, now);
    return "applied";
  });
}
