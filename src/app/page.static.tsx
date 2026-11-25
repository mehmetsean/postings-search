import { Suspense } from "react";
import { StaticSearch } from "@/components/StaticSearch";

export default function StaticHome() {
  return (
    <div className="page">
      <header>
        <h1>postings-search</h1>
        <p className="lead">Search over synthetic job postings.</p>
        <p>
          <a href="match/">Match my resume</a>
        </p>
      </header>
      <aside className="demo-note" aria-label="About this demo">
        <p>
          This is the reduced static mode. The search runs in your browser over a prebuilt file of synthetic postings, with no server
          and no Elasticsearch. There are no accounts, no saved items, no alerts and no posting pages here. Ranking is a simple word
          count with field weights, not Elasticsearch scoring. Posted within counts back from the newest posting in the file.
        </p>
      </aside>
      <main id="main" tabIndex={-1}>
        <Suspense fallback={<p role="status">Loading results</p>}>
          <StaticSearch />
        </Suspense>
      </main>
      <footer>Synthetic data only. Learning and portfolio software.</footer>
    </div>
  );
}
