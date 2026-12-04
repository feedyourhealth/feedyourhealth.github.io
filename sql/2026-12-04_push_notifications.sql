-- 🔔 Ειδοποιήσεις στο κινητό από το link του πελάτη (plan.html, 2026-12-04).
-- Run once in the Supabase SQL editor for this project. Safe to re-run.
--
-- Ο πελάτης πατά «Ναι, ενεργοποίηση» στο link → ο browser δίνει ένα «push subscription»
-- (endpoint + κλειδιά) → αποθηκεύεται εδώ μαζί με τις ρυθμίσεις του (ποια είδη θέλει, ώρες ησυχίας).
-- Το scripts/push_notify.py (GitHub Actions, κάθε 15′) διαβάζει τις καταγραφές του (meal/supp/water/
-- workout log) και αποφασίζει τι θα του στείλει. Τίποτα δεν περνά από WhatsApp.
--
-- Μία γραμμή ανά συσκευή (endpoint). Αν ο πελάτης πάρει νέο link (νέο token), η ίδια συσκευή
-- ξανασώζεται με το νέο token στο επόμενο άνοιγμα — η γραμμή «μετακομίζει», δεν διπλασιάζεται.
--
-- anon δεν αγγίζει ποτέ τους πίνακες, μόνο μέσω των SECURITY DEFINER RPC (ίδιο μοτίβο με το
-- client_workout_log). Το script διαβάζει/γράφει με το service key.

create table if not exists push_subs (
  endpoint      text primary key,
  token         text not null,
  p256dh        text not null,
  auth          text not null,
  prefs         jsonb not null default '{}'::jsonb,   -- {"supps":false,...} = κλειστό· ό,τι λείπει = προεπιλογή
  tz            text,                                 -- π.χ. Asia/Nicosia (από τον browser)
  ua            text,
  sent          jsonb not null default '{}'::jsonb,   -- {"<είδος>":"YYYY-MM-DD"} τελευταία αποστολή (τοπική ημέρα)
  ignored       integer not null default 0,           -- υπενθυμίσεις στη σειρά χωρίς καμία αντίδραση
  paused_at     timestamptz,                          -- 3 αγνοημένες → παύση μέχρι να ξανασημειώσει κάτι
  last_reminder_at timestamptz,
  opened_at     timestamptz,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);
create index if not exists push_subs_token_idx on push_subs(token);

-- Ημερολόγιο αποστολών — για να φαίνεται αργότερα τι δουλεύει (άνοιξε μετά από ειδοποίηση;).
create table if not exists push_log (
  id         bigserial primary key,
  endpoint   text,
  token      text not null,
  kind       text not null,
  sent_at    timestamptz not null default now(),
  opened_at  timestamptz
);
create index if not exists push_log_token_idx on push_log(token, sent_at desc);

alter table push_subs enable row level security;
alter table push_log  enable row level security;
revoke all on table push_subs from anon;
revoke all on table push_log  from anon;
grant select on table push_subs to authenticated;
grant select on table push_log  to authenticated;

drop policy if exists "dietitian reads own clients push subs" on push_subs;
create policy "dietitian reads own clients push subs" on push_subs for select to authenticated
  using (exists (select 1 from shared_plans sp where sp.token = push_subs.token and sp.dietitian_id = auth.uid()));
drop policy if exists "dietitian reads own clients push log" on push_log;
create policy "dietitian reads own clients push log" on push_log for select to authenticated
  using (exists (select 1 from shared_plans sp where sp.token = push_log.token and sp.dietitian_id = auth.uid()));

