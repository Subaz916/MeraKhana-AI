-- Run this in Supabase SQL Editor if you get: "permission denied for table ..."
-- This fixes grants/RLS for NutriScan tables.

grant usage on schema public to anon, authenticated;
grant all on public.profiles to anon, authenticated;
grant all on public.food_scans to anon, authenticated;
grant all on public.food_diary to anon, authenticated;
grant all on public.nutrition_history to anon, authenticated;
grant usage, select on all sequences in schema public to anon, authenticated;

-- Ensure RLS is enabled
alter table public.profiles enable row level security;
alter table public.food_scans enable row level security;
alter table public.food_diary enable row level security;
alter table public.nutrition_history enable row level security;

-- Recreate policies (safe/idempotent)
drop policy if exists "Profiles are viewable by owner" on public.profiles;
create policy "Profiles are viewable by owner" on public.profiles for select using (auth.uid() = id);
drop policy if exists "Profiles are insertable by owner" on public.profiles;
create policy "Profiles are insertable by owner" on public.profiles for insert with check (auth.uid() = id);
drop policy if exists "Profiles are updatable by owner" on public.profiles;
create policy "Profiles are updatable by owner" on public.profiles for update using (auth.uid() = id) with check (auth.uid() = id);

drop policy if exists "Users can view own scans" on public.food_scans;
create policy "Users can view own scans" on public.food_scans for select using (auth.uid() = user_id);
drop policy if exists "Users can insert own scans" on public.food_scans;
create policy "Users can insert own scans" on public.food_scans for insert with check (auth.uid() = user_id);
drop policy if exists "Users can update own scans" on public.food_scans;
create policy "Users can update own scans" on public.food_scans for update using (auth.uid() = user_id) with check (auth.uid() = user_id);
drop policy if exists "Users can delete own scans" on public.food_scans;
create policy "Users can delete own scans" on public.food_scans for delete using (auth.uid() = user_id);

drop policy if exists "Users can view own diary" on public.food_diary;
create policy "Users can view own diary" on public.food_diary for select using (auth.uid() = user_id);
drop policy if exists "Users can insert own diary" on public.food_diary;
create policy "Users can insert own diary" on public.food_diary for insert with check (auth.uid() = user_id);
drop policy if exists "Users can update own diary" on public.food_diary;
create policy "Users can update own diary" on public.food_diary for update using (auth.uid() = user_id) with check (auth.uid() = user_id);
drop policy if exists "Users can delete own diary" on public.food_diary;
create policy "Users can delete own diary" on public.food_diary for delete using (auth.uid() = user_id);

drop policy if exists "Users can view own nutrition history" on public.nutrition_history;
create policy "Users can view own nutrition history" on public.nutrition_history for select using (auth.uid() = user_id);
drop policy if exists "Users can insert own nutrition history" on public.nutrition_history;
create policy "Users can insert own nutrition history" on public.nutrition_history for insert with check (auth.uid() = user_id);
drop policy if exists "Users can update own nutrition history" on public.nutrition_history;
create policy "Users can update own nutrition history" on public.nutrition_history for update using (auth.uid() = user_id) with check (auth.uid() = user_id);
drop policy if exists "Users can delete own nutrition history" on public.nutrition_history;
create policy "Users can delete own nutrition history" on public.nutrition_history for delete using (auth.uid() = user_id);

-- Storage bucket/policies for images
insert into storage.buckets (id, name, public) values ('food-images', 'food-images', true) on conflict (id) do nothing;
drop policy if exists "Public read food images" on storage.objects;
create policy "Public read food images" on storage.objects for select using (bucket_id = 'food-images');
drop policy if exists "Users upload own food images" on storage.objects;
create policy "Users upload own food images" on storage.objects for insert with check (bucket_id = 'food-images' and auth.role() = 'authenticated' and (storage.foldername(name))[1] = auth.uid()::text);
drop policy if exists "Users update own food images" on storage.objects;
create policy "Users update own food images" on storage.objects for update using (bucket_id = 'food-images' and auth.uid()::text = (storage.foldername(name))[1]);
drop policy if exists "Users delete own food images" on storage.objects;
create policy "Users delete own food images" on storage.objects for delete using (bucket_id = 'food-images' and auth.uid()::text = (storage.foldername(name))[1]);
