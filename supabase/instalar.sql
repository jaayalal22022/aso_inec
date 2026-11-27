begin;

create table if not exists public.aso_socios (
  member_hash text primary key check (member_hash ~ '^[0-9a-f]{64}$'),
  gift_id integer check (gift_id between 1 and 31),
  revision integer not null default 0 check (revision >= 0),
  updated_at timestamptz
);

create table if not exists public.aso_intentos (
  ip_hash text primary key check (ip_hash ~ '^[0-9a-f]{64}$'),
  window_start timestamptz not null,
  attempts integer not null
);

alter table public.aso_socios enable row level security;
alter table public.aso_intentos enable row level security;
revoke all on public.aso_socios, public.aso_intentos from public, anon, authenticated, service_role;
grant select, update (gift_id, revision, updated_at) on public.aso_socios to service_role;
grant select, insert, update on public.aso_intentos to service_role;

create or replace function public.aso_rate_limit(p_ip_hash text)
returns boolean
language sql
security invoker
set search_path = ''
as $$
  insert into public.aso_intentos as a (ip_hash, window_start, attempts)
  values (p_ip_hash, pg_catalog.now(), 1)
  on conflict (ip_hash) do update set
    window_start = case when a.window_start <= excluded.window_start - interval '15 minutes'
      then excluded.window_start else a.window_start end,
    attempts = case when a.window_start <= excluded.window_start - interval '15 minutes'
      then 1 else least(a.attempts + 1, 181) end
  returning attempts <= 180;
$$;

create or replace function public.aso_save_choice(p_member_hash text, p_gift_id integer, p_revision integer)
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $$
declare
  saved public.aso_socios%rowtype;
  applied boolean;
begin
  update public.aso_socios as s
     set gift_id = p_gift_id, revision = s.revision + 1, updated_at = pg_catalog.now()
   where s.member_hash = p_member_hash and s.revision = p_revision
     and s.gift_id is distinct from p_gift_id
  returning s.* into saved;

  if found then
    applied := true;
  else
    select s.* into saved from public.aso_socios as s where s.member_hash = p_member_hash;
    if not found then
      return null;
    end if;
    applied := saved.gift_id is not distinct from p_gift_id;
  end if;

  return jsonb_build_object('gift_id', saved.gift_id, 'revision', saved.revision, 'applied', applied);
end;
$$;

revoke all on function public.aso_rate_limit(text), public.aso_save_choice(text, integer, integer)
  from public, anon, authenticated, service_role;
grant execute on function public.aso_rate_limit(text), public.aso_save_choice(text, integer, integer)
  to service_role;

notify pgrst, 'reload schema';
commit;
