-- Prize pool: accumulates 50% of dev fees from money matches, paid weekly to top 3

create table if not exists prize_pool_ledger (
  id uuid primary key default gen_random_uuid(),
  amount_lamports bigint not null,
  source text not null,
  match_id text,
  tx_signature text,
  created_at timestamptz not null default now()
);

create table if not exists prize_pool_balance (
  id integer primary key default 1 check (id = 1),
  balance_lamports bigint not null default 0,
  updated_at timestamptz not null default now()
);

insert into prize_pool_balance (balance_lamports) values (0) on conflict do nothing;
