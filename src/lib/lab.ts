import { db } from "@/lib/db";

// Model Lab: a test account sends each dictation to several models at once and
// judges the answers without knowing which model wrote which. Round 1 compares
// Anthropic's three current models; the list can grow with other providers.

export const LAB_MODELS = ["claude-opus-5-5", "claude-sonnet-5-5", "claude-haiku-5-5"] as const;

export const MODEL_NAMES: Record<string, string> = {
  "claude-opus-5-5": "Claude Opus 5.5",
  "claude-sonnet-5-5": "Claude Sonnet 5.5",
  "claude-haiku-5-5": "Claude Haiku 5.5",
};

export { LAB_ISSUES, LAB_ISSUE_IDS, type LabIssue } from "./labIssues";

/** Whether this person uses the Model Lab on the report screen. */
export async function labEnabled(userId: string) {
  const [row] = await db()`select lab_enabled from users where id = ${userId}`;
  return row?.lab_enabled === true;
}

export type LabModelSummary = {
  model: string;
  answers: number;
  judged: number;
  best: number;
  correct: number;
  issues: Record<string, number>;
  errors: number;
  /** Average dollars per answer, and seconds to answer. */
  costUsd: number;
  seconds: number;
};

/** Every model's record across all runs, for the admin page. */
export async function labSummary() {
  const [counts, marks] = await Promise.all([
    db()`
      select a.model,
             count(*)::int as answers,
             count(*) filter (where r.judged_at is not null)::int as judged,
             count(*) filter (where a.best)::int as best,
             count(*) filter (where a.error is not null)::int as errors,
             coalesce(avg(a.cost_usd) filter (where a.error is null), 0)::float as cost_usd,
             coalesce(avg(a.duration_ms) filter (where a.error is null), 0)::float as ms
      from lab_answers a join lab_runs r on r.id = a.run_id
      group by a.model
    `,
    db()`
      select a.model, i.issue, count(*)::int as n
      from lab_answers a cross join lateral unnest(a.issues) as i(issue)
      group by a.model, i.issue
    `,
  ]);
  const summaries: LabModelSummary[] = counts.map((row) => {
    const issues: Record<string, number> = {};
    for (const mark of marks) if (mark.model === row.model) issues[mark.issue as string] = mark.n as number;
    return {
      model: row.model as string,
      answers: row.answers as number,
      judged: row.judged as number,
      best: row.best as number,
      correct: issues.correct ?? 0,
      issues,
      errors: row.errors as number,
      costUsd: Number(row.cost_usd),
      seconds: Number(row.ms) / 1000,
    };
  });
  const order = (model: string) => {
    const index = LAB_MODELS.indexOf(model as (typeof LAB_MODELS)[number]);
    return index === -1 ? LAB_MODELS.length : index;
  };
  return summaries.sort((a, b) => order(a.model) - order(b.model));
}

/** Accounts with the Lab on, for the admin page. */
export async function labAccounts() {
  const rows = await db()`
    select u.id, u.name, u.email,
           (select count(*)::int from lab_runs r where r.user_id = u.id) as runs,
           (select count(*)::int from lab_runs r where r.user_id = u.id and r.judged_at is not null) as judged
    from users u where u.lab_enabled order by u.name`;
  return rows.map((row) => ({
    id: row.id as string,
    name: row.name as string,
    email: row.email as string,
    runs: row.runs as number,
    judged: row.judged as number,
  }));
}
