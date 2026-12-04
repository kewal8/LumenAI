import { HISTORY_LIMIT, readContext } from "@/lib/assist";
import { makeComparison } from "@/lib/assistAi";
import { styleText } from "@/lib/styleProfile";
import { recordClaudeUsage } from "@/lib/usage";
import { assistFailure, assistUser, readReport, readStudy } from "../shared";

const SIDES = /\b(left|right|bilateral|both)\b/gi;
const sidesOf = (text: string): string[] => (text.match(SIDES) ?? []).map((word) => word.toLowerCase());
const numbersOf = (text: string): string[] => text.match(/\d+(?:\.\d+)?/g) ?? [];

/**
 * Prior Compare: the current report against the reports of this patient's
 * previous studies, with an alert for each previous finding left unaddressed.
 */
export async function POST(request: Request) {
  const user = await assistUser();
  if (user instanceof Response) return user;

  const body = await request.json().catch(() => ({}));
  const { priors } = readContext({ priors: body.priors });
  if (priors.length === 0) return Response.json({ limitations: [], alerts: [] });
  const study = readStudy(body.study);
  const report = readReport(body.report);
  const history = typeof body.history === "string" ? body.history.slice(0, HISTORY_LIMIT) : "";

  try {
    const outcome = await makeComparison({ study, report, priors, history, style: await styleText(user.id) });
    await recordClaudeUsage(user, "assist", outcome.model, outcome.usage, outcome.durationMs);
    if (!outcome.result) return Response.json({ error: "The comparison could not be made. Try again." }, { status: 502 });

    const current = report.sections.flatMap((section) => section.lines).join(" ") + " " + report.impression.join(" ");
    const alerts = outcome.result.alerts
      .filter((alert) => priors[alert.prior] && alert.previous.trim() && alert.message.trim())
      .map((alert) => {
        const prior = priors[alert.prior];
        // A comparison sentence may only use sides and numbers that one of the two reports gives.
        const known = `${prior.text} ${current}`;
        const safe =
          sidesOf(alert.suggested).every((side) => sidesOf(known).includes(side)) &&
          numbersOf(alert.suggested).every((number) => numbersOf(known).includes(number));
        return {
          priorId: prior.id,
          previous: alert.previous.trim(),
          mentioned: alert.mentioned,
          interval: alert.interval,
          priority: Math.min(3, Math.max(1, alert.priority)),
          message: alert.message.trim(),
          suggested: safe ? alert.suggested.trim() : "",
        };
      })
      .slice(0, 12);
    const limitations = outcome.result.limitations.map((note) => note.trim()).filter(Boolean).slice(0, 4);
    // Said every time: only the previous reports were read, never images.
    if (!limitations.some((note) => /report text|not images/i.test(note))) {
      limitations.push("Compared with previous report text only, not images.");
    }
    return Response.json({ limitations, alerts });
  } catch (error) {
    return assistFailure(request, error);
  }
}
