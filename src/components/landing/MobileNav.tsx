"use client";

import { List, X } from "@phosphor-icons/react";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";

/** The page links and Book a demo on a phone or tablet, behind one menu button. */
export function MobileNav({ links, demoHref }: { links: { href: string; label: string }[]; demoHref: string }) {
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!open) return;
    const outside = (event: Event) => {
      if (event.target instanceof Node && !box.current?.contains(event.target)) setOpen(false);
    };
    const escape = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      setOpen(false);
      button.current?.focus();
    };
    document.addEventListener("pointerdown", outside);
    // Tabbing past the last link closes it too.
    document.addEventListener("focusin", outside);
    document.addEventListener("keydown", escape);
    return () => {
      document.removeEventListener("pointerdown", outside);
      document.removeEventListener("focusin", outside);
      document.removeEventListener("keydown", escape);
    };
  }, [open]);

  const close = () => setOpen(false);

  return (
    <div ref={box} className="lg:hidden">
      <button
        ref={button}
        type="button"
        aria-expanded={open}
        aria-controls="mobile-nav"
        aria-label={open ? "Close menu" : "Open menu"}
        onClick={() => setOpen(!open)}
        className="grid h-11 w-11 place-items-center rounded-full text-ink transition-colors hover:bg-teal-tint hover:text-teal-deep"
      >
        {open ? <X weight="bold" className="h-5 w-5" /> : <List weight="bold" className="h-6 w-6" />}
      </button>

      <div
        id="mobile-nav"
        hidden={!open}
        className="absolute inset-x-0 top-full mt-2 rounded-3xl border border-line bg-surface p-3 shadow-[0_24px_60px_-20px_rgb(8_48_45/0.4)]"
      >
        <ul>
          {links.map((link) => (
            <li key={link.href}>
              <Link
                href={link.href}
                onClick={close}
                className="flex min-h-12 items-center rounded-2xl px-4 text-[1.05rem] font-semibold text-ink transition-colors hover:bg-teal-tint hover:text-teal-deep"
              >
                {link.label}
              </Link>
            </li>
          ))}
        </ul>
        <Link
          href={demoHref}
          onClick={close}
          className="mt-2 flex min-h-12 items-center justify-center rounded-full bg-btn px-5 text-[1.05rem] font-bold text-btn-text transition-colors hover:bg-teal-deep"
        >
          Book a demo
        </Link>
      </div>
    </div>
  );
}
