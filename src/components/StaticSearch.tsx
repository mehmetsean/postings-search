"use client";

import { createStaticFetch } from "@/lib/filter/static";
import { parsePostings, type Posting } from "@/lib/posting";
import { SearchApp } from "./SearchApp";

const base = process.env.NEXT_PUBLIC_BASE_PATH ?? "";

async function loadPostings(): Promise<Posting[]> {
  const response = await fetch(`${base}/demo/postings.json`);
  if (!response.ok) throw new Error("Demo file not found");
  return parsePostings(await response.json());
}

const staticFetch = createStaticFetch(loadPostings);

export function StaticSearch() {
  return <SearchApp fetchFn={staticFetch} plainTitles historyNav />;
}
