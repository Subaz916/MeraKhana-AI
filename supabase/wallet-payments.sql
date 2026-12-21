begin;

create extension if not exists pgcrypto;

create table if not exists public.wallet_deposits (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  order_ref text not null unique,
  amount_pkr numeric(12,2) not null check (amount_pkr >= 100 and amount_pkr <= 1500),
  payment_method text not null,
  account_id text,
  account_number text,
  account_title text,
  status text not null default 'pending' check (status in ('pending','verified','rejected','failed')),
  window_start timestamptz,
  window_end timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  verified_at timestamptz,
  verified_by text,
  note text
);

alter table public.wallet_deposits
  add column if not exists order_ref text,
  add column if not exists amount_pkr numeric(12,2) not null default 100,
  add column if not exists payment_method text not null default 'Manual wallet',
  add column if not exists account_id text,
  add column if not exists account_number text,
  add column if not exists account_title text,
  add column if not exists status text not null default 'pending',
  add column if not exists window_start timestamptz,
  add column if not exists window_end timestamptz,
  add column if not exists created_at timestamptz not null default now(),
  add column if not exists updated_at timestamptz not null default now(),
  add column if not exists verified_at timestamptz,
  add column if not exists verified_by text,
  add column if not exists note text;

create table if not exists public.wallet_plan_payments (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  order_ref text not null unique,
  plan_id text,
  plan_name text,
  cycle text not null default 'monthly',
  amount_pkr numeric(12,2) not null check (amount_pkr > 0),
  status text not null default 'verified',
  created_at timestamptz not null default now()
);

alter table public.wallet_plan_payments
  add column if not exists order_ref text,
  add column if not exists plan_id text,
  add column if not exists plan_name text,
  add column if not exists cycle text not null default 'monthly',
  add column if not exists amount_pkr numeric(12,2) not null default 0,
  add column if not exists status text not null default 'verified',
  add column if not exists created_at timestamptz not null default now();

create unique index if not exists idx_wallet_deposits_order_ref on public.wallet_deposits (order_ref);
create index if not exists idx_wallet_deposits_user_created on public.wallet_deposits (user_id, created_at desc);
create unique index if not exists idx_wallet_plan_payments_order_ref on public.wallet_plan_payments (order_ref);
create index if not exists idx_wallet_plan_payments_user_created on public.wallet_plan_payments (user_id, created_at desc);

create or replace function public.wallet_payments_set_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

drop trigger if exists set_wallet_deposits_updated_at on public.wallet_deposits;
create trigger set_wallet_deposits_updated_at before update on public.wallet_deposits
for each row execute function public.wallet_payments_set_updated_at();

