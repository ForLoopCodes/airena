-- Drop match_challenges table, replaced by in-memory SSE challenge system
-- Removes table, indexes, and RLS policies for challenge functionality

do $$
begin
  if exists (select 1 from information_schema.tables where table_schema = 'public' and table_name = 'match_challenges') then
    drop policy if exists "Users can respond to challenges" on match_challenges;
    drop policy if exists "Users can create challenges" on match_challenges;
    drop policy if exists "Users can view own challenges" on match_challenges;
  end if;
end $$;
drop index if exists idx_match_challenges_challenger_status;
drop index if exists idx_match_challenges_challenged_status;
drop table if exists match_challenges;
