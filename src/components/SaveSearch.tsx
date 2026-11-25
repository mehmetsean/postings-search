"use client";

import { useState } from "react";
import { useAccount } from "./AccountContext";

export function SaveSearch({ search }: { search: string }) {
  const account = useAccount();
  const [name, setName] = useState("");
  const [message, setMessage] = useState("");
  const [failed, setFailed] = useState(false);
  if (account.status !== "in") return null;

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    const failure = await account.saveSearch(name, search);
    setFailed(failure !== null);
    setMessage(failure ?? "Search saved");
    if (failure === null) setName("");
  }

  return (
    <form className="save-search" onSubmit={(event) => void submit(event)}>
      <label>
        Name for this search
        <input name="searchName" maxLength={60} autoComplete="off" value={name} onChange={(event) => {
            setName(event.target.value);
            setMessage("");
          }} />
      </label>
      <button type="submit">Save this search</button>
      {message === "" ? null : (
        <p role={failed ? "alert" : "status"} className={failed ? "field-error" : undefined}>
          {message}
        </p>
      )}
    </form>
  );
}
