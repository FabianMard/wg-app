"use client";

import { NewDot, useMarkSeen, useNews } from "@/lib/news";
import { useMemo, useState } from "react";
import { supabase } from "@/lib/supabase";
import { notify } from "@/lib/push";
import { useRows, useWG } from "@/lib/wg";
import type { Expense } from "@/lib/types";
import { computeBalances, suggestTransfers, type Transfer } from "@/lib/balances";
import { euro, formatDate, todayISO } from "@/lib/dates";
import { Avatar, btnCls, btnGhostCls, Card, DeleteButton, Empty, inputCls, PageTitle, SectionTitle } from "@/components/ui";
import { CostRequests, useOpenRequestCount } from "@/components/CostRequests";
import { MonthFolders } from "@/components/MonthFolders";

type Tab = "kosten" | "einreichen";

/** Kosten mit Reiter „Kosten einreichen“ (?tab=einreichen) */
export default function Kosten() {
  const [tab, setTab] = useState<Tab>(() =>
    typeof window !== "undefined" && new URLSearchParams(window.location.search).get("tab") === "einreichen" ? "einreichen" : "kosten");
  const openCount = useOpenRequestCount();
  const { has } = useNews();
  useMarkSeen(tab === "einreichen" ? "kosten.einreichen" : "kosten");
  const go = (t: Tab) => { setTab(t); window.history.replaceState(null, "", t === "kosten" ? location.pathname : "?tab=einreichen"); };
  return (
    <>
      <PageTitle sub={tab === "einreichen" ? "Größere Ausgaben für die WG einreichen – der Vorsitz des Haushaltsausschusses gibt frei und zahlt direkt aus. Getrennt von „Kosten teilen“." : "Ausgaben eintragen und am Ende mit möglichst wenigen Überweisungen ausgleichen."}>
        {tab === "einreichen" ? "Kosten einreichen" : "Kosten teilen"}
      </PageTitle>
      <div className="mb-4 grid grid-cols-2 gap-1 rounded-xl bg-line/50 p-1 text-sm font-semibold">
        <button onClick={() => go("kosten")} className={`relative rounded-lg py-2 transition ${tab === "kosten" ? "bg-card shadow-sm" : "text-muted"}`}>
          💶 Kosten{tab !== "kosten" && has("kosten") && <NewDot className="absolute right-1.5 top-1.5" />}
        </button>
        <button onClick={() => go("einreichen")} className={`relative rounded-lg py-2 transition ${tab === "einreichen" ? "bg-card shadow-sm" : "text-muted"}`}>
          📝 Kosten einreichen
          {openCount > 0 && <span className="ml-1.5 rounded-full bg-red-500 px-1.5 py-0.5 text-[11px] font-bold text-white">{openCount}</span>}
          {openCount === 0 && tab !== "einreichen" && has("kosten.einreichen") && <NewDot className="absolute right-1.5 top-1.5" />}
        </button>
      </div>
      {tab === "einreichen" ? <CostRequests /> : <CostsView />}
    </>
  );
}

