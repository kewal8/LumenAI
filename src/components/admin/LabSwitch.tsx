"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { Spinner } from "@/components/Spinner";
import { toast } from "@/components/Toast";
import { buttonClass } from "@/components/app/ui";
import { send } from "@/components/auth/fields";

type Account = { id: string; name: string; email: string; runs: number; judged: number };

/** Turns the Model Lab on for an account by email, and off again. */
export function LabSwitch({ accounts }: { accounts: Account[] }) {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [busy, setBusy] = useState<string | null>(null);

  async function set(target: string, enabled: boolean) {
    setBusy(target);
    const result = await send<{ name: string }>("PATCH", "/api/admin/lab", { email: target, enabled });
    setBusy(null);
    if (result.error) {
      toast.error(result.error);
      return;
    }
    toast.success(`Model Lab ${enabled ? "on" : "off"} for ${result.data?.name ?? target}`);
    setEmail("");
    router.refresh();
  }

  return (
    <div className="mt-4 flex flex-col gap-4">
      {accounts.length > 0 && (
        <ul className="flex flex-col divide-y divide-line rounded-2xl border border-ink/15">
          {accounts.map((account) => (
            <li key={account.id} className="flex flex-wrap items-center gap-x-4 gap-y-1 px-4 py-3">
              <span className="min-w-0 flex-1">
                <span className="block font-semibold">{account.name}</span>
                <span className="block text-[0.9rem] text-ink-soft">
                  {account.email} · {account.judged} of {account.runs} comparisons judged
                </span>
              </span>
              <button
                type="button"
                onClick={() => set(account.email, false)}
                disabled={busy !== null}
                className={buttonClass.quiet}
              >
                {busy === account.email && <Spinner />}
                Turn off
              </button>
            </li>
          ))}
        </ul>
      )}
      <form
        onSubmit={(event) => {
          event.preventDefault();
          if (email.trim()) set(email.trim(), true);
        }}
        className="flex flex-wrap gap-2"
      >
        <input
          type="email"
          value={email}
          onChange={(event) => setEmail(event.target.value)}
          placeholder="Account email"
          aria-label="Account email"
          className="h-11 min-w-0 flex-1 basis-64 rounded-full border border-ink/35 bg-surface px-4 font-semibold outline-none hover:border-ink/60 focus:border-teal"
        />
        <button type="submit" disabled={!email.trim() || busy !== null} className={buttonClass.primary}>
          {busy === email.trim() && <Spinner />}
          Turn on Model Lab
        </button>
      </form>
    </div>
  );
}
