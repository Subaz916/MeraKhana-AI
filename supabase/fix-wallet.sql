-- MeraKhana AI wallet / referral-bonus / trial SQL
-- Run supabase/fix-affiliate-admin.sql first.
-- Wallet writes happen only through the service-role RPC below.
begin;

create extension if not exists pgcrypto;

create table if not exists public.wallets (
  user_id uuid primary key references auth.users(id) on delete cascade,
  balance_pkr numeric(12,2) not null default 0,
  referral_bonus_claimed boolean not null default false,
  referral_code_used text,
  first_paid_plan_free_available boolean not null default false,
  first_paid_plan_free_claimed boolean not null default false,
  trial_started_at timestamptz,
  trial_ends_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.wallets
  add column if not exists balance_pkr numeric(12,2) not null default 0,
  add column if not exists referral_bonus_claimed boolean not null default false,
  add column if not exists referral_code_used text,
  add column if not exists first_paid_plan_free_available boolean not null default false,
  add column if not exists first_paid_plan_free_claimed boolean not null default false,
  add column if not exists trial_started_at timestamptz,
  add column if not exists trial_ends_at timestamptz,
  add column if not exists created_at timestamptz not null default now(),
  add column if not exists updated_at timestamptz not null default now();

create table if not exists public.wallet_transactions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  type text not null check (type in ('credit','debit')),
  amount_pkr numeric(12,2) not null default 0,
  title text not null,
  note text,
  status text not null default 'completed',
  meta jsonb not null default '{}'::jsonb,
  reference_key text,
  created_at timestamptz not null default now()
);

alter table public.wallet_transactions
  add column if not exists reference_key text;

create table if not exists public.wallet_referral_rewards (
  referred_user_id uuid primary key references auth.users(id) on delete cascade,
  referrer_user_id uuid not null references auth.users(id) on delete cascade,
  referral_code text not null,
  bonus_pkr numeric(12,2) not null default 20,
  trial_days integer not null default 3,
  created_at timestamptz not null default now()
);

create index if not exists idx_wallet_transactions_user_created on public.wallet_transactions (user_id, created_at desc);
create unique index if not exists idx_wallet_transactions_user_reference on public.wallet_transactions (user_id, reference_key) where reference_key is not null;
create index if not exists idx_wallet_rewards_referrer on public.wallet_referral_rewards (referrer_user_id, created_at desc);

create or replace function public.set_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

drop trigger if exists set_wallets_updated_at on public.wallets;
create trigger set_wallets_updated_at before update on public.wallets
for each row execute function public.set_updated_at();

