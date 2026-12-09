-- Staging review schema.
-- Organizations, profiles, and document records only.
-- Safe to run on an empty project. It does not drop existing tables or columns.

create extension if not exists pgcrypto;

create table if not exists organizations (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  created_at timestamptz not null default now()
);

insert into organizations (id, name)
values ('00000000-0000-0000-0000-000000000001', 'ClearBill')
on conflict (id) do nothing;

create table if not exists profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  organization_id uuid not null references organizations(id),
  role text not null default 'employee' check (role in ('employee', 'admin')),
  email text,
  created_at timestamptz not null default now()
);

create table if not exists documents (
  id uuid primary key default gen_random_uuid(),
  user_id uuid,
  organization_id uuid references organizations(id),
  original_filename text,
  file_type text,
  status text not null default 'uploaded',
  created_at timestamptz not null default now()
);

create index if not exists documents_org_idx on documents (organization_id);
create index if not exists documents_user_idx on documents (user_id);

create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.profiles (id, organization_id, role, email)
  values (
    new.id,
    '00000000-0000-0000-0000-000000000001',
    'employee',
    new.email
  )
  on conflict (id) do nothing;
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

create or replace function public.request_org()
returns uuid
language sql
stable
security definer
set search_path = public
as $$
  select organization_id from public.profiles where id = auth.uid()
$$;

create or replace function public.request_role()
returns text
language sql
stable
security definer
set search_path = public
as $$
  select role from public.profiles where id = auth.uid()
$$;

alter table organizations enable row level security;
alter table profiles enable row level security;
alter table documents enable row level security;

drop policy if exists profiles_select_self on profiles;
create policy profiles_select_self on profiles
  for select using (id = auth.uid());

drop policy if exists profiles_insert_self on profiles;
create policy profiles_insert_self on profiles
  for insert with check (id = auth.uid() and role = 'employee');

drop policy if exists organizations_select_member on organizations;
create policy organizations_select_member on organizations
  for select using (id = public.request_org());

drop policy if exists documents_select_scope on documents;
create policy documents_select_scope on documents
  for select using (
    organization_id = public.request_org()
    and (user_id = auth.uid() or public.request_role() = 'admin')
  );

drop policy if exists documents_insert_own on documents;
create policy documents_insert_own on documents
  for insert with check (
    user_id = auth.uid()
    and organization_id = public.request_org()
  );

grant usage on schema public to anon, authenticated, service_role;
grant select, insert, update, delete on organizations, profiles, documents to anon, authenticated, service_role;
