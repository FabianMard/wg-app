"use client";

import { useEffect, useRef, useState } from "react";

/**
 * Erledigtes nach Monaten in aufklappbaren Ordnern, neuester Monat oben.
 * Zugeklappt sieht man nur „▸ November 2026 · 5“; antippen klappt auf.
 */
export function MonthFolders<T>({ items, dateOf, render, keyOf, openNewest = false, summary, card = true, empty }: {
  items: T[];
  keyOf?: (t: T) => string;
  /** Datum, nach dem einsortiert wird (ISO-Datum oder Zeitstempel) */
  dateOf: (t: T) => string | null | undefined;
  render: (t: T) => React.ReactNode;
  /** Den neuesten Monat gleich aufgeklappt zeigen */
  openNewest?: boolean;
  /** Zusatz rechts im Ordnerkopf, z. B. eine Summe */
  summary?: (items: T[]) => React.ReactNode;
  /** Einträge in einer Karte mit Trennlinien (sonst einfach untereinander) */
  card?: boolean;
  empty?: React.ReactNode;
}) {
  const groups = new Map<string, T[]>();
  for (const it of items) {
    const d = dateOf(it);
    const key = d ? d.slice(0, 7) : "ohne";
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key)!.push(it);
  }
  const keys = [...groups.keys()].sort((a, b) => (a === "ohne" ? 1 : b === "ohne" ? -1 : b.localeCompare(a)));
  for (const k of keys) groups.get(k)!.sort((a, b) => (dateOf(b) ?? "").localeCompare(dateOf(a) ?? ""));
  const [open, setOpen] = useState<Set<string>>(() => new Set(openNewest && keys[0] ? [keys[0]] : []));
  // Daten kommen oft erst nach dem ersten Anzeigen – dann den neuesten Monat einmalig aufklappen
  const opened = useRef(false);
  const newest = keys[0];
  useEffect(() => {
    if (openNewest && !opened.current && newest) { opened.current = true; setOpen((o) => new Set(o).add(newest)); }
  }, [openNewest, newest]);
  const toggle = (k: string) => setOpen((o) => { const n = new Set(o); if (n.has(k)) n.delete(k); else n.add(k); return n; });

  if (!items.length) return empty ? <>{empty}</> : null;
  return (
    <div className="space-y-2">
      {keys.map((k) => {
        const list = groups.get(k)!, isOpen = open.has(k);
        return (
          <div key={k}>
            <button onClick={() => toggle(k)} aria-expanded={isOpen}
              className="flex w-full items-center gap-2 rounded-xl border border-line bg-card px-3 py-2.5 text-left text-sm font-semibold transition hover:bg-line/30">
              <span className="w-4 text-muted">{isOpen ? "▾" : "▸"}</span>
              <span className="text-base" aria-hidden>📁</span>
              <span className="flex-1">{monthLabel(k)}</span>
              {summary && <span className="tabular-nums text-muted">{summary(list)}</span>}
              <span className="rounded-full bg-line/60 px-2 py-0.5 text-xs font-medium text-muted">{list.length}</span>
            </button>
            {isOpen && (
              card
                ? <div className="ml-3 mt-1.5 divide-y divide-line overflow-hidden rounded-2xl border border-line bg-card">{list.map((it, i) => <div key={keyOf ? keyOf(it) : i}>{render(it)}</div>)}</div>
                : <div className="ml-3 mt-1.5 space-y-2">{list.map((it, i) => <div key={keyOf ? keyOf(it) : i}>{render(it)}</div>)}</div>
            )}
          </div>
        );
      })}
    </div>
  );
}

export function monthLabel(key: string) {
  if (key === "ohne") return "Ohne Datum";
  const [y, m] = key.split("-").map(Number);
  return new Date(y, m - 1, 1).toLocaleDateString("de-DE", { month: "long", year: "numeric" });
}
