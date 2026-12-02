"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { Dialog } from "@base-ui/react/dialog";
import { Devices as DevicesIcon } from "@phosphor-icons/react";
import { toast } from "@/components/Toast";
import { Spinner } from "@/components/Spinner";
import { BACKDROP, POPUP, buttonClass } from "@/components/app/ui";
import { MAX_DEVICES, MIN_PASSWORD_LENGTH } from "@/lib/auth/rules";
import { authLinkClass } from "./AuthShell";
import { Field, FormError, SubmitButton, send } from "./fields";

function useSubmit(path: string, onDone: (home: string) => void) {
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit(event: React.FormEvent, body: Record<string, string>) {
    event.preventDefault();
    setBusy(true);
    setError("");
    const result = await send<{ home?: string }>("POST", path, body);
    if (result.error) {
      setError(result.error);
      setBusy(false);
      return;
    }
    onDone(result.data?.home ?? "/report");
  }

  return { error, busy, submit, clearError: () => setError("") };
}

export function LoginForm({ next }: { next: string | null }) {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  // The account is already signed in on the most devices allowed.
  const [deviceLimit, setDeviceLimit] = useState(false);
  const [confirming, setConfirming] = useState(false);
  // The database sleeps when idle. Waking it now means it is ready by the
  // time the password is typed. Nothing depends on the answer.
  useEffect(() => {
    void fetch("/api/auth/warm", { method: "POST" }).catch(() => {});
  }, []);

  function changed(set: (value: string) => void) {
    return (value: string) => {
      set(value);
      setError("");
      setDeviceLimit(false);
    };
  }

  async function signIn(signOutOthers: boolean) {
    setBusy(true);
    setError("");
    const result = await send<{ home?: string }>("POST", "/api/auth/login", { email, password, signOutOthers });
    if (result.status === 409) {
      setDeviceLimit(true);
      setBusy(false);
      return;
    }
    if (result.error) {
      setError(result.error);
      setConfirming(false);
      setBusy(false);
      return;
    }
    if (signOutOthers) toast.success("Other devices signed out");
    // One move, one load. The report screen is always fetched fresh for the
    // new session, so a refresh on top would only load it a second time.
    router.replace(next ?? result.data?.home ?? "/report");
  }

  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        void signIn(false);
      }}
      className="flex flex-col gap-5"
      noValidate
    >
      <Field
        id="email"
        label="Email"
        type="email"
        value={email}
        onChange={changed(setEmail)}
        autoComplete="username"
        autoFocus
      />
      <Field
        id="password"
        label="Password"
        type="password"
        value={password}
        onChange={changed(setPassword)}
        autoComplete="current-password"
      />
      <FormError message={error} />
      {deviceLimit ? (
        <div role="alert" className="flex flex-col gap-4 rounded-3xl border border-amber-deep/30 bg-amber-tint p-5">
          <div className="flex items-start gap-3">
            <DevicesIcon weight="fill" className="mt-0.5 h-5 w-5 shrink-0 text-amber-deep" />
            <p className="leading-relaxed text-ink">
              <strong className="font-semibold">This account is already signed in on {MAX_DEVICES} devices.</strong> To
              sign in here, sign out the others. Anything not saved on them will be lost.
            </p>
          </div>
          <button type="button" onClick={() => setConfirming(true)} className={buttonClass.primary}>
            Sign out the other devices and sign in here
          </button>
        </div>
      ) : (
        <SubmitButton busy={busy} busyLabel="Signing in" disabled={!email || !password}>
          Sign in
        </SubmitButton>
      )}
      <Link href="/forgot-password" className={`${authLinkClass} self-start text-[0.95rem]`}>
        Forgot password?
      </Link>

      <Dialog.Root open={confirming} onOpenChange={(open) => !busy && setConfirming(open)}>
        <Dialog.Portal>
          <Dialog.Backdrop className={BACKDROP} />
          <Dialog.Popup className={POPUP}>
            <Dialog.Title className="text-[1.3rem] font-semibold tracking-[-0.02em]">Sign out the other devices?</Dialog.Title>
            <Dialog.Description className="mt-2 text-ink-soft">
              This account will be signed out on every other device. A report not saved there will be lost. Then you are
              signed in here.
            </Dialog.Description>
            <div className="mt-6 flex flex-wrap gap-2">
              <button type="button" onClick={() => signIn(true)} disabled={busy} className={buttonClass.primary}>
                {busy && <Spinner />}
                {busy ? "Signing in" : "Sign out others"}
              </button>
              <Dialog.Close className={buttonClass.secondary} disabled={busy}>
                Cancel
              </Dialog.Close>
            </div>
          </Dialog.Popup>
        </Dialog.Portal>
      </Dialog.Root>
    </form>
  );
}

