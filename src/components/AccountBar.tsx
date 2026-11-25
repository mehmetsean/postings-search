"use client";

import Link from "next/link";
import { useState } from "react";
import { useAccount } from "./AccountContext";

export function AccountBar() {
  const account = useAccount();
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  if (account.status === "off" || account.status === "loading" || account.status === "failed") return null;

  async function out() {
    setBusy(true);
    const failure = await account.signOut();
    setBusy(false);
    setMessage(failure ?? "");
  }

  return (
    <nav className="account-bar" aria-label="Account">
      {account.status === "out" ? (
        <Link href="/signin">Sign in</Link>
      ) : (
        <>
          <span>Signed in as {account.email ?? "guest"}</span>
          <Link href="/saved">Saved</Link>
          <Link href="/alerts">Alerts</Link>
          <button type="button" disabled={busy} onClick={() => void out()}>
            Sign out
          </button>
          {message === "" ? null : (
            <span role="alert" className="field-error">
              {message}
            </span>
          )}
        </>
      )}
    </nav>
  );
}
