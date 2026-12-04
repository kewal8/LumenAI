"use client";

import {
  ArrowClockwise,
  CaretDown,
  CircleNotch,
  ClockCounterClockwise,
  ListChecks,
  WarningCircle,
} from "@phosphor-icons/react";
import { useState } from "react";
import {
  blocksFinalize,
  needsFilling,
  priorLabel,
  type Checklist,
  type ChecklistStatus,
  type CompareStatus,
  type Comparison,
  type PriorAlert,
  type PriorStudy,
  type Priority,
  type Suggestion,
} from "@/lib/assist";

// The two AI Assist cards in the AI Assistant's chat. Each item is a prompt for
// the radiologist: they decide, and only wording they choose to add goes into
// the report, through the same writer as a dictation.

const CHIP = "shrink-0 rounded px-1.5 py-px text-[0.68rem] font-bold uppercase tracking-[0.06em]";
const PRIORITY: Record<Priority, { label: string; className: string }> = {
  1: { label: "Priority 1", className: "bg-flag/10 text-flag" },
  2: { label: "Priority 2", className: "bg-amber-tint text-amber-deep" },
  3: { label: "Priority 3", className: "bg-ink/[0.07] text-ink-soft" },
};
const ACTION =
  "inline-flex h-8 items-center rounded-full border border-ink/25 px-3 text-[0.82rem] font-semibold text-ink transition-colors hover:bg-ink/[0.06] disabled:opacity-50";

/** One way to settle an item. With wording, it can be added to the report. */
type Choice = {
  key: string;
  label: string;
  /** Wording for the report, edited before it is added. Empty: only marked. */
  sentence?: string;
  /** Whether it can be marked without adding wording. */
  markOnly?: boolean;
  /** The primary button: add the wording, or only mark. */
  preferAdd?: boolean;
  /** Asks for a reason before marking. */
  needsReason?: boolean;
};

/**
 * One item to review. A choice with wording opens it to edit, then add to the
 * report or only mark; a choice without wording is marked at once.
 */
function ReviewItem({
  chips,
  title,
  detail,
  body,
  choices,
  disabled,
  onChoose,
}: {
  chips: React.ReactNode;
  title: string;
  detail?: string;
  body: string;
  choices: Choice[];
  disabled: boolean;
  onChoose: (key: string, add: string | null, reason: string) => void;
}) {
  const [open, setOpen] = useState<Choice | null>(null);
  const [text, setText] = useState("");
  const [reason, setReason] = useState("");

  function pick(choice: Choice) {
    if (!choice.sentence && !choice.needsReason) return onChoose(choice.key, null, "");
    setOpen(choice);
    setText(choice.sentence ?? "");
    setReason("");
  }

  const blank = needsFilling(text);
  return (
    <li className="flex flex-col gap-1.5 border-t border-line pt-2.5 first:border-t-0 first:pt-0">
      <div className="flex flex-wrap items-center gap-1.5">{chips}</div>
      <p className="text-[0.9rem] font-semibold leading-snug text-ink">{title}</p>
      {detail && <p className="text-[0.8rem] text-ink-quiet">{detail}</p>}
      <p className="text-[0.85rem] leading-snug text-ink-soft">{body}</p>
      {open ? (
        <div className="mt-1 flex flex-col gap-2 rounded-xl bg-ink/[0.035] p-2.5">
          {open.sentence !== undefined && open.sentence !== "" && (
            <>
              <label className="text-[0.78rem] font-semibold text-ink-soft" htmlFor={`assist-${title}`}>
                Wording for the report
              </label>
              <textarea
                id={`assist-${title}`}
                value={text}
                onChange={(event) => setText(event.target.value)}
                rows={3}
                className="w-full resize-y rounded-lg border border-ink/30 bg-surface px-2.5 py-1.5 text-[0.85rem] leading-snug text-ink outline-none focus:border-teal"
              />
              {blank && <p className="text-[0.78rem] font-semibold text-amber-deep">Fill in the parts in [ ] and ___ first.</p>}
            </>
          )}
          {open.needsReason && (
            <>
              <label className="text-[0.78rem] font-semibold text-ink-soft" htmlFor={`reason-${title}`}>
                Reason<span className="text-flag"> *</span>
              </label>
              <input
                id={`reason-${title}`}
                value={reason}
                onChange={(event) => setReason(event.target.value)}
                maxLength={200}
                placeholder="Not relevant to this study"
                className="h-9 w-full rounded-full border border-ink/30 bg-surface px-3 text-[0.85rem] text-ink outline-none focus:border-teal"
              />
            </>
          )}
          <div className="flex flex-wrap gap-1.5">
            {open.sentence ? (
              <>
                <button
                  type="button"
                  disabled={disabled || blank || !text.trim()}
                  onClick={() => (onChoose(open.key, text.trim(), ""), setOpen(null))}
                  className={`${ACTION} ${open.preferAdd !== false ? "!border-transparent bg-btn !text-btn-text hover:!bg-teal-deep" : ""}`}
                >
                  Add to report
                </button>
                {open.markOnly && (
                  <button
                    type="button"
                    onClick={() => (onChoose(open.key, null, ""), setOpen(null))}
                    className={`${ACTION} ${open.preferAdd === false ? "!border-transparent bg-btn !text-btn-text hover:!bg-teal-deep" : ""}`}
                  >
                    Only mark
                  </button>
                )}
              </>
            ) : (
              <button
                type="button"
                disabled={open.needsReason && !reason.trim()}
                onClick={() => (onChoose(open.key, null, reason.trim()), setOpen(null))}
                className={`${ACTION} !border-transparent bg-btn !text-btn-text hover:!bg-teal-deep`}
              >
                {open.label}
              </button>
            )}
            <button type="button" onClick={() => setOpen(null)} className={ACTION}>
              Cancel
            </button>
          </div>
        </div>
      ) : (
        <div className="mt-0.5 flex flex-wrap gap-1.5">
          {choices.map((choice) => (
            <button key={choice.key} type="button" disabled={disabled} onClick={() => pick(choice)} className={ACTION}>
              {choice.label}
            </button>
          ))}
        </div>
      )}
    </li>
  );
}

