"use client";

export default function PostingError({ reset }: { error: Error; reset: () => void }) {
  return (
    <div className="page">
      <main id="main" tabIndex={-1}>
        <h1>Posting is unavailable</h1>
        <p role="alert">The posting could not be loaded.</p>
        <button type="button" onClick={reset}>
          Try again
        </button>
      </main>
    </div>
  );
}
