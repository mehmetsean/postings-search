"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { useAccount, type Reply } from "./AccountContext";

export function SignInForm() {
  const account = useAccount();
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);

  async function run(job: () => Reply) {
    if (busy) return;
    setBusy(true);
    const failure = await job();
    setBusy(false);
    setMessage(failure ?? "");
    if (failure === null) router.push("/");
  }

  if (account.status === "loading") return <p role="status">Loading account</p>;
  if (account.status === "failed") {
    return (
      <p role="alert" className="field-error">
        {account.problem}
      </p>
    );
  }
  if (account.status === "in") {
    return (
      <p>
        You are signed in as {account.email ?? "guest"}. <Link href="/">Back to search</Link>
      </p>
    );
  }

  return (
    <form
      className="stack-form"
      onSubmit={(event) => {
        event.preventDefault();
        void run(() => account.signIn(email, password));
      }}
    >
      <label>
        Email
        <input type="email" name="email" autoComplete="email" required value={email} onChange={(event) => {
            setEmail(event.target.value);
            setMessage("");
          }} />
      </label>
      <label>
        Password
        <input
          type="password"
          name="password"
          autoComplete="current-password"
          required
          value={password}
          onChange={(event) => {
            setPassword(event.target.value);
            setMessage("");
          }}
        />
      </label>
      {message === "" ? null : (
        <p role="alert" className="field-error">
          {message}
        </p>
      )}
      <div className="button-row">
        <button type="submit" disabled={busy}>
          Sign in
        </button>
        <button type="button" disabled={busy} onClick={() => void run(() => account.signUp(email, password))}>
          Create account
        </button>
        <button type="button" disabled={busy} onClick={() => void run(() => account.guest())}>
          Continue as guest
        </button>
      </div>
    </form>
  );
}