/** Items already decided, folded away, each with a way back. */
function Reviewed({ items, onUndo }: { items: { id: string; text: string; outcome: string }[]; onUndo: (id: string) => void }) {
  const [open, setOpen] = useState(false);
  if (items.length === 0) return null;
  return (
    <div className="border-t border-line pt-2">
      <button
        type="button"
        onClick={() => setOpen(!open)}
        aria-expanded={open}
        className="flex items-center gap-1 text-[0.82rem] font-semibold text-ink-soft hover:text-ink"
      >
        {items.length} reviewed
        <CaretDown weight="bold" className={`h-3.5 w-3.5 transition-transform ${open ? "rotate-180" : ""}`} />
      </button>
      {open && (
        <ul className="mt-1.5 flex flex-col gap-1">
          {items.map((item) => (
            <li key={item.id} className="flex items-baseline gap-2 text-[0.82rem] leading-snug">
              <span className="min-w-0 flex-1 text-ink-soft">
                <span className="font-semibold text-ink">{item.text}</span> · {item.outcome}
              </span>
              <button type="button" onClick={() => onUndo(item.id)} className="shrink-0 font-semibold text-teal-deep underline underline-offset-2">
                Undo
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

/** The card's frame: the assistant's mark, a title and what it is doing. */
function Card({
  icon,
  title,
  tone,
  running,
  error,
  stale,
  onRerun,
  children,
}: {
  icon: React.ReactNode;
  title: string;
  tone: "flag" | "teal";
  running: boolean;
  error: string;
  stale: boolean;
  onRerun: () => void;
  children: React.ReactNode;
}) {
  return (
    <li className="flex flex-col gap-2">
      <div className="mr-2 flex items-start gap-2 self-stretch">
        <span
          aria-hidden="true"
          className={`mt-0.5 grid h-7 w-7 shrink-0 place-items-center rounded-full ${
            tone === "flag" ? "bg-flag/10 text-flag" : "bg-teal/[0.12] text-teal-deep"
          }`}
        >
          {icon}
        </span>
        <div
          className={`flex min-w-0 flex-1 flex-col gap-2 rounded-[1.1rem] rounded-tl-md border px-3.5 py-2.5 leading-snug ${
            tone === "flag" ? "border-flag/50 bg-flag/[0.05]" : "border-line bg-surface"
          }`}
        >
          <div className="flex items-center gap-2">
            <p className="min-w-0 flex-1 text-[0.95rem] font-bold text-ink">{title}</p>
            {running ? (
              <CircleNotch weight="bold" className="h-4 w-4 shrink-0 animate-spin text-ink-soft" aria-label="Checking" />
            ) : (
              <button
                type="button"
                onClick={onRerun}
                aria-label={`Check again: ${title}`}
                title="Check again"
                className={`grid h-7 w-7 shrink-0 place-items-center rounded-full transition-colors hover:bg-ink/[0.07] ${stale ? "text-amber-deep" : "text-ink-soft"}`}
              >
                <ArrowClockwise weight="bold" className="h-4 w-4" />
              </button>
            )}
          </div>
          {error && (
            <p role="alert" className="flex items-start gap-1.5 text-[0.85rem] font-semibold text-flag">
              <WarningCircle weight="fill" className="mt-0.5 h-4 w-4 shrink-0" />
              {error}
            </p>
          )}
          {stale && !running && !error && (
            <p className="text-[0.82rem] font-semibold text-amber-deep">The report changed since. Press ↻ to check again.</p>
          )}
          {children}
        </div>
      </div>
    </li>
  );
}

const CHECKLIST_OUTCOME: Record<Exclude<ChecklistStatus, "open">, string> = {
  present: "present",
  absent: "absent",
  notAssessable: "not assessable",
  dismissed: "dismissed",
};

/** Clinician Checklist: what the referring clinician will need about each abnormality. */
export function ChecklistCard({
  checklist,
  running,
  error,
  stale,
  busy,
  onRerun,
  onDecide,
}: {
  checklist: Checklist | null;
  running: boolean;
  error: string;
  stale: boolean;
  busy: boolean;
  onRerun: () => void;
  onDecide: (id: string, status: ChecklistStatus, add: string | null) => void;
}) {
  const open = (checklist?.suggestions ?? []).filter((suggestion) => suggestion.status === "open").sort((a, b) => a.priority - b.priority);
  const decided = (checklist?.suggestions ?? []).filter((suggestion) => suggestion.status !== "open");
  // Nothing to show until there is something: a normal report has no card.
  if (!running && !error && open.length === 0 && decided.length === 0) return null;

  const choices = (suggestion: Suggestion): Choice[] => [
    { key: "present", label: "Present", sentence: suggestion.present, markOnly: true, preferAdd: true },
    { key: "absent", label: "Absent", sentence: suggestion.absent, markOnly: true, preferAdd: suggestion.negativeWorth },
    { key: "notAssessable", label: "Not assessable", sentence: suggestion.notAssessable || undefined, markOnly: true, preferAdd: false },
    { key: "dismissed", label: "Dismiss" },
  ];

  return (
    <Card
      icon={<ListChecks weight="bold" className="h-4 w-4" />}
      title="Clinician Checklist"
      tone="teal"
      running={running}
      error={error}
      stale={stale}
      onRerun={onRerun}
    >
      {running && open.length === 0 && (
        <p className="text-[0.85rem] text-ink-soft">Working out what the referring clinician will need…</p>
      )}
      {checklist && checklist.abnormalities.length > 0 && open.length > 0 && (
        <ul className="flex flex-col gap-1.5 rounded-xl bg-teal/[0.06] px-3 py-2">
          {checklist.abnormalities.map((entry) => (
            <li key={entry.name} className="text-[0.85rem] leading-snug text-ink">
              {entry.prompt}
            </li>
          ))}
        </ul>
      )}
      {open.length > 0 && (
        <ul className="flex flex-col gap-2.5">
          {open.map((suggestion) => (
            <ReviewItem
              key={suggestion.id}
              chips={
                <>
                  <span className={`${CHIP} ${PRIORITY[suggestion.priority].className}`}>{PRIORITY[suggestion.priority].label}</span>
                  <span className="text-[0.78rem] font-semibold text-ink-quiet">{suggestion.abnormality}</span>
                </>
              }
              title={suggestion.item}
              body={suggestion.why}
              choices={choices(suggestion)}
              disabled={busy}
              onChoose={(key, add) => onDecide(suggestion.id, key as ChecklistStatus, add)}
            />
          ))}
        </ul>
      )}
      {!running && open.length === 0 && decided.length > 0 && (
        <p className="text-[0.85rem] text-ink-soft">All suggestions reviewed.</p>
      )}
      <Reviewed
        items={decided.map((suggestion) => ({
          id: suggestion.id,
          text: suggestion.item,
          outcome: `${CHECKLIST_OUTCOME[suggestion.status as Exclude<ChecklistStatus, "open">]}${suggestion.added ? ", added to the report" : ""}`,
        }))}
        onUndo={(id) => onDecide(id, "open", null)}
      />
      <p className="text-[0.75rem] text-ink-quiet">Prompts to review, not findings. Nothing is added unless you add it.</p>
    </Card>
  );
}

const INTERVAL_CHIP: Record<PriorAlert["interval"], string> = {
  "not addressed": "bg-flag/10 text-flag",
  discrepancy: "bg-flag/10 text-flag",
  progressed: "bg-amber-tint text-amber-deep",
  new: "bg-amber-tint text-amber-deep",
  regressed: "bg-teal/[0.12] text-teal-deep",
  resolved: "bg-teal/[0.12] text-teal-deep",
  stable: "bg-ink/[0.07] text-ink-soft",
  indeterminate: "bg-ink/[0.07] text-ink-soft",
};

const COMPARE_OUTCOME: Record<Exclude<CompareStatus, "open">, string> = {
  accepted: "comparison accepted",
  addressed: "already addressed",
  resolved: "resolved",
  notAssessable: "not assessable",
  dismissed: "dismissed",
};

/** Prior Compare: the current report against the patient's previous studies. */
export function CompareCard({
  comparison,
  priors,
  running,
  error,
  stale,
  busy,
  onRerun,
  onDecide,
}: {
  comparison: Comparison | null;
  priors: PriorStudy[];
  running: boolean;
  error: string;
  stale: boolean;
  busy: boolean;
  onRerun: () => void;
  onDecide: (id: string, status: CompareStatus, add: string | null, reason: string) => void;
}) {
  if (priors.length === 0) return null;
  const alerts = comparison?.alerts ?? [];
  const open = alerts
    .filter((alert) => alert.status === "open")
    .sort((a, b) => Number(blocksFinalize(b)) - Number(blocksFinalize(a)) || a.priority - b.priority);
  const decided = alerts.filter((alert) => alert.status !== "open");
  const blocking = open.filter(blocksFinalize).length;
  const labelOf = (alert: PriorAlert) => {
    const prior = priors.find((item) => item.id === alert.priorId);
    return prior ? priorLabel(prior) : "Previous study";
  };

  const choices = (alert: PriorAlert): Choice[] => [
    ...(alert.suggested ? [{ key: "accepted", label: "Accept comparison", sentence: alert.suggested, preferAdd: true }] : []),
    { key: "addressed", label: "Already addressed" },
    {
      key: "resolved",
      label: "Resolved",
      sentence: `Interval resolution of the previously described ${alert.previous.replace(/\.$/, "").replace(/^./, (letter) => letter.toLowerCase())}.`,
      markOnly: true,
      preferAdd: true,
    },
    {
      key: "notAssessable",
      label: "Not assessable",
      sentence: `The previously described ${alert.previous.replace(/\.$/, "").replace(/^./, (letter) => letter.toLowerCase())} cannot be adequately assessed on the current study.`,
      markOnly: true,
      preferAdd: true,
    },
    { key: "dismissed", label: "Dismiss", needsReason: true },
  ];

  return (
    <Card
      icon={<ClockCounterClockwise weight="bold" className="h-4 w-4" />}
      title={blocking ? `Prior Compare · ${blocking} not addressed` : "Prior Compare"}
      tone={blocking ? "flag" : "teal"}
      running={running}
      error={error}
      stale={stale}
      onRerun={onRerun}
    >
      {running && !comparison && <p className="text-[0.85rem] text-ink-soft">Comparing with the previous studies…</p>}
      {comparison && comparison.limitations.length > 0 && (
        <ul className="flex flex-col gap-0.5 rounded-xl bg-ink/[0.04] px-3 py-2 text-[0.8rem] leading-snug text-ink-soft">
          {comparison.limitations.map((note) => (
            <li key={note}>{note}</li>
          ))}
        </ul>
      )}
      {open.length > 0 && (
        <ul className="flex flex-col gap-2.5">
          {open.map((alert) => (
            <ReviewItem
              key={alert.id}
              chips={
                <>
                  <span className={`${CHIP} ${INTERVAL_CHIP[alert.interval]}`}>{alert.interval}</span>
                  <span className={`${CHIP} ${PRIORITY[alert.priority].className}`}>{PRIORITY[alert.priority].label}</span>
                </>
              }
              title={alert.previous}
              detail={labelOf(alert)}
              body={alert.message}
              choices={choices(alert)}
              disabled={busy}
              onChoose={(key, add, reason) => onDecide(alert.id, key as CompareStatus, add, reason)}
            />
          ))}
        </ul>
      )}
      {comparison && !running && open.length === 0 && (
        <p className="text-[0.85rem] text-ink-soft">
          {alerts.length === 0 ? "Nothing in the previous studies needs attention in this report." : "All alerts reviewed."}
        </p>
      )}
      <Reviewed
        items={decided.map((alert) => ({
          id: alert.id,
          text: alert.previous,
          outcome: `${COMPARE_OUTCOME[alert.status as Exclude<CompareStatus, "open">]}${alert.reason ? ` (${alert.reason})` : ""}${alert.added ? ", added to the report" : ""}`,
        }))}
        onUndo={(id) => onDecide(id, "open", null, "")}
      />
      {blocking > 0 && (
        <p className="text-[0.75rem] font-semibold text-flag">Finalize waits until each previous finding not addressed is reviewed.</p>
      )}
    </Card>
  );
}
