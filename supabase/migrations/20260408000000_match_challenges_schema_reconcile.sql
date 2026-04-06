alter table if exists public.match_challenges
  add column if not exists match_id text references public.matches(id) on delete set null;

alter table if exists public.match_challenges
  add column if not exists bet_amount integer;

alter table if exists public.match_challenges
  add column if not exists message text;

alter table if exists public.match_challenges
  add column if not exists expires_at timestamptz;

alter table if exists public.match_challenges
  add column if not exists responded_at timestamptz;

update public.match_challenges
set bet_amount = 0
where bet_amount is null;

update public.match_challenges
set expires_at = now() + interval '5 minutes'
where expires_at is null;

alter table public.match_challenges
  alter column bet_amount set default 0,
  alter column bet_amount set not null,
  alter column expires_at set default (now() + interval '5 minutes'),
  alter column expires_at set not null;

do $$
begin
  if not exists (
    select 1
    from pg_constraint
    where conname = 'match_challenges_bet_amount_check'
      and conrelid = 'public.match_challenges'::regclass
  ) then
    alter table public.match_challenges
      add constraint match_challenges_bet_amount_check check (bet_amount >= 0);
  end if;
end $$;

do $$
begin
  if not exists (
    select 1
    from pg_constraint
    where conname = 'match_challenges_message_check'
      and conrelid = 'public.match_challenges'::regclass
  ) then
    alter table public.match_challenges
      add constraint match_challenges_message_check check (char_length(message) <= 200);
  end if;
end $$;

create index if not exists idx_match_challenges_challenger
  on public.match_challenges(challenger_id, status, created_at desc);

create index if not exists idx_match_challenges_challenged
  on public.match_challenges(challenged_id, status, created_at desc);

create index if not exists idx_match_challenges_pending
  on public.match_challenges(challenged_id, expires_at)
  where status = 'pending';
