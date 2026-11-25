"use client";

import { createContext, useContext } from "react";
import type { SavedPosting, SavedSearch } from "@/lib/accounts/model";

export type Reply = Promise<string | null>;

export type Account = {
  status: "off" | "loading" | "out" | "in";
  email: string | null;
  postings: SavedPosting[];
  searches: SavedSearch[];
  problem: string;
  signIn: (email: string, password: string) => Reply;
  signUp: (email: string, password: string) => Reply;
  guest: () => Reply;
  signOut: () => Promise<void>;
  savePosting: (input: { id: string; title: string; company: string }) => Reply;
  removePosting: (id: string) => Reply;
  saveSearch: (name: string, search: string) => Reply;
  removeSearch: (id: string) => Reply;
};

const nothing = async () => null;

export const offAccount: Account = {
  status: "off",
  email: null,
  postings: [],
  searches: [],
  problem: "",
  signIn: nothing,
  signUp: nothing,
  guest: nothing,
  signOut: async () => {},
  savePosting: nothing,
  removePosting: nothing,
  saveSearch: nothing,
  removeSearch: nothing,
};

export const AccountContext = createContext<Account>(offAccount);

export function useAccount(): Account {
  return useContext(AccountContext);
}
