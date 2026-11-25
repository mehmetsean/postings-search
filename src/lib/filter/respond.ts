import { mapHit, type SearchResponse } from "../search/mapper";
import type { SearchParams } from "../search/params";
import { runFilter, type Doc } from "./filter";
import { descriptionFragments, titleFragments } from "./highlight";

export function searchDocs(docs: Doc[], params: SearchParams, now: Date): SearchResponse {
  const result = runFilter(docs, params, now);
  const hits = result.page.map((doc) => ({
    ...mapHit({ _source: doc.posting }),
    highlights: {
      title: titleFragments(doc.posting.title, result.words),
      description: descriptionFragments(doc.posting.description, result.words),
    },
  }));
  return { total: result.total, page: params.page, pageSize: params.pageSize, tookMs: 0, cached: false, hits, facets: result.facets };
}
