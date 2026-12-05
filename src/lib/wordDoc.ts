import CFB from "cfb";

// Reads an old Word document (.doc, Word 97 to 2003) into simple HTML: one <p>
// per paragraph, with bold, italic, underline and alignment kept. Pictures,
// headers, footers and footnotes are left out, as they are no part of a template.
// The layout of the file is Microsoft's [MS-DOC] specification.

type Run = { start: number; end: number; bold: boolean; italic: boolean; underline: boolean };
type ParaRun = { start: number; end: number; align: "" | "center" | "right" | "justify" };

const u16 = (view: DataView, at: number) => view.getUint16(at, true);
const u32 = (view: DataView, at: number) => view.getUint32(at, true);

/** How many bytes a property's value takes, from the property's code. */
function operandSize(sprm: number, bytes: Uint8Array, at: number) {
  switch ((sprm >> 13) & 7) {
    case 0:
    case 1:
      return 1;
    case 2:
    case 4:
    case 5:
      return 2;
    case 3:
      return 4;
    case 7:
      return 3;
    default:
      // Variable: the first byte says how long. Two properties use two bytes for it.
      if (sprm === 0xd608) return 2 + (bytes[at] | (bytes[at + 1] << 8)) - 1;
      if (sprm === 0xc615 && bytes[at] === 255) return 1 + bytes[at];
      return 1 + bytes[at];
  }
}

/** Calls `visit` with each property code and the offset of its value. */
function eachSprm(bytes: Uint8Array, from: number, to: number, visit: (sprm: number, at: number) => void) {
  let at = from;
  while (at + 2 <= to) {
    const sprm = bytes[at] | (bytes[at + 1] << 8);
    at += 2;
    const size = operandSize(sprm, bytes, at);
    if (at + size > to) break;
    visit(sprm, at);
    at += size;
  }
}

/** Bold, italic, underline: 1 on, 0 off; 0x81 is "opposite of the style", which here is plain. */
const toggle = (value: number) => value === 1 || value === 0x81;

function characterRuns(word: Uint8Array, wordView: DataView, table: DataView, fc: number, lcb: number): Run[] {
  const runs: Run[] = [];
  if (!lcb) return runs;
  const count = (lcb - 4) / 8;
  for (let index = 0; index < count; index++) {
    const page = (u32(table, fc + (count + 1) * 4 + index * 4) & 0x3fffff) * 512;
    if (page + 512 > word.length) continue;
    const crun = word[page + 511];
    for (let run = 0; run < crun; run++) {
      const start = u32(wordView, page + run * 4);
      const end = u32(wordView, page + (run + 1) * 4);
      const offset = word[page + (crun + 1) * 4 + run] * 2;
      const props = { bold: false, italic: false, underline: false };
      if (offset) {
        const size = word[page + offset];
        eachSprm(word, page + offset + 1, page + offset + 1 + size, (sprm, at) => {
          if (sprm === 0x0835) props.bold = toggle(word[at]);
          else if (sprm === 0x0836) props.italic = toggle(word[at]);
          else if (sprm === 0x2a3e) props.underline = word[at] !== 0;
        });
      }
      runs.push({ start, end, ...props });
    }
  }
  return runs.sort((a, b) => a.start - b.start);
}

function paragraphRuns(word: Uint8Array, wordView: DataView, table: DataView, fc: number, lcb: number): ParaRun[] {
  const runs: ParaRun[] = [];
  if (!lcb) return runs;
  const count = (lcb - 4) / 8;
  for (let index = 0; index < count; index++) {
    const page = (u32(table, fc + (count + 1) * 4 + index * 4) & 0x3fffff) * 512;
    if (page + 512 > word.length) continue;
    const cpara = word[page + 511];
    for (let run = 0; run < cpara; run++) {
      const start = u32(wordView, page + run * 4);
      const end = u32(wordView, page + (run + 1) * 4);
      const offset = word[page + (cpara + 1) * 4 + run * 13] * 2;
      let align: ParaRun["align"] = "";
      if (offset) {
        let size = word[page + offset];
        let from = page + offset + 1;
        if (size === 0) {
          size = word[from] * 2;
          from += 1;
        } else {
          size = size * 2 - 1;
        }
        // The first two bytes are the paragraph's style; its own properties follow.
        eachSprm(word, from + 2, from + size, (sprm, at) => {
          if (sprm === 0x2403 || sprm === 0x2461) {
            align = (["", "center", "right", "justify"] as const)[word[at]] ?? "";
          }
        });
      }
      runs.push({ start, end, align });
    }
  }
  return runs.sort((a, b) => a.start - b.start);
}

/** The run that holds byte `fc`, searching from `hint` onward (characters are read in order). */
function find<T extends { start: number; end: number }>(runs: T[], fc: number, hint: { at: number }): T | null {
  if (hint.at >= runs.length || runs[hint.at].start > fc) hint.at = 0;
  for (let index = hint.at; index < runs.length; index++) {
    if (fc >= runs[index].start && fc < runs[index].end) {
      hint.at = index;
      return runs[index];
    }
  }
  return null;
}

