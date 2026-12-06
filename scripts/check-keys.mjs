// Checks that the API keys in .env.local are filled in and look right, without
// ever sending them anywhere: nothing here contacts Anthropic, OpenAI, Google or anyone
// else, and no key is printed. A key that passes can still be revoked or out of
// credit; only a real request can tell that.
//
//   npm run keys:check                    every key
//   npm run keys:check -- GEMINI_API_KEY  only the ones named

const KEYS = {
  ANTHROPIC_API_KEY: { label: "Anthropic", required: true, looks: /^sk-ant-[A-Za-z0-9_-]{20,}$/ },
  DEEPGRAM_API_KEY: { label: "Deepgram", required: true, looks: /^[a-f0-9]{40}$/ },
  RESEND_API_KEY: { label: "Resend", required: false, looks: /^re_[A-Za-z0-9_]{10,}$/ },
  OPENAI_API_KEY: { label: "OpenAI", required: false, looks: /^sk-(proj-|svcacct-|admin-)?[A-Za-z0-9_-]{20,}$/ },
  // Older Google keys are "AIza" + 35 characters; newer ones start "AQ.".
  GEMINI_API_KEY: { label: "Google Gemini", required: false, looks: /^(AIza[A-Za-z0-9_-]{35}|AQ\.[A-Za-z0-9_.-]{30,})$/ },
};

const asked = process.argv.slice(2);
const unknown = asked.filter((name) => !KEYS[name]);
if (unknown.length) {
  console.error(`Unknown key: ${unknown.join(", ")}. Known: ${Object.keys(KEYS).join(", ")}`);
  process.exit(1);
}

let problems = 0;
for (const [name, key] of Object.entries(KEYS)) {
  if (asked.length && !asked.includes(name)) continue;
  const value = (process.env[name] ?? "").trim();
  let status;
  if (!value) {
    status = key.required ? "MISSING: the app needs this" : "empty (optional, not used yet)";
    if (key.required) problems++;
  } else if (/\s|["']/.test(value)) {
    status = "PROBLEM: has spaces or quotes inside; paste the key alone";
    problems++;
  } else if (!key.looks.test(value)) {
    status = `set, but does not look like a ${key.label} key (${value.length} characters); check it was copied whole`;
    problems++;
  } else {
    status = `set, looks right (${value.length} characters)`;
  }
  console.log(`${key.label.padEnd(14)} ${name.padEnd(18)} ${status}`);
}
process.exit(problems ? 1 : 0);
