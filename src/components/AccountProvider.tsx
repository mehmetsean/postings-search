"use client";

import { onAuthStateChanged, createUserWithEmailAndPassword, signInAnonymously, signInWithEmailAndPassword, signOut, type User } from "firebase/auth";
import { useEffect, useMemo, useState } from "react";
import { config } from "@/lib/accounts/config";
import { getServices } from "@/lib/accounts/firebase";
import { authMessage, loadFailed, noAuthAnswer, saveFailed, saveMessage } from "@/lib/accounts/messages";
import { searchesFull, toSavedPosting, toSavedSearch, type SavedPosting, type SavedSearch } from "@/lib/accounts/model";
import * as store from "@/lib/accounts/store";
import { waitMs, withTimeout } from "@/lib/accounts/timeout";
import { AccountContext, offAccount, type Account, type Reply } from "./AccountContext";

async function attempt(job: () => Promise<unknown>, message: (error: unknown) => string): Reply {
  try {
    await withTimeout(job());
    return null;
  } catch (error) {
    return message(error);
  }
}

export function AccountProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<User | null | undefined>(undefined);
  const [authLate, setAuthLate] = useState(false);
  const [postings, setPostings] = useState<SavedPosting[]>([]);
  const [searches, setSearches] = useState<SavedSearch[]>([]);
  const [alerts, setAlerts] = useState<boolean | null>(null);
  const [loaded, setLoaded] = useState({ postings: false, searches: false });
  const [problem, setProblem] = useState("");
  const uid = user?.uid ?? null;

  useEffect(() => {
    if (config === null) return;
    const stop = onAuthStateChanged(getServices().auth, setUser);
    const timer = setTimeout(() => setAuthLate(true), waitMs);
    return () => {
      stop();
      clearTimeout(timer);
    };
  }, []);

  useEffect(() => {
    if (config === null || uid === null) return;
    const { db } = getServices();
    const seen = { postings: false, searches: false, alerts: false };
    const got = (which: "postings" | "searches" | "alerts") => {
      seen[which] = true;
      setLoaded({ postings: seen.postings, searches: seen.searches });
      setProblem("");
    };
    const fail = () => setProblem(loadFailed);
    const stopPostings = store.watchPostings(
      db,
      uid,
      (list) => {
        setPostings(list);
        got("postings");
      },
      fail,
    );
    const stopSearches = store.watchSearches(
      db,
      uid,
      (list) => {
        setSearches(list);
        got("searches");
      },
      fail,
    );
    const stopAlerts = store.watchEntitlement(
      db,
      uid,
      (active) => {
        setAlerts(active);
        got("alerts");
      },
      fail,
    );
    const timer = setTimeout(() => {
      if (!seen.postings || !seen.searches || !seen.alerts) fail();
    }, waitMs);
    return () => {
      stopPostings();
      stopSearches();
      stopAlerts();
      clearTimeout(timer);
      setPostings([]);
      setSearches([]);
      setAlerts(null);
      setLoaded({ postings: false, searches: false });
      setProblem("");
    };
  }, [uid]);

  const value = useMemo<Account>(() => {
    if (config === null) return offAccount;
    const save = (job: () => Promise<unknown>) => attempt(job, saveMessage);
    const failed = user === undefined && authLate;
    return {
      status: user === undefined ? (failed ? "failed" : "loading") : user === null ? "out" : "in",
      email: user?.email ?? null,
      postings,
      searches,
      problem: failed ? noAuthAnswer : problem,
      loaded: loaded.postings && loaded.searches,
      alerts,
      getToken: async () => {
        try {
          return (await withTimeout(getServices().auth.currentUser?.getIdToken() ?? Promise.resolve(null))) ?? null;
        } catch {
          return null;
        }
      },
      signIn: (email, password) => attempt(() => signInWithEmailAndPassword(getServices().auth, email, password), authMessage),
      signUp: (email, password) => attempt(() => createUserWithEmailAndPassword(getServices().auth, email, password), authMessage),
      guest: () => attempt(() => signInAnonymously(getServices().auth), authMessage),
      signOut: () => attempt(() => signOut(getServices().auth), authMessage),
      savePosting: async (input) => {
        const made = toSavedPosting(input);
        if (!made.ok) return made.message;
        if (uid === null) return saveFailed;
        return save(() => store.putPosting(getServices().db, uid, made.value));
      },
      removePosting: async (id) => (uid === null ? saveFailed : save(() => store.removePosting(getServices().db, uid, id))),
      saveSearch: async (name, search) => {
        const made = toSavedSearch(name, search, searches.map((item) => item.id));
        if (!made.ok) return made.message;
        if (uid === null) return saveFailed;
        const { name: cleanName, query } = made.value;
        let full = false;
        const failure = await save(async () => {
          full = (await store.putSearch(getServices().db, uid, { name: cleanName, query })) === null;
        });
        return full ? searchesFull : failure;
      },
      removeSearch: async (id) => (uid === null ? saveFailed : save(() => store.removeSearch(getServices().db, uid, id))),
    };
  }, [user, uid, authLate, postings, searches, alerts, loaded, problem]);

  return <AccountContext.Provider value={value}>{children}</AccountContext.Provider>;
}
