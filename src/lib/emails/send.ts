import { after } from "next/server";
import { sendEmail } from "@/lib/email";
import type { RenderedEmail } from "./layout";

/**
 * Sends once the response has gone, so a notice never slows the action that
 * caused it, and a failed send never undoes it.
 */
export function sendLater(to: string, email: RenderedEmail, replyTo?: string) {
  after(async () => {
    await sendEmail({ to, ...email, replyTo });
  });
}

/** Where alerts for the Radmatic team go: plan requests, feedback, demo requests. */
export function staffInbox() {
  return process.env.STAFF_NOTIFY_EMAIL || process.env.DEMO_NOTIFY_EMAIL || null;
}