const escape = (text: string) => text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

/** The document's main text as HTML, or throws if the file is not a Word 97–2003 document. */
export function docToHtml(data: ArrayBuffer): string {
  const container = CFB.read(new Uint8Array(data), { type: "array" });
  const stream = (name: string) => {
    const found = CFB.find(container, name);
    return found?.content ? Uint8Array.from(found.content as ArrayLike<number>) : null;
  };
  const word = stream("WordDocument");
  if (!word) throw new Error("Not a Word document.");
  const wordView = new DataView(word.buffer, word.byteOffset, word.byteLength);
  if (u16(wordView, 0) !== 0xa5ec) throw new Error("Not a Word document.");
  const flags = u16(wordView, 0x0a);
  if (flags & 0x0100) throw new Error("This document is locked with a password.");
  const tableBytes = stream(flags & 0x0200 ? "1Table" : "0Table");
  if (!tableBytes) throw new Error("Not a Word document.");
  const table = new DataView(tableBytes.buffer, tableBytes.byteOffset, tableBytes.byteLength);

  const ccpText = u32(wordView, 0x4c);
  const fcClx = u32(wordView, 0x1a2);
  const chars = characterRuns(word, wordView, table, u32(wordView, 0xfa), u32(wordView, 0xfe));
  const paras = paragraphRuns(word, wordView, table, u32(wordView, 0x102), u32(wordView, 0x106));

  // The piece table: where each stretch of text sits in the file, and whether it is one byte a character.
  let at = fcClx;
  while (tableBytes[at] === 0x01) at += 3 + u16(table, at + 1);
  if (tableBytes[at] !== 0x02) throw new Error("This document could not be read.");
  const lcb = u32(table, at + 1);
  const plc = at + 5;
  const pieces = (lcb - 4) / 12;
  const ansi = new TextDecoder("windows-1252");

  const paragraphs: string[] = [];
  let html = "";
  let open = { bold: false, italic: false, underline: false };
  let align: ParaRun["align"] = "";
  // Inside a field (such as a page number): only its shown result is kept.
  const field: ("code" | "result")[] = [];
  const charHint = { at: 0 };
  const paraHint = { at: 0 };

  const close = () => (open.underline ? "</u>" : "") + (open.italic ? "</em>" : "") + (open.bold ? "</strong>" : "");
  const endParagraph = () => {
    html += close();
    open = { bold: false, italic: false, underline: false };
    paragraphs.push(`<p${align ? ` style="text-align: ${align}"` : ""}>${html}</p>`);
    html = "";
  };

  for (let piece = 0; piece < pieces; piece++) {
    const cpStart = u32(table, plc + piece * 4);
    const cpEnd = Math.min(u32(table, plc + (piece + 1) * 4), ccpText);
    if (cpStart >= ccpText) break;
    const pcd = plc + (pieces + 1) * 4 + piece * 8;
    const raw = u32(table, pcd + 2);
    const compressed = (raw & 0x40000000) !== 0;
    const base = compressed ? (raw & 0x3fffffff) / 2 : raw;
    for (let cp = cpStart; cp < cpEnd; cp++) {
      const fc = compressed ? base + (cp - cpStart) : base + (cp - cpStart) * 2;
      if (fc + (compressed ? 1 : 2) > word.length) break;
      const code = compressed ? word[fc] : u16(wordView, fc);
      if (code === 0x13) {
        field.push("code");
        continue;
      }
      if (code === 0x14) {
        if (field.length) field[field.length - 1] = "result";
        continue;
      }
      if (code === 0x15) {
        field.pop();
        continue;
      }
      if (field.includes("code")) continue;

      const para = find(paras, fc, paraHint);
      if (para) align = para.align;
      if (code === 0x0d || code === 0x07 || code === 0x0c) {
        endParagraph();
        continue;
      }
      if (code === 0x0b) {
        html += "<br>";
        continue;
      }
      // Pictures, drawings, footnote marks and other placeholders.
      if (code < 0x20 && code !== 0x09) continue;

      const run = find(chars, fc, charHint);
      const want = { bold: run?.bold ?? false, italic: run?.italic ?? false, underline: run?.underline ?? false };
      if (want.bold !== open.bold || want.italic !== open.italic || want.underline !== open.underline) {
        html += close();
        html += (want.bold ? "<strong>" : "") + (want.italic ? "<em>" : "") + (want.underline ? "<u>" : "");
        open = want;
      }
      const text =
        code === 0x09
          ? "\t"
          : code === 0xa0
            ? " "
            : compressed
              ? ansi.decode(new Uint8Array([code]))
              : String.fromCharCode(code);
      html += escape(text);
    }
  }
  if (html) endParagraph();
  return paragraphs.join("");
}
