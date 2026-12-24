-- For a new, empty project. To upgrade an existing database, run apply_once.sql instead.
-- Service-role API calls bypass RLS. These policies protect the anon key.

create extension if not exists pgcrypto;
create extension if not exists vector;

create table if not exists organizations (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  join_code text unique,
  created_at timestamptz not null default now()
);

alter table organizations add column if not exists join_code text;
create unique index if not exists organizations_join_code_idx on organizations (join_code);

insert into organizations (id, name)
values ('00000000-0000-0000-0000-000000000001', 'ClearBill')
on conflict (id) do nothing;

create table if not exists profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  organization_id uuid not null references organizations(id),
  role text not null default 'employee' check (role in ('employee', 'admin')),
  email text,
  full_name text,
  membership_status text not null default 'pending' check (membership_status in ('pending', 'approved', 'rejected')),
  created_at timestamptz not null default now()
);

create table if not exists policies (
  id bigserial primary key,
  organization_id uuid not null references organizations(id),
  category text not null,
  max_amount numeric,
  currency text not null default 'USD',
  receipt_required boolean not null default false,
  blocked_vendors text[] not null default '{}',
  date_window_days integer,
  enabled boolean not null default true,
  created_at timestamptz not null default now()
);

insert into policies (
  id, organization_id, category, max_amount, currency,
  receipt_required, blocked_vendors, date_window_days
)
values
  (1, '00000000-0000-0000-0000-000000000001', 'general', 10000, 'USD', false, '{}', null),
  (2, '00000000-0000-0000-0000-000000000001', 'travel', 2000, 'USD', false, '{}', null),
  (3, '00000000-0000-0000-0000-000000000001', 'receipt', null, 'USD', true, '{}', null),
  (4, '00000000-0000-0000-0000-000000000001', 'meals', 50, 'USD', false, '{}', null),
  (5, '00000000-0000-0000-0000-000000000001', 'vendor', null, 'USD', false, array['cash only', 'off books'], null),
  (6, '00000000-0000-0000-0000-000000000001', 'date', null, 'USD', false, '{}', 365)
on conflict (id) do nothing;

select setval(
  pg_get_serial_sequence('policies', 'id'),
  greatest((select coalesce(max(id), 1) from policies), 1)
);

create table if not exists documents (
  id uuid primary key default gen_random_uuid(),
  user_id uuid,
  original_filename text,
  file_type text,
  file_hash text unique,
  cloudinary_url text,
  extracted_data jsonb not null default '{}'::jsonb,
  groq_response text,
  audit_result jsonb not null default '{}'::jsonb,
  is_compliant boolean not null default false,
  compliance_score double precision,
  status text not null default 'processing',
  created_at timestamptz not null default now()
);

alter table documents add column if not exists groq_response text;
alter table documents add column if not exists organization_id uuid references organizations(id);
alter table documents add column if not exists reviewed_by uuid;
alter table documents add column if not exists reviewed_at timestamptz;
alter table documents add column if not exists admin_notes text;
alter table documents add column if not exists ai_recommendation text;
alter table documents add column if not exists admin_overrode_ai boolean not null default false;
alter table documents add column if not exists extraction_confidence numeric;
alter table documents add column if not exists agent_trace jsonb not null default '[]'::jsonb;
alter table documents add column if not exists amount_original numeric;
alter table documents add column if not exists currency text;
alter table documents add column if not exists amount_usd numeric;
alter table documents add column if not exists embedding vector(1536);
alter table documents add column if not exists cloudinary_public_id text;
alter table documents add column if not exists cloudinary_resource_type text;

create table if not exists join_requests (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references profiles(id) on delete cascade,
  organization_id uuid not null references organizations(id),
  status text not null default 'pending' check (status in ('pending', 'approved', 'rejected')),
  created_at timestamptz not null default now()
);

create index if not exists join_requests_org_idx on join_requests (organization_id, status);

