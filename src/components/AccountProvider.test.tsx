// @vitest-environment jsdom
import { act, cleanup, render } from "@testing-library/react";
import { useEffect } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useAccount, type Account } from "./AccountContext";

const m = vi.hoisted(() => ({
  config: { host: "127.0.0.1", authPort: 1, firestorePort: 2 } as { host: string; authPort: number; firestorePort: number } | null,
  authCb: null as null | ((user: unknown) => void),
  authStop: vi.fn(),
  signIn: vi.fn(),
  signUp: vi.fn(),
  guest: vi.fn(),
  signOut: vi.fn(),
  token: vi.fn(),
  signedIn: true,
  watchers: [] as { kind: string; uid: string; next: (list: unknown) => void; error: () => void; stop: ReturnType<typeof vi.fn> }[],
  putPosting: vi.fn(),
  removePosting: vi.fn(),
  putSearch: vi.fn(),
  removeSearch: vi.fn(),
}));

vi.mock("@/lib/accounts/config", () => ({
  get config() {
    return m.config;
  },
}));
vi.mock("@/lib/accounts/firebase", () => ({ getServices: () => ({ auth: { name: "auth", currentUser: m.signedIn ? { getIdToken: () => m.token() } : null }, db: { name: "db" } }) }));
vi.mock("firebase/auth", () => ({
  onAuthStateChanged: (_auth: unknown, cb: (user: unknown) => void) => {
    m.authCb = cb;
    return m.authStop;
  },
  signInWithEmailAndPassword: (...args: unknown[]) => m.signIn(...args),
  createUserWithEmailAndPassword: (...args: unknown[]) => m.signUp(...args),
  signInAnonymously: (...args: unknown[]) => m.guest(...args),
  signOut: (...args: unknown[]) => m.signOut(...args),
}));
vi.mock("@/lib/accounts/store", () => {
  const watch = (kind: string) => (_db: unknown, uid: string, next: (list: never) => void, error: () => void) => {
    const stop = vi.fn();
    m.watchers.push({ kind, uid, next: next as (list: unknown) => void, error, stop });
    return stop;
  };
  return {
    watchPostings: watch("postings"),
    watchSearches: watch("searches"),
    watchEntitlement: watch("alerts"),
    putPosting: (...args: unknown[]) => m.putPosting(...args),
    removePosting: (...args: unknown[]) => m.removePosting(...args),
    putSearch: (...args: unknown[]) => m.putSearch(...args),
    removeSearch: (...args: unknown[]) => m.removeSearch(...args),
  };
});

import { AccountProvider } from "./AccountProvider";

let account: Account;
function Probe() {
  const current = useAccount();
  useEffect(() => {
    account = current;
  });
  return null;
}

function mount() {
  render(
    <AccountProvider>
      <Probe />
    </AccountProvider>,
  );
}

const ana = { uid: "u1", email: "ana@example.test" };
const posting = { id: "fx-0009-bi-dev", title: "BI Developer", company: "Northwind" };

async function signedIn() {
  mount();
  await act(async () => m.authCb?.(ana));
}

async function snapshots(postings: unknown[] = [], searches: unknown[] = [], alerts = false) {
  await act(async () => {
    m.watchers.find((w) => w.kind === "postings")?.next(postings);
    m.watchers.find((w) => w.kind === "searches")?.next(searches);
    m.watchers.find((w) => w.kind === "alerts")?.next(alerts);
  });
}

