"use client";

import { Dialog } from "@base-ui/react/dialog";
import { FilePlus, Info, NotePencil, Plus, Trash, UploadSimple } from "@phosphor-icons/react";
import { useRef, useState } from "react";
import { Spinner } from "@/components/Spinner";
import { toast } from "@/components/Toast";
import { BACKDROP, POPUP, Select, buttonClass } from "@/components/app/ui";
import {
  HISTORY_LIMIT,
  PRIORS_LIMIT,
  PRIOR_TEXT_LIMIT,
  SIDES,
  priorLabel,
  type ClinicalContext,
  type PriorStudy,
  type Side,
} from "@/lib/assist";
import { DOCUMENT_ACCEPT, documentText } from "@/lib/documentText";
import { MODALITIES } from "@/lib/templateDoc";

const LABEL = "text-[0.88rem] font-semibold text-ink-soft";
const FIELD =
  "h-11 w-full rounded-full border border-ink/35 bg-surface px-4 text-[0.98rem] font-semibold text-ink outline-none transition-colors placeholder:font-medium placeholder:text-ink-quiet hover:border-ink/55 focus:border-teal";
const AREA =
  "min-h-36 w-full resize-y rounded-2xl border border-ink/35 bg-surface px-4 py-3 text-[0.95rem] leading-relaxed text-ink outline-none transition-colors placeholder:text-ink-quiet hover:border-ink/55 focus:border-teal";
const SMALL =
  "inline-flex h-9 items-center gap-1.5 rounded-full border border-ink/30 px-3.5 text-[0.88rem] font-semibold text-ink transition-colors hover:bg-ink/[0.05] disabled:opacity-60";
const Required = () => <span className="text-flag"> *</span>;

/**
 * The patient's clinical history and previous studies, for AI Assist. Each can
 * be uploaded as a PDF or a picture, or pasted as text; only the text is kept.
 */
export function PatientHistoryDialog({
  open,
  context,
  onClose,
  onSave,
}: {
  open: boolean;
  context: ClinicalContext;
  onClose: () => void;
  onSave: (next: ClinicalContext) => void;
}) {
  return (
    <Dialog.Root open={open} onOpenChange={(next) => !next && onClose()}>
      <Dialog.Portal>
        <Dialog.Backdrop className={BACKDROP} />
        <Dialog.Popup className={`${POPUP} !w-[min(40rem,calc(100vw-2rem))] max-h-[calc(100dvh-2rem)] overflow-y-auto`}>
          {/* Remounted on each opening, so it starts from what is saved. */}
          {open && <HistoryForm context={context} onClose={onClose} onSave={onSave} />}
        </Dialog.Popup>
      </Dialog.Portal>
    </Dialog.Root>
  );
}

