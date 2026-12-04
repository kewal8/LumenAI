// AI Assist beside the report: the patient's history and previous studies the
// doctor gives, the Clinician Checklist (what else the referring clinician will
// need to know about each abnormality) and Prior Compare (the current report
// against previous studies). Everything here is a prompt for the radiologist's
// review: nothing reaches the report until they add it.

/** The patient's clinical history, as text the doctor pasted or a file it was read from. */
export type PatientHistory = {
  text: string;
  /** The file it came from, or "" when typed or pasted. */
  source: string;
};

export const SIDES = ["", "Left", "Right", "Bilateral"] as const;
export type Side = (typeof SIDES)[number];

/** A previous study of this patient. Only its report is known, never its images. */
export type PriorStudy = {
  id: string;
  /** yyyy-mm-dd, or "" when not known. */
  date: string;
  modality: string;
  region: string;
  side: Side;
  /** The previous report's text. */
  text: string;
  source: string;
};

export type ClinicalContext = {
  history: PatientHistory | null;
  priors: PriorStudy[];
};

export const EMPTY_CONTEXT: ClinicalContext = { history: null, priors: [] };

export const HISTORY_LIMIT = 30_000;
export const PRIOR_TEXT_LIMIT = 20_000;
export const PRIORS_LIMIT = 4;
/** An uploaded PDF or picture sent to be read, before base64. */
export const READ_FILE_BYTES = 8 * 1024 * 1024;

export type Priority = 1 | 2 | 3;

/** What the radiologist decided about a suggestion or an alert. */
export type ChecklistStatus = "open" | "present" | "absent" | "notAssessable" | "dismissed";

/** One finding the Clinician Checklist asks the radiologist to assess. */
export type Suggestion = {
  id: string;
  /** The abnormality it follows from, e.g. "CBD calculus". */
  abnormality: string;
  /** What to assess, e.g. "Intrahepatic biliary radicle dilatation". */
  item: string;
  /** Why the clinician needs it, in a few words. */
  why: string;
  priority: Priority;
  /** Report wording when present; choices in [ ] and ___ for values the radiologist fills in. */
  present: string;
  /** Report wording when assessed and absent. */
  absent: string;
  /** True when a negative statement is clinically worth putting in the report. */
  negativeWorth: boolean;
  /** Wording when it cannot be assessed on this study. */
  notAssessable: string;
  status: ChecklistStatus;
  /** True once its wording was sent into the report. */
  added: boolean;
};

export type Checklist = {
  at: string;
  /** One prompt per abnormality, such as "CBD calculus identified. Kindly assess for…". */
  abnormalities: { name: string; prompt: string }[];
  suggestions: Suggestion[];
  /** The findings it was made from, to know when it is out of date. */
  basis: string;
};

export type CompareStatus = "open" | "accepted" | "addressed" | "resolved" | "notAssessable" | "dismissed";

export const INTERVALS = ["not addressed", "stable", "progressed", "regressed", "resolved", "new", "indeterminate", "discrepancy"] as const;
export type Interval = (typeof INTERVALS)[number];

/** One point where the current report and a previous study meet. */
export type PriorAlert = {
  id: string;
  priorId: string;
  /** The finding as the previous report described it. */
  previous: string;
  /** Whether the current report mentions it. */
  mentioned: boolean;
  interval: Interval;
  priority: Priority;
  /** For the radiologist: what was found and what to review, in cautious words. */
  message: string;
  /** A comparison sentence for the report, only when the evidence supports one. */
  suggested: string;
  status: CompareStatus;
  /** Why it was dismissed, when it was. */
  reason: string;
  added: boolean;
};

export type Comparison = {
  at: string;
  /** Limits of the comparison: different modality, report text only, and the like. */
  limitations: string[];
  alerts: PriorAlert[];
  basis: string;
};

export type AssistState = {
  checklist: Checklist | null;
  comparison: Comparison | null;
};

export const EMPTY_ASSIST: AssistState = { checklist: null, comparison: null };

/** A previously reported finding the current report does not deal with yet: it holds Finalize. */
export function blocksFinalize(alert: PriorAlert) {
  return alert.status === "open" && (!alert.mentioned || alert.interval === "not addressed" || alert.interval === "discrepancy");
}

/** Wording still holding a choice in [ ] or a ___ blank, which the radiologist must fill in first. */
export function needsFilling(text: string) {
  return /\[[^\]]*\]|_{2,}/.test(text);
}

/** "12 Mar 2026" for a yyyy-mm-dd date, or "" when not known. */
export function studyDate(date: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return "";
  const parsed = new Date(`${date}T00:00:00`);
  return parsed.toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });
}

/** "CT · Abdomen · Right · 12 Mar 2026", for a previous study's label. */
export function priorLabel(prior: PriorStudy) {
  return [prior.modality, prior.region, prior.side, studyDate(prior.date)].filter(Boolean).join(" · ") || "Previous study";
}

/** Reads a saved context, dropping anything malformed. */
export function readContext(value: unknown): ClinicalContext {
  const input = (value ?? {}) as { history?: unknown; priors?: unknown };
  const history = input.history as Partial<PatientHistory> | null | undefined;
  return {
    history:
      history && typeof history.text === "string" && history.text.trim()
        ? { text: history.text.slice(0, HISTORY_LIMIT), source: typeof history.source === "string" ? history.source.slice(0, 200) : "" }
        : null,
    priors: (Array.isArray(input.priors) ? input.priors : [])
      .filter((prior): prior is PriorStudy => typeof prior?.id === "string" && typeof prior?.text === "string" && prior.text.trim() !== "")
      .slice(0, PRIORS_LIMIT)
      .map((prior) => ({
        id: prior.id.slice(0, 80),
        date: typeof prior.date === "string" && /^\d{4}-\d{2}-\d{2}$/.test(prior.date) ? prior.date : "",
        modality: typeof prior.modality === "string" ? prior.modality.slice(0, 40) : "",
        region: typeof prior.region === "string" ? prior.region.slice(0, 80) : "",
        side: SIDES.includes(prior.side) ? prior.side : "",
        text: prior.text.slice(0, PRIOR_TEXT_LIMIT),
        source: typeof prior.source === "string" ? prior.source.slice(0, 200) : "",
      })),
  };
}

/** The report's lines and impression as one text, to know when a run is out of date. */
export function basisOf(sections: { heading: string; lines: string[] }[], impression: string[]) {
  return JSON.stringify([sections.map((section) => [section.heading, section.lines]), impression]);
}
