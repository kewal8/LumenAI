/**
 * The one Radmatic email layout. Each email supplies a heading and a few blocks;
 * this turns them into an HTML body (tables and inline styles, so Gmail and
 * Outlook show it the same) and a plain-text copy sent alongside it.
 *
 * Every value that comes from a person (names, organisations, messages) is
 * escaped here, so callers pass plain text.
 */

export type EmailBlock =
  | { text: string }
  | { code: string }
  | { button: { label: string; url: string } }
  | { rows: [label: string, value: string][] }
  | { small: string };

export type EmailContent = {
  subject: string;
  /** The grey line inboxes show after the subject. */
  preview: string;
  heading: string;
  blocks: EmailBlock[];
  /** Why the person got this email, shown in the footer. */
  reason: string;
};

export type RenderedEmail = { subject: string; html: string; text: string };

const C = {
  canvas: "#f5f5f5",
  card: "#ffffff",
  line: "#e0e5e4",
  ink: "#0b1f1d",
  soft: "#324546",
  quiet: "#566866",
  teal: "#0f766e",
  tealTint: "#d8f2ee",
};
const FONT = "-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif";

/** Images must load from the live site: an inbox cannot reach localhost. */
function assetOrigin() {
  const app = process.env.APP_URL;
  if (app && /^https:\/\//.test(app) && !/localhost|127\.0\.0\.1/.test(app)) return app.replace(/\/$/, "");
  return "https://www.radmatic.com";
}

function esc(value: string) {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

/** Escapes, and keeps the line breaks a person typed. */
const escLines = (value: string) => esc(value).replace(/\r?\n/g, "<br>");

function blockHtml(block: EmailBlock) {
  if ("text" in block) {
    return `<p style="margin:0 0 16px;font-size:15px;line-height:24px;color:${C.soft};">${escLines(block.text)}</p>`;
  }
  if ("code" in block) {
    return `<div style="margin:4px 0 20px;padding:16px 0;border-radius:10px;background:${C.tealTint};text-align:center;font-family:'SF Mono',Menlo,Consolas,monospace;font-size:32px;line-height:40px;font-weight:700;letter-spacing:8px;color:${C.ink};">${esc(block.code)}</div>`;
  }
  if ("button" in block) {
    const { label, url } = block.button;
    return `<table role="presentation" cellpadding="0" cellspacing="0" border="0" style="margin:4px 0 20px;"><tr><td style="border-radius:10px;background:${C.teal};">
<a href="${esc(url)}" target="_blank" style="display:inline-block;padding:13px 24px;font-family:${FONT};font-size:15px;font-weight:600;line-height:20px;color:#ffffff;text-decoration:none;border-radius:10px;">${esc(label)}</a>
</td></tr></table>
<p style="margin:0 0 16px;font-size:13px;line-height:20px;color:${C.quiet};">Or paste this link into your browser:<br><a href="${esc(url)}" style="color:${C.teal};word-break:break-all;">${esc(url)}</a></p>`;
  }
  if ("rows" in block) {
    const rows = block.rows
      .map(
        ([label, value]) =>
          `<tr><td style="padding:6px 16px 6px 0;font-size:13px;line-height:20px;color:${C.quiet};white-space:nowrap;vertical-align:top;">${esc(label)}</td><td style="padding:6px 0;font-size:14px;line-height:20px;color:${C.ink};">${escLines(value)}</td></tr>`,
      )
      .join("");
    return `<table role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%" style="margin:0 0 16px;border-top:1px solid ${C.line};">${rows}</table>`;
  }
  return `<p style="margin:0 0 12px;font-size:13px;line-height:20px;color:${C.quiet};">${escLines(block.small)}</p>`;
}

function blockText(block: EmailBlock) {
  if ("text" in block) return block.text;
  if ("code" in block) return block.code;
  if ("button" in block) return `${block.button.label}:\n${block.button.url}`;
  if ("rows" in block) return block.rows.map(([label, value]) => `${label}: ${value}`).join("\n");
  return block.small;
}

export function renderEmail({ subject, preview, heading, blocks, reason }: EmailContent): RenderedEmail {
  const logo = `${assetOrigin()}/email/radmatic-wordmark.png`;
  const html = `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="color-scheme" content="light">
<meta name="supported-color-schemes" content="light">
<title>${esc(subject)}</title>
</head>
<body style="margin:0;padding:0;background:${C.canvas};">
<div style="display:none;max-height:0;overflow:hidden;opacity:0;color:transparent;">${esc(preview)}${"&#847;&zwnj;&nbsp;".repeat(40)}</div>
<table role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%" style="background:${C.canvas};">
<tr><td align="center" style="padding:32px 16px;">
<table role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%" style="max-width:560px;background:${C.card};border:1px solid ${C.line};border-radius:14px;">
<tr><td style="padding:32px 32px 8px;font-family:${FONT};">
<img src="${logo}" width="120" height="24" alt="Radmatic" style="display:block;border:0;outline:none;width:120px;height:auto;margin:0 0 28px;font-family:${FONT};font-size:20px;line-height:24px;font-weight:700;color:${C.ink};">
<h1 style="margin:0 0 16px;font-size:22px;line-height:30px;font-weight:700;color:${C.ink};">${esc(heading)}</h1>
${blocks.map(blockHtml).join("\n")}
</td></tr>
</table>
<table role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%" style="max-width:560px;">
<tr><td style="padding:20px 32px 0;font-family:${FONT};font-size:12px;line-height:18px;color:${C.quiet};text-align:center;">
${esc(reason)}<br>
Radmatic &middot; <a href="https://www.radmatic.com" style="color:${C.quiet};">radmatic.com</a>
</td></tr>
</table>
</td></tr>
</table>
</body>
</html>`;

  const text = [heading, ...blocks.map(blockText), "--", reason, "Radmatic · radmatic.com"].join("\n\n");
  return { subject, html, text };
}
