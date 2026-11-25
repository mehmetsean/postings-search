import { vi } from "vitest";
import { AccountContext, offAccount, type Account } from "@/components/AccountContext";

export function fakeAccount(patch: Partial<Account> = {}): Account {
  return {
    ...offAccount,
    status: "in",
    email: "ana@example.test",
    signIn: vi.fn(async () => null),
    signUp: vi.fn(async () => null),
    guest: vi.fn(async () => null),
    signOut: vi.fn(async () => null),
    loaded: true,
    alerts: false,
    getToken: vi.fn(async () => "token-1"),
    savePosting: vi.fn(async () => null),
    removePosting: vi.fn(async () => null),
    saveSearch: vi.fn(async () => null),
    removeSearch: vi.fn(async () => null),
    ...patch,
  };
}

export function withAccount(account: Account, children: React.ReactNode) {
  return <AccountContext.Provider value={account}>{children}</AccountContext.Provider>;
}