-- RPC 1 — «Ναι, ενεργοποίηση» και σε κάθε άνοιγμα του link (ανανεώνει token/κλειδιά/ζώνη ώρας).
-- p_prefs null = κράτα τις ρυθμίσεις που υπάρχουν ήδη.
create or replace function save_push_sub(p_token text, p_endpoint text, p_p256dh text, p_auth text,
                                         p_prefs jsonb, p_tz text, p_ua text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare r push_subs;
begin
  if p_endpoint is null or p_endpoint !~ '^https://' or length(p_endpoint) > 1000
     or coalesce(p_p256dh,'') = '' or coalesce(p_auth,'') = '' then
    return jsonb_build_object('ok', false, 'reason', 'bad_payload');
  end if;
  if p_prefs is not null and jsonb_typeof(p_prefs) <> 'object' then
    return jsonb_build_object('ok', false, 'reason', 'bad_payload');
  end if;
  if not exists (select 1 from shared_plans where token = p_token and (expires_at is null or expires_at > now())) then
    return jsonb_build_object('ok', false, 'reason', 'not_found');
  end if;

  insert into push_subs (endpoint, token, p256dh, auth, prefs, tz, ua)
  values (p_endpoint, p_token, p_p256dh, p_auth, coalesce(p_prefs, '{}'::jsonb), left(p_tz, 60), left(p_ua, 300))
  on conflict (endpoint) do update set
    token = excluded.token, p256dh = excluded.p256dh, auth = excluded.auth,
    prefs = coalesce(p_prefs, push_subs.prefs),
    tz = coalesce(excluded.tz, push_subs.tz), ua = coalesce(excluded.ua, push_subs.ua),
    updated_at = now()
  returning * into r;

  return jsonb_build_object('ok', true, 'prefs', r.prefs, 'paused', r.paused_at is not null);
end;
$$;

-- RPC 2 — οθόνη ρυθμίσεων: διαβάζει τι ισχύει (μόνο για τη συσκευή που ξέρει το endpoint της).
create or replace function get_push_sub(p_token text, p_endpoint text)
returns jsonb
language sql
security definer
set search_path = public
as $$
  select coalesce(
    (select jsonb_build_object('ok', true, 'prefs', prefs, 'paused', paused_at is not null)
       from push_subs where endpoint = p_endpoint and token = p_token),
    jsonb_build_object('ok', false, 'reason', 'not_found'));
$$;

-- RPC 3 — αλλαγή ρυθμίσεων (διακόπτες, ώρες ησυχίας). Ένα άνοιγμα ξανά = τέλος η παύση.
create or replace function update_push_prefs(p_token text, p_endpoint text, p_prefs jsonb)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
begin
  if p_prefs is null or jsonb_typeof(p_prefs) <> 'object' then
    return jsonb_build_object('ok', false, 'reason', 'bad_payload');
  end if;
  update push_subs set prefs = p_prefs, paused_at = null, ignored = 0, updated_at = now()
   where endpoint = p_endpoint and token = p_token;
  if not found then return jsonb_build_object('ok', false, 'reason', 'not_found'); end if;
  return jsonb_build_object('ok', true);
end;
$$;

-- RPC 4 — «Απενεργοποίηση όλων».
create or replace function delete_push_sub(p_token text, p_endpoint text)
returns jsonb
language sql
security definer
set search_path = public
as $$
  with d as (delete from push_subs where endpoint = p_endpoint and token = p_token returning 1)
  select jsonb_build_object('ok', exists(select 1 from d));
$$;

-- RPC 5 — ο πελάτης άνοιξε το link πατώντας ειδοποίηση (&src=push&pl=<id>).
create or replace function push_opened(p_token text, p_endpoint text, p_log_id bigint)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
begin
  update push_subs set opened_at = now(), ignored = 0, paused_at = null
   where token = p_token and (p_endpoint is null or endpoint = p_endpoint);
  if p_log_id is not null then
    update push_log set opened_at = coalesce(opened_at, now()) where id = p_log_id and token = p_token;
  end if;
  return jsonb_build_object('ok', true);
end;
$$;

grant execute on function save_push_sub(text, text, text, text, jsonb, text, text) to anon;
grant execute on function get_push_sub(text, text)                              to anon;
grant execute on function update_push_prefs(text, text, jsonb)                  to anon;
grant execute on function delete_push_sub(text, text)                           to anon;
grant execute on function push_opened(text, text, bigint)                       to anon;

notify pgrst, 'reload schema';
