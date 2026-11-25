"use client";

import { useState } from "react";
import { useAccount } from "./AccountContext";

type Props = { id: string; title: string; company: string };

export function SaveButton({ id, title, company }: Props) {
  const account = useAccount();
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  if (account.status !== "in") return null;
  const saved = account.postings.some((item) => item.postingId === id);

  async function toggle() {
    setBusy(true);
    const failure = saved ? await account.removePosting(id) : await account.savePosting({ id, title, company });
    setBusy(false);
    setMessage(failure ?? "");
  }

  return (
    <span className="save">
      <button type="button" disabled={busy} onClick={() => void toggle()}>
        {saved ? "Remove from saved" : "Save"} <span className="sr-only">{title}</span>
      </button>
      {message === "" ? null : (
        <span role="alert" className="field-error">
          {message}
        </span>
      )}
    </span>
  );
}
