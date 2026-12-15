-- Animoa 3.16.2. À exécuter une seule fois après contrôle des tâches existantes.
-- Aucun animal, compte, document, avis ou préférence n’est modifié.
begin;
alter table public.animoa_push_deliveries drop constraint if exists animoa_push_deliveries_category_check;
alter table public.animoa_push_deliveries add constraint animoa_push_deliveries_category_check
  check (category in ('appointment','vaccine','treatment','analysis','birthday','test','news'));
-- Réutilise les commandes existantes (URL et secrets Vault) et refuse les configurations ambiguës.
do $$
declare j record; n integer;
begin
  select count(*) into n from cron.job where active and command like '%/functions/v1/animoa-reminders-24h%';
  if n <> 1 then raise exception 'Un seul planning e-mail actif attendu, trouvé : %', n; end if;
  select * into j from cron.job where active and command like '%/functions/v1/animoa-reminders-24h%';
  perform cron.alter_job(j.jobid, schedule := '*/5 * * * *');
  select count(*) into n from cron.job where active and command like '%/functions/v1/animoa-push-dispatch%';
  if n <> 1 then raise exception 'Un seul planning Push actif attendu, trouvé : %', n; end if;
  select * into j from cron.job where active and command like '%/functions/v1/animoa-push-dispatch%';
  perform cron.alter_job(j.jobid, schedule := '*/5 * * * *');
end $$;
-- Première demande : 24 h après la première initialisation authentifiée. Les demandes existantes restent intactes.
create or replace function public.ensure_animoa_review_request()
returns public.animoa_review_requests
language plpgsql
security definer
set search_path = public
as $$
declare
  current_user_id uuid := (select auth.uid());
  result public.animoa_review_requests;
begin
  if current_user_id is null then
    raise exception 'Authentification requise.';
  end if;

  if public.is_animoa_admin() then
    return null;
  end if;

  insert into public.animoa_review_requests (
    user_id,
    cohort,
    started_at,
    next_prompt_at,
    created_at,
    updated_at
  )
  values (
    current_user_id,
    'new_user',
    now(),
    now() + interval '24 hours',
    now(),
    now()
  )
  on conflict (user_id) do nothing;

  select * into result
  from public.animoa_review_requests
  where user_id = current_user_id;

  return result;
end;
$$;

revoke all on function public.ensure_animoa_review_request() from public, anon;
grant execute on function public.ensure_animoa_review_request() to authenticated;

-- Lecture administrateur seule, données techniques agrégées.
create or replace function public.get_animoa_delivery_diagnostics()
returns jsonb language plpgsql stable security definer set search_path='' as $$
begin
  if auth.uid() is null or not public.is_animoa_admin() then raise exception 'Accès administrateur requis'; end if;
  return jsonb_build_object(
    'email_last_sent',(select max(sent_at) from public.animoa_reminder_deliveries where status='sent'),
    'email_last_failed',(select max(updated_at) from public.animoa_reminder_deliveries where status='failed'),
    'push_last_sent',(select max(sent_at) from public.animoa_push_deliveries where status='sent' and category <> 'test'),
    'push_last_failed',(select max(created_at) from public.animoa_push_deliveries where status='failed'),
    'push_test_last',(select max(sent_at) from public.animoa_push_deliveries where status='sent' and category='test'),
    'active_devices',(select count(*) from public.animoa_push_subscriptions where enabled),
    'old_devices',(select count(*) from public.animoa_push_subscriptions where enabled and last_seen_at < now()-interval '30 days'),
    'cron',(select coalesce(jsonb_agg(jsonb_build_object('name',jobname,'schedule',schedule,'active',active)),'[]'::jsonb) from cron.job where command like '%/functions/v1/animoa-reminders-24h%' or command like '%/functions/v1/animoa-push-dispatch%')
  );
end $$;
revoke all on function public.get_animoa_delivery_diagnostics() from public,anon;
grant execute on function public.get_animoa_delivery_diagnostics() to authenticated;
commit;
select jobid,jobname,schedule,active from cron.job
where command like '%/functions/v1/animoa-reminders-24h%' or command like '%/functions/v1/animoa-push-dispatch%';
