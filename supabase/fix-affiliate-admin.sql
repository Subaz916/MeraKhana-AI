-- MeraKhana AI: affiliate + admin SQL fix (separate, idempotent)
-- Run in Supabase SQL Editor.
-- Fixes: ERROR 42703 "column p2.role does not exist" and missing affiliate tables/policies.

-- 1) Ensure profiles.role exists (old projects may miss it)
alter table public.profiles
  add column if not exists role text not null default 'user';

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conname = 'profiles_role_check' and conrelid = 'public.profiles'::regclass
  ) then
    alter table public.profiles
      add constraint profiles_role_check check (role in ('user', 'admin'));
  end if;
end $$;

-- 2) Affiliate tables
create table if not exists public.affiliate_profiles (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade unique,
  referral_code text not null unique,
  referred_by uuid references auth.users(id),
  commission_rate numeric(5,2) not null default 10.00,
  total_earned numeric(12,2) not null default 0,
  total_paid numeric(12,2) not null default 0,
  total_referrals integer not null default 0,
  active_referrals integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.affiliate_clicks (
  id uuid primary key default gen_random_uuid(),
  affiliate_user_id uuid not null references auth.users(id) on delete cascade,
  referred_user_id uuid references auth.users(id),
  referral_code text not null,
  clicked_at timestamptz not null default now(),
  ip_address text,
  user_agent text,
  converted boolean not null default false,
  converted_at timestamptz
);

create table if not exists public.affiliate_conversions (
  id uuid primary key default gen_random_uuid(),
  affiliate_user_id uuid not null references auth.users(id) on delete cascade,
  referred_user_id uuid references auth.users(id) on delete set null,
  referral_code text not null,
  order_id text,
  referred_email text,
  commission_amount numeric(12,2) not null default 0,
  order_amount numeric(12,2) not null default 0,
  plan_id text,
  plan_name text,
  cycle text,
  status text not null default 'pending' check (status in ('pending','verified','paid','failed')),
  created_at timestamptz not null default now(),
  verified_at timestamptz,
  paid_at timestamptz
);

alter table public.affiliate_conversions add column if not exists order_id text;
alter table public.affiliate_conversions add column if not exists referred_email text;
alter table public.affiliate_conversions add column if not exists plan_name text;
alter table public.affiliate_conversions alter column referred_user_id drop not null;
create unique index if not exists idx_affiliate_conversions_order_id on public.affiliate_conversions (order_id) where order_id is not null;

create table if not exists public.affiliate_payouts (
  id uuid primary key default gen_random_uuid(),
  affiliate_user_id uuid not null references auth.users(id) on delete cascade,
  amount_pkr numeric(12,2) not null default 0,
  status text not null default 'pending' check (status in ('pending','paid','failed')),
  paid_at timestamptz,
  created_at timestamptz not null default now()
);

create index if not exists idx_affiliate_profiles_referral_code on public.affiliate_profiles (referral_code);
create index if not exists idx_affiliate_profiles_user_id on public.affiliate_profiles (user_id);
create index if not exists idx_affiliate_clicks_affiliate on public.affiliate_clicks (affiliate_user_id, clicked_at desc);
create index if not exists idx_affiliate_clicks_code on public.affiliate_clicks (referral_code);
create index if not exists idx_affiliate_conversions_affiliate on public.affiliate_conversions (affiliate_user_id, created_at desc);
create index if not exists idx_affiliate_conversions_referred on public.affiliate_conversions (referred_user_id);
create index if not exists idx_affiliate_payouts_affiliate on public.affiliate_payouts (affiliate_user_id, created_at desc);

-- 3) Grants
grant usage on schema public to anon, authenticated;
grant all on public.profiles to anon, authenticated;
grant all on public.affiliate_profiles to anon, authenticated;
grant all on public.affiliate_clicks to anon, authenticated;
grant all on public.affiliate_conversions to anon, authenticated;
grant all on public.affiliate_payouts to anon, authenticated;
grant usage, select on all sequences in schema public to anon, authenticated;

-- 4) RLS
alter table public.profiles enable row level security;
alter table public.affiliate_profiles enable row level security;
alter table public.affiliate_clicks enable row level security;
alter table public.affiliate_conversions enable row level security;
alter table public.affiliate_payouts enable row level security;

-- 5) Admin/profile policies (safe now that role column exists)
drop policy if exists "Admins can view all profiles" on public.profiles;
create policy "Admins can view all profiles"
  on public.profiles for select
  using (exists (select 1 from public.profiles p2 where p2.id = auth.uid() and p2.role = 'admin'));

-- affiliate_profiles
drop policy if exists "Users can view own affiliate profile" on public.affiliate_profiles;
create policy "Users can view own affiliate profile"
  on public.affiliate_profiles for select
  using (auth.uid() = user_id);

drop policy if exists "Users can insert own affiliate profile" on public.affiliate_profiles;
create policy "Users can insert own affiliate profile"
  on public.affiliate_profiles for insert
  with check (auth.uid() = user_id);

drop policy if exists "Users can update own affiliate profile" on public.affiliate_profiles;
create policy "Users can update own affiliate profile"
  on public.affiliate_profiles for update
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

drop policy if exists "Admins can view all affiliate profiles" on public.affiliate_profiles;
create policy "Admins can view all affiliate profiles"
  on public.affiliate_profiles for select
  using (exists (select 1 from public.profiles p2 where p2.id = auth.uid() and p2.role = 'admin'));

-- affiliate_clicks
drop policy if exists "Users can view own affiliate clicks" on public.affiliate_clicks;
create policy "Users can view own affiliate clicks"
  on public.affiliate_clicks for select
  using (auth.uid() = affiliate_user_id);

drop policy if exists "Users can insert affiliate clicks" on public.affiliate_clicks;
create policy "Users can insert affiliate clicks"
  on public.affiliate_clicks for insert
  with check (auth.uid() = affiliate_user_id);

drop policy if exists "Admins can view all affiliate clicks" on public.affiliate_clicks;
create policy "Admins can view all affiliate clicks"
  on public.affiliate_clicks for select
  using (exists (select 1 from public.profiles p2 where p2.id = auth.uid() and p2.role = 'admin'));

-- affiliate_conversions
drop policy if exists "Users can view own affiliate conversions" on public.affiliate_conversions;
create policy "Users can view own affiliate conversions"
  on public.affiliate_conversions for select
  using (auth.uid() = affiliate_user_id);

drop policy if exists "Users can insert own affiliate conversions" on public.affiliate_conversions;
create policy "Users can insert own affiliate conversions"
  on public.affiliate_conversions for insert
  with check (auth.uid() = affiliate_user_id);

drop policy if exists "Admins can view all affiliate conversions" on public.affiliate_conversions;
create policy "Admins can view all affiliate conversions"
  on public.affiliate_conversions for select
  using (exists (select 1 from public.profiles p2 where p2.id = auth.uid() and p2.role = 'admin'));

-- affiliate_payouts
drop policy if exists "Users can view own affiliate payouts" on public.affiliate_payouts;
create policy "Users can view own affiliate payouts"
  on public.affiliate_payouts for select
  using (auth.uid() = affiliate_user_id);

drop policy if exists "Admins can view all affiliate payouts" on public.affiliate_payouts;
create policy "Admins can view all affiliate payouts"
  on public.affiliate_payouts for select
  using (exists (select 1 from public.profiles p2 where p2.id = auth.uid() and p2.role = 'admin'));

-- 6) Optional: make your account admin (edit email before run)
-- update public.profiles set role = 'admin' where lower(email) = lower('subhandaraz90@gmail.com');
