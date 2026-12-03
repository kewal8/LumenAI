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
    reason: "Sent to the Radmatic team for each demo request on radmatic.com.",
  });
}

// ── Security ─────────────────────────────────────────────────────────────

const NOT_YOU = "If this was not you, reset your password now: it signs every device out.";

/** After a password change in Settings or through a reset link. */
export function passwordChangedEmail({ name, origin, how }: { name: string; origin: string; how: "settings" | "reset" }) {
  return renderEmail({
    subject: "Your Radmatic password was changed",
    preview: "If this was not you, reset your password now.",
    heading: "Your password was changed",
    blocks: [
      {
        text:
          how === "settings"
            ? `Hello ${name}, the password for your Radmatic account was just changed in Settings. Every other device has been signed out.`
            : `Hello ${name}, the password for your Radmatic account was just reset. Every device has been signed out.`,
      },
      { small: NOT_YOU },
      { button: { label: "Reset your password", url: `${origin}/forgot-password` } },
    ],
    reason: "You received this because the password on your Radmatic account changed.",
  });
}

/** After the fifth wrong password in 15 minutes. */
export function signInPausedEmail({ name, origin, minutes }: { name: string; origin: string; minutes: number }) {
  return renderEmail({
    subject: "Sign-in to your Radmatic account is paused",
    preview: `Too many wrong passwords. Sign-in is paused for ${minutes} minutes.`,
    heading: "Sign-in is paused",
    blocks: [
      {
        text: `Hello ${name}, there were too many wrong passwords for your Radmatic account, so sign-in is paused for ${minutes} minutes.`,
      },
      { text: "If that was you, wait and try again, or reset your password to sign in now." },
      { button: { label: "Reset your password", url: `${origin}/forgot-password` } },
      { small: "If it was not you, your account is still safe: nobody got in. Resetting the password keeps it that way." },
    ],
    reason: "You received this because of failed sign-ins to your Radmatic account.",
  });
}

/** After a sign-in that chose to sign every other device out. */
export function otherDevicesSignedOutEmail({ name, origin }: { name: string; origin: string }) {
  return renderEmail({
    subject: "Your other devices were signed out of Radmatic",
    preview: "A new sign-in signed out your other devices.",
    heading: "Other devices signed out",
    blocks: [
      {
        text: `Hello ${name}, your Radmatic account was signed in on a new device, and every other device was signed out to make room.`,
      },
      { small: NOT_YOU },
      { button: { label: "Reset your password", url: `${origin}/forgot-password` } },
    ],
    reason: "You received this because of a new sign-in to your Radmatic account.",
  });
}

/** Radmatic staff turned the account off or back on. */
export function accountStatusEmail({ name, origin, disabled }: { name: string; origin: string; disabled: boolean }) {
  return disabled
    ? renderEmail({
        subject: "Your Radmatic account has been turned off",
        preview: "You can no longer sign in. Nothing you made has been deleted.",
        heading: "Your account has been turned off",
        blocks: [
          {
            text: `Hello ${name}, your Radmatic account has been turned off, and every device has been signed out. Nothing you made has been deleted.`,
          },
          { small: "If you think this is a mistake, contact your administrator or the Radmatic team." },
        ],
        reason: "You received this because the status of your Radmatic account changed.",
      })
    : renderEmail({
        subject: "Your Radmatic account is on again",
        preview: "You can sign in again.",
        heading: "Your account is on again",
        blocks: [
          { text: `Hello ${name}, your Radmatic account has been turned back on. You can sign in again.` },
          { button: { label: "Sign in", url: `${origin}/login` } },
        ],
        reason: "You received this because the status of your Radmatic account changed.",
      });
}

// ── Account and team ─────────────────────────────────────────────────────

/** After the sign-up code is entered and the account exists. */
export function welcomeEmail({ firstName, origin }: { firstName: string; origin: string }) {
  return renderEmail({
    subject: "Welcome to Radmatic",
    preview: "Your account is ready.",
    heading: `Welcome, ${firstName}`,
    blocks: [
      { text: "Your Radmatic account is ready. Dictate only the abnormal findings, and Radmatic writes the full report in your template." },
      { button: { label: "Open Radmatic", url: `${origin}/welcome` } },
      { small: "Sign in any time with this email address and the password you chose." },
    ],
    reason: "You received this because you created a Radmatic account with this email address.",
  });
}

/** To whoever sent an invitation, once it is accepted. */
export function inviteAcceptedEmail({
  inviterName,
  name,
  email,
  orgName,
  origin,
}: {
  inviterName: string;
  name: string;
  email: string;
  orgName: string | null;
  origin: string;
}) {
  return renderEmail({
    subject: `${name} has joined ${orgName ?? "Radmatic"}`,
    preview: `${name} accepted your invitation.`,
    heading: `${name} has joined`,
    blocks: [
      {
        text: `Hello ${inviterName}, ${name} (${email}) accepted your invitation${orgName ? ` and is now part of ${orgName}` : ""} on Radmatic.`,
      },
      ...(orgName ? [{ button: { label: "See your team", url: `${origin}/team` } }] : []),
    ],
    reason: "You received this because you invited this person to Radmatic.",
  });
}

/** A team owner or admin gave this person a different role. */
export function roleChangedEmail({
  name,
  orgName,
  roleLabel,
  changedBy,
}: {
  name: string;
  orgName: string;
  roleLabel: string;
  changedBy: string;
}) {
  return renderEmail({
    subject: `Your role in ${orgName} is now ${roleLabel.toLowerCase()}`,
    preview: `${changedBy} changed your role on Radmatic.`,
    heading: "Your role has changed",
    blocks: [{ text: `Hello ${name}, ${changedBy} changed your role in ${orgName} on Radmatic. Your role is now ${roleLabel.toLowerCase()}.` }],
    reason: `You received this because you are a member of ${orgName} on Radmatic.`,
  });
}

