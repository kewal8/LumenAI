"use client";

import { Popover } from "@base-ui/react/popover";
import {
  ArrowClockwise,
  ArrowCounterClockwise,
  DotsThree,
  Eraser,
  ListBullets,
  ListNumbers,
  MagnifyingGlassMinus,
  MagnifyingGlassPlus,
  Minus,
  Plus,
  TextAlignCenter,
  TextAlignJustify,
  TextAlignLeft,
  TextAlignRight,
  TextB,
  TextItalic,
  TextUnderline,
} from "@phosphor-icons/react";
import { EditorContent, useEditor, useEditorState, type Editor } from "@tiptap/react";
import { A4, PAGE_MARGIN, PageBreaks } from "./PageBreaks";
import { useEffect, useImperativeHandle, useState, useSyncExternalStore } from "react";
import { Select } from "@/components/app/ui";
import { Tip } from "@/components/Tip";
import type { DocNode, PatchPlan } from "@/lib/reportDoc";
import { PASTE_FONTS, type PasteProfile } from "@/lib/reportFormat";
import { EDITOR_EXTENSIONS } from "./extensions";
import { applyPatchToEditor, removeEmptyLines, restoreReport, snapshotReport, type ReportSnap } from "./reportLines";
import { SpellCheck, type SpellTarget } from "./spelling/SpellCheck";
import { SpellMenu } from "./spelling/SpellMenu";
import { fixText, readLines } from "./textFixes";
import "./editor.css";

export type ReportEditorHandle = {
  /** Writes a dictation into the document. */
  applyPatch: (plan: PatchPlan) => void;
  getDoc: () => DocNode;
  /** The text of each paragraph, for the spelling and grammar check. */
  getLines: () => string[];
  /** Applies one accepted fix; false when that text is no longer there. */
  fixText: (line: number, find: string, replace: string) => boolean;
  /** Every report line and the impression as they stand, for reviewing what the AI changed. */
  snapshot: () => ReportSnap | null;
  /** Takes out lines left empty, so the report closes up; how many went. */
  removeEmptyLines: () => number;
  /** Puts chosen lines back; lines edited since are left alone and counted as skipped. */
  restore: (...args: Parameters<typeof restoreReport> extends [unknown, ...infer Rest] ? Rest : never) => { done: number; skipped: number };
};

const SIZES = [8, 9, 10, 11, 12, 14, 16, 18, 20, 24];
const TEXT_COLOURS = [
  { name: "Black", value: null, swatch: "#000000" },
  { name: "Red", value: "#b3261e", swatch: "#b3261e" },
  { name: "Blue", value: "#1a4fb5", swatch: "#1a4fb5" },
  { name: "Green", value: "#1b6e3c", swatch: "#1b6e3c" },
  { name: "Orange", value: "#a85400", swatch: "#a85400" },
  { name: "Purple", value: "#63399a", swatch: "#63399a" },
];
const HIGHLIGHTS = [
  { name: "No highlight", value: null, swatch: "#ffffff" },
  { name: "Yellow", value: "#fff3a3", swatch: "#fff3a3" },
  { name: "Green", value: "#c9f2c7", swatch: "#c9f2c7" },
  { name: "Pink", value: "#ffd1dc", swatch: "#ffd1dc" },
  { name: "Blue", value: "#cfe8ff", swatch: "#cfe8ff" },
];

// Zoom is a reading comfort setting, remembered on this computer only.
const ZOOM_KEY = "lumenai-report-zoom";
/** The least the sheet shrinks to fit a tight screen, as a share of the chosen zoom. */
const MIN_FIT = 0.85;
const ZOOM_STEPS = [80, 90, 100, 110, 120, 135, 150, 175];
const DEFAULT_ZOOM = 120;
const zoomListeners = new Set<() => void>();

function readZoom() {
  try {
    const stored = Number(localStorage.getItem(ZOOM_KEY));
    return ZOOM_STEPS.includes(stored) ? stored : DEFAULT_ZOOM;
  } catch {
    return DEFAULT_ZOOM;
  }
}

function writeZoom(value: number) {
  try {
    localStorage.setItem(ZOOM_KEY, String(value));
  } catch {
    // Not remembered next time; applies for this visit through the listeners.
  }
  zoomListeners.forEach((listener) => listener());
}

function useZoom() {
  return useSyncExternalStore(
    (listener) => {
      zoomListeners.add(listener);
      return () => zoomListeners.delete(listener);
    },
    readZoom,
    () => DEFAULT_ZOOM,
  );
}

