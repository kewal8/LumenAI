// Prints a page made by buildPrintHtml.
//
// The page is placed in the document itself and everything else is hidden on
// paper (see "Printing" in globals.css). A hidden frame must not be used for
// this: phone browsers ignore frame.print() and print the whole app instead,
// with its buttons lying over the findings.

const ROOT = "print-root";
const STYLE = "print-page-style";

let placed: string | null = null;
/** The page was put there by a Print button, not by the browser's own menu. */
let byButton = false;
let titleBefore: string | null = null;

/** Takes the printed page back out, once the person is using the app again. */
function clearPrintPage() {
  document.removeEventListener("pointerdown", clearPrintPage, true);
  document.removeEventListener("keydown", clearPrintPage, true);
  document.getElementById(ROOT)?.remove();
  document.getElementById(STYLE)?.remove();
  if (titleBefore !== null) document.title = titleBefore;
  titleBefore = null;
  placed = null;
  byButton = false;
}

/** Puts the page in the document, for paper only. */
function placePrintPage(html: string) {
  const root = document.getElementById(ROOT);
  if (root && placed === html) return root;
  const button = byButton;
  clearPrintPage();

  const page = new DOMParser().parseFromString(html, "text/html");
  const css = [...page.querySelectorAll("style")].map((style) => style.textContent ?? "").join("\n");

  // The paper size only works from the document's own styles, not from inside the shadow root.
  const paper = document.createElement("style");
  paper.id = STYLE;
  paper.textContent = "@page{size:A4;margin:0}";
  document.head.append(paper);

  // A shadow root keeps the app's styles off the report, so it looks the same as in a page of its own.
  const host = document.createElement("div");
  host.id = ROOT;
  host.setAttribute("aria-hidden", "true");
  const shadow = host.attachShadow({ mode: "open" });
  shadow.innerHTML = `<style>:host{all:initial;display:block;background:#fff;color:#000}\n${css}</style>${page.body.innerHTML}`;
  document.body.append(host);

  // A saved PDF is named after the document.
  titleBefore = document.title;
  if (page.title) document.title = page.title;
  placed = html;
  byButton = button;

  // Kept until the app is touched again. A phone builds its pages after print()
  // has returned, and again when the paper is changed, so afterprint is too early.
  document.addEventListener("pointerdown", clearPrintPage, true);
  document.addEventListener("keydown", clearPrintPage, true);
  return host;
}

/** Opens the print window for this page. False when the browser cannot print. */
export async function printPage(html: string) {
  if (typeof window.print !== "function") return false;
  const host = placePrintPage(html);
  // Letterhead and signature must be drawn before the pages are made.
  await Promise.all([...host.shadowRoot!.querySelectorAll("img")].map((image) => image.decode().catch(() => {})));
  // Touched while the images were being read: put it back.
  placePrintPage(html);
  byButton = true;
  window.print();
  return true;
}

/**
 * For a screen that holds a report: printing from the browser's own menu gives
 * the report too, never a picture of the app. `getHtml` returns null when the
 * report cannot be printed yet; the paper then says to use the Print button.
 * Returns a function that stops it.
 */
export function printInsteadOfScreen(getHtml: () => string | null) {
  const html = document.documentElement;
  html.setAttribute("data-print-report", "");
  const before = () => {
    const page = getHtml();
    if (page) placePrintPage(page);
    // Never an earlier version of the report; a page the Print button just placed stays.
    else if (!byButton) clearPrintPage();
  };
  window.addEventListener("beforeprint", before);
  return () => {
    window.removeEventListener("beforeprint", before);
    html.removeAttribute("data-print-report");
  };
}

export const CANNOT_PRINT = "This browser cannot print. Open Radmatic in Chrome or Safari and try again.";
