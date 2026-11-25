"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";
import { waitMs } from "@/lib/accounts/timeout";
import { checkoutMessages, startCheckout } from "@/lib/billing/client";
import { useAccount } from "./AccountContext";

export function AlertsPanel() {
  const account = useAccount();
  const router = useRouter();
  const checkout = useSearchParams().get("checkout");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [late, setLate] = useState(false);
  const waiting = checkout === "success" && account.alerts === false;

  useEffect(() => {
    if (!waiting) return;
    const timer = setTimeout(() => setLate(true), waitMs);
    return () => {
      clearTimeout(timer);
      setLate(false);
    };
  }, [waiting]);

  async function upgrade() {
    if (busy) return;
    setBusy(true);
    setMessage("");
    const token = await account.getToken();
    const result = token === null ? { ok: false as const, message: checkoutMessages.signIn } : await startCheckout(token);
    setBusy(false);
    if (result.ok) router.push(result.url);
    else setMessage(result.message);
  }

  if (account.status === "loading") return <p role="status">Loading account</p>;
  if (account.status === "failed") {
    return (
      <p role="alert" className="field-error">
        {account.problem}
      </p>
    );
  }
  if (account.status !== "in") {
    return (
      <p>
        Sign in to see your plan. <Link href="/signin">Sign in</Link>
      </p>
    );
  }
  if (account.alerts === null) {
    return account.problem === "" ? (
      <p role="status">Loading plan</p>
    ) : (
      <p role="alert" className="field-error">
        {account.problem}
      </p>
    );
  }

  return (
    <>
      <h2>Plan</h2>
      <p className="plan">{account.alerts ? "Alerts plan" : "Free plan"}</p>
      <p role="status">{account.alerts ? "Alerts are active" : "Alerts are not active"}</p>
      {checkout === "cancel" && !account.alerts ? <p role="status">Checkout was cancelled. No payment was made.</p> : null}
      {waiting && !late ? <p role="status">Checkout finished. Waiting for the confirmation.</p> : null}
      {waiting && late ? (
        <p role="alert" className="field-error">
          Still no confirmation. Reload the page in a moment.
        </p>
      ) : null}
      {message === "" ? null : (
        <p role="alert" className="field-error">
          {message}
        </p>
      )}
      {account.alerts ? null : (
        <button type="button" disabled={busy} onClick={() => void upgrade()}>
          Upgrade to alerts
        </button>
      )}
      {busy ? <p role="status">Starting checkout</p> : null}
      <p className="note">Checkout runs against a local test server, so no real payment is made. The alerts plan only sets a flag on your account. No alert emails are sent.</p>
    </>
  );
}
