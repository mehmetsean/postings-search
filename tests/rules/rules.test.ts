import { readFileSync } from "node:fs";
import { assertFails, assertSucceeds, initializeTestEnvironment, type RulesTestEnvironment } from "@firebase/rules-unit-testing";
import firebase from "firebase/compat/app";
import { getApps, initializeApp } from "firebase-admin/app";
import { getFirestore } from "firebase-admin/firestore";
import { setAlertsEntitlement } from "../../src/lib/accounts/entitlement";
import { toSavedPosting, toSavedSearch } from "../../src/lib/accounts/model";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

const emulator = process.env.FIRESTORE_EMULATOR_HOST;
const project = "demo-postings-search";

if (emulator === undefined) {
  console.warn("Rules tests skipped: FIRESTORE_EMULATOR_HOST is not set. Run npm run test:rules.");
}

const stamp = () => firebase.firestore.FieldValue.serverTimestamp();
const posting = (id: string) => ({ postingId: id, title: "BI Developer", company: "Northwind Synthetic", savedAt: stamp() });
const search = (query = "q=dbt") => ({ name: "dbt jobs", query, savedAt: stamp() });
const id = "fx-0009-bi-dev";

describe.skipIf(emulator === undefined)("firestore rules", () => {
  let env: RulesTestEnvironment;

  beforeAll(async () => {
    const [host = "127.0.0.1", port = "8080"] = (emulator ?? "").split(":");
    env = await initializeTestEnvironment({
      projectId: project,
      firestore: { rules: readFileSync("firestore.rules", "utf8"), host, port: Number(port) },
    });
  });

  beforeEach(async () => {
    await env.clearFirestore();
  });

  afterAll(async () => {
    await env.cleanup();
  });

  const alice = () => env.authenticatedContext("alice").firestore();
  const bob = () => env.authenticatedContext("bob").firestore();
  const anon = () => env.unauthenticatedContext().firestore();

  async function seed(path: string, data: Record<string, unknown>) {
    await env.withSecurityRulesDisabled(async (context) => {
      await context.firestore().doc(path).set(data);
    });
  }

  describe("documents built by the model", () => {
    it("pass the rules", async () => {
      const built = toSavedPosting({ id, title: " BI Developer ", company: "Northwind" });
      const made = toSavedSearch("dbt", "q=DBT&page=4&skills=SQL,dbt", ["s1"]);
      if (!built.ok || !made.ok) throw new Error("model rejected valid input");
      await assertSucceeds(alice().doc(`users/alice/savedPostings/${id}`).set({ ...built.value, savedAt: stamp() }));
      await assertSucceeds(alice().doc(`users/alice/savedSearches/${made.value.id}`).set({ name: made.value.name, query: made.value.query, savedAt: stamp() }));
      expect(made.value.id).toBe("s2");
    });
  });

  describe("saved postings", () => {
    const path = `users/alice/savedPostings/${id}`;

    it("lets the owner create, read, update and delete", async () => {
      await assertSucceeds(alice().doc(path).set(posting(id)));
      const snap = await assertSucceeds(alice().doc(path).get());
      expect(snap.data()?.title).toBe("BI Developer");
      await assertSucceeds(alice().doc(path).set({ ...posting(id), title: "BI Developer II" }));
      await assertSucceeds(alice().collection("users/alice/savedPostings").orderBy("savedAt", "desc").get());
      await assertSucceeds(alice().doc(path).delete());
      expect((await alice().doc(path).get()).exists).toBe(false);
    });

    it("denies another user", async () => {
      await seed(path, { postingId: id, title: "t", company: "c", savedAt: new Date() });
      await assertFails(bob().doc(path).get());
      await assertFails(bob().collection("users/alice/savedPostings").get());
      await assertFails(bob().doc(path).set(posting(id)));
      await assertFails(bob().doc(path).delete());
    });

    it("denies a signed-out visitor", async () => {
      await seed(path, { postingId: id, title: "t", company: "c", savedAt: new Date() });
      await assertFails(anon().doc(path).get());
      await assertFails(anon().doc(path).set(posting(id)));
      await assertFails(anon().doc(path).delete());
    });

    it("rejects an extra key", async () => {
      await assertFails(alice().doc(path).set({ ...posting(id), admin: true }));
    });

    it("rejects a missing key", async () => {
      for (const key of ["postingId", "title", "company", "savedAt"]) {
        const data: Record<string, unknown> = { ...posting(id) };
        delete data[key];
        await assertFails(alice().doc(path).set(data));
      }
    });

    it("rejects wrong types", async () => {
      await assertFails(alice().doc(path).set({ ...posting(id), title: 5 }));
      await assertFails(alice().doc(path).set({ ...posting(id), company: ["x"] }));
      await assertFails(alice().doc(path).set({ ...posting(id), postingId: 7 }));
    });

    it("rejects empty and oversize text", async () => {
      await assertFails(alice().doc(path).set({ ...posting(id), title: "" }));
      await assertFails(alice().doc(path).set({ ...posting(id), title: "x".repeat(201) }));
      await assertFails(alice().doc(path).set({ ...posting(id), company: "" }));
      await assertFails(alice().doc(path).set({ ...posting(id), company: "x".repeat(121) }));
      await assertSucceeds(alice().doc(path).set({ ...posting(id), title: "x".repeat(200), company: "y".repeat(120) }));
    });

    it("counts the longest posting texts that the posting schema allows", async () => {
      await assertSucceeds(alice().doc(path).set({ ...posting(id), title: "\u00e9".repeat(200), company: "\u00e9".repeat(120) }));
      await assertSucceeds(alice().doc(path).set({ ...posting(id), title: "\u{1F600}".repeat(100), company: "\u20ac".repeat(120) }));
    });

    it("rejects a postingId that differs from the document id", async () => {
      await assertFails(alice().doc(path).set(posting("fx-0001-other")));
    });

    it("rejects a document id that is not a posting id", async () => {
      for (const bad of ["short", "UPPERCASE-ID-1", "has space in id", "x".repeat(65)]) {
        await assertFails(alice().doc(`users/alice/savedPostings/${bad}`).set(posting(bad)));
      }
    });

    it("rejects a client-chosen time", async () => {
      await assertFails(alice().doc(path).set({ ...posting(id), savedAt: new Date("2020-01-01T00:00:00Z") }));
    });

    it("rejects an update that adds a key", async () => {
      await assertSucceeds(alice().doc(path).set(posting(id)));
      await assertFails(alice().doc(path).update({ extra: 1 }));
    });
  });

  describe("saved searches", () => {
    const path = "users/alice/savedSearches/s1";

    it("lets the owner create, read, update and delete", async () => {
      await assertSucceeds(alice().doc(path).set(search()));
      const snap = await assertSucceeds(alice().doc(path).get());
      expect(snap.data()?.query).toBe("q=dbt");
      await assertSucceeds(alice().doc(path).set({ ...search("remote=remote"), name: "remote" }));
      await assertSucceeds(alice().doc(path).delete());
    });

    it("lets the owner list the searches in the order the app asks for", async () => {
      await assertSucceeds(alice().doc(path).set(search()));
      await assertSucceeds(alice().doc("users/alice/savedSearches/s2").set(search("q=sql")));
      const snap = await assertSucceeds(alice().collection("users/alice/savedSearches").orderBy("savedAt", "desc").get());
      expect(snap.docs).toHaveLength(2);
      await assertFails(bob().collection("users/alice/savedSearches").orderBy("savedAt", "desc").get());
      await assertFails(anon().collection("users/alice/savedSearches").get());
    });

    it("denies another user and a signed-out visitor", async () => {
      await seed(path, { name: "n", query: "", savedAt: new Date() });
      await assertFails(bob().doc(path).get());
      await assertFails(bob().doc(path).set(search()));
      await assertFails(bob().doc(path).delete());
      await assertFails(anon().doc(path).get());
      await assertFails(anon().doc(path).set(search()));
    });

    it("allows exactly the slots s1 to s20", async () => {
      for (const slot of ["s1", "s9", "s10", "s19", "s20"]) {
        await assertSucceeds(alice().doc(`users/alice/savedSearches/${slot}`).set(search()));
      }
      for (const slot of ["s0", "s21", "s100", "s01", "abc", "S1", "s1x"]) {
        await assertFails(alice().doc(`users/alice/savedSearches/${slot}`).set(search()));
      }
    });

    it("rejects extra and missing keys", async () => {
      await assertFails(alice().doc(path).set({ ...search(), plan: "pro" }));
      for (const key of ["name", "query", "savedAt"]) {
        const data: Record<string, unknown> = { ...search() };
        delete data[key];
        await assertFails(alice().doc(path).set(data));
      }
    });

    it("rejects wrong types and sizes", async () => {
      await assertFails(alice().doc(path).set({ ...search(), name: 1 }));
      await assertFails(alice().doc(path).set({ ...search(), query: 1 }));
      await assertFails(alice().doc(path).set({ ...search(), name: "" }));
      await assertFails(alice().doc(path).set({ ...search(), name: "x".repeat(61) }));
      await assertSucceeds(alice().doc(path).set({ ...search(), name: "x".repeat(60) }));
      await assertFails(alice().doc(path).set(search("q=" + "a".repeat(8000))));
      await assertSucceeds(alice().doc(path).set(search("a".repeat(8000))));
      await assertSucceeds(alice().doc(path).set(search("")));
    });

    it("rejects a client-chosen time", async () => {
      await assertFails(alice().doc(path).set({ ...search(), savedAt: new Date("2020-01-01T00:00:00Z") }));
    });
  });

  describe("entitlement", () => {
    const path = "users/alice/entitlements/alerts";

    it("lets only the Admin SDK write it, and the owner read it", async () => {
      const admin = getApps()[0] ?? initializeApp({ projectId: project });
      await setAlertsEntitlement(getFirestore(admin), "alice", true, new Date());
      const snap = await assertSucceeds(alice().doc(path).get());
      expect(snap.data()?.active).toBe(true);
    });

    it("denies a client create, update and delete, even for the owner", async () => {
      await assertFails(alice().doc(path).set({ active: true }));
      await seed(path, { active: false });
      await assertFails(alice().doc(path).set({ active: true }));
      await assertFails(alice().doc(path).update({ active: true }));
      await assertFails(alice().doc(path).delete());
      expect((await alice().doc(path).get()).data()?.active).toBe(false);
    });

    it("denies reads by another user and a signed-out visitor", async () => {
      await seed(path, { active: true });
      await assertFails(bob().doc(path).get());
      await assertFails(anon().doc(path).get());
    });

    it("denies a write by a user to another user's entitlement", async () => {
      await assertFails(bob().doc(path).set({ active: true }));
    });

    it("has no other document under entitlements", async () => {
      await seed("users/alice/entitlements/other", { active: true });
      await assertFails(alice().doc("users/alice/entitlements/other").get());
      await assertFails(alice().doc("users/alice/entitlements/other").set({ active: true }));
    });
  });

  describe("everything else", () => {
    it("denies other paths for the owner", async () => {
      await assertFails(alice().doc("users/alice").set({ name: "a" }));
      await assertFails(alice().doc("users/alice/notes/n1").set({ text: "a" }));
      await assertFails(alice().doc("other/x").set({ text: "a" }));
      await assertFails(alice().doc("users/alice").get());
      await assertFails(alice().doc("users/alice/notes/n1").get());
    });
  });
});
