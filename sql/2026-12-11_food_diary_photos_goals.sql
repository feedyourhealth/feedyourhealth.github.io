-- 📒 Ημερολόγιο φαγητού: 📷 φωτογραφίες γευμάτων (σβήνονται μετά από 30 μέρες) + 🎯 στόχοι.
-- Run once in the Supabase SQL editor, AFTER sql/2026-10-19_food_diary.sql. Safe to re-run.
--
-- 📷 Photos
--   * Full-size JPEG (≈150–250 KB, resized on the phone) → PRIVATE Storage bucket 'food-diary-photos',
--     path '<food_diary.id>/<uuid>.jpg'. No public URLs.
--       - anon (the client link) may only INSERT into the folder of an ACTIVE diary. It can never
--         list or read the bucket (no SELECT policy for anon → nothing to enumerate).
--       - the dietitian (authenticated) may read objects of their own diaries (signed URL / download).
--   * One row per photo in food_diary_photo with a small thumbnail (data: URL, ≈480 px). The client
--     sees its own photos only through that thumbnail, via RPCs that need the diary token.
--   * entries[day].ph = {"<slot>": n} = how many photos the meal has (written by the RPCs below,
--     preserved by save_food_diary_day). After the 30-day cleanup the row is gone but ph stays, so both
--     pages can say «σβήστηκαν μετά από 30 μέρες».
--   * Cleanup: scripts/diary_photo_cleanup.py (nightly GitHub workflow, service key) calls
--     food_diary_photo_expired() and deletes the returned objects through the Storage API.
-- 🎯 Goals
--   * food_diary.goals    = [{id, icon, el, en, kind:'day'|'count'|'meal', target, tag_el, tag_en}] (max 3),
--     food_diary.goal_msg = a short message to the client. Both written by the dietitian, shown to the client.
--   * the client's ticks live in entries[day].g = {"<goal id>": 1 | n | ["breakfast","lunch"]}.

-- ─────────────────────────────────────────────────────────────────────────────
alter table food_diary add column if not exists goals       jsonb not null default '[]'::jsonb;
alter table food_diary add column if not exists goal_msg    text  not null default '';
alter table food_diary add column if not exists photo_count int   not null default 0;

create table if not exists food_diary_photo (
  id          uuid primary key default gen_random_uuid(),
  diary_id    uuid not null references food_diary(id) on delete cascade,
  day         date not null,
  slot        text not null check (slot in ('breakfast','snack1','lunch','snack2','dinner','extra')),
  path        text not null unique,
  thumb       text not null,
  created_at  timestamptz not null default now()
);
create index if not exists food_diary_photo_diary_day_idx on food_diary_photo(diary_id, day);
create index if not exists food_diary_photo_created_idx   on food_diary_photo(created_at);

alter table food_diary_photo enable row level security;
revoke all on table food_diary_photo from anon;
grant  select, delete on table food_diary_photo to authenticated;
drop policy if exists "dietitian reads own diary photos" on food_diary_photo;
create policy "dietitian reads own diary photos"
  on food_diary_photo for select to authenticated
  using (exists (select 1 from food_diary fd where fd.id = diary_id and fd.dietitian_id = auth.uid()));
drop policy if exists "dietitian deletes own diary photos" on food_diary_photo;
create policy "dietitian deletes own diary photos"
  on food_diary_photo for delete to authenticated
  using (exists (select 1 from food_diary fd where fd.id = diary_id and fd.dietitian_id = auth.uid()));

-- ─────────────────────────────────────────────────────────────────────────────
-- Storage bucket (private, 1.5 MB per file, JPEG/WebP only)
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('food-diary-photos', 'food-diary-photos', false, 1572864, array['image/jpeg','image/webp'])
on conflict (id) do update set public = false, file_size_limit = excluded.file_size_limit,
                               allowed_mime_types = excluded.allowed_mime_types;

