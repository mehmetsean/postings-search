import { z } from "zod";
import { uidPattern } from "../accounts/entitlement";

export type Action =
  | { kind: "set"; eventId: string; type: string; created: number; uid: string; active: boolean }
  | { kind: "ignore"; reason: string }
  | { kind: "invalid" };

const envelope = z.object({
  id: z.string().regex(/^evt_[A-Za-z0-9_]{1,64}$/),
  type: z.string().min(1).max(100),
  created: z.number().int().nonnegative(),
  livemode: z.boolean(),
  data: z.object({ object: z.record(z.string(), z.unknown()) }),
});

const session = z.object({
  mode: z.string(),
  payment_status: z.string(),
  client_reference_id: z.string().nullable(),
});

const subscription = z.object({ metadata: z.record(z.string(), z.unknown()) });

export function mapEvent(raw: unknown): Action {
  const head = envelope.safeParse(raw);
  if (!head.success) return { kind: "invalid" };
  const { id, type, created, livemode, data } = head.data;
  if (livemode) return { kind: "ignore", reason: "livemode" };
  const base = { kind: "set", eventId: id, type, created } as const;
  if (type === "checkout.session.completed") {
    const found = session.safeParse(data.object);
    if (!found.success) return { kind: "invalid" };
    const { mode, payment_status, client_reference_id } = found.data;
    if (mode !== "subscription") return { kind: "ignore", reason: "mode" };
    if (payment_status !== "paid" && payment_status !== "no_payment_required") return { kind: "ignore", reason: "unpaid" };
    if (client_reference_id === null || !uidPattern.test(client_reference_id)) return { kind: "ignore", reason: "no uid" };
    return { ...base, uid: client_reference_id, active: true };
  }
  if (type === "customer.subscription.deleted") {
    const found = subscription.safeParse(data.object);
    if (!found.success) return { kind: "invalid" };
    const uid = found.data.metadata.uid;
    if (typeof uid !== "string" || !uidPattern.test(uid)) return { kind: "ignore", reason: "no uid" };
    return { ...base, uid, active: false };
  }
  return { kind: "ignore", reason: "type" };
}
