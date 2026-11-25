"use client";

import Link from "next/link";
import { useAccount } from "./AccountContext";

export function AccountBar() {
  const account = useAccount();
  if (account.status === "off" || account.status === "loading") return null;
  return (
    <nav className="account-bar" aria-label="Account">
      {account.status === "out" ? (
        <Link href="/signin">Sign in</Link>
      ) : (
        <>
          <span>Signed in as {account.email ?? "guest"}</span>
          <Link href="/saved">Saved</Link>
          <button type="button" onClick={() => void account.signOut()}>
            Sign out
          </button>
        </>
      )}
    </nav>
  );
}
