// What a doctor can mark on a Model Lab answer. Kept apart from lib/lab, which
// reads the database, so the report screen can use it in the browser.

/** What a doctor can mark on an answer. "correct" stands alone; the rest are problems. */
export const LAB_ISSUES = [
  { id: "correct", label: "Correct as is" },
  { id: "missed", label: "Missed a finding" },
  { id: "invented", label: "Added something not said" },
  { id: "side_number", label: "Wrong side or number" },
  { id: "impression", label: "Impression wrong" },
  { id: "edits", label: "Needs edits" },
] as const;

export type LabIssue = (typeof LAB_ISSUES)[number]["id"];
export const LAB_ISSUE_IDS = new Set<string>(LAB_ISSUES.map((issue) => issue.id));
