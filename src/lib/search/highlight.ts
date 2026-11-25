import { postTag, preTag } from "./query";

export type Segment = { text: string; mark: boolean };

const entities: Record<string, string> = {
  "&lt;": "<",
  "&gt;": ">",
  "&quot;": '"',
  "&#x27;": "'",
  "&#x2F;": "/",
  "&amp;": "&",
};

function decode(value: string): string {
  return value.replace(/&(?:lt|gt|quot|amp|#x27|#x2F);/g, (match) => entities[match] as string);
}

export function toSegments(fragment: string): Segment[] {
  const segments: Segment[] = [];
  let marked = false;
  for (const part of fragment.split(new RegExp(`(${preTag}|${postTag})`))) {
    if (part === preTag) marked = true;
    else if (part === postTag) marked = false;
    else if (part !== "") segments.push({ text: decode(part), mark: marked });
  }
  return segments;
}
