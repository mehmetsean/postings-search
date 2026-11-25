import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { mapEvent } from "./events";
import { buildEvent, loadSample } from "./samples";

const uid = "abc123DEF456abc123DEF456abcd";

describe("mapEvent", () => {
  it("turns a completed checkout into an on switch for the client reference id", () => {
    expect(mapEvent(buildEvent("checkout.session.completed", uid, "evt_t1", 1790000000))).toEqual({
      kind: "set",
      eventId: "evt_t1",
      type: "checkout.session.completed",
      created: 1790000000,
      uid,
      active: true,
    });
  });

  it("turns a deleted subscription into an off switch for the metadata uid", () => {
    expect(mapEvent(buildEvent("customer.subscription.deleted", uid, "evt_t2", 1790000100))).toEqual({
      kind: "set",
      eventId: "evt_t2",
      type: "customer.subscription.deleted",
      created: 1790000100,
      uid,
      active: false,
    });
  });

  it("ignores other event types", () => {
    expect(mapEvent(buildEvent("invoice.paid", uid, "evt_t3"))).toEqual({ kind: "ignore", reason: "type" });
  });

  it("ignores a live mode event", () => {
    const event = { ...buildEvent("checkout.session.completed", uid, "evt_t4"), livemode: true };
    expect(mapEvent(event)).toEqual({ kind: "ignore", reason: "livemode" });
  });

  it("ignores a checkout that is not a subscription or is unpaid", () => {
    const base = buildEvent("checkout.session.completed", uid, "evt_t5") as { data: { object: Record<string, unknown> } };
    const change = (patch: Record<string, unknown>) => ({ ...base, data: { object: { ...base.data.object, ...patch } } });
    expect(mapEvent(change({ mode: "payment" }))).toEqual({ kind: "ignore", reason: "mode" });
    expect(mapEvent(change({ payment_status: "unpaid" }))).toEqual({ kind: "ignore", reason: "unpaid" });
    expect(mapEvent(change({ payment_status: "no_payment_required" }))).toMatchObject({ kind: "set", active: true });
  });

  it("ignores a missing or unsafe uid", () => {
    const base = buildEvent("checkout.session.completed", uid, "evt_t6") as { data: { object: Record<string, unknown> } };
    for (const bad of [null, "", "a/b", "../x", "x".repeat(129)]) {
      const event = { ...base, data: { object: { ...base.data.object, client_reference_id: bad } } };
      expect(mapEvent(event)).toEqual({ kind: "ignore", reason: "no uid" });
    }
    const deleted = buildEvent("customer.subscription.deleted", uid, "evt_t7") as { data: { object: Record<string, unknown> } };
    for (const metadata of [{}, { uid: 5 }, { uid: "a b" }]) {
      expect(mapEvent({ ...deleted, data: { object: { ...deleted.data.object, metadata } } })).toEqual({ kind: "ignore", reason: "no uid" });
    }
  });

  it("calls a wrong shape invalid, at each level", () => {
    const good = buildEvent("checkout.session.completed", uid, "evt_t8") as Record<string, unknown>;
    expect(mapEvent(null)).toEqual({ kind: "invalid" });
    expect(mapEvent([])).toEqual({ kind: "invalid" });
    expect(mapEvent({ ...good, id: "x1" })).toEqual({ kind: "invalid" });
    expect(mapEvent({ ...good, id: "evt_" + "a".repeat(65) })).toEqual({ kind: "invalid" });
    expect(mapEvent({ ...good, created: 1.5 })).toEqual({ kind: "invalid" });
    expect(mapEvent({ ...good, livemode: "no" })).toEqual({ kind: "invalid" });
    expect(mapEvent({ ...good, data: {} })).toEqual({ kind: "invalid" });
    expect(mapEvent({ ...good, data: { object: { mode: "subscription" } } })).toEqual({ kind: "invalid" });
    const deleted = buildEvent("customer.subscription.deleted", uid, "evt_t9") as Record<string, unknown>;
    expect(mapEvent({ ...deleted, data: { object: { id: "sub_1" } } })).toEqual({ kind: "invalid" });
  });

  it("maps the sample files with their own ids", () => {
    expect(mapEvent(loadSample("checkout.session.completed"))).toMatchObject({ kind: "set", eventId: "evt_local_completed_1", active: true });
    expect(mapEvent(loadSample("customer.subscription.deleted"))).toMatchObject({ kind: "set", eventId: "evt_local_deleted_1", active: false });
    expect(mapEvent(loadSample("invoice.paid"))).toEqual({ kind: "ignore", reason: "type" });
  });

  it("never throws and never sets for an arbitrary JSON value", () => {
    fc.assert(
      fc.property(fc.jsonValue(), (value) => {
        expect(mapEvent(value).kind).not.toBe("set");
      }),
    );
  });

  it("sets only for a safe uid, for any string", () => {
    fc.assert(
      fc.property(fc.string({ unit: "binary" }), (text) => {
        const base = buildEvent("checkout.session.completed", uid, "evt_p1") as { data: { object: Record<string, unknown> } };
        const action = mapEvent({ ...base, data: { object: { ...base.data.object, client_reference_id: text } } });
        expect(action.kind === "set").toBe(/^[A-Za-z0-9]{1,128}$/.test(text));
      }),
    );
  });
});