-- Is <folder> the id of a diary that may receive photos right now?
create or replace function food_diary_photo_folder_ok(p_folder text)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from food_diary fd
     where fd.id::text = p_folder
       and fd.status = 'active'
       and food_diary_today() <= fd.start_date + fd.weeks * 7 - 1
  );
$$;
grant execute on function food_diary_photo_folder_ok(text) to anon, authenticated;

drop policy if exists "food diary photos: client uploads" on storage.objects;
create policy "food diary photos: client uploads"
  on storage.objects for insert to anon
  with check (bucket_id = 'food-diary-photos'
              and food_diary_photo_folder_ok((storage.foldername(name))[1]));

drop policy if exists "food diary photos: dietitian reads" on storage.objects;
create policy "food diary photos: dietitian reads"
  on storage.objects for select to authenticated
  using (bucket_id = 'food-diary-photos'
         and exists (select 1 from food_diary fd
                      where fd.id::text = (storage.foldername(name))[1]
                        and fd.dietitian_id = auth.uid()));

-- ─────────────────────────────────────────────────────────────────────────────
-- RPC 1 (replaced) — now also returns pid (the photo folder), goals and goal_msg.
create or replace function get_food_diary(p_token text)
returns json
language sql
security definer
set search_path = public
as $$
  select json_build_object(
    'status',      case when fd.status = 'active'
                         and food_diary_today() > fd.start_date + fd.weeks * 7 - 1
                        then 'ended' else fd.status end,
    'pid',         fd.id,
    'lang',        fd.lang,
    'client_name', fd.client_name,
    'start_date',  fd.start_date,
    'weeks',       fd.weeks,
    'today',       food_diary_today(),
    'entries',     fd.entries,
    'comments',    fd.comments,
    'goals',       fd.goals,
    'goal_msg',    fd.goal_msg
  )
  from food_diary fd
  where fd.token = p_token
  limit 1;
$$;

-- RPC 2 (replaced) — same as before, plus: keeps the server-owned 'ph' (photo counts), accepts the
-- client's goal ticks 'g', and a day with only photos / only goal ticks is not "empty".
create or replace function save_food_diary_day(p_token text, p_date date, p_day jsonb)
returns json
language plpgsql
security definer
set search_path = public
as $$
declare
  r       food_diary%rowtype;
  v_key   text := to_char(p_date, 'YYYY-MM-DD');
  v_ph    jsonb;
  v_day   jsonb;
  v_empty boolean;
begin
  if p_day is null or jsonb_typeof(p_day) <> 'object' then
    return json_build_object('ok', false, 'reason', 'bad_payload');
  end if;
  if p_day ? 'meals' and jsonb_typeof(p_day->'meals') <> 'object' then
    return json_build_object('ok', false, 'reason', 'bad_payload');
  end if;
  if p_day ? 'g' and jsonb_typeof(p_day->'g') not in ('object','null') then
    return json_build_object('ok', false, 'reason', 'bad_payload');
  end if;
  if pg_column_size(p_day) > 12000 then
    return json_build_object('ok', false, 'reason', 'too_large');
  end if;

  select * into r from food_diary where token = p_token limit 1 for update;
  if not found then
    return json_build_object('ok', false, 'reason', 'not_found');
  end if;
  if r.status <> 'active' then
    return json_build_object('ok', false, 'reason', r.status);
  end if;
  if food_diary_today() > r.start_date + r.weeks * 7 - 1 then
    return json_build_object('ok', false, 'reason', 'ended');
  end if;
  if p_date is null or p_date < r.start_date or p_date > r.start_date + r.weeks * 7 - 1
     or p_date > food_diary_today() + 1 then
    return json_build_object('ok', false, 'reason', 'bad_date');
  end if;
  if pg_column_size(r.entries) > 400000 then
    return json_build_object('ok', false, 'reason', 'too_large');
  end if;

  v_ph  := r.entries->v_key->'ph';
  v_day := (p_day - 'ph' - 'at');
  if v_ph is not null and jsonb_typeof(v_ph) = 'object' and v_ph <> '{}'::jsonb then
    v_day := v_day || jsonb_build_object('ph', v_ph);
  end if;

  v_empty := (v_day->'feel' is null or jsonb_typeof(v_day->'feel') = 'null')
             and not exists (select 1 from jsonb_each_text(coalesce(v_day->'meals','{}'::jsonb)) e
                             where btrim(coalesce(e.value,'')) <> '')
             and not (v_day ? 'ph')
             and (v_day->'g' is null or jsonb_typeof(v_day->'g') <> 'object' or v_day->'g' = '{}'::jsonb);

  if v_empty then
    update food_diary set entries = entries - v_key where id = r.id;
  else
    update food_diary
       set entries = jsonb_set(entries, array[v_key], v_day || jsonb_build_object('at', now()), true),
           last_entry_at = now()
     where id = r.id;
  end if;

  return json_build_object('ok', true);
