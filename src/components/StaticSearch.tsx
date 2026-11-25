"use client";

import { loadDemoPostings } from "@/lib/demo";
import { createStaticFetch } from "@/lib/filter/static";
import { SearchApp } from "./SearchApp";

const staticFetch = createStaticFetch(() => loadDemoPostings());

export function StaticSearch() {
  return <SearchApp fetchFn={staticFetch} plainTitles historyNav />;
}