create or replace function public.spend_wallet_balance(
  p_user_id uuid,
  p_order_ref text,
  p_amount numeric,
  p_plan_id text default null,
  p_plan_name text default null,
  p_cycle text default 'monthly'
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_amount numeric := round(coalesce(p_amount, 0), 2);
  v_balance numeric;
  v_reference text;
  v_existing uuid;
begin
  if p_user_id is null or p_order_ref is null or btrim(p_order_ref) = '' or v_amount <= 0 then
    return jsonb_build_object('ok', false, 'status', 'invalid_request');
  end if;

  perform pg_advisory_xact_lock(hashtext(p_order_ref)::bigint);

  select id into v_existing
  from public.wallet_plan_payments
  where user_id = p_user_id and order_ref = p_order_ref
  limit 1;

  if v_existing is not null then
    select balance_pkr into v_balance from public.wallets where user_id = p_user_id;
    return jsonb_build_object(
      'ok', true,
      'status', 'already_paid',
      'balance_pkr', coalesce(v_balance, 0),
      'transaction_reference', 'wallet_plan_payment:' || p_order_ref
    );
  end if;

  insert into public.wallets (user_id)
  values (p_user_id)
  on conflict (user_id) do nothing;

  select balance_pkr into v_balance
  from public.wallets
  where user_id = p_user_id
  for update;

  if coalesce(v_balance, 0) < v_amount then
    return jsonb_build_object(
      'ok', false,
      'status', 'insufficient_funds',
      'balance_pkr', coalesce(v_balance, 0),
      'required_pkr', v_amount
    );
  end if;

  update public.wallets
  set balance_pkr = balance_pkr - v_amount,
      updated_at = now()
  where user_id = p_user_id
  returning balance_pkr into v_balance;

  v_reference := 'wallet_plan_payment:' || p_order_ref;

  insert into public.wallet_transactions (
    user_id, type, amount_pkr, title, note, status, meta, reference_key, created_at
  )
  values (
    p_user_id, 'debit', -v_amount, 'Plan payment',
    coalesce(p_plan_name, 'Plan') || ' (' || coalesce(p_cycle, 'monthly') || ') paid from wallet (20% wallet discount)',
    'completed',
    jsonb_build_object(
      'source', 'wallet_payment',
      'order_ref', p_order_ref,
      'plan_id', p_plan_id,
      'plan_name', p_plan_name,
      'cycle', p_cycle
    ),
    v_reference,
    now()
  )
  on conflict (user_id, reference_key) where reference_key is not null do nothing;

  insert into public.wallet_plan_payments (
    user_id, order_ref, plan_id, plan_name, cycle, amount_pkr, status, created_at
  )
  values (
    p_user_id, p_order_ref, p_plan_id, p_plan_name, coalesce(p_cycle, 'monthly'), v_amount, 'verified', now()
  );

  return jsonb_build_object(
    'ok', true,
    'status', 'verified',
    'balance_pkr', coalesce(v_balance, 0),
    'amount_pkr', v_amount,
    'transaction_reference', v_reference
  );
end;
$$;

create or replace function public.apply_wallet_deposit(
  p_deposit_id uuid,
  p_user_id uuid,
  p_status text,
  p_verified_by text default null,
  p_note text default null
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_deposit public.wallet_deposits%rowtype;
  v_balance numeric;
  v_reference text;
  v_status text := lower(btrim(coalesce(p_status, '')));
begin
  if p_deposit_id is null or p_user_id is null then
    return jsonb_build_object('ok', false, 'status', 'invalid_request');
  end if;

  perform pg_advisory_xact_lock(hashtext(p_deposit_id::text)::bigint);

  select * into v_deposit
  from public.wallet_deposits
  where id = p_deposit_id and user_id = p_user_id
  for update;

  if not found then
    return jsonb_build_object('ok', false, 'status', 'deposit_not_found');
  end if;

  if v_deposit.status <> 'pending' then
    return jsonb_build_object('ok', false, 'status', 'already_processed', 'deposit_status', v_deposit.status);
  end if;

  if v_status not in ('verified', 'rejected') then
    return jsonb_build_object('ok', false, 'status', 'invalid_status');
  end if;

  if v_status = 'rejected' then
    update public.wallet_deposits
    set status = 'rejected',
        note = coalesce(p_note, note),
        verified_by = coalesce(p_verified_by, verified_by),
        updated_at = now()
    where id = p_deposit_id and user_id = p_user_id;
    return jsonb_build_object('ok', true, 'status', 'rejected', 'amount_pkr', v_deposit.amount_pkr);
  end if;

  update public.wallet_deposits
  set status = 'verified',
      verified_at = now(),
      verified_by = coalesce(p_verified_by, verified_by),
      note = coalesce(p_note, note),
      updated_at = now()
  where id = p_deposit_id and user_id = p_user_id;

  insert into public.wallets (user_id)
  values (p_user_id)
  on conflict (user_id) do nothing;

  update public.wallets
  set balance_pkr = balance_pkr + v_deposit.amount_pkr,
      updated_at = now()
  where user_id = p_user_id
  returning balance_pkr into v_balance;

  v_reference := 'wallet_deposit:' || v_deposit.order_ref;

  insert into public.wallet_transactions (
    user_id, type, amount_pkr, title, note, status, meta, reference_key, created_at
  )
  values (
    p_user_id, 'credit', v_deposit.amount_pkr, 'Wallet deposit',
    coalesce(p_note, 'Deposit via ' || coalesce(v_deposit.payment_method, 'manual payment')),
    'completed',
    jsonb_build_object(
      'source', 'wallet_deposit',
      'order_ref', v_deposit.order_ref,
      'deposit_id', p_deposit_id,
      'payment_method', v_deposit.payment_method,
      'verified_by', coalesce(p_verified_by, null)
    ),
    v_reference,
    now()
  )
  on conflict (user_id, reference_key) where reference_key is not null do nothing;

  return jsonb_build_object(
    'ok', true,
    'status', 'verified',
    'amount_pkr', v_deposit.amount_pkr,
    'balance_pkr', coalesce(v_balance, 0),
    'transaction_reference', v_reference
  );
end;
$$;

revoke all on function public.spend_wallet_balance(uuid, text, numeric, text, text, text) from public, anon, authenticated;
revoke all on function public.apply_wallet_deposit(uuid, uuid, text, text, text) from public, anon, authenticated;
grant execute on function public.spend_wallet_balance(uuid, text, numeric, text, text, text) to service_role;
grant execute on function public.apply_wallet_deposit(uuid, uuid, text, text, text) to service_role;

alter table public.wallet_deposits enable row level security;
alter table public.wallet_plan_payments enable row level security;

revoke all on table public.wallet_deposits from anon;
revoke all on table public.wallet_plan_payments from anon;
revoke insert, update, delete on table public.wallet_deposits from authenticated;
revoke insert, update, delete on table public.wallet_plan_payments from authenticated;
grant usage on schema public to service_role;
grant all on table public.wallet_deposits to service_role;
grant all on table public.wallet_plan_payments to service_role;
grant select on table public.wallet_deposits to authenticated;
grant select on table public.wallet_plan_payments to authenticated;

do $$
begin
  if not exists (select 1 from pg_policies where schemaname='public' and tablename='wallet_deposits' and policyname='wallet_deposits_select_own') then
    create policy wallet_deposits_select_own on public.wallet_deposits for select to authenticated using (auth.uid() = user_id);
  end if;
  if not exists (select 1 from pg_policies where schemaname='public' and tablename='wallet_plan_payments' and policyname='wallet_plan_payments_select_own') then
    create policy wallet_plan_payments_select_own on public.wallet_plan_payments for select to authenticated using (auth.uid() = user_id);
  end if;
  if to_regclass('public.profiles') is not null then
    drop policy if exists wallet_deposits_admin_select on public.wallet_deposits;
    create policy wallet_deposits_admin_select on public.wallet_deposits for select to authenticated
    using (exists (select 1 from public.profiles p where p.id = auth.uid() and p.role = 'admin'));
    drop policy if exists wallet_plan_payments_admin_select on public.wallet_plan_payments;
    create policy wallet_plan_payments_admin_select on public.wallet_plan_payments for select to authenticated
    using (exists (select 1 from public.profiles p where p.id = auth.uid() and p.role = 'admin'));
  end if;
end $$;

commit;
