"use client";

import { toast } from "@/components/Toast";
import { Spinner } from "@/components/Spinner";
import { Switch } from "@base-ui/react/switch";
import { CheckCircle, PencilSimple, Plus, Trash, UploadSimple } from "@phosphor-icons/react";
import { useRouter } from "next/navigation";
import { useRef, useState } from "react";
import { Field, FieldLabel, FormError, send } from "@/components/auth/fields";
import { LETTERHEADS_LIMIT, type Letterhead } from "@/lib/letterheads";
import { ConfirmAction } from "./TeamClient";
import {
  LETTERHEAD_IMAGE_LIMIT,
  SIGNATURE_IMAGE_LIMIT,
  SIGNATURE_TEXT_LIMIT,
} from "@/lib/reportIdentity";
import {
  DEFAULT_SHORTCUTS,
  SHORTCUT_ACTIONS,
  comboFromEvent,
  type ShortcutAction,
  type Shortcuts,
} from "@/lib/shortcuts";
import { buttonClass } from "./ui";
import { keyCaps, keyText, modifierNames, useIsMac } from "@/lib/keys";

function useSave() {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [saved, setSaved] = useState(false);

  async function save(body: unknown) {
    setBusy(true);
    setError("");
    setSaved(false);
    const result = await send("PATCH", "/api/account", body);
    setBusy(false);
    if (result.error) {
      setError(result.error);
      toast.error(result.error);
      return;
    }
    setSaved(true);
    toast.success("Saved");
    router.refresh();
  }

  return { busy, error, saved, save, setError, touch: () => (setSaved(false), setError("")) };
}

function SaveRow({
  busy,
  saved,
  disabled,
  children,
}: {
  busy: boolean;
  saved: boolean;
  disabled?: boolean;
  children?: React.ReactNode;
}) {
  return (
    <div className="flex flex-wrap items-center gap-3">
      <button type="submit" disabled={busy || disabled} className={buttonClass.primary}>
        {busy && <Spinner />}
        {busy ? "Saving" : "Save"}
      </button>
      {children}
      {saved && (
        <span role="status" className="flex items-center gap-1.5 text-[0.92rem] text-teal-deep">
          <CheckCircle weight="fill" className="h-4 w-4" />
          Saved
        </span>
      )}
    </div>
  );
}

/**
 * Shrinks a chosen picture in the browser so it is small enough to store and
 * to travel inside a copied report. PNG keeps a transparent background.
 */
async function shrinkImage(file: File, maxWidth: number, maxHeight: number, limit: number) {
  if (!/^image\/(png|jpeg)$/.test(file.type)) throw new Error("Use a PNG or JPG image.");
  const url = URL.createObjectURL(file);
  try {
    const image = new Image();
    await new Promise((resolve, reject) => {
      image.onload = resolve;
      image.onerror = () => reject(new Error("This image could not be opened."));
      image.src = url;
    });
    const scale = Math.min(1, maxWidth / image.naturalWidth, maxHeight / image.naturalHeight);
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(image.naturalWidth * scale));
    canvas.height = Math.max(1, Math.round(image.naturalHeight * scale));
    const context = canvas.getContext("2d")!;
    if (file.type === "image/png") {
      context.drawImage(image, 0, 0, canvas.width, canvas.height);
      const png = canvas.toDataURL("image/png");
      if (png.length <= limit) return png;
    }
    // JPEG has no transparency, so it goes on white paper.
    context.fillStyle = "#fff";
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.drawImage(image, 0, 0, canvas.width, canvas.height);
    for (const quality of [0.9, 0.75, 0.6]) {
      const jpeg = canvas.toDataURL("image/jpeg", quality);
      if (jpeg.length <= limit) return jpeg;
    }
    throw new Error("That image is too large. Try a smaller one.");
  } finally {
    URL.revokeObjectURL(url);
  }
}

