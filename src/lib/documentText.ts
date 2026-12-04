"use client";

import { READ_FILE_BYTES } from "@/lib/assist";

// Turns a file the doctor picks (a history, a previous report) into text. A PDF
// with a text layer is read here in the browser; a scanned PDF or a picture is
// read by the AI. The file itself is never kept: only its text.

const MAX_PAGES = 30;

/** The text layer of a PDF, line by line. Empty for a scanned PDF. */
async function pdfText(data: ArrayBuffer): Promise<string> {
  const pdfjs = await import("pdfjs-dist");
  pdfjs.GlobalWorkerOptions.workerSrc = new URL("pdfjs-dist/build/pdf.worker.min.mjs", import.meta.url).toString();
  const pdf = await pdfjs.getDocument({ data: new Uint8Array(data) }).promise;
  const pages: string[] = [];
  for (let number = 1; number <= Math.min(pdf.numPages, MAX_PAGES); number++) {
    const page = await pdf.getPage(number);
    const content = await page.getTextContent();
    const lines: string[] = [];
    let line = "";
    for (const item of content.items) {
      if (!("str" in item)) continue;
      line += item.str;
      if (item.hasEOL) {
        lines.push(line.trimEnd());
        line = "";
      }
    }
    if (line.trim()) lines.push(line.trimEnd());
    pages.push(lines.join("\n"));
  }
  return pages.join("\n\n").replace(/\n{3,}/g, "\n\n").trim();
}

function base64(data: ArrayBuffer) {
  const bytes = new Uint8Array(data);
  let binary = "";
  for (let at = 0; at < bytes.length; at += 0x8000) binary += String.fromCharCode(...bytes.subarray(at, at + 0x8000));
  return btoa(binary);
}

export const DOCUMENT_ACCEPT = "application/pdf,image/png,image/jpeg,image/webp,.txt,text/plain";

/** The file's text, or throws an Error whose message can be shown to the doctor. */
export async function documentText(file: File): Promise<string> {
  if (file.size > READ_FILE_BYTES) throw new Error("This file is larger than 8 MB. Paste its text instead.");
  if (file.type === "text/plain" || /\.txt$/i.test(file.name)) return (await file.text()).trim();
  const data = await file.arrayBuffer();
  const isPdf = file.type === "application/pdf" || /\.pdf$/i.test(file.name);
  if (isPdf) {
    const text = await pdfText(data).catch(() => "");
    // A few characters is a scan with page numbers on it, not a text layer.
    if (text.replace(/\s/g, "").length > 40) return text;
  } else if (!/^image\/(png|jpeg|webp|gif)$/.test(file.type)) {
    throw new Error("Choose a PDF, a picture (PNG or JPG) or a text file.");
  }
  const response = await fetch("/api/assist/read", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ mediaType: isPdf ? "application/pdf" : file.type, data: base64(data) }),
  });
  const body = await response.json().catch(() => ({}));
  if (!response.ok || typeof body.text !== "string") throw new Error(body.error || "The file could not be read. Paste its text instead.");
  return body.text;
}
