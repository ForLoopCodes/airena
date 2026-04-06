create policy "Anyone can view active matches"
  on matches for select
  using (status in ('lobby', 'running'));
