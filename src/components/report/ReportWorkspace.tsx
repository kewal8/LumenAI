"use client";

import { Spinner } from "@/components/Spinner";
import { CANNOT_PRINT, printInsteadOfScreen, printPage } from "@/lib/printPage";
import { toast } from "@/components/Toast";
import { Dialog } from "@base-ui/react/dialog";
import {
  ArrowsClockwise,
  CaretDown,
  Check,
  CheckCircle,
  Circle,
  CircleNotch,
  Copy,
  CursorText,
  PauseCircle,
  DotsSixVertical,
  FloppyDisk,
  CloudCheck,
  CloudSlash,
  Info,
  Microphone,
  Minus,
  PencilSimpleLine,
  Plus,
  ShieldCheck,
  Sparkle,
  WarningCircle,
  Printer,
  ClipboardText,
  SealCheck,
  ArrowUp,
  Stop,
  ArrowsInSimple,
  ArrowsOutSimple,
  CornersIn,
  CornersOut,
} from "@phosphor-icons/react";
import dynamic from "next/dynamic";
import { useRouter } from "next/navigation";
import { useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { buttonClass, formatDateTime, tidyHeading } from "@/components/app/ui";
import { BACKDROP, POPUP } from "@/components/app/TeamClient";
import { AiReview, changesBetween, pendingStyle, type AiChange } from "./AiReview";
import { TemplateChooser } from "./TemplateChooser";
import { send as sendJson } from "@/components/auth/fields";
import { Tip } from "@/components/Tip";
import { copyReport } from "@/lib/clipboard";
import {
  applyPatch,
  logEntryFor,
  reportFromTemplate,
  type LogEntry,
  type PatchOp,
  type Report,
  type Template,
} from "@/lib/report";
import {
  buildPrintHtml,
  buildReportHtml,
  buildReportText,
  formatReport,
  type PasteProfile,
} from "@/lib/reportFormat";
import type { IdentitySummary, ReportIdentity } from "@/lib/reportIdentity";
import { useIdentityImages } from "@/lib/useIdentityImages";
import { expandMacros, removeLastMacro, tidyShortForms, type Macro, type MacroMode } from "@/lib/macros";
import { MacroHighlights } from "./MacroHighlights";
import { useLabCompare } from "./LabCompare";
import { comboFromEvent, type ShortcutAction, type Shortcuts } from "@/lib/shortcuts";
import { keyText, useIsMac } from "@/lib/keys";
import { STEP, STEP_DONE, STEP_ICON, ValidateButton, type ValidateContext } from "./ValidateButton";
import { ChecklistCard, CompareCard } from "./assist/AssistCards";
import { useAssist } from "./assist/useAssist";
import { basisOf, blocksFinalize, type ChecklistStatus, type CompareStatus } from "@/lib/assist";
import { correlationLines } from "@/lib/correlation";
import { FloatingBox, useFloatingWindow } from "./FloatingBox";
import { useLineVoice } from "./LineVoice";
import { useEditorVoice } from "./editor/EditorVoice";
import { TemplatePicker } from "./TemplatePicker";
import { ReportEditor, type ReportEditorHandle } from "./editor/ReportEditor";
import { pageBodyHeight, useImageSize } from "./editor/PageBreaks";
import { docToHtml, docToReport, docToText, reportToDoc, type DocNode } from "@/lib/reportDoc";
import { afterOneUpdate, updatesLeft, type Credits } from "@/lib/credits";
import { BLANK_TEMPLATE, BLANK_TEMPLATE_ID } from "@/lib/templates";
import { EMPTY_PATIENT, SEXES, ageSex, hasPatient, type Patient } from "@/lib/patient";
import { organPlan, organSexOf, removalOps, sexFromLabel } from "@/lib/sexOrgans";
import { AssistantMenu } from "./AssistantMenu";
import { ModelPicker } from "./ModelPicker";
import { DEFAULT_PICKER_MODEL, pickerModel } from "@/lib/reportModels";
import { SendFeedback } from "./SendFeedback";
import { VoiceButton } from "./VoiceButton";
import { MICROPHONE_MESSAGES, useDictation, type Word } from "@/lib/useDictation";
import {
  COMMAND_LABELS,
  appendSpoken,
  hasCorrection,
  resolveCorrections,
  spokenStream,
  type SpokenPiece,
} from "@/lib/voiceCommands";

/** A dictation that could not be written into the report, kept so it can be retried. */
type FailedDictation = { text: string; message: string };

const COPY_BLOCKED = "Your browser did not let the report copy. Press Copy again.";

// Pop-ups that open late in a report, if at all. They are fetched once the
// screen is up (see the idle preload below), not with it.
const PatientHistoryDialog = dynamic(
  () => import("./assist/PatientHistoryDialog").then((module) => module.PatientHistoryDialog),
  { ssr: false },
);
const FinalizeDialog = dynamic(() => import("./FinalizeDialog").then((module) => module.FinalizeDialog), { ssr: false });
const PatientDialog = dynamic(() => import("./PatientDialog").then((module) => module.PatientDialog), { ssr: false });

/** True from the first time `on` is true: a pop-up is kept once it has been opened. */
function useOnceOn(on: boolean) {
  const [seen, setSeen] = useState(on);
  if (on && !seen) setSeen(true);
  return seen || on;
}

const WIDE = "(min-width: 1024px)";
/** True on a laptop or desktop; false on a phone or tablet, where the report reflows to the screen. */
function useWide() {
  return useSyncExternalStore(
    (changed) => {
      const query = window.matchMedia(WIDE);
      query.addEventListener("change", changed);
      return () => query.removeEventListener("change", changed);
    },
    () => window.matchMedia(WIDE).matches,
    () => true,
  );
}

/**
 * The words before the cursor and the words held after it, as one text.
 * `glued`: the cursor sits inside a word and nothing has been said there yet,
 * so the two halves stay one word.
 */
function joinTail(head: string, after: string, glued = false) {
  if (!after) return head;
  if (!head) return after.trimStart();
  if (glued || /\s$/.test(head)) return head + after;
  return /^[\s.,;:!?)]/.test(after) ? head + after : `${head} ${after.trimStart()}`;
}

// Where the model picker keeps the doctor's choice in this browser.
const MODEL_KEY = "radmatic.reportModel";

