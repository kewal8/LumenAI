"use client";

import { CheckCircle, Circle, Microphone } from "@phosphor-icons/react";
import { useEffect, useRef, useState } from "react";
import { toast } from "@/components/Toast";
import { chooseMicrophone, useChosenMicrophone, useMicrophones } from "@/lib/microphone";

const ROW =
  "flex min-h-12 w-full items-center gap-3 rounded-2xl border px-4 py-2.5 text-left text-[0.98rem] font-semibold transition-colors";

/**
 * Which microphone dictation listens to, chosen on this computer. A bar moves
 * with the voice, so the doctor can see the one they picked hears them.
 */
export function MicrophonePicker() {
  const chosen = useChosenMicrophone();
  const { list, loaded, named, refresh } = useMicrophones();
  const [asking, setAsking] = useState(false);
  // A chosen microphone that is unplugged right now still shows, marked as such.
  const missing = chosen !== null && loaded && named && !list.some((device) => device.deviceId === chosen);

  async function allow() {
    setAsking(true);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      stream.getTracks().forEach((track) => track.stop());
      await refresh();
    } catch {
      toast.error("The microphone is blocked. Allow it from the lock icon beside the web address, then try again.");
    }
    setAsking(false);
  }

  function pick(id: string | null, label: string) {
    if (id === chosen) return;
    chooseMicrophone(id);
    toast.success(id ? `Dictation will use ${label}` : "Dictation will use the computer's default microphone");
  }

  if (loaded && !named) {
    // Before the microphone is allowed, browsers do not say what the microphones are called.
    return (
      <div className="flex flex-col items-start gap-3">
        <p className="text-[0.95rem] leading-relaxed text-ink-soft">
          To see the microphones on this computer, let Radmatic use the microphone. It listens only while you dictate.
        </p>
        <button
          type="button"
          onClick={allow}
          disabled={asking}
          className="inline-flex h-11 items-center gap-2 rounded-full bg-btn px-5 text-[0.95rem] font-bold text-btn-text transition-colors hover:bg-teal-deep disabled:opacity-60"
        >
          <Microphone weight="fill" className="h-5 w-5" />
          Show my microphones
        </button>
      </div>
    );
  }

  const options: { id: string | null; label: string }[] = [
    { id: null, label: "Computer's default" },
    ...list.map((device, index) => ({ id: device.deviceId, label: device.label || `Microphone ${index + 1}` })),
  ];

  return (
    <div className="flex flex-col gap-3">
      <div role="radiogroup" aria-label="Microphone for dictation" className="flex flex-col gap-2">
        {options.map((option) => {
          const selected = option.id === chosen || (option.id === null && missing);
          return (
            <button
              key={option.id ?? "default"}
              type="button"
              role="radio"
              aria-checked={selected}
              onClick={() => pick(option.id, option.label)}
              className={`${ROW} ${selected ? "border-teal bg-teal/[0.07] text-ink" : "border-ink/20 text-ink hover:border-ink/45"}`}
            >
              {selected ? (
                <CheckCircle weight="fill" className="h-5 w-5 shrink-0 text-teal" />
              ) : (
                <Circle weight="bold" className="h-5 w-5 shrink-0 text-ink-quiet" />
              )}
              <span className="min-w-0 flex-1 truncate">{option.label}</span>
              {option.id === null && <span className="shrink-0 text-[0.85rem] font-medium text-ink-soft">Set in your computer</span>}
            </button>
          );
        })}
      </div>
      {missing && (
        <p className="rounded-2xl bg-amber-tint px-4 py-2.5 text-[0.92rem] font-semibold text-amber-deep">
          The microphone you chose is not plugged in, so the default one is used until it is.
        </p>
      )}
      <LevelMeter deviceId={missing ? null : chosen} />
    </div>
  );
}

/** A bar that moves with the voice on the given microphone, to test it. */
function LevelMeter({ deviceId }: { deviceId: string | null }) {
  const bar = useRef<HTMLSpanElement>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let stream: MediaStream | null = null;
    let context: AudioContext | null = null;
    let frame = 0;
    let stopped = false;
    navigator.mediaDevices
      .getUserMedia({ audio: deviceId ? { deviceId: { exact: deviceId } } : true })
      .then((opened) => {
        if (stopped) {
          opened.getTracks().forEach((track) => track.stop());
          return;
        }
        setFailed(false);
        stream = opened;
        context = new AudioContext();
        // Browsers may start it paused until the page is clicked; the bar needs it running.
        void context.resume().catch(() => {});
        const analyser = context.createAnalyser();
        analyser.fftSize = 512;
        context.createMediaStreamSource(opened).connect(analyser);
        const samples = new Uint8Array(analyser.fftSize);
        let smooth = 0;
        const tick = () => {
          analyser.getByteTimeDomainData(samples);
          let sum = 0;
          for (const sample of samples) sum += ((sample - 128) / 128) ** 2;
          // Loudness in decibels, as sound meters show it: a quiet room (about
          // -50 dB) is empty, normal speech fills about two-thirds, loud speech all.
          const rms = Math.sqrt(sum / samples.length);
          const decibels = 20 * Math.log10(Math.max(rms, 1e-5));
          const level = Math.min(1, Math.max(0, (decibels + 50) / 40));
          // Jumps up with the voice, falls back gently.
          smooth += (level - smooth) * (level > smooth ? 0.6 : 0.12);
          if (bar.current) bar.current.style.transform = `scaleX(${Math.max(0.02, smooth)})`;
          frame = requestAnimationFrame(tick);
        };
        tick();
      })
      .catch(() => !stopped && setFailed(true));
    return () => {
      stopped = true;
      cancelAnimationFrame(frame);
      stream?.getTracks().forEach((track) => track.stop());
      context?.close().catch(() => {});
    };
  }, [deviceId]);

  return (
    <div className="flex flex-col gap-1.5">
      <p className="text-[0.9rem] font-semibold text-ink-soft">
        {failed ? "Could not open this microphone to test it." : "Say something: the bar should move."}
      </p>
      <span aria-hidden="true" className="block h-2.5 overflow-hidden rounded-full bg-ink/[0.08]">
        <span ref={bar} style={{ transform: "scaleX(0.02)" }} className="block h-full origin-left rounded-full bg-teal" />
      </span>
    </div>
  );
}
