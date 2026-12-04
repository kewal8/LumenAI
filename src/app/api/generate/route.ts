import Anthropic from "@anthropic-ai/sdk";
import { getCurrentUser } from "@/lib/auth/session";
import { db } from "@/lib/db";
import { LAB_MODELS } from "@/lib/lab";
import { LOCKED_MESSAGE, editorLocked } from "@/lib/subscription";
import { pathOf, recordError } from "@/lib/monitor";
import { REPORT_MODEL, readWriteInput, writeReport } from "@/lib/reportWriter";
import { recordClaudeUsage } from "@/lib/usage";
import { styleText } from "@/lib/styleProfile";
import { updateRefusal } from "@/lib/workspace";

// One dictation into the report. The writing itself, instructions included,
// is in lib/reportWriter, which the Model Lab shares.
export async function POST(request: Request) {
  const user = await getCurrentUser();
  if (!user) {
    return Response.json({ error: "Signed out. Sign in again." }, { status: 401 });
  }
  if (await editorLocked(user)) return Response.json({ error: LOCKED_MESSAGE }, { status: 402 });
  const refusal = await updateRefusal(user);
  if (refusal) return Response.json({ error: refusal }, { status: 429 });

  const input = readWriteInput(await request.json());
  if (!input) {
    return Response.json({ error: "Nothing was dictated." }, { status: 400 });
  }

  // This radiologist's own wording, learned from the reports they finalized.
  const style = await styleText(user.id);

  // Staff can set one account to another model; everyone else uses the default.
  const [row] = await db()`select report_model from users where id = ${user.id}`;
  const model = LAB_MODELS.find((known) => known === row?.report_model) ?? REPORT_MODEL;

  try {
    const outcome = await writeReport(input, model, style);
    await recordClaudeUsage(user, "report", outcome.model, outcome.usage, outcome.durationMs);

    if (outcome.problem === "refusal") {
      return Response.json(
        { error: "The model declined this dictation. Type the change by hand." },
        { status: 422 },
      );
    }
    if (!outcome.result) {
      return Response.json(
        { error: "The model returned an unreadable result. Try again." },
        { status: 502 },
      );
    }
    return Response.json(outcome.result);
  } catch (error) {
    // Every failure of the model, rate limits included, is noted for the admin dashboard.
    if (error instanceof Anthropic.APIError) {
      await recordError("ai", { method: "POST", path: pathOf(request) }, error);
    }
    if (error instanceof Anthropic.AuthenticationError) {
      return Response.json(
        { error: "ANTHROPIC_API_KEY is missing or invalid." },
        { status: 500 },
      );
    }
    if (error instanceof Anthropic.RateLimitError) {
      return Response.json(
        { error: "Rate limited. Wait a moment and try again." },
        { status: 429 },
      );
    }
    if (error instanceof Anthropic.APIError) {
      return Response.json(
        { error: `Report service error (${error.status}): ${error.message}` },
        { status: 502 },
      );
    }
    throw error;
  }
}
