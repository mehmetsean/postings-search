import type { Segment } from "../search/highlight";
import { tokenRanges, type Token } from "./tokens";

const windowSize = 120;
const lead = 30;
const maxFragments = 2;

function marked(text: string, words: string[]): Token[] {
  const wanted = new Set(words);
  return tokenRanges(text).filter((token) => wanted.has(token.word));
}

function segments(text: string, from: number, to: number, hits: Token[]): Segment[] {
  const out: Segment[] = [];
  let at = from;
  for (const hit of hits) {
    if (hit.end <= from || hit.start >= to) continue;
    const start = Math.max(hit.start, from);
    const end = Math.min(hit.end, to);
    if (start > at) out.push({ text: text.slice(at, start), mark: false });
    out.push({ text: text.slice(start, end), mark: true });
    at = end;
  }
  if (at < to) out.push({ text: text.slice(at, to), mark: false });
  return out;
}

export function titleFragments(title: string, words: string[]): Segment[][] {
  const hits = marked(title, words);
  return hits.length === 0 ? [] : [segments(title, 0, title.length, hits)];
}

function windowFor(text: string, hit: Token): [number, number] {
  const start = Math.max(0, hit.start - lead);
  const end = Math.min(text.length, start + windowSize);
  const from = start === 0 ? 0 : text.lastIndexOf(" ", start) + 1;
  return [from, end];
}

export function descriptionFragments(text: string, words: string[]): Segment[][] {
  const hits = marked(text, words);
  const windows: [number, number][] = [];
  for (const hit of hits) {
    const last = windows[windows.length - 1];
    if (last !== undefined && hit.start < last[1]) continue;
    if (windows.length === maxFragments) break;
    windows.push(windowFor(text, hit));
  }
  return windows.map(([from, to]) => segments(text, from, to, hits));
}
