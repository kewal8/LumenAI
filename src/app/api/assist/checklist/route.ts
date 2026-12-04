import { HISTORY_LIMIT } from "@/lib/assist";
import { makeChecklist } from "@/lib/assistAi";
import { styleText } from "@/lib/styleProfile";
import { recordClaudeUsage } from "@/lib/usage";
import { assistFailure, assistUser, readReport, readStudy } from "../shared";

const SIDES = /\b(left|right|bilateral|both)\b/gi;
const sidesOf = (text: string) => new Set((text.match(SIDES) ?? []).map((word) => word.toLowerCase()));

/**
 * The Clinician Checklist: for each significant abnormality in the report, the
 * further findings the referring clinician will need, for the radiologist to assess.
 */
export async function POST(request: Request) {
  const user = await assistUser();
  if (user instanceof Response) return user;

  const body = await request.json().catch(() => ({}));
  const study = readStudy(body.study);
  const report = readReport(body.report);
  if (!report.sections.some((section) => section.lines.some((line) => line.trim()))) {
    return Response.json({ abnormalities: [], suggestions: [] });
  }
  const history = typeof body.history === "string" ? body.history.slice(0, HISTORY_LIMIT) : "";
  const already = (Array.isArray(body.already) ? body.already : [])
    .slice(0, 80)
    .map((entry: { abnormality?: unknown; item?: unknown }) => ({
      abnormality: typeof entry?.abnormality === "string" ? entry.abnormality.slice(0, 200) : "",
      item: typeof entry?.item === "string" ? entry.item.slice(0, 200) : "",
    }))
    .filter((entry: { item: string }) => entry.item);

  try {
    const outcome = await makeChecklist({ study, report, history, already, style: await styleText(user.id) });
    await recordClaudeUsage(user, "assist", outcome.model, outcome.usage, outcome.durationMs);
    if (!outcome.result) return Response.json({ error: "The checklist could not be made. Try again." }, { status: 502 });

    // A suggestion never brings in a side the report does not name: it is wording
    // for the radiologist to complete, never a finding of its own.
    const reportSides = sidesOf(report.sections.flatMap((section) => section.lines).join(" "));
    const seen = new Set(already.map((entry: { item: string }) => entry.item.toLowerCase()));
    const suggestions = outcome.result.suggestions
      .filter((suggestion) => {
        const key = suggestion.item.trim().toLowerCase();
        const fresh = key !== "" && !seen.has(key);
        seen.add(key);
        const sidesOk = [...sidesOf(`${suggestion.present} ${suggestion.absent}`)].every((side) => reportSides.has(side) || side === "both" || side === "bilateral");
        return fresh && sidesOk;
      })
      .slice(0, 10)
      .map((suggestion) => ({ ...suggestion, priority: Math.min(3, Math.max(1, suggestion.priority)) }));
    const named = new Set(suggestions.map((suggestion) => suggestion.abnormality.toLowerCase()));
    return Response.json({
      abnormalities: outcome.result.abnormalities.filter((entry) => named.has(entry.name.toLowerCase())).slice(0, 6),
      suggestions,
    });
  } catch (error) {
    return assistFailure(request, error);
  }
}
