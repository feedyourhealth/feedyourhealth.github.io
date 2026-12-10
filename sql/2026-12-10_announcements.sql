-- 📣 Ανακοινώσεις / ευχές στο link του πελάτη (plan.html, 2026-12-10).
-- Run once in the Supabase SQL editor for this project. Safe to re-run.
--
-- Ο διαιτολόγος γράφει μια ανακοίνωση (π.χ. «Καλά Χριστούγεννα») από το 💬 Μηνύματα → 📣 Ανακοινώσεις.
-- Η εφαρμογή υπολογίζει από πριν ΣΕ ΠΟΙΟΥΣ πάει, και για τον καθένα: όνομα (κλητική), γλώσσα,
-- από–έως (πότε φαίνεται η κάρτα) και πότε φεύγει το push. Έτσι οι ρωσόφωνοι μπορούν να πάρουν τη
-- χριστουγεννιάτικη ευχή στις 7/1 χωρίς ειδική λογική εδώ.
--
--   targets = {"<token>": {"n":"Μαρία","l":"el","from":"2026-12-24","to":"2026-12-27","push":"2026-12-25T10:00"}}
--   texts   = {"el":{"t":"Καλά Χριστούγεννα, {name}!","b":"…"},"en":{…},"ru":{…},"tr":{…}}
--
-- Το link διαβάζει ΜΟΝΟ τη δική του γραμμή μέσω get_announcements (SECURITY DEFINER) — δεν βλέπει
-- ποτέ τα ονόματα των υπόλοιπων πελατών. Το scripts/push_notify.py στέλνει τα push (service key).

create table if not exists announcements (
  id            uuid primary key default gen_random_uuid(),
  dietitian_id  uuid not null default auth.uid() references auth.users(id) on delete cascade,
  kind          text not null default 'custom',     -- xmas / newyear / easter / custom / personal
  icon          text,
  texts         jsonb not null,
  signature     jsonb not null default '{}'::jsonb,  -- {"el":"Στέφανος Πίσινος","en":"Stephanos Pissinos",…}
  targets       jsonb not null default '{}'::jsonb,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);
create index if not exists announcements_dietitian_idx on announcements(dietitian_id, created_at desc);
create index if not exists announcements_targets_idx on announcements using gin (targets);

-- Ποιος την είδε (από το link — όχι από τη συσκευή γονιού) και πότε έφυγε το push.
create table if not exists announcement_views (
  ann_id     uuid not null references announcements(id) on delete cascade,
  token      text not null,
  seen_at    timestamptz,
  pushed_at  timestamptz,
  primary key (ann_id, token)
);

alter table announcements      enable row level security;
alter table announcement_views enable row level security;
revoke all on table announcements      from anon;
revoke all on table announcement_views from anon;
grant select, insert, update, delete on table announcements to authenticated;
grant select on table announcement_views to authenticated;

drop policy if exists "dietitian manages own announcements" on announcements;
create policy "dietitian manages own announcements" on announcements for all to authenticated
  using (dietitian_id = auth.uid()) with check (dietitian_id = auth.uid());

drop policy if exists "dietitian reads own announcement views" on announcement_views;
create policy "dietitian reads own announcement views" on announcement_views for select to authenticated
  using (exists (select 1 from announcements a where a.id = announcement_views.ann_id and a.dietitian_id = auth.uid()));

-- RPC 1 — το link ζητά ό,τι ισχύει σήμερα για το token του (p_today = η τοπική μέρα του κινητού).
create or replace function get_announcements(p_token text, p_today date)
returns jsonb
language sql
security definer
set search_path = public
as $$
  select coalesce(jsonb_agg(jsonb_build_object(
           'id', a.id, 'kind', a.kind, 'icon', a.icon,
           'name', a.targets->p_token->>'n',
           'lang', a.targets->p_token->>'l',
           'texts', a.texts, 'sig', a.signature,
           'to', a.targets->p_token->>'to'
         ) order by a.created_at desc), '[]'::jsonb)
    from announcements a
   where a.targets ? p_token
     and abs(p_today - current_date) <= 1
     and (a.targets->p_token->>'from')::date <= p_today
     and (a.targets->p_token->>'to')::date   >= p_today
     and exists (select 1 from shared_plans sp where sp.token = p_token and sp.dietitian_id = a.dietitian_id
                   and (sp.expires_at is null or sp.expires_at > now()));
$$;

-- RPC 2 — «την είδε» (μία φορά· οι επόμενες κλήσεις δεν αλλάζουν την ώρα).
create or replace function announcement_seen(p_token text, p_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
begin
  if not exists (select 1 from announcements where id = p_id and targets ? p_token) then
    return jsonb_build_object('ok', false, 'reason', 'not_found');
  end if;
  insert into announcement_views (ann_id, token, seen_at) values (p_id, p_token, now())
  on conflict (ann_id, token) do update set seen_at = coalesce(announcement_views.seen_at, now());
  return jsonb_build_object('ok', true);
end;
$$;

grant execute on function get_announcements(text, date)  to anon;
grant execute on function announcement_seen(text, uuid)   to anon;

notify pgrst, 'reload schema';
