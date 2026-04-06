-- Add Gemini Flash Lite as subsidized free model (0 credits — server pays via OPENROUTER_API_KEY)
insert into model_pricing(model, openrouter_input_per_million, openrouter_output_per_million, credits_per_match, is_active)
values
  ('google/gemini-2.5-flash-lite', 0.0, 0.0, 0, true)
on conflict (model) do update set
  credits_per_match = excluded.credits_per_match,
  is_active = excluded.is_active,
  updated_at = now();

-- Deactivate old free model
update model_pricing
set is_active = false, updated_at = now()
where model = 'nvidia/nemotron-3-super-120b-a12b';
