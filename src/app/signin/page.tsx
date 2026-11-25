import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { SignInForm } from "@/components/SignInForm";
import { config } from "@/lib/accounts/config";

export const metadata: Metadata = { title: "Sign in" };

export default function SignInPage() {
  if (config === null) notFound();
  return (
    <div className="page">
      <main id="main" tabIndex={-1}>
        <Link href="/" className="back">
          Back to search
        </Link>
        <h1>Sign in</h1>
        <p className="lead">Accounts run on a local emulator. Use any made-up email address. Signing out as a guest loses that guest&apos;s saved items.</p>
        <SignInForm />
      </main>
      <footer>Synthetic data only. Learning and portfolio software.</footer>
    </div>
  );
}
