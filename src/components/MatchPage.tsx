"use client";

import { useRef, useState } from "react";
import { loadDemoPostings } from "@/lib/demo";
import type { Posting } from "@/lib/posting";
import { skillVocabulary } from "@/lib/generate/generate";
import { checkLength, maxResumeChars, parseResume, type Profile } from "@/lib/match/resume";
import { rankMatches, type Match } from "@/lib/match/score";

export const matchLimit = 10;

type State =
  | { kind: "idle" }
  | { kind: "busy" }
  | { kind: "error"; message: string }
  | { kind: "done"; profile: Profile; matches: Match[] };

function readText(profile: Profile): string {
  const skills = profile.skills.length === 0 ? "none" : profile.skills.join(", ");
  const years = profile.years === null ? "not found" : String(profile.years);
  return `Skills: ${skills}. Years: ${years}. Level: ${profile.seniority ?? "not found"}.`;
}

function MatchItem({ match }: { match: Match }) {
  const { posting } = match;
  return (
    <li className="result">
      <h3 className="result-title">{posting.title}</h3>
      <p className="result-line">
        {posting.company}, {posting.location}
      </p>
      <p>Score {Math.round(match.score * 100)} of 100</p>
      <p>Matched skills: {match.matched.length === 0 ? "none" : match.matched.join(", ")}</p>
      <p>Missing skills: {match.missing.length === 0 ? "none" : match.missing.join(", ")}</p>
      <p>{match.years}</p>
      <p>{match.seniority}</p>
    </li>
  );
}

function statusText(state: State): string {
  if (state.kind === "busy") return "Matching";
  if (state.kind !== "done") return "";
  const count = state.matches.length;
  if (count === 0) return "No matches";
  return `${count} ${count === 1 ? "match" : "matches"}, highest score first`;
}

type Props = { load?: () => Promise<Posting[]> };

export function MatchPage({ load = () => loadDemoPostings() }: Props) {
  const [text, setText] = useState("");
  const [state, setState] = useState<State>({ kind: "idle" });
  const postings = useRef<Promise<Posting[]> | null>(null);
  const status = useRef<HTMLParagraphElement>(null);
  const tooLong = checkLength(text);

  function postingsOnce(): Promise<Posting[]> {
    postings.current ??= load();
    return postings.current;
  }

  async function run() {
    if (text.trim() === "") return setState({ kind: "error", message: "Paste your resume text first." });
    if (tooLong !== null) return setState({ kind: "error", message: tooLong });
    setState({ kind: "busy" });
    try {
      const list = await postingsOnce();
      const profile = parseResume(text);
      setState({ kind: "done", profile, matches: rankMatches(profile, list, matchLimit) });
      status.current?.focus();
    } catch {
      postings.current = null;
      setState({ kind: "error", message: "Postings could not be loaded. Try again." });
    }
  }

  const done = state.kind === "done" ? state : null;
  return (
    <>
      <form
        onSubmit={(event) => {
          event.preventDefault();
          void run();
        }}
      >
        <label htmlFor="resume">Resume text</label>
        <p id="resume-help" className="note">
          Paste plain text, up to {maxResumeChars.toLocaleString("en-US")} characters. It stays in this browser.
        </p>
        <textarea
          id="resume"
          rows={10}
          value={text}
          maxLength={maxResumeChars + 1}
          autoComplete="off"
          spellCheck={false}
          aria-describedby="resume-help"
          onChange={(event) => setText(event.target.value)}
        />
        <div className="button-row">
          <button type="submit" disabled={state.kind === "busy"}>
            Match
          </button>
        </div>
      </form>
      {state.kind === "error" ? (
        <p role="alert" className="error-box">
          {state.message}
        </p>
      ) : null}
      <p id="match-status" role="status" tabIndex={-1} ref={status}>
        {statusText(state)}
      </p>
      {done === null ? null : (
        <section aria-labelledby="matches-title">
          <h2 id="matches-title">Matches</h2>
          <p>What the matcher read from your text. {readText(done.profile)}</p>
          {done.profile.skills.length === 0 ? (
            <p className="empty">No known skills found in the text. The matcher knows these skills: {skillVocabulary.join(", ")}.</p>
          ) : null}
          {done.profile.skills.length > 0 && done.matches.length === 0 ? <p className="empty">No posting shares a skill with your resume.</p> : null}
          <ol className="result-list">
            {done.matches.map((match) => (
              <MatchItem key={match.posting.id} match={match} />
            ))}
          </ol>
        </section>
      )}
    </>
  );
}