/** Picks one image: an upload area while empty, then the picture with Replace and Remove. */
function ImagePicker({
  id,
  label,
  hint,
  value,
  onChange,
  onError,
  maxWidth,
  maxHeight,
  limit,
  previewClass,
}: {
  id: string;
  label: string;
  hint: string;
  value: string | null;
  onChange: (value: string | null) => void;
  onError: (message: string) => void;
  maxWidth: number;
  maxHeight: number;
  limit: number;
  /** Size of the picture once chosen. */
  previewClass: string;
}) {
  const input = useRef<HTMLInputElement>(null);

  async function choose(event: React.ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    try {
      onChange(await shrinkImage(file, maxWidth, maxHeight, limit));
    } catch (problem) {
      onError(problem instanceof Error ? problem.message : "This image could not be used.");
    }
  }

  return (
    <div className="flex flex-col gap-1.5">
      <FieldLabel id={id} label={label} optional />
      <input
        ref={input}
        id={id}
        type="file"
        accept="image/png,image/jpeg"
        onChange={choose}
        className="sr-only"
        tabIndex={-1}
      />
      {value ? (
        <div className="flex flex-wrap items-center gap-3 rounded-2xl border border-ink/25 p-3">
          {/* White in both themes: this is how it sits on paper. */}
          <span className="flex min-w-0 flex-1 basis-48 items-center justify-center rounded-xl border border-line bg-[#fff] p-3">
            {/* eslint-disable-next-line @next/next/no-img-element -- a local data URL */}
            <img src={value} alt={label} className={previewClass} />
          </span>
          <span className="flex gap-2">
            <button type="button" onClick={() => input.current?.click()} className={buttonClass.secondary}>
              <UploadSimple weight="bold" className="h-4 w-4" />
              Replace
            </button>
            <button type="button" onClick={() => onChange(null)} className={buttonClass.danger}>
              <Trash weight="bold" className="h-4 w-4" />
              Remove
            </button>
          </span>
        </div>
      ) : (
        <button
          type="button"
          onClick={() => input.current?.click()}
          className="flex items-center gap-4 rounded-2xl border border-dashed border-ink/40 px-5 py-4 text-left transition-colors hover:border-ink/70 hover:bg-ink/[0.04]"
        >
          <span className="grid h-11 w-11 shrink-0 place-items-center rounded-2xl bg-teal/[0.12] text-teal-deep">
            <UploadSimple weight="bold" className="h-5 w-5" />
          </span>
          <span>
            <span className="block font-semibold">Choose an image</span>
            <span className="block text-[0.9rem] text-ink-soft">{hint}</span>
          </span>
        </button>
      )}
    </div>
  );
}