function CostsView() {
  const { household, members, member, myId } = useWG();
  const { rows: expenses, loaded, reload } = useRows<Expense>("expenses", "created_at", false);
  const [title, setTitle] = useState("");
  const [amount, setAmount] = useState("");
  const [paidBy, setPaidBy] = useState(myId);
  const [parts, setParts] = useState<string[] | null>(null); // null = alle
  const participants = parts ?? members.map((m) => m.id);

  const balances = useMemo(() => computeBalances(expenses, members.map((m) => m.id)), [expenses, members]);
  const transfers = useMemo(() => suggestTransfers(balances), [balances]);

  function togglePart(id: string) {
    setParts(participants.includes(id) ? participants.filter((p) => p !== id) : [...participants, id]);
  }

  async function add(e: React.FormEvent) {
    e.preventDefault();
    const value = Number(amount.replace(",", "."));
    if (!title.trim() || !(value > 0) || participants.length === 0) return;
    const { error } = await supabase.from("expenses").insert({
      household_id: household.id, title: title.trim(), amount: value, paid_by: paidBy, participants, spent_on: todayISO(),
    });
    if (!error) notify("kosten", `${title.trim()} – ${euro(value)}`);
    setTitle(""); setAmount(""); setParts(null);
    reload();
  }

  async function settle(t: Transfer) {
    const from = member(t.from)?.display_name, to = member(t.to)?.display_name;
    if (!confirm(`Hat ${from} ${euro(t.cents / 100)} an ${to} überwiesen?`)) return;
    const { error } = await supabase.from("expenses").insert({
      household_id: household.id, title: "Ausgleich", amount: t.cents / 100, paid_by: t.from, participants: [t.to], is_settlement: true,
    });
    if (!error) notify("kosten", `Ausgleich: ${from} → ${to} ${euro(t.cents / 100)}`);
    reload();
  }

  async function remove(x: Expense) {
    if (!confirm(`„${x.title}“ löschen?`)) return;
    await supabase.from("expenses").delete().eq("id", x.id);
    reload();
  }

  return (
    <>

      <Card className="mb-5">
        <form onSubmit={add} className="space-y-3">
          <div className="grid grid-cols-[1fr_7rem] gap-2">
            <input className={inputCls} placeholder="Wofür? z. B. Wocheneinkauf" value={title} onChange={(e) => setTitle(e.target.value)} />
            <input className={`${inputCls} text-right tabular-nums`} placeholder="0,00 €" inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} />
          </div>
          <div className="flex flex-wrap items-center gap-2 text-sm">
            <span className="text-muted">Bezahlt von</span>
            <select className={`${inputCls} w-auto py-1.5`} value={paidBy} onChange={(e) => setPaidBy(e.target.value)}>
              {members.map((m) => <option key={m.id} value={m.id}>{m.display_name}</option>)}
            </select>
            <span className="text-muted">für</span>
            {members.map((m) => {
              const on = participants.includes(m.id);
              return (
                <button type="button" key={m.id} onClick={() => togglePart(m.id)}
                  className="rounded-full border px-3 py-1 font-medium transition"
                  style={on ? { background: m.color, borderColor: m.color, color: "white" } : { borderColor: "var(--line)", color: "var(--muted)" }}>
                  {m.display_name}
                </button>
              );
            })}
          </div>
          <button className={`${btnCls} w-full sm:w-auto`}>Ausgabe eintragen</button>
        </form>
      </Card>

      <SectionTitle>Salden</SectionTitle>
      <Card className="divide-y divide-line p-0">
        {members.map((m) => {
          const b = balances[m.id] ?? 0;
          return (
            <div key={m.id} className="flex items-center gap-3 px-4 py-3">
              <Avatar member={m} />
              <span className="flex-1">{m.display_name}{m.id === myId && <span className="text-muted"> (du)</span>}</span>
              <span className={`font-semibold tabular-nums ${b > 0 ? "text-emerald-600" : b < 0 ? "text-red-600" : "text-muted"}`}>
                {b > 0 && "+"}{euro(b / 100)}
              </span>
            </div>
          );
        })}
      </Card>

      {transfers.length > 0 && (
        <>
          <SectionTitle>So gleicht ihr aus</SectionTitle>
          <div className="space-y-2">
            {transfers.map((t) => (
              <Card key={t.from + t.to} className="flex items-center gap-2">
                <Avatar member={member(t.from)} />
                <span className="text-sm"><b>{member(t.from)?.display_name}</b> → <b>{member(t.to)?.display_name}</b></span>
                <span className="ml-auto font-semibold tabular-nums">{euro(t.cents / 100)}</span>
                <button onClick={() => settle(t)} className={btnGhostCls}>Bezahlt</button>
              </Card>
            ))}
          </div>
        </>
      )}

      <SectionTitle>Verlauf</SectionTitle>
      {loaded && expenses.length === 0 && <Empty>Noch keine Ausgaben.</Empty>}
      <MonthFolders items={expenses} dateOf={(x) => x.spent_on} keyOf={(x) => x.id} card={false} openNewest
        summary={(list) => euro(list.filter((x) => !x.is_settlement).reduce((sum, x) => sum + Number(x.amount), 0))}
        render={(x) => <ExpenseRow x={x} onRemove={() => remove(x)} />} />
    </>
  );
}

/** Eintrag im Verlauf: antippen klappt ihn auf (ganzer Text, alle Beteiligten, Anteil pro Person) */
function ExpenseRow({ x, onRemove }: { x: Expense; onRemove: () => void }) {
  const { member, members } = useWG();
  const [open, setOpen] = useState(false);
  const who = x.participants.length === members.length && !x.is_settlement ? "alle" : x.participants.map((p) => member(p)?.display_name ?? "?").join(", ");
  const share = x.participants.length ? Number(x.amount) / x.participants.length : 0;
  return (
    <Card className={`cursor-pointer transition ${open ? "ring-2 ring-accent/30" : "hover:bg-line/20"}`}>
      <div role="button" tabIndex={0} aria-expanded={open} onClick={() => setOpen(!open)}
        onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); setOpen(!open); } }}
        className="flex items-center gap-3 outline-none">
        <Avatar member={member(x.paid_by)} />
        <div className="min-w-0 flex-1">
          <p className={`font-medium ${open ? "whitespace-pre-wrap break-words" : "truncate"}`}>{x.is_settlement ? "💸 " : ""}{x.title}</p>
          <p className={`text-sm text-muted ${open ? "break-words" : "truncate"}`}>
            {formatDate(x.spent_on)} · {member(x.paid_by)?.display_name} {x.is_settlement ? "an" : "für"} {who}
          </p>
        </div>
        <span className="self-start pt-0.5 font-semibold tabular-nums">{euro(Number(x.amount))}</span>
        <span className="self-start pt-0.5 text-xs text-muted" aria-hidden>{open ? "▲" : "▼"}</span>
      </div>
      {open && (
        <div className="mt-3 space-y-1 border-t border-line pt-3 text-sm">
          {!x.is_settlement && x.participants.length > 0 && (
            <p>Pro Person: <b className="tabular-nums">{euro(share)}</b> <span className="text-muted">({x.participants.length} {x.participants.length === 1 ? "Person" : "Personen"})</span></p>
          )}
          <p className="text-muted">Bezahlt von <b className="text-fg">{member(x.paid_by)?.display_name ?? "?"}</b>{x.is_settlement ? " an " : " für "}{x.participants.map((p) => member(p)?.display_name ?? "?").join(", ")}</p>
          {x.created_at && <p className="text-xs text-muted">Eingetragen am {formatDate(x.created_at.slice(0, 10))}{x.created_by && member(x.created_by) ? ` von ${member(x.created_by)!.display_name}` : ""}</p>}
          <div className="flex justify-end pt-1">
            <span onClick={(e) => e.stopPropagation()}><DeleteButton onClick={onRemove} /></span>
          </div>
        </div>
      )}
    </Card>
  );
}
