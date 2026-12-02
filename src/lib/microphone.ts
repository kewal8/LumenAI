"use client";

import { useCallback, useEffect, useState, useSyncExternalStore } from "react";
import { toast } from "@/components/Toast";

// Which microphone dictation listens to. Chosen once on each computer and
// remembered there: a doctor's laptop and their reporting desk have different ones.

const KEY = "radmatic-microphone";
const listeners = new Set<() => void>();

/** The chosen microphone's id, or null for the computer's default one. */
export function chosenMicrophone(): string | null {
  try {
    return localStorage.getItem(KEY);
  } catch {
    return null;
  }
}

export function chooseMicrophone(id: string | null) {
  try {
    if (id) localStorage.setItem(KEY, id);
    else localStorage.removeItem(KEY);
  } catch {
    // Storage unavailable (private window): used for this visit only.
  }
  listeners.forEach((listener) => listener());
}

export function useChosenMicrophone() {
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      window.addEventListener("storage", listener);
      return () => {
        listeners.delete(listener);
        window.removeEventListener("storage", listener);
      };
    },
    chosenMicrophone,
    () => null,
  );
}

/**
 * Opens the chosen microphone. When it is not plugged in, the default one is
 * used instead and the doctor is told, so dictation still starts.
 */
export async function openMicrophone(): Promise<MediaStream> {
  const id = chosenMicrophone();
  if (id) {
    try {
      return await navigator.mediaDevices.getUserMedia({ audio: { deviceId: { exact: id } } });
    } catch (cause) {
      const name = cause instanceof DOMException ? cause.name : "";
      if (name !== "OverconstrainedError" && name !== "NotFoundError") throw cause;
      toast.warning("Your chosen microphone is not connected, so the default one is used.");
    }
  }
  return navigator.mediaDevices.getUserMedia({ audio: true });
}

/**
 * The microphones on this computer, kept up to date as they are plugged in
 * and out. Browsers give their names only once the microphone has been allowed.
 */
export function useMicrophones() {
  const [list, setList] = useState<MediaDeviceInfo[]>([]);
  const [loaded, setLoaded] = useState(false);

  const refresh = useCallback(async () => {
    if (!navigator.mediaDevices?.enumerateDevices) {
      setLoaded(true);
      return;
    }
    const devices = await navigator.mediaDevices.enumerateDevices().catch(() => []);
    // Chrome adds "default" and "communications" copies of real microphones; the
    // "Computer's default" choice stands for those.
    setList(
      devices.filter(
        (device) => device.kind === "audioinput" && device.deviceId !== "default" && device.deviceId !== "communications",
      ),
    );
    setLoaded(true);
  }, []);

  useEffect(() => {
    // Read once now; the list updates itself when a microphone is plugged in or out.
    const first = setTimeout(refresh, 0);
    navigator.mediaDevices?.addEventListener("devicechange", refresh);
    return () => {
      clearTimeout(first);
      navigator.mediaDevices?.removeEventListener("devicechange", refresh);
    };
  }, [refresh]);

  return { list, loaded, named: list.some((device) => device.label !== ""), refresh };
}
