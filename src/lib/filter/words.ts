const wordPattern = /[\p{L}\p{N}_]+(?:['’.][\p{L}\p{N}_]+)*/gu;

export type Token = { word: string; start: number; end: number };

export function tokenRanges(text: string): Token[] {
  return [...text.matchAll(wordPattern)].map((m) => ({
    word: m[0].toLowerCase(),
    start: m.index,
    end: m.index + m[0].length,
  }));
}

export function tokenize(text: string): string[] {
  return tokenRanges(text).map((token) => token.word);
}

export function countWords(text: string): Map<string, number> {
  const counts = new Map<string, number>();
  for (const word of tokenize(text)) counts.set(word, (counts.get(word) ?? 0) + 1);
  return counts;
}