end;
$$;

-- Recount entries[day].ph[slot] from the rows (used after add / remove).
create or replace function food_diary_photo_recount(p_diary uuid, p_date date, p_slot text)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_key text := to_char(p_date, 'YYYY-MM-DD');
  v_n   int;
  v_day jsonb;
  v_ph  jsonb;
begin
  select count(*) into v_n from food_diary_photo where diary_id = p_diary and day = p_date and slot = p_slot;
  select coalesce(entries->v_key, '{}'::jsonb) into v_day from food_diary where id = p_diary;
  v_ph := coalesce(v_day->'ph', '{}'::jsonb);
  if v_n > 0 then v_ph := v_ph || jsonb_build_object(p_slot, v_n); else v_ph := v_ph - p_slot; end if;
  if v_ph = '{}'::jsonb then v_day := v_day - 'ph'; else v_day := v_day || jsonb_build_object('ph', v_ph); end if;
  if v_day - 'at' = '{}'::jsonb then
    update food_diary set entries = entries - v_key where id = p_diary;
  else
    update food_diary set entries = jsonb_set(entries, array[v_key], v_day, true) where id = p_diary;
  end if;
end;
$$;
revoke all on function food_diary_photo_recount(uuid, date, text) from public, anon, authenticated;

-- RPC 3 — the client registers a photo it has just uploaded to '<pid>/<uuid>.jpg'.
-- Returns {ok:true, id} or {ok:false, reason:'not_found'|'ended'|'superseded'|'bad_date'|'bad_payload'|'too_many'}.
create or replace function add_food_diary_photo(p_token text, p_date date, p_slot text, p_path text, p_thumb text)
returns json
language plpgsql
security definer
set search_path = public
as $$
declare
  r    food_diary%rowtype;
  v_id uuid;
begin
  select * into r from food_diary where token = p_token limit 1 for update;
  if not found then return json_build_object('ok', false, 'reason', 'not_found'); end if;
  if r.status <> 'active' then return json_build_object('ok', false, 'reason', r.status); end if;
  if food_diary_today() > r.start_date + r.weeks * 7 - 1 then
    return json_build_object('ok', false, 'reason', 'ended');
  end if;
  if p_date is null or p_date < r.start_date or p_date > r.start_date + r.weeks * 7 - 1
     or p_date > food_diary_today() + 1 then
    return json_build_object('ok', false, 'reason', 'bad_date');
  end if;
  if p_slot is null or p_slot not in ('breakfast','snack1','lunch','snack2','dinner','extra')
     or p_path is null or p_path !~ ('^' || r.id::text || '/[0-9a-f-]{36}\.(jpg|webp)$')
     or p_thumb is null or left(p_thumb, 11) <> 'data:image/' or length(p_thumb) > 90000 then
    return json_build_object('ok', false, 'reason', 'bad_payload');
  end if;
  if (select count(*) from food_diary_photo where diary_id = r.id and day = p_date and slot = p_slot) >= 3
     or (select count(*) from food_diary_photo where diary_id = r.id) >= 400 then
    return json_build_object('ok', false, 'reason', 'too_many');
  end if;

  insert into food_diary_photo (diary_id, day, slot, path, thumb)
  values (r.id, p_date, p_slot, p_path, p_thumb)
  on conflict (path) do nothing
  returning id into v_id;
  if v_id is null then select id into v_id from food_diary_photo where path = p_path; end if;

  perform food_diary_photo_recount(r.id, p_date, p_slot);
  update food_diary set photo_count = (select count(*) from food_diary_photo where diary_id = r.id),
                        last_entry_at = now()
   where id = r.id;
  return json_build_object('ok', true, 'id', v_id);
