"use client";

import { useState } from "react";
import { supabase } from "@/lib/supabase";
import { useRows, useWG } from "@/lib/wg";
import type { PlenumTopic } from "@/lib/types";
import { formatDate } from "@/lib/dates";
import { Avatar, btnCls, Card, DeleteButton, Empty, inputCls, SectionTitle } from "@/components/ui";
import { MonthFolders } from "./MonthFolders";

/** Themen fürs nächste WG-Plenum sammeln – nur für Mitbewohner sichtbar */
export function PlenumList() {
  const { household, member, myId, isGuest } = useWG();
  const { rows, loaded, reload } = useRows<PlenumTopic>("plenum_topics", "created_at");
  const [title, setTitle] = useState("");
  const [note, setNote] = useState("");
  const [err, setErr] = useState<string | null>(null);
  if (isGuest) return <Empty>Das Plenum ist nur für Mitbewohner.</Empty>;

  const open = rows.filter((t) => !t.done);        // älteste zuerst = Tagesordnung
  const done = rows.filter((t) => t.done);

  async function add(e: React.FormEvent) {
    e.preventDefault();
    if (!title.trim()) return;
    setErr(null);
    const { error } = await supabase.from("plenum_topics").insert({ household_id: household.id, title: title.trim().slice(0, 200), note: note.trim().slice(0, 500) || null });
    if (error) { setErr(error.message.includes("plenum_topics") ? "Datenbank-Update fehlt: Bitte supabase/031_plenum_archiv.sql im SQL Editor ausführen." : error.message); return; }
    setTitle(""); setNote("");
    reload();
  }
  async function toggle(t: PlenumTopic) {
    await supabase.from("plenum_topics").update(t.done ? { done: false, done_at: null, done_by: null } : { done: true, done_at: new Date().toISOString(), done_by: myId }).eq("id", t.id);
    reload();
  }
  async function remove(t: PlenumTopic) {
    if (!confirm(`„${t.title}“ löschen?`)) return;
    await supabase.from("plenum_topics").delete().eq("id", t.id);
    reload();
  }

  const row = (t: PlenumTopic, i?: number) => (
    <div className="flex items-start gap-3 px-4 py-3">
      {i !== undefined && <span className="mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-accent/15 text-xs font-bold text-accent">{i + 1}</span>}
      <div className="min-w-0 flex-1">
        <p className={`font-medium ${t.done ? "text-muted line-through" : ""}`}>{t.title}</p>
        {t.note && <p className="whitespace-pre-wrap text-sm text-muted">{t.note}</p>}
        <p className="mt-0.5 flex items-center gap-1.5 text-xs text-muted">
          <Avatar member={member(t.created_by)} size={16} />
          {member(t.created_by)?.display_name ?? "?"} · {formatDate(t.created_at.slice(0, 10))}
          {t.done && t.done_at && <> · ✓ besprochen am {formatDate(t.done_at.slice(0, 10))}</>}
        </p>
      </div>
      <button onClick={() => toggle(t)} className="shrink-0 rounded-full border border-line px-2.5 py-1 text-xs font-medium transition hover:border-accent active:scale-95">
        {t.done ? "↺ Wieder offen" : "✓ Besprochen"}
      </button>
      <DeleteButton onClick={() => remove(t)} />
    </div>
  );

  return (
    <>
      <Card className="mb-5">
        <form onSubmit={add} className="space-y-2">
          <div className="flex gap-2">
            <input className={inputCls} placeholder="Thema fürs nächste Plenum" value={title} onChange={(e) => setTitle(e.target.value)} maxLength={200} />
            <button className={`${btnCls} shrink-0`} aria-label="Thema hinzufügen">+</button>
          </div>
          <textarea className={`${inputCls} min-h-[3rem] resize-y py-2 text-sm`} placeholder="Notiz (optional): worum geht's, Vorschlag …" value={note} onChange={(e) => setNote(e.target.value)} maxLength={500} rows={2} />
          {err && <p className="text-sm text-red-600">{err}</p>}
          <p className="text-xs text-muted">🔒 Nur Mitbewohner sehen diese Liste.</p>
        </form>
      </Card>

      <SectionTitle>Nächstes Plenum ({open.length})</SectionTitle>
      {loaded && open.length === 0 && <Empty>Keine offenen Themen 🎉</Empty>}
      {open.length > 0 && <Card className="divide-y divide-line p-0">{open.map((t, i) => <div key={t.id}>{row(t, i)}</div>)}</Card>}

      {done.length > 0 && (
        <>
          <SectionTitle>Besprochen</SectionTitle>
          <MonthFolders items={done} dateOf={(t) => t.done_at} keyOf={(t) => t.id} render={(t) => row(t)} />
        </>
      )}
    </>
  );
}
