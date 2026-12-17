-- Animoa 3.17.5 / Admin 3.18.4 — pilotage des campagnes.
-- À exécuter une fois dans Supabase SQL Editor après sauvegarde. Relançable.
-- Aucun effacement de données, aucun changement des rappels, des médias ni des comptes.
begin;
-- Marquage rétrospectif des seules sessions dont le compte admin est connu.
update public.animoa_funnel_events e set metadata=coalesce(e.metadata,'{}'::jsonb)||'{"internal_test":true}'::jsonb
where not (e.metadata @> '{"internal_test":true}'::jsonb) and exists (
  select 1 from public.animoa_funnel_events x join public.animoa_admins a on a.user_id=x.user_id where x.session_id=e.session_id
);

create or replace function public.mark_animoa_internal_session(p_session_id text)
returns boolean language plpgsql security definer set search_path='' as $$
begin
  if auth.uid() is null or not exists(select 1 from public.animoa_admins where user_id=auth.uid()) then return false; end if;
  if char_length(coalesce(p_session_id,'')) between 8 and 100 then
    update public.animoa_funnel_events set metadata=coalesce(metadata,'{}'::jsonb)||'{"internal_test":true}'::jsonb
    where session_id=p_session_id and not (metadata @> '{"internal_test":true}'::jsonb);
  end if;
  return true;
end; $$;
revoke all on function public.mark_animoa_internal_session(text) from public,anon;
grant execute on function public.mark_animoa_internal_session(text) to authenticated;

-- Mesure uniquement lorsque les données ont effectivement été enregistrées.
create or replace function public.track_animoa_first_pet_saved()
returns trigger language plpgsql security definer set search_path='' as $$
begin
  if exists(select 1 from public.animoa_admins where user_id=new.user_id) then return new; end if;
  if jsonb_typeof(new.data->'pets') is distinct from 'array' then return new; end if;
  if jsonb_array_length(new.data->'pets')=0 then return new; end if;
  if tg_op='UPDATE' then
    if jsonb_typeof(old.data->'pets')='array' then
      if jsonb_array_length(old.data->'pets')>0 then return new; end if;
    end if;
  end if;
  insert into public.animoa_funnel_events(event_name,session_id,user_id,metadata)
  values ('first_pet_created','first-pet-'||new.user_id::text,new.user_id,'{}'::jsonb) on conflict do nothing;
  return new;
exception when others then
  -- Une erreur de mesure ne doit jamais empêcher un carnet de s'enregistrer.
  raise warning 'Animoa: mesure du premier animal indisponible';
  return new;
end; $$;
revoke all on function public.track_animoa_first_pet_saved() from public,anon,authenticated;
drop trigger if exists animoa_first_pet_saved on public.animoa_user_data;
create trigger animoa_first_pet_saved after insert or update of data on public.animoa_user_data
for each row execute function public.track_animoa_first_pet_saved();

