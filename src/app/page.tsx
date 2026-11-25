import { loadFixture } from "@/lib/fixture";

export const dynamic = "force-static";

export default function Home() {
  const titles = loadFixture()
    .slice(0, 10)
    .map((posting) => ({ id: posting.id, title: posting.title }));

  return (
    <div className="page">
      <header>
        <h1>postings-search</h1>
        <p className="lead">Search over synthetic job postings. The search API is built. The search page is planned for a later step.</p>
      </header>
      <main>
        <h2>First 10 fixture titles</h2>
        <ul className="titles">
          {titles.map((item) => (
            <li key={item.id}>{item.title}</li>
          ))}
        </ul>
      </main>
      <footer>Synthetic data only. Learning and portfolio software.</footer>
    </div>
  );
}
