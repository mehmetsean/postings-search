"use client";

import { onAuthStateChanged, createUserWithEmailAndPassword, signInAnonymously, signInWithEmailAndPassword, signOut, type User } from "firebase/auth";
import { useEffect, useMemo, useState } from "react";
import { config } from "@/lib/accounts/config";
import { getServices } from "@/lib/accounts/firebase";
import { authMessage, loadFailed, saveFailed, saveMessage } from "@/lib/accounts/messages";
import { toSavedPosting, toSavedSearch, type SavedPosting, type SavedSearch } from "@/lib/accounts/model";
import * as store from "@/lib/accounts/store";
import { withTimeout } from "@/lib/accounts/timeout";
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
  const [postings, setPostings] = useState<SavedPosting[]>([]);
  const [searches, setSearches] = useState<SavedSearch[]>([]);
  const [problem, setProblem] = useState("");
  const uid = user?.uid ?? null;

  useEffect(() => {
    if (config === null) return;
    return onAuthStateChanged(getServices().auth, setUser);
  }, []);

  useEffect(() => {
    if (config === null || uid === null) return;
    const { db } = getServices();
    const fail = () => setProblem(loadFailed);
    const stopPostings = store.watchPostings(db, uid, setPostings, fail);
    const stopSearches = store.watchSearches(db, uid, setSearches, fail);
    return () => {
      stopPostings();
      stopSearches();
      setPostings([]);
      setSearches([]);
      setProblem("");
    };
  }, [uid]);

  const value = useMemo<Account>(() => {
    if (config === null) return offAccount;
    const save = (job: () => Promise<unknown>) => attempt(job, saveMessage);
    return {
      status: user === undefined ? "loading" : user === null ? "out" : "in",
      email: user?.email ?? null,
      postings,
      searches,
      problem,
      signIn: (email, password) => attempt(() => signInWithEmailAndPassword(getServices().auth, email, password), authMessage),
      signUp: (email, password) => attempt(() => createUserWithEmailAndPassword(getServices().auth, email, password), authMessage),
      guest: () => attempt(() => signInAnonymously(getServices().auth), authMessage),
      signOut: async () => {
        await signOut(getServices().auth);
      },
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
        return save(() => store.putSearch(getServices().db, uid, made.value));
      },
      removeSearch: async (id) => (uid === null ? saveFailed : save(() => store.removeSearch(getServices().db, uid, id))),
    };
  }, [user, uid, postings, searches, problem]);

  return <AccountContext.Provider value={value}>{children}</AccountContext.Provider>;
}
