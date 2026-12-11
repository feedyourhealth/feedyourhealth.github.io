-- 2026-12-11 — get_shared_plan: ένα link που έληξε/αποσύρθηκε επιστρέφει πλέον τη γραμμή του
-- ΧΩΡΙΣ περιεχόμενο (snapshot = null, client_name = null), μόνο με το expires_at.
--
-- Γιατί: μέχρι τώρα το «where expires_at > now()» έκρυβε εντελώς τη γραμμή, οπότε
--   • ο πελάτης έβλεπε το γενικό «Το πλάνο δεν βρέθηκε» αντί για «Ο σύνδεσμος έληξε»
--     (οι σελίδες έχουν ήδη αυτό το μήνυμα, αλλά δεν έφταναν ποτέ σε αυτό), και
--   • κάθε ληγμένο link εμφανιζόταν στο 🔔 «⚠️ Τεχνικά» ως σφάλμα
--     («Cannot coerce the result to a single JSON object» / PGRST116).
-- Τώρα PGRST116 = το token πραγματικά δεν υπάρχει (λάθος/κομμένο link) — αυτό αξίζει 🔔.
--
-- Ασφάλεια: για ληγμένο token δεν φεύγει τίποτα από το πλάνο ή το όνομα — μόνο η ημερομηνία λήξης.
-- Ίδιος τύπος επιστροφής ⇒ αρκεί create or replace, τα grants μένουν.
--
-- Τρέξε το ΜΙΑ φορά στο Supabase → SQL Editor. Οι σελίδες (plan/stoxoi/kouzina/gymnastis.html)
-- δουλεύουν σωστά και πριν και μετά το SQL.

create or replace function public.get_shared_plan(p_token text)
 returns table(snapshot jsonb, client_name text, updated_at timestamp with time zone, expires_at timestamp with time zone)
 language sql
 security definer
 set search_path to 'public'
as $function$
  select
    case when expires_at is null or expires_at > now() then snapshot end,
    case when expires_at is null or expires_at > now() then client_name end,
    updated_at,
    expires_at
  from shared_plans
  where token = p_token
  limit 1;
$function$;
grant execute on function public.get_shared_plan(p_token text) to anon, authenticated;
