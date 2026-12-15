-- Animoa 3.16.1 — pilotage et statistiques facultatives. Appliquer une fois, avant déploiement.
begin;
create table if not exists public.animoa_usage_consent (
 user_id uuid primary key references auth.users(id) on delete cascade,
 enabled boolean not null default false
);
create table if not exists public.animoa_usage_daily (
 user_id uuid not null references auth.users(id) on delete cascade,
 day date not null,
 module text not null check(module in ('home','health','expenses','weight','memories','animals','settings')),
 primary key(user_id,day,module)
);
create index if not exists animoa_usage_daily_day_idx on public.animoa_usage_daily(day);
alter table public.animoa_usage_consent enable row level security;
alter table public.animoa_usage_daily enable row level security;
revoke all on public.animoa_usage_consent,public.animoa_usage_daily from public,anon,authenticated;
create or replace function public.get_my_animoa_usage_consent() returns boolean language sql stable security definer set search_path='' as $$
 select coalesce((select enabled from public.animoa_usage_consent where user_id=auth.uid()),false);
$$;
create or replace function public.set_my_animoa_usage_consent(p_enabled boolean) returns boolean language plpgsql security definer set search_path='' as $$
begin
 if auth.uid() is null or p_enabled is null then raise exception 'Accès refusé'; end if;
 insert into public.animoa_usage_consent(user_id,enabled) values(auth.uid(),p_enabled) on conflict(user_id) do update set enabled=excluded.enabled;
 if not p_enabled then delete from public.animoa_usage_daily where user_id=auth.uid(); end if;
 return p_enabled;
end; $$;
create or replace function public.record_animoa_usage_day(p_module text) returns boolean language plpgsql security definer set search_path='' as $$
declare permitted boolean;
begin
 if auth.uid() is null then return false; end if;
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
 case when jsonb_typeof(a.data->'pets')='array' then jsonb_array_length(a.data->'pets') else 0 end as pets,
 case when jsonb_typeof(a.data->'health')='array' then jsonb_array_length(a.data->'health') else 0 end as health,
 exists(select 1 from public.animoa_push_subscriptions p where p.user_id=u.id and p.enabled) as push,
 exists(select 1 from public.animoa_feedback f where f.user_id=u.id and f.rating between 1 and 5) as reviewed,
 (select max(day) from public.animoa_usage_daily x where x.user_id=u.id and x.day>=d-89) as last_activity
 from auth.users u left join public.animoa_user_data a on a.user_id=u.id
 ), activity as (select * from public.animoa_usage_daily where day>=d-(n-1)),
 dates as (select generate_series(d-(n-1),d,interval '1 day')::date as day)
 select jsonb_build_object(
 'total',(select count(*) from accounts),'pets',(select coalesce(sum(pets),0) from accounts),
 'without_pet',(select count(*) from accounts where pets=0),'with_health',(select count(*) from accounts where health>0),
 'active',(select count(distinct user_id) from activity),'consenting',(select count(*) from public.animoa_usage_consent where enabled),
 'push_users',(select count(*) from accounts where push),'reviewed',(select count(*) from accounts where reviewed),
 'new_users',(select count(*) from accounts where created_at >= ((d-(n-1))::timestamp at time zone 'UTC')),
 'users',(select coalesce(jsonb_agg(to_jsonb(a)), '[]'::jsonb) from accounts a),
 'series',(select jsonb_agg(jsonb_build_object('day',dates.day,'signups',(select count(*) from accounts where (created_at at time zone 'UTC')::date=dates.day),'active',(select count(distinct user_id) from activity where activity.day=dates.day)) order by dates.day) from dates),
 'modules',(select coalesce(jsonb_object_agg(module,users),'{}'::jsonb) from (select module,count(distinct user_id) users from activity group by module)m),
 'email',(select coalesce(jsonb_object_agg(status,c),'{}'::jsonb) from (select status,count(*) c from public.animoa_reminder_deliveries where created_at>=now()-make_interval(days=>n) group by status)e),
 'push',(select coalesce(jsonb_object_agg(status,c),'{}'::jsonb) from (select status,count(*) c from public.animoa_push_deliveries where created_at>=now()-make_interval(days=>n) group by status)p)
 ) into result;
 return result;
end; $$;
revoke all on function public.get_my_animoa_usage_consent(),public.set_my_animoa_usage_consent(boolean),public.record_animoa_usage_day(text),public.get_animoa_admin_metrics(integer) from public,anon;
grant execute on function public.get_my_animoa_usage_consent(),public.set_my_animoa_usage_consent(boolean),public.record_animoa_usage_day(text),public.get_animoa_admin_metrics(integer) to authenticated;
-- pg_cron déjà utilisé par Animoa. Purge quotidienne, sans toucher aux autres tâches.
select cron.schedule('animoa-usage-retention','17 3 * * *', $job$delete from public.animoa_usage_daily where day < (now() at time zone 'UTC')::date - 89$job$);
commit;
