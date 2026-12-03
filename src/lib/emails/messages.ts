import { renderEmail } from "./layout";

/** The six-digit code that finishes sign-up. */
export function signupCodeEmail({ firstName, code, minutes }: { firstName: string; code: string; minutes: number }) {
  return renderEmail({
    subject: `${code} is your Radmatic code`,
    preview: `Your sign-up code works for ${minutes} minutes.`,
    heading: "Your sign-up code",
    blocks: [
      { text: `Hello ${firstName}, enter this code to finish creating your Radmatic account.` },
      { code },
      { small: `It works for ${minutes} minutes. If you did not ask for it, you can ignore this email.` },
    ],
    reason: "You received this because someone started a Radmatic sign-up with this email address.",
  });
}

/** The one-time link that sets a new password. */
export function passwordResetEmail({ name, link }: { name: string; link: string }) {
  return renderEmail({
    subject: "Reset your Radmatic password",
    preview: "Use this link to choose a new password. It expires in one hour.",
    heading: "Reset your password",
    blocks: [
      { text: `Hello ${name}, use the button below to choose a new password.` },
      { button: { label: "Choose a new password", url: link } },
      {
        small:
          "The link works once and expires in one hour. Every device will be signed out once the password changes. If you did not ask for this, ignore this email: your password stays the same.",
      },
    ],
    reason: "You received this because a password reset was requested for your Radmatic account.",
  });
}

/** A colleague invited into an existing organisation. */
export function teamInviteEmail({
  inviterName,
  orgName,
  roleLabel,
  link,
}: {
  inviterName: string;
  orgName: string;
  roleLabel: string;
  link: string;
}) {
  return renderEmail({
    subject: `${inviterName} invited you to ${orgName} on Radmatic`,
    preview: `Join ${orgName} on Radmatic as ${roleLabel.toLowerCase()}.`,
    heading: `Join ${orgName} on Radmatic`,
    blocks: [
      { text: `${inviterName} has invited you to join ${orgName} on Radmatic as ${roleLabel.toLowerCase()}.` },
      { button: { label: "Set up your account", url: link } },
      { small: "The link works once and expires in 7 days. If you were not expecting this, you can ignore this email." },
    ],
    reason: `You received this because ${inviterName} invited this email address to Radmatic.`,
  });
}

/** Radmatic staff inviting the owner of a new organisation. */
export function ownerInviteEmail({ organisation, link }: { organisation?: string | null; link: string }) {
  return renderEmail({
    subject: organisation ? `Your invitation to open ${organisation} on Radmatic` : "Your invitation to Radmatic",
    preview: "Set up your Radmatic account. The link expires in 7 days.",
    heading: organisation ? `Open ${organisation} on Radmatic` : "Your invitation to Radmatic",
    blocks: [
      {
        text: organisation
          ? `You have been invited to open an account for ${organisation} on Radmatic, as its owner.`
          : "You have been invited to open an account on Radmatic.",
      },
      { button: { label: "Set up your account", url: link } },
      { small: "The link works once and expires in 7 days. If you were not expecting this, you can ignore this email." },
    ],
    reason: "You received this because the Radmatic team invited this email address.",
  });
}

/** Internal: a new demo request from the website. */
export function demoRequestAlertEmail(request: {
  name: string;
  email: string;
  phone: string;
  designation?: string | null;
  organisation?: string | null;
  organisationType?: string | null;
  location?: string | null;
  message?: string | null;
}) {
  const { name, organisation } = request;
  return renderEmail({
    subject: `Demo request: ${name}${organisation ? `, ${organisation}` : ""}`,
    preview: `${name}${organisation ? ` from ${organisation}` : ""} asked for a demo.`,
    heading: "New demo request",
    blocks: [
      {
        rows: [
          ["Name", name],
          ["Email", request.email],
          ["Phone", request.phone],
          ["Designation", request.designation || "-"],
          ["Organisation", organisation || "-"],
          ["Type", request.organisationType || "-"],
          ["Location", request.location || "-"],
          ["Message", request.message || "(no message)"],
        ],
      },
      { small: "Reply to this email to answer them directly." },
    ],
    reason: "Sent to DEMO_NOTIFY_EMAIL for each demo request on radmatic.com.",
  });
}