create or replace function public.track_animoa_funnel_event(
  p_event_name text,
  p_session_id text,
  p_path text default null,
  p_referrer text default null,
  p_metadata jsonb default '{}'::jsonb
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_event text := trim(coalesce(p_event_name, ''));
  v_session text := left(trim(coalesce(p_session_id, '')), 100);
  v_user uuid := auth.uid();
  v_metadata jsonb := coalesce(p_metadata, '{}'::jsonb);
begin
  if v_event not in ('landing_view','signup_click','signup_success','first_pet_created') then
    raise exception 'Événement de parcours invalide';
  end if;

  if char_length(v_session) < 8 then
    raise exception 'Session de parcours invalide';
  end if;

  if v_event in ('signup_success','first_pet_created') and v_user is null then
    raise exception 'Utilisateur connecté requis';
  end if;

  -- Les anciennes versions peuvent encore appeler cette étape côté navigateur.
  -- Seul un enregistrement effectif du carnet est compté par le trigger.
  if v_user is not null and exists(select 1 from public.animoa_admins where user_id=v_user) then
    update public.animoa_funnel_events set metadata=coalesce(metadata,'{}'::jsonb)||'{"internal_test":true}'::jsonb where session_id=v_session and not (metadata @> '{"internal_test":true}'::jsonb);
    return;
  end if;
  if v_event = 'first_pet_created' or exists(select 1 from public.animoa_funnel_events where session_id=v_session and metadata @> '{"internal_test":true}'::jsonb) then return; end if;

  -- Limite les métadonnées à un objet JSON raisonnable.
  if jsonb_typeof(v_metadata) <> 'object' or pg_column_size(v_metadata) > 8192 then
    v_metadata := '{}'::jsonb;
  end if;

  -- Seuls les champs de mesure nécessaires sont conservés.
  select coalesce(jsonb_object_agg(k,v),'{}'::jsonb) into v_metadata
  from jsonb_each_text(v_metadata) as j(k,v)
  where k in ('utm_source','utm_medium','utm_campaign','utm_content','utm_term','device','method','placement')
    and v ~ '^[A-Za-z0-9_.-]{1,80}$';
  insert into public.animoa_funnel_events (
    event_name, session_id, user_id, path, referrer, metadata
  ) values (
    v_event,
    v_session,
    v_user,
    nullif(left(split_part(split_part(coalesce(p_path, ''),'?',1),'#',1),500), ''),
    nullif(left(coalesce(substring(p_referrer from '^https?://[A-Za-z0-9.-]+(?::[0-9]+)?'), ''), 500), ''),
    v_metadata
  )
  on conflict do nothing;
end;
$$;

revoke all on function public.track_animoa_funnel_event(text,text,text,text,jsonb) from public;
grant execute on function public.track_animoa_funnel_event(text,text,text,text,jsonb) to anon, authenticated;


create or replace function public.get_animoa_funnel_summary(p_days integer default 30)
returns table (
  period_days integer,
  landing_visits bigint,
  signup_clicks bigint,
  signup_successes bigint,
  first_pet_creations bigint
)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_days integer := least(greatest(coalesce(p_days, 30), 1), 365);
begin
  if not public.is_animoa_admin() then
    raise exception 'Accès administrateur requis';
  end if;

  return query
  select
    v_days,
    count(distinct e.session_id) filter (where e.event_name = 'landing_view'),
    count(distinct e.session_id) filter (where e.event_name = 'signup_click'),
    count(distinct e.user_id) filter (where e.event_name = 'signup_success'),
    count(distinct e.user_id) filter (where e.event_name = 'first_pet_created')
  from public.animoa_funnel_events e
  where e.created_at >= now() - make_interval(days => v_days)
  and not (e.metadata @> '{"internal_test":true}'::jsonb)
  and not exists(select 1 from public.animoa_admins a where a.user_id=e.user_id);
end;
$$;

revoke all on function public.get_animoa_funnel_summary(integer) from public, anon;
grant execute on function public.get_animoa_funnel_summary(integer) to authenticated;


create or replace function public.record_animoa_usage_day(p_module text) returns boolean language plpgsql security definer set search_path='' as $$
declare permitted boolean;
begin
 if auth.uid() is null or exists(select 1 from public.animoa_admins where user_id=auth.uid()) then return false; end if;
 select enabled into permitted from public.animoa_usage_consent where user_id=auth.uid() for update;
 if permitted is distinct from true then return false; end if;
 if p_module is null or p_module not in ('home','health','expenses','weight','memories','animals','settings') then return false; end if;
 insert into public.animoa_usage_daily(user_id,day,module) values(auth.uid(),(now() at time zone 'UTC')::date,p_module) on conflict do nothing;
 return true;
end; $$;

create or replace function public.get_animoa_admin_metrics(p_days integer default 30) returns jsonb language plpgsql stable security definer set search_path='' as $$
declare n integer:=least(90,greatest(1,coalesce(p_days,30))); d date:=(now() at time zone 'UTC')::date; result jsonb;
begin
 if auth.uid() is null or not public.is_animoa_admin() then raise exception 'Accès administrateur requis'; end if;
 with accounts as (
 select u.id, u.created_at, u.last_sign_in_at,
 exists(select 1 from public.animoa_admins i where i.user_id=u.id) as internal,
 exists(select 1 from public.animoa_usage_consent c where c.user_id=u.id and c.enabled) as usage_consent,
 case when jsonb_typeof(a.data->'pets')='array' then jsonb_array_length(a.data->'pets') else 0 end as pets,
 case when jsonb_typeof(a.data->'health')='array' then jsonb_array_length(a.data->'health') else 0 end as health,
 exists(select 1 from public.animoa_push_subscriptions p where p.user_id=u.id and p.enabled) as push,
 exists(select 1 from public.animoa_feedback f where f.user_id=u.id and f.rating between 1 and 5) as reviewed,
 (select max(day) from public.animoa_usage_daily x where x.user_id=u.id and x.day>=d-89 and not exists(select 1 from public.animoa_admins i where i.user_id=u.id) and exists(select 1 from public.animoa_usage_consent c where c.user_id=u.id and c.enabled)) as last_activity
 from auth.users u left join public.animoa_user_data a on a.user_id=u.id
 ), activity as (select * from public.animoa_usage_daily x where day>=d-(n-1) and not exists(select 1 from public.animoa_admins i where i.user_id=x.user_id) and exists(select 1 from public.animoa_usage_consent c where c.user_id=x.user_id and c.enabled)),
 dates as (select generate_series(d-(n-1),d,interval '1 day')::date as day)
 select jsonb_build_object(
 'total',(select count(*) from accounts),'pets',(select coalesce(sum(pets),0) from accounts),
 'without_pet',(select count(*) from accounts where pets=0),'with_health',(select count(*) from accounts where health>0),
 'active',(select count(distinct user_id) from activity),'consenting',(select count(*) from public.animoa_usage_consent c where enabled and not exists(select 1 from public.animoa_admins i where i.user_id=c.user_id)),
 'push_users',(select count(*) from accounts where push),'reviewed',(select count(*) from accounts where reviewed),
 'new_users',(select count(*) from accounts where not internal and created_at >= ((d-(n-1))::timestamp at time zone 'UTC')),
 'users',(select coalesce(jsonb_agg(to_jsonb(a)), '[]'::jsonb) from accounts a),
 'series',(select jsonb_agg(jsonb_build_object('day',dates.day,'signups',(select count(*) from accounts where not internal and (created_at at time zone 'UTC')::date=dates.day),'active',(select count(distinct user_id) from activity where activity.day=dates.day)) order by dates.day) from dates),
 'modules',(select coalesce(jsonb_object_agg(module,users),'{}'::jsonb) from (select module,count(distinct user_id) users from activity group by module)m),
 'email',(select coalesce(jsonb_object_agg(status,c),'{}'::jsonb) from (select status,count(*) c from public.animoa_reminder_deliveries where created_at>=now()-make_interval(days=>n) group by status)e),
 'push',(select coalesce(jsonb_object_agg(status,c),'{}'::jsonb) from (select status,count(*) c from public.animoa_push_deliveries where created_at>=now()-make_interval(days=>n) group by status)p)
 ) into result;
 return result;
end; $$;

revoke all on function public.record_animoa_usage_day(text),public.get_animoa_admin_metrics(integer) from public,anon;
grant execute on function public.record_animoa_usage_day(text),public.get_animoa_admin_metrics(integer) to authenticated;
commit;