function ToolButton({
  label,
  active = false,
  disabled = false,
  small = false,
  onClick,
  children,
}: {
  label: string;
  active?: boolean;
  /** Smaller, for use inside a joined control such as the text size. */
  small?: boolean;
  disabled?: boolean;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <Tip label={label}>
      <button
        type="button"
        aria-label={label}
        aria-pressed={active}
        disabled={disabled}
        // Keeps the selection in the report while the button is pressed.
        onMouseDown={(event) => event.preventDefault()}
        onClick={onClick}
        // Quiet by design: the report is what the eye should go to, not the tools.
        className={`grid shrink-0 place-items-center rounded-full transition-colors disabled:opacity-35 ${
          small ? "h-8 w-8 [&>svg]:h-3.5 [&>svg]:w-3.5" : "h-9 w-9 [&>svg]:h-[1.1rem] [&>svg]:w-[1.1rem]"
        } ${
          active ? "bg-teal/[0.12] text-teal-deep" : "text-ink-soft hover:bg-ink/[0.06] hover:text-ink"
        }`}
      >
        {children}
      </button>
    </Tip>
  );
}

function Divider() {
  // Clear room either side, so each group reads as its own set of tools.
  return <span aria-hidden="true" className="mx-2.5 h-5 w-px shrink-0 bg-ink/15" />;
}

function Swatches({
  label,
  options,
  current,
  onPick,
}: {
  label: string;
  options: { name: string; value: string | null; swatch: string }[];
  current: string | null;
  onPick: (value: string | null) => void;
}) {
  return (
    <div className="flex flex-col gap-1.5">
      <p className="text-[0.85rem] font-semibold text-ink-soft">{label}</p>
      <div className="flex gap-1.5">
        {options.map((option) => (
          <button
            type="button"
            key={option.name}
            title={option.name}
            aria-label={`${label}: ${option.name}`}
            aria-pressed={(current ?? null) === option.value}
            onMouseDown={(event) => event.preventDefault()}
            onClick={() => onPick(option.value)}
            className={`h-8 w-8 rounded-full border-2 transition-transform hover:scale-110 ${
              (current ?? null) === option.value ? "border-ink" : "border-ink/25"
            }`}
            style={{ backgroundColor: option.swatch }}
          />
        ))}
      </div>
    </div>
  );
}

/** Tools used now and then: text colour, highlight and zoom, kept out of the main row. */
function MoreTools({
  editor,
  colour,
  highlight,
  zoom,
  onZoom,
}: {
  editor: Editor;
  colour: string | null;
  highlight: string | null;
  zoom: number;
  onZoom: (direction: 1 | -1) => void;
}) {
  return (
    <Popover.Root>
      <Tip label="More: colour, highlight, zoom">
        <Popover.Trigger
          aria-label="More tools: colour, highlight, zoom"
          onMouseDown={(event) => event.preventDefault()}
          className="grid h-9 w-9 shrink-0 place-items-center rounded-full text-ink-soft transition-colors hover:bg-ink/[0.06] hover:text-ink data-[popup-open]:bg-ink/[0.08] data-[popup-open]:text-ink"
        >
          <DotsThree weight="bold" className="h-5 w-5" />
        </Popover.Trigger>
      </Tip>
      <Popover.Portal>
        <Popover.Positioner side="bottom" align="end" sideOffset={8} className="z-50">
          <Popover.Popup className="app-layer flex flex-col gap-4 rounded-3xl border border-ink/20 bg-surface p-4 shadow-[0_18px_50px_-18px_rgb(6_17_15/0.45)] outline-none">
            <Swatches
              label="Text colour"
              options={TEXT_COLOURS}
              current={colour}
              onPick={(value) =>
                value ? editor.chain().focus().setColor(value).run() : editor.chain().focus().unsetColor().run()
              }
            />
            <Swatches
              label="Highlight"
              options={HIGHLIGHTS}
              current={highlight}
              onPick={(value) =>
                value
                  ? editor.chain().focus().setHighlight({ color: value }).run()
                  : editor.chain().focus().unsetHighlight().run()
              }
            />
            <div className="flex flex-col gap-1.5">
              <p className="text-[0.85rem] font-semibold text-ink-soft">Zoom</p>
              <div className="flex items-center gap-1">
                <ToolButton label="Zoom out" disabled={zoom <= ZOOM_STEPS[0]} onClick={() => onZoom(-1)}>
                  <MagnifyingGlassMinus weight="bold" />
                </ToolButton>
                <span
                  aria-label={`Zoom ${zoom} percent`}
                  className="grid h-9 min-w-12 place-items-center text-[0.95rem] font-semibold tabular-nums"
                >
                  {zoom}%
                </span>
                <ToolButton
                  label="Zoom in"
                  disabled={zoom >= ZOOM_STEPS[ZOOM_STEPS.length - 1]}
                  onClick={() => onZoom(1)}
                >
                  <MagnifyingGlassPlus weight="bold" />
                </ToolButton>
              </div>
            </div>
          </Popover.Popup>
        </Popover.Positioner>
      </Popover.Portal>
    </Popover.Root>
  );
}