export function ReportWorkspace({
  profile,
  identity: identitySummary,
  shortcuts,
  floatingBox: initialFloatingBox,
  a4Canvas = true,
  macroMode: initialMacroMode = "expand",
  lab = false,
  modelPicker = false,
  reportModel = null,
  assist: assistOn = false,
  macros: initialMacros,
  credits: initialCredits,
  design = "classic",
  chooseTemplate = false,
  template: startTemplate,
  saved,
}: {
  profile: PasteProfile;
  /** The doctor's sign-off and letterhead, from Settings. */
  identity: IdentitySummary;
  /** The doctor's keyboard shortcuts, from Settings. */
  shortcuts: Shortcuts;
  /** Whether the floating dictation window opens by itself, from Settings. */
  floatingBox: boolean;
  /** A4 pages with page marks, or (false) an open canvas; set in Settings → Letterhead. */
  a4Canvas?: boolean;
  /** How a spoken macro shows in the dictation box; set in Settings → Macros. */
  macroMode?: MacroMode;
  /** Model Lab: each dictation is written by several models, and the doctor picks one. */
  lab?: boolean;
  /** The doctor chooses which AI model writes each dictation (staff turn this on). */
  modelPicker?: boolean;
  /** The model staff set this account to: the picker's starting choice. */
  reportModel?: string | null;
  /** AI Assist: patient history, Clinician Checklist and Prior Compare. Set by staff per account. */
  assist?: boolean;
  /** The doctor's short forms, expanded in everything they dictate or type. */
  macros: Macro[];
  /** AI updates left today for the account. */
  credits: Credits;
  /** "future" is the current report screen; "classic" is version one, kept as a backup. */
  design?: "future" | "classic";
  /** Opens the "Start a new report" chooser straight away: a fresh report with no template named. */
  chooseTemplate?: boolean;
  /** The template a new report starts from. Others are fetched when picked. */
  template: Template;
  /** A saved report being reopened. Left out for a new report. */
  saved?: {
    id: string;
    template: Template;
    report: Report;
    createdAt?: string;
    finalizedAt?: string | null;
    patient?: Patient | null;
  };
}) {
  const router = useRouter();
  const mac = useIsMac();
  // The page arrives without the signature and letterhead images; they are
  // fetched once and kept by the browser. Copy and print wait for them.
  const { identity, ready: identityReady } = useIdentityImages(identitySummary);
  // How much report fits on one printed A4 page, under this doctor's letterhead.
  const headerSize = useImageSize(identity.letterheadEnabled ? identity.headerImage : null);
  const footerSize = useImageSize(identity.letterheadEnabled ? identity.footerImage : null);
  const pageHeightMm = pageBodyHeight(headerSize, footerSize);
  const signature = { text: identity.signatureText, image: identity.signatureImage };
  /** The identity with its images, or null (with a message) when they could not be loaded. */
  async function fullIdentity(): Promise<ReportIdentity | null> {
    try {
      return await identityReady();
    } catch {
      toast.error("Your signature and letterhead could not be loaded. Check the connection and try again.");
      return null;
    }
  }
  const [template, setTemplate] = useState(saved?.template ?? startTemplate);
  const [report, setReport] = useState(() => saved?.report ?? reportFromTemplate(startTemplate));
  const [savedId, setSavedId] = useState(saved?.id ?? null);
  // Who the report is for. Asked for on the first save, and confirmed before finalizing.
  const [patient, setPatient] = useState<Patient | null>(saved?.patient ?? null);
  const [patientAsk, setPatientAsk] = useState<"save" | "finalize" | "edit" | null>(null);
  const patientWanted = useOnceOn(patientAsk !== null);
  // A few seconds after the screen is ready the two pop-ups are fetched
  // quietly, so they open at once when asked for.
  useEffect(() => {
    const timer = setTimeout(() => {
      void import("./FinalizeDialog");
      void import("./PatientDialog");
    }, 4000);
    return () => clearTimeout(timer);
  }, []);
  // What to do once a save asked for from elsewhere (such as starting a new report) succeeds.
  const afterSave = useRef<(() => void) | null>(null);
  // When the report was last finalized, and whether the finalized preview is open.
  const [finalizedAt, setFinalizedAt] = useState<string | null>(saved?.finalizedAt ?? null);
  const [showFinal, setShowFinalState] = useState(false);
  // The page as it prints, made when the final view opens rather than while drawing.
  const [finalHtml, setFinalHtml] = useState("");
  const setShowFinal = (open: boolean) => {
    if (open) setFinalHtml(printHtml());
    setShowFinalState(open);
  };
  const finalWanted = useOnceOn(showFinal);
  // True while the report has changes that are not in "Reports" yet.
  const [dirty, setDirty] = useState(false);
  const [saving, setSaving] = useState(false);
  // When the report was first saved: its title when no patient name is given.
  const [createdAt, setCreatedAt] = useState<string | null>(saved?.createdAt ?? null);
  // The report as it was when an automatic save failed, so it is not retried in a loop.
  const [saveFailedFor, setSaveFailedFor] = useState<Report | null>(null);
  // The template waiting to be started while the "Save this report?" question is open.
  const [pending, setPending] = useState<Template | null>(null);
  // "Start a new report": blank, or one of the doctor's templates. Every new report begins here.
  const [choosing, setChoosing] = useState(chooseTemplate && !saved);
  // Every dictation written into this report, oldest first. Saved with the report.
  const [log, setLog] = useState<LogEntry[]>(saved?.report.log ?? []);
  // AI Assist: the patient's history and previous studies, the Clinician
  // Checklist and Prior Compare, saved with the report.
  const assistAi = useAssist({
    initialContext: saved?.report.context,
    initialAssist: saved?.report.assist,
    getView: () => {
      const view = validateContext();
      return { sections: view.findings, impression: view.impression };
    },
    getStudy: () => ({
      template: template.name,
      study: patient?.study ?? "",
      modality: patient?.modality ?? template.modality ?? "",
    }),
    onChange: () => setDirty(true),
  });
  const assistLatest = useRef(assistAi);
  useEffect(() => {
    assistLatest.current = assistAi;
  });
  const [historyOpen, setHistoryOpen] = useState(false);
  // The report as AI Assist last saw it, worked out once per change, to mark a card out of date.
  const assistBasis = useMemo(
    () =>
      basisOf(
        report.sections.map((section) => ({
          heading: section.heading,
          lines: section.lines.map((line) => line.text).filter((text) => text.trim()),
        })),
        report.impression,
      ),
    [report],
  );
  // After a dictation the cards are made again for the report as it now stands, once speaking pauses.
  const assistTimer = useRef<ReturnType<typeof setTimeout>>(undefined);
  function refreshAssist() {
    clearTimeout(assistTimer.current);
    if (!assistOn) return;
    assistTimer.current = setTimeout(() => {
      const current = assistLatest.current;
      void current.runChecklist();
      if (current.contextRef.current.priors.length > 0) void current.runCompare();
    }, 1200);
  }
  // What each dictation changed, by log entry, while the radiologist reviews it.
  // Kept only on this screen: a report reopened later has nothing waiting.
  const [reviews, setReviews] = useState<Record<string, AiChange[]>>({});
  const pendingCount = Object.values(reviews).reduce(
    (sum, changes) => sum + changes.filter((change) => change.state === "pending").length,
    0,
  );
  // An action asked for while AI changes were still waiting; it runs once they are accepted.
  const [gate, setGate] = useState<{ run: () => void } | null>(null);
  // Read by Copy, Print, Save and Finalize when they are pressed.
  const reviewedRef = useRef(true);
  useEffect(() => {
    reviewedRef.current = pendingCount === 0;
  }, [pendingCount]);
  // The dictation being written into the report right now, and the last one that failed.
  const [writing, setWriting] = useState<string | null>(null);
  const [failed, setFailed] = useState<FailedDictation | null>(null);
  // Which log entry has its list of changes open.
  const [openEntry, setOpenEntry] = useState<string | null>(null);
  // The conversation entry whose exact words are shown instead of the tidied ones.
  const [exactWords, setExactWords] = useState<string | null>(null);
  const [draft, setDraftState] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  // The last check: null when not validated (or changed since), else the suggestions still open; 0 is validated.
  const [validation, setValidation] = useState<number | null>(null);
  // Read by Finalize, which can run from a pop-up made in an earlier render.
  const validationRef = useRef(validation);
  useEffect(() => {
    validationRef.current = validation;
  }, [validation]);
  // Finalize runs the check first when the report changed since the last one; this asks for it.
  const [checkRequest, setCheckRequest] = useState(0);
  // Finalize is waiting for the check, and goes on once every suggestion is fixed or kept.
  const finalizing = useRef(false);
  // The check could not run while finalizing: the doctor decides whether to go on without it.
  const [uncheckedFinal, setUncheckedFinal] = useState(false);
  const [credits, setCredits] = useState(initialCredits);

  // The new design writes into the rich report editor. Its document is the
  // report people see, copy and print; the report lines are kept in step with it.
  const future = design === "future";
  const editorRef = useRef<ReportEditorHandle>(null);
  const docFor = (value: Report) => (value.doc as DocNode | undefined) ?? reportToDoc(value, profile);
  // A new report starts from the template's own page when it has one.
  const startDoc = (from: Template) => (from.doc as DocNode | undefined) ?? docFor(reportFromTemplate(from));
  const [initialDoc, setInitialDoc] = useState(() => (saved ? docFor(saved.report) : startDoc(startTemplate)));
  // Changed to start the editor afresh with `initialDoc`, on a new report.
  const [editorSeed, setEditorSeed] = useState(0);
  // True while a dictation is being written into the editor, so it is not taken for typing.
  const applying = useRef(false);

  // Mirrors of state for callbacks that outlive a render (speech socket, timers).
  const reportRef = useRef(report);
  const logRef = useRef(log);
  useEffect(() => {
    reportRef.current = report;
    logRef.current = log;
  });

  // Keeps the newest log entry in view.
  const logEnd = useRef<HTMLDivElement>(null);
  useEffect(() => {
    // Scrolls only the list the log sits in. scrollIntoView would also move
    // the panel and the page around it, pushing headers out of sight.
    let list = logEnd.current?.parentElement ?? null;
    while (list && !/(auto|scroll)/.test(getComputedStyle(list).overflowY)) list = list.parentElement;
    if (list) list.scrollTop = list.scrollHeight;
  }, [log.length, writing, failed]);
  // Written directly so the last spoken words are readable the moment the
  // speech connection closes, before React has re-rendered.
  const draftRef = useRef("");
  function setDraft(text: string) {
    draftRef.current = text;
    setDraftState(text);
    if (!text) caret.current = { at: 0, inBox: false };
    // A new dictation starts a new history for "undo that".
    if (!text) spokenHistory.current = [];
  }
  // The box before and after each spoken change, newest last, for "undo that".
  const spokenHistory = useRef<{ before: string; after: string }[]>([]);
  // Speaking into the middle of the words: what comes after the cursor is held
  // here while the microphone is on, so new words go in where the cursor was.
  const tailRef = useRef("");
  const [tail, setTailState] = useState("");
  // The cursor was put inside a word: until something is said there, the two
  // halves are shown as the one word they are.
  const gluedRef = useRef(false);
  const [glued, setGluedState] = useState(false);
  function setTail(text: string, insideWord = false) {
    tailRef.current = text;
    setTailState(text);
    gluedRef.current = insideWord;
    setGluedState(insideWord);
  }
  // The microphone was paused to edit the words; starting again carries on at the cursor.
  const [paused, setPaused] = useState(false);
  // Where the doctor last put the cursor in the words, as the box reports it.
  // Kept when they press the microphone button (which takes focus from the box),
  // so speaking carries on there; forgotten when the box is emptied.
  const caret = useRef<{ at: number; inBox: boolean }>({ at: 0, inBox: false });
  const trackCaret = (event: React.SyntheticEvent<HTMLTextAreaElement>) => {
    caret.current = { at: event.currentTarget.selectionStart, inBox: true };
  };
  // The spoken command just carried out, shown for a moment so the doctor knows it was heard.
  const [heard, setHeard] = useState("");
  // Model Lab comparisons, for accounts with the Lab on.
  const labCompare = useLabCompare();
  // Model picker: the model that writes the next dictation, kept between reports.
  const [model, setModel] = useState(() => pickerModel(reportModel)?.id ?? DEFAULT_PICKER_MODEL);
  useEffect(() => {
    const stored = pickerModel(localStorage.getItem(MODEL_KEY));
    // eslint-disable-next-line react-hooks/set-state-in-effect -- the saved choice is only readable after hydration.
    if (stored) setModel(stored.id);
  }, []);
  function chooseModel(next: string) {
    setModel(next);
    localStorage.setItem(MODEL_KEY, next);
    toast.success(`${pickerModel(next)?.name ?? "This model"} writes your next dictation.`);
  }
  // How spoken macros show; can be switched from the assistant's options mid-report.
  const [macroMode, setMacroMode] = useState<MacroMode>(initialMacroMode);
  // Read by the speech callback, which outlives a render.
  const macroModeRef = useRef(macroMode);
  useEffect(() => {
    macroModeRef.current = macroMode;
  }, [macroMode]);
  // Goes up when the doctor says "change this macro", which opens it in the box.
  const [macroEditRequest, setMacroEditRequest] = useState(0);
  const heardTimer = useRef<ReturnType<typeof setTimeout>>(undefined);

  /**
   * Speech into the dictation box: report words are added, and spoken commands
   * ("next line", "delete last macro", "undo that") are carried out instead of written.
   */
  const listener = useRef(spokenStream());
  function hear(words: Word[]) {
    apply(listener.current.push(words.map((word) => word.text).join(" ")));
  }
  function apply(pieces: SpokenPiece[]) {
    let text = draftRef.current;
    let message = "";
    for (const piece of pieces) {
      const before = text;
      if (piece.kind === "text") {
        // A spoken macro shows as its full text, or keeps its short form, as
        // the doctor chose in Settings. Short forms left are expanded on send.
        const words =
          macroModeRef.current === "expand"
            ? expandMacros(piece.text, macrosRef.current)
            : tidyShortForms(piece.text, macrosRef.current);
        text = appendSpoken(text, words);
        // Words said inside a word split it: the rest moves after them.
        if (gluedRef.current) {
          gluedRef.current = false;
          setGluedState(false);
        }
        // "18 cm stone… sorry, 15 cm": the correction replaces what it corrects,
        // so the box shows what will be written. Unclear ones go to the report
        // writer as said, which works them out from the whole sentence.
        if (hasCorrection(piece.text)) {
          const corrected = resolveCorrections(text);
          text = corrected.text;
          if (corrected.changes.length) message = `Corrected: ${corrected.changes.join(", ")}`;
        }
      } else if (piece.command === "editMacro") {
        // The last macro in the box opens to be changed for this report.
        setMacroEditRequest((count) => count + 1);
        message = "Change the macro, then press Use this text";
        continue;
      } else if (piece.command === "newLine" || piece.command === "newParagraph") {
        text = text.trimEnd() + (piece.command === "newLine" ? "\n" : "\n\n");
        message = COMMAND_LABELS[piece.command];
      } else if (piece.command === "deleteMacro") {
        const result = removeLastMacro(text, macrosRef.current);
        text = result.text;
        message = result.macro ? `Removed the macro “${result.macro.shortForm}”` : "No macro to remove";
      } else {
        const last = spokenHistory.current.pop();
        if (last && last.after === text) {
          text = last.before;
          message = "Undone";
        } else {
          message = "Nothing to undo";
        }
        continue;
      }
      if (text !== before) spokenHistory.current.push({ before, after: text });
    }
    setDraft(text);
    if (message) {
      clearTimeout(heardTimer.current);
      setHeard(message);
      heardTimer.current = setTimeout(() => setHeard(""), 2500);
    }
  }

  // Short forms are managed in Settings; here they are only expanded as the doctor speaks.
  const [macros] = useState(initialMacros);
  // Never changes on this screen, so the first value is the one the callbacks read.
  const macrosRef = useRef(macros);

  const dictation = useDictation({
    model: "nova-3-medical",
    language: "en-IN",
    // Helps speech recognition hear short forms such as "CSV" as written.
    keyterms: macros.map((macro) => macro.shortForm).slice(0, 50),
    onWords: hear,
  });

  // Speaking straight into one line, word for word, at the cursor.
  const lineVoice = useLineVoice({ macros });
  // Only one microphone at a time: no line speaking while a dictation runs.
  const lineVoiceBlocked = dictation.recording || dictation.starting || busy;
  // The same, in the rich report editor of the new report screen.
  const editorVoice = useEditorVoice({ macros });

  const hasFindings = report.sections.some((section) =>
    section.lines.some((line) => line.status !== "normal"),
  );

  // When the doctor first changed this unsaved report, so Insights can time it.
  const startedAt = useRef<string | null>(null);
  useEffect(() => {
    if (dirty && !savedId && !startedAt.current) startedAt.current = new Date().toISOString();
  }, [dirty, savedId]);

  async function save(finalize = false, details: Patient | null = patient, { quiet = false } = {}) {
    setSaving(true);
    setError("");
    // What is being saved: a change made while saving is saved next time.
    const sent = reportRef.current;
    // An edit to a finalized report makes it a draft again until it is finalized once more.
    const reopen = !finalize && Boolean(finalizedAt);
    const body = {
      template,
      report: { ...sent, log: logRef.current, context: assistAi.contextRef.current, assist: assistAi.assistRef.current },
      finalize,
      reopen,
      patient: details,
      startedAt: startedAt.current,
    };
    const result = savedId
      ? await sendJson<{ id: string; finalizedAt: string | null }>("PATCH", `/api/reports/${savedId}`, body)
      : await sendJson<{ id: string; finalizedAt: string | null }>("POST", "/api/reports", body);
    setSaving(false);
    if (result.error || !result.data) {
      setError(result.error);
      if (quiet) setSaveFailedFor(sent);
      toast.error(result.error || "The report could not be saved.");
      return false;
    }
    setSaveFailedFor(null);
    if (!quiet) toast.success(finalize ? "Report finalized and saved" : savedId ? "Changes saved" : "Report saved to Reports");
    if (reopen) toast.warning("Edited after finalizing, so it is a draft again. Finalize it once more when you are done.");
    if (!savedId) setCreatedAt(new Date().toISOString());
    setSavedId(result.data.id);
    setFinalizedAt(result.data.finalizedAt ?? null);
    if (reportRef.current === sent) setDirty(false);
    return true;
  }

  // Saved by itself, as in Google Docs: a moment after each change, with no
  // details asked for. Nothing is saved for a new report that was never touched.
  useEffect(() => {
    if (!future || !dirty || busy || saving || patientAsk !== null || report === saveFailedFor) return;
    const timer = setTimeout(() => void save(false, patient, { quiet: true }), 1500);
    return () => clearTimeout(timer);
    // Restarted by a change to the report, the chat or the details, not by every redraw.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dirty, report, log, patient, busy, saving, patientAsk, saveFailedFor]);

  // Saves now (Ctrl+S, or before leaving). No details are asked for: they are
  // optional and can be added from the header at any time. A draft may hold AI
  // changes still waiting for review; only finalizing, copying and printing ask.
  function requestSave(then?: () => void) {
    afterSave.current = then ?? null;
    void save().then((ok) => ok && then?.());
  }

  // The last step: the details are confirmed, the report is saved as final and shown as it will print.
  // The impression must match the final findings first: a report changed since its
  // last check is checked again, and Finalize goes on once every suggestion is fixed
  // or kept as written.
  function finalize(checked = false) {
    if (!reviewedRef.current) return setGate({ run: () => finalize(checked) });
    // Every previous finding the report does not deal with is reviewed first. A
    // report changed since its comparison is compared again, then Finalize goes on.
    if (assistOn && assistAi.contextRef.current.priors.length > 0) {
      if (assistAi.running.compare) {
        toast.warning("Prior Compare is still checking. Finalize again in a moment.");
        return;
      }
      const comparison = assistAi.assistRef.current.comparison;
      if (!comparison || assistAi.isStale(comparison)) {
        toast.success("Comparing with the previous studies before finalizing…");
        void assistAi.runCompare().then((done) => {
          if (!done) return toast.error("Prior Compare could not check. Try Finalize again.");
          if (done.alerts.some(blocksFinalize)) return holdForPriors(done.alerts.filter(blocksFinalize).length);
          finalize(checked);
        });
        return;
      }
      if (assistAi.blocking > 0) return holdForPriors(assistAi.blocking);
    }
    if (!checked && future && validationRef.current !== 0) {
      finalizing.current = true;
      setCheckRequest((count) => count + 1);
      return;
    }
    finalizing.current = false;
    afterSave.current = null;
    setPatientAsk("finalize");
  }

  /** A Clinician Checklist decision; with wording, it is written into the report first. */
  async function decideChecklist(id: string, status: ChecklistStatus, add: string | null) {
    if (add && !(await send(Promise.resolve(add), { fromAssist: true }))) return;
    assistAi.decideChecklist(id, status, Boolean(add));
  }

  /** A Prior Compare decision; with wording, it is written into the report first. */
  async function decideCompare(id: string, status: CompareStatus, add: string | null, reason: string) {
    if (add && !(await send(Promise.resolve(add), { fromAssist: true }))) return;
    assistAi.decideCompare(id, status, Boolean(add), reason);
    if (status === "dismissed") toast.success("Alert dismissed");
  }

  /** Finalize waits: previous findings are not addressed yet. The chat opens on them. */
  function holdForPriors(count: number) {
    finalizing.current = false;
    setAssistantBig(true);
    toast.warning(
      `${count} previous ${count === 1 ? "finding is" : "findings are"} not addressed in this report. Review ${count === 1 ? "it" : "them"} in Prior Compare.`,
    );
  }

  /** The check's view of the report: final findings, the template's normal wording, the impression. */
  function validateContext(): ValidateContext {
    const doc = editorRef.current?.getDoc();
    const current = doc ? docToReport(doc, reportRef.current) : reportRef.current;
    return {
      findings: current.sections.map((section) => ({
        heading: section.heading,
        lines: section.lines.map((line) => line.text).filter((text) => text.trim()),
      })),
      templateNormal: template.sections.map((section) => ({
        heading: section.heading,
        lines: section.lines.map((line) => line.text),
      })),
      impression: current.impression,
      correlation: correlationLines(template),
      hasImpression: !template.noImpression,
    };
  }

  /** One impression fix from the check: replace or remove an item, or add one above the correlation line. */
  function fixImpression(find: string, replace: string) {
    const list = [...reportRef.current.impression];
    if (find) {
      const at = list.indexOf(find);
      if (at < 0) return false;
      if (replace) list[at] = replace;
      else list.splice(at, 1);
    } else {
      if (!replace) return false;
      const standing = correlationLines(template);
      let at = list.length;
      while (at > 0 && standing.includes(list[at - 1])) at--;
      list.splice(at, 0, replace);
    }
    applyOps([], list);
    return true;
  }

  /** The check's result: once nothing is left open, a waiting Finalize goes on. */
  function checkResult(count: number) {
    setValidation(count);
    if (!finalizing.current) return;
    if (count === 0) finalize(true);
    else toast.warning("Fix or keep each suggestion. Finalize goes on once they are all dealt with.");
  }

  /** The details as the pop-up starts with them: what was given, or suggestions from the template. */
  const patientDraft: Patient = patient ?? {
    ...EMPTY_PATIENT,
    // A blank report has no study name to suggest.
    study: template.id === BLANK_TEMPLATE_ID ? "" : template.name,
    modality: template.modality ?? null,
  };

  async function submitPatient(details: Patient) {
    const purpose = patientAsk;
    setPatient(details);
    fitToSex(details);
    if (purpose === "edit") {
      setPatientAsk(null);
      // Counts as a change: saved with the next save, and not lost silently by starting a new report.
      setDirty(true);
      return;
    }
    const ok = await save(purpose === "finalize", details);
    if (!ok) return;
    setPatientAsk(null);
    if (purpose === "finalize") setShowFinal(true);
    const then = afterSave.current;
    afterSave.current = null;
    then?.();
  }

  function printHtml(from: ReportIdentity = identity) {
    const doc = future ? editorRef.current?.getDoc() : undefined;
    const sign = { text: from.signatureText, image: from.signatureImage };
    return buildPrintHtml(
      formatReport(report),
      profile,
      sign,
      from.letterheadEnabled ? { header: from.headerImage, footer: from.footerImage } : null,
      // The sign-off is printed under the report, as the sheet shows it.
      doc ? docToHtml(doc, profile, sign) : undefined,
    );
  }

  /** The report for the clipboard: rich and plain, from the editor in the new design. */
  function clipboardParts(value: Report, from: ReportIdentity = identity) {
    const sign = { text: from.signatureText, image: from.signatureImage };
    const doc = future ? editorRef.current?.getDoc() : undefined;
    if (doc) return { html: docToHtml(doc, profile, sign), text: docToText(doc, sign) };
    const output = formatReport(value);
    return { html: buildReportHtml(output, profile, sign), text: buildReportText(output, profile, sign) };
  }

  // A template picked from the list is fetched then, not loaded with the page.
  async function pickTemplate(id: string) {
    // No template: only the findings the doctor dictates.
    if (id === BLANK_TEMPLATE_ID) {
      newCase(BLANK_TEMPLATE);
      return;
    }
    const result = await sendJson<{ template: Template }>("GET", `/api/templates/${id}`);
    if (result.error || !result.data) {
      setError(result.error || "That template could not be opened.");
      toast.error(result.error || "That template could not be opened.");
      return;
    }
    newCase(result.data.template);
  }

  // Leaving with unsaved work. Refresh, closing the tab or typing another
  // address: the browser shows its own "Leave site?" question (a page cannot
  // draw its own there). Unsent words in the message box count too.
  const unsentWords = draft.trim() !== "";
  useEffect(() => {
    if (!dirty && !unsentWords) return;
    const warn = (event: BeforeUnloadEvent) => event.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty, unsentWords]);

  // A click on any link to another screen (the menu, Reports, Settings): the
  // move is held and the doctor is asked to save, leave or stay.
  const [leaveTo, setLeaveTo] = useState<string | null>(null);
  useEffect(() => {
    if (!dirty) return;
    function hold(event: MouseEvent) {
      if (event.defaultPrevented || event.button !== 0) return;
      // A new tab or window keeps this screen as it is.
      if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      const link = (event.target as Element | null)?.closest?.("a[href]") as HTMLAnchorElement | null;
      if (!link || link.target === "_blank" || link.hasAttribute("download")) return;
      const to = new URL(link.href, window.location.href);
      if (to.origin !== window.location.origin) return;
      if (to.pathname === window.location.pathname && to.search === window.location.search) return;
      event.preventDefault();
      event.stopPropagation();
      setLeaveTo(to.pathname + to.search + to.hash);
    }
    // Before the link's own handler, so the move never starts.
    document.addEventListener("click", hold, true);
    return () => document.removeEventListener("click", hold, true);
  }, [dirty]);
  function leave(to: string) {
    setLeaveTo(null);
    setDirty(false);
    router.push(to);
  }

  // Asks first when there is work that has not been saved.
  function newCase(next = template) {
    if (dirty) setPending(next);
    else startNew(next);
  }

  function startNew(next: Template) {
    setPending(null);
    setReviews({});
    // A reopened report lives at its own address; a new one starts on the New report screen.
    if (saved) {
      router.push(`${future ? "/report" : "/report/classic"}?template=${encodeURIComponent(next.id)}`);
      return;
    }
    setSavedId(null);
    setPatient(null);
    clearTimeout(assistTimer.current);
    assistAi.reset();
    setFinalizedAt(null);
    setDirty(false);
    startedAt.current = null;
    setTemplate(next);
    setReport(reportFromTemplate(next));
    setInitialDoc(startDoc(next));
    setEditorSeed((seed) => seed + 1);
    setLog([]);
    setWriting(null);
    setFailed(null);
    setDraft("");
    setTail("");
    setPaused(false);
    setError("");
    setValidation(null);
  }

  // Prints the report alone, on its letterhead. "Save as PDF" in the print window gives the PDF.
  async function print() {
    if (!reviewedRef.current) return setGate({ run: () => void print() });
    const from = await fullIdentity();
    if (!from) return;
    if (!(await printPage(printHtml(from)))) toast.error(CANNOT_PRINT);
  }

  // The browser's own Print menu prints the report too, never this screen with
  // its buttons over the findings. While AI changes wait for review, or the
  // letterhead is still loading, the paper says to use the Print button.
  useEffect(() => {
    const imagesLoading =
      Boolean(identitySummary.imagesVersion) && !identity.headerImage && !identity.footerImage && !identity.signatureImage;
    return printInsteadOfScreen(
      () => (!reviewedRef.current || imagesLoading ? null : printHtml()),
      [identity.headerImage, identity.footerImage, identity.signatureImage],
    );
  });

  async function copy(next: Report) {
    if (!reviewedRef.current) return setGate({ run: () => void copy(reportRef.current) });
    const from = await fullIdentity();
    if (!from) return;
    const { html, text } = clipboardParts(next, from);
    try {
      await copyReport(html, text);
      toast.success("Report copied");
    } catch {
      setError(COPY_BLOCKED);
      toast.warning("The browser did not let the report copy. Press Copy again.");
    }
  }

  /** Writes edits into the report, and into the document when it is the page editor. */
  function applyOps(ops: PatchOp[], impression: string[]): Report {
    let next = applyPatch(reportRef.current, template, ops, impression);
    if (future && editorRef.current) {
      // Written into the document too, keeping any formatting the doctor added.
      applying.current = true;
      editorRef.current.applyPatch({ template, ops, impression });
      applying.current = false;
      const doc = editorRef.current.getDoc();
      next = { ...docToReport(doc, next), doc };
    }
    reportRef.current = next;
    setReport(next);
    setDirty(true);
    return next;
  }

  /**
   * Settles AI changes from one dictation. Accepting keeps them as they are.
   * Ignoring or undoing puts each line back as it read before the dictation;
   * a line the radiologist has edited since is left as they wrote it.
   */
  function settleChanges(entryId: string, keys: string[], to: "accepted" | "ignored") {
    const changes = reviews[entryId] ?? [];
    const chosen = changes.filter((change) => keys.includes(change.key));
    let skipped = 0;
    // Lines the doctor edited after the AI wrote them stay as written, so they count as kept.
    const kept = new Set<string>();
    if (to === "ignored" && editorRef.current) {
      applying.current = true;
      for (const change of chosen) {
        const result = change.line
          ? editorRef.current.restore([
              {
                lineId: change.line.lineId,
                sectionId: change.line.sectionId,
                expect: change.line.afterText,
                node: change.line.beforeNode,
                prev: change.line.prev,
              },
            ])
          : editorRef.current.restore([], { expect: change.impression!.after, text: change.impression!.before, template });
        skipped += result.skipped;
        if (result.skipped) kept.add(change.key);
      }
      applying.current = false;
      const doc = editorRef.current.getDoc();
      const next = { ...docToReport(doc, reportRef.current), doc };
      reportRef.current = next;
      setReport(next);
      setDirty(true);
    }
    setReviews((current) => ({
      ...current,
      [entryId]: (current[entryId] ?? []).map((change) =>
        keys.includes(change.key) ? { ...change, state: kept.has(change.key) ? "accepted" : to } : change,
      ),
    }));
    const count = chosen.length - skipped;
    if (to === "accepted") toast.success(count === 1 ? "1 change accepted" : `${count} changes accepted`);
    else if (count > 0) toast.success(count === 1 ? "1 line put back as it was" : `${count} lines put back as they were`);
    if (skipped) toast.warning(`${skipped === 1 ? "1 line was" : `${skipped} lines were`} edited after the AI wrote ${skipped === 1 ? "it" : "them"}, so ${skipped === 1 ? "it was" : "they were"} left as you wrote ${skipped === 1 ? "it" : "them"}.`);
  }

  /** Accepts every change still waiting, from every dictation. */
  function acceptAllWaiting() {
    setReviews((current) =>
      Object.fromEntries(
        Object.entries(current).map(([id, changes]) => [
          id,
          changes.map((change) => (change.state === "pending" ? { ...change, state: "accepted" as const } : change)),
        ]),
      ),
    );
  }

  /**
   * Once the patient's sex is recorded, untouched normal lines about the other
   * sex's organs are taken out. A finding is never removed: if one disagrees
   * with the recorded sex, the doctor is told to check instead.
   */
  function fitToSex(details: Patient) {
    const plan = organPlan(reportRef.current, sexFromLabel(details.sex));
    if (plan.conflict) {
      toast.warning(plan.conflict);
      return;
    }
    if (!plan.remove.length) return;
    applyOps(removalOps(plan.remove), reportRef.current.impression);
    const count = plan.remove.length;
    toast.success(
      `${count === 1 ? "1 line" : `${count} lines`} removed: ${plan.sex === "male" ? "uterus and ovaries do" : "prostate does"} not apply to this patient. Undo brings ${count === 1 ? "it" : "them"} back.`,
    );
  }

  /** Lines about organs of one sex that the final check should ask about. */
  function organIssues() {
    const current = reportRef.current;
    const label = sexFromLabel(patient?.sex);
    const lines = current.sections.flatMap((section) =>
      section.lines.map((line) => ({ sectionId: section.id, line, organ: organSexOf(line.text) })),
    );
    const has = (sex: "male" | "female") => lines.some(({ organ }) => organ === sex || organ === "both");
    const plan = organPlan(current, label);
    const wrong = lines.filter(({ organ }) => {
      if (!organ) return false;
      // Findings disagree, or nothing settles it and both sets are there: ask about every such line.
      if (plan.conflict || !plan.sex) return has("male") && has("female");
      return organ !== plan.sex && organ !== "both";
    });
    return wrong.map(({ sectionId, line }) => ({
      text: line.text,
      reason:
        plan.conflict ??
        (plan.sex
          ? `This line does not fit a ${plan.sex} patient. Remove it, or check the patient's details.`
          : "This report describes both a prostate and a uterus or ovaries. Remove the lines that do not belong to this patient."),
      remove: () => {
        const found = reportRef.current.sections
          .find((section) => section.id === sectionId)
          ?.lines.find((candidate) => candidate.id === line.id);
        if (!found || found.text !== line.text) return false;
        // The doctor chose this, so a typed or dictated line can go too: it is put back to normal first.
        const steps: PatchOp[] =
          found.status === "normal"
            ? removalOps([{ sectionId, lineId: line.id, text: line.text }])
            : [{ op: "reset", sectionId, lineId: line.id, text: "", source: "", warnings: [] }];
        applyOps(steps, reportRef.current.impression);
        const still = reportRef.current.sections
          .find((section) => section.id === sectionId)
          ?.lines.find((candidate) => candidate.id === line.id);
        if (still && still.status === "normal" && organSexOf(still.text)) {
          applyOps(removalOps([{ sectionId, lineId: line.id, text: still.text }]), reportRef.current.impression);
        }
        return true;
      },
    }));
  }

  async function generate(text: string, signal: AbortSignal): Promise<Report> {
    const payload = {
      // The page itself is not needed to write the report.
      template: { ...template, doc: undefined },
      report: reportRef.current,
      dictation: text,
      // So a correction of something said earlier can rewrite that message too.
      earlier: logRef.current.map((entry) => ({ id: entry.id, said: entry.dictation })),
      // So organs of the other sex are left out of the report.
      sex: patient?.sex ?? null,
      // Model picker: the model the doctor chose for this dictation.
      ...(modelPicker ? { model } : {}),
    };
    let body;
    if (lab) {
      // Model Lab: several models write it, and the doctor's pick goes into the report.
      body = await labCompare.compare(payload, reportRef.current, signal);
    } else {
      const response = await fetch("/api/generate", {
        method: "POST",
        signal,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      body = await response.json();
      if (!response.ok) throw new Error(body.error);
    }

    const ops: PatchOp[] = body.ops;
    // The report before and after, so the radiologist can review each change.
    const before = future ? (editorRef.current?.snapshot() ?? null) : null;
    const next = applyOps(ops, body.impression);
    const after = future ? (editorRef.current?.snapshot() ?? null) : null;
    // "Male patient" said aloud is kept with the patient's details, like one typed there.
    const spoken = SEXES.find((option) => option === body.sex);
    if (spoken && spoken !== patient?.sex) {
      // A recorded sex that the dictation overrides is said out loud, never changed silently.
      if (patient?.sex) toast.warning(`Patient's sex changed from ${patient.sex} to ${spoken}, as dictated.`);
      setPatient((current) => ({ ...(current ?? EMPTY_PATIENT), sex: spoken }));
    }
    // One credit is one update of the report.
    setCredits(afterOneUpdate);
    const entry = logEntryFor(
      next,
      ops,
      text,
      logRef.current.every((previous) => previous.kind === "unchanged"),
    );
    // The conversation shows what was meant, with the exact words a click away.
    const said = typeof body.said === "string" ? body.said : "";
    if (said && said !== text.trim()) {
      entry.heard = text;
      entry.dictation = said;
    }
    // With the model picker, each answer says which model wrote it.
    if ((modelPicker || reportModel) && typeof body.model === "string") entry.model = body.model;
    // Earlier messages this one corrected are rewritten; their exact words are kept.
    const revised = new Map<string, string>(
      (Array.isArray(body.revised) ? body.revised : []).map((item: { id: string; said: string }) => [item.id, item.said]),
    );
    setLog((previous) => [
      ...previous.map((earlier) => {
        const said = revised.get(earlier.id);
        if (!said || said === earlier.dictation) return earlier;
        return { ...earlier, dictation: said, heard: earlier.heard ?? earlier.dictation, correctedLater: true };
      }),
      entry,
    ]);
    setOpenEntry(entry.id);
    if (before && after) {
      const headings = new Map(template.sections.map((section) => [section.id, tidyHeading(section.heading)]));
      const changes = changesBetween(before, after, (sectionId) => (sectionId && headings.get(sectionId)) || "Report");
      if (changes.length) setReviews((current) => ({ ...current, [entry.id]: changes }));
    }
    return next;
  }

  // Writes the words into the report. Nothing is copied by itself: the doctor
  // copies with the Copy button when the report is ready.
  /**
   * Writes words into the report. `fromAssist`: wording the radiologist added
   * from an AI Assist card, so their own words in the box stay as they are.
   * True when the report was updated.
   */
  async function send(textPromise: Promise<string>, { fromAssist = false } = {}): Promise<boolean> {
    setPaused(false);
    const stopper = new AbortController();
    writingStop.current = stopper;
    setBusy(true);
    setError("");
    setFailed(null);

    // Known once the words have arrived; used to show the failed dictation in the log.
    let dictated = "";
    const nextReport = textPromise.then(async (text) => {
      if (!text.trim()) throw new Error("Nothing was dictated.");
      // Short forms become their full text before the report is written.
      dictated = expandMacros(text.trim(), macrosRef.current);
      if (stopper.signal.aborted) throw new Error("Stopped.");
      setWriting(dictated);
      const next = await generate(dictated, stopper.signal);
      if (!fromAssist) setDraft("");
      return next;
    });

    try {
      await nextReport;
      toast.success(future ? "Report updated. Review the changes in the chat." : "Report updated");
      // The doctor's own dictation can raise new abnormalities: AI Assist looks again.
      // Wording added from a card does not, so the list being worked through stays put.
      if (future && !fromAssist) refreshAssist();
      return true;
    } catch (cause) {
      if (stopper.signal.aborted) {
        // Stopped by the doctor: the report is as it was and the words stay in the box.
        toast.warning("Stopped. The report was not changed.");
        return false;
      }
      const message = cause instanceof Error ? cause.message : "Could not update the report.";
      // A dictation that did not reach the report stays in the log, with a way to retry.
      if (dictated) setFailed({ text: dictated, message });
      else setError(message);
      toast.error(dictated ? "Not added to the report. Try again." : message);
      return false;
    } finally {
      if (writingStop.current === stopper) writingStop.current = null;
      setWriting(null);
      setBusy(false);
    }
  }

  // The Stop button while the AI is writing: the request is dropped and the
  // report stays as it was.
  const writingStop = useRef<AbortController>(null);
  const stopWriting = () => writingStop.current?.abort();

  // True when the microphone is on but no voice has been heard for a few seconds.
  const [quiet, setQuiet] = useState(false);
  // Starts from the Settings choice; the assistant's Options can change it here.
  const [floatingBox, setFloatingBox] = useState(initialFloatingBox);

  // The floating window comes up only when the doctor leaves this tab while
  // the microphone is on, and goes away when they come back.
  const floating = useFloatingWindow(
    floatingBox && dictation.recording,
    // Leaving the browser while working in the AI Assistant, or while it listens.
    () => dictation.recording || Boolean(panelRef.current?.contains(document.activeElement)),
    floatingBox,
  );

  function toggleMic() {
    setQuiet(false);
    if (!dictation.recording) {
      if (lineVoice.live) lineVoice.stop();
      if (editorVoice.live) editorVoice.stop();
      // New words go where the cursor is: after a pause, or when the doctor
      // has clicked into the words. Otherwise they go at the end, as always.
      const text = draftRef.current;
      const at = paused || caret.current.inBox ? Math.min(caret.current.at, text.length) : text.length;
      if (at < text.length) {
        setTail(text.slice(at));
        setDraft(text.slice(0, at).trimEnd());
      }
      setPaused(false);
      listener.current = spokenStream();
      dictation.start();
      return;
    }
    stopMic();
  }


  // Stopping the microphone (the button, its shortcut or Escape) never writes
  // the report. What was said stays in the box, ready to be read and corrected
  // by typing; it is sent only with Enter or the send button.
  function stopMic(pauseAt?: number) {
    if (!dictation.recording) return;
    setQuiet(false);
    if (pauseAt !== undefined) setPaused(true);
    dictation
      .stop()
      .then(() => {
        // Words held back in case a phrase carried on are written now.
        apply(listener.current.flush());
        // The words after the cursor come back after what was just said.
        const head = draftRef.current;
        const joined = joinTail(head, tailRef.current, gluedRef.current);
        setTail("");
        setDraft(joined);
        // Stopped: the cursor goes after the last spoken word, so a fix can be
        // typed at once. Paused by a click: it stays where the doctor clicked.
        const caret = pauseAt !== undefined ? Math.min(pauseAt, joined.length) : head.length;
        requestAnimationFrame(() => {
          const box = messageRef.current ?? boxRef.current;
          if (!box) return;
          box.focus();
          box.setSelectionRange(caret, caret);
        });
      })
      .catch(() => {});
  }

  /**
   * While the microphone is on, the words stay a normal text box: a click or an
   * arrow key moves where the next words go, and typing or deleting changes the
   * words, all without stopping. `value` and `at` are the box's text and cursor.
   * False when the change touched words still being heard, so it is undone.
   */
  function speakAt(value: string, at: number) {
    const head = draftRef.current;
    const interim = dictation.interim;
    let text = value;
    let cursor = at;
    // The words still being heard are not part of the text yet: take them out.
    if (interim) {
      const shown = joinTail([head, interim].filter(Boolean).join(" "), tailRef.current, gluedRef.current);
      const start = head ? head.length + 1 : 0;
      const shift = value.length - shown.length;
      const found = [start, start + shift].find(
        (spot) => spot >= 0 && value.slice(spot, spot + interim.length) === interim,
      );
      if (found === undefined) return false;
      const from = found > 0 && value[found - 1] === " " ? found - 1 : found;
      const to = found + interim.length;
      text = value.slice(0, from) + value.slice(to);
      cursor = cursor >= to ? cursor - (to - from) : Math.min(cursor, from);
    }
    // Where the spoken words ended, in the text as it is now.
    const shift = text.length - joinTail(head, tailRef.current, gluedRef.current).length;
    const headEnd = Math.max(0, Math.min(text.length, cursor <= head.length + shift ? head.length + shift : head.length));
    // Words held back in case a phrase carried on belong where they were said.
    apply(listener.current.flush());
    const spoken = draftRef.current;
    if (spoken !== head && spoken.startsWith(head)) {
      const rest = text.slice(headEnd);
      // A space between them and the words that follow, as speaking there gives.
      const added = spoken.slice(head.length) + (/\S$/.test(spoken) && /^[\p{L}\p{N}]/u.test(rest) ? " " : "");
      text = text.slice(0, headEnd) + added + rest;
      if (cursor >= headEnd) cursor += added.length;
    }
    const before = text.slice(0, cursor);
    const after = text.slice(cursor);
    setDraft(before);
    setTail(after, /[\p{L}\p{N}]$/u.test(before) && /^[\p{L}\p{N}]/u.test(after));
    return true;
  }

  /** A click or arrow key in the words while the microphone is on: the next words go there. */
  function moveSpeaking(event: React.MouseEvent<HTMLTextAreaElement> | React.KeyboardEvent<HTMLTextAreaElement>) {
    if (!dictation.recording) return;
    const box = event.currentTarget;
    // A stretch of words being selected, to delete or type over, is left alone.
    if (box.selectionStart !== box.selectionEnd) return;
    if ("key" in event && !/^(Arrow|Home|End|Page)/.test(event.key)) return;
    speakAt(box.value, box.selectionStart);
  }

  /** Typing in the words: while the microphone is on it carries on listening at the cursor. */
  function typed(event: React.ChangeEvent<HTMLTextAreaElement>) {
    if (dictation.recording) speakAt(event.target.value, event.target.selectionStart);
    else setDraft(event.target.value);
  }
  // Silence never switches the microphone off: it stays on, holding what was
  // said, until the doctor speaks again or stops it.
  function onSilence(silent: boolean) {
    setQuiet(silent);
  }

  // Keyboard shortcuts. The handlers are read through a ref so the listener
  // is attached once and still calls the latest version of each action.
  const actions = useRef<Record<ShortcutAction, () => void>>(null);
  // Escape: microphone off without writing. Says whether it was on.
  const stopListening = useRef<() => boolean>(null);
  useEffect(() => {
    // Same limits as the buttons: nothing fires while a report is being written.
    actions.current = {
      dictate: () => !busy && !dictation.starting && toggleMic(),
      copy: () => !busy && copy(report),
      save: () => !busy && !saving && (savedId === null || dirty) && requestSave(),
      print: () => !busy && print(),
      new: () => !busy && (future ? setChoosing(true) : newCase()),
    };
    stopListening.current = () => {
      if (!dictation.recording) return false;
      stopMic();
      return true;
    };
  });
  const floatingWindow = floating.win;
  useEffect(() => {
    function onKey(event: KeyboardEvent) {
      if (event.key === "Escape" && !event.repeat && !event.defaultPrevented) {
        if (stopListening.current?.()) event.preventDefault();
        return;
      }
      const combo = comboFromEvent(event);
      if (!combo || event.repeat) return;
      const match = (Object.keys(shortcuts) as ShortcutAction[]).find((id) => shortcuts[id] === combo);
      if (!match) return;
      event.preventDefault();
      actions.current?.[match]();
    }
    // The floating window has its own keyboard, so it listens too.
    const targets = floatingWindow ? [window, floatingWindow] : [window];
    for (const target of targets) target.addEventListener("keydown", onKey);
    return () => {
      for (const target of targets) target.removeEventListener("keydown", onKey);
    };
  }, [shortcuts, floatingWindow]);

  // Typed edits.
  function edited(next: Report) {
    setReport(next);
    setDirty(true);
  }

  function editorChanged(doc: DocNode) {
    // A change after a clean check means the report needs validating again.
    setValidation((current) => (current === 0 ? null : current));
    // A finalize waiting on a clean check starts over from the edited report.
    if (validationRef.current === 0) finalizing.current = false;
    const next = { ...docToReport(doc, reportRef.current), doc };
    reportRef.current = next;
    if (applying.current) setReport(next);
    else edited(next);
  }

  // Accept or Ignore on a warned line: the doctor has looked, so the warning goes.
  function clearWarnings(sectionId: string, lineId: string, done: string) {
    edited({
      ...report,
      sections: report.sections.map((section) =>
        section.id !== sectionId
          ? section
          : { ...section, lines: section.lines.map((line) => (line.id !== lineId ? line : { ...line, warnings: [] })) },
      ),
    });
    toast.success(done);
  }

  function editLine(sectionId: string, lineId: string, text: string) {
    edited({
      ...report,
      sections: report.sections.map((section) =>
        section.id !== sectionId
          ? section
          : {
              ...section,
              lines: section.lines.map((line) =>
                line.id !== lineId
                  ? line
                  : { ...line, text, status: "edited", warnings: [] },
              ),
            },
      ),
    });
  }

  /** Starts an empty line under another one, for "next line" while speaking into a line. Returns its key. */
  function addLineAfter(sectionId: string, lineId: string) {
    const id = `${sectionId}.${crypto.randomUUID().slice(0, 8)}`;
    edited({
      ...report,
      sections: report.sections.map((section) => {
        if (section.id !== sectionId) return section;
        const lines = [...section.lines];
        const at = lines.findIndex((line) => line.id === lineId);
        lines.splice(at + 1, 0, { id, text: "", status: "edited", warnings: [] });
        return { ...section, lines };
      }),
    });
    return `${sectionId}/${id}`;
  }

  // The box that shows the spoken words. Its height can be dragged with the
  // bar above it, and it grows by itself when the dictation outgrows it.
  const BOX_MIN = 96;
  const boxRef = useRef<HTMLTextAreaElement>(null);
  const panelRef = useRef<HTMLElement>(null);
  // The height the doctor chose by dragging. The box never goes below it.
  const boxBase = useRef(BOX_MIN);
  // Before the cursor: what was said, then the words still being heard.
  const spokenWords = [draft, dictation.interim].filter(Boolean).join(" ");
  const shownWords = joinTail(spokenWords, tail, glued && !dictation.interim);

  function fitBox() {
    const box = boxRef.current;
    if (!box) return;
    // Leave room for the log and the buttons: at most 55% of the panel.
    const most = Math.max(BOX_MIN, Math.round((panelRef.current?.clientHeight ?? 600) * 0.55));
    const base = Math.min(Math.max(boxBase.current, BOX_MIN), most);
    boxBase.current = base;
    box.style.height = `${base}px`;
    box.style.height = `${Math.min(Math.max(base, box.scrollHeight + 2), most)}px`;
  }

  useLayoutEffect(() => {
    fitBox();
    if (!dictation.recording) return;
    for (const field of [boxRef.current, messageRef.current]) {
      if (!field) continue;
      // While speaking at the end, keep the newest words in view.
      if (!tail) field.scrollTop = field.scrollHeight;
      // The cursor stays where the words are going in, even as they arrive.
      const at = spokenWords.length;
      if (field.ownerDocument.activeElement === field && field.selectionStart === field.selectionEnd && field.selectionStart !== at) {
        field.setSelectionRange(at, at);
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [shownWords, dictation.recording]);

  useEffect(() => {
    const stored = Number(localStorage.getItem("lumenai-dictation-box"));
    if (stored >= BOX_MIN) {
      boxBase.current = stored;
      fitBox();
    }
  }, []);

  function resizeBox(height: number) {
    boxBase.current = height;
    fitBox();
    try {
      localStorage.setItem("lumenai-dictation-box", String(boxBase.current));
    } catch {
      // Not remembered for next time; the size still applies now.
    }
  }

  function dragBox(event: React.PointerEvent<HTMLDivElement>) {
    const handle = event.currentTarget;
    const startY = event.clientY;
    const startHeight = boxRef.current?.offsetHeight ?? boxBase.current;
    try {
      // Keeps the drag going when the pointer leaves the thin bar.
      handle.setPointerCapture(event.pointerId);
    } catch {
      // Capture is unavailable for this pointer; the drag still works over the bar.
    }
    const move = (moved: PointerEvent) => resizeBox(startHeight + (startY - moved.clientY));
    const end = () => {
      handle.removeEventListener("pointermove", move);
      handle.removeEventListener("pointerup", end);
      handle.removeEventListener("pointercancel", end);
    };
    handle.addEventListener("pointermove", move);
    handle.addEventListener("pointerup", end);
    handle.addEventListener("pointercancel", end);
  }

  const flaggedLines = report.sections
    .flatMap((section) => section.lines)
    .filter((line) => line.warnings.length > 0).length;

  const status = dictation.recording
    ? "listening"
    : dictation.starting
      ? "starting"
      : busy
        ? "writing"
        : "ready";

  // Report text looks like plain text until it is hovered or clicked into.
  const lineClass =
    "block w-full resize-none rounded-lg border border-transparent bg-transparent px-2.5 py-1 text-ink outline-none transition-colors [field-sizing:content] hover:border-ink/60 focus:border-teal focus:bg-surface";

  const floatingPortal = floating.win && (
      <FloatingBox
        win={floating.win}
        status={status}
        words={shownWords}
        note=""
        problem={failed?.message || error || dictation.error}
        onType={setDraft}
        onMic={toggleMic}
        onSend={() => send(Promise.resolve(draft))}
      />
  );

  const dialogs = (
    <>
      {labCompare.dialog}
      {future && <TemplateChooser open={choosing} onOpenChange={setChoosing} onPick={(id) => void pickTemplate(id)} />}
      {finalWanted && <FinalizeDialog
        open={showFinal}
        onClose={() => setShowFinal(false)}
        printHtml={showFinal ? finalHtml : ""}
        finalizedAt={finalizedAt}
        hasLetterhead={identity.letterheadEnabled && Boolean(identity.headerImage || identity.footerImage)}
        hasSignature={Boolean(identity.signatureText.trim() || identity.signatureImage)}
        flaggedLines={flaggedLines}
        onPrint={print}
        onCopy={() => copy(report)}
      />}

      {historyOpen && (
        <PatientHistoryDialog
          open={historyOpen}
          context={assistAi.context}
          onClose={() => setHistoryOpen(false)}
          onSave={(next) => {
            const before = assistAi.contextRef.current;
            assistAi.setContext(next);
            setHistoryOpen(false);
            toast.success("Patient history saved");
            // What changed is checked again: the history guides the checklist, the studies the comparison.
            // Before anything is dictated there is nothing to check yet; the first dictation runs both.
            const started = log.length > 0;
            if (started && next.history?.text !== before.history?.text) void assistAi.runChecklist();
            if (started && JSON.stringify(next.priors) !== JSON.stringify(before.priors)) void assistAi.runCompare();
          }}
        />
      )}
      {patientWanted && <PatientDialog
        open={patientAsk !== null}
        initial={patientDraft}
        purpose={patientAsk ?? "save"}
        busy={saving}
        onCancel={() => {
          afterSave.current = null;
          setPatientAsk(null);
        }}
        onSubmit={submitPatient}
      />}

      {/* Finalize could not check the impression against the findings: the doctor decides. */}
      <Dialog.Root
        open={uncheckedFinal}
        onOpenChange={(open) => {
          if (open) return;
          setUncheckedFinal(false);
          finalizing.current = false;
        }}
      >
        <Dialog.Portal>
          <Dialog.Backdrop className="app-backdrop fixed inset-0 z-50 bg-[#06110f]/50" />
          <Dialog.Popup className="app-layer sheet fixed left-1/2 top-1/2 z-50 w-[min(30rem,calc(100vw-2rem))] -translate-x-1/2 -translate-y-1/2 rounded-3xl border border-ink/20 bg-surface p-6 shadow-[0_24px_70px_-20px_rgb(6_17_15/0.55)] outline-none sm:p-8">
            <Dialog.Title className="text-[1.4rem] font-semibold tracking-[-0.02em]">
              Finalize without the check?
            </Dialog.Title>
            <Dialog.Description className="mt-2 text-[1.02rem] leading-relaxed text-ink-soft">
              The impression could not be checked against the findings just now. Read them together before you sign, or try the check again.
            </Dialog.Description>
            <div className="mt-6 flex flex-col gap-2.5">
              <button
                type="button"
                onClick={() => {
                  setUncheckedFinal(false);
                  finalize();
                }}
                className={`${buttonClass.primary} h-12`}
              >
                Try the check again
              </button>
              <button
                type="button"
                onClick={() => {
                  setUncheckedFinal(false);
                  finalize(true);
                }}
                className={`${buttonClass.secondary} h-12`}
              >
                I have checked it, finalize
              </button>
              <Dialog.Close className={`${buttonClass.quiet} h-12`}>Keep editing</Dialog.Close>
            </div>
          </Dialog.Popup>
        </Dialog.Portal>
      </Dialog.Root>

      <Dialog.Root open={pending !== null} onOpenChange={(open) => !open && setPending(null)}>
        <Dialog.Portal>
          <Dialog.Backdrop className="app-backdrop fixed inset-0 z-50 bg-[#06110f]/50" />
          <Dialog.Popup className="app-layer sheet fixed left-1/2 top-1/2 z-50 w-[min(30rem,calc(100vw-2rem))] -translate-x-1/2 -translate-y-1/2 rounded-3xl border border-ink/20 bg-surface p-6 shadow-[0_24px_70px_-20px_rgb(6_17_15/0.55)] outline-none sm:p-8">
            <Dialog.Title className="text-[1.4rem] font-semibold tracking-[-0.02em]">
              Discard this draft?
            </Dialog.Title>
            <Dialog.Description className="mt-2 text-[1.02rem] leading-relaxed text-ink-soft">
              {savedId
                ? "You changed this report after saving it. Starting a new one loses those changes."
                : "This draft is not saved. Starting a new report loses it."}
            </Dialog.Description>
            <div className="mt-6 flex flex-col gap-2.5">
              <button
                type="button"
                disabled={saving}
                onClick={() => pending && startNew(pending)}
                className={`${buttonClass.danger} h-12`}
              >
                Discard draft
              </button>
              <button
                type="button"
                disabled={saving}
                onClick={() => {
                  const next = pending;
                  if (!next) return;
                  setPending(null);
                  requestSave(() => startNew(next));
                }}
                className={`${buttonClass.secondary} h-12`}
              >
                <FloppyDisk weight="bold" className="h-5 w-5" />
                {saving && <Spinner />}
                {saving ? "Saving" : "Save first"}
              </button>
              <Dialog.Close className={`${buttonClass.quiet} h-12`}>Keep editing</Dialog.Close>
            </div>
          </Dialog.Popup>
        </Dialog.Portal>
      </Dialog.Root>

      <Dialog.Root open={leaveTo !== null} onOpenChange={(open) => !open && setLeaveTo(null)}>
        <Dialog.Portal>
          <Dialog.Backdrop className="app-backdrop fixed inset-0 z-50 bg-[#06110f]/50" />
          <Dialog.Popup className="app-layer sheet fixed left-1/2 top-1/2 z-50 w-[min(30rem,calc(100vw-2rem))] -translate-x-1/2 -translate-y-1/2 rounded-3xl border border-ink/20 bg-surface p-6 shadow-[0_24px_70px_-20px_rgb(6_17_15/0.55)] outline-none sm:p-8">
            <Dialog.Title className="text-[1.4rem] font-semibold tracking-[-0.02em]">
              Save this report before leaving?
            </Dialog.Title>
            <Dialog.Description className="mt-2 text-[1.02rem] leading-relaxed text-ink-soft">
              {savedId
                ? "You changed this report after saving it. Leaving now loses those changes."
                : "This report is not saved. Leaving now loses it."}
            </Dialog.Description>
            <div className="mt-6 flex flex-col gap-2.5">
              <button
                type="button"
                disabled={saving}
                onClick={() => {
                  const to = leaveTo;
                  if (!to) return;
                  setLeaveTo(null);
                  requestSave(() => leave(to));
                }}
                className={`${buttonClass.primary} h-12`}
              >
                <FloppyDisk weight="bold" className="h-5 w-5" />
                Save and leave
              </button>
              <button
                type="button"
                disabled={saving}
                onClick={() => leaveTo && leave(leaveTo)}
                className={`${buttonClass.danger} h-12`}
              >
                Leave without saving
              </button>
              <Dialog.Close className={`${buttonClass.quiet} h-12`}>Keep editing</Dialog.Close>
            </div>
          </Dialog.Popup>
        </Dialog.Portal>
      </Dialog.Root>
    </>
  );

  // The new design's message box sizes itself, so it has its own ref.
  const messageRef = useRef<HTMLTextAreaElement>(null);
  const remaining = updatesLeft(credits);
  // Full screen: the report alone in the middle, the menu hidden, and the AI
  // Assistant shrunk to a floating box that can be made bigger.
  const [fullScreen, setFullScreen] = useState(false);
  const [assistantBig, setAssistantBig] = useState(false);
  function toggleFullScreen() {
    const next = !fullScreen;
    setFullScreen(next);
    setAssistantBig(false);
    // The browser's own full screen too, where it is allowed; the layout works without it.
    if (next && !document.fullscreenElement) document.documentElement.requestFullscreen?.().catch(() => {});
    if (!next && document.fullscreenElement) document.exitFullscreen().catch(() => {});
  }
  useEffect(() => {
    const root = document.documentElement;
    if (fullScreen) root.dataset.reportFocus = "";
    else delete root.dataset.reportFocus;
    // Leaving the browser's full screen with Escape leaves this one too.
    const left = () => !document.fullscreenElement && setFullScreen(false);
    document.addEventListener("fullscreenchange", left);
    return () => {
      document.removeEventListener("fullscreenchange", left);
      delete root.dataset.reportFocus;
    };
  }, [fullScreen]);
  const wide = useWide();
  // Swiping up on the dock's handle opens the chat; down closes it.
  const swipeFrom = useRef<number | null>(null);
  const timeOf = (iso: string) =>
    new Date(iso).toLocaleTimeString("en-IN", { hour: "numeric", minute: "2-digit", timeZone: "Asia/Kolkata" });
  // Both halves are the same kind of object: a white card on the grey canvas.
  const CARD =
    "flex min-h-0 flex-col overflow-clip rounded-[28px] border border-line bg-surface shadow-[0_1px_2px_rgb(10_13_12/0.05),0_22px_60px_-34px_rgb(10_13_12/0.4)]";
  const ICON_BUTTON =
    "grid h-10 w-10 shrink-0 place-items-center rounded-full text-ink-soft transition-colors hover:bg-ink/[0.06] hover:text-ink disabled:opacity-40";

  if (future) {
    const waitingStyle = pendingStyle(Object.values(reviews).flat());
    return (
      <main
        // On a phone the report has the screen; room is left at the bottom for the docked AI Assistant.
        className="flex min-w-0 flex-1 flex-col max-lg:pb-[calc(14rem+env(safe-area-inset-bottom))] lg:h-[100dvh] lg:gap-4 lg:p-4 lg:flex-none lg:flex-row lg:overflow-clip">
        {/* Lines waiting for review are tinted amber on screen only. */}
        {waitingStyle && <style>{waitingStyle}</style>}
        <Dialog.Root open={gate !== null} onOpenChange={(open) => !open && setGate(null)}>
          <Dialog.Portal>
            <Dialog.Backdrop className={BACKDROP} />
            <Dialog.Popup className={POPUP}>
              <Dialog.Title className="text-[1.3rem] font-semibold tracking-[-0.02em]">
                {pendingCount === 1 ? "1 AI change is" : `${pendingCount} AI changes are`} not reviewed yet
              </Dialog.Title>
              <Dialog.Description className="mt-2 text-ink-soft">
                The lines marked in amber were written by the AI and are waiting for you. Accept them to go on, or review them in the chat first.
              </Dialog.Description>
              <div className="mt-6 flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => {
                    const run = gate?.run;
                    acceptAllWaiting();
                    reviewedRef.current = true;
                    setGate(null);
                    toast.success("All AI changes accepted");
                    run?.();
                  }}
                  className={buttonClass.primary}
                >
                  Accept all and continue
                </button>
                <Dialog.Close className={buttonClass.secondary}>Review first</Dialog.Close>
              </div>
            </Dialog.Popup>
          </Dialog.Portal>
        </Dialog.Root>
        {/* The report. */}
        <section
          aria-label="Report"
          // On a phone the report is the page itself: edge to edge, scrolled with
          // the screen, with the dock of controls fixed below it.
          className={`${CARD} order-2 min-w-0 flex-1 max-lg:flex-none max-lg:overflow-visible max-lg:rounded-none max-lg:border-0 max-lg:bg-ink/[0.035] max-lg:shadow-none lg:order-1 lg:min-h-0 ${fullScreen ? "lg:mx-auto lg:max-w-[72rem]" : ""}`}
        >
          {/* Two rows. First: whose report, where it stands, and the tools used
              less often. Second: the template it started from, then the pair
              of closing steps (Validate, Finalize), then Copy on its own. */}
          <header className="@container shrink-0 border-b border-line max-lg:border-b-0">
            {/* Phone: one block. The template on top left with the tools on the
                right, then whose report it is and where it stands. */}
            <div className="flex h-12 items-center gap-2 border-b border-line bg-ink/[0.02] pl-[11px] pr-4 max-lg:h-auto max-lg:flex-wrap max-lg:gap-y-1 max-lg:border-b-0 max-lg:bg-transparent max-lg:px-3 max-lg:pb-2 max-lg:pt-3">
              <TemplatePicker
                current={template}
                onPick={pickTemplate}
                className="min-w-0 max-w-[13rem] flex-shrink !border-transparent !bg-ink/[0.06] !pl-4 !pr-3 hover:!bg-ink/[0.09] lg:!hidden [&>svg]:!h-3.5 [&>svg]:!w-3.5"
              />
              <div className="contents max-lg:order-2 max-lg:flex max-lg:min-w-0 max-lg:basis-full max-lg:items-center max-lg:gap-1.5">
              <Tip label="New report">
                <button type="button" onClick={() => setChoosing(true)} aria-label="New report" className={`${ICON_BUTTON} shrink-0`}>
                  <Plus weight="bold" className="h-5 w-5" />
                </button>
              </Tip>
              {/* The patient: a label on the document, not its headline. */}
              <Tip label={hasPatient(patient) ? "Change patient details" : "Add patient details"}>
                <button
                  type="button"
                  onClick={() => setPatientAsk("edit")}
                  className="-mx-1 flex min-w-0 items-baseline gap-2 rounded-md px-1.5 py-0.5 text-left transition-colors hover:bg-ink/[0.05]"
                >
                  {hasPatient(patient) ? (
                    <>
                      <span className="truncate text-[0.95rem] font-semibold text-ink">{patient.name}</span>
                      {ageSex(patient) && <span className="shrink-0 text-[0.88rem] text-ink-soft">{ageSex(patient)}</span>}
                    </>
                  ) : (
                    // Without a name the report goes by the moment it was first saved, as in Reports.
                    <span className="truncate text-[0.95rem] font-semibold text-ink-quiet">
                      {createdAt ? `Report · ${formatDateTime(createdAt)}` : savedId ? "No patient name" : "New report"}
                    </span>
                  )}
                </button>
              </Tip>
              {/* Where the report stands, beside whose it is. */}
              <span className="ml-1 flex shrink-0 items-center gap-1.5">
                <span
                  className={`shrink-0 rounded px-1.5 py-px text-[0.68rem] font-bold uppercase tracking-[0.06em] ${finalizedAt && !dirty ? "bg-teal/[0.12] text-teal-deep" : "bg-ink/[0.07] text-ink-soft"}`}
                  title={
                    finalizedAt && !dirty
                      ? "Finalized"
                      : finalizedAt
                        ? "Changed after finalizing"
                        : savedId && !dirty
                          ? "Saved as a draft"
                          : savedId
                            ? "Changes not saved"
                            : "Not saved yet"
                  }
                >
                  {finalizedAt && !dirty ? "Final" : "Draft"}
                </span>
                {/* On a narrow screen the patient's name needs the room: the
                    Validate button below says the same thing. */}
                <span
                  className={`shrink-0 rounded px-1.5 py-px text-[0.68rem] font-bold uppercase tracking-[0.06em] @max-md:hidden ${
                    validation === 0
                      ? "bg-teal/[0.12] text-teal-deep"
                      : validation
                        ? "bg-amber-tint text-amber-deep"
                        : "bg-ink/[0.07] text-ink-soft"
                  }`}
                >
                  {validation === 0 ? "Validated" : validation ? `${validation} to fix` : "Not validated"}
                </span>
                {/* Test accounts only (a model set by staff, or the picker): which
                    model writes this account's reports, so tests are read right. */}
                {(modelPicker || reportModel) && !lab && (
                  <span
                    className="shrink-0 rounded bg-ink/[0.07] px-1.5 py-px text-[0.68rem] font-bold uppercase tracking-[0.06em] text-ink-soft @max-md:hidden"
                    title="Model that writes this account's reports (test account)"
                  >
                    AI: {pickerModel(modelPicker ? model : reportModel)?.name ?? (modelPicker ? model : reportModel)}
                  </span>
                )}
              </span>
              </div>

              <div className="ml-auto flex shrink-0 items-center gap-0.5 max-lg:order-1">
                <SendFeedback className={ICON_BUTTON} />
                {/* The patient's history and previous studies, for AI Assist. */}
                {assistOn && (
                  <Tip
                    label={
                      assistAi.context.history || assistAi.context.priors.length
                        ? `Patient history: ${[
                            assistAi.context.history ? "history" : "",
                            assistAi.context.priors.length
                              ? `${assistAi.context.priors.length} previous ${assistAi.context.priors.length === 1 ? "study" : "studies"}`
                              : "",
                          ]
                            .filter(Boolean)
                            .join(", ")}`
                        : "Patient history and previous studies"
                    }
                  >
                    <button
                      type="button"
                      onClick={() => setHistoryOpen(true)}
                      aria-label="Patient history"
                      className={`${ICON_BUTTON} relative`}
                    >
                      <ClipboardText weight="bold" className="h-5 w-5" />
                      {(assistAi.context.history || assistAi.context.priors.length > 0) && (
                        <span aria-hidden="true" className="absolute right-1.5 top-1.5 h-2 w-2 rounded-full bg-teal ring-2 ring-surface" />
                    )}
                  </button>
                </Tip>
                )}
                <Tip label="Print or PDF" shortcut={keyText(shortcuts.print, mac, " + ")}>
                  <button type="button" onClick={print} disabled={busy} aria-label="Print or PDF" className={ICON_BUTTON}>
                    <Printer weight="bold" className="h-5 w-5" />
                  </button>
                </Tip>
                {/* Saved by itself, as in Google Docs: the state is shown, not a button to press.
                    Nothing shows for a new report that has not been touched yet. */}
                {(savedId !== null || dirty) && (
                  <Tip
                    label={
                      saveFailedFor && dirty
                        ? "Could not save. Press to try again"
                        : saving || dirty
                          ? "Saving your changes"
                          : "All changes saved in Reports"
                    }
                    shortcut={keyText(shortcuts.save, mac, " + ")}
                  >
                    <button
                      type="button"
                      onClick={() => requestSave()}
                      disabled={saving || busy || !dirty}
                      aria-live="polite"
                      className={`mr-1 inline-flex h-9 shrink-0 items-center gap-1.5 rounded-full px-2.5 text-[0.85rem] font-semibold transition-colors hover:bg-ink/[0.06] disabled:hover:bg-transparent ${
                        saveFailedFor && dirty ? "text-flag" : "text-ink-soft"
                      }`}
                    >
                      {saveFailedFor && dirty ? (
                        <CloudSlash weight="bold" className="h-[18px] w-[18px]" />
                      ) : saving || dirty ? (
                        <CircleNotch weight="bold" className="h-[18px] w-[18px] animate-spin" />
                      ) : (
                        <CloudCheck weight="bold" className="h-[18px] w-[18px]" />
                      )}
                      <span className="@max-md:hidden">
                        {saveFailedFor && dirty ? "Not saved" : saving || dirty ? "Saving…" : "Saved"}
                      </span>
                    </button>
                  </Tip>
                )}
                <Tip label={fullScreen ? "Exit full screen" : "Full screen"}>
                  <button
                    type="button"
                    onClick={toggleFullScreen}
                    aria-pressed={fullScreen}
                    aria-label={fullScreen ? "Exit full screen" : "Full screen"}
                    className={`${ICON_BUTTON} hidden lg:grid`}
                  >
                    {fullScreen ? <CornersIn weight="bold" className="h-5 w-5" /> : <CornersOut weight="bold" className="h-5 w-5" />}
                  </button>
                </Tip>
              </div>
            </div>

            {/* On a phone the template sits on top left and the rest is in the dock. */}
            <div className="flex flex-wrap items-center gap-x-3 gap-y-2 py-2 pl-[11px] pr-4 max-lg:hidden">
              {/* Where the draft started: a quiet detail. Its text, the + above and the undo arrow below share one left edge. */}
              <TemplatePicker
                current={template}
                onPick={pickTemplate}
                className="!h-8 min-w-0 max-w-[18rem] !gap-1 !rounded-md !border-transparent !bg-transparent !px-[9px] !text-[0.85rem] !font-medium !text-ink-soft hover:!bg-ink/[0.05] hover:!text-ink focus-visible:!border-teal focus-visible:!text-ink data-[popup-open]:!bg-ink/[0.06] [&>svg]:!h-3 [&>svg]:!w-3"
              />

              {/* On a phone these live in the dock at the bottom, in reach of the thumb. */}
              <div className="ml-auto flex shrink-0 items-center gap-3 max-lg:hidden">
                {/* One family: the two closing steps on a shared track. */}
                <div className="flex items-center gap-0.5 rounded-full bg-ink/[0.05] p-0.5">
                  <ValidateButton
                    getLines={() => editorRef.current?.getLines() ?? []}
                    fixText={(line, find, replace) => editorRef.current?.fixText(line, find, replace) ?? false}
                    disabled={saving || busy}
                    validated={validation === 0}
                    onChecked={() => setCredits(afterOneUpdate)}
                    onIssues={checkResult}
                    organIssues={organIssues}
                    removeEmptyLines={() => editorRef.current?.removeEmptyLines() ?? 0}
                    getContext={future ? validateContext : undefined}
                    fixImpression={future ? fixImpression : undefined}
                    checkRequest={wide ? checkRequest : 0}
                    onCheckFailed={() => finalizing.current && setUncheckedFinal(true)}
                  />
                  {/* Always open: a report typed by hand, or a normal study, is finalized the same way. */}
                  <Tip label={finalizedAt && !dirty ? "Finalized: view it as it prints" : "Finalize: check details, save as final"}>
                    <button
                      type="button"
                      onClick={() => {
                        if (finalizedAt && !dirty) setShowFinal(true);
                        else finalize();
                      }}
                      disabled={saving || busy}
                      className={`${STEP} ${finalizedAt && !dirty ? STEP_DONE : "font-bold text-ink"}`}
                    >
                      {saving && patientAsk === "finalize" ? (
                        <Spinner />
                      ) : finalizedAt && !dirty ? (
                        <CheckCircle weight="fill" className={`${STEP_ICON} text-teal`} />
                      ) : (
                        <Circle weight="bold" className={`${STEP_ICON} text-ink-quiet`} />
                      )}
                      {finalizedAt && !dirty ? "Finalized" : "Finalize"}
                    </button>
                  </Tip>
                </div>

                <span aria-hidden="true" className="h-6 w-px bg-ink/15" />

                {/* On its own: works at any time. */}
                <Tip label="Copy report" shortcut={keyText(shortcuts.copy, mac, " + ")}>
                  <button
                    type="button"
                    onClick={() => copy(report)}
                    disabled={busy}
                    className="inline-flex h-10 shrink-0 items-center gap-2 rounded-full border border-ink/35 px-4 text-[0.95rem] font-bold text-ink transition-colors hover:bg-ink/[0.05] active:scale-[0.98] disabled:opacity-50"
                  >
                    {/* Always the same: the report can be copied at any time, as it reads now. */}
                    <Copy weight="bold" className="h-[18px] w-[18px]" />
                    Copy
                  </button>
                </Tip>
              </div>
            </div>
          </header>

          {flaggedLines > 0 && (
            <p
              role="alert"
              className="flex shrink-0 items-center gap-2 border-b border-flag/30 bg-flag/10 px-5 py-2 text-[0.95rem] font-semibold text-flag"
            >
              <WarningCircle weight="fill" className="h-5 w-5 shrink-0" />
              {flaggedLines} {flaggedLines === 1 ? "line needs" : "lines need"} checking before you sign.
            </p>
          )}

          {/* The report editor: every line can be edited and formatted. */}
          <ReportEditor
            key={editorSeed}
            ref={editorRef}
            variant="embedded"
            // A phone shows the words at a readable size, not an A4 sheet to scroll sideways.
            pageHeightMm={a4Canvas && wide ? pageHeightMm : undefined}
            phoneToolbar={false}
            initialDoc={initialDoc}
            profile={profile}
            onChange={editorChanged}
            overlay={(editor) => editorVoice.render(editor, lineVoiceBlocked)}
            footer={
              // The sign-off travels with every copy and print. It is set in Settings.
              (signature.image || signature.text) && (
                <div className="mt-8" aria-label="Your signature">
                  {signature.image && (
                    // eslint-disable-next-line @next/next/no-img-element -- a stored data URL
                    <img src={signature.image} alt="Your signature" className="h-14 w-auto rounded bg-[#fff]" />
                  )}
                  {signature.text.split("\n").map((line, index) => (
                    <p key={index} className={index === 0 ? "font-bold" : ""}>
                      {line}
                    </p>
                  ))}
                </div>
              )
            }
          />
        </section>

        {/* Dictation: a conversation. The doctor's words on the right, what
            Radmatic did with them on the left. */}
        {/* In full screen it floats in the corner, small until made bigger. */}
        {/* Phone: with the chat pulled up, the report dims behind it; a tap there closes it. */}
        {assistantBig && !wide && (
          <div aria-hidden="true" onClick={() => setAssistantBig(false)} className="fixed inset-0 z-20 bg-[#06110f]/35 lg:hidden" />
        )}
          <section
            ref={panelRef}
            aria-label="AI Assistant"
            // On a phone or tablet it docks at the bottom of the screen: the speak
            // controls always in reach, the chat pulled up as a sheet when wanted.
            className={`${CARD} order-1 w-full shrink-0 max-lg:fixed max-lg:inset-x-0 max-lg:bottom-[var(--kb,0px)] max-lg:z-30 max-lg:rounded-b-none max-lg:border-x-0 max-lg:border-b-0 max-lg:pb-[env(safe-area-inset-bottom)] max-lg:shadow-[0_-14px_34px_-20px_rgb(6_17_15/0.45)] lg:order-2 lg:max-w-[24.75rem] xl:max-w-[25.75rem] ${
              assistantBig ? "max-lg:h-[calc(var(--vvh,100dvh)*0.85)]" : ""
            } ${
              fullScreen
                ? `lg:fixed lg:bottom-5 lg:right-5 lg:z-40 lg:!shadow-[0_30px_80px_-24px_rgb(10_13_12/0.55)] ${
                    assistantBig ? "lg:h-[min(46rem,calc(100dvh-6.75rem))]" : ""
                  }`
                : ""
            }`}
          >
            {/* Phone: a handle to pull the chat up, and what waits in it. */}
            <button
              type="button"
              onClick={() => setAssistantBig((big) => !big)}
              onPointerDown={(event) => (swipeFrom.current = event.clientY)}
              onPointerUp={(event) => {
                const from = swipeFrom.current;
                swipeFrom.current = null;
                if (from === null) return;
                if (from - event.clientY > 24) setAssistantBig(true);
                if (event.clientY - from > 24) setAssistantBig(false);
              }}
              aria-expanded={assistantBig}
              aria-label={assistantBig ? "Close the AI chat" : "Open the AI chat"}
              className="flex w-full shrink-0 touch-none flex-col items-center gap-1.5 pb-1 pt-2 lg:hidden"
            >
              <span aria-hidden="true" className="h-1.5 w-10 rounded-full bg-ink/20" />
              {!assistantBig && pendingCount > 0 && (
                <span className="flex items-center gap-1.5 rounded-full bg-amber-tint px-3 py-1 text-[0.82rem] font-semibold text-amber-deep">
                  <Sparkle weight="fill" className="h-3.5 w-3.5" />
                  {pendingCount === 1 ? "1 AI change waits" : `${pendingCount} AI changes wait`} for review
                </span>
              )}
            </button>
            <header
              className={`flex shrink-0 items-center justify-between border-b border-line px-5 py-3 max-lg:py-1 ${assistantBig ? "" : "max-lg:hidden"}`}
            >
              <h1 className="text-[1.25rem] font-bold tracking-[-0.02em] max-lg:text-[1.05rem]">AI Assistant</h1>
              {/* The microphone button says what is happening, so this corner holds the panel's own actions. */}
              <div className="flex items-center gap-1">
                {/* AI report updates left today, beside the assistant that uses them.
                    The pilot has no daily limit yet, so a stand-in number shows. */}
                <span
                  title={`${remaining ?? 999} AI report updates left today`}
                  className={`mr-1 flex h-8 items-center gap-1 rounded-full bg-ink/[0.05] px-2.5 text-[0.85rem] font-semibold tabular-nums ${
                    remaining !== null && remaining <= 10 ? "text-amber-deep" : "text-ink-soft"
                  }`}
                >
                  <Sparkle weight="fill" className="h-3.5 w-3.5 shrink-0 text-teal" />
                  {remaining ?? 999}
                  <span className="sr-only"> AI report updates left today</span>
                </span>
                {/* On a phone this opens the chat as a sheet; in full screen it makes the floating box bigger. */}
                {
                  <Tip label={assistantBig ? "Make smaller" : "Make bigger"}>
                    <button
                      type="button"
                      onClick={() => setAssistantBig((big) => !big)}
                      aria-pressed={assistantBig}
                      aria-label={assistantBig ? "Make smaller" : "Make bigger"}
                      className={`h-10 place-items-center rounded-full px-3 text-ink transition-colors hover:bg-ink/[0.08] max-lg:bg-ink/[0.06] lg:w-10 lg:px-0 ${
                        fullScreen ? "grid" : "grid lg:hidden"
                      }`}
                    >
                      {/* Phone: a "Chat" pill that pulls the conversation up or down. */}
                      <span className="flex items-center gap-1 text-[0.9rem] font-semibold lg:hidden">
                        Chat
                        <CaretDown weight="bold" className={`h-4 w-4 transition-transform ${assistantBig ? "" : "rotate-180"}`} />
                      </span>
                      <span className="hidden lg:block">
                        {assistantBig ? (
                          <ArrowsInSimple weight="bold" className="h-5 w-5" />
                        ) : (
                          <ArrowsOutSimple weight="bold" className="h-5 w-5" />
                        )}
                      </span>
                    </button>
                  </Tip>
                }
                {modelPicker && !lab && <ModelPicker value={model} onChange={chooseModel} />}
                <AssistantMenu
                  getDoc={() => editorRef.current?.getDoc()}
                  suggestedName={`${template.name} copy`}
                  canClear={log.length > 0}
                  onClear={() => setLog([])}
                  floatingBox={floatingBox}
                  onFloatingBoxChange={setFloatingBox}
                  macroMode={macroMode}
                  onMacroModeChange={setMacroMode}
                />
              </div>
            </header>

            {floatingPortal}

            <ol
              className={`flex max-h-72 min-h-0 flex-1 flex-col gap-5 overflow-y-auto overscroll-contain bg-ink/[0.025] px-5 py-5 lg:max-h-none ${
                fullScreen && !assistantBig ? "lg:hidden" : ""
              } ${
                // On a phone the chat shows only when pulled up.
                assistantBig ? "" : "max-lg:hidden"
              }`}
            >
              {log.length === 0 && !writing && !failed && (
                <li className="m-auto flex max-w-[18rem] flex-col items-center gap-2 py-6 text-center">
                  <span className="grid h-12 w-12 place-items-center rounded-full bg-teal/[0.12] text-teal-deep">
                    <Microphone weight="fill" className="h-6 w-6" />
                  </span>
                  <p className="text-[1.02rem] font-semibold">Say only what is abnormal</p>
                  <p className="text-[0.92rem] text-ink-soft">Everything you do not mention stays normal.</p>
                </li>
              )}

              {log.map((entry) => {
                const flagged = entry.changes.filter((change) => change.flagged).length;
                const open = openEntry === entry.id;
                return (
                  <li key={entry.id} className="flex flex-col gap-2">
                    <p className="t-meta text-center">{timeOf(entry.at)}</p>
                    {/* What the doctor said. */}
                    <p className="ml-9 self-end whitespace-pre-line rounded-[1.1rem] rounded-br-md bg-amber-tint px-3.5 py-2 text-[0.94rem] leading-snug text-ink shadow-[inset_0_0_0_1px_rgb(122_76_5/0.18)]">
                      {exactWords === entry.id && entry.heard ? entry.heard : entry.dictation}
                    </p>
                    {/* Tidied by the AI: corrections applied, false starts dropped. */}
                    {entry.heard && (
                      <button
                        type="button"
                        onClick={() => setExactWords((shown) => (shown === entry.id ? null : entry.id))}
                        className="-mt-1 mr-1 self-end text-[0.82rem] font-semibold text-ink-soft underline decoration-ink/30 underline-offset-2 hover:text-ink"
                      >
                        {exactWords === entry.id
                          ? "Show as meant"
                          : `${entry.correctedLater ? "Corrected later" : "Tidied"} · Show exact words`}
                      </button>
                    )}
                    {/* What happened to the report. */}
                    {/* The AI's reply, marked with the assistant's sparkle. */}
                    <div className="mr-9 flex items-start gap-2 self-start">
                      <span
                        aria-hidden="true"
                        className={`mt-0.5 grid h-7 w-7 shrink-0 place-items-center rounded-full ${
                          flagged ? "bg-flag/10 text-flag" : "bg-teal/[0.12] text-teal-deep"
                        }`}
                      >
                        <Sparkle weight="fill" className="h-4 w-4" />
                      </span>
                      <div
                        className={`rounded-[1.1rem] rounded-tl-md border px-3.5 py-2 leading-snug ${
                          flagged ? "border-flag/50 bg-flag/[0.08]" : "border-line bg-surface"
                        }`}
                      >
                        <p className={`text-[0.9rem] font-semibold ${flagged ? "text-flag" : "text-ink"}`}>
                          {flagged
                            ? `${flagged} ${flagged === 1 ? "line" : "lines"} to check`
                            : entry.kind === "created"
                              ? "Report created"
                              : entry.kind === "updated"
                                ? "Report updated"
                                : "Nothing to change"}
                        </p>
                        {entry.model && (
                          <p className="text-[0.8rem] font-semibold text-ink-soft">
                            by {pickerModel(entry.model)?.name ?? entry.model}
                          </p>
                        )}
                        {entry.changes.length > 0 && (
                          <button
                            type="button"
                            onClick={() => setOpenEntry(open ? null : entry.id)}
                            aria-expanded={open}
                            className="flex items-center gap-1 text-[0.85rem] text-ink-soft hover:text-ink"
                          >
                            {entry.changes.length} {entry.changes.length === 1 ? "line" : "lines"} changed
                            <CaretDown weight="bold" className={`h-3.5 w-3.5 transition-transform ${open ? "rotate-180" : ""}`} />
                          </button>
                        )}
                        {open && entry.changes.length > 0 && (
                          <ul className="mt-1.5 flex flex-col gap-1">
                            {entry.changes.map((change, index) => (
                              <li key={index} className="text-[0.85rem] leading-snug">
                                <span className="font-bold">{tidyHeading(change.heading)}: </span>
                                <span className={change.flagged ? "text-flag" : "text-ink-soft"}>{change.text}</span>
                              </li>
                            ))}
                          </ul>
                        )}
                        {/* The radiologist decides what stays: nothing the AI wrote is final until accepted. */}
                        <AiReview
                          changes={reviews[entry.id] ?? []}
                          onAccept={(keys) => settleChanges(entry.id, keys, "accepted")}
                          onIgnore={(keys) => settleChanges(entry.id, keys, "ignored")}
                          onUndo={(keys) => settleChanges(entry.id, keys, "ignored")}
                        />
                      </div>
                    </div>
                  </li>
                );
              })}

              {/* AI Assist: what the clinician will need, and the previous studies. */}
              {assistOn && (
                <>
                  <ChecklistCard
                    checklist={assistAi.assist.checklist}
                    running={assistAi.running.checklist}
                    error={assistAi.errors.checklist}
                    stale={Boolean(assistAi.assist.checklist) && assistAi.assist.checklist?.basis !== assistBasis}
                    busy={busy}
                    onRerun={() => void assistAi.runChecklist()}
                    onDecide={(id, status, add) => void decideChecklist(id, status, add)}
                  />
                  <CompareCard
                    comparison={assistAi.assist.comparison}
                    priors={assistAi.context.priors}
                    running={assistAi.running.compare}
                    error={assistAi.errors.compare}
                    stale={Boolean(assistAi.assist.comparison) && assistAi.assist.comparison?.basis !== assistBasis}
                    busy={busy}
                    onRerun={() => void assistAi.runCompare()}
                    onDecide={(id, status, add, reason) => void decideCompare(id, status, add, reason)}
                  />
                </>
              )}

              {writing && (
                <li className="flex flex-col gap-2">
                  <p className="ml-9 self-end whitespace-pre-line rounded-[1.1rem] rounded-br-md bg-amber-tint px-3.5 py-2 text-[0.94rem] leading-snug text-ink">
                    {writing}
                  </p>
                  <div className="mr-9 flex items-start gap-2 self-start">
                    <span aria-hidden="true" className="mt-0.5 grid h-7 w-7 shrink-0 place-items-center rounded-full bg-teal/[0.12] text-teal-deep">
                      <Sparkle weight="fill" className="h-4 w-4 animate-pulse" />
                    </span>
                    <p className="flex items-center gap-2 rounded-[1.1rem] rounded-tl-md border border-line bg-surface px-3.5 py-2 text-[0.9rem] font-semibold text-ink-soft">
                      <CircleNotch weight="bold" className="h-4 w-4 animate-spin" />
                      Writing into the report
                    </p>
                  </div>
                </li>
              )}

              {failed && (
                <li role="alert" className="flex flex-col gap-2">
                  <p className="ml-9 self-end whitespace-pre-line rounded-[1.1rem] rounded-br-md bg-amber-tint px-3.5 py-2 text-[0.94rem] leading-snug text-ink">
                    {failed.text}
                  </p>
                  <div className="mr-9 self-start rounded-[1.1rem] rounded-tl-md border border-flag/50 bg-flag/[0.08] px-3.5 py-2">
                    <p className="text-[0.9rem] font-semibold text-flag">Not added to the report</p>
                    <p className="text-[0.85rem] text-flag">{failed.message}</p>
                    <button
                      type="button"
                      onClick={() => send(Promise.resolve(failed.text))}
                      disabled={busy || dictation.recording}
                      className={`${buttonClass.secondary} mt-2 h-10`}
                    >
                      <ArrowsClockwise weight="bold" className="h-4 w-4" />
                      Try again
                    </button>
                  </div>
                </li>
              )}
              <div ref={logEnd} />
            </ol>


            {/* One box to speak or type into, like a message box. */}
            <div className="flex shrink-0 flex-col gap-2.5 border-t border-line p-4 max-lg:gap-2 max-lg:border-t-0 max-lg:px-4 max-lg:pb-3 max-lg:pt-1">
              {dictation.access === "blocked" && !error && !dictation.error && (
                <p role="alert" className="flex items-start gap-2 rounded-2xl border border-flag/50 bg-flag/10 px-3.5 py-2.5 text-[0.92rem] font-semibold text-flag">
                  <WarningCircle weight="fill" className="mt-0.5 h-4 w-4 shrink-0" />
                  {MICROPHONE_MESSAGES.blocked}
                </p>
              )}
              {(error || dictation.error) && (
                <p role="alert" className="flex items-start gap-2 rounded-2xl border border-flag/50 bg-flag/10 px-3.5 py-2.5 text-[0.92rem] font-semibold text-flag">
                  <WarningCircle weight="fill" className="mt-0.5 h-4 w-4 shrink-0" />
                  {error || dictation.error}
                </p>
              )}
              {dictation.access === "ask" && !dictation.error && !error && (
                <p className="flex items-start gap-2 rounded-2xl bg-ink/[0.05] px-3.5 py-2.5 text-[0.92rem] leading-snug">
                  <Info weight="fill" className="mt-0.5 h-4 w-4 shrink-0 text-teal" />
                  {MICROPHONE_MESSAGES.ask}
                </p>
              )}

              {/* How to stop and fix a word without losing what was said. */}
              {(status === "listening" || (paused && status === "ready")) && shownWords.trim() !== "" && (
                <p className="flex items-center gap-2 px-1 text-[0.88rem] font-semibold text-ink-soft" aria-live="polite">
                  {paused ? (
                    <>
                      <PauseCircle weight="fill" className="h-4 w-4 shrink-0 text-amber-deep" />
                      Paused. Edit anywhere, then press Resume: new words go where the cursor is.
                    </>
                  ) : (
                    <>
                      <CursorText weight="bold" className="h-4 w-4 shrink-0 text-teal" />
                      Click anywhere in the words to carry on speaking there. You can type or delete too.
                    </>
                  )}
                </p>
              )}

              {/* Phone: one rounded box, as in a chat app. The words on top, the
                  buttons along its bottom, Start on the right. On a laptop the
                  two wrappers step aside and the buttons sit below the box. */}
              <div
                className={`lg:contents max-lg:rounded-[1.75rem] max-lg:p-[2px] max-lg:shadow-[0_20px_50px_-24px_rgb(11_31_29/0.35)] max-lg:transition-colors ${
                  status === "listening" ? "voice-ring" : "max-lg:bg-ink/15 max-lg:focus-within:bg-teal"
                }`}
              >
              <div className="lg:contents max-lg:flex max-lg:flex-col max-lg:gap-1 max-lg:rounded-[calc(1.75rem-2px)] max-lg:bg-surface max-lg:p-2">
              {/* The message box. While listening its edge becomes a slowly turning colour line. */}
              <div
                className={`rounded-[1.5rem] p-[2px] transition-colors max-lg:![background:transparent] max-lg:p-0 ${
                  status === "listening" ? "voice-ring" : "bg-ink/25 focus-within:bg-teal"
                }`}
              >
                <div className="rounded-[calc(1.5rem-2px)] bg-surface p-2 max-lg:p-0">
                  <div className="relative">
                    <textarea
                      ref={messageRef}
                      value={shownWords}
                      onChange={typed}
                      onKeyDown={(event) => {
                        if (event.key === "Enter" && !event.shiftKey) {
                          event.preventDefault();
                          if (!busy && !dictation.recording && draft.trim()) send(Promise.resolve(draft));
                        }
                      }}
                      readOnly={dictation.starting}
                      // While the microphone is on, a click in the words carries on speaking there.
                      onMouseUp={moveSpeaking}
                      onKeyUp={moveSpeaking}
                      onSelect={trackCaret}
                      aria-label="What you said"
                      placeholder={
                          status === "starting"
                            ? "Please wait…"
                            : status === "listening"
                              ? "Talk now. Your words appear here."
                              : "Speak your findings, or type them here"
                        }
                      // Grows with the words, so a long dictation can be read whole: up to half
                      // the screen on a laptop, 40% of what shows above a phone's keyboard, then scrolls.
                      className="max-h-[50dvh] min-h-16 w-full resize-none bg-transparent px-3 pt-2 max-lg:max-h-[calc(var(--vvh,100dvh)*0.4)] max-lg:min-h-11 max-lg:pt-2.5 [field-sizing:content] text-[1.02rem] leading-relaxed text-ink outline-none placeholder:text-ink-quiet"
                    />
                    {/* Macros in the box are marked; pointing at one shows it. */}
                    <MacroHighlights
                      fieldRef={messageRef}
                      text={shownWords}
                      draft={draft}
                      macros={macros}
                      onChange={setDraft}
                      editRequest={macroEditRequest}
                    />
                  </div>
                </div>
              </div>

              {/* Below the box, apart from its edge: speak on the left, send typed words on the right.
                  Phone: inside the box, Copy on the left and Start on the right. */}
              <div className="flex items-center gap-3 max-lg:gap-2">
                <VoiceButton
                  status={status}
                  readLevel={dictation.readLevel}
                  onQuiet={onSilence}
                  onClick={toggleMic}
                  disabled={busy || dictation.starting}
                  keyShortcut={shortcuts.dictate}
                  paused={paused}
                  className={`min-w-0 flex-1 max-lg:order-4 max-lg:flex-none max-lg:pl-[18px] max-lg:pr-[22px] ${
                    status === "ready" ? "max-lg:!bg-teal-deep max-lg:!text-surface max-lg:shadow-[0_0_0_6px_rgb(15_118_110/0.12)]" : ""
                  }`}
                />
                <span aria-hidden="true" className="flex-1 max-lg:order-2 lg:hidden" />
                {/* Faded until something is typed. While the AI writes, it is the Stop button.
                    On a phone it shows only when it can be pressed; Copy stands beside Speak. */}
                {busy ? (
                  <Tip label="Stop writing">
                    <button
                      type="button"
                      onClick={stopWriting}
                      aria-label="Stop writing"
                      className="grid h-14 w-14 shrink-0 place-items-center rounded-full bg-ink text-white transition-[filter] hover:brightness-125 active:scale-[0.97] max-lg:order-3"
                    >
                      <Stop weight="fill" className="h-5 w-5" />
                    </button>
                  </Tip>
                ) : (
                  <Tip label="Update report">
                    <button
                      type="button"
                      onClick={() => send(Promise.resolve(draft))}
                      disabled={dictation.recording || dictation.starting || draft.trim() === ""}
                      aria-label="Update report"
                      className={`grid h-14 w-14 shrink-0 place-items-center rounded-full bg-teal text-white transition-[opacity,filter] max-lg:order-3 hover:brightness-110 disabled:cursor-default disabled:opacity-25 disabled:hover:brightness-100 ${
                        dictation.recording || dictation.starting || draft.trim() === "" ? "max-lg:hidden" : ""
                      }`}
                    >
                      <ArrowUp weight="bold" className="h-5 w-5" />
                    </button>
                  </Tip>
                )}
                <button
                  type="button"
                  onClick={() => copy(report)}
                  disabled={busy}
                  aria-label="Copy report"
                  className="grid h-11 w-11 shrink-0 place-items-center rounded-full border border-ink/30 text-ink transition-colors active:scale-[0.97] active:bg-ink/[0.05] disabled:opacity-50 max-lg:order-1 lg:hidden"
                >
                  <Copy weight="bold" className="h-5 w-5" />
                </button>
              </div>
              </div>
              </div>

              {/* Phone: the two closing steps on one shared track, above the box. */}
              <div className="flex items-center gap-1 self-center rounded-full border border-line bg-surface p-1 max-lg:-order-1 lg:hidden">
                <ValidateButton
                  getLines={() => editorRef.current?.getLines() ?? []}
                  fixText={(line, find, replace) => editorRef.current?.fixText(line, find, replace) ?? false}
                  disabled={saving || busy}
                  validated={validation === 0}
                  onChecked={() => setCredits(afterOneUpdate)}
                  onIssues={checkResult}
                  organIssues={organIssues}
                  removeEmptyLines={() => editorRef.current?.removeEmptyLines() ?? 0}
                  getContext={future ? validateContext : undefined}
                  fixImpression={future ? fixImpression : undefined}
                  checkRequest={wide ? 0 : checkRequest}
                  onCheckFailed={() => finalizing.current && setUncheckedFinal(true)}
                  className={`${STEP} h-10 flex-1 justify-center`}
                  side="top"
                />
                <button
                  type="button"
                  onClick={() => {
                    if (finalizedAt && !dirty) setShowFinal(true);
                    else finalize();
                  }}
                  disabled={saving || busy}
                  className={`${STEP} h-10 flex-1 justify-center ${finalizedAt && !dirty ? STEP_DONE : "font-bold text-ink"}`}
                >
                  {saving && patientAsk === "finalize" ? (
                    <Spinner />
                  ) : finalizedAt && !dirty ? (
                    <CheckCircle weight="fill" className={`${STEP_ICON} text-teal`} />
                  ) : (
                    <Circle weight="bold" className={`${STEP_ICON} text-ink-quiet`} />
                  )}
                  {finalizedAt && !dirty ? "Finalized" : "Finalize"}
                </button>
              </div>

              {heard ? (
                <p role="status" className="flex items-center justify-center gap-2 text-center text-[0.95rem] font-bold text-teal-deep">
                  <CheckCircle weight="fill" className="h-5 w-5" />
                  {heard}
                </p>
              ) : status === "listening" ? (
                <>
                  <p className="t-meta -mt-1 text-center max-lg:hidden">
                    Say “next line”, “full stop”, “comma”, “delete last macro” or “undo that”.
                  </p>
                </>
              ) : status === "ready" && draft.trim() ? (
                <p className="t-meta -mt-1 text-center max-lg:hidden">
                  Check the words and correct any mistake. Then press Enter or the arrow to update the report.
                </p>
              ) : null}
            </div>
          </section>

        {dialogs}
      </main>
    );
  }

  // On a laptop the workspace is exactly one screen tall: the report scrolls
  // inside its column and the dictation panel never moves.
  return (
    <main className="flex min-w-0 flex-1 flex-col lg:h-[100dvh] lg:flex-none lg:flex-row lg:overflow-hidden">
      {/* The report: what will be pasted into PACS. */}
      <section className="order-2 flex min-w-0 flex-1 flex-col lg:order-1 lg:overflow-hidden">
        <header className="flex flex-wrap items-center gap-3 border-b border-line bg-surface px-5 py-3 sm:px-8">
          <div className="flex items-center gap-2.5 text-[0.95rem] font-semibold">
            <span aria-hidden="true">Template</span>
            <TemplatePicker current={template} onPick={pickTemplate} />
          </div>
          <button
            type="button"
            onClick={() => newCase()}
            className="inline-flex h-11 items-center gap-2 rounded-full border border-ink/35 px-4 text-[0.95rem] font-semibold transition-colors hover:border-ink/60 hover:bg-ink/[0.04]"
          >
            <Plus weight="bold" className="h-4 w-4" />
            New report
          </button>

        </header>

        <div className="min-h-0 flex-1 px-4 py-6 sm:px-8 lg:overflow-y-auto">
          <div className="mx-auto flex max-w-[72rem] flex-col gap-4">
            {flaggedLines > 0 && (
              <p
                role="alert"
                className="flex items-center gap-2.5 rounded-2xl border border-flag/50 bg-flag/10 px-4 py-3 font-semibold text-flag"
              >
                <WarningCircle weight="fill" className="h-5 w-5 shrink-0" />
                {flaggedLines} {flaggedLines === 1 ? "line needs" : "lines need"} checking before
                you sign.
              </p>
            )}

            {/* Set in Arial, as the PACS editor will show it. */}
            <article className="rounded-3xl border border-ink/20 bg-surface px-5 py-7 font-[Arial,Helvetica,sans-serif] text-[0.95rem] leading-[1.6] tracking-normal text-ink shadow-[0_1px_2px_rgb(15_38_36/0.06)] sm:px-9 sm:py-9">
              <div
                aria-live="polite"
                className="sticky top-0 z-10 -mx-5 -mt-7 mb-7 flex flex-wrap items-center gap-3 rounded-t-3xl border-b border-line bg-surface px-5 py-3 font-[family-name:var(--font-brand)] sm:-mx-9 sm:-mt-9 sm:mb-8 sm:px-6"
              >
                <p className="mr-auto flex items-center gap-2 text-[0.95rem] font-semibold text-ink-soft">
                  {finalizedAt && !dirty ? (
                    <>
                      <SealCheck weight="fill" className="h-5 w-5 text-teal" />
                      Finalized {formatDateTime(finalizedAt)}
                    </>
                  ) : savedId && !dirty ? (
                    <>
                      <CheckCircle weight="fill" className="h-5 w-5 text-teal" />
                      Saved as draft
                    </>
                  ) : finalizedAt ? (
                    "Changed after finalizing"
                  ) : savedId ? (
                    "Changes not saved"
                  ) : (
                    "Not saved yet"
                  )}
                </p>
            <button type="button" onClick={print} disabled={busy} className={buttonClass.secondary}>
              <Printer weight="bold" className="h-5 w-5" />
              Print or PDF
            </button>
            <button
              type="button"
              onClick={() => requestSave()}
              disabled={saving || busy || (savedId !== null && !dirty)}
              className={buttonClass.secondary}
            >
              <FloppyDisk weight="bold" className="h-5 w-5" />
              {saving && <Spinner />}
              {saving ? "Saving" : "Save"}
            </button>
            <button type="button" onClick={() => copy(report)} disabled={busy} className={buttonClass.secondary}>
              <Copy weight="bold" className="h-5 w-5" />
              Copy report
            </button>
            {/* The last step of every report: saves it as final and shows it as it prints. */}
            <button
              type="button"
              onClick={() => finalize()}
              disabled={saving || busy}
              className="inline-flex h-11 items-center gap-2 rounded-full bg-teal px-6 text-[0.95rem] font-bold text-white transition-[filter,transform] duration-150 hover:brightness-110 active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-60"
            >
              <SealCheck weight="fill" className="h-5 w-5" />
              {saving ? "Saving" : finalizedAt && !dirty ? "Finalized" : "Finalize"}
            </button>
          </div>

              <h1 className="text-center text-[1.05rem] font-bold">{report.title}</h1>

              {report.sections.map((section) => (
                <div key={section.id} className="mt-6">
                  <h2 className="px-2.5 font-bold">{section.heading}:</h2>
                  <ul className="mt-1.5 flex flex-col gap-0.5">
                    {section.lines.map((line) => {
                      const changed = line.status !== "normal";
                      const flagged = line.warnings.length > 0;
                      const voiceKey = `${section.id}/${line.id}`;
                      return (
                        <li
                          key={line.id}
                          className={`relative rounded-xl ${
                            flagged
                              ? "bg-flag/10 ring-1 ring-flag/50"
                              : changed
                                ? "bg-teal/[0.09] ring-1 ring-teal/30"
                                : ""
                          }`}
                        >
                          <textarea
                            value={line.text}
                            onChange={(event) => editLine(section.id, line.id, event.target.value)}
                            rows={Math.max(1, Math.ceil(line.text.length / 88))}
                            aria-label={`${section.heading} line`}
                            className={`${lineClass} ${changed ? "font-bold" : ""}`}
                            {...lineVoice.bind(
                              voiceKey,
                              (text) => editLine(section.id, line.id, text),
                              () => addLineAfter(section.id, line.id),
                            )}
                          />
                          {lineVoice.button(voiceKey, lineVoiceBlocked)}
                          {flagged && (
                            <div className="px-2.5 pb-2 font-[family-name:var(--font-brand)] text-[0.85rem] leading-snug">
                              {line.warnings.map((warning) => (
                                <p key={warning} className="flex items-start gap-1.5 font-semibold text-flag">
                                  <WarningCircle weight="fill" className="mt-0.5 h-4 w-4 shrink-0" />
                                  {warning}
                                </p>
                              ))}
                              <div className="mt-1.5 flex gap-1.5">
                                <button
                                  type="button"
                                  onClick={() => clearWarnings(section.id, line.id, "Line accepted")}
                                  className="h-8 rounded-full bg-btn px-3.5 text-[0.82rem] font-bold text-btn-text transition-colors hover:bg-teal-deep"
                                >
                                  Accept
                                </button>
                                <button
                                  type="button"
                                  onClick={() => clearWarnings(section.id, line.id, "Warning ignored")}
                                  className="h-8 rounded-full border border-ink/40 px-3.5 text-[0.82rem] font-bold text-ink transition-colors hover:border-ink/60 hover:bg-ink/[0.07]"
                                >
                                  Ignore
                                </button>
                              </div>
                            </div>
                          )}
                        </li>
                      );
                    })}
                  </ul>
                </div>
              ))}

              <div className="mt-6">
                <h2 className="px-2.5 font-bold">IMPRESSION:</h2>
                <div className="relative mt-1.5">
                  <textarea
                    value={report.impression.join("\n")}
                    onChange={(event) =>
                      edited({ ...report, impression: event.target.value.split("\n") })
                    }
                    rows={Math.max(1, report.impression.length)}
                    aria-label="Impression"
                    className={`${lineClass} ${hasFindings ? "font-bold" : ""}`}
                    {...lineVoice.bind("impression", (text) => edited({ ...report, impression: text.split("\n") }))}
                  />
                  {lineVoice.button("impression", lineVoiceBlocked)}
                </div>
              </div>

              {/* The sign-off travels with every copy and print. It is set in Settings. */}
              {(signature.image || signature.text) && (
                <div className="mt-8 px-2.5">
                  {signature.image && (
                    // eslint-disable-next-line @next/next/no-img-element -- a stored data URL
                    <img src={signature.image} alt="Your signature" className="h-14 w-auto rounded bg-[#fff]" />
                  )}
                  {signature.text.split("\n").map((line, index) => (
                    <p key={index} className={index === 0 ? "font-bold" : ""}>
                      {line}
                    </p>
                  ))}
                </div>
              )}
            </article>

            <p className="flex items-center justify-center gap-2 pb-2 text-[0.92rem] font-semibold text-ink-soft">
              <PencilSimpleLine className="h-4 w-4" />
              Click any line to change it by hand, or press Speak at the cursor to add words by voice.
            </p>
          </div>
        </div>
      </section>

      {/* Dictation: always in view on a laptop screen, beside the report. */}
      <aside
        ref={panelRef}
        aria-label="AI Assistant"
        className="order-1 flex shrink-0 flex-col border-b border-line bg-surface lg:order-2 lg:h-full lg:w-[25rem] lg:border-b-0 lg:border-l xl:w-[27rem]"
      >
        <header className="flex items-center justify-between gap-3 border-b border-line px-5 py-3 lg:h-[4.25rem]">
          <h2 className="text-[1.2rem] font-semibold tracking-[-0.02em]">AI Assistant</h2>
          <p
            role="status"
            className={`inline-flex items-center gap-2 rounded-full px-3 py-1.5 text-[0.9rem] font-bold ${
              status === "listening"
                ? "bg-flag text-white"
                : status === "ready"
                  ? "border border-ink/25 bg-surface text-ink"
                  : "bg-amber/25 text-amber-deep"
            }`}
          >
            <span
              aria-hidden="true"
              className={`h-2.5 w-2.5 rounded-full ${
                status === "listening"
                  ? "animate-pulse bg-white"
                  : status === "ready"
                    ? "bg-teal"
                    : "animate-pulse bg-amber"
              }`}
            />
            {status === "listening" && "Listening"}
            {status === "starting" && "Starting"}
            {status === "writing" && "Writing report"}
            {status === "ready" && "Ready"}
          </p>
        </header>

        {floatingPortal}

        <div className="flex max-h-56 min-h-0 flex-1 flex-col gap-3 overflow-y-auto px-5 py-4 lg:max-h-none">
          {log.length === 0 && !writing && !failed ? (
            <ol className="flex flex-col gap-4 text-[1rem] leading-snug">
              {[
                ["Press the button and speak", "Say only what is abnormal, in any order."],
                ["Check the report", "Everything you did not mention stays normal."],
                ["Copy or print", "Press Copy report, then paste it where you need it."],
              ].map(([title, body], index) => (
                <li key={title} className="flex gap-3">
                  <span className="grid h-7 w-7 shrink-0 place-items-center rounded-full bg-ink text-[0.9rem] font-bold text-surface">
                    {index + 1}
                  </span>
                  <span>
                    <span className="block font-semibold">{title}</span>
                    <span className="block text-ink-soft">{body}</span>
                  </span>
                </li>
              ))}
            </ol>
          ) : (
            <>
              <div className="flex items-center justify-between gap-3">
                <h3 className="t-label">Report log</h3>
                <span className="t-meta">
                  {log.length} {log.length === 1 ? "dictation" : "dictations"}
                </span>
              </div>

              <ol aria-live="polite" className="flex flex-col gap-3">
                {log.map((entry) => {
                  const flagged = entry.changes.filter((change) => change.flagged).length;
                  const open = openEntry === entry.id;
                  const unchanged = entry.kind === "unchanged";
                  return (
                    <li key={entry.id} className="rounded-2xl border border-ink/25 bg-surface">
                      {/* Opens the list of changed lines. With nothing changed there is
                          nothing to open, so it is plain text with no arrow. */}
                      <button
                        type="button"
                        onClick={() => setOpenEntry(open ? null : entry.id)}
                        aria-expanded={entry.changes.length > 0 ? open : undefined}
                        disabled={entry.changes.length === 0}
                        className="flex w-full items-center gap-3 rounded-2xl px-3.5 py-3 text-left transition-colors enabled:hover:bg-ink/[0.05]"
                      >
                        {/* Colour says how it went: teal done, red needs a look, grey nothing happened. */}
                        <span
                          className={`grid h-10 w-10 shrink-0 place-items-center rounded-full ${
                            flagged > 0
                              ? "bg-flag text-white"
                              : unchanged
                                ? "bg-ink/[0.08] text-ink-quiet"
                                : "bg-teal text-white"
                          }`}
                        >
                          {flagged > 0 ? (
                            <WarningCircle weight="fill" className="h-5 w-5" />
                          ) : unchanged ? (
                            <Minus weight="bold" className="h-5 w-5" />
                          ) : entry.kind === "created" ? (
                            <Sparkle weight="fill" className="h-5 w-5" />
                          ) : (
                            <Check weight="bold" className="h-5 w-5" />
                          )}
                        </span>
                        <span className="min-w-0 flex-1">
                          <span className="block text-[1.05rem] font-bold leading-snug text-ink">
                            {unchanged
                              ? "Nothing changed"
                              : entry.kind === "created"
                                ? "Report created"
                                : "Report updated"}
                          </span>
                          <span className="t-meta block">{formatDateTime(entry.at)}</span>
                        </span>
                        {entry.changes.length > 0 && (
                          <span className="t-meta flex shrink-0 items-center gap-1.5">
                            {open ? "Hide" : "Show"} changes
                            <CaretDown
                              weight="bold"
                              className={`h-4 w-4 text-ink transition-transform ${open ? "rotate-180" : ""}`}
                            />
                          </span>
                        )}
                      </button>

                      {open && entry.changes.length > 0 && (
                        <ul className="mx-3.5 mb-3.5 flex flex-col gap-2.5 rounded-xl border border-line bg-ink/[0.03] px-3.5 py-3">
                          {entry.changes.map((change, index) => (
                            <li key={index} className="flex flex-col items-start gap-1.5">
                              <span className="t-label">{tidyHeading(change.heading)}</span>
                              <p
                                className={`flex items-start gap-1.5 text-[0.98rem] leading-snug ${
                                  change.flagged ? "font-semibold text-flag" : "text-ink"
                                }`}
                              >
                                {change.flagged && (
                                  <WarningCircle weight="fill" className="mt-0.5 h-4 w-4 shrink-0" />
                                )}
                                {change.text}
                              </p>
                            </li>
                          ))}
                        </ul>
                      )}

                      <div className="px-3.5 pb-3.5">
                        <p className="t-label mb-1.5 flex items-center gap-1.5">
                          <Microphone weight="fill" className="h-3.5 w-3.5 text-amber-deep" />
                          You said
                        </p>
                        <p className="t-speech">{entry.dictation}</p>
                      </div>

                      <p className="flex flex-wrap items-center gap-x-3 gap-y-1.5 border-t border-line px-3.5 py-2.5">
                        {unchanged ? (
                          <span className="text-[0.92rem] text-ink-soft">
                            The report was left as it was. Say the finding again if something should change.
                          </span>
                        ) : (
                          <>
                            <span className="text-[0.92rem] font-bold text-ink">
                              {entry.changes.length} {entry.changes.length === 1 ? "line" : "lines"} changed
                            </span>
                            {flagged > 0 ? (
                              <span className="inline-flex items-center gap-1.5 rounded-full bg-flag px-2.5 py-0.5 text-[0.85rem] font-bold text-white">
                                <WarningCircle weight="fill" className="h-4 w-4" />
                                {flagged} to check
                              </span>
                            ) : (
                              <span className="t-meta inline-flex items-center gap-1.5">
                                <ShieldCheck weight="fill" className="h-4 w-4 text-teal" />
                                Checked, no problems
                              </span>
                            )}
                          </>
                        )}
                      </p>
                    </li>
                  );
                })}

                {writing && (
                  <li className="rounded-2xl border-2 border-amber bg-amber/15 px-3.5 py-3">
                    <p className="flex items-center gap-2.5 text-[1rem] font-semibold text-amber-deep">
                      <CircleNotch weight="bold" className="h-5 w-5 animate-spin" />
                      Writing into the report
                    </p>
                    <p className="t-speech mt-2.5 !bg-surface">{writing}</p>
                  </li>
                )}

                {failed && (
                  <li role="alert" className="rounded-2xl border-2 border-flag bg-flag/10 px-3.5 py-3">
                    <p className="flex items-center gap-2.5 text-[1rem] font-semibold text-flag">
                      <WarningCircle weight="fill" className="h-5 w-5" />
                      Not added to the report
                    </p>
                    <p className="mt-1 text-[0.92rem] font-semibold text-flag">{failed.message}</p>
                    <p className="t-speech mt-2.5 !bg-surface">{failed.text}</p>
                    <button
                      type="button"
                      onClick={() => send(Promise.resolve(failed.text))}
                      disabled={busy || dictation.recording}
                      className={`${buttonClass.secondary} mt-3`}
                    >
                      <ArrowsClockwise weight="bold" className="h-5 w-5" />
                      Try again
                    </button>
                  </li>
                )}
              </ol>
              <div ref={logEnd} />
            </>
          )}
        </div>


        {/* Drag up or down to give the dictation box more or less room. */}
        <div
          role="separator"
          aria-orientation="horizontal"
          aria-label="Resize the dictation box"
          tabIndex={0}
          onPointerDown={dragBox}
          onKeyDown={(event) => {
            if (event.key !== "ArrowUp" && event.key !== "ArrowDown") return;
            event.preventDefault();
            resizeBox(boxBase.current + (event.key === "ArrowUp" ? 32 : -32));
          }}
          className="group relative flex h-5 shrink-0 cursor-ns-resize touch-none items-center justify-center outline-none"
        >
          <span className="absolute inset-x-0 top-1/2 h-0.5 -translate-y-1/2 bg-ink/25 transition-colors group-hover:bg-teal group-focus-visible:bg-teal" />
          <span className="relative grid h-5 w-12 place-items-center rounded-full border border-ink/35 bg-surface text-ink transition-colors group-hover:border-teal group-hover:text-teal group-focus-visible:border-teal group-focus-visible:text-teal">
            <DotsSixVertical weight="bold" className="h-4 w-4 rotate-90" />
          </span>
        </div>

        <div className="flex flex-col gap-3 px-5 pb-4 pt-2">
          {/* Known before any click: say so, instead of waiting for a failed attempt. */}
          {dictation.access === "blocked" && !error && !dictation.error && (
            <p
              role="alert"
              className="flex items-start gap-2 rounded-2xl border border-flag/50 bg-flag/10 px-3.5 py-2.5 text-[0.92rem] font-semibold text-flag"
            >
              <WarningCircle weight="fill" className="mt-0.5 h-4 w-4 shrink-0" />
              {MICROPHONE_MESSAGES.blocked}
            </p>
          )}

          {(error || dictation.error) && (
            <p
              role="alert"
              className="flex items-start gap-2 rounded-2xl border border-flag/50 bg-flag/10 px-3.5 py-2.5 text-[0.92rem] font-semibold text-flag"
            >
              <WarningCircle weight="fill" className="mt-0.5 h-4 w-4 shrink-0" />
              {error || dictation.error}
            </p>
          )}

          {/* Shown before the browser's own question, so it does not come as a surprise. */}
          {dictation.access === "ask" && !dictation.error && !error && (
            <p className="flex items-start gap-2 rounded-2xl bg-ink/[0.05] px-3.5 py-2.5 text-[0.92rem] leading-snug text-ink">
              <Info weight="fill" className="mt-0.5 h-4 w-4 shrink-0 text-teal" />
              {MICROPHONE_MESSAGES.ask}
            </p>
          )}

          <div className="relative">
            <textarea
              ref={boxRef}
              value={shownWords}
              onChange={typed}
              onKeyDown={(event) => {
                if (event.key === "Enter" && !event.shiftKey) {
                  event.preventDefault();
                  if (!busy && !dictation.recording && draft.trim()) send(Promise.resolve(draft));
                }
              }}
              readOnly={dictation.starting}
              onMouseUp={moveSpeaking}
              onKeyUp={moveSpeaking}
                      onSelect={trackCaret}
              style={{ height: BOX_MIN }}
              aria-label="What you said"
              placeholder="Press Start speaking and say your findings. Your words appear here. You can also type."
              className={`w-full resize-none rounded-2xl border-2 bg-surface px-4 py-3 text-[1.02rem] leading-relaxed text-ink outline-none transition-colors placeholder:text-ink-quiet ${
                dictation.recording ? "border-flag" : "border-ink/35 focus:border-teal"
              }`}
            />
            {/* Macros in the box are marked; pointing at one shows it. */}
            <MacroHighlights
              fieldRef={boxRef}
              text={shownWords}
              draft={draft}
              macros={macros}
              onChange={setDraft}
              editRequest={macroEditRequest}
            />
          </div>

          {/* Says what is happening while something is. Nothing to say when idle:
              the box above already tells a newcomer what to do. */}
          {/* A spoken command is acted on, not written, so say that it was heard. */}
          {heard && (
            <p role="status" className="flex items-center justify-center gap-2 text-center text-[0.98rem] font-bold text-teal-deep">
              <CheckCircle weight="fill" className="h-5 w-5" />
              {heard}
            </p>
          )}
          <p
            role="status"
            hidden={status === "ready" || Boolean(heard)}
            className={`flex min-h-6 items-center justify-center gap-2 text-center text-[0.98rem] font-bold ${
              status === "listening"
                ? quiet
                  ? "text-ink-soft"
                  : "text-flag"
                : status === "ready"
                  ? "text-ink-quiet"
                  : "text-amber-deep"
            }`}
          >
            {status === "starting" && "Please wait. Turning on the microphone."}
            {status === "listening" && !quiet && "Speak now. I am listening."}
            {status === "listening" && quiet && "Still listening. Speak when you are ready."}
            {status === "writing" && "Please wait. Writing your report."}
          </p>
          {status === "listening" && !heard && (
            <p className="t-meta -mt-1 text-center">
              Say “next line”, “full stop”, “comma”, “delete last macro” or “undo that”.
            </p>
          )}

          <VoiceButton
            status={status}
            readLevel={dictation.readLevel}
            onQuiet={onSilence}
            onClick={toggleMic}
            disabled={busy || dictation.starting}
            keyShortcut={shortcuts.dictate}
                  paused={paused}
            className="w-full"
          />

          {/* Typed or spoken, the words are sent only from here (or with Enter),
              so it stays out of the way until there is something to send. */}
          {busy && (
            <button
              type="button"
              onClick={stopWriting}
              className="flex h-11 items-center justify-center gap-2 rounded-full border border-ink/35 text-[0.95rem] font-bold text-ink transition-colors hover:border-ink/60 hover:bg-ink/[0.06]"
            >
              <Stop weight="fill" className="h-4 w-4" />
              Stop writing
            </button>
          )}
          {draft.trim() !== "" && !dictation.recording && !busy && (
            <button
              type="button"
              onClick={() => send(Promise.resolve(draft))}
              disabled={busy}
              className="h-11 rounded-full border border-ink/35 text-[0.95rem] font-bold text-ink transition-colors hover:border-ink/60 hover:bg-ink/[0.06] disabled:opacity-60"
            >
              Update report
            </button>
          )}
        </div>
      </aside>

      {dialogs}
    </main>
  );
}
