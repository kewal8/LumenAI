import Anthropic from "@anthropic-ai/sdk";
import { randomInt } from "node:crypto";
import { apiUser, fail, handle } from "@/lib/auth/respond";
import { db } from "@/lib/db";
import { LAB_MODELS, labEnabled } from "@/lib/lab";
import { readWriteInput, writeReport, type WriteOutcome } from "@/lib/reportWriter";
import { styleText } from "@/lib/styleProfile";
import { claudeCost, recordClaudeUsage } from "@/lib/usage";

/** A failed call in plain words; the service's own message is kept for the admin page. */
function failure(reason: unknown) {
  if (reason instanceof Anthropic.APIError) {
    if (/credit balance is too low/i.test(reason.message)) return "The AI service is out of credit.";
    if (reason instanceof Anthropic.RateLimitError) return "Too many requests at once. Try again in a moment.";
    return `The AI service returned an error (${reason.status ?? "no status"}).`;
  }
  return "The AI service could not be reached.";
}

/** Puts the models in a random order, so A is not always the same model. */
function shuffled<T>(items: readonly T[]) {
  const list = [...items];
  for (let i = list.length - 1; i > 0; i -= 1) {
    const j = randomInt(i + 1);
    [list[i], list[j]] = [list[j], list[i]];
  }
  return list;
}

// Model Lab: one dictation written by every Lab model at once. The answers go
// back as A, B, C in a random order with no model names, so the doctor judges
// the report, not the name. Cost and time are kept for the admin page.
export const POST = handle(async (request) => {
  const user = await apiUser();
  if (user instanceof Response) return user;
  if (!(await labEnabled(user.id))) return fail(403, "The Model Lab is not turned on for this account.");

  const input = readWriteInput(await request.json());
  if (!input) return fail(400, "Nothing was dictated.");
  const style = await styleText(user.id);

  const order = shuffled(LAB_MODELS);
  const settled = await Promise.allSettled(order.map((model) => writeReport(input, model, style)));

  const [run] = await db()`
    insert into lab_runs (user_id, template_name, dictation)
    values (${user.id}, ${input.template.name ?? null}, ${input.dictation}) returning id
  `;
  const answers = await Promise.all(
    settled.map(async (outcome, index) => {
      const model = order[index];
      const label = String.fromCharCode(65 + index);
      const ok: WriteOutcome | null = outcome.status === "fulfilled" ? outcome.value : null;
      const error = ok
        ? ok.problem === "refusal"
          ? "The model declined this dictation."
          : ok.problem === "unreadable"
            ? "The model's answer could not be read."
            : null
        : failure(outcome.status === "rejected" ? outcome.reason : null);
      const usage = ok?.usage;
      const cacheRead = usage?.cache_read_input_tokens ?? 0;
      const cacheWrite = usage?.cache_creation_input_tokens ?? 0;
      const input = (usage?.input_tokens ?? 0) + cacheRead + cacheWrite;
      const output = usage?.output_tokens ?? 0;
      if (ok) await recordClaudeUsage(user, "lab", ok.model, ok.usage, ok.durationMs);
      await db()`
        insert into lab_answers (run_id, model, label, result, error, input_tokens, output_tokens,
                                 cache_read_tokens, cache_write_tokens, cost_usd, duration_ms)
        values (${run.id}, ${model}, ${label}, ${ok?.result ? JSON.stringify(ok.result) : null}::jsonb, ${error},
                ${input}, ${output}, ${cacheRead}, ${cacheWrite},
                ${ok ? claudeCost(model, input, output, cacheRead, cacheWrite) : null},
                ${ok ? Math.round(ok.durationMs) : null})
      `;
      return { label, result: ok?.result ?? null, error };
    }),
  );

  return Response.json({ runId: run.id, answers });
});
