import type { Metadata } from "next";
import { MatchPage } from "@/components/MatchPage";

export const metadata: Metadata = { title: "Match my resume | postings-search static demo" };

export default function MatchRoute() {
  return (
    <div className="page">
      <header>
        <h1>Match my resume</h1>
        <p className="lead">Rank the synthetic postings against a pasted resume.</p>
      </header>
      <aside className="demo-note" aria-label="About this page">
        <p>
          The matching runs in your browser. The text you paste is not sent anywhere, not stored and not put in the address. It looks
          for known skills, a number of years and a level word, so it is keyword matching, not a hiring decision tool. Synthetic data only.
        </p>
      </aside>
      <main id="main" tabIndex={-1}>
        <MatchPage />
      </main>
      <footer>
        <a href="../">Back to search</a>. Synthetic data only. Learning and portfolio software.
      </footer>
    </div>
  );
}
