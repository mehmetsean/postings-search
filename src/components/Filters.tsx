"use client";

import { remoteLabel, seniorityLabel } from "@/lib/ui/format";
import type { Facet } from "@/lib/ui/response";
import { readSalary, type UiState } from "@/lib/ui/state";
import { useState } from "react";

type Props = {
  state: UiState;
  facets: { remote: Facet[]; seniority: Facet[]; skills: Facet[] };
  change: (patch: Partial<UiState>) => void;
  counts?: boolean;
};

const postedChoices = [7, 30, 90, 365];

function withSelected(facets: Facet[], selected: string[]): Facet[] {
  const extra = selected.filter((value) => !facets.some((f) => f.value === value));
  return [...facets, ...extra.map((value) => ({ value, count: 0 }))];
}

type ChipProps = { label: string; count?: number; on: boolean; onClick: () => void };

function Chip({ label, count, on, onClick }: ChipProps) {
  return (
    <button type="button" className="chip" aria-pressed={on} onClick={onClick}>
      {label}
      {count === undefined ? "" : ` (${count})`}
    </button>
  );
}

function Salary({ state, change }: Pick<Props, "state" | "change">) {
  const [message, setMessage] = useState("");

  function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const result = readSalary(String(data.get("salaryMin") ?? ""), String(data.get("salaryMax") ?? ""));
    if (!result.ok) {
      setMessage(result.message);
      return;
    }
    setMessage("");
    change({ salaryMin: result.salaryMin, salaryMax: result.salaryMax });
  }

  return (
    <form className="salary" onSubmit={submit}>
      <label>
        Minimum salary (USD)
        <input name="salaryMin" inputMode="numeric" defaultValue={state.salaryMin ?? ""} />
      </label>
      <label>
        Maximum salary (USD)
        <input name="salaryMax" inputMode="numeric" defaultValue={state.salaryMax ?? ""} />
      </label>
      <button type="submit">Apply salary</button>
      {message === "" ? null : (
        <p role="alert" className="field-error">
          {message}
        </p>
      )}
    </form>
  );
}

export function Filters({ state, facets, change, counts = true }: Props) {
  const skills = withSelected(facets.skills, state.skills);
  const remote = withSelected(facets.remote, state.remote === undefined ? [] : [state.remote]);
  const seniority = withSelected(facets.seniority, state.seniority === undefined ? [] : [state.seniority]);

  function toggleSkill(value: string) {
    const next = state.skills.includes(value) ? state.skills.filter((s) => s !== value) : [...state.skills, value].sort();
    change({ skills: next.slice(0, 10) });
  }

  return (
    <div className="filters-body">
      <fieldset>
        <legend>Remote</legend>
        {remote.map((f) => (
          <Chip
            key={f.value}
            label={remoteLabel(f.value)}
            count={counts ? f.count : undefined}
            on={state.remote === f.value}
            onClick={() => change({ remote: state.remote === f.value ? undefined : (f.value as UiState["remote"]) })}
          />
        ))}
      </fieldset>
      <fieldset>
        <legend>Seniority</legend>
        {seniority.map((f) => (
          <Chip
            key={f.value}
            label={seniorityLabel(f.value)}
            count={counts ? f.count : undefined}
            on={state.seniority === f.value}
            onClick={() =>
              change({ seniority: state.seniority === f.value ? undefined : (f.value as UiState["seniority"]) })
            }
          />
        ))}
      </fieldset>
      <fieldset>
        <legend>Posted within</legend>
        {postedChoices.map((days) => (
          <Chip
            key={days}
            label={`${days} days`}
            on={state.postedWithin === days}
            onClick={() => change({ postedWithin: state.postedWithin === days ? undefined : days })}
          />
        ))}
      </fieldset>
      <fieldset>
        <legend>Skills</legend>
        {skills.map((f) => (
          <Chip key={f.value} label={f.value} count={counts ? f.count : undefined} on={state.skills.includes(f.value)} onClick={() => toggleSkill(f.value)} />
        ))}
      </fieldset>
      <Salary key={`${state.salaryMin}-${state.salaryMax}`} state={state} change={change} />
    </div>
  );
}
