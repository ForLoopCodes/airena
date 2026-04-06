-- Harden auth trigger to prevent signup failures from profile collisions.
-- Ensure public schema usage and resilient credit writes for onboarding.
create or replace function public.on_auth_user_created()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_email text;
  v_name text;
  v_provider text;
  v_ref text;
  v_x_username text;
  v_avatar_url text;
  v_bonus_balance integer;
begin
  v_email := coalesce(nullif(trim(new.email), ''), concat(new.id::text, '@placeholder.local'));
  if exists (
    select 1
    from public.users u
    where u.email = v_email and u.id <> new.id
  ) then
    v_email := concat(new.id::text, '@placeholder.local');
  end if;

  v_x_username := nullif(trim(coalesce(new.raw_user_meta_data ->> 'user_name', '')), '');
  v_avatar_url := nullif(trim(coalesce(new.raw_user_meta_data ->> 'avatar_url', '')), '');
  v_name := coalesce(
    nullif(trim(coalesce(new.raw_user_meta_data ->> 'full_name', new.raw_user_meta_data ->> 'name', v_x_username, '')), ''),
    split_part(v_email, '@', 1)
  );
  v_provider := coalesce(new.raw_app_meta_data ->> 'provider', 'email');
  v_ref := public.make_referral_code(new.id);

  insert into public.users(id, email, display_name, auth_provider, referral_code, avatar_url, x_username)
  values (new.id, v_email, v_name, v_provider, v_ref, v_avatar_url, v_x_username)
  on conflict (id) do update
  set
    email = excluded.email,
    display_name = coalesce(public.users.display_name, excluded.display_name),
    auth_provider = excluded.auth_provider,
    avatar_url = coalesce(public.users.avatar_url, excluded.avatar_url),
    x_username = coalesce(public.users.x_username, excluded.x_username),
    updated_at = now();

  perform public.ensure_user_credit_account(new.id);

  if not exists (
    select 1
    from public.credit_transactions ct
    where ct.user_id = new.id and ct.tx_type = 'signup_bonus' and ct.reference = 'auth_signup'
  ) then
    update public.user_credits
    set
      balance = balance + 10,
      lifetime_earned = lifetime_earned + 10,
      updated_at = now()
    where user_id = new.id
    returning balance into v_bonus_balance;

    insert into public.credit_transactions(user_id, delta, balance_after, tx_type, reference, metadata, created_by)
    values (new.id, 10, coalesce(v_bonus_balance, 10), 'signup_bonus', 'auth_signup', '{}'::jsonb, new.id);
  end if;

  return new;
exception
  when others then
    raise warning 'on_auth_user_created failed for %: %', new.id, sqlerrm;
    return new;
end;
$$;