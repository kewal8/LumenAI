import Anthropic from "@anthropic-ai/sdk";
import { getCurrentUser, type CurrentUser } from "@/lib/auth/session";
import { db } from "@/lib/db";
import { pathOf, recordError } from "@/lib/monitor";
import { LOCKED_MESSAGE, editorLocked } from "@/lib/subscription";
import type { ReportView, StudyInfo } from "@/lib/assistAi";

// What the AI Assist routes share. They help with a report but do not write it,
// so they do not use up the doctor's AI report updates.

/** The signed-in doctor allowed to use AI Assist, or the response saying why not. */
export async function assistUser(): Promise<CurrentUser | Response> {
  const user = await getCurrentUser();
  if (!user) return Response.json({ error: "Signed out. Sign in again." }, { status: 401 });
  if (await editorLocked(user)) return Response.json({ error: LOCKED_MESSAGE }, { status: 402 });
  // Staff turn AI Assist on per account while it is tried.
  const [row] = await db()`select ai_assist from users where id = ${user.id}`;
  if (row?.ai_assist !== true) return Response.json({ error: "AI Assist is not turned on for this account." }, { status: 403 });
  return user;
}

const text = (value: unknown, max: number) => (typeof value === "string" ? value.slice(0, max) : "");

export function readStudy(value: unknown): StudyInfo {
  const input = (value ?? {}) as Record<string, unknown>;
  const date = text(input.date, 10);
  return {
    template: text(input.template, 200),
    study: text(input.study, 200),
    modality: text(input.modality, 40),
    date: /^\d{4}-\d{2}-\d{2}$/.test(date) ? date : new Date().toISOString().slice(0, 10),
  };
}

export function readReport(value: unknown): ReportView {
  const input = (value ?? {}) as { sections?: unknown; impression?: unknown };
  const strings = (list: unknown, max: number) =>
    (Array.isArray(list) ? list : []).filter((item): item is string => typeof item === "string").slice(0, max).map((item) => item.slice(0, 2000));
  return {
    sections: (Array.isArray(input.sections) ? input.sections : []).slice(0, 60).map((section) => ({
      heading: text(section?.heading, 200),
      lines: strings(section?.lines, 200),
    })),
    impression: strings(input.impression, 60),
  };
}

/** The answer when the model could not be reached or declined. */
export async function assistFailure(request: Request, error: unknown) {
  if (error instanceof Anthropic.APIError) await recordError("ai", { method: "POST", path: pathOf(request) }, error);
  if (error instanceof Anthropic.RateLimitError) {
    return Response.json({ error: "Rate limited. Wait a moment and try again." }, { status: 429 });
  }
  if (error instanceof Anthropic.APIError) {
    return Response.json({ error: `AI Assist is not available right now (${error.status}). Try again.` }, { status: 502 });
  }
  throw error;
}