function HistoryForm({
  context,
  onClose,
  onSave,
}: {
  context: ClinicalContext;
  onClose: () => void;
  onSave: (next: ClinicalContext) => void;
}) {
  const [history, setHistory] = useState(context.history?.text ?? "");
  const [historySource, setHistorySource] = useState(context.history?.source ?? "");
  const [priors, setPriors] = useState<PriorStudy[]>(context.priors);
  // The previous study being added or changed, if any.
  const [editing, setEditing] = useState<PriorStudy | null>(null);

  function save() {
    if (editing) {
      toast.warning("Add or cancel the previous study you are editing first.");
      return;
    }
    const text = history.trim();
    onSave({ history: text ? { text: text.slice(0, HISTORY_LIMIT), source: historySource } : null, priors });
  }

  return (
    <div>
      <Dialog.Title className="text-[1.3rem] font-semibold tracking-[-0.02em]">Patient history</Dialog.Title>
      <Dialog.Description className="mt-1.5 text-ink-soft">
        AI Assist reads these to suggest what to check and to compare with previous studies. Nothing from here goes into
        the report unless you add it.
      </Dialog.Description>
      <p className="mt-4 flex items-start gap-2 rounded-2xl bg-amber-tint px-3.5 py-2.5 text-[0.88rem] font-semibold leading-snug text-amber-deep">
        <Info weight="fill" className="mt-0.5 h-4 w-4 shrink-0" />
        Pilot: use test documents only, not real patients. Files are read into text and not kept.
      </p>

      <section className="mt-6 flex flex-col gap-2.5" aria-labelledby="history-heading">
        <div className="flex items-center justify-between gap-3">
          <h2 id="history-heading" className="text-[1.05rem] font-bold">
            Clinical history <span className="text-[0.88rem] font-medium text-ink-quiet">optional</span>
          </h2>
          <UploadButton
            label="Upload PDF"
            onText={(text, file) => {
              setHistory(text.slice(0, HISTORY_LIMIT));
              setHistorySource(file);
            }}
          />
        </div>
        <textarea
          value={history}
          onChange={(event) => {
            setHistory(event.target.value.slice(0, HISTORY_LIMIT));
            if (!event.target.value.trim()) setHistorySource("");
          }}
          aria-label="Clinical history"
          placeholder="Paste or type the history: referral note, clinical notes, lab results"
          className={AREA}
        />
        {historySource && <p className="text-[0.85rem] text-ink-soft">Read from {historySource}. Check the text above.</p>}
      </section>

      <section className="mt-7 flex flex-col gap-2.5" aria-labelledby="priors-heading">
        <h2 id="priors-heading" className="text-[1.05rem] font-bold">
          Previous studies <span className="text-[0.88rem] font-medium text-ink-quiet">optional</span>
        </h2>
        <p className="text-[0.9rem] text-ink-soft">
          Add a previous report, and Prior Compare checks the current report against it.
        </p>
        {priors.length > 0 && (
          <ul className="flex flex-col gap-2">
            {priors.map((prior) => (
              <li key={prior.id} className="flex items-center gap-3 rounded-2xl border border-line px-4 py-2.5">
                <div className="min-w-0 flex-1">
                  <p className="truncate text-[0.95rem] font-semibold">{priorLabel(prior)}</p>
                  <p className="truncate text-[0.85rem] text-ink-soft">{prior.text.replace(/\s+/g, " ").slice(0, 120)}</p>
                </div>
                <button type="button" onClick={() => setEditing(prior)} className={SMALL} disabled={editing !== null}>
                  <NotePencil weight="bold" className="h-4 w-4" />
                  Edit
                </button>
                <button
                  type="button"
                  onClick={() => setPriors((list) => list.filter((item) => item.id !== prior.id))}
                  aria-label={`Remove ${priorLabel(prior)}`}
                  className="grid h-9 w-9 place-items-center rounded-full text-flag transition-colors hover:bg-flag/10"
                  disabled={editing !== null}
                >
                  <Trash weight="bold" className="h-4 w-4" />
                </button>
              </li>
            ))}
          </ul>
        )}
        {editing ? (
          <PriorForm
            initial={editing}
            onCancel={() => setEditing(null)}
            onDone={(prior) => {
              setPriors((list) =>
                list.some((item) => item.id === prior.id) ? list.map((item) => (item.id === prior.id ? prior : item)) : [...list, prior],
              );
              setEditing(null);
            }}
          />
        ) : (
          <button
            type="button"
            disabled={priors.length >= PRIORS_LIMIT}
            onClick={() =>
              setEditing({ id: crypto.randomUUID(), date: "", modality: "", region: "", side: "", text: "", source: "" })
            }
            className="flex h-12 items-center justify-center gap-2 rounded-2xl border border-dashed border-ink/30 text-[0.95rem] font-semibold text-ink transition-colors hover:bg-ink/[0.04] disabled:opacity-60"
          >
            <Plus weight="bold" className="h-4 w-4" />
            {priors.length >= PRIORS_LIMIT ? `Up to ${PRIORS_LIMIT} previous studies` : "Add a previous study"}
          </button>
        )}
      </section>

      <div className="mt-7 flex gap-2">
        <button type="button" onClick={save} className={buttonClass.primary}>
          Save
        </button>
        <button type="button" onClick={onClose} className={buttonClass.secondary}>
          Cancel
        </button>
      </div>
    </div>
  );
}

