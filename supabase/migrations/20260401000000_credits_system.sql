create table if not exists users (
  id uuid primary key references auth.users(id) on delete cascade,
  email text not null unique,
  display_name text,
  avatar_url text,
  auth_provider text not null default 'email',
  wallet_address text unique,
  x_username text,
  referral_code text not null unique,
  referred_by_code text,
  affiliate_rewarded_milestones integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table users enable row level security;

drop policy if exists "Users can view own profile" on users;
create policy "Users can view own profile"
  on users for select
  using (auth.uid() = id);

drop policy if exists "Users can update own profile" on users;
create policy "Users can update own profile"
  on users for update
  using (auth.uid() = id);

drop policy if exists "Users can insert own profile" on users;
create policy "Users can insert own profile"
  on users for insert
  with check (auth.uid() = id);

create table if not exists admin_users (
  user_id uuid primary key references auth.users(id) on delete cascade,
  created_at timestamptz not null default now(),
  created_by uuid references auth.users(id)
);

alter table admin_users enable row level security;

drop policy if exists "Admins can view admin list" on admin_users;
create policy "Admins can view admin list"
  on admin_users for select
  using (
    auth.uid() = user_id
    or exists (select 1 from admin_users a where a.user_id = auth.uid())
  );

create table if not exists model_pricing (
  model text primary key,
  openrouter_input_per_million numeric(14, 6) not null default 0,
  openrouter_output_per_million numeric(14, 6) not null default 0,
  credits_per_match integer not null check (credits_per_match >= 0),
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  updated_by uuid references auth.users(id)
);

alter table model_pricing enable row level security;

drop policy if exists "Anyone can read model pricing" on model_pricing;
create policy "Anyone can read model pricing"
  on model_pricing for select
  using (true);

drop policy if exists "Admins can modify model pricing" on model_pricing;
create policy "Admins can modify model pricing"
  on model_pricing for all
  using (exists (select 1 from admin_users a where a.user_id = auth.uid()))
  with check (exists (select 1 from admin_users a where a.user_id = auth.uid()));

create table if not exists user_credits (
  user_id uuid primary key references auth.users(id) on delete cascade,
  balance integer not null default 0 check (balance >= 0),
  lifetime_earned integer not null default 0,
  lifetime_spent integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table user_credits enable row level security;

drop policy if exists "Users can view own credits" on user_credits;
create policy "Users can view own credits"
  on user_credits for select
  using (auth.uid() = user_id);

create table if not exists credit_transactions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  delta integer not null,
  balance_after integer not null check (balance_after >= 0),
  tx_type text not null check (
    tx_type in (
      'signup_bonus',
      'match_charge',
      'purchase',
      'affiliate_reward',
      'admin_award',
      'admin_deduct',
      'admin_reset'
    )
  ),
  reference text,
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  created_by uuid references auth.users(id)
);

create index if not exists idx_credit_transactions_user_created
  on credit_transactions(user_id, created_at desc);

create unique index if not exists idx_credit_transactions_purchase_ref
  on credit_transactions(tx_type, reference)
  where tx_type = 'purchase' and reference is not null;

alter table credit_transactions enable row level security;

drop policy if exists "Users can view own credit transactions" on credit_transactions;
create policy "Users can view own credit transactions"
  on credit_transactions for select
  using (auth.uid() = user_id);

create table if not exists affiliate_invites (
  id uuid primary key default gen_random_uuid(),
  inviter_user_id uuid not null references auth.users(id) on delete cascade,
  invite_code text not null,
  referred_user_id uuid not null references auth.users(id) on delete cascade,
  qualified boolean not null default false,
  qualified_at timestamptz,
  rewarded_milestones integer not null default 0,
  created_at timestamptz not null default now(),
  unique(referred_user_id)
);

create index if not exists idx_affiliate_invites_inviter
  on affiliate_invites(inviter_user_id, qualified, created_at desc);

alter table affiliate_invites enable row level security;

drop policy if exists "Users can view own affiliate relations" on affiliate_invites;
create policy "Users can view own affiliate relations"
  on affiliate_invites for select
  using (auth.uid() = inviter_user_id or auth.uid() = referred_user_id);

create table if not exists credit_system_config (
  key text primary key,
  value jsonb not null,
  updated_at timestamptz not null default now(),
  updated_by uuid references auth.users(id)
);

alter table credit_system_config enable row level security;

drop policy if exists "Anyone can read credit config" on credit_system_config;
create policy "Anyone can read credit config"
  on credit_system_config for select
  using (true);

drop policy if exists "Admins can modify credit config" on credit_system_config;
create policy "Admins can modify credit config"
  on credit_system_config for all
  using (exists (select 1 from admin_users a where a.user_id = auth.uid()))
  with check (exists (select 1 from admin_users a where a.user_id = auth.uid()));

create or replace function set_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

create or replace function make_referral_code(seed uuid)
returns text
language sql
immutable
as $$
  select upper(substr(replace(seed::text, '-', ''), 1, 10));
$$;

create or replace function ensure_user_credit_account(p_user_id uuid)
returns void
language plpgsql
security definer
as $$
begin
  insert into user_credits(user_id, balance, lifetime_earned, lifetime_spent)
  values (p_user_id, 0, 0, 0)
  on conflict (user_id) do nothing;
end;
$$;

create or replace function apply_credit_transaction(
  p_user_id uuid,
  p_delta integer,
  p_tx_type text,
  p_reference text default null,
  p_metadata jsonb default '{}'::jsonb,
  p_created_by uuid default null,
  p_allow_negative boolean default false
)
returns table(transaction_id uuid, new_balance integer)
language plpgsql
security definer
as $$
declare
  v_balance integer;
  v_new_balance integer;
  v_tx_id uuid;
begin
  perform ensure_user_credit_account(p_user_id);

  select balance
  into v_balance
  from user_credits
  where user_id = p_user_id
  for update;

  v_new_balance := v_balance + p_delta;

  if not p_allow_negative and v_new_balance < 0 then
    raise exception 'INSUFFICIENT_CREDITS';
  end if;

  update user_credits
  set
    balance = greatest(v_new_balance, 0),
    lifetime_earned = lifetime_earned + case when p_delta > 0 then p_delta else 0 end,
    lifetime_spent = lifetime_spent + case when p_delta < 0 then -p_delta else 0 end,
    updated_at = now()
  where user_id = p_user_id;

  insert into credit_transactions(user_id, delta, balance_after, tx_type, reference, metadata, created_by)
  values (p_user_id, p_delta, greatest(v_new_balance, 0), p_tx_type, p_reference, coalesce(p_metadata, '{}'::jsonb), p_created_by)
  returning id into v_tx_id;

  return query select v_tx_id, greatest(v_new_balance, 0);
end;
$$;

create or replace function on_auth_user_created()
returns trigger
language plpgsql
security definer
as $$
declare
  v_email text;
  v_name text;
  v_provider text;
  v_ref text;
begin
  v_email := coalesce(new.email, concat(new.id::text, '@placeholder.local'));
  v_name := split_part(v_email, '@', 1);
  v_provider := coalesce(new.raw_app_meta_data ->> 'provider', 'email');
  v_ref := make_referral_code(new.id);

  insert into users(id, email, display_name, auth_provider, referral_code)
  values (new.id, v_email, v_name, v_provider, v_ref)
  on conflict (id) do nothing;

  insert into user_credits(user_id, balance, lifetime_earned, lifetime_spent)
  values (new.id, 10, 10, 0)
  on conflict (user_id) do nothing;

  if not exists (
    select 1 from credit_transactions
    where user_id = new.id and tx_type = 'signup_bonus' and reference = 'auth_signup'
  ) then
    insert into credit_transactions(user_id, delta, balance_after, tx_type, reference, metadata, created_by)
    values (new.id, 10, 10, 'signup_bonus', 'auth_signup', '{}'::jsonb, new.id);
  end if;

  return new;
end;
$$;

drop trigger if exists trigger_set_updated_at_users on users;
create trigger trigger_set_updated_at_users
before update on users
for each row execute function set_updated_at();

drop trigger if exists trigger_set_updated_at_model_pricing on model_pricing;
create trigger trigger_set_updated_at_model_pricing
before update on model_pricing
for each row execute function set_updated_at();

drop trigger if exists trigger_set_updated_at_user_credits on user_credits;
create trigger trigger_set_updated_at_user_credits
before update on user_credits
for each row execute function set_updated_at();

drop trigger if exists trigger_auth_user_created on auth.users;
create trigger trigger_auth_user_created
after insert on auth.users
for each row execute function on_auth_user_created();

insert into credit_system_config(key, value)
values
  ('affiliate', '{"signupsPerCredit":5,"rewardCredits":1,"minimumPurchaseCredits":1}'::jsonb)
on conflict (key) do nothing;

insert into model_pricing(model, openrouter_input_per_million, openrouter_output_per_million, credits_per_match, is_active)
values
  ('nvidia/nemotron-3-nano-30b-a3b:free', 0, 0, 1, true),
  ('deepseek/deepseek-v3.2', 0.27, 1.1, 1, true),
  ('deepseek/deepseek-r1', 0.55, 2.19, 3, true),
  ('anthropic/claude-sonnet-4', 3, 15, 8, true),
  ('anthropic/claude-haiku-4', 0.8, 4, 4, true),
  ('openai/gpt-4o', 5, 15, 8, true),
  ('openai/gpt-4o-mini', 0.15, 0.6, 2, true),
  ('openai/o4-mini', 1.1, 4.4, 5, true),
  ('openai/o3-mini', 1.1, 4.4, 5, true),
  ('google/gemini-2.0-flash-001', 0.1, 0.4, 1, true),
  ('google/gemini-2.5-flash', 0.35, 1.05, 2, true)
on conflict (model) do nothing;

insert into users(id, email, display_name, auth_provider, referral_code)
select
  au.id,
  coalesce(au.email, concat(au.id::text, '@placeholder.local')),
  split_part(coalesce(au.email, au.id::text), '@', 1),
  coalesce(au.raw_app_meta_data ->> 'provider', 'email'),
  make_referral_code(au.id)
from auth.users au
left join users u on u.id = au.id
where u.id is null;

insert into user_credits(user_id, balance, lifetime_earned, lifetime_spent)
select u.id, 10, 10, 0
from users u
left join user_credits uc on uc.user_id = u.id
where uc.user_id is null;

insert into credit_transactions(user_id, delta, balance_after, tx_type, reference, metadata, created_by)
select u.id, 10, 10, 'signup_bonus', 'bootstrap_signup', '{}'::jsonb, u.id
from users u
where not exists (
  select 1 from credit_transactions ct
  where ct.user_id = u.id and ct.tx_type = 'signup_bonus'
);