export function SignatureForm({ text: initialText, image: initialImage }: { text: string; image: string | null }) {
  const [text, setText] = useState(initialText);
  const [image, setImage] = useState(initialImage);
  const { busy, error, saved, save, setError, touch } = useSave();

  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        save({ signature: { text, image } });
      }}
      className="grid gap-x-10 gap-y-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,22rem)]"
      noValidate
    >
      <div className="flex flex-col gap-5">
      <div className="flex flex-col gap-1.5">
        <FieldLabel id="signature-text" label="Sign-off text" optional />
        <textarea
          id="signature-text"
          value={text}
          onChange={(event) => (setText(event.target.value), touch())}
          rows={4}
          maxLength={SIGNATURE_TEXT_LIMIT}
          placeholder={"Dr. Your Name\nMD Radiodiagnosis\nConsultant Radiologist\nReg. No. 00000"}
          aria-describedby="signature-text-hint"
          className="w-full rounded-2xl border border-ink/35 bg-surface px-5 py-3 text-base text-ink outline-none transition-colors placeholder:text-ink-quiet hover:border-ink/60 focus:border-teal"
        />
        <p id="signature-text-hint" className="text-[0.9rem] text-ink-soft">
          One detail per line. The first line is set in bold.
        </p>
      </div>
      <ImagePicker
        id="signature-image"
        label="Signature image"
        hint="PNG or JPG. A signature on a white or clear background works best."
        value={image}
        onChange={(value) => (setImage(value), touch())}
        onError={setError}
        maxWidth={600}
        maxHeight={240}
        limit={SIGNATURE_IMAGE_LIMIT}
        previewClass="h-16 w-auto max-w-full"
      />
      <FormError message={error} />
      <SaveRow busy={busy} saved={saved} disabled={text === initialText && image === initialImage} />
      </div>

      {/* The end of a report as it will be pasted. White in both themes, like paper. */}
      <figure className="flex flex-col gap-2">
        <figcaption className="text-[0.95rem] font-semibold">How it ends your report</figcaption>
        <div className="rounded-2xl border border-ink/25 bg-[#fff] p-6 font-[Arial,Helvetica,sans-serif] text-[0.85rem] leading-[1.5] tracking-normal text-[#000]">
          <p className="font-bold">IMPRESSION:</p>
          <p>No significant abnormality detected.</p>
          {image || text.trim() ? (
            <div className="mt-5">
              {/* eslint-disable-next-line @next/next/no-img-element -- a local data URL */}
              {image && <img src={image} alt="" className="h-12 w-auto max-w-full" />}
              {text
                .split("\n")
                .filter((line) => line.trim())
                .map((line, index) => (
                  <p key={index} className={index === 0 ? "font-bold" : ""}>
                    {line}
                  </p>
                ))}
            </div>
          ) : (
            <p className="mt-5 text-[#5b6664]">Your signature and sign-off text will appear here.</p>
          )}
        </div>
      </figure>
    </form>
  );
}

/**
 * The doctor's letterheads: one per hospital or centre they report for. The
 * default one is printed; the switch above turns printing it on or off.
 */
