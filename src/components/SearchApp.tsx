"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useCallback, useEffect, useMemo, useState } from "react";
import { createDebounce, createLoader, searchDelayMs, type FetchFn, type LoadResult } from "@/lib/ui/loader";
import type { SearchData } from "@/lib/ui/response";
import { apiQuery, emptyState, normalizeQ, lastPage, maxWindow, pageSize, readState, stateToQuery, withChange, type UiState } from "@/lib/ui/state";
import { Filters } from "./Filters";
import { ResultItem } from "./ResultItem";
import { SaveSearch } from "./SaveSearch";

type Answer = { key: string; data: SearchData | null; error: { status: number; message: string } | null };

const noFacets: SearchData["facets"] = { remote: [], seniority: [], skills: [] };

function activeFilters(state: UiState): number {
  const flags = [state.remote, state.seniority, state.postedWithin, state.salaryMin, state.salaryMax];
  return flags.filter((value) => value !== undefined).length + state.skills.length;
}

function hrefFor(state: UiState): string {
  const query = stateToQuery(state);
  return query === "" ? "/" : `/?${query}`;
}

function historyUrl(href: string): string {
  return href === "/" ? window.location.pathname : href.slice(1);
}

type PageLinkProps = { href: string; rel?: string; historyNav: boolean; go: (href: string) => void; children: React.ReactNode };

function PageLink({ href, rel, historyNav, go, children }: PageLinkProps) {
  if (!historyNav) {
    return (
      <Link href={href} scroll={false} rel={rel} onClick={toStatus}>
        {children}
      </Link>
    );
  }
  return (
    <a
      href={href === "/" ? "." : href.slice(1)}
      rel={rel}
      onClick={(event) => {
        event.preventDefault();
        toStatus();
        go(href);
      }}
    >
      {children}
    </a>
  );
}

function toStatus() {
  document.getElementById("status")?.focus();
}

function statusText(data: SearchData | null, error: boolean, loading: boolean): string {
  if (loading) return "Loading results";
  if (error) return "Search failed";
  if (data === null) return "";
  const { total, page } = data;
  if (total === 0) return "0 postings found";
  if (data.hits.length === 0) return `${total} ${total === 1 ? "posting" : "postings"} found`;
  const pages = lastPage(total);
  if (total > maxWindow) return `Showing the first ${maxWindow} of ${total} postings, page ${page} of ${pages}`;
  return `${total} ${total === 1 ? "posting" : "postings"} found, page ${page} of ${pages}`;
}

type Props = { fetchFn?: FetchFn; plainTitles?: boolean; historyNav?: boolean };

const browserFetch: FetchFn = (url, init) => fetch(url, init);

