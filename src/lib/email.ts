type Email = { to: string; subject: string; text: string; html?: string; replyTo?: string };

const ATTEMPTS = 3;

/**
 * Sends through Resend when RESEND_API_KEY and EMAIL_FROM are set. Until then
 * the message is written to the server log so links can still be passed on by hand.
 * True only when Resend took the email. Never throws: callers have already saved
 * the code or invite, so a failed send must not turn into a server error.
 *
 * Network errors, 5xx and 429 are retried (respecting retry-after). Every attempt
 * carries the same Idempotency-Key, so a retry after a lost response cannot send twice.
 */
export async function sendEmail({ to, subject, text, html, replyTo }: Email) {
  const key = process.env.RESEND_API_KEY;
  const from = process.env.EMAIL_FROM;

  if (!key || !from) {
    console.log(`[email not configured] To: ${to}\nSubject: ${subject}\n\n${text}\n`);
    return false;
  }

  const idempotencyKey = crypto.randomUUID();

  for (let attempt = 1; attempt <= ATTEMPTS; attempt++) {
    let wait = 500 * 2 ** (attempt - 1);
    try {
      const response = await fetch("https://api.resend.com/emails", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${key}`,
          "Content-Type": "application/json",
          "Idempotency-Key": idempotencyKey,
        },
        body: JSON.stringify({ from, to, subject, text, html, reply_to: replyTo }),
        signal: AbortSignal.timeout(10_000),
      });
      if (response.ok) return true;

      const body = await response.text().catch(() => "");
      const retryable = response.status === 429 || response.status >= 500;
      console.error(`Email to ${to} failed (${response.status}, attempt ${attempt}): ${body}`);
      if (!retryable) return false;

      const retryAfter = Number(response.headers.get("retry-after"));
      if (retryAfter > 0) wait = Math.min(retryAfter * 1000, 5_000);
    } catch (error) {
      console.error(`Email to ${to} failed (attempt ${attempt}):`, error);
    }
    if (attempt < ATTEMPTS) await new Promise((resolve) => setTimeout(resolve, wait));
  }
  return false;
}
