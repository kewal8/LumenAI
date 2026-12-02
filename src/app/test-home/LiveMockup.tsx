"use client";

import { useEffect, useState, type MouseEvent } from "react";
import { SCREENS } from "./screens";

const STEPS = ["Start a report", "Dictating", "Report ready", "Check before Finalize"] as const;
type Step = (typeof STEPS)[number];

// Fill the phone instead of the fixed 390 × 844 artboard.
const fit = (html: string) => html.replace("width: 390px; height: 844px;", "width: 100%; height: 100%;");

const screen = (theme: "dark" | "light", step: Step) =>
  fit(SCREENS.find((s) => s.theme === theme && s.title === step)!.html);

// Which control leads where. Matched on the button's label or its text.
function nextStep(step: Step, control: string): Step | "signed" | null {
  if (control === "Open menu") return "Start a report";
  switch (step) {
    case "Start a report":
      if (control.startsWith("Start")) return "Dictating";
      if (control.startsWith("Continue")) return "Report ready";
      return null;
    case "Dictating":
      return control.startsWith("Done") ? "Report ready" : null;
    case "Report ready":
      if (control.startsWith("Finalize") || control.startsWith("Validate")) return "Check before Finalize";
      if (control === "Dictate more") return "Dictating";
      return null;
    case "Check before Finalize":
      return control.startsWith("Add to impression") || control.startsWith("Keep as written") ? "signed" : null;
  }
}

export function LiveMockup({ theme = "auto" }: { theme?: "auto" | "light" }) {
  const [step, setStep] = useState<Step>("Start a report");
  const [toast, setToast] = useState<string | null>(null);

  useEffect(() => {
    if (!toast) return;
    const timer = setTimeout(() => setToast(null), 2600);
    return () => clearTimeout(timer);
  }, [toast]);

  function onClick(event: MouseEvent<HTMLDivElement>) {
    const control = (event.target as HTMLElement).closest("button, a");
    if (!control) return;
    event.preventDefault();
    const label = control.getAttribute("aria-label") ?? control.textContent?.replace(/\s+/g, " ").trim() ?? "";
    const next = nextStep(step, label);
    if (next === "signed") {
      setStep("Start a report");
      setToast("Report signed and saved");
    } else if (next) {
      setStep(next);
    }
  }

  return (
    <div className={theme === "light" ? "mock-stage mock-always-light" : "mock-stage"}>
      <style>{CSS}</style>
      <div className="mock-phone" onClick={onClick}>
        <div className="mock-dark" dangerouslySetInnerHTML={{ __html: screen("dark", step) }} />
        <div className="mock-light" dangerouslySetInnerHTML={{ __html: screen("light", step) }} />
        {toast && (
          <div role="status" className="mock-toast">
            {toast}
          </div>
        )}
      </div>
    </div>
  );
}

const CSS = `
.mock-stage{min-height:100dvh;display:grid;place-items:center;background:#0b0d0f}
.mock-phone{position:relative;width:100vw;height:100dvh;overflow:hidden}
.mock-dark,.mock-light{width:100%;height:100%}
.mock-phone button,.mock-phone a{cursor:pointer}
.mock-phone article ul{list-style:disc}
.mock-light{display:none}
.mock-always-light{background:#dfe3e3}
.mock-always-light .mock-dark{display:none}
.mock-always-light .mock-light{display:block}
@media (prefers-color-scheme: light){
  .mock-stage{background:#dfe3e3}
  .mock-dark{display:none}
  .mock-light{display:block}
}
@media (min-width: 600px){
  .mock-phone{width:390px;height:844px;border-radius:44px;box-shadow:0 0 0 10px #1d2124,0 40px 80px -30px rgba(0,0,0,.6)}
}
.mock-phone [aria-hidden="true"] > span{animation:mock-wave 1.1s ease-in-out infinite alternate}
.mock-phone [aria-hidden="true"] > span:nth-child(2n){animation-delay:-.4s}
.mock-phone [aria-hidden="true"] > span:nth-child(3n){animation-delay:-.7s}
@keyframes mock-wave{from{transform:scaleY(.45)}to{transform:scaleY(1)}}
@media (prefers-reduced-motion: reduce){.mock-phone [aria-hidden="true"] > span{animation:none}}
.mock-toast{position:absolute;left:16px;right:16px;top:16px;padding:14px 16px;border-radius:16px;background:#15803d;color:#fff;font:600 15px 'Hanken Grotesk',system-ui,sans-serif;box-shadow:0 12px 30px -12px rgba(0,0,0,.5)}
`;
