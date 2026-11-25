import type { Metadata } from "next";
import Link from "next/link";

export const metadata: Metadata = { title: "Page not found" };

export default function StaticNotFound() {
  return (
    <div className="page">
      <main id="main" tabIndex={-1}>
        <h1>Page not found</h1>
        <p>No page exists at this address.</p>
        <Link href="/">Back to search</Link>
      </main>
    </div>
  );
}
