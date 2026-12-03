"use client";

import { Dialog } from "@base-ui/react/dialog";
import { CheckCircle, Flask, WarningCircle } from "@phosphor-icons/react";
import { useRef, useState } from "react";
import { Spinner } from "@/components/Spinner";
import { toast } from "@/components/Toast";
import { BACKDROP, tidyHeading } from "@/components/app/ui";
import { send } from "@/components/auth/fields";
import { LAB_ISSUES } from "@/lib/labIssues";
import type { PatchOp, Report } from "@/lib/report";
import type { WriteResult } from "@/lib/reportWriter";

type Answer = { label: string; result: WriteResult | null; error: string | null };
type Run = { runId: string; answers: Answer[] };

/**
 * Model Lab on the report screen. Each dictation is written by several models
 * at once; the doctor sees the answers as A, B and C with no names, marks what
 * each got wrong, and carries on with the one they choose. Only accounts with
 * the Lab turned on ever see this.
 */
export function useLabCompare() {
  const [run, setRun] = useState<Run | null>(null);
  const [report, setReport] = useState<Report | null>(null);
  const pending = useRef<{ resolve: (result: WriteResult) => void; reject: (error: Error) => void } | null>(null);

  /** Sends the dictation to every Lab model and waits for the doctor's choice. */
  async function compare(payload: Record<string, unknown>, current: Report, signal: AbortSignal) {
    const response = await fetch("/api/lab/run", {
      method: "POST",
      signal,
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
    const body = await response.json();
    if (!response.ok) throw new Error(body.error ?? "The Model Lab could not run.");
    if (!(body as Run).answers.some((answer) => answer.result)) {
      throw new Error((body as Run).answers.find((answer) => answer.error)?.error ?? "No model could write this dictation.");
    }
    setReport(current);
    setRun(body as Run);
    return new Promise<WriteResult>((resolve, reject) => {
      pending.current = { resolve, reject };
    });
  }

  function close(result: WriteResult | null) {
    const waiting = pending.current;
    pending.current = null;
    setRun(null);
    if (!waiting) return;
    if (result) waiting.resolve(result);
    else waiting.reject(new Error("Comparison closed. Nothing was written to the report."));
  }

  const dialog = run && report ? <LabDialog run={run} report={report} onDone={close} /> : null;
  return { compare, dialog };
}

function LabDialog({ run, report, onDone }: { run: Run; report: Report; onDone: (result: WriteResult | null) => void }) {
  const [issues, setIssues] = useState<Record<string, string[]>>({});
  const [saving, setSaving] = useState<string | null>(null);

  // Where each line sits, to show a change under its section.
  const headings = new Map(report.sections.map((section) => [section.id, tidyHeading(section.heading)]));
  const lineText = new Map(report.sections.flatMap((section) => section.lines.map((line) => [line.id, line.text])));

  function toggle(label: string, id: string) {
    setIssues((current) => {
      const marked = current[label] ?? [];
      const next = marked.includes(id)
        ? marked.filter((item) => item !== id)
        : id === "correct"
          ? ["correct"]
          : [...marked.filter((item) => item !== "correct"), id];
      return { ...current, [label]: next };
    });
  }

  async function use(answer: Answer) {
    if (!answer.result) return;
    setSaving(answer.label);
    const result = await send("POST", "/api/lab/verdict", { runId: run.runId, best: answer.label, issues });
    setSaving(null);
    // The report goes on either way; a verdict that could not be saved is said, not hidden.
    if (result.error) toast.warning(`Verdict not saved: ${result.error}`);
    onDone(answer.result);
  }

  return (
    <Dialog.Root open onOpenChange={(open) => !open && onDone(null)}>
      <Dialog.Portal>
        <Dialog.Backdrop className={BACKDROP} />
        <Dialog.Popup className="app-layer fixed inset-3 z-50 mx-auto flex max-w-[84rem] flex-col overflow-hidden rounded-3xl border border-ink/20 bg-surface shadow-[0_24px_70px_-20px_rgb(15_38_36/0.5)] outline-none sm:inset-6">
          <header className="flex flex-wrap items-center gap-3 border-b border-line px-6 py-4">
            <span className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-teal/[0.14] text-teal-deep">
              <Flask weight="fill" className="h-5 w-5" />
            </span>
            <div className="min-w-0 flex-1">
              <Dialog.Title className="text-[1.2rem] font-bold tracking-[-0.02em]">Model Lab: pick the best report</Dialog.Title>
              <Dialog.Description className="t-meta mt-0.5">
                Three AI models wrote this dictation. Mark what each got wrong, then use the best one. The models stay
                unnamed so the choice is fair.
              </Dialog.Description>
            </div>
          </header>

          <div className="grid min-h-0 flex-1 gap-4 overflow-y-auto bg-ink/[0.03] p-4 lg:grid-cols-3">
            {run.answers.map((answer) => (
              <article key={answer.label} className="flex min-h-0 flex-col rounded-2xl border border-ink/20 bg-surface">
                <h3 className="flex items-center gap-2.5 border-b border-line px-4 py-3 text-[1.05rem] font-bold">
                  <span className="grid h-8 w-8 place-items-center rounded-full bg-ink text-[0.95rem] text-surface">
                    {answer.label}
                  </span>
                  Answer {answer.label}
                </h3>

                {answer.result ? (
                  <div className="flex flex-1 flex-col gap-4 px-4 py-3">
                    <section>
                      <p className="t-label">Changes to the report</p>
                      <ul className="mt-1.5 flex flex-col gap-2">
                        {answer.result.ops.length === 0 && <li className="text-ink-soft">No changes.</li>}
                        {answer.result.ops.map((op, index) => (
                          <ChangeLine
                            key={index}
                            op={op}
                            heading={headings.get(op.sectionId) ?? "Report"}
                            was={lineText.get(op.lineId)}
                          />
                        ))}
                      </ul>
                    </section>
                    <section>
                      <p className="t-label">Impression</p>
                      <ol className="mt-1.5 list-decimal space-y-1 pl-5 font-semibold leading-snug">
                        {answer.result.impression.map((item, index) => (
                          <li key={index}>{item}</li>
                        ))}
                      </ol>
                    </section>
                  </div>
                ) : (
                  <p className="m-4 flex items-start gap-2 rounded-xl bg-flag/10 px-3 py-2.5 font-semibold text-flag">
                    <WarningCircle weight="fill" className="mt-0.5 h-5 w-5 shrink-0" />
                    This model failed: {answer.error}
                  </p>
                )}

                {answer.result && (
                  <footer className="border-t border-line px-4 py-3">
                    <p className="t-label">What it got wrong</p>
                    <div className="mt-2 flex flex-wrap gap-1.5">
                      {LAB_ISSUES.map((issue) => {
                        const on = (issues[answer.label] ?? []).includes(issue.id);
                        const good = issue.id === "correct";
                        return (
                          <button
                            key={issue.id}
                            type="button"
                            aria-pressed={on}
                            onClick={() => toggle(answer.label, issue.id)}
                            className={`h-8 rounded-full border px-3 text-[0.85rem] font-bold transition-colors ${
                              on
                                ? good
                                  ? "border-teal bg-teal text-white"
                                  : "border-flag bg-flag text-white"
                                : "border-ink/25 text-ink hover:border-ink/50"
                            }`}
                          >
                            {issue.label}
                          </button>
                        );
                      })}
                    </div>
                    <button
                      type="button"
                      onClick={() => use(answer)}
                      disabled={saving !== null}
                      className="mt-3 inline-flex h-11 w-full items-center justify-center gap-2 rounded-full bg-btn text-[0.95rem] font-bold text-btn-text transition-colors hover:bg-teal-deep disabled:opacity-60"
                    >
                      {saving === answer.label ? <Spinner /> : <CheckCircle weight="fill" className="h-5 w-5" />}
                      Use answer {answer.label}
                    </button>
                  </footer>
                )}
              </article>
            ))}
          </div>
        </Dialog.Popup>
      </Dialog.Portal>
    </Dialog.Root>
  );
}

function ChangeLine({ op, heading, was }: { op: PatchOp; heading: string; was?: string }) {
  const verb = op.op === "add" ? "Added" : op.op === "replace" ? "Changed" : op.op === "reset" ? "Back to normal" : "Removed";
  return (
    <li className="rounded-xl border border-ink/15 px-3 py-2">
      <p className="t-meta">
        {heading} · {verb}
      </p>
      {op.op === "replace" || op.op === "add" ? (
        <p className="mt-0.5 font-bold leading-snug">{op.text}</p>
      ) : (
        <p className="mt-0.5 leading-snug text-ink-soft">{was ?? op.text}</p>
      )}
      {op.warnings.map((warning) => (
        <p key={warning} className="mt-1 flex items-start gap-1.5 text-[0.88rem] font-semibold text-flag">
          <WarningCircle weight="fill" className="mt-0.5 h-4 w-4 shrink-0" />
          {warning}
        </p>
      ))}
    </li>
  );
}