export function LetterheadsManager({ letterheads, enabled: initialEnabled }: { letterheads: Letterhead[]; enabled: boolean }) {
  const router = useRouter();
  const [enabled, setEnabled] = useState(initialEnabled);
  // The letterhead being edited, "new" for one being added, or null for the list.
  const [editing, setEditing] = useState<Letterhead | "new" | null>(null);
  const [making, setMaking] = useState<string | null>(null);
  const hasAny = letterheads.length > 0;

  async function toggle(next: boolean) {
    setEnabled(next);
    const result = await send("PATCH", "/api/account", { letterheadEnabled: next });
    if (result.error) {
      setEnabled(!next);
      toast.error(result.error);
      return;
    }
    toast.success(next ? "Letterhead turned on" : "Letterhead turned off");
    router.refresh();
  }

  async function makeDefault(letterhead: Letterhead) {
    setMaking(letterhead.id);
    const result = await send("PATCH", `/api/letterheads/${letterhead.id}`, { makeDefault: true });
    setMaking(null);
    if (result.error) {
      toast.error(result.error);
      return;
    }
    toast.success(`${letterhead.name} is now the default`);
    router.refresh();
  }

  if (editing) {
    return (
      <LetterheadEditor
        letterhead={editing === "new" ? null : editing}
        first={!hasAny}
        onDone={() => setEditing(null)}
      />
    );
  }

  return (
    <div className="flex max-w-3xl flex-col gap-5">
      <label
        className={`flex items-center justify-between gap-4 rounded-2xl border border-ink/25 px-5 py-4 ${hasAny ? "" : "opacity-60"}`}
      >
        <span>
          <span className="block font-semibold">Use letterhead</span>
          <span className="block text-[0.9rem] text-ink-soft">
            {hasAny ? "Printed and PDF reports carry the default letterhead." : "Add a letterhead first."}
          </span>
        </span>
        <Switch.Root
          checked={enabled && hasAny}
          disabled={!hasAny}
          onCheckedChange={toggle}
          className="flex h-7 w-12 shrink-0 items-center rounded-full bg-ink/30 p-0.5 transition-colors data-[checked]:bg-teal"
        >
          <Switch.Thumb className="h-6 w-6 rounded-full bg-[#fff] shadow transition-transform data-[checked]:translate-x-5" />
        </Switch.Root>
      </label>

      {hasAny && (
        <ul className="flex flex-col gap-3">
          {letterheads.map((letterhead) => (
            <li
              key={letterhead.id}
              className={`flex flex-wrap items-center gap-4 rounded-2xl border p-3 pr-4 ${
                letterhead.isDefault ? "border-teal bg-teal/[0.05]" : "border-ink/20"
              }`}
            >
              {/* White in both themes: this is how it sits on paper. */}
              <span className="flex h-16 w-36 shrink-0 items-center justify-center overflow-hidden rounded-xl border border-line bg-[#fff] p-1.5">
                {/* eslint-disable-next-line @next/next/no-img-element -- a stored data URL */}
                <img
                  src={(letterhead.headerImage ?? letterhead.footerImage)!}
                  alt=""
                  className="max-h-full w-auto max-w-full"
                />
              </span>
              <span className="min-w-0 flex-1 basis-40">
                <span className="flex items-center gap-2">
                  <span className="truncate font-semibold">{letterhead.name}</span>
                  {letterhead.isDefault && (
                    <span className="shrink-0 rounded px-1.5 py-px text-[0.68rem] font-bold uppercase tracking-[0.06em] bg-teal/[0.12] text-teal-deep">
                      Default
                    </span>
                  )}
                </span>
                <span className="block text-[0.88rem] text-ink-soft">
                  {letterhead.headerImage && letterhead.footerImage
                    ? "Header and footer"
                    : letterhead.headerImage
                      ? "Header only"
                      : "Footer only"}
                </span>
              </span>
              <span className="flex flex-wrap gap-2">
                {!letterhead.isDefault && (
                  <button
                    type="button"
                    onClick={() => makeDefault(letterhead)}
                    disabled={making !== null}
                    className={buttonClass.secondary}
                  >
                    {making === letterhead.id && <Spinner />}
                    Set as default
                  </button>
                )}
                <button type="button" onClick={() => setEditing(letterhead)} className={buttonClass.secondary}>
                  <PencilSimple weight="bold" className="h-4 w-4" />
                  Edit
                </button>
                <ConfirmAction
                  label={`Delete ${letterhead.name}`}
                  icon={<Trash weight="bold" className="h-4 w-4" />}
                  triggerClassName={`${buttonClass.quiet} w-11 !px-0`}
                  title={`Delete ${letterhead.name}?`}
                  body={
                    letterhead.isDefault && letterhead.id !== letterheads.at(-1)?.id
                      ? "It is your default. The next letterhead in the list becomes the default. Reports already printed are not changed."
                      : "Reports already printed are not changed."
                  }
                  confirmLabel="Delete letterhead"
                  path={`/api/letterheads/${letterhead.id}`}
                  doneMessage="Letterhead deleted"
                />
              </span>
            </li>
          ))}
        </ul>
      )}

      <button
        type="button"
        onClick={() => setEditing("new")}
        disabled={letterheads.length >= LETTERHEADS_LIMIT}
        className="flex items-center gap-4 rounded-2xl border border-dashed border-ink/40 px-5 py-4 text-left transition-colors hover:border-ink/70 hover:bg-ink/[0.04] disabled:cursor-not-allowed disabled:opacity-60"
      >
        <span className="grid h-11 w-11 shrink-0 place-items-center rounded-2xl bg-teal/[0.12] text-teal-deep">
          <Plus weight="bold" className="h-5 w-5" />
        </span>
        <span>
          <span className="block font-semibold">Add a letterhead</span>
          <span className="block text-[0.9rem] text-ink-soft">
            {letterheads.length >= LETTERHEADS_LIMIT
              ? `You can keep up to ${LETTERHEADS_LIMIT}. Delete one to add another.`
              : "One for each hospital or centre you report for."}
          </span>
        </span>
      </button>
    </div>
  );
}

