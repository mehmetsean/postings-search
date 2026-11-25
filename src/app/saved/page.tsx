import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { SavedLists } from "@/components/SavedLists";
import { config } from "@/lib/accounts/config";

export const metadata: Metadata = { title: "Saved" };

export default function SavedPage() {
  if (config === null) notFound();
  return (
    <div className="page">
      <main id="main" tabIndex={-1}>
        <Link href="/" className="back">
          Back to search
        </Link>
        <h1>Saved</h1>
        <SavedLists />
      </main>
      <footer>Synthetic data only. Learning and portfolio software.</footer>
    </div>
  );
}
