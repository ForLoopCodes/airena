-- Shared builds, voting, and chat tables for social features
-- Enables build sharing with friends, voting system, and real-time messaging

create table if not exists shared_builds (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users(id) on delete cascade,
  loadout_id uuid not null references loadouts(id) on delete cascade,
  title text not null check (char_length(title) between 1 and 100),
  description text not null default '' check (char_length(description) <= 500),
  visibility text not null default 'friends' check (visibility in ('public', 'friends', 'private')),
  vote_count integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_shared_builds_owner on shared_builds(owner_id, created_at desc);
create index if not exists idx_shared_builds_public on shared_builds(visibility, vote_count desc) where visibility = 'public';
create index if not exists idx_shared_builds_votes on shared_builds(vote_count desc);

alter table shared_builds enable row level security;

drop policy if exists "Anyone can view public builds" on shared_builds;
create policy "Anyone can view public builds"
  on shared_builds for select
  using (visibility = 'public' or owner_id = auth.uid());

drop policy if exists "Users can create builds" on shared_builds;
create policy "Users can create builds"
  on shared_builds for insert
  with check (auth.uid() = owner_id);

drop policy if exists "Users can update own builds" on shared_builds;
create policy "Users can update own builds"
  on shared_builds for update
  using (auth.uid() = owner_id);

drop policy if exists "Users can delete own builds" on shared_builds;
create policy "Users can delete own builds"
  on shared_builds for delete
  using (auth.uid() = owner_id);

create table if not exists build_votes (
  build_id uuid not null references shared_builds(id) on delete cascade,
  voter_id uuid not null references auth.users(id) on delete cascade,
  vote_type smallint not null check (vote_type in (1, -1)),
  created_at timestamptz not null default now(),
  primary key (build_id, voter_id)
);

create index if not exists idx_build_votes_build on build_votes(build_id);
create index if not exists idx_build_votes_voter on build_votes(voter_id);

alter table build_votes enable row level security;

drop policy if exists "Users can view votes" on build_votes;
create policy "Users can view votes"
  on build_votes for select
  using (true);

drop policy if exists "Users can vote" on build_votes;
create policy "Users can vote"
  on build_votes for insert
  with check (auth.uid() = voter_id);

drop policy if exists "Users can change vote" on build_votes;
create policy "Users can change vote"
  on build_votes for update
  using (auth.uid() = voter_id);

drop policy if exists "Users can remove vote" on build_votes;
create policy "Users can remove vote"
  on build_votes for delete
  using (auth.uid() = voter_id);

create or replace function update_build_vote_count()
returns trigger as $$
begin
  if tg_op = 'INSERT' then
    update shared_builds set vote_count = vote_count + new.vote_type, updated_at = now() where id = new.build_id;
  elsif tg_op = 'UPDATE' then
    update shared_builds set vote_count = vote_count - old.vote_type + new.vote_type, updated_at = now() where id = new.build_id;
  elsif tg_op = 'DELETE' then
    update shared_builds set vote_count = vote_count - old.vote_type, updated_at = now() where id = old.build_id;
  end if;
  return coalesce(new, old);
end;
$$ language plpgsql security definer;

drop trigger if exists trg_build_votes_count on build_votes;
create trigger trg_build_votes_count
  after insert or update or delete on build_votes
  for each row execute function update_build_vote_count();

create table if not exists chat_conversations (
  id uuid primary key default gen_random_uuid(),
  participant_a uuid not null references auth.users(id) on delete cascade,
  participant_b uuid not null references auth.users(id) on delete cascade,
  last_message_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  unique(participant_a, participant_b),
  check (participant_a < participant_b)
);

create index if not exists idx_chat_conversations_a on chat_conversations(participant_a, last_message_at desc);
create index if not exists idx_chat_conversations_b on chat_conversations(participant_b, last_message_at desc);

alter table chat_conversations enable row level security;

drop policy if exists "Users can view own conversations" on chat_conversations;
create policy "Users can view own conversations"
  on chat_conversations for select
  using (auth.uid() = participant_a or auth.uid() = participant_b);

drop policy if exists "Users can create conversations" on chat_conversations;
create policy "Users can create conversations"
  on chat_conversations for insert
  with check (auth.uid() = participant_a or auth.uid() = participant_b);

create table if not exists chat_messages (
  id uuid primary key default gen_random_uuid(),
  conversation_id uuid not null references chat_conversations(id) on delete cascade,
  sender_id uuid not null references auth.users(id) on delete cascade,
  content text not null check (char_length(content) between 1 and 2000),
  read_at timestamptz,
  created_at timestamptz not null default now()
);

create index if not exists idx_chat_messages_conversation on chat_messages(conversation_id, created_at desc);
create index if not exists idx_chat_messages_sender on chat_messages(sender_id, created_at desc);
create index if not exists idx_chat_messages_unread on chat_messages(conversation_id, read_at) where read_at is null;

alter table chat_messages enable row level security;

drop policy if exists "Users can view messages in own conversations" on chat_messages;
create policy "Users can view messages in own conversations"
  on chat_messages for select
  using (
    exists (
      select 1 from chat_conversations c
      where c.id = conversation_id
      and (c.participant_a = auth.uid() or c.participant_b = auth.uid())
    )
  );

drop policy if exists "Users can send messages to own conversations" on chat_messages;
create policy "Users can send messages to own conversations"
  on chat_messages for insert
  with check (
    auth.uid() = sender_id
    and exists (
      select 1 from chat_conversations c
      where c.id = conversation_id
      and (c.participant_a = auth.uid() or c.participant_b = auth.uid())
    )
  );

drop policy if exists "Users can mark messages as read" on chat_messages;
create policy "Users can mark messages as read"
  on chat_messages for update
  using (
    sender_id != auth.uid()
    and exists (
      select 1 from chat_conversations c
      where c.id = conversation_id
      and (c.participant_a = auth.uid() or c.participant_b = auth.uid())
    )
  );

create or replace function update_conversation_last_message()
returns trigger as $$
begin
  update chat_conversations set last_message_at = new.created_at where id = new.conversation_id;
  return new;
end;
$$ language plpgsql security definer;

drop trigger if exists trg_chat_message_timestamp on chat_messages;
create trigger trg_chat_message_timestamp
  after insert on chat_messages
  for each row execute function update_conversation_last_message();

create or replace function get_or_create_conversation(user_a uuid, user_b uuid)
returns uuid as $$
declare
  conv_id uuid;
  ordered_a uuid;
  ordered_b uuid;
begin
  if user_a < user_b then
    ordered_a := user_a;
    ordered_b := user_b;
  else
    ordered_a := user_b;
    ordered_b := user_a;
  end if;
  
  select id into conv_id from chat_conversations
  where participant_a = ordered_a and participant_b = ordered_b;
  
  if conv_id is null then
    insert into chat_conversations (participant_a, participant_b)
    values (ordered_a, ordered_b)
    returning id into conv_id;
  end if;
  
  return conv_id;
end;
$$ language plpgsql security definer;

create table if not exists match_challenges (
  id uuid primary key default gen_random_uuid(),
  challenger_id uuid not null references auth.users(id) on delete cascade,
  challenged_id uuid not null references auth.users(id) on delete cascade,
  status text not null default 'pending' check (status in ('pending', 'accepted', 'declined', 'expired', 'cancelled')),
  match_id text references matches(id) on delete set null,
  bet_amount integer not null default 0 check (bet_amount >= 0),
  message text check (char_length(message) <= 200),
  expires_at timestamptz not null default (now() + interval '5 minutes'),
  created_at timestamptz not null default now(),
  responded_at timestamptz,
  check (challenger_id <> challenged_id)
);

create index if not exists idx_match_challenges_challenger on match_challenges(challenger_id, status, created_at desc);
create index if not exists idx_match_challenges_challenged on match_challenges(challenged_id, status, created_at desc);
create index if not exists idx_match_challenges_pending on match_challenges(challenged_id, expires_at) where status = 'pending';

alter table match_challenges enable row level security;

drop policy if exists "Users can view own challenges" on match_challenges;
create policy "Users can view own challenges"
  on match_challenges for select
  using (auth.uid() = challenger_id or auth.uid() = challenged_id);

drop policy if exists "Users can create challenges" on match_challenges;
create policy "Users can create challenges"
  on match_challenges for insert
  with check (auth.uid() = challenger_id and challenger_id <> challenged_id);

drop policy if exists "Users can respond to challenges" on match_challenges;
create policy "Users can respond to challenges"
  on match_challenges for update
  using (auth.uid() = challenger_id or auth.uid() = challenged_id);
