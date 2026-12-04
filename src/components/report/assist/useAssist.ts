"use client";

import { useRef, useState } from "react";
import {
  EMPTY_ASSIST,
  EMPTY_CONTEXT,
  basisOf,
  blocksFinalize,
  type AssistState,
  type Checklist,
  type ChecklistStatus,
  type ClinicalContext,
  type CompareStatus,
  type Comparison,
  type PriorAlert,
  type Suggestion,
} from "@/lib/assist";

type View = { sections: { heading: string; lines: string[] }[]; impression: string[] };
type Study = { template: string; study: string; modality: string };

const today = () => {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
};

async function post<T>(path: string, body: unknown): Promise<T> {
  const response = await fetch(path, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.error || "AI Assist is not available right now. Try again.");
  return data as T;
}

const keyOf = (alert: { priorId: string; previous: string }) => `${alert.priorId}|${alert.previous.trim().toLowerCase()}`;

/**
 * AI Assist's state for one report: the patient's history and previous studies,
 * the Clinician Checklist and Prior Compare, and what the radiologist decided.
 * Saved with the report through `onChange`.
 */
export function useAssist({
  initialContext,
  initialAssist,
  getView,
  getStudy,
  onChange,
}: {
  initialContext: ClinicalContext | undefined;
  initialAssist: AssistState | undefined;
  /** The report as it stands now: its lines under their headings, and the impression. */
  getView: () => View;
  getStudy: () => Study;
  /** Called after any change, so the report is saved with it. */
  onChange: () => void;
}) {
  const [context, setContextState] = useState<ClinicalContext>(initialContext ?? EMPTY_CONTEXT);
  const [assist, setAssistState] = useState<AssistState>(initialAssist ?? EMPTY_ASSIST);
  const contextRef = useRef(context);
  const assistRef = useRef(assist);
  const [running, setRunning] = useState({ checklist: false, compare: false });
  const [errors, setErrors] = useState({ checklist: "", compare: "" });
  // Only the newest run of each may land.
  const runs = useRef({ checklist: 0, compare: 0 });

  function setAssist(update: (current: AssistState) => AssistState) {
    assistRef.current = update(assistRef.current);
    setAssistState(assistRef.current);
    onChange();
  }

  function setContext(next: ClinicalContext) {
    contextRef.current = next;
    setContextState(next);
    onChange();
  }

  const hasFindings = (view: View) => view.sections.some((section) => section.lines.some((line) => line.trim()));

  /** Makes the checklist again for the report as it stands. Decided items stay; open ones are asked afresh. */
  async function runChecklist() {
    const view = getView();
    if (!hasFindings(view)) return;
    const run = ++runs.current.checklist;
    setRunning((current) => ({ ...current, checklist: true }));
    setErrors((current) => ({ ...current, checklist: "" }));
    const kept = (assistRef.current.checklist?.suggestions ?? []).filter((suggestion) => suggestion.status !== "open");
    try {
      const result = await post<{
        abnormalities: Checklist["abnormalities"];
        suggestions: {
          abnormality: string;
          item: string;
          why: string;
          priority: number;
          present: string;
          absent: string;
          negative_worth: boolean;
          not_assessable: string;
        }[];
      }>("/api/assist/checklist", {
        study: { ...getStudy(), date: today() },
        report: view,
        history: contextRef.current.history?.text ?? "",
        already: kept.map((suggestion) => ({ abnormality: suggestion.abnormality, item: suggestion.item })),
      });
      if (run !== runs.current.checklist) return;
      const fresh: Suggestion[] = result.suggestions.map((suggestion) => ({
        id: crypto.randomUUID(),
        abnormality: suggestion.abnormality,
        item: suggestion.item,
        why: suggestion.why,
        priority: (Math.min(3, Math.max(1, suggestion.priority)) as 1 | 2 | 3),
        present: suggestion.present,
        absent: suggestion.absent,
        negativeWorth: suggestion.negative_worth,
        notAssessable: suggestion.not_assessable,
        status: "open",
        added: false,
      }));
      setAssist((current) => ({
        ...current,
        checklist: {
          at: new Date().toISOString(),
          abnormalities: result.abnormalities,
          suggestions: [...kept, ...fresh],
          basis: basisOf(view.sections, view.impression),
        },
      }));
    } catch (cause) {
      if (run === runs.current.checklist) {
        setErrors((current) => ({ ...current, checklist: cause instanceof Error ? cause.message : "Could not check." }));
      }
    } finally {
      if (run === runs.current.checklist) setRunning((current) => ({ ...current, checklist: false }));
    }
  }

  /** Compares the report as it stands with the previous studies. Decisions on the same findings stay. */
  async function runCompare(): Promise<Comparison | null> {
    const priors = contextRef.current.priors;
    if (priors.length === 0) {
      setAssist((current) => ({ ...current, comparison: null }));
      return null;
    }
    const view = getView();
    const run = ++runs.current.compare;
    setRunning((current) => ({ ...current, compare: true }));
    setErrors((current) => ({ ...current, compare: "" }));
    try {
      const result = await post<{ limitations: string[]; alerts: Omit<PriorAlert, "id" | "status" | "reason" | "added">[] }>(
        "/api/assist/compare",
        {
          study: { ...getStudy(), date: today() },
          report: view,
          priors,
          history: contextRef.current.history?.text ?? "",
        },
      );
      if (run !== runs.current.compare) return null;
      const before = new Map((assistRef.current.comparison?.alerts ?? []).map((alert) => [keyOf(alert), alert]));
      const comparison: Comparison = {
        at: new Date().toISOString(),
        limitations: result.limitations,
        basis: basisOf(view.sections, view.impression),
        alerts: result.alerts.map((alert) => {
          const earlier = before.get(keyOf(alert));
          // A finding the radiologist already dealt with keeps their decision.
          return earlier && earlier.status !== "open"
            ? { ...alert, id: earlier.id, status: earlier.status, reason: earlier.reason, added: earlier.added }
            : { ...alert, id: crypto.randomUUID(), status: "open", reason: "", added: false };
        }),
      };
      setAssist((current) => ({ ...current, comparison }));
      return comparison;
    } catch (cause) {
      if (run === runs.current.compare) {
        setErrors((current) => ({ ...current, compare: cause instanceof Error ? cause.message : "Could not compare." }));
      }
      return null;
    } finally {
      if (run === runs.current.compare) setRunning((current) => ({ ...current, compare: false }));
    }
  }

  function decideChecklist(id: string, status: ChecklistStatus, added: boolean) {
    setAssist((current) =>
      current.checklist
        ? {
            ...current,
            checklist: {
              ...current.checklist,
              suggestions: current.checklist.suggestions.map((suggestion) =>
                suggestion.id === id ? { ...suggestion, status, added: status === "open" ? false : added || suggestion.added } : suggestion,
              ),
            },
          }
        : current,
    );
  }

  function decideCompare(id: string, status: CompareStatus, added: boolean, reason: string) {
    setAssist((current) =>
      current.comparison
        ? {
            ...current,
            comparison: {
              ...current.comparison,
              alerts: current.comparison.alerts.map((alert) =>
                alert.id === id
                  ? { ...alert, status, reason: status === "open" ? "" : reason, added: status === "open" ? false : added || alert.added }
                  : alert,
              ),
            },
          }
        : current,
    );
  }

  /** True when the report changed since the run was made. */
  function isStale(run: { basis: string } | null) {
    if (!run) return false;
    const view = getView();
    return run.basis !== basisOf(view.sections, view.impression);
  }

  /** A new report: no history, no cards, and nothing still running lands. */
  function reset() {
    runs.current = { checklist: runs.current.checklist + 1, compare: runs.current.compare + 1 };
    contextRef.current = EMPTY_CONTEXT;
    assistRef.current = EMPTY_ASSIST;
    setContextState(EMPTY_CONTEXT);
    setAssistState(EMPTY_ASSIST);
    setRunning({ checklist: false, compare: false });
    setErrors({ checklist: "", compare: "" });
  }

  const blocking = (assist.comparison?.alerts ?? []).filter(blocksFinalize).length;

  return {
    context,
    setContext,
    contextRef,
    assist,
    assistRef,
    running,
    errors,
    runChecklist,
    runCompare,
    decideChecklist,
    decideCompare,
    isStale,
    blocking,
    reset,
  };
}
