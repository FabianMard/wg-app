-- WG-App: Liste „Plenum“ (Themen fürs WG-Plenum, nur für Mitbewohner) · Watchlist merkt sich, wann etwas geschaut wurde
-- Im Supabase-Dashboard unter "SQL Editor" ausführen. Bestehende Daten bleiben erhalten. Kann mehrfach ausgeführt werden.

create table if not exists public.plenum_topics (
  id           uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households on delete cascade,
  title        text not null check (char_length(trim(title)) between 1 and 200),
  note         text check (note is null or char_length(note) <= 500),
  created_by   uuid default public.my_member_id() references public.members on delete set null,
  created_at   timestamptz not null default now(),
  done         boolean not null default false,
  done_at      timestamptz,
  done_by      uuid references public.members on delete set null
);
create index if not exists plenum_topics_household on public.plenum_topics (household_id, created_at);
alter table public.plenum_topics enable row level security;
drop policy if exists "Plenum nur Mitbewohner" on public.plenum_topics;
create policy "Plenum nur Mitbewohner" on public.plenum_topics for all
  using (is_resident(household_id)) with check (is_resident(household_id));

-- Watchlist: Datum „geschaut“ (für die Monatsordner); ältere Einträge bekommen ihr Eintragsdatum
alter table public.watchlist add column if not exists watched_at timestamptz;
update public.watchlist set watched_at = created_at where watched and watched_at is null;

do $$
begin
  if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'plenum_topics') then
    alter publication supabase_realtime add table public.plenum_topics;
  end if;
end $$;
