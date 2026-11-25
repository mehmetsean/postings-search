import { entitlementPath, type Entitlement } from "./model";

export type DocWriter = { doc(path: string): { set(data: Entitlement): Promise<unknown> } };

export const uidPattern = /^[A-Za-z0-9]{1,128}$/;

export async function setAlertsEntitlement(db: DocWriter, uid: string, active: boolean, now: Date): Promise<void> {
  if (!uidPattern.test(uid)) throw new Error("Invalid uid");
  await db.doc(entitlementPath(uid)).set({ active, updatedAt: now });
}