export function SearchApp({ fetchFn = browserFetch, plainTitles = false, historyNav = false }: Props) {
  const router = useRouter();
  const search = useSearchParams().toString();
  const state = useMemo(() => readState(search), [search]);
  const [text, setText] = useState(state.q);
  const [seenSearch, setSeenSearch] = useState(search);
  const [answer, setAnswer] = useState<Answer | null>(null);
  const [facets, setFacets] = useState(noFacets);
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [retry, setRetry] = useState(0);
  const query = apiQuery(state);
  const key = `${query}#${retry}`;

  if (seenSearch !== search) {
    setSeenSearch(search);
    if (normalizeQ(text) !== state.q) setText(state.q);
  }

  useEffect(() => {
    const loader = createLoader(fetchFn, (result: LoadResult) => {
      if (result.kind === "ok") {
        setAnswer({ key, data: result.data, error: null });
        setFacets(result.data.facets);
      } else setAnswer({ key, data: null, error: { status: result.status, message: result.message } });
    });
    loader.load(query);
    return () => loader.cancel();
  }, [query, key, fetchFn]);

  const go = useCallback(
    (next: UiState, mode: "push" | "replace") => {
      const href = hrefFor(next);
      if (historyNav) {
        if (mode === "push") window.history.pushState(null, "", historyUrl(href));
        else window.history.replaceState(null, "", historyUrl(href));
      } else if (mode === "push") router.push(href, { scroll: false });
      else router.replace(href, { scroll: false });
    },
    [router, historyNav],
  );

  const typing = useMemo(
    () =>
      createDebounce((job: { value: string; base: UiState }) => {
        go(withChange(job.base, { q: normalizeQ(job.value) }), "replace");
      }, searchDelayMs),
    [go],
  );

  const stopTyping = useCallback(() => typing.cancel(), [typing]);

  useEffect(() => stopTyping, [stopTyping]);

  useEffect(() => {
    const waiting = typing.pending();
    if (waiting !== undefined && normalizeQ(waiting.value) !== state.q) stopTyping();
  }, [state.q, search, typing, stopTyping]);

  function change(patch: Partial<UiState>) {
    stopTyping();
    go(withChange({ ...state, q: normalizeQ(text) }, patch), "push");
  }

  function clearAll() {
    stopTyping();
    setText("");
    go(emptyState, "push");
  }

  function goTo(href: string) {
    if (historyNav) window.history.pushState(null, "", historyUrl(href));
  }

  function onKeyDown(event: React.KeyboardEvent<HTMLInputElement>) {
    if (event.key !== "Escape") return;
    event.preventDefault();
    stopTyping();
    setText("");
    if (state.q !== "") go(withChange(state, { q: "" }), "push");
  }

  const loading = answer?.key !== key;
  const data = answer?.data ?? null;
  const error = loading ? null : (answer?.error ?? null);
  const pages = data === null ? 1 : lastPage(data.total);
  const from = stateToQuery(state);
  const count = activeFilters(state);

  return (
    <>
      <form
        role="search"
        className="search-form"
        onSubmit={(event) => {
          event.preventDefault();
          stopTyping();
          go(withChange(state, { q: normalizeQ(text) }), "push");
        }}
      >
        <label htmlFor="q">Search postings</label>
        <div className="search-row">
          <input
            id="q"
            name="q"
            type="text"
            autoComplete="off"
            maxLength={200}
            value={text}
            onChange={(event) => {
              setText(event.target.value);
              typing.call({ value: event.target.value, base: state });
            }}
            onKeyDown={onKeyDown}
          />
          <button type="submit">Search</button>
        </div>
      </form>

      <SaveSearch search={from} />

      <div className="layout">
        <section className="filters" aria-label="Filters">
          <button
            type="button"
            className="filters-toggle"
            aria-expanded={filtersOpen}
            aria-controls="filters-panel"
            onClick={() => setFiltersOpen(!filtersOpen)}
          >
            {count === 0 ? "Filters" : `Filters (${count})`}
          </button>
          <div id="filters-panel" className={filtersOpen ? "filters-panel open" : "filters-panel"}>
            <Filters state={state} facets={facets} change={change} counts={error === null} />
          </div>
        </section>

        <section className="results" aria-label="Results" aria-busy={loading}>
          <div className="results-head">
            <p role="status" id="status" tabIndex={-1}>
              {statusText(data, error !== null, loading)}
            </p>
            <label className="sort">
              Sort
              <select value={state.sort} onChange={(event) => change({ sort: event.target.value === "date" ? "date" : "relevance" })}>
                <option value="relevance">Relevance</option>
                <option value="date">Newest first</option>
              </select>
            </label>
          </div>

          {error === null ? null : (
            <div role="alert" className="error-box">
              <p>{error.message}</p>
              <button type="button" onClick={() => setRetry(retry + 1)}>
                Try again
              </button>
            </div>
          )}

          {data !== null && data.total > 0 && data.hits.length === 0 && !loading ? (
            <div className="empty">
              <p>Page {state.page} is past the last page</p>
              <PageLink href={hrefFor({ ...state, page: 1 })} historyNav={historyNav} go={goTo}>
                Go to page 1
              </PageLink>
            </div>
          ) : null}

          {data !== null && data.total === 0 && !loading ? (
            <div className="empty">
              <p>No postings match</p>
              <button type="button" onClick={clearAll}>
                Clear filters
              </button>
            </div>
          ) : null}

          {data !== null && data.hits.length > 0 ? (
            <ul className="result-list">
              {data.hits.map((hit) => (
                <ResultItem key={hit.id} hit={hit} from={from} plainTitle={plainTitles} />
              ))}
            </ul>
          ) : null}

          {data !== null && data.total > pageSize ? (
            <nav aria-label="Pages" className="pager">
              {state.page > 1 ? (
                <PageLink href={hrefFor({ ...state, page: state.page - 1 })} rel="prev" historyNav={historyNav} go={goTo}>
                  Previous
                </PageLink>
              ) : (
                <span aria-disabled="true">Previous</span>
              )}
              <span>
                Page {state.page} of {pages}
              </span>
              {state.page < pages ? (
                <PageLink href={hrefFor({ ...state, page: state.page + 1 })} rel="next" historyNav={historyNav} go={goTo}>
                  Next
                </PageLink>
              ) : (
                <span aria-disabled="true">Next</span>
              )}
            </nav>
          ) : null}
        </section>
      </div>
    </>
  );
}