update organizations
set join_code = 'CLEAR01'
where id = '00000000-0000-0000-0000-000000000001' and join_code is null;

update documents set status = 'needs_review' where status = 'review';
update documents
set organization_id = '00000000-0000-0000-0000-000000000001'
where organization_id is null;

create table if not exists audit_events (
  id bigserial primary key,
  invoice_id uuid references documents(id) on delete cascade,
  actor uuid,
  action text not null,
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create index if not exists documents_org_idx on documents (organization_id);
create index if not exists documents_user_idx on documents (user_id);
create index if not exists documents_hash_idx on documents (file_hash);
create index if not exists documents_embedding_idx on documents using hnsw (embedding vector_cosine_ops);
create index if not exists audit_events_invoice_idx on audit_events (invoice_id);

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
  select organization_id from public.profiles
  where id = auth.uid() and (role = 'admin' or membership_status = 'approved')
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

alter table profiles enable row level security;
alter table join_requests enable row level security;
alter table documents enable row level security;
alter table policies enable row level security;
alter table audit_events enable row level security;
alter table organizations enable row level security;

drop policy if exists profiles_select_self on profiles;
create policy profiles_select_self on profiles
  for select using (id = auth.uid());

drop policy if exists join_requests_select_scope on join_requests;
create policy join_requests_select_scope on join_requests
  for select using (
    user_id = auth.uid()
    or (organization_id = public.request_org() and public.request_role() = 'admin')
  );

-- Only the backend (service role) writes membership.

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

drop policy if exists documents_update_admin on documents;
create policy documents_update_admin on documents
  for update using (
    organization_id = public.request_org()
    and public.request_role() = 'admin'
  );

drop policy if exists policies_select_org on policies;
create policy policies_select_org on policies
  for select using (organization_id = public.request_org());

drop policy if exists policies_update_admin on policies;
create policy policies_update_admin on policies
  for update using (
    organization_id = public.request_org()
    and public.request_role() = 'admin'
  );

drop policy if exists audit_events_select_scope on audit_events;
create policy audit_events_select_scope on audit_events
  for select using (
    exists (
      select 1 from documents d
      where d.id = audit_events.invoice_id
        and d.organization_id = public.request_org()
        and (d.user_id = auth.uid() or public.request_role() = 'admin')
    )
  );

grant usage on schema public to anon, authenticated, service_role;
grant select, insert, update, delete on all tables in schema public to anon, authenticated, service_role;
revoke all on join_requests from anon, authenticated;
grant select on join_requests to authenticated;
grant usage, select on all sequences in schema public to anon, authenticated, service_role;

create or replace function public.match_invoice_embeddings(
  query_embedding vector(1536),
  match_org uuid,
  exclude_id uuid,
  match_threshold float,
  match_count int
)
returns table (id uuid, similarity float)
language sql
stable
as $$
  select d.id, (1 - (d.embedding <=> query_embedding))::float as similarity
  from documents d
  where d.organization_id = match_org
    and d.id <> exclude_id
    and d.embedding is not null
    and (1 - (d.embedding <=> query_embedding)) >= match_threshold
  order by d.embedding <=> query_embedding
  limit match_count;
$$;

grant execute on function public.match_invoice_embeddings(vector, uuid, uuid, float, int) to anon, authenticated, service_role;

alter table profiles enable row level security;

drop policy if exists profiles_insert_self on profiles;

drop policy if exists documents_update_owner_processing on documents;
create policy documents_update_owner_processing on documents
  for update using (user_id = auth.uid() and status = 'processing')
  with check (user_id = auth.uid() and status in ('processing', 'needs_review'));

drop policy if exists audit_events_insert_scope on audit_events;
create policy audit_events_insert_scope on audit_events
  for insert with check (
    exists (
      select 1 from documents d
      where d.id = invoice_id
        and d.organization_id = public.request_org()
        and (d.user_id = auth.uid() or public.request_role() = 'admin')
    )
  );
