import Link from "next/link";

export default function NotFound() {
  return (
    <div className="page">
      <main id="main" tabIndex={-1}>
        <h1>Posting not found</h1>
        <p>No page exists at this address.</p>
        <Link href="/">Back to search</Link>
      </main>
    </div>
  );
}