/** Runs a formatting command on the selection, or on the whole report when nothing is selected. */
function onSelectionOrAll(editor: Editor, run: (chain: ReturnType<Editor["chain"]>) => ReturnType<Editor["chain"]>) {
  const { from, to, empty } = editor.state.selection;
  if (!empty) {
    run(editor.chain().focus()).run();
    return;
  }
  run(editor.chain().focus().selectAll()).setTextSelection({ from, to }).run();
}

function Toolbar({ editor, profile, flat = false }: { editor: Editor; profile: PasteProfile; flat?: boolean }) {
  const zoom = useZoom();
  const state = useEditorState({
    editor,
    selector: ({ editor: current }) => {
      const style = current.getAttributes("textStyle");
      return {
        canUndo: current.can().undo(),
        canRedo: current.can().redo(),
        bold: current.isActive("bold"),
        italic: current.isActive("italic"),
        underline: current.isActive("underline"),
        bullets: current.isActive("bulletList"),
        numbers: current.isActive("orderedList"),
        align:
          ["center", "right", "justify"].find((value) => current.isActive({ textAlign: value })) ?? "left",
        font: (style.fontFamily as string | undefined) ?? profile.font,
        size: parseInt((style.fontSize as string | undefined) ?? "", 10) || profile.size,
        colour: (style.color as string | undefined) ?? null,
        highlight: (current.getAttributes("highlight").color as string | undefined) ?? null,
      };
    },
  });

  const step = (direction: 1 | -1) => {
    const index = SIZES.findIndex((size) => size >= state.size);
    const next = SIZES[Math.min(Math.max((index === -1 ? SIZES.length - 1 : index) + direction, 0), SIZES.length - 1)];
    onSelectionOrAll(editor, (chain) => chain.setFontSize(`${next}pt`));
  };
  const zoomStep = (direction: 1 | -1) => {
    const index = ZOOM_STEPS.indexOf(zoom);
    writeZoom(ZOOM_STEPS[Math.min(Math.max(index + direction, 0), ZOOM_STEPS.length - 1)]);
  };

  return (
    <div
      role="toolbar"
      aria-label="Report formatting"
      // Flat (inside a card): always one row, scrolling sideways on a narrow
      // screen, so the report below never jumps when the window is resized.
      className={`flex items-center gap-0.5 ${
        flat
          ? "flex-nowrap overflow-x-auto [scrollbar-width:thin]"
          : "flex-wrap rounded-[1.75rem] border border-ink/30 bg-surface px-2 py-1.5"
      }`}
    >
      <ToolButton label="Undo" disabled={!state.canUndo} onClick={() => editor.chain().focus().undo().run()}>
        <ArrowCounterClockwise weight="bold" />
      </ToolButton>
      <ToolButton label="Redo" disabled={!state.canRedo} onClick={() => editor.chain().focus().redo().run()}>
        <ArrowClockwise weight="bold" />
      </ToolButton>
      <Divider />

      <Select
        aria-label="Font"
        value={state.font}
        onChange={(event) => onSelectionOrAll(editor, (chain) => chain.setFontFamily(event.target.value))}
        // A soft filled pill, matching the size control beside it.
        className="!h-9 !w-[9.25rem] !border-transparent !bg-ink/[0.045] !pl-3.5 !pr-9 !text-[0.92rem] !text-ink hover:!bg-ink/[0.08] focus-visible:!border-teal"
      >
        {PASTE_FONTS.map((font) => (
          <option key={font}>{font}</option>
        ))}
      </Select>
      {/* Text size: one joined pill, so minus, size and plus read as a single control. */}
      <span className="ml-2 flex h-9 shrink-0 items-center rounded-full bg-ink/[0.045] px-0.5">
        <ToolButton label="Smaller text" small disabled={state.size <= SIZES[0]} onClick={() => step(-1)}>
          <Minus weight="bold" />
        </ToolButton>
        <span
          aria-label={`Text size ${state.size} points`}
          className="grid min-w-7 place-items-center text-[0.92rem] font-semibold tabular-nums text-ink"
        >
          {state.size}
        </span>
        <ToolButton label="Larger text" small disabled={state.size >= SIZES[SIZES.length - 1]} onClick={() => step(1)}>
          <Plus weight="bold" />
        </ToolButton>
      </span>
      <Divider />

      <ToolButton label="Bold" active={state.bold} onClick={() => editor.chain().focus().toggleBold().run()}>
        <TextB weight="bold" />
      </ToolButton>
      <ToolButton label="Italic" active={state.italic} onClick={() => editor.chain().focus().toggleItalic().run()}>
        <TextItalic weight="bold" />
      </ToolButton>
      <ToolButton
        label="Underline"
        active={state.underline}
        onClick={() => editor.chain().focus().toggleUnderline().run()}
      >
        <TextUnderline weight="bold" />
      </ToolButton>
      <Divider />

      {(
        [
          ["left", "Align left", <TextAlignLeft key="l" weight="bold" />],
          ["center", "Centre", <TextAlignCenter key="c" weight="bold" />],
          ["right", "Align right", <TextAlignRight key="r" weight="bold" />],
          ["justify", "Justify", <TextAlignJustify key="j" weight="bold" />],
        ] as const
      ).map(([value, label, icon]) => (
        <ToolButton
          key={value}
          label={label}
          active={state.align === value}
          onClick={() => editor.chain().focus().setTextAlign(value).run()}
        >
          {icon}
        </ToolButton>
      ))}
      <Divider />

      <ToolButton
        label="Bullet list"
        active={state.bullets}
        onClick={() => editor.chain().focus().toggleBulletList().run()}
      >
        <ListBullets weight="bold" />
      </ToolButton>
      <ToolButton
        label="Numbered list"
        active={state.numbers}
        onClick={() => editor.chain().focus().toggleOrderedList().run()}
      >
        <ListNumbers weight="bold" />
      </ToolButton>
      <ToolButton
        label="Remove formatting"
        onClick={() => editor.chain().focus().unsetAllMarks().unsetTextAlign().run()}
      >
        <Eraser weight="bold" />
      </ToolButton>
      <Divider />

      <MoreTools
        editor={editor}
        colour={state.colour}
        highlight={state.highlight}
        zoom={zoom}
        onZoom={zoomStep}
      />
    </div>
  );
}