/** Adds or changes one letterhead: its name, header and footer, with a preview of the page. */
function LetterheadEditor({
  letterhead,
  first,
  onDone,
}: {
  letterhead: Letterhead | null;
  /** The doctor has none yet, so this one becomes the default. */
  first: boolean;
  onDone: () => void;
}) {
  const router = useRouter();
  const [name, setName] = useState(letterhead?.name ?? (first ? "My letterhead" : ""));
  const [header, setHeader] = useState(letterhead?.headerImage ?? null);
  const [footer, setFooter] = useState(letterhead?.footerImage ?? null);
  const [makeDefault, setMakeDefault] = useState(first);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const hasImage = Boolean(header || footer);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError("");
    const body = { name, header, footer, makeDefault: makeDefault && !letterhead?.isDefault };
    const result = letterhead
      ? await send("PATCH", `/api/letterheads/${letterhead.id}`, body)
      : await send("POST", "/api/letterheads", body);
    setBusy(false);
    if (result.error) {
      setError(result.error);
      toast.error(result.error);
      return;
    }
    toast.success(letterhead ? "Letterhead saved" : "Letterhead added");
    router.refresh();
    onDone();
  }

  return (
    <form onSubmit={submit} className="grid gap-x-10 gap-y-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,22rem)]" noValidate>
      <div className="flex flex-col gap-5">
        <Field
          id="letterhead-name"
          label="Name"
          value={name}
          onChange={(value) => (setName(value), setError(""))}
          autoComplete="off"
          autoFocus={!letterhead}
          hint="For you to tell them apart, such as the hospital it is for. Not printed."
        />
        <ImagePicker
          id="letterhead-header"
          label="Header image"
          hint="PNG or JPG, as wide as the page. Printed at the top of every sheet."
          value={header}
          onChange={(value) => (setHeader(value), setError(""))}
          onError={setError}
          maxWidth={1600}
          maxHeight={500}
          limit={LETTERHEAD_IMAGE_LIMIT}
          previewClass="max-h-20 w-auto max-w-full"
        />
        <ImagePicker
          id="letterhead-footer"
          label="Footer image"
          hint="PNG or JPG, as wide as the page. Printed at the bottom of every sheet."
          value={footer}
          onChange={(value) => (setFooter(value), setError(""))}
          onError={setError}
          maxWidth={1600}
          maxHeight={400}
          limit={LETTERHEAD_IMAGE_LIMIT}
          previewClass="max-h-20 w-auto max-w-full"
        />
        {!first && !letterhead?.isDefault && (
          <label className="flex items-center justify-between gap-4 rounded-2xl border border-ink/25 px-5 py-4">
            <span>
              <span className="block font-semibold">Make this the default</span>
              <span className="block text-[0.9rem] text-ink-soft">Printed and PDF reports use the default letterhead.</span>
            </span>
            <Switch.Root
              checked={makeDefault}
              onCheckedChange={setMakeDefault}
              className="flex h-7 w-12 shrink-0 items-center rounded-full bg-ink/30 p-0.5 transition-colors data-[checked]:bg-teal"
            >
              <Switch.Thumb className="h-6 w-6 rounded-full bg-[#fff] shadow transition-transform data-[checked]:translate-x-5" />
            </Switch.Root>
          </label>
        )}
        <FormError message={error} />
        <div className="flex flex-wrap items-center gap-3">
          <button type="submit" disabled={busy || !name.trim() || !hasImage} className={buttonClass.primary}>
            {busy && <Spinner />}
            {busy ? "Saving" : letterhead ? "Save" : "Add letterhead"}
          </button>
          <button type="button" onClick={onDone} disabled={busy} className={buttonClass.secondary}>
            Cancel
          </button>
        </div>
      </div>

      {/* A sheet of paper, white in both themes. */}
      <figure className="flex flex-col gap-2">
        <div
          aria-label="Preview of a printed page"
          className="flex aspect-[210/297] w-full max-w-[22rem] flex-col overflow-hidden rounded-lg border border-ink/25 bg-[#fff] shadow-[0_8px_24px_-12px_rgb(15_38_36/0.35)]"
        >
          {/* eslint-disable-next-line @next/next/no-img-element -- a local data URL */}
          {header && <img src={header} alt="" className="w-full" />}
          <div className="flex flex-1 flex-col gap-1.5 px-[9%] py-[7%]">
            <span className="mx-auto mb-1.5 h-2 w-2/5 rounded-full bg-[#06110f]/25" />
            {["w-1/4", "w-full", "w-11/12", "w-4/5", "w-full", "w-2/3", "w-1/4", "w-3/5"].map((width, index) => (
              <span
                key={index}
                className={`h-1.5 rounded-full ${width} ${width === "w-1/4" ? "mt-1.5 bg-[#06110f]/30" : "bg-[#06110f]/12"}`}
              />
            ))}
          </div>
          {/* eslint-disable-next-line @next/next/no-img-element -- a local data URL */}
          {footer && <img src={footer} alt="" className="w-full" />}
        </div>
        <figcaption className="text-[0.88rem] text-ink-soft">How a printed page is laid out.</figcaption>
      </figure>
    </form>
  );
}

