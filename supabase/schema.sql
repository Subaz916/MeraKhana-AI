-- supabase/schema.sql
-- NutriScan AI - Supabase schema (PostgreSQL)
-- Run this in Supabase SQL Editor.

create extension if not exists pgcrypto;

-- Profiles (one per auth user)
create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  email text,
  full_name text,
  avatar_url text,
  role text not null default 'user' check (role in ('user','admin')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- Affiliate profiles (one per user who joins the affiliate program)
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

-- Affiliate clicks (tracks referral link clicks)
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

-- Affiliate conversions (tracks when a referred user subscribes/pays)
create table if not exists public.affiliate_conversions (
  id uuid primary key default gen_random_uuid(),
  affiliate_user_id uuid not null references auth.users(id) on delete cascade,
  referred_user_id uuid not null references auth.users(id) on delete cascade,
  referral_code text not null,
  commission_amount numeric(12,2) not null default 0,
  order_amount numeric(12,2) not null default 0,
  plan_id text,
  cycle text,
  status text not null default 'pending' check (status in ('pending','verified','paid','failed')),
  created_at timestamptz not null default now(),
  verified_at timestamptz,
  paid_at timestamptz
);

-- Affiliate payouts (tracks money paid out to affiliates)
create table if not exists public.affiliate_payouts (
  id uuid primary key default gen_random_uuid(),
  affiliate_user_id uuid not null references auth.users(id) on delete cascade,
  amount_pkr numeric(12,2) not null default 0,
  status text not null default 'pending' check (status in ('pending','paid','failed')),
  paid_at timestamptz,
  created_at timestamptz not null default now()
);

-- Indexes for affiliate tables
create index if not exists idx_affiliate_profiles_referral_code on public.affiliate_profiles (referral_code);
create index if not exists idx_affiliate_profiles_user_id on public.affiliate_profiles (user_id);
create index if not exists idx_affiliate_clicks_affiliate on public.affiliate_clicks (affiliate_user_id, clicked_at desc);
create index if not exists idx_affiliate_clicks_code on public.affiliate_clicks (referral_code);
create index if not exists idx_affiliate_conversions_affiliate on public.affiliate_conversions (affiliate_user_id, created_at desc);
create index if not exists idx_affiliate_conversions_referred on public.affiliate_conversions (referred_user_id);
create index if not exists idx_affiliate_payouts_affiliate on public.affiliate_payouts (affiliate_user_id, created_at desc);

-- Food scans (AI analysis + nutrition snapshot)
create table if not exists public.food_scans (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  food_name text not null,
  category text,
  cuisine text,
  ingredients jsonb not null default '[]'::jsonb,
  serving_grams numeric(10,2) not null default 0,
  serving_description text,
  cooking_method text,
  confidence numeric(4,3),
  multiple_items boolean not null default false,
  items jsonb not null default '[]'::jsonb,
  notes text,
  image_url text,
  nutrition jsonb not null default '{}'::jsonb,
  source text,
  source_details jsonb,
  match_name text,
  is_estimate boolean not null default true,
  is_fallback boolean not null default false,
  model text,
  scanned_at timestamptz not null default now(),
  created_at timestamptz not null default now()
);

-- Food diary entries (user-confirmed saved meals)
create table if not exists public.food_diary (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  scan_id uuid references public.food_scans(id) on delete set null,
  food_name text not null,
  serving_grams numeric(10,2) not null default 0,
  meal_category text not null check (meal_category in ('breakfast','lunch','dinner','snack')),
  nutrition jsonb not null default '{}'::jsonb,
  source text,
  image_url text,
  notes text,
  eaten_at timestamptz not null default now(),
  eaten_date date not null default (current_date),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- Optional aggregated history table (daily snapshots). The app can also compute from food_diary.
create table if not exists public.nutrition_history (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  day date not null,
  totals jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id, day)
);

-- Indexes
create index if not exists idx_food_scans_user_scanned_at on public.food_scans (user_id, scanned_at desc);
create index if not exists idx_food_diary_user_date on public.food_diary (user_id, eaten_date desc);
create index if not exists idx_food_diary_user_eaten_at on public.food_diary (user_id, eaten_at desc);
create index if not exists idx_nutrition_history_user_day on public.nutrition_history (user_id, day desc);

-- updated_at trigger helper
create or replace function public.set_updated_at()
returns trigger as $$
begin
  new.updated_at = now();
  return new;
end;
$$ language plpgsql;

drop trigger if exists set_profiles_updated_at on public.profiles;
create trigger set_profiles_updated_at before update on public.profiles
for each row execute function public.set_updated_at();

drop trigger if exists set_food_diary_updated_at on public.food_diary;
create trigger set_food_diary_updated_at before update on public.food_diary
for each row execute function public.set_updated_at();

drop trigger if exists set_nutrition_history_updated_at on public.nutrition_history;
create trigger set_nutrition_history_updated_at before update on public.nutrition_history
for each row execute function public.set_updated_at();

-- Auto-create profile on signup
create or replace function public.handle_new_user()
returns trigger as $$
begin
  insert into public.profiles (id, email, full_name)
  values (
    new.id,
    new.email,
    coalesce(new.raw_user_meta_data ->> 'full_name', new.raw_user_meta_data ->> 'name', '')
  )
  on conflict (id) do update set email = excluded.email;
  return new;
end;
$$ language plpgsql security definer;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
after insert on auth.users
for each row execute function public.handle_new_user();

-- Row Level Security
alter table public.profiles enable row level security;
alter table public.food_scans enable row level security;
alter table public.food_diary enable row level security;
alter table public.nutrition_history enable row level security;

-- Profiles policies
drop policy if exists "Profiles are viewable by owner" on public.profiles;
create policy "Profiles are viewable by owner"
  on public.profiles for select
  using (auth.uid() = id);

drop policy if exists "Profiles are insertable by owner" on public.profiles;
create policy "Profiles are insertable by owner"
  on public.profiles for insert
  with check (auth.uid() = id);

drop policy if exists "Profiles are updatable by owner" on public.profiles;
create policy "Profiles are updatable by owner"
  on public.profiles for update
  using (auth.uid() = id)
  with check (auth.uid() = id);

-- food_scans policies
drop policy if exists "Users can view own scans" on public.food_scans;
create policy "Users can view own scans"
  on public.food_scans for select
  using (auth.uid() = user_id);

drop policy if exists "Users can insert own scans" on public.food_scans;
create policy "Users can insert own scans"
  on public.food_scans for insert
  with check (auth.uid() = user_id);

drop policy if exists "Users can update own scans" on public.food_scans;
create policy "Users can update own scans"
  on public.food_scans for update
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

drop policy if exists "Users can delete own scans" on public.food_scans;
create policy "Users can delete own scans"
  on public.food_scans for delete
  using (auth.uid() = user_id);

-- food_diary policies
drop policy if exists "Users can view own diary" on public.food_diary;
create policy "Users can view own diary"
  on public.food_diary for select
  using (auth.uid() = user_id);

drop policy if exists "Users can insert own diary" on public.food_diary;
create policy "Users can insert own diary"
  on public.food_diary for insert
  with check (auth.uid() = user_id);

drop policy if exists "Users can update own diary" on public.food_diary;
create policy "Users can update own diary"
  on public.food_diary for update
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

drop policy if exists "Users can delete own diary" on public.food_diary;
create policy "Users can delete own diary"
  on public.food_diary for delete
  using (auth.uid() = user_id);

-- nutrition_history policies
drop policy if exists "Users can view own nutrition history" on public.nutrition_history;
create policy "Users can view own nutrition history"
  on public.nutrition_history for select
  using (auth.uid() = user_id);

drop policy if exists "Users can insert own nutrition history" on public.nutrition_history;
create policy "Users can insert own nutrition history"
  on public.nutrition_history for insert
  with check (auth.uid() = user_id);

drop policy if exists "Users can update own nutrition history" on public.nutrition_history;
create policy "Users can update own nutrition history"
  on public.nutrition_history for update
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

drop policy if exists "Users can delete own nutrition history" on public.nutrition_history;
create policy "Users can delete own nutrition history"
  on public.nutrition_history for delete
  using (auth.uid() = user_id);

-- Admin policy for profiles (admins can view all profiles)
drop policy if exists "Admins can view all profiles" on public.profiles;
create policy "Admins can view all profiles"
  on public.profiles for select
  using (exists (select 1 from public.profiles p2 where p2.id = auth.uid() and p2.role = 'admin'));

-- Affiliate tables RLS
alter table public.affiliate_profiles enable row level security;
alter table public.affiliate_clicks enable row level security;
alter table public.affiliate_conversions enable row level security;
alter table public.affiliate_payouts enable row level security;

-- affiliate_profiles policies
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

-- affiliate_clicks policies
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

-- affiliate_conversions policies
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

-- affiliate_payouts policies
drop policy if exists "Users can view own affiliate payouts" on public.affiliate_payouts;
create policy "Users can view own affiliate payouts"
  on public.affiliate_payouts for select
  using (auth.uid() = affiliate_user_id);

drop policy if exists "Admins can view all affiliate payouts" on public.affiliate_payouts;
create policy "Admins can view all affiliate payouts"
  on public.affiliate_payouts for select
  using (exists (select 1 from public.profiles p2 where p2.id = auth.uid() and p2.role = 'admin'));

-- Storage bucket for food images (run in SQL editor; also create bucket in Storage UI if needed)
insert into storage.buckets (id, name, public)
values ('food-images', 'food-images', true)
on conflict (id) do nothing;

-- Storage policies (public read, authenticated user writes to own folder)
drop policy if exists "Public read food images" on storage.objects;
create policy "Public read food images"
  on storage.objects for select
  using (bucket_id = 'food-images');

drop policy if exists "Users upload own food images" on storage.objects;
create policy "Users upload own food images"
  on storage.objects for insert
  with check (
    bucket_id = 'food-images'
    and auth.role() = 'authenticated'
    and (storage.foldername(name))[1] = auth.uid()::text
  );

drop policy if exists "Users update own food images" on storage.objects;
create policy "Users update own food images"
  on storage.objects for update
  using (
    bucket_id = 'food-images'
    and auth.uid()::text = (storage.foldername(name))[1]
  );

drop policy if exists "Users delete own food images" on storage.objects;
create policy "Users delete own food images"
  on storage.objects for delete
  using (
    bucket_id = 'food-images'
    and auth.uid()::text = (storage.foldername(name))[1]
  );

-- Grants (Supabase roles)
grant usage on schema public to anon, authenticated;
grant all on public.profiles to anon, authenticated;
grant all on public.food_scans to anon, authenticated;
grant all on public.food_diary to anon, authenticated;
grant all on public.nutrition_history to anon, authenticated;
grant usage, select on all sequences in schema public to anon, authenticated;
grant all on public.affiliate_profiles to anon, authenticated;
grant all on public.affiliate_clicks to anon, authenticated;
grant all on public.affiliate_conversions to anon, authenticated;
grant all on public.affiliate_payouts to anon, authenticated;
