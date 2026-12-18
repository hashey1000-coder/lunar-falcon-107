"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useId, useMemo, useState } from "react";

/** Compact clinic entry from /search-index.json (see scripts/generate-search-index.ts). */
export interface ClinicEntry {
  n: string;
  s: string;
  c: string;
  st: string;
  la: number;
  lo: number;
  /** u = urgent care, v = vet */
  k: "u" | "v";
  /**
   * w = ClockwiseMD estimate range, c = CityMD posted wait, e = MyChart On My Way,
   * p = PM Pediatric Care walk-in wait, s = health system website, q = patients in line (count)
   */
  m: "w" | "c" | "e" | "p" | "s" | "q";
  w?: [number | null, number | null];
  /** The wait as the source words it (On My Way: "20 minutes or less"; counts: "3 people in line"). */
  t?: string;
  x?: string;
}
export interface CityEntry {
  n: string;
  st: string;
  p: string;
  k: number;
}
export interface SearchIndex {
  clinics: ClinicEntry[];
  cities: CityEntry[];
}

let cache: Promise<SearchIndex> | null = null;
export function loadIndex(): Promise<SearchIndex> {
  cache ??= fetch("/search-index.json").then((r) => r.json() as Promise<SearchIndex>);
  return cache;
}

type Hit = { href: string; title: string; sub: string };

export function SearchBar({ placeholder = "Search a city or clinic, e.g. Naperville" }: { placeholder?: string }) {
  const [q, setQ] = useState("");
  const [index, setIndex] = useState<SearchIndex | null>(null);
  useEffect(() => {
    if (q.length > 0 && !index) loadIndex().then(setIndex).catch(() => {});
  }, [q, index]);

  const results = useMemo<Hit[]>(() => {
    const t = q.trim().toLowerCase();
    if (t.length < 2 || !index) return [];
    const cities = index.cities
      .filter((c) => c.n.toLowerCase().startsWith(t) || `${c.n}, ${c.st}`.toLowerCase().startsWith(t))
      .sort((a, b) => b.k - a.k)
      .slice(0, 4)
      .map((c) => ({ href: c.p, title: `${c.n}, ${c.st}`, sub: `${c.k} urgent care${c.k === 1 ? "" : "s"}` }));
    const clinics = index.clinics
      .filter((h) => h.n.toLowerCase().includes(t) || h.c.toLowerCase().includes(t))
      .slice(0, 8 - cities.length)
      .map((h) => ({ href: `/clinics/${h.s}/`, title: h.n, sub: `${h.c}, ${h.st}${h.k === "v" ? " · vet" : ""}` }));
    return [...cities, ...clinics];
  }, [q, index]);

  const router = useRouter();
  const listId = useId();
  const [active, setActive] = useState(-1);
  const [open, setOpen] = useState(true);
  const searching = q.trim().length >= 2;
  const show = open && searching && (index !== null || results.length > 0);

  function onKeyDown(e: React.KeyboardEvent<HTMLInputElement>) {
    if (e.key === "Escape") {
      setOpen(false);
      return;
    }
    if (!results.length) return;
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      setOpen(true);
      const n = results.length;
      setActive((a) => (e.key === "ArrowDown" ? (a + 1) % n : a <= 0 ? n - 1 : a - 1));
    } else if (e.key === "Enter") {
      e.preventDefault();
      router.push(results[active >= 0 ? active : 0].href);
    }
  }

  return (
    <div className="relative">
      <label htmlFor="clinic-search" className="sr-only">
        Search urgent care clinics by city or name
      </label>
      <input
        id="clinic-search"
        type="search"
        role="combobox"
        aria-expanded={show && results.length > 0}
        aria-controls={listId}
        aria-autocomplete="list"
        aria-activedescendant={active >= 0 ? `${listId}-${active}` : undefined}
        value={q}
        onChange={(e) => {
          setQ(e.target.value);
          setActive(-1);
          setOpen(true);
        }}
        onKeyDown={onKeyDown}
        onFocus={() => setOpen(true)}
        placeholder={placeholder}
        className="w-full rounded-2xl border border-line bg-white px-5 py-4 text-base shadow-sm focus:border-brand focus:outline-none focus:ring-4 focus:ring-brand/15"
        autoComplete="off"
      />
      {show && results.length > 0 && (
        <ul id={listId} role="listbox" aria-label="Matching cities and clinics" className="absolute z-30 mt-2 w-full rounded-2xl border border-line bg-white shadow-xl overflow-hidden">
          {results.map((r, i) => (
            <li key={r.href} id={`${listId}-${i}`} role="option" aria-selected={i === active}>
              <Link
                href={r.href}
                tabIndex={-1}
                onMouseEnter={() => setActive(i)}
                className={`block px-5 py-2.5 ${i === active ? "bg-brand-soft/70" : "hover:bg-brand-soft/50"}`}
              >
                <span className="font-medium text-ink">{r.title}</span>
                <span className="text-xs text-ink/55"> · {r.sub}</span>
              </Link>
            </li>
          ))}
        </ul>
      )}
      {show && index !== null && results.length === 0 && (
        <p role="status" className="absolute z-30 mt-2 w-full rounded-2xl border border-line bg-white shadow-xl px-5 py-3 text-sm text-ink/70">
          No cities or clinics match &ldquo;{q.trim()}&rdquo;. Try a nearby city, or{" "}
          <Link href="/urgent-care/" className="link">
            browse by state
          </Link>
          .
        </p>
      )}
    </div>
  );
}