/** One previous study: its report text and what it was. */
function PriorForm({
  initial,
  onCancel,
  onDone,
}: {
  initial: PriorStudy;
  onCancel: () => void;
  onDone: (prior: PriorStudy) => void;
}) {
  const [text, setText] = useState(initial.text);
  const [source, setSource] = useState(initial.source);
  const [date, setDate] = useState(initial.date);
  const [modality, setModality] = useState(initial.modality);
  const [region, setRegion] = useState(initial.region);
  const [side, setSide] = useState<Side>(initial.side);
  const [missing, setMissing] = useState(false);

  function done() {
    if (!text.trim()) {
      setMissing(true);
      return;
    }
    onDone({ ...initial, text: text.trim().slice(0, PRIOR_TEXT_LIMIT), source, date, modality, region: region.trim(), side });
  }

  return (
    <div className="flex flex-col gap-4 rounded-2xl border border-ink/20 bg-ink/[0.02] p-4">
      <div className="flex flex-col gap-1.5">
        <div className="flex items-center justify-between gap-3">
          <span className={LABEL}>
            Previous report
            <Required />
          </span>
          <UploadButton
            label="Upload report"
            onText={(read, file) => {
              setText(read.slice(0, PRIOR_TEXT_LIMIT));
              setSource(file);
              setMissing(false);
            }}
          />
        </div>
        <textarea
          value={text}
          onChange={(event) => {
            setText(event.target.value.slice(0, PRIOR_TEXT_LIMIT));
            setMissing(false);
          }}
          aria-label="Previous report"
          aria-invalid={missing}
          placeholder="Paste the previous report, or type its findings"
          className={`${AREA} ${missing ? "!border-flag" : ""}`}
        />
        {missing && <p className="text-[0.85rem] font-semibold text-flag">Add the previous report: upload it or paste its text.</p>}
        {source && <p className="text-[0.85rem] text-ink-soft">Read from {source}. Check the text above.</p>}
      </div>
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-[1.2fr_1fr_1.4fr]">
        <label className="flex flex-col gap-1.5">
          <span className={LABEL}>Date</span>
          <input type="date" value={date} onChange={(event) => setDate(event.target.value)} max={new Date().toISOString().slice(0, 10)} className={FIELD} />
        </label>
        <label className="flex flex-col gap-1.5">
          <span className={LABEL}>Modality</span>
          <Select value={modality} onChange={(event) => setModality(event.target.value)} className="!pl-4">
            <option value="">Not set</option>
            {MODALITIES.map((value) => (
              <option key={value}>{value}</option>
            ))}
          </Select>
        </label>
        <label className="col-span-2 flex flex-col gap-1.5 sm:col-span-1">
          <span className={LABEL}>Region</span>
          <input value={region} onChange={(event) => setRegion(event.target.value)} maxLength={80} placeholder="Abdomen" className={FIELD} />
        </label>
      </div>
      <fieldset className="flex flex-col gap-1.5">
        <legend className={`${LABEL} mb-1.5`}>Side</legend>
        <div className="flex h-11 items-center gap-1 rounded-full bg-ink/[0.05] p-1">
          {SIDES.map((option) => (
            <button
              type="button"
              key={option || "none"}
              onClick={() => setSide(option)}
              aria-pressed={side === option}
              className={`h-full flex-1 rounded-full text-[0.88rem] font-semibold transition-colors ${
                side === option ? "bg-surface text-ink shadow-[0_1px_3px_rgb(6_17_15/0.18)]" : "text-ink-soft hover:text-ink"
              }`}
            >
              {option || "Not set"}
            </button>
          ))}
        </div>
      </fieldset>
      <div className="flex gap-2">
        <button type="button" onClick={done} className={buttonClass.primary}>
          <FilePlus weight="bold" className="h-[18px] w-[18px]" />
          {initial.text ? "Update study" : "Add study"}
        </button>
        <button type="button" onClick={onCancel} className={buttonClass.secondary}>
          Cancel
        </button>
      </div>
    </div>
  );
}

/** Picks a PDF, picture or text file and hands back its text. */
function UploadButton({ label, onText }: { label: string; onText: (text: string, file: string) => void }) {
  const input = useRef<HTMLInputElement>(null);
  const [reading, setReading] = useState(false);

  async function picked(file: File | undefined) {
    if (!file) return;
    setReading(true);
    try {
      const text = await documentText(file);
      if (!text.trim()) throw new Error("No text was found in this file. Paste its text instead.");
      onText(text, file.name);
      toast.success(`Read ${file.name}. Check the text before saving.`);
    } catch (cause) {
      toast.error(cause instanceof Error ? cause.message : "The file could not be read.");
    } finally {
      setReading(false);
      if (input.current) input.current.value = "";
    }
  }

  return (
    <>
      <input ref={input} type="file" accept={DOCUMENT_ACCEPT} hidden onChange={(event) => void picked(event.target.files?.[0])} />
      <button type="button" onClick={() => input.current?.click()} disabled={reading} className={SMALL}>
        {reading ? <Spinner /> : <UploadSimple weight="bold" className="h-4 w-4" />}
        {reading ? "Reading…" : label}
      </button>
    </>
  );
}
