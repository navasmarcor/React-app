-- React App: free and bought helper questions for each account.
-- Every account gets a few free questions (HELPER_FREE in the app-helper function, default 6).
-- After that, each question uses one from a pack the person bought with Stripe.
-- Run supabase/migrations/0004_app_helper.sql first, then paste this whole file into
-- Supabase > SQL Editor and press Run. It is safe to run twice.

create table if not exists public.helper_credits (
  user_id uuid primary key references auth.users (id) on delete cascade,
  free_used integer not null default 0 check (free_used >= 0),
  paid_left integer not null default 0 check (paid_left >= 0),
  updated_at timestamptz not null default now()
);

-- One row per finished Stripe payment. The Stripe Checkout id is the key, so a payment that
-- Stripe reports twice is only counted once.
create table if not exists public.helper_purchases (
  id text primary key,
  user_id uuid not null references auth.users (id) on delete cascade,
  questions integer not null check (questions > 0),
  amount_cents integer not null,
  currency text not null,
  created_at timestamptz not null default now()
);

alter table public.helper_credits enable row level security;
alter table public.helper_purchases enable row level security;

-- People can see their own question count and purchases. Only the server functions change them.
drop policy if exists "Read own helper credits" on public.helper_credits;
create policy "Read own helper credits" on public.helper_credits
  for select to authenticated using (user_id = (select auth.uid()));
drop policy if exists "Read own helper purchases" on public.helper_purchases;
create policy "Read own helper purchases" on public.helper_purchases
  for select to authenticated using (user_id = (select auth.uid()));

-- Uses one question: a free one while any are left, then a bought one.
-- Returns 'free', 'paid', or null when there are none left. Done in one step so that two
-- questions sent at once can't both use the last one.
create or replace function public.helper_take_question(p_user uuid, p_free integer)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  c public.helper_credits;
begin
  insert into public.helper_credits (user_id) values (p_user) on conflict (user_id) do nothing;
  select * into c from public.helper_credits where user_id = p_user for update;
  if c.free_used < p_free then
    update public.helper_credits set free_used = free_used + 1, updated_at = now() where user_id = p_user;
    return 'free';
  elsif c.paid_left > 0 then
    update public.helper_credits set paid_left = paid_left - 1, updated_at = now() where user_id = p_user;
    return 'paid';
  end if;
  return null;
end;
$$;

-- Gives a question back when the helper could not answer it.
create or replace function public.helper_give_back(p_user uuid, p_kind text)
returns void
language sql
security definer
set search_path = ''
as $$
  update public.helper_credits
  set free_used = case when p_kind = 'free' then greatest(free_used - 1, 0) else free_used end,
      paid_left = case when p_kind = 'paid' then paid_left + 1 else paid_left end,
      updated_at = now()
  where user_id = p_user;
$$;

-- Adds a bought pack, once per Stripe payment. Returns false if this payment was already counted.
create or replace function public.helper_add_pack(p_id text, p_user uuid, p_questions integer, p_cents integer, p_currency text)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.helper_purchases (id, user_id, questions, amount_cents, currency)
  values (p_id, p_user, p_questions, p_cents, p_currency)
  on conflict (id) do nothing;
  if not found then
    return false;
  end if;
  insert into public.helper_credits (user_id, paid_left) values (p_user, p_questions)
  on conflict (user_id) do update set paid_left = public.helper_credits.paid_left + excluded.paid_left, updated_at = now();
  return true;
end;
$$;

-- Only the server functions (service role) may call these.
revoke all on function public.helper_take_question(uuid, integer) from public, anon, authenticated;
revoke all on function public.helper_give_back(uuid, text) from public, anon, authenticated;
revoke all on function public.helper_add_pack(text, uuid, integer, integer, text) from public, anon, authenticated;
grant execute on function public.helper_take_question(uuid, integer) to service_role;
grant execute on function public.helper_give_back(uuid, text) to service_role;
grant execute on function public.helper_add_pack(text, uuid, integer, integer, text) to service_role;
