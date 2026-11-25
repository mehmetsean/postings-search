import { postTag, preTag } from "./query";

export type Segment = { text: string; mark: boolean };

const entities: [string, string][] = [
  ["&lt;", "<"],
  ["&gt;", ">"],
  ["&quot;", '"'],
  ["&#x27;", "'"],
  ["&#x2F;", "/"],
  ["&amp;", "&"],
];

function decode(value: string): string {
  return entities.reduce((text, [from, to]) => text.replaceAll(from, to), value);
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