/** A4 pages or an open canvas on the report screen. Saved as soon as it is changed. */
export function CanvasSetting({ a4: initial }: { a4: boolean }) {
  const [a4, setA4] = useState(initial);
  const { error, save } = useSave();

  return (
    <div className="flex max-w-2xl flex-col gap-3">
      <label className="flex items-center justify-between gap-6 rounded-2xl border border-ink/25 px-5 py-4">
        <span>
          <span className="block font-semibold">A4 pages</span>
          <span className="block text-[0.92rem] text-ink-soft">
            On: the report sits on A4 pages, as it will print, with a mark where each page ends.
            Off: an open canvas, one continuous sheet with no page marks. Printing is always on A4.
          </span>
        </span>
        <Switch.Root
          checked={a4}
          onCheckedChange={(next) => (setA4(next), save({ a4Canvas: next }))}
          className="flex h-7 w-12 shrink-0 items-center rounded-full bg-ink/30 p-0.5 transition-colors data-[checked]:bg-teal"
        >
          <Switch.Thumb className="h-6 w-6 rounded-full bg-[#fff] shadow transition-transform data-[checked]:translate-x-5" />
        </Switch.Root>
      </label>
      <FormError message={error} />
    </div>
  );
}

/** Turns the floating dictation window on or off. Saved as soon as it is changed. */
export function FloatingBoxSetting({ enabled: initial }: { enabled: boolean }) {
  const [enabled, setEnabled] = useState(initial);
  const { error, saved, save } = useSave();

  return (
    <div className="flex max-w-2xl flex-col gap-3">
      <label className="flex items-center justify-between gap-6 rounded-2xl border border-ink/25 px-5 py-4">
        <span>
          <span className="block font-semibold">Floating box</span>
          <span className="block text-[0.92rem] text-ink-soft">
            While the microphone is on, switching to another tab opens a small dictation window
            that stays on top of your other windows. It closes when you come back. Works in Chrome and Edge on a
            computer.
          </span>
        </span>
        <Switch.Root
          checked={enabled}
          onCheckedChange={(next) => (setEnabled(next), save({ floatingBox: next }))}
          className="flex h-7 w-12 shrink-0 items-center rounded-full bg-ink/30 p-0.5 transition-colors data-[checked]:bg-teal"
        >
          <Switch.Thumb className="h-6 w-6 rounded-full bg-[#fff] shadow transition-transform data-[checked]:translate-x-5" />
        </Switch.Root>
      </label>
      <FormError message={error} />
      {saved && (
        <p role="status" className="flex items-center gap-1.5 text-[0.92rem] text-teal-deep">
          <CheckCircle weight="fill" className="h-4 w-4" />
          Saved
        </p>
      )}
    </div>
  );
}

