import { Flask } from "@phosphor-icons/react/dist/ssr";
import { LabSwitch } from "@/components/admin/LabSwitch";
import { EmptyState, PANEL, Page, PageHeader, formatDate } from "@/components/app/ui";
import { requireStaff } from "@/lib/auth/session";
import { db } from "@/lib/db";
import { LAB_ISSUES, MODEL_NAMES, labAccounts, labSummary } from "@/lib/lab";

// Reads live Lab results on every visit.
export const instant = false;

export const metadata = { title: "Model Lab · Radmatic Admin" };

const INR_PER_USD = 94;
const rupees = (usd: number) => `₹${(usd * INR_PER_USD).toFixed(2)}`;
const percent = (part: number, whole: number) => (whole ? `${Math.round((part / whole) * 100)}%` : "–");
const PROBLEMS = LAB_ISSUES.filter((issue) => issue.id !== "correct");

export default async function LabPage() {
  await requireStaff();
  const [models, accounts, runs] = await Promise.all([
    labSummary(),
    labAccounts(),
    db()`
      select r.id, r.dictation, r.template_name, r.created_at, r.judged_at, u.name,
             json_agg(json_build_object('model', a.model, 'label', a.label, 'issues', a.issues, 'best', a.best,
                                        'error', a.error, 'cost', a.cost_usd) order by a.label) as answers
      from lab_runs r join users u on u.id = r.user_id join lab_answers a on a.run_id = r.id
      group by r.id, u.name order by r.created_at desc limit 30
    `,
  ]);

  return (
    <Page>
      <PageHeader
        title="Model Lab"
        description="Each Lab dictation is written by every model at once. The doctor sees them unnamed as A, B and C, marks what each got wrong and uses the best. Names are shown only here."
      />

      <section className={`${PANEL} p-6`}>
        <h2 className="text-[1.08rem] font-semibold">Accounts with the Lab on</h2>
        <p className="t-meta mt-0.5">Only these accounts see the comparison. Everyone else reports as usual.</p>
        <LabSwitch accounts={accounts} />
      </section>

      {models.length === 0 ? (
        <EmptyState
          icon={<Flask weight="fill" className="h-5 w-5" />}
          title="No comparisons yet"
          body="Turn the Lab on for an account, then dictate on its report screen."
        />
      ) : (
        <section className={`${PANEL} overflow-x-auto`}>
          <table className="w-full min-w-[56rem] text-left">
            <thead className="t-label border-b border-line bg-ink/[0.04]">
              <tr>
                <th className="px-5 py-3">Model</th>
                <th className="px-3 py-3 text-right">Judged</th>
                <th className="px-3 py-3 text-right">Picked as best</th>
                <th className="px-3 py-3 text-right">Correct as is</th>
                {PROBLEMS.map((issue) => (
                  <th key={issue.id} className="px-3 py-3 text-right">
                    {issue.label}
                  </th>
                ))}
                <th className="px-3 py-3 text-right">Failed</th>
                <th className="px-3 py-3 text-right">Cost per dictation</th>
                <th className="px-5 py-3 text-right">Time</th>
              </tr>
            </thead>
            <tbody>
              {models.map((model) => (
                <tr key={model.model} className="border-t border-line first:border-t-0">
                  <td className="px-5 py-3.5 font-bold">{MODEL_NAMES[model.model] ?? model.model}</td>
                  <td className="px-3 py-3.5 text-right tabular-nums">{model.judged}</td>
                  <td className="px-3 py-3.5 text-right font-bold tabular-nums">{percent(model.best, model.judged)}</td>
                  <td className="px-3 py-3.5 text-right tabular-nums">{percent(model.correct, model.judged)}</td>
                  {PROBLEMS.map((issue) => (
                    <td
                      key={issue.id}
                      className={`px-3 py-3.5 text-right tabular-nums ${(model.issues[issue.id] ?? 0) > 0 ? "font-bold text-flag" : ""}`}
                    >
                      {model.issues[issue.id] ?? 0}
                    </td>
                  ))}
                  <td className="px-3 py-3.5 text-right tabular-nums">{model.errors}</td>
                  <td className="px-3 py-3.5 text-right tabular-nums">{rupees(model.costUsd)}</td>
                  <td className="px-5 py-3.5 text-right tabular-nums">{model.seconds.toFixed(1)} s</td>
                </tr>
              ))}
            </tbody>
          </table>
          <p className="t-meta border-t border-line px-5 py-3">
            Problem columns count answers marked with that problem. Costs at ₹{INR_PER_USD} to the dollar, with prompt caching.
          </p>
        </section>
      )}

      {runs.length > 0 && (
        <section className={PANEL}>
          <h2 className="border-b border-line px-6 py-4 text-[1.08rem] font-semibold">Recent comparisons</h2>
          <ul>
            {runs.map((run) => (
              <li key={run.id} className="border-t border-line px-6 py-4 first:border-t-0">
                <p className="t-meta">
                  {run.name} · {run.template_name ?? "No template"} · {formatDate(run.created_at.toISOString())}
                  {run.judged_at ? "" : " · not judged yet"}
                </p>
                <p className="mt-1 line-clamp-2 leading-snug">{run.dictation}</p>
                <div className="mt-2 flex flex-wrap gap-2">
                  {(run.answers as { model: string; label: string; issues: string[]; best: boolean; error: string | null; cost: number | null }[]).map(
                    (answer) => (
                      <span
                        key={answer.label}
                        className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-[0.85rem] font-semibold ${
                          answer.best ? "border-teal bg-teal/[0.1] text-teal-deep" : "border-ink/20"
                        }`}
                      >
                        {answer.label}: {MODEL_NAMES[answer.model] ?? answer.model}
                        {answer.best && " · used"}
                        {answer.error
                          ? " · failed"
                          : answer.issues.length
                            ? ` · ${answer.issues.map((id) => LAB_ISSUES.find((issue) => issue.id === id)?.label ?? id).join(", ")}`
                            : ""}
                      </span>
                    ),
                  )}
                </div>
              </li>
            ))}
          </ul>
        </section>
      )}
    </Page>
  );
}
