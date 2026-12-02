// Prints a page made by buildPrintHtml.
//
// The page is placed in the document itself and everything else is hidden on
// paper (see "Printing" in globals.css). A hidden frame must not be used for
// this: phone browsers ignore frame.print() and print the whole app instead,
// with its buttons lying over the findings.

import { SHEET_CSS, layOutSheets } from "./printSheets";

const ROOT = "print-root";
const STYLE = "print-page-style";

let placed: string | null = null;
/** The page was put there by a Print button, not by the browser's own menu. */
let byButton = false;
let titleBefore: string | null = null;
/** Letterhead and signature images held ready, so a page using them has them at once. */
const ready = new Map<string, HTMLImageElement>();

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
  shadow.innerHTML = `<style>:host{all:initial;display:block;background:#fff;color:#000}\n${css}${SHEET_CSS}</style>${page.body.innerHTML}`;
  document.body.append(host);

  // A saved PDF is named after the document.
  titleBefore = document.title;
  if (page.title) document.title = page.title;
  placed = html;

  // Kept until the app is touched again. A phone builds its pages after print()
  // has returned, and again when the paper is changed, so afterprint is too early.
  document.addEventListener("pointerdown", clearPrintPage, true);
  document.addEventListener("keydown", clearPrintPage, true);
  return host;
}

/** Sheets the placed page, once its images have their size. False while one has not loaded. */
function sheetPrintPage(host: HTMLElement) {
  const root = host.shadowRoot!;
  if (!root.querySelector("table")) return true;
  if ([...root.querySelectorAll("img")].some((image) => !image.complete)) return false;
  host.setAttribute("data-measuring", "");
  layOutSheets(root);
  host.removeAttribute("data-measuring");
  return true;
}

/** Opens the print window for this page. False when the browser cannot print. */
export async function printPage(html: string) {
  if (typeof window.print !== "function") return false;
  const drawn = (host: HTMLElement) =>
    Promise.all([...host.shadowRoot!.querySelectorAll("img")].map((image) => image.decode().catch(() => {})));
  // Letterhead and signature must be drawn before the pages are made.
  await drawn(placePrintPage(html));
  // Touched while the images were being read: put back.
  const host = placePrintPage(html);
  sheetPrintPage(host);
  await drawn(host);
  // Touched again: the images are ready now, so this one cannot be interrupted.
  if (!host.isConnected) sheetPrintPage(placePrintPage(html));
  byButton = true;
  window.print();
  return true;
}

/**
 * For a screen that holds a report: printing from the browser's own menu gives
 * the report too, never a picture of the app. `getHtml` returns null when the
 * report cannot be printed yet; the paper then says to use the Print button.
 * `images` are the ones it uses, kept loaded: the browser's menu does not wait.
 * Returns a function that stops it.
 */
export function printInsteadOfScreen(getHtml: () => string | null, images: (string | null)[] = []) {
  for (const src of ready.keys()) if (!images.includes(src)) ready.delete(src);
  for (const src of images) {
    if (!src || ready.has(src)) continue;
    const image = new Image();
    image.src = src;
    image.decode().catch(() => {});
    ready.set(src, image);
  }
  const html = document.documentElement;
  html.setAttribute("data-print-report", "");
  const before = () => {
    // The Print button's own page is in place.
    if (byButton) return;
    const page = getHtml();
    // Without the letterhead's images it is not the doctor's report, and an earlier
    // version is never printed: the paper says to use the Print button.
    if (!page || !sheetPrintPage(placePrintPage(page))) clearPrintPage();
  };
  window.addEventListener("beforeprint", before);
  return () => {
    window.removeEventListener("beforeprint", before);
    html.removeAttribute("data-print-report");
  };
}

export const CANNOT_PRINT = "This browser cannot print. Open Radmatic in Chrome or Safari and try again.";
