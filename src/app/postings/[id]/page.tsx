import Link from "next/link";
import { notFound } from "next/navigation";
import { cache } from "react";
import { SaveButton } from "@/components/SaveButton";
import { fetchPosting } from "@/lib/search/byid";
import { sharedGetDoc } from "@/lib/search/services";
import { isHttpUrl, remoteLabel, salaryText, seniorityLabel } from "@/lib/ui/format";
import { readState, stateToQuery } from "@/lib/ui/state";

export const dynamic = "force-dynamic";

type Props = {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ from?: string | string[] }>;
};

const load = cache((id: string) => fetchPosting(sharedGetDoc(), id));

export async function generateMetadata({ params }: Props) {
  const posting = await load((await params).id);
  return { title: posting === null ? "Posting not found" : `${posting.title} at ${posting.company}` };
}

export default async function PostingPage({ params, searchParams }: Props) {
  const posting = await load((await params).id);
  if (posting === null) notFound();
  const from = (await searchParams).from;
  const query = stateToQuery(readState(typeof from === "string" ? from : ""));
  const back = query === "" ? "/" : `/?${query}`;
  return (
    <div className="page">
      <main id="main" tabIndex={-1}>
        <Link href={back} className="back">
          Back to search results
        </Link>
        <h1>{posting.title}</h1>
        <p className="lead">
          {posting.company}, {posting.location}
        </p>
        <SaveButton id={posting.id} title={posting.title} company={posting.company} />
        <dl className="facts">
          <dt>Work</dt>
          <dd>{remoteLabel(posting.remote_policy)}</dd>
          <dt>Level</dt>
          <dd>{seniorityLabel(posting.seniority)}</dd>
          <dt>Pay</dt>
          <dd>{salaryText(posting.salary_min, posting.salary_max, posting.currency)}</dd>
          <dt>Experience</dt>
          <dd>{posting.years_experience === null ? "Not listed" : `${posting.years_experience} years`}</dd>
          <dt>Posted</dt>
          <dd>{posting.posted_date}</dd>
        </dl>
        <h2>Skills</h2>
        <ul className="tags" aria-label="Skills">
          {posting.skills.map((skill) => (
            <li key={skill}>{skill}</li>
          ))}
        </ul>
        <h2>Description</h2>
        <p>{posting.description}</p>
        {isHttpUrl(posting.url) ? (
          <p>
            <a href={posting.url} rel="noopener noreferrer">
              Original posting (synthetic)
            </a>
          </p>
        ) : null}
      </main>
      <footer>Synthetic data only. Learning and portfolio software.</footer>
    </div>
  );
}
