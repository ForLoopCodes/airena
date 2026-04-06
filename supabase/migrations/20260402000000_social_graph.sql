alter table users add column if not exists bio text not null default '';
alter table users add column if not exists public_profile boolean not null default true;

create table if not exists user_follows (
  follower_id uuid not null references auth.users(id) on delete cascade,
  following_id uuid not null references auth.users(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (follower_id, following_id),
  check (follower_id <> following_id)
);

create index if not exists idx_user_follows_following on user_follows(following_id, created_at desc);
create index if not exists idx_user_follows_follower on user_follows(follower_id, created_at desc);

alter table user_follows enable row level security;

drop policy if exists "Anyone can view follows" on user_follows;
create policy "Anyone can view follows"
  on user_follows for select
  using (true);

drop policy if exists "Users can follow" on user_follows;
create policy "Users can follow"
  on user_follows for insert
  with check (auth.uid() = follower_id and follower_id <> following_id);

drop policy if exists "Users can unfollow" on user_follows;
create policy "Users can unfollow"
  on user_follows for delete
  using (auth.uid() = follower_id);

create table if not exists friend_requests (
  id uuid primary key default gen_random_uuid(),
  requester_id uuid not null references auth.users(id) on delete cascade,
  addressee_id uuid not null references auth.users(id) on delete cascade,
  status text not null default 'pending' check (status in ('pending', 'accepted', 'declined', 'cancelled')),
  message text,
  created_at timestamptz not null default now(),
  responded_at timestamptz,
  unique(requester_id, addressee_id),
  check (requester_id <> addressee_id)
);

create index if not exists idx_friend_requests_addressee_status
  on friend_requests(addressee_id, status, created_at desc);

create index if not exists idx_friend_requests_requester_status
  on friend_requests(requester_id, status, created_at desc);

alter table friend_requests enable row level security;

drop policy if exists "Users can view own friend requests" on friend_requests;
create policy "Users can view own friend requests"
  on friend_requests for select
  using (auth.uid() = requester_id or auth.uid() = addressee_id);

drop policy if exists "Users can create friend requests" on friend_requests;
create policy "Users can create friend requests"
  on friend_requests for insert
  with check (auth.uid() = requester_id and requester_id <> addressee_id and status = 'pending');

drop policy if exists "Users can respond friend requests" on friend_requests;
create policy "Users can respond friend requests"
  on friend_requests for update
  using (auth.uid() = requester_id or auth.uid() = addressee_id)
  with check (auth.uid() = requester_id or auth.uid() = addressee_id);