/** A team owner or admin removed this person; the account is deleted with it. */
export function removedFromTeamEmail({ name, orgName, removedBy }: { name: string; orgName: string; removedBy: string }) {
  return renderEmail({
    subject: `You have been removed from ${orgName} on Radmatic`,
    preview: "Your Radmatic account has been closed.",
    heading: `Removed from ${orgName}`,
    blocks: [
      { text: `Hello ${name}, ${removedBy} removed you from ${orgName} on Radmatic, and your account has been closed.` },
      { small: "If you think this is a mistake, contact them directly." },
    ],
    reason: `You received this because you were a member of ${orgName} on Radmatic.`,
  });
}

// ── Plans ────────────────────────────────────────────────────────────────

const cycleWord = (cycle: string) => (cycle === "yearly" ? "yearly" : "monthly");
const longDate = (iso: string) =>
  new Date(iso).toLocaleDateString("en-IN", { day: "numeric", month: "long", year: "numeric", timeZone: "Asia/Kolkata" });

/** To the person who chose a plan, while payment is arranged by hand. */
export function planRequestedEmail({ name, planName, cycle }: { name: string; planName: string; cycle: string }) {
  return renderEmail({
    subject: `We have your request for Radmatic ${planName}`,
    preview: "Our team will contact you to arrange payment.",
    heading: "Plan request received",
    blocks: [
      { text: `Hello ${name}, thank you for choosing Radmatic ${planName}, billed ${cycleWord(cycle)}.` },
      { text: "Our team will contact you shortly to arrange payment. Your plan starts as soon as it is paid, and we will email you when it does." },
    ],
    reason: "You received this because a plan was requested on your Radmatic account.",
  });
}

/** Staff: an organisation asked for a plan. */
export function planRequestAlertEmail(request: {
  orgName: string;
  name: string;
  email: string;
  planName: string;
  cycle: string;
}) {
  return renderEmail({
    subject: `Plan request: ${request.orgName}, ${request.planName} ${cycleWord(request.cycle)}`,
    preview: `${request.name} asked for ${request.planName}.`,
    heading: "New plan request",
    blocks: [
      {
        rows: [
          ["Organisation", request.orgName],
          ["Asked by", request.name],
          ["Email", request.email],
          ["Plan", `${request.planName}, ${cycleWord(request.cycle)}`],
        ],
      },
      { small: "Activate it in the admin panel once payment is in. Reply to this email to answer them directly." },
    ],
    reason: "Sent to the Radmatic team for each plan request.",
  });
}

/** To the organisation's owners when staff start a paid plan. */
export function planActivatedEmail({
  name,
  planName,
  cycle,
  periodEnd,
  origin,
}: {
  name: string;
  planName: string;
  cycle: string;
  periodEnd: string;
  origin: string;
}) {
  return renderEmail({
    subject: `Radmatic ${planName} is active`,
    preview: `Your plan runs until ${longDate(periodEnd)}.`,
    heading: `Radmatic ${planName} is active`,
    blocks: [
      { text: `Hello ${name}, your ${cycleWord(cycle)} ${planName} plan is active. Reporting is open for your account.` },
      { rows: [["Plan", `${planName}, ${cycleWord(cycle)}`], ["Runs until", longDate(periodEnd)]] },
      { button: { label: "Start reporting", url: `${origin}/report` } },
    ],
    reason: "You received this because you own a Radmatic account.",
  });
}

/** To the organisation's owners when staff end a plan. */
export function planEndedEmail({ name }: { name: string }) {
  return renderEmail({
    subject: "Your Radmatic plan has ended",
    preview: "Reporting is closed until a plan is active again.",
    heading: "Your plan has ended",
    blocks: [
      { text: `Hello ${name}, the plan on your Radmatic account has ended. Reporting is closed until a plan is active again. Your reports and templates are kept.` },
      { small: "Contact the Radmatic team to start a plan again." },
    ],
    reason: "You received this because you own a Radmatic account.",
  });
}

// ── Website and feedback ─────────────────────────────────────────────────

/** To the person who asked for a demo. */
export function demoConfirmationEmail({ name }: { name: string }) {
  return renderEmail({
    subject: "We have your Radmatic demo request",
    preview: "Our team will contact you to set up a time.",
    heading: "Thank you for your interest",
    blocks: [
      { text: `Hello ${name}, thank you for asking for a Radmatic demo.` },
      { text: "Our team will contact you shortly to find a time that suits you." },
    ],
    reason: "You received this because a demo was requested on radmatic.com with this email address.",
  });
}

/** Staff: feedback sent from inside the app. */
export function feedbackAlertEmail(feedback: {
  name: string;
  email: string;
  orgName: string | null;
  page: string | null;
  message: string;
}) {
  return renderEmail({
    subject: `Feedback from ${feedback.name}`,
    preview: feedback.message.slice(0, 120),
    heading: "New feedback",
    blocks: [
      {
        rows: [
          ["From", feedback.name],
          ["Email", feedback.email],
          ["Organisation", feedback.orgName || "-"],
          ["Page", feedback.page || "-"],
          ["Message", feedback.message],
        ],
      },
      { small: "It is also in the admin panel. Reply to this email to answer them directly." },
    ],
    reason: "Sent to the Radmatic team for each piece of feedback.",
  });
}
