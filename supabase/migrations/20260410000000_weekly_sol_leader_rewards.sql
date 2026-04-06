create table if not exists weekly_reward_payouts (
  id uuid primary key default gen_random_uuid(),
  run_key text not null,
  month_key text not null,
  week_number integer not null,
  user_id uuid not null references auth.users(id) on delete cascade,
  rank integer not null check (rank in (1, 2, 3)),
  wins integer not null default 0,
  wallet_address text not null,
  reward_sol numeric(18, 6) not null,
  reward_lamports bigint not null,
  status text not null check (status in ('paid', 'failed', 'skipped')),
  tx_signature text,
  error text,
  metadata jsonb not null default '{}'::jsonb,
  processed_at timestamptz not null default now()
);

create unique index if not exists idx_weekly_reward_payouts_run_user
  on weekly_reward_payouts(run_key, user_id);

create index if not exists idx_weekly_reward_payouts_run
  on weekly_reward_payouts(run_key);

create index if not exists idx_weekly_reward_payouts_user
  on weekly_reward_payouts(user_id, processed_at desc);

alter table weekly_reward_payouts enable row level security;

drop policy if exists "Players can view own weekly reward payouts" on weekly_reward_payouts;
create policy "Players can view own weekly reward payouts"
  on weekly_reward_payouts for select
  using (auth.uid() = user_id);

drop policy if exists "Service role can manage weekly reward payouts" on weekly_reward_payouts;
create policy "Service role can manage weekly reward payouts"
  on weekly_reward_payouts for all
  using (auth.role() = 'service_role');

insert into credit_system_config(key, value)
values (
  'weekly_sol_rewards',
  '{"weekly":[0.2,0.1,0.05]}'::jsonb
)
on conflict (key) do nothing;
