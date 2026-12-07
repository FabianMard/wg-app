"use client";

import { useMarkSeen } from "@/lib/news";
import { useState } from "react";
import { supabase } from "@/lib/supabase";
import { useRows, useWG } from "@/lib/wg";
import type { ChoreArea, ChoreCheck, ChoreOverride, ChoreTask, Praise } from "@/lib/types";
import { areaStatuses, beforeStart, currentPeriod, isOverdue, periodRange, phaseOf, type AreaStatus } from "@/lib/cleaning";
import { formatDate } from "@/lib/dates";
import { Avatar, Card, Check, DeleteButton, inputCls, PageTitle, SectionTitle } from "@/components/ui";
import { BeeFeed, Bees, beesOf, GiveBee, PraiseButton } from "@/components/Praise";
import { notify } from "@/lib/push";
import { MonthFolders } from "@/components/MonthFolders";

export default function Putzplan() {
  useMarkSeen("putzen");
  const { household, members, myId, isGuest, member } = useWG();
  const { rows: areas } = useRows<ChoreArea>("chore_areas", "sort");
  const { rows: tasks, reload: reloadTasks } = useRows<ChoreTask>("chore_tasks", "sort");
  const { rows: checks, reload: reloadChecks } = useRows<ChoreCheck>("chore_checks", "done_at");
  const { rows: overrides, reload: reloadOverrides } = useRows<ChoreOverride>("chore_overrides", "created_at");
  const { rows: praises, reload: reloadPraises } = useRows<Praise>("praises", "created_at");

  const start = household.cleaning_start;
  const period = currentPeriod(start);
  const notYet = beforeStart(start);
  const range = periodRange(start, period);
  const phase = phaseOf(start, period);

  // Reihenfolge: überfällige zuerst, dann meiner, dann der Rest
  const rank = (x: AreaStatus) => (isOverdue(x, start, period) ? 2 : 0) + (x.assignee?.id === myId ? 1 : 0);
  const current = areaStatuses(areas, tasks, checks, members, period, overrides, household.cleaning_start).sort((a, b) => rank(b) - rank(a));
  const overdueCount = current.filter((x) => isOverdue(x, start, period)).length;
  const dayLong = (iso: string) => formatDate(iso, { weekday: "long", day: "numeric", month: "numeric" });
  const previous = areaStatuses(areas, tasks, checks, members, period - 1, overrides, household.cleaning_start);
  // Alle vergangenen Runden (neueste zuerst) – für die Monatsordner
  const pastRounds = notYet ? [] : Array.from({ length: period }, (_, i) => period - 1 - i).map((p) => ({
    period: p, range: periodRange(start, p), statuses: areaStatuses(areas, tasks, checks, members, p, overrides, household.cleaning_start),
  }));
  const next = areaStatuses(areas, tasks, checks, members, period + 1, overrides, household.cleaning_start);

  async function toggle(s: AreaStatus, task: ChoreTask) {
    const existing = s.checks.find((c) => c.task_id === task.id);
    if (existing) await supabase.from("chore_checks").delete().eq("id", existing.id);
    else await supabase.from("chore_checks").insert({ household_id: household.id, area_id: s.area.id, task_id: task.id, period });
    reloadChecks();
  }

  // Dienst übernehmen (memberId) oder verfallen lassen (memberId = null)
  async function setOverride(s: AreaStatus, memberId: string | null, reason: string) {
    const planned = s.assignee;
    const { error } = await supabase.from("chore_overrides").upsert({
      household_id: household.id, area_id: s.area.id, period, kind: memberId ? "uebernommen" : "verfallen", member_id: memberId, reason: reason.trim() || null,
    });
    if (error) { alert(error.message.includes("chore_overrides") ? "Datenbank-Update fehlt: Bitte supabase/027_putzen_bienchen.sql im SQL Editor ausführen." : error.message); return; }
    const taker = members.find((m) => m.id === memberId);
    if (taker) notify("putzplan", `🔁 ${taker.id === myId ? "übernimmt" : `${taker.display_name} übernimmt`} ${s.area.icon} ${s.area.name} für ${planned?.display_name ?? "?"}`, { to: [planned?.id, taker.id].filter((x): x is string => !!x) });
    else notify("putzplan", `⏭️ ${s.area.icon} ${s.area.name} (${planned?.display_name ?? "?"}) verfällt diese Runde${reason.trim() ? `: ${reason.trim()}` : ""}`);
    reloadOverrides();
  }
  async function undoOverride(s: AreaStatus) {
    await supabase.from("chore_overrides").delete().eq("area_id", s.area.id).eq("period", period);
    reloadOverrides();
  }

  return (
    <>
      <PageTitle sub={`Putzwoche ${formatDate(range.from)} – ${formatDate(range.due)} · frei bis ${formatDate(range.end)}`}>Putzplan</PageTitle>

      <div className={`mb-5 rounded-2xl px-4 py-3 text-sm ${
        phase === "putzwoche" ? "bg-accent/10 text-accent"
        : overdueCount ? "bg-red-500/15 text-red-700 dark:text-red-300" : "bg-emerald-500/15 text-emerald-800 dark:text-emerald-200"}`}>
        {notYet
          ? <>🗓️ <b>Der Putzplan startet am {dayLong(start)}</b> So ist die erste Putzwoche verteilt – vorher abhaken zählt schon mit.</>
          : phase === "putzwoche"
          ? <>🧽 <b>Putzwoche!</b> Alles bis <b>{dayLong(range.due)}</b> erledigen. Danach habt ihr eine Woche frei.</>
          : overdueCount
            ? <>⚠️ <b>Freie Woche, aber {overdueCount === 1 ? "ein Bereich ist" : `${overdueCount} Bereiche sind`} noch nicht fertig.</b> Bitte nachholen! Ab {dayLong(periodRange(start, period + 1).from)} gibt es neue Aufgaben.</>
            : <>😎 <b>Freie Woche!</b> Alles erledigt. Neue Aufgaben ab {dayLong(periodRange(start, period + 1).from)}.</>}
      </div>

      <div className="space-y-4">
        {current.map((s) => (
          <AreaCard key={s.area.id} s={s} period={period} overdue={isOverdue(s, start, period)} free={phase !== "putzwoche"} mine={s.assignee?.id === myId}
            praises={praises} onToggle={(t) => toggle(s, t)} onPraise={reloadPraises} onTasksChanged={reloadTasks}
            canChange={!isGuest} onOverride={(m, r) => setOverride(s, m, r)} onUndo={() => undoOverride(s)} />
        ))}
      </div>

      {previous.length > 0 && period > 0 && (
        <>
          <SectionTitle>Letzte Runde</SectionTitle>
          <Card className="divide-y divide-line p-0">
            {previous.map((s) => (
              <div key={s.area.id} className="flex flex-wrap items-center gap-x-3 gap-y-2 px-4 py-3">
                <span className="text-lg">{s.area.icon}</span>
                <span className="font-medium">{s.area.name}</span>
                <Avatar member={s.assignee} size={22} />
                <span className="text-sm text-muted">{s.assignee?.display_name}</span>
                {s.original && <span className="text-xs text-muted">(für {s.original.display_name})</span>}
                <span className={`ml-auto text-sm font-medium ${s.skipped ? "text-muted" : s.done ? "text-emerald-600" : "text-red-600"}`}>
                  {s.skipped ? "⏭️ verfallen" : s.done ? "✓ erledigt" : `✗ nicht fertig (${s.doneCount}/${s.tasks.length})`}
                </span>
                {s.done && (
                  <div className="w-full">
                    <PraiseButton kind="putzen" refId={`${s.area.id}:${period - 1}`} praises={praises} onChange={reloadPraises}
                      to={s.helpers.length ? s.helpers : s.assignee ? [s.assignee.id] : []} />
                  </div>
                )}
              </div>
            ))}
          </Card>
        </>
      )}

      <SectionTitle>Nächste Runde ab {formatDate(periodRange(start, period + 1).from)}</SectionTitle>
      <Card className="flex flex-wrap gap-x-5 gap-y-2">
        {next.map((s) => (
          <span key={s.area.id} className="flex items-center gap-2 text-sm">
            <span>{s.area.icon}</span>{s.area.name}<span className="text-muted">→</span>
            <Avatar member={s.assignee} size={22} />{s.assignee?.display_name}
          </span>
        ))}
      </Card>

      {pastRounds.length > 0 && (
        <>
          <SectionTitle>Alle bisherigen Runden</SectionTitle>
          <MonthFolders items={pastRounds} dateOf={(r) => r.range.due} keyOf={(r) => String(r.period)}
            summary={(list) => { const all = list.flatMap((r) => r.statuses.filter((x) => !x.skipped)); return `${all.filter((x) => x.done).length}/${all.length} ✓`; }}
            render={(r) => (
              <div className="px-4 py-2.5">
                <p className="mb-1 text-xs font-semibold text-muted">Putzwoche {formatDate(r.range.from, { day: "numeric", month: "numeric" })} – {formatDate(r.range.due, { day: "numeric", month: "numeric" })}</p>
                <div className="space-y-1">
                  {r.statuses.map((x) => (
                    <div key={x.area.id}>
                    <div className="flex items-center gap-2 text-sm">
                      <span>{x.area.icon}</span>
                      <span className="w-24 truncate">{x.area.name}</span>
                      <Avatar member={x.assignee} size={18} />
                      <span className="min-w-0 flex-1 truncate text-muted">{x.assignee?.display_name}{x.original ? ` (für ${x.original.display_name})` : ""}</span>
                      <span className={`shrink-0 text-xs font-medium ${x.skipped ? "text-muted" : x.done ? "text-emerald-600" : "text-red-600"}`}>
                        {x.skipped ? "⏭️ verfallen" : x.done ? "✓ erledigt" : `✗ ${x.doneCount}/${x.tasks.length}`}
                      </span>
                    </div>
                    {/* Was wurde geputzt, was nicht? */}
                    {!x.skipped && x.tasks.length > 0 && (
                      <div className="mb-1.5 ml-7 mt-0.5 flex flex-wrap gap-1">
                        {x.tasks.map((t) => {
                          const c = x.checks.find((k) => k.task_id === t.id);
                          return (
                            <span key={t.id} className={`rounded-full px-2 py-0.5 text-[11px] ${c ? "bg-emerald-500/15 text-emerald-800 dark:text-emerald-300" : "bg-red-500/10 text-red-700 dark:text-red-300"}`}>
                              {c ? "✓" : "✗"} {t.title}{c && c.done_by && c.done_by !== x.assignee?.id ? ` (${member(c.done_by)?.display_name ?? "?"})` : ""}
                            </span>
                          );
                        })}
                      </div>
                    )}
                    </div>
                  ))}
                </div>
              </div>
            )} />
        </>
      )}

      <SectionTitle>Fleißige Bienchen</SectionTitle>
      <Card className="mb-3 flex flex-wrap gap-4">
        {[...members].sort((a, b) => beesOf(praises, b.id) - beesOf(praises, a.id)).map((m) => (
          <span key={m.id} className="flex items-center gap-2">
            <Avatar member={m} />
            <span className="font-medium">{m.display_name}</span>
            <span className="text-sm">🐝 {beesOf(praises, m.id)}</span>
          </span>
        ))}
      </Card>
      {!isGuest && <GiveBee onGiven={reloadPraises} />}
      {!isGuest && praises.length > 0 && (
        <>
          <p className="mb-2 mt-4 text-xs font-medium uppercase tracking-wide text-muted">Vergebene Bienchen</p>
          <BeeFeed praises={praises} areas={areas} onChange={reloadPraises} />
        </>
      )}
    </>
  );
}

