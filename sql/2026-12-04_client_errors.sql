-- ⚠️ Καταγραφή σφαλμάτων από τα links των πελατών + την εφαρμογή (2026-12-04).
-- Run once in the Supabase SQL editor for this project. Safe to re-run.
--
-- Κάθε σελίδα (plan / stoxoi / imerologio / kouzina / gymnastis / metriseis / intake / syntonismos +
-- Dietologist.html) φορτώνει το js/error-reporter.js. Όταν κάτι «σκάσει» (JS σφάλμα, promise που απέτυχε),
-- στέλνει ΜΙΑ γραμμή εδώ μέσω του log_client_error. Ο διαιτολόγος τις βλέπει στο 🔔 → «⚠️ Τεχνικά προβλήματα».
--
-- Ασφάλεια (ίδιο μοτίβο με client_workout_log): anon δεν αγγίζει ποτέ τον πίνακα, μόνο μέσω του RPC.
--   • Το RPC βρίσκει σε ποιον διαιτολόγο ανήκει το token (shared_plans → client_intake). Άγνωστο token
--     χωρίς συνδεδεμένο χρήστη → απορρίπτεται (δεν γεμίζει ο πίνακας από τυχαίους).
--   • Από την εφαρμογή (συνδεδεμένος) → dietitian_id = auth.uid().
--   • Όριο: 30 γραμμές / token / ώρα και κόψιμο μεγεθών, ώστε ένα σφάλμα σε βρόχο να μη φουσκώσει τη βάση.
--   • Διαγράφονται μόνες τους μετά από 60 μέρες (στο ίδιο το RPC, χωρίς cron).
-- Χωρίς αυτό το SQL όλα δουλεύουν κανονικά — απλά οι αναφορές δεν αποθηκεύονται.

create table if not exists client_errors (
  id            bigint generated always as identity primary key,
  created_at    timestamptz not null default now(),
  dietitian_id  uuid references auth.users on delete cascade,
  token         text,
  page          text not null,
  kind          text not null default 'error',   -- error | promise | app
  message       text not null,
  source        text,                            -- αρχείο:γραμμή:στήλη
  stack         text,
  url           text,                            -- χωρίς query string (εκεί είναι το token)
  ua            text,
  build         text,
  extra         jsonb
);

create index if not exists client_errors_dietitian_created_idx on client_errors(dietitian_id, created_at desc);
create index if not exists client_errors_token_created_idx     on client_errors(token, created_at desc);

alter table client_errors enable row level security;
revoke all on table client_errors from anon;
grant select, delete on table client_errors to authenticated;

drop policy if exists "dietitian reads own client errors" on client_errors;
create policy "dietitian reads own client errors"
  on client_errors for select to authenticated
  using (dietitian_id = auth.uid());

drop policy if exists "dietitian deletes own client errors" on client_errors;
create policy "dietitian deletes own client errors"
  on client_errors for delete to authenticated
  using (dietitian_id = auth.uid());

create or replace function log_client_error(p_token text, p_page text, p_info jsonb)
returns json
language plpgsql
security definer
set search_path = public
as $$
declare
  v_owner uuid;
  v_tok   text := nullif(left(coalesce(p_token,''), 120), '');
  v_key   text;
begin
  if p_info is null or jsonb_typeof(p_info) <> 'object' then
    return json_build_object('ok', false, 'reason', 'bad_payload');
  end if;

  if v_tok is not null then
    select dietitian_id into v_owner from shared_plans where token = v_tok limit 1;
    if v_owner is null then
      begin
        execute 'select dietitian_id from client_intake where token = $1 limit 1' into v_owner using v_tok;
      exception when others then v_owner := null;   -- πίνακας/στήλη που δεν υπάρχει → αγνόησέ το
      end;
    end if;
  end if;
  if v_owner is null then v_owner := auth.uid(); end if;   -- η ίδια η εφαρμογή (συνδεδεμένος)
  if v_owner is null then
    return json_build_object('ok', false, 'reason', 'not_found');
  end if;

  -- όριο: 30 / ώρα ανά token (ή ανά διαιτολόγο για την εφαρμογή)
  v_key := coalesce(v_tok, 'app:' || v_owner::text);
  if (select count(*) from client_errors
        where coalesce(token, 'app:' || dietitian_id::text) = v_key
          and created_at > now() - interval '1 hour') >= 30 then
    return json_build_object('ok', false, 'reason', 'rate_limited');
  end if;

  insert into client_errors (dietitian_id, token, page, kind, message, source, stack, url, ua, build, extra)
  values (
    v_owner, v_tok,
    left(coalesce(nullif(p_page,''), '?'), 40),
    left(coalesce(p_info->>'kind', 'error'), 20),
    left(coalesce(nullif(p_info->>'message',''), '(χωρίς μήνυμα)'), 500),
    left(p_info->>'source', 300),
    left(p_info->>'stack', 2000),
    left(p_info->>'url', 300),
    left(p_info->>'ua', 300),
    left(p_info->>'build', 40),
    case when jsonb_typeof(p_info->'extra') = 'object' and length((p_info->'extra')::text) < 2000
         then p_info->'extra' else null end
  );

  -- καθάρισμα παλιών (φθηνό: index σε created_at ανά διαιτολόγο)
  delete from client_errors where dietitian_id = v_owner and created_at < now() - interval '60 days';

  return json_build_object('ok', true);
end;
$$;

grant execute on function log_client_error(text, text, jsonb) to anon, authenticated;

notify pgrst, 'reload schema';