beforeEach(() => {
  vi.useFakeTimers();
  m.config = { host: "127.0.0.1", authPort: 1, firestorePort: 2 };
  m.authCb = null;
  m.watchers.length = 0;
  m.signedIn = true;
  for (const fn of [m.signIn, m.signUp, m.guest, m.signOut, m.putPosting, m.removePosting, m.putSearch, m.removeSearch, m.authStop, m.token]) {
    fn.mockReset();
    fn.mockResolvedValue(null);
  }
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe("AccountProvider status", () => {
  it("is off when accounts are not set up, and never touches Firebase", () => {
    m.config = null;
    mount();
    expect(account.status).toBe("off");
    expect(m.authCb).toBeNull();
  });

  it("is loading, then out or in when the first auth answer arrives", async () => {
    mount();
    expect(account.status).toBe("loading");
    await act(async () => m.authCb?.(null));
    expect(account.status).toBe("out");
    await act(async () => m.authCb?.(ana));
    expect(account.status).toBe("in");
    expect(account.email).toBe("ana@example.test");
  });

  it("fails after 10 seconds with no auth answer, and not before, then recovers", async () => {
    mount();
    await act(async () => vi.advanceTimersByTimeAsync(9999));
    expect(account.status).toBe("loading");
    await act(async () => vi.advanceTimersByTimeAsync(1));
    expect(account.status).toBe("failed");
    expect(account.problem).toBe("The account service did not answer. Reload the page to try again.");
    await act(async () => m.authCb?.(null));
    expect(account.status).toBe("out");
    expect(account.problem).toBe("");
  });

  it("does not fail when the auth answer came in time", async () => {
    mount();
    await act(async () => m.authCb?.(null));
    await act(async () => vi.advanceTimersByTimeAsync(20000));
    expect(account.status).toBe("out");
  });

  it("stops listening when it unmounts", () => {
    mount();
    cleanup();
    expect(m.authStop).toHaveBeenCalledTimes(1);
  });
});

describe("AccountProvider snapshots", () => {
  it("is not loaded until both snapshots arrive, then lists the items", async () => {
    await signedIn();
    expect(account.loaded).toBe(false);
    await act(async () => m.watchers[0]?.next([{ postingId: "fx-0009-bi-dev", title: "t", company: "c" }]));
    expect(account.loaded).toBe(false);
    await act(async () => m.watchers[1]?.next([{ id: "s1", name: "n", query: "" }]));
    expect(account.loaded).toBe(true);
    expect(account.postings).toHaveLength(1);
    expect(account.searches).toHaveLength(1);
  });

  it("sets a problem 10 seconds after sign in when no snapshot arrived, and not before", async () => {
    await signedIn();
    await act(async () => vi.advanceTimersByTimeAsync(9999));
    expect(account.problem).toBe("");
    await act(async () => vi.advanceTimersByTimeAsync(1));
    expect(account.problem).toBe("Could not load your saved items");
    expect(account.loaded).toBe(false);
  });

  it("sets no problem when both snapshots came in time", async () => {
    await signedIn();
    await snapshots();
    await act(async () => vi.advanceTimersByTimeAsync(20000));
    expect(account.problem).toBe("");
  });

  it("clears the problem when a later snapshot arrives", async () => {
    await signedIn();
    await act(async () => vi.advanceTimersByTimeAsync(10000));
    expect(account.problem).not.toBe("");
    await snapshots();
    expect(account.problem).toBe("");
    expect(account.loaded).toBe(true);
  });

  it("sets a problem on a listener error and keeps the items", async () => {
    await signedIn();
    await snapshots([{ postingId: "fx-0009-bi-dev", title: "t", company: "c" }]);
    await act(async () => m.watchers[0]?.error());
    expect(account.problem).toBe("Could not load your saved items");
    expect(account.postings).toHaveLength(1);
  });

  it("stops the listeners and empties the lists on sign out", async () => {
    await signedIn();
    await snapshots([{ postingId: "fx-0009-bi-dev", title: "t", company: "c" }]);
    await act(async () => m.authCb?.(null));
    expect(m.watchers[0]?.stop).toHaveBeenCalledTimes(1);
    expect(m.watchers[1]?.stop).toHaveBeenCalledTimes(1);
    expect(m.watchers[2]?.stop).toHaveBeenCalledTimes(1);
    expect(account.postings).toEqual([]);
    expect(account.loaded).toBe(false);
  });

  it("starts the listeners for the signed-in user only", async () => {
    mount();
    await act(async () => m.authCb?.(null));
    expect(m.watchers).toHaveLength(0);
    await act(async () => m.authCb?.(ana));
    expect(m.watchers.map((w) => w.uid)).toEqual(["u1", "u1", "u1"]);
  });
});

describe("AccountProvider sign in", () => {
  it("passes the values to Firebase and returns null", async () => {
    mount();
    expect(await account.signIn("a@example.test", "pw1234")).toBeNull();
    expect(m.signIn).toHaveBeenCalledWith(expect.objectContaining({ name: "auth" }), "a@example.test", "pw1234");
    expect(await account.signUp("b@example.test", "pw5678")).toBeNull();
    expect(m.signUp).toHaveBeenCalledWith(expect.objectContaining({ name: "auth" }), "b@example.test", "pw5678");
    expect(await account.guest()).toBeNull();
    expect(m.guest).toHaveBeenCalledWith(expect.objectContaining({ name: "auth" }));
  });

  it("turns a Firebase error code into a message", async () => {
    mount();
    m.signIn.mockRejectedValue({ code: "auth/invalid-credential" });
    expect(await account.signIn("a@example.test", "bad")).toBe("Email or password is wrong");
  });

  it("gives up after 10 seconds, and a later try that works returns null", async () => {
    mount();
    m.signIn.mockReturnValueOnce(new Promise(() => {}));
    const first = account.signIn("a@example.test", "pw1234");
    await act(async () => vi.advanceTimersByTimeAsync(10000));
    expect(await first).toBe("No answer from the service, try again");
    expect(await account.signIn("a@example.test", "pw1234")).toBeNull();
  });
});

describe("AccountProvider sign out", () => {
  it("signs out, and reports an error or a timeout", async () => {
    await signedIn();
    expect(await account.signOut()).toBeNull();
    m.signOut.mockRejectedValueOnce({ code: "auth/network-request-failed" });
    expect(await account.signOut()).toBe("The sign-in service cannot be reached");
    m.signOut.mockReturnValueOnce(new Promise(() => {}));
    const late = account.signOut();
    await act(async () => vi.advanceTimersByTimeAsync(10000));
    expect(await late).toBe("No answer from the service, try again");
  });

  it("works while a save is pending, and the late failure does not throw", async () => {
    await signedIn();
    let fail: (error: Error) => void = () => {};
    m.putPosting.mockReturnValueOnce(new Promise((_, reject) => (fail = reject)));
    const saving = account.savePosting(posting);
    expect(await account.signOut()).toBeNull();
    await act(async () => m.authCb?.(null));
    expect(account.status).toBe("out");
    fail(new Error("permission-denied"));
    expect(await saving).toBe("Could not save, try again");
  });
});

describe("AccountProvider saving", () => {
  it("saves a posting for the signed-in user with a cleaned value", async () => {
    await signedIn();
    expect(await account.savePosting({ ...posting, title: " BI Developer " })).toBeNull();
    expect(m.putPosting).toHaveBeenCalledWith({ name: "db" }, "u1", { postingId: "fx-0009-bi-dev", title: "BI Developer", company: "Northwind" });
  });

  it("refuses a posting that cannot be saved, without writing", async () => {
    await signedIn();
    expect(await account.savePosting({ ...posting, id: "BAD" })).toBe("This posting cannot be saved");
    expect(m.putPosting).not.toHaveBeenCalled();
  });

  it("refuses every write when signed out", async () => {
    mount();
    await act(async () => m.authCb?.(null));
    expect(await account.savePosting(posting)).toBe("Could not save, try again");
    expect(await account.removePosting("fx-0009-bi-dev")).toBe("Could not save, try again");
    expect(await account.saveSearch("n", "q=a")).toBe("Could not save, try again");
    expect(await account.removeSearch("s1")).toBe("Could not save, try again");
    expect(m.putPosting).not.toHaveBeenCalled();
    expect(m.putSearch).not.toHaveBeenCalled();
  });

  it("says the change may still have been made after a write timeout", async () => {
    await signedIn();
    m.putPosting.mockReturnValueOnce(new Promise(() => {}));
    const saving = account.savePosting(posting);
    await act(async () => vi.advanceTimersByTimeAsync(10000));
    const message = await saving;
    expect(message).toContain("may still have been made");
    expect(m.putPosting).toHaveBeenCalledTimes(1);
    expect(await account.savePosting(posting)).toBeNull();
    expect(m.putPosting.mock.calls[0]?.slice(1)).toEqual(m.putPosting.mock.calls[1]?.slice(1));
  });

  it("removes a posting and a search", async () => {
    await signedIn();
    expect(await account.removePosting("fx-0009-bi-dev")).toBeNull();
    expect(m.removePosting).toHaveBeenCalledWith({ name: "db" }, "u1", "fx-0009-bi-dev");
    expect(await account.removeSearch("s3")).toBeNull();
    expect(m.removeSearch).toHaveBeenCalledWith({ name: "db" }, "u1", "s3");
    m.removeSearch.mockRejectedValueOnce(new Error("x"));
    expect(await account.removeSearch("s3")).toBe("Could not save, try again");
  });
});

describe("AccountProvider saved searches", () => {
  async function withSearches(list: { id: string; name: string; query: string }[]) {
    await signedIn();
    await snapshots([], list);
  }

  it("hands the cleaned name and query to the transaction", async () => {
    await withSearches([{ id: "s1", name: "a", query: "q=a" }]);
    m.putSearch.mockResolvedValue("s2");
    expect(await account.saveSearch(" Remote dbt ", "q=DBT&page=3&remote=remote")).toBeNull();
    expect(m.putSearch.mock.calls[0]?.slice(1)).toEqual(["u1", { name: "Remote dbt", query: "q=dbt&remote=remote" }]);
  });

  it("reports a full list when the transaction finds no free slot", async () => {
    await withSearches([]);
    m.putSearch.mockResolvedValue(null);
    expect(await account.saveSearch("n", "q=a")).toBe("You can save 20 searches. Remove one first.");
  });

  it("refuses a bad name and a 21st search before any write", async () => {
    await withSearches(Array.from({ length: 20 }, (_, i) => ({ id: `s${i + 1}`, name: `n${i}`, query: "" })));
    expect(await account.saveSearch("new", "q=a")).toBe("You can save 20 searches. Remove one first.");
    expect(await account.saveSearch("  ", "q=a")).toBe("Give the search a name");
    expect(m.putSearch).not.toHaveBeenCalled();
  });

  it("shows a message when the transaction fails or hangs", async () => {
    await withSearches([]);
    m.putSearch.mockRejectedValueOnce(new Error("aborted"));
    expect(await account.saveSearch("n", "q=a")).toBe("Could not save, try again");
    m.putSearch.mockReturnValueOnce(new Promise(() => {}));
    const hung = account.saveSearch("n", "q=b");
    await act(async () => vi.advanceTimersByTimeAsync(10000));
    expect(await hung).toContain("may still have been made");
  });
});

describe("AccountProvider alerts", () => {
  it("is null until the entitlement snapshot arrives, then follows it, then resets on sign out", async () => {
    await signedIn();
    expect(account.alerts).toBeNull();
    await snapshots([], [], true);
    expect(account.alerts).toBe(true);
    await act(async () => m.watchers.find((w) => w.kind === "alerts")?.next(false));
    expect(account.alerts).toBe(false);
    await act(async () => m.authCb?.(null));
    expect(account.alerts).toBeNull();
  });

  it("sets a problem when only the entitlement snapshot is missing after 10 seconds", async () => {
    await signedIn();
    await act(async () => {
      m.watchers.find((w) => w.kind === "postings")?.next([]);
      m.watchers.find((w) => w.kind === "searches")?.next([]);
    });
    await act(async () => vi.advanceTimersByTimeAsync(10000));
    expect(account.problem).toBe("Could not load your saved items");
    expect(account.alerts).toBeNull();
  });
});

describe("AccountProvider getToken", () => {
  it("returns the ID token of the signed-in user", async () => {
    await signedIn();
    m.token.mockResolvedValue("tok-1");
    expect(await account.getToken()).toBe("tok-1");
  });

  it("returns null when nobody is signed in, when it fails and when it does not answer", async () => {
    mount();
    m.signedIn = false;
    expect(await account.getToken()).toBeNull();
    m.signedIn = true;
    m.token.mockRejectedValueOnce(new Error("network"));
    expect(await account.getToken()).toBeNull();
    m.token.mockReturnValueOnce(new Promise(() => {}));
    const late = account.getToken();
    await act(async () => vi.advanceTimersByTimeAsync(10000));
    expect(await late).toBeNull();
  });
});