function Keys({ combo }: { combo: string }) {
  const mac = useIsMac();
  return (
    <span className="flex flex-wrap items-center gap-1">
      {keyCaps(combo, mac).map((key) => (
        <kbd
          key={key}
          className="inline-flex h-8 min-w-8 items-center justify-center rounded-lg border border-ink/35 bg-ink/[0.05] px-2 font-[inherit] text-[0.9rem] font-bold"
        >
          {key}
        </kbd>
      ))}
    </span>
  );
}

export function ShortcutsForm({ shortcuts: initial }: { shortcuts: Shortcuts }) {
  const [shortcuts, setShortcuts] = useState(initial);
  // The action whose next key press becomes its shortcut.
  const [recording, setRecording] = useState<ShortcutAction | null>(null);
  const mac = useIsMac();
  const { busy, error, saved, save, setError, touch } = useSave();
  const same = (a: Shortcuts, b: Shortcuts) => SHORTCUT_ACTIONS.every(({ id }) => a[id] === b[id]);

  function record(id: ShortcutAction, event: React.KeyboardEvent) {
    if (recording !== id) return;
    if (event.key === "Tab") return setRecording(null);
    event.preventDefault();
    if (event.key === "Escape") return setRecording(null);
    const combo = comboFromEvent(event.nativeEvent);
    if (!combo) {
      // Still holding only Ctrl, Alt or Shift.
      if (!["Control", "Alt", "Shift", "Meta"].includes(event.key)) {
        setError(`Hold ${modifierNames(mac)}, then press a letter, a number or a function key.`);
      }
      return;
    }
    const taken = SHORTCUT_ACTIONS.find((action) => action.id !== id && shortcuts[action.id] === combo);
    if (taken) {
      setError(`${keyText(combo, mac)} is already used for “${taken.label}”.`);
      return;
    }
    touch();
    setShortcuts((previous) => ({ ...previous, [id]: combo }));
    setRecording(null);
  }

  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        save({ shortcuts });
      }}
      className="flex flex-col gap-5"
      noValidate
    >
      <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-5">
        {SHORTCUT_ACTIONS.map(({ id, label }) => (
          <li key={id}>
            <button
              type="button"
              onClick={() => (setRecording(recording === id ? null : id), setError(""))}
              onKeyDown={(event) => record(id, event)}
              onBlur={() => recording === id && setRecording(null)}
              aria-label={`${label}: ${keyText(shortcuts[id], mac, " ")}. Press to change.`}
              className={`flex w-full flex-col gap-2.5 rounded-2xl border px-5 py-4 text-left transition-colors ${
                recording === id ? "border-teal bg-teal/[0.08]" : "border-ink/25 hover:border-ink/60"
              }`}
            >
              <span className="text-[0.95rem] font-semibold text-ink-soft">{label}</span>
              {recording === id ? (
                <span className="flex h-8 items-center font-semibold text-teal-deep">Press the new keys</span>
              ) : (
                <Keys combo={shortcuts[id]} />
              )}
            </button>
          </li>
        ))}
      </ul>
      <p className="text-[0.9rem] text-ink-soft">
        Press a box, then the keys you want. Each shortcut needs {modifierNames(mac)}. Escape cancels.
      </p>
      <FormError message={error} />
      <SaveRow busy={busy} saved={saved} disabled={same(shortcuts, initial)}>
        <button
          type="button"
          onClick={() => (setShortcuts(DEFAULT_SHORTCUTS), setRecording(null), touch())}
          disabled={same(shortcuts, DEFAULT_SHORTCUTS)}
          className={buttonClass.secondary}
        >
          Reset to default
        </button>
      </SaveRow>
    </form>
  );
}
