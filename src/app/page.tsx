import { Suspense } from "react";
import { SearchApp } from "@/components/SearchApp";

export default function Home() {
  return (
    <div className="page">
      <header>
        <h1>postings-search</h1>
        <p className="lead">Search over synthetic job postings.</p>
      </header>
      <main id="main" tabIndex={-1}>
        <Suspense fallback={<p role="status">Loading results</p>}>
          <SearchApp />
        </Suspense>
      </main>
      <footer>Synthetic data only. Learning and portfolio software.</footer>
    </div>
  );
}