create or replace function public.apply_wallet_referral_reward(
  p_referral_code text,
  p_referred_user uuid
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_code text := upper(btrim(coalesce(p_referral_code, '')));
  v_referrer_id uuid;
  v_referrer_email text;
begin
  if v_code = '' or p_referred_user is null then
    return jsonb_build_object('granted', false, 'status', 'invalid_request');
  end if;

  if not exists (select 1 from auth.users where id = p_referred_user) then
    return jsonb_build_object('granted', false, 'status', 'invalid_user');
  end if;

  select ap.user_id into v_referrer_id
  from public.affiliate_profiles ap
  where upper(btrim(ap.referral_code)) = v_code
  limit 1;

  if v_referrer_id is null then
    return jsonb_build_object('granted', false, 'status', 'invalid_code');
  end if;

  if v_referrer_id = p_referred_user then
    return jsonb_build_object('granted', false, 'status', 'self_referral');
  end if;

  if exists (select 1 from public.wallet_referral_rewards where referred_user_id = p_referred_user) then
    return jsonb_build_object('granted', false, 'status', 'already_rewarded');
  end if;

  begin
    insert into public.wallet_referral_rewards (referred_user_id, referrer_user_id, referral_code, bonus_pkr, trial_days)
    values (p_referred_user, v_referrer_id, v_code, 20, 3);
  exception when unique_violation then
    return jsonb_build_object('granted', false, 'status', 'already_rewarded');
  end;

  insert into public.wallets (user_id)
  values (p_referred_user), (v_referrer_id)
  on conflict (user_id) do nothing;

  update public.wallets
  set balance_pkr = balance_pkr + 20,
      referral_bonus_claimed = true,
      referral_code_used = v_code,
      trial_started_at = coalesce(trial_started_at, now()),
      trial_ends_at = coalesce(trial_ends_at, now() + interval '3 days'),
      first_paid_plan_free_available = case when coalesce(first_paid_plan_free_claimed, false) then false else true end,
      updated_at = now()
  where user_id = p_referred_user;

  update public.wallets
  set balance_pkr = balance_pkr + 20,
      updated_at = now()
  where user_id = v_referrer_id;

  insert into public.wallet_transactions (user_id, type, amount_pkr, title, note, status, meta, reference_key, created_at)
  values
    (p_referred_user, 'credit', 20, 'Signup referral bonus', 'Used referral code ' || v_code, 'completed',
      jsonb_build_object('referral_code', v_code, 'referrer_user_id', v_referrer_id, 'referred_user_id', p_referred_user),
      'signup_referral:' || p_referred_user::text || ':referred', now()),
    (v_referrer_id, 'credit', 20, 'Referral signup bonus', 'New signup used your code: ' || v_code, 'completed',
      jsonb_build_object('referral_code', v_code, 'referrer_user_id', v_referrer_id, 'referred_user_id', p_referred_user),
      'signup_referral:' || p_referred_user::text || ':referrer', now())
  on conflict (user_id, reference_key) where reference_key is not null do nothing;

  update public.affiliate_profiles
  set referred_by = coalesce(referred_by, v_referrer_id),
      updated_at = now()
  where user_id = p_referred_user;

  update public.affiliate_profiles
  set total_referrals = total_referrals + 1,
      active_referrals = active_referrals + 1,
      total_earned = total_earned + 20,
      updated_at = now()
  where user_id = v_referrer_id;

  update public.affiliate_clicks
  set converted = true,
      referred_user_id = p_referred_user,
      converted_at = now()
  where id = (
    select c.id
    from public.affiliate_clicks c
    where upper(btrim(c.referral_code)) = v_code
      and c.referred_user_id is null
    order by c.clicked_at desc
    limit 1
  );

  select au.email into v_referrer_email from auth.users au where au.id = v_referrer_id;

  return jsonb_build_object(
    'granted', true,
    'status', 'granted',
    'bonus_pkr', 20,
    'trial_days', 3,
    'referrer_user_id', v_referrer_id,
    'referrer_email', v_referrer_email,
    'referred_user_id', p_referred_user
  );
end;
$$;

revoke all on function public.apply_wallet_referral_reward(text, uuid) from public, anon, authenticated;
grant execute on function public.apply_wallet_referral_reward(text, uuid) to service_role;

alter table public.wallets enable row level security;
alter table public.wallet_transactions enable row level security;
alter table public.wallet_referral_rewards enable row level security;

revoke insert, update, delete on table public.wallets from authenticated;
revoke insert, update, delete on table public.wallet_transactions from authenticated;
revoke all on table public.wallet_referral_rewards from authenticated, anon;
revoke insert, update, delete on table public.affiliate_profiles from authenticated;
revoke insert, update, delete on table public.affiliate_clicks from authenticated;

grant usage on schema public to service_role;
grant select on table public.wallets to authenticated;
grant select on table public.wallet_transactions to authenticated;
grant select on table public.wallet_referral_rewards to authenticated;
grant all on table public.wallets to service_role;
grant all on table public.wallet_transactions to service_role;
grant all on table public.wallet_referral_rewards to service_role;
grant all on table public.affiliate_profiles to service_role;
grant all on table public.affiliate_clicks to service_role;

drop policy if exists wallets_insert_own on public.wallets;
drop policy if exists wallets_update_own on public.wallets;
drop policy if exists wallet_tx_insert_own on public.wallet_transactions;

do $$
begin
  if not exists (select 1 from pg_policies where schemaname='public' and tablename='wallets' and policyname='wallets_select_own') then
    create policy wallets_select_own on public.wallets for select to authenticated using (auth.uid() = user_id);
  end if;
  if not exists (select 1 from pg_policies where schemaname='public' and tablename='wallet_transactions' and policyname='wallet_tx_select_own') then
    create policy wallet_tx_select_own on public.wallet_transactions for select to authenticated using (auth.uid() = user_id);
  end if;
  if not exists (select 1 from pg_policies where schemaname='public' and tablename='wallet_referral_rewards' and policyname='wallet_rewards_select_own') then
    create policy wallet_rewards_select_own on public.wallet_referral_rewards for select to authenticated using (auth.uid() = referred_user_id or auth.uid() = referrer_user_id);
  end if;
end $$;

drop policy if exists wallets_admin_select on public.wallets;
create policy wallets_admin_select on public.wallets for select to authenticated
using (exists (select 1 from public.profiles p where p.id = auth.uid() and p.role = 'admin'));

drop policy if exists wallet_tx_admin_select on public.wallet_transactions;
create policy wallet_tx_admin_select on public.wallet_transactions for select to authenticated
using (exists (select 1 from public.profiles p where p.id = auth.uid() and p.role = 'admin'));

drop policy if exists wallet_rewards_admin_select on public.wallet_referral_rewards;
create policy wallet_rewards_admin_select on public.wallet_referral_rewards for select to authenticated
using (exists (select 1 from public.profiles p where p.id = auth.uid() and p.role = 'admin'));

commit;
