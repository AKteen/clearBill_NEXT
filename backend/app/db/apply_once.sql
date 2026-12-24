-- Run in the Supabase SQL editor. Safe to run more than once.
-- Membership is written only by the backend (service role). Signed-in users get
-- no insert or update access to profiles or join_requests.

begin;

alter table organizations add column if not exists join_code text;
create unique index if not exists organizations_join_code_idx on organizations (join_code);

update organizations
set join_code = 'CLEAR01'
where id = '00000000-0000-0000-0000-000000000001' and join_code is null;

alter table documents add column if not exists cloudinary_public_id text;
alter table documents add column if not exists cloudinary_resource_type text;

alter table profiles add column if not exists full_name text;
alter table profiles add column if not exists membership_status text;

update profiles p
set full_name = nullif(trim(u.raw_user_meta_data->>'full_name'), '')
from auth.users u
where u.id = p.id and p.full_name is null;

-- Keep decisions already made. Accounts older than the join flow stay approved,
-- anything else waits for an admin. The time matches services/membership.py.
update profiles p
set membership_status = case
  when p.role = 'admin' then 'approved'
  when u.raw_app_meta_data->>'membership_status' in ('pending', 'approved', 'rejected')
    then u.raw_app_meta_data->>'membership_status'
  when u.created_at < '2026-12-24 12:00:00+00' then 'approved'
  else 'pending'
end
from auth.users u
where u.id = p.id and p.membership_status is null;

alter table profiles alter column membership_status set default 'pending';
alter table profiles alter column membership_status set not null;
alter table profiles drop constraint if exists profiles_membership_status_check;
alter table profiles add constraint profiles_membership_status_check
  check (membership_status in ('pending', 'approved', 'rejected'));

create table if not exists join_requests (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references profiles(id) on delete cascade,
  organization_id uuid not null references organizations(id),
  status text not null default 'pending' check (status in ('pending', 'approved', 'rejected')),
  created_at timestamptz not null default now()
);

create index if not exists join_requests_org_idx on join_requests (organization_id, status);

insert into join_requests (user_id, organization_id)
select p.id, p.organization_id
from profiles p
where p.membership_status = 'pending'
  and not exists (
    select 1 from join_requests r where r.user_id = p.id and r.status = 'pending'
  );

create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.profiles (id, organization_id, role, email, full_name, membership_status)
  values (
    new.id,
    '00000000-0000-0000-0000-000000000001',
    'employee',
    new.email,
    nullif(trim(new.raw_user_meta_data->>'full_name'), ''),
    'pending'
  )
  on conflict (id) do nothing;
  return new;
end;
$$;

-- The document, policy, and organization rules all use request_org(). Returning
-- null for unapproved employees blocks them from the tables directly too.
create or replace function public.request_org()
returns uuid
language sql
stable
security definer
set search_path = public
as $$
  select organization_id from public.profiles
  where id = auth.uid() and (role = 'admin' or membership_status = 'approved')
$$;

drop policy if exists profiles_insert_self on profiles;

alter table join_requests enable row level security;

drop policy if exists join_requests_insert_self on join_requests;
drop policy if exists join_requests_update_admin on join_requests;
drop policy if exists join_requests_select_scope on join_requests;
create policy join_requests_select_scope on join_requests
  for select using (
    user_id = auth.uid()
    or (organization_id = public.request_org() and public.request_role() = 'admin')
  );

revoke all on join_requests from anon, authenticated;
grant select on join_requests to authenticated;
grant select, insert, update, delete on join_requests to service_role;

notify pgrst, 'reload schema';

commit;