function AreaCard({ s, period, overdue, free, mine, praises, onToggle, onPraise, onTasksChanged, canChange, onOverride, onUndo }: {
  s: AreaStatus; period: number; overdue: boolean; free: boolean; mine: boolean; praises: Praise[];
  onToggle: (t: ChoreTask) => void; onPraise: () => void; onTasksChanged: () => void;
  canChange: boolean; onOverride: (memberId: string | null, reason: string) => void; onUndo: () => void;
}) {
  const { household, member, members, myId } = useWG();
  const [editing, setEditing] = useState(false);
  const [cant, setCant] = useState(false);
  const [reason, setReason] = useState("");
  const others = members.filter((m) => m.id !== s.assignee?.id).sort((a, b) => (a.id === myId ? -1 : b.id === myId ? 1 : 0));
  const o = s.override;
  const [newTask, setNewTask] = useState("");
  const pct = s.tasks.length ? Math.round((s.doneCount / s.tasks.length) * 100) : 0;

  async function addTask(e: React.FormEvent) {
    e.preventDefault();
    if (!newTask.trim()) return;
    const sort = Math.max(0, ...s.tasks.map((t) => t.sort)) + 1;
    await supabase.from("chore_tasks").insert({ household_id: household.id, area_id: s.area.id, title: newTask.trim(), sort });
    setNewTask("");
    onTasksChanged();
  }
  async function removeTask(t: ChoreTask) {
    if (!confirm(`„${t.title}“ aus der Liste löschen?`)) return;
    await supabase.from("chore_tasks").delete().eq("id", t.id);
    onTasksChanged();
  }

  return (
    <Card className={`p-0 ${s.skipped ? "opacity-70" : ""} ${overdue ? "border-2 border-red-500 bg-red-500/10 shadow-[0_0_0_4px_rgba(239,68,68,.12)]" : mine && !s.done ? "ring-2 ring-accent/40" : ""} ${s.done ? "border-emerald-500/50 bg-emerald-500/10" : ""}`}>
      {overdue && (
        <div className="flex items-center gap-2 rounded-t-2xl bg-red-500 px-4 py-2 text-sm font-semibold text-white">
          <span className="animate-pulse">⚠️</span>
          Überfällig! {mine ? "Bitte diese Woche nachholen" : `${s.assignee?.display_name} muss nachholen`}
        </div>
      )}
      {o && (
        <div className="flex items-center gap-2 rounded-t-2xl bg-line/50 px-4 py-2 text-sm">
          <span className="min-w-0 flex-1">
            {o.kind === "verfallen"
              ? <>⏭️ <b>Verfällt diese Runde</b>{o.reason ? ` – ${o.reason}` : ""}</>
              : <>🔁 <b>{s.assignee?.id === myId ? "Du übernimmst" : `${s.assignee?.display_name} übernimmt`}</b>{s.original ? ` für ${s.original.id === myId ? "dich" : s.original.display_name}` : ""}{o.reason ? ` – ${o.reason}` : ""}</>}
          </span>
          {canChange && <button onClick={onUndo} className="shrink-0 text-xs text-muted underline hover:text-fg">Rückgängig</button>}
        </div>
      )}
      <div className="flex items-center gap-3 p-4 pb-3">
        <span className="text-3xl">{s.area.icon}</span>
        <div className="min-w-0 flex-1">
          <p className="text-lg font-semibold">{s.area.name}</p>
          <p className="flex items-center gap-1.5 text-sm text-muted">
            <Avatar member={s.assignee} size={18} />
            {mine ? <b className="text-fg">Du bist dran</b> : s.assignee?.display_name}
          </p>
        </div>
        <span className={`rounded-full px-2.5 py-1 text-xs font-semibold ${
          s.done ? "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300"
          : overdue ? "bg-red-500/15 text-red-700 dark:text-red-300" : "bg-line/60 text-muted"}`}>
          {s.skipped ? "⏭️ Verfällt" : s.done ? (free ? "✓ Erledigt · frei 😎" : "✓ Erledigt") : overdue ? `Überfällig ${s.doneCount}/${s.tasks.length}` : `${s.doneCount}/${s.tasks.length}`}
        </span>
      </div>

      <div className="mx-4 h-1.5 overflow-hidden rounded-full bg-line/60">
        <div className={`h-full rounded-full transition-all ${s.done ? "bg-emerald-500" : overdue ? "bg-red-500" : "bg-accent"}`} style={{ width: `${pct}%` }} />
      </div>

      <ul className="mt-2">
        {s.tasks.map((t) => {
          const c = s.checks.find((x) => x.task_id === t.id);
          const by = c && c.done_by !== s.assignee?.id ? member(c.done_by)?.display_name : null;
          return (
            <li key={t.id} className="flex items-center gap-3 px-4 py-2">
              <Check checked={!!c} onChange={() => onToggle(t)} color="#10b981" />
              <button onClick={() => onToggle(t)} className={`flex-1 text-left ${c ? "text-muted line-through" : ""}`}>{t.title}</button>
              {by && <span className="text-xs text-muted">✓ {by}</span>}
              {editing && <DeleteButton onClick={() => removeTask(t)} />}
            </li>
          );
        })}
      </ul>

      {editing && (
        <form onSubmit={addTask} className="flex gap-2 px-4 pb-2">
          <input className={`${inputCls} py-2 text-sm`} placeholder="Neue Teilaufgabe" value={newTask} onChange={(e) => setNewTask(e.target.value)} />
          <button className="rounded-xl bg-accent px-3 text-white">+</button>
        </form>
      )}

      <div className="flex flex-wrap items-center gap-2 border-t border-line px-4 py-2.5">
        {s.done && (
          <>
            <PraiseButton kind="putzen" refId={`${s.area.id}:${period}`} praises={praises} onChange={onPraise}
              to={s.helpers.length ? s.helpers : s.assignee ? [s.assignee.id] : []} />
            {s.assignee && <Bees count={beesOf(praises, s.assignee.id)} />}
          </>
        )}
        {canChange && !s.done && !o && (
          <button onClick={() => setCant(!cant)} className="rounded-full border border-line px-3 py-1 text-xs font-medium hover:bg-line/40">
            🤝 {mine ? "Kann nicht?" : "Übernehmen / verfallen"}
          </button>
        )}
        <button onClick={() => setEditing(!editing)} className="ml-auto text-xs text-muted hover:text-fg">
          {editing ? "Fertig" : "Liste bearbeiten"}
        </button>
      </div>
      {cant && !o && (
        <div className="space-y-3 border-t border-line px-4 py-3 text-sm">
          <input className={`${inputCls} py-2 text-sm`} value={reason} onChange={(e) => setReason(e.target.value)} maxLength={120}
            placeholder="Grund (optional), z. B. „bin im Urlaub“" />
          <div>
            <p className="mb-1.5 text-xs font-medium text-muted">Wer übernimmt {s.assignee ? `für ${s.assignee.id === myId ? "dich" : s.assignee.display_name}` : ""}?</p>
            <div className="flex flex-wrap gap-2">
              {others.map((m) => (
                <button key={m.id} onClick={() => { onOverride(m.id, reason); setCant(false); setReason(""); }}
                  className="flex items-center gap-1.5 rounded-full border border-line py-1 pl-1 pr-3 font-medium transition hover:border-accent active:scale-95">
                  <Avatar member={m} size={22} />{m.id === myId ? "🙋 Ich übernehme" : `${m.display_name} übernimmt`}
                </button>
              ))}
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs text-muted">oder</span>
            <button onClick={() => { if (confirm(`${s.area.name} diese Runde verfallen lassen? Dann muss es niemand nachholen.`)) { onOverride(null, reason); setCant(false); setReason(""); } }}
              className="rounded-full border border-line px-3 py-1 font-medium transition hover:border-red-400 active:scale-95">⏭️ Dienst verfällt diese Runde</button>
            <button onClick={() => setCant(false)} className="ml-auto text-xs text-muted underline">Abbrechen</button>
          </div>
        </div>
      )}
    </Card>
  );
}

