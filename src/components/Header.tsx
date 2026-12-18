"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { SITE_NAME } from "@/lib/site";

const NAV_ITEMS = [
  { label: "By state", href: "/urgent-care/" },
  { label: "Near me", href: "/near-me/" },
  { label: "Brands", href: "/brands/" },
  { label: "Emergency vets", href: "/emergency-vet/" },
  { label: "Guides", href: "/guides/" },
  { label: "FAQ", href: "/faq/" },
];

export function Header() {
  const [open, setOpen] = useState(false);
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [open]);
  return (
    <header className="sticky top-0 z-50 bg-paper/95 backdrop-blur border-b border-line">
      <div className="bg-rose-700 text-white text-xs sm:text-sm text-center py-1.5 px-4">
        If this is an emergency, call <strong>911</strong>. Don&apos;t wait for urgent care.
      </div>
      <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8 flex items-center justify-between h-16">
        <Link href="/" className="flex items-center gap-2.5 text-ink">
          <svg viewBox="0 0 32 32" className="h-8 w-8" aria-hidden="true">
            <rect width="32" height="32" rx="9" fill="#5b21b6" />
            <circle cx="16" cy="16" r="9" fill="none" stroke="#fff" strokeWidth="2.5" />
            <path d="M16 10.5V16l3.5 2.5" fill="none" stroke="#f59e0b" strokeWidth="2.5" strokeLinecap="round" />
          </svg>
          <span className="font-display text-lg font-bold tracking-tight">{SITE_NAME}</span>
        </Link>
        <nav className="hidden lg:flex items-center gap-1" aria-label="Main">
          {NAV_ITEMS.map((n) => (
            <Link key={n.href} href={n.href} className="px-3 py-2 text-sm font-medium text-ink/70 hover:text-brand rounded-full hover:bg-brand-soft">
              {n.label}
            </Link>
          ))}
        </nav>
        <button
          type="button"
          className="lg:hidden p-2 rounded-lg text-ink/70 hover:bg-brand-soft"
          aria-expanded={open}
          aria-label="Toggle menu"
          onClick={() => setOpen((o) => !o)}
        >
          <svg className="w-6 h-6" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
            <path d={open ? "M6 18 18 6M6 6l12 12" : "M4 6h16M4 12h16M4 18h16"} />
          </svg>
        </button>
      </div>
      {open && (
        // Drops down over the page instead of pushing it down. The header's
        // backdrop-blur makes it the containing block for fixed children, so
        // the dimmed backdrop is absolute and tall enough to cover the screen.
        <>
          <button
            type="button"
            aria-label="Close menu"
            tabIndex={-1}
            onClick={() => setOpen(false)}
            className="lg:hidden absolute left-0 right-0 top-full h-screen bg-ink/30"
          />
          <nav className="lg:hidden absolute left-0 right-0 top-full border-t border-line px-4 py-2 bg-paper shadow-lg" aria-label="Mobile">
            {NAV_ITEMS.map((n) => (
              <Link key={n.href} href={n.href} onClick={() => setOpen(false)} className="block px-2 py-3 text-ink/80 border-b border-line last:border-b-0">
                {n.label}
              </Link>
            ))}
          </nav>
        </>
      )}
    </header>
  );
}
