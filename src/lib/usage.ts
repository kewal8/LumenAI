import type { CurrentUser } from "@/lib/auth/session";
import { db } from "@/lib/db";
import { spendBonus } from "@/lib/referrals";
import { loadCredits } from "@/lib/workspace";

type ClaudeUsage = {
  input_tokens?: number | null;
  output_tokens?: number | null;
  cache_read_input_tokens?: number | null;
  cache_creation_input_tokens?: number | null;
};

// Recording usage must never break the thing being used, so failures are logged and dropped.
async function record(run: () => Promise<unknown>) {
  try {
    await run();
  } catch (error) {
    console.error("Could not record usage:", error);
  }
}

// GPT models are OpenAI's; everything else this records is Claude.
const providerOf = (model: string) => (model.startsWith("gpt-") ? "openai" : "claude");

export function recordClaudeUsage(
  user: CurrentUser,
  purpose: "report" | "template" | "style" | "lab" | "assist",
  model: string,
  usage: ClaudeUsage,
  /** How long the model took, in milliseconds. */
  durationMs?: number,
) {
  const cacheRead = usage.cache_read_input_tokens ?? 0;
  const cacheWrite = usage.cache_creation_input_tokens ?? 0;
  // input_tokens is the total; the cached parts are also kept apart, since they are priced differently.
  const input = (usage.input_tokens ?? 0) + cacheRead + cacheWrite;
  return record(async () => {
    await db()`
      insert into usage_events (user_id, org_id, provider, purpose, model, input_tokens, output_tokens,
                                cache_read_tokens, cache_write_tokens, duration_ms)
      values (${user.id}, ${user.org?.id ?? null}, ${providerOf(model)}, ${purpose}, ${model}, ${input}, ${usage.output_tokens ?? 0},
              ${cacheRead}, ${cacheWrite}, ${durationMs === undefined ? null : Math.round(durationMs)})
    `;
    // Past the day's plan allowance, a report update comes out of the referral bonus.
    // The count was read before this update, when the request was let through.
    if (purpose === "report" && user.org) {
      const credits = await loadCredits(user);
      if (credits.limit !== null && credits.used >= credits.limit && credits.bonus > 0) await spendBonus(user.org.id);
    }
  });
}

export function recordDictation(user: CurrentUser, seconds: number) {
  return record(
    () => db()`
      insert into usage_events (user_id, org_id, provider, purpose, model, seconds)
      values (${user.id}, ${user.org?.id ?? null}, 'deepgram', 'dictation', 'nova-3-medical', ${seconds})
    `,
  );
}

// US dollars per million tokens (input, output, cache read), from Anthropic's
// published prices. Update when prices or models change; unknown models are left uncosted.
const CLAUDE_PRICES: Record<string, [number, number, number]> = {
  "claude-opus-5-5": [4, 20, 0.2],
  "claude-opus-5": [5, 25, 0.5],
  "claude-opus-4-8": [5, 25, 0.5],
  "claude-sonnet-5-5": [2, 10, 0.1],
  "claude-haiku-5-5": [0.1, 0.5, 0.01],
  // OpenAI, from its pricing page (Dec 2026). Sol's cached rate is assumed at a tenth, like Luna's.
  "gpt-6-sol": [2, 10, 0.2],
  "gpt-6-luna": [0.1, 0.5, 0.01],
};
/** Writing to the 5-minute cache costs this much more than plain input. */
const CACHE_WRITE = 1.25;

/**
 * Dollars for Claude calls. `input` is all input tokens, cached ones included;
 * `cacheRead` and `cacheWrite` say how many of them were cache reads and writes.
 */
export function claudeCost(model: string | null, input: number, output: number, cacheRead = 0, cacheWrite = 0) {
  const price = model ? CLAUDE_PRICES[model] : undefined;
  if (!price) return null;
  const plain = Math.max(0, input - cacheRead - cacheWrite);
  return (plain * price[0] + cacheWrite * price[0] * CACHE_WRITE + cacheRead * price[2] + output * price[1]) / 1_000_000;
}

/** Deepgram cost, only when the per-minute rate of your plan is set in DEEPGRAM_USD_PER_MINUTE. */
export function deepgramCost(seconds: number) {
  const rate = Number(process.env.DEEPGRAM_USD_PER_MINUTE);
  return rate > 0 ? (seconds / 60) * rate : null;
}
