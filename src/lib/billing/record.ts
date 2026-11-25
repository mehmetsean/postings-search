import { setAlertsEntitlement } from "../accounts/entitlement";
import type { Action } from "./events";

export type Tx = {
  get(ref: unknown): Promise<{ exists: boolean }>;
  set(ref: unknown, data: unknown): unknown;
};

export type Db = {
  doc(path: string): unknown;
  runTransaction<T>(job: (tx: Tx) => Promise<T>): Promise<T>;
};

export const eventPath = (eventId: string) => `billingEvents/${eventId}`;

export async function applyAction(db: Db, action: Extract<Action, { kind: "set" }>, now: Date): Promise<"applied" | "duplicate"> {
  return db.runTransaction(async (tx) => {
    const seen = await tx.get(db.doc(eventPath(action.eventId)));
    if (seen.exists) return "duplicate";
    tx.set(db.doc(eventPath(action.eventId)), { uid: action.uid, type: action.type, created: action.created, processedAt: now });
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