end;
$$;

-- RPC 4 — the client deletes one of its photos (the Storage object is removed by the nightly cleanup).
create or replace function remove_food_diary_photo(p_token text, p_id uuid)
returns json
language plpgsql
security definer
set search_path = public
as $$
declare
  r   food_diary%rowtype;
  ph  food_diary_photo%rowtype;
begin
  select * into r from food_diary where token = p_token limit 1 for update;
  if not found then return json_build_object('ok', false, 'reason', 'not_found'); end if;
  if r.status <> 'active' or food_diary_today() > r.start_date + r.weeks * 7 - 1 then
    return json_build_object('ok', false, 'reason', case when r.status = 'active' then 'ended' else r.status end);
  end if;
  delete from food_diary_photo where id = p_id and diary_id = r.id returning * into ph;
  if ph.id is null then return json_build_object('ok', true); end if;
  perform food_diary_photo_recount(r.id, ph.day, ph.slot);
  update food_diary set photo_count = (select count(*) from food_diary_photo where diary_id = r.id) where id = r.id;
  return json_build_object('ok', true);
end;
$$;

-- RPC 5 — thumbnails of one day, for the client page.
create or replace function get_food_diary_photos(p_token text, p_date date)
returns json
language sql
security definer
set search_path = public
as $$
  select coalesce(json_agg(json_build_object('id', p.id, 'slot', p.slot, 'thumb', p.thumb, 'at', p.created_at)
                           order by p.created_at), '[]'::json)
    from food_diary fd
    join food_diary_photo p on p.diary_id = fd.id
   where fd.token = p_token and fd.status <> 'superseded' and p.day = p_date;
$$;

grant execute on function get_food_diary(text)                                 to anon;
grant execute on function save_food_diary_day(text, date, jsonb)               to anon;
grant execute on function add_food_diary_photo(text, date, text, text, text)   to anon;
grant execute on function remove_food_diary_photo(text, uuid)                  to anon;
grant execute on function get_food_diary_photos(text, date)                    to anon;

-- ─────────────────────────────────────────────────────────────────────────────
-- Cleanup (service key only): deletes photo rows older than p_days and returns the Storage names to
-- delete = those + objects without a row (deleted by the client, or an upload that was never
-- registered) older than 1 day. scripts/diary_photo_cleanup.py removes them through the Storage API.
create or replace function food_diary_photo_expired(p_days int default 30)
returns json
language plpgsql
security definer
set search_path = public
as $$
declare
  v_old   text[];
  v_orph  text[];
begin
  with del as (
    delete from food_diary_photo where created_at < now() - make_interval(days => p_days) returning diary_id, path
  ), upd as (
    update food_diary fd set photo_count = greatest(0, fd.photo_count - x.n)
      from (select diary_id, count(*) n from del group by diary_id) x
     where fd.id = x.diary_id
     returning fd.id
  )
  select coalesce(array_agg(path), '{}') into v_old from del;

  select coalesce(array_agg(o.name), '{}') into v_orph
    from storage.objects o
   where o.bucket_id = 'food-diary-photos'
     and o.created_at < now() - interval '1 day'
     and not exists (select 1 from food_diary_photo p where p.path = o.name)
     and not (o.name = any(v_old));

  return json_build_object('expired', to_json(v_old), 'orphans', to_json(v_orph));
end;
$$;
revoke all on function food_diary_photo_expired(int) from public, anon, authenticated;
grant execute on function food_diary_photo_expired(int) to service_role;

notify pgrst, 'reload schema';
