import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { AlertsPanel } from "@/components/AlertsPanel";
import { config } from "@/lib/accounts/config";

export const metadata: Metadata = { title: "Alerts" };

export default function AlertsPage() {
  if (config === null) notFound();
  return (
    <div className="page">
      <main id="main" tabIndex={-1}>
        <Link href="/" className="back">
          Back to search
        </Link>
        <h1>Alerts</h1>
        <Suspense fallback={<p role="status">Loading plan</p>}>
          <AlertsPanel />
        </Suspense>
      </main>
      <footer>Synthetic data only. Learning and portfolio software.</footer>
    </div>
  );
}
