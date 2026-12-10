-- React App: proof of grades and test scores, so coaches can trust what they read.
-- Paste this whole file into Supabase > SQL Editor and press Run. It is safe to run more than once.
--
-- 1. Athletes upload their transcript and SAT score report to a private "proofs" folder.
--    Coaches open them only through short-lived links made by the verify-academics function.
-- 2. Athletes ask their school counselor to confirm their GPA and SAT. The counselor answers from
--    a one-time link. Only the verify-academics function can write these rows, so an athlete
--    cannot mark their own grades as verified.

create table if not exists public.verifications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  -- SHA-256 of the one-time link sent to the counselor. The link itself is never stored.
  token_hash text unique not null,
  counselor_name text not null,
  counselor_email text not null,
  lang text not null default 'en',
  -- What the counselor was asked to confirm, copied from the saved profile when the request was sent.
  athlete_name text not null default '',
  school text not null default '',
  gpa text not null default '',
  scale text not null default 'us',
  sat text not null default '',
  status text not null default 'pending' check (status in ('pending', 'confirmed', 'rejected')),
  gpa_ok boolean,
  sat_ok boolean,
  note text,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null default now() + interval '14 days',
  answered_at timestamptz
);

create index if not exists verifications_user_created on public.verifications (user_id, created_at desc);

alter table public.verifications enable row level security;

-- Athletes can read their own requests to see the answer. There is no insert or update policy on purpose.
drop policy if exists "Athletes read their own verifications" on public.verifications;
create policy "Athletes read their own verifications" on public.verifications
  for select to authenticated using ((select auth.uid()) = user_id);

-- Proof documents: private. Each athlete has a folder named after their user id,
-- holding at most "transcript" and "sat".
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('proofs', 'proofs', false, 10485760, array['application/pdf', 'image/jpeg', 'image/png', 'image/webp', 'image/heic'])
on conflict (id) do nothing;

drop policy if exists "Athletes add their own proofs" on storage.objects;
create policy "Athletes add their own proofs" on storage.objects
  for insert to authenticated
  with check (
    bucket_id = 'proofs'
    and (storage.foldername(name))[1] = (select auth.uid())::text
    and storage.filename(name) in ('transcript', 'sat')
  );

drop policy if exists "Athletes replace their own proofs" on storage.objects;
create policy "Athletes replace their own proofs" on storage.objects
  for update to authenticated
  using (bucket_id = 'proofs' and (storage.foldername(name))[1] = (select auth.uid())::text)
  with check (
    bucket_id = 'proofs'
    and (storage.foldername(name))[1] = (select auth.uid())::text
    and storage.filename(name) in ('transcript', 'sat')
  );

drop policy if exists "Athletes see their own proofs" on storage.objects;
create policy "Athletes see their own proofs" on storage.objects
  for select to authenticated
  using (bucket_id = 'proofs' and (storage.foldername(name))[1] = (select auth.uid())::text);

drop policy if exists "Athletes remove their own proofs" on storage.objects;
create policy "Athletes remove their own proofs" on storage.objects
  for delete to authenticated
  using (bucket_id = 'proofs' and (storage.foldername(name))[1] = (select auth.uid())::text);

-- The coach page now also gets the latest counselor confirmation and which proofs exist.
-- These come from tables the athlete cannot write, never from the athlete's own profile data.
create or replace function public.get_public_profile(p_slug text)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'slug', p.slug,
    'role', p.role,
    'data', p.data,
    'verification', (
      select jsonb_build_object(
        'counselor', v.counselor_name,
        'domain', split_part(v.counselor_email, '@', 2),
        'school', v.school,
        'gpa', case when v.gpa_ok then v.gpa end,
        'scale', v.scale,
        'sat', case when v.sat_ok then v.sat end,
        'at', v.answered_at
      )
      from public.verifications v
      where v.user_id = p.id and v.status = 'confirmed'
      order by v.answered_at desc
      limit 1
    ),
    'proofs', jsonb_build_object(
      'transcript', exists (select 1 from storage.objects o where o.bucket_id = 'proofs' and o.name = p.id::text || '/transcript'),
      'sat', exists (select 1 from storage.objects o where o.bucket_id = 'proofs' and o.name = p.id::text || '/sat')
    )
  )
  from public.profiles p
  where p.slug = p_slug and p.is_public;
$$;

revoke all on function public.get_public_profile(text) from public;
grant execute on function public.get_public_profile(text) to anon, authenticated;
