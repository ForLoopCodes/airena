insert into credit_system_config(key, value)
values (
  'winner_rewards',
  '{"weekly":["150 Credits + Champion Banner","90 Credits + Elite Banner","50 Credits + Vanguard Banner"],"monthly":["600 Credits + Royal Crest","350 Credits + Imperial Crest","200 Credits + Knight Crest"]}'::jsonb
)
on conflict (key) do nothing;