/**
 * The report as an editable document with a formatting toolbar. Dictation
 * updates are written in through the handle; everything typed or formatted is
 * reported through `onChange`.
 */
export function ReportEditor({
  ref,
  initialDoc,
  profile,
  onChange,
  variant = "card",
  pageHeightMm,
  overlay,
  footer,
  phoneToolbar = true,
}: {
  ref?: React.Ref<ReportEditorHandle>;
  initialDoc: DocNode;
  profile: PasteProfile;
  onChange?: (doc: DocNode) => void;
  /** Drawn alongside the editor once it exists, such as the Speak button at the cursor. */
  overlay?: (editor: Editor) => React.ReactNode;
  /** Shown under the report on the same sheet and not editable, such as the sign-off. */
  footer?: React.ReactNode;
  /**
   * "card": the editor draws its own toolbar pill and sheet.
   * "embedded": it fills a card someone else drew; the toolbar is a flat strip
   * and the report scrolls underneath it.
   */
  variant?: "card" | "embedded";
  /**
   * Report height per printed A4 page, in millimetres. When given, the sheet
   * takes the printed text width and shows where each page will end.
   */
  pageHeightMm?: number;
  /** False hides the formatting strip on a phone, where the report is spoken rather than typed. */
  phoneToolbar?: boolean;
}) {
  const zoom = useZoom();
  // The sheet, for measuring where pages end; state so the breaks draw once it exists.
  const [sheet, setSheet] = useState<HTMLDivElement | null>(null);
  // Room for the sheet, measured so it can give way a little on a tight screen.
  const [scroller, setScroller] = useState<HTMLDivElement | null>(null);
  const [room, setRoom] = useState(0);
  useEffect(() => {
    if (!scroller || !pageHeightMm) return;
    const observer = new ResizeObserver(([entry]) => setRoom(entry.contentRect.width));
    observer.observe(scroller);
    return () => observer.disconnect();
  }, [scroller, pageHeightMm]);
  // The printed text width in CSS pixels (96 to the inch), plus the 0.6em lines pad on each side.
  const sheetWidth = ((A4.width - 2 * A4.side) / 25.4) * 96 + 1.2 * profile.size * (4 / 3);
  // When the room is only a little short (an ordinary laptop), the sheet gives
  // way slightly so no sideways scrolling is needed. It never goes below 85% of
  // the chosen zoom: on a narrower screen it keeps that size and is scrolled
  // sideways inside its own area, instead of shrinking until it cannot be read.
  const chosen = zoom / 100;
  const fit = (room - 2 * PAGE_MARGIN) / sheetWidth;
  const scale = pageHeightMm && room > 0 ? Math.min(chosen, Math.max(fit, chosen * MIN_FIT)) : chosen;
  const [misspelt, setMisspelt] = useState<SpellTarget | null>(null);
  const editor = useEditor({
    // The page is rendered on the server first; the editor starts in the browser.
    immediatelyRender: false,
    extensions: [...EDITOR_EXTENSIONS, SpellCheck.configure({ onMenu: setMisspelt })],
    content: initialDoc,
    editorProps: {
      // Our own check knows radiology words; the browser's would underline them.
      attributes: { class: "report-doc", "aria-label": "Report", spellcheck: "false" },
    },
    onUpdate: ({ editor: current }) => onChange?.(current.getJSON() as DocNode),
  });

  useImperativeHandle(
    ref,
    () => ({
      applyPatch: (plan) => {
        if (editor) applyPatchToEditor(editor, plan);
      },
      getDoc: () => (editor?.getJSON() as DocNode | undefined) ?? initialDoc,
      getLines: () => (editor ? readLines(editor) : []),
      fixText: (line, find, replace) => (editor ? fixText(editor, line, find, replace) : false),
      snapshot: () => (editor ? snapshotReport(editor) : null),
      removeEmptyLines: () => (editor ? removeEmptyLines(editor) : 0),
      restore: (lines, impression) => (editor ? restoreReport(editor, lines, impression) : { done: 0, skipped: lines.length }),
    }),
    [editor, initialDoc],
  );

  if (variant === "embedded") {
    return (
      <div className="flex min-h-0 flex-1 flex-col">
        {editor && (
          <div className={`shrink-0 border-b border-line bg-ink/[0.025] px-3 py-1.5 ${phoneToolbar ? "" : "max-lg:hidden"}`}>
            <Toolbar editor={editor} profile={profile} flat />
          </div>
        )}
        <div ref={setScroller} className="min-h-0 flex-1 overflow-auto overscroll-contain">
          {/* As wide as the sheet needs, so the space around it scrolls with it.
              A margin each side holds the page labels, as on a printed sheet. */}
          <div
            className={`min-w-full py-9 ${pageHeightMm ? "w-max" : "max-lg:!px-3 max-lg:pb-4 max-lg:pt-1"}`}
            style={{ paddingInline: pageHeightMm ? PAGE_MARGIN : 24 }}
          >
            {/* On a phone the report is a white sheet of paper on the grey screen. */}
            <div
              ref={setSheet}
              className={`relative mx-auto ${
                pageHeightMm
                  ? ""
                  : "max-w-[46rem] max-lg:rounded-[22px] max-lg:border max-lg:border-line max-lg:bg-surface max-lg:px-5 max-lg:py-6 max-lg:shadow-[0_10px_30px_-18px_rgb(11_31_29/0.3)]"
              }`}
              style={{
                fontFamily: `'${profile.font}', Arial, sans-serif`,
                fontSize: `${profile.size}pt`,
                zoom: scale,
                // The printed text width; lines here pad 0.6em each side, which print does not.
                ...(pageHeightMm ? { width: sheetWidth } : {}),
              }}
            >
              <EditorContent editor={editor} />
              {footer}
              {editor && pageHeightMm && <PageBreaks editor={editor} column={sheet} heightMm={pageHeightMm} />}
            </div>
          </div>
        </div>
        {editor && overlay?.(editor)}
        {editor && <SpellMenu editor={editor} target={misspelt} onClose={() => setMisspelt(null)} />}
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-4">
      {editor && (
        <div className="sticky top-0 z-10">
          <Toolbar editor={editor} profile={profile} />
        </div>
      )}
      <div
        className="rounded-3xl border border-ink/25 bg-surface px-5 py-7 shadow-[0_1px_2px_rgb(15_38_36/0.06)] sm:px-9 sm:py-9"
        style={{ fontFamily: `'${profile.font}', Arial, sans-serif`, fontSize: `${profile.size}pt`, zoom: zoom / 100 }}
      >
        <EditorContent editor={editor} />
        {footer}
      </div>
      {editor && overlay?.(editor)}
      {editor && <SpellMenu editor={editor} target={misspelt} onClose={() => setMisspelt(null)} />}
    </div>
  );
}
