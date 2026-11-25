"use client";

import Link from "next/link";
import { useState } from "react";
import { useAccount } from "./AccountContext";

export function SavedLists() {
  const account = useAccount();
  const [message, setMessage] = useState("");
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
        Sign in to see your saved items. <Link href="/signin">Sign in</Link>
      </p>
    );
  }

  async function remove(job: Promise<string | null>) {
    setMessage((await job) ?? "");
  }

  const problem =
    account.problem === "" ? null : (
      <p role="alert" className="field-error">
        {account.problem}
      </p>
    );
  const removal =
    message === "" ? null : (
      <p role="alert" className="field-error">
        {message}
      </p>
    );

  if (!account.loaded) {
    return (
      <>
        {problem}
        {account.problem === "" ? <p role="status">Loading saved items</p> : null}
      </>
    );
  }

  return (
    <>
      {problem}
      {removal}
      <h2>Saved postings</h2>
      {account.postings.length === 0 ? (
        <p>No saved postings yet.</p>
      ) : (
        <ul className="saved-list" aria-label="Saved postings">
          {account.postings.map((item) => (
            <li key={item.postingId}>
              <Link href={`/postings/${item.postingId}`}>{item.title}</Link>
              <span>{item.company}</span>
              <button type="button" onClick={() => void remove(account.removePosting(item.postingId))}>
                Remove <span className="sr-only">{item.title}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
      <h2>Saved searches</h2>
      {account.searches.length === 0 ? (
        <p>No saved searches yet.</p>
      ) : (
        <ul className="saved-list" aria-label="Saved searches">
          {account.searches.map((item) => (
            <li key={item.id}>
              <Link href={item.query === "" ? "/" : `/?${item.query}`}>{item.name}</Link>
              <button type="button" onClick={() => void remove(account.removeSearch(item.id))}>
                Remove <span className="sr-only">{item.name}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
