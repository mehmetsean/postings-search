import Link from "next/link";
import { postedLabel, remoteLabel, salaryText, seniorityLabel } from "@/lib/ui/format";
import type { Hit } from "@/lib/ui/response";
import { Highlighted } from "./Highlighted";
import { SaveButton } from "./SaveButton";

export function ResultItem({ hit, from, plainTitle = false }: { hit: Hit; from: string; plainTitle?: boolean }) {
  const titleFragment = hit.highlights.title[0];
  const snippet = hit.highlights.description[0];
  const title = titleFragment === undefined ? hit.title : <Highlighted segments={titleFragment} />;
  const href = from === "" ? `/postings/${hit.id}` : `/postings/${hit.id}?from=${encodeURIComponent(from)}`;
  return (
    <li className="result">
      {plainTitle ? <h2 className="result-title">{title}</h2> : <Link href={href} className="result-title">{title}</Link>}
      <p className="result-line">
        {hit.company}, {hit.location}
      </p>
      <p className="result-line">
        <span>{remoteLabel(hit.remote)}</span>
        <span>{seniorityLabel(hit.seniority)}</span>
        <span>{salaryText(hit.salaryMin, hit.salaryMax, hit.currency)}</span>
        <span>{postedLabel(hit.postedDate)}</span>
      </p>
      {snippet === undefined ? null : (
        <p className="result-snippet">
          <Highlighted segments={snippet} />
        </p>
      )}
      <ul className="tags" aria-label="Skills">
        {hit.skills.map((skill) => (
          <li key={skill}>{skill}</li>
        ))}
      </ul>
      <SaveButton id={hit.id} title={hit.title} company={hit.company} />
    </li>
  );
}