export function AcceptInviteForm({ token, email }: { token: string; email: string }) {
  const router = useRouter();
  const [name, setName] = useState("");
  const [password, setPassword] = useState("");
  // Typed twice so a slip of the finger does not lock the doctor out.
  const [retyped, setRetyped] = useState("");
  const mismatch = retyped !== "" && retyped !== password;
  const { error, busy, submit, clearError } = useSubmit("/api/auth/accept-invite", (home) => {
    router.replace(home);
  });

  return (
    <form
      onSubmit={(event) => {
        if (retyped !== password) {
          event.preventDefault();
          return;
        }
        submit(event, { token, name, password });
      }}
      className="flex flex-col gap-5"
      noValidate
    >
      <Field
        id="email"
        label="Email"
        type="email"
        value={email}
        onChange={() => {}}
        autoComplete="username"
        readOnly
      />
      <Field
        id="name"
        label="Your name"
        value={name}
        onChange={(value) => {
          setName(value);
          clearError();
        }}
        autoComplete="name"
        autoFocus
        hint="As it should appear on your reports, for example Dr. A. Sharma."
      />
      <Field
        id="new-password"
        label="Choose a password"
        type="password"
        value={password}
        onChange={(value) => {
          setPassword(value);
          clearError();
        }}
        autoComplete="new-password"
        hint={`At least ${MIN_PASSWORD_LENGTH} characters.`}
      />
      <Field
        id="retype-password"
        label="Retype password"
        type="password"
        value={retyped}
        onChange={(value) => {
          setRetyped(value);
          clearError();
        }}
        autoComplete="new-password"
        hint={mismatch ? "Not the same as the password above." : "Type the same password again."}
      />
      <FormError message={error} />
      <SubmitButton
        busy={busy}
        busyLabel="Creating your account"
        disabled={!name.trim() || !password || retyped !== password}
      >
        Create account
      </SubmitButton>
    </form>
  );
}

export function ForgotPasswordForm() {
  const [email, setEmail] = useState("");
  const [sent, setSent] = useState(false);
  const { error, busy, submit, clearError } = useSubmit("/api/auth/forgot-password", () =>
    setSent(true),
  );

  if (sent) {
    return (
      <p role="status" className="rounded-3xl bg-teal-tint p-6 leading-relaxed text-ink">
        If <strong>{email}</strong> has an account, a reset link is on its way. It works
        once and expires in one hour.
      </p>
    );
  }

  return (
    <form onSubmit={(event) => submit(event, { email })} className="flex flex-col gap-5" noValidate>
      <Field
        id="email"
        label="Email"
        type="email"
        value={email}
        onChange={(value) => {
          setEmail(value);
          clearError();
        }}
        autoComplete="username"
        autoFocus
      />
      <FormError message={error} />
      <SubmitButton busy={busy} busyLabel="Sending" disabled={!email}>
        Send reset link
      </SubmitButton>
    </form>
  );
}

export function ResetPasswordForm({ token }: { token: string }) {
  const router = useRouter();
  const [password, setPassword] = useState("");
  const { error, busy, submit, clearError } = useSubmit("/api/auth/reset-password", (home) => {
    router.replace(home);
  });

  return (
    <form
      onSubmit={(event) => submit(event, { token, password })}
      className="flex flex-col gap-5"
      noValidate
    >
      <Field
        id="new-password"
        label="New password"
        type="password"
        value={password}
        onChange={(value) => {
          setPassword(value);
          clearError();
        }}
        autoComplete="new-password"
        autoFocus
        hint={`At least ${MIN_PASSWORD_LENGTH} characters. You will be signed out on other devices.`}
      />
      <FormError message={error} />
      <SubmitButton busy={busy} busyLabel="Saving" disabled={!password}>
        Save password
      </SubmitButton>
    </form>
  );
}
