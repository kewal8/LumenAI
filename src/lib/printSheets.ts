// Lays a print page (buildPrintHtml) out as real A4 sheets, each with the
// letterhead's header at its top and footer at its bottom. Browsers do not
// agree on repeating them: Safari, and so every browser on an iPhone, prints
// the header once and the footer straight after the last line.

type Band = { top: number; bottom: number };

/** Every printed line, top to bottom, as the editor's page marks see them (PageBreaks.tsx). */
function lineBands(body: HTMLElement) {
  const rects: DOMRect[] = [];
  const walker = document.createTreeWalker(body, NodeFilter.SHOW_TEXT | NodeFilter.SHOW_ELEMENT);
  const range = document.createRange();
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    if (node.nodeType === Node.TEXT_NODE) {
      if (!node.textContent?.trim()) continue;
      range.selectNodeContents(node);
      rects.push(...range.getClientRects());
    } else if (node instanceof HTMLImageElement) rects.push(node.getBoundingClientRect());
  }
  const bands: Band[] = [];
  for (const rect of rects.filter((item) => item.height > 0).sort((a, b) => a.top - b.top)) {
    const last = bands.at(-1);
    if (last && rect.top < last.bottom - 1) last.bottom = Math.max(last.bottom, rect.bottom);
    else bands.push({ top: rect.top, bottom: rect.bottom });
  }
  return bands;
}

/** Where the line starting at `top` begins in the document. */
function startOfLine(body: HTMLElement, top: number): Range | null {
  const walker = document.createTreeWalker(body, NodeFilter.SHOW_TEXT | NodeFilter.SHOW_ELEMENT);
  const at = document.createRange();
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    if (node instanceof HTMLImageElement) {
      if (node.getBoundingClientRect().top < top - 1) continue;
      at.setStartBefore(node);
      at.collapse(true);
      return at;
    }
    if (node.nodeType !== Node.TEXT_NODE || !node.textContent?.trim()) continue;
    at.selectNodeContents(node);
    // Wholly above the line: no need to look at its letters.
    if (at.getBoundingClientRect().bottom <= top + 1) continue;
    const length = node.textContent.length;
    for (let index = 0; index < length; index++) {
      at.setStart(node, index);
      at.setEnd(node, index + 1);
      const rect = at.getClientRects()[0];
      if (!rect || rect.height === 0 || rect.top < top - 1) continue;
      at.collapse(true);
      return at;
    }
  }
  return null;
}

/** Takes everything from `at` on out of `body`. A block that starts there goes whole, leaving no empty bullet. */
function cutFrom(body: HTMLElement, at: Range) {
  let first: Node | null = at.startOffset === 0 ? at.startContainer : at.startContainer.childNodes[at.startOffset] ?? null;
  while (first && first.parentNode !== body && first.parentNode instanceof HTMLElement) {
    let before = first.previousSibling;
    while (before && !before.textContent?.trim() && !(before instanceof HTMLElement)) before = before.previousSibling;
    // The second line of something: the block is shared between the two sheets.
    if (before) break;
    first = first.parentNode;
  }
  if (first && first !== body) at.setStartBefore(first);

  const container = at.startContainer;
  const element = container instanceof HTMLElement ? container : container.parentElement;
  const item = element?.closest("li") ?? null;
  const list = element?.closest("ol") ?? null;
  // How many numbered items stay behind, so the numbers carry on.
  const kept =
    list && body.contains(list)
      ? [...list.children].filter((child) => at.comparePoint(child, 0) < 0 || child === item).length
      : 0;

  const rest = document.createRange();
  rest.setStart(at.startContainer, at.startOffset);
  rest.setEnd(body, body.childNodes.length);
  const part = rest.extractContents();

  const top = part.firstElementChild;
  // The rest of a bullet point has no bullet of its own.
  if (item && body.contains(item)) part.querySelector("li")?.style.setProperty("list-style", "none");
  if (list && kept && top?.tagName === "OL") {
    (top as HTMLOListElement).start = list.start + kept - (item && body.contains(item) ? 1 : 0);
  }
  // Space above a heading belongs between lines, not at the top of a sheet.
  if (top instanceof HTMLElement) top.style.setProperty("margin-top", "0", "important");
  return part;
}

/** Styles for the sheets; the report's own styles come with the page. */
export const SHEET_CSS = `
.sheet{position:relative;box-sizing:border-box;width:210mm;height:calc(297mm - 1px);overflow:hidden;background:#fff;break-after:page;break-inside:avoid;-webkit-text-size-adjust:100%;text-size-adjust:100%}
.sheet:last-child{break-after:auto}
.sheet img{display:block}
.sheet>.head img,.sheet>.foot img{width:100%;height:auto}
.sheet>.foot{position:absolute;left:0;right:0;bottom:0}
`;

/**
 * Turns `root`, holding a print page's table, into sheets. It must be laid out
 * on screen, with its images loaded. Left as it is when the letterhead leaves
 * no room for a report.
 */
export function layOutSheets(root: ShadowRoot) {
  const table = root.querySelector("table");
  const source = table?.querySelector<HTMLElement>(".body");
  if (!table || !source) return;
  const header = table.querySelector("thead img");
  const footer = table.querySelector("tfoot img");

  const newSheet = (content: Node) => {
    const sheet = document.createElement("div");
    sheet.className = "sheet";
    const head = document.createElement("div");
    head.className = "head";
    const body = document.createElement("div");
    body.className = "body";
    const foot = document.createElement("div");
    foot.className = "foot";
    if (header) head.append(header.cloneNode());
    if (footer) foot.append(footer.cloneNode());
    body.append(content);
    sheet.append(head, body, foot);
    return { sheet, body, foot };
  };

  const content = document.createDocumentFragment();
  content.append(...[...source.childNodes].map((node) => node.cloneNode(true)));
  const first = newSheet(content);
  table.before(first.sheet);

  // Measured in one long sheet, the lines stand where they will in print.
  const gap = getComputedStyle(first.body);
  const box = first.sheet.getBoundingClientRect();
  const bodyTop = first.body.getBoundingClientRect().top + parseFloat(gap.paddingTop);
  const room = box.bottom - first.foot.getBoundingClientRect().height - parseFloat(gap.paddingBottom) - bodyTop;
  if (room < box.height * 0.15) {
    first.sheet.remove();
    return;
  }

  const starts: Range[] = [];
  let end = bodyTop + room;
  for (const band of lineBands(first.body)) {
    // This line starts the next sheet; a line taller than a sheet cannot be helped.
    if (band.bottom <= end + 0.5 || band.bottom - band.top >= room) continue;
    const at = startOfLine(first.body, band.top);
    if (at) starts.push(at);
    end = band.top + room;
  }
  // From the last, so the places of the earlier ones do not move.
  for (const at of starts.reverse()) first.sheet.after(newSheet(cutFrom(first.body, at)).sheet);
  table.remove();
}
