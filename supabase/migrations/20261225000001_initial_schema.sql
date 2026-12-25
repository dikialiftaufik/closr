-- Closr M1 Initial Schema: 18 tables, RLS isolation, immutable audit_logs, and private receipts bucket.
-- All money amounts are stored as bigint (IDR). All timestamps are UTC (timestamptz).

create extension if not exists pgcrypto;

-- ============================================================================
-- 1. CORE TABLES
-- ============================================================================

create table public.organizations (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  settings jsonb not null default jsonb_build_object(
    'markup_warn_pct', 10,
    'markup_red_pct', 20,
    'markup_min_diff_idr', 10000,
    'budget_info_pct', 80,
    'budget_warn_pct', 90,
    'budget_red_pct', 100,
    'min_confidence', 0.75,
    'high_value_threshold_idr', 1000000,
    'phash_max_distance', 8,
    'max_receipt_age_days', 30
  ),
  created_at timestamptz not null default now()
);

create table public.members (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.organizations(id) on delete restrict,
  user_id uuid not null references auth.users(id) on delete cascade,
  role text not null check (role in ('owner', 'finance')),
  full_name text not null,
  phone text,
  created_at timestamptz not null default now(),
  unique (org_id, user_id)
);

create index idx_members_user_id on public.members (user_id);
create index idx_members_org_id on public.members (org_id);

create table public.cost_centers (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.organizations(id) on delete restrict,
  type text not null check (type in ('trip', 'villa')),
  code text not null,
  name text not null,
  start_date date,
  end_date date,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  unique (org_id, code)
);

create index idx_cost_centers_org_id on public.cost_centers (org_id);

create table public.staff (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.organizations(id) on delete restrict,
  name text not null,
  phone text not null unique,
  active_cost_center_id uuid references public.cost_centers(id) on delete set null,
  consent_at timestamptz,
  is_active boolean not null default true,
  created_at timestamptz not null default now()
);

create index idx_staff_org_id on public.staff (org_id);

create table public.messages (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.organizations(id) on delete restrict,
  provider_message_id text not null unique,
  staff_id uuid references public.staff(id) on delete restrict,
  type text not null check (type in ('image', 'audio', 'text', 'document', 'unknown')),
  raw_caption text,
  processed_at timestamptz,
  created_at timestamptz not null default now()
);

create index idx_messages_org_id on public.messages (org_id);

create table public.vendors (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.organizations(id) on delete restrict,
  name text not null,
  normalized_name text not null,
  aliases text[] not null default '{}',
  created_at timestamptz not null default now(),
  unique (org_id, normalized_name)
);

create index idx_vendors_org_id on public.vendors (org_id);

create table public.coa (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.organizations(id) on delete restrict,
  code text not null,
  name text not null,
  category text not null,
  created_at timestamptz not null default now(),
  unique (org_id, code)
);

create index idx_coa_org_id on public.coa (org_id);

create table public.budgets (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.organizations(id) on delete restrict,
  cost_center_id uuid not null references public.cost_centers(id) on delete restrict,
  category text not null,
  month text check (month is null or month ~ '^\d{4}-(0[1-9]|1[0-2])$'),
  amount bigint not null check (amount >= 0),
  created_at timestamptz not null default now()
);

create unique index idx_budgets_unique_scope
  on public.budgets (org_id, cost_center_id, category, coalesce(month, ''));
create index idx_budgets_org_id on public.budgets (org_id);

create table public.receipts (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.organizations(id) on delete restrict,
  staff_id uuid references public.staff(id) on delete restrict,
  message_id uuid references public.messages(id) on delete restrict,
  cost_center_id uuid references public.cost_centers(id) on delete restrict,
  vendor_id uuid references public.vendors(id) on delete restrict,
  source text not null default 'whatsapp_image' check (
    source in (
      'whatsapp_image',
      'whatsapp_audio',
      'whatsapp_text',
      'telegram_image',
      'telegram_audio',
      'telegram_text',
      'manual'
    )
  ),
  receipt_number text,
  doc_date date,
  total_amount bigint check (total_amount is null or total_amount >= 0),
  category text,
  coa_code text,
  file_path text,
  file_sha256 text,
  image_phash text,
  extraction jsonb,
  confidence numeric(4, 3) check (confidence is null or (confidence >= 0 and confidence <= 1)),
  status text not null default 'received' check (
    status in (
      'received',
      'extracting',
      'auto_recorded',
      'needs_clarification',
      'needs_review',
      'approved',
      'rejected',
      'revision_requested',
      'failed'
    )
  ),
  flag text not null default 'green' check (flag in ('green', 'yellow', 'red')),
  duplicate_of uuid references public.receipts(id) on delete restrict,
  payment_method text check (
    payment_method is null or payment_method in ('cash', 'transfer', 'card', 'ewallet', 'other')
  ),
  updated_at timestamptz not null default now(),
  created_at timestamptz not null default now()
);

create index idx_receipts_org_status on public.receipts (org_id, status);
create index idx_receipts_org_flag on public.receipts (org_id, flag);
create index idx_receipts_org_sha256 on public.receipts (org_id, file_sha256);
create index idx_receipts_org_cc_date on public.receipts (org_id, cost_center_id, doc_date);
create index idx_receipts_org_vendor_date on public.receipts (org_id, vendor_id, doc_date);

create table public.receipt_items (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.organizations(id) on delete restrict,
  receipt_id uuid not null references public.receipts(id) on delete restrict,
  raw_name text not null,
  normalized_name text not null,
  qty numeric(12, 3) not null check (qty > 0),
  unit text not null default 'pcs',
  unit_price bigint not null check (unit_price >= 0),
  amount bigint not null check (amount >= 0),
  created_at timestamptz not null default now()
);

create index idx_receipt_items_org_receipt on public.receipt_items (org_id, receipt_id);

create table public.audit_findings (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.organizations(id) on delete restrict,
  receipt_id uuid not null references public.receipts(id) on delete restrict,
  rule_id text not null,
  severity text not null check (severity in ('info', 'yellow', 'red')),
  message text not null,
  evidence jsonb not null default '{}'::jsonb,
  can_staff_clarify boolean not null default false,
  created_at timestamptz not null default now()
);

create index idx_audit_findings_org_receipt on public.audit_findings (org_id, receipt_id);

create table public.reference_prices (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.organizations(id) on delete restrict,
  normalized_name text not null,
  unit text not null default 'pcs',
  price bigint not null check (price >= 0),
  valid_from date not null default current_date,
  created_at timestamptz not null default now()
);

create index idx_reference_prices_org_item on public.reference_prices (org_id, normalized_name, unit, valid_from desc);

create table public.audit_logs (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.organizations(id) on delete restrict,
  actor_id uuid,
  actor_type text not null check (actor_type in ('member', 'staff', 'system')),
  action text not null,
  entity_type text not null,
  entity_id uuid not null,
  before jsonb,
  after jsonb,
  reason text,
  created_at timestamptz not null default now()
);

create index idx_audit_logs_org_created on public.audit_logs (org_id, created_at desc);
create index idx_audit_logs_org_entity on public.audit_logs (org_id, entity_type, entity_id);

create table public.invoices (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.organizations(id) on delete restrict,
  cost_center_id uuid not null references public.cost_centers(id) on delete restrict,
  type text not null check (type in ('dp', 'settlement', 'addon')),
  client_name text not null,
  amount bigint not null check (amount >= 0),
  issued_date date not null,
  status text not null default 'draft' check (status in ('draft', 'approved', 'sent')),
  notes text,
  created_at timestamptz not null default now()
);

create index idx_invoices_org_cc on public.invoices (org_id, cost_center_id);

create table public.bank_transactions (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.organizations(id) on delete restrict,
  txn_date date not null,
  description text not null,
  debit bigint not null default 0 check (debit >= 0),
  credit bigint not null default 0 check (credit >= 0),
  balance bigint,
  import_batch text not null,
  created_at timestamptz not null default now()
);

create index idx_bank_transactions_org_date on public.bank_transactions (org_id, txn_date);

create table public.matches (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.organizations(id) on delete restrict,
  bank_transaction_id uuid not null references public.bank_transactions(id) on delete restrict,
  receipt_id uuid references public.receipts(id) on delete restrict,
  invoice_id uuid references public.invoices(id) on delete restrict,
  confirmed_by uuid references auth.users(id) on delete restrict,
  confirmed_at timestamptz,
  created_at timestamptz not null default now(),
  check (
    (receipt_id is not null and invoice_id is null)
    or (receipt_id is null and invoice_id is not null)
  )
);

create index idx_matches_org_bank_txn on public.matches (org_id, bank_transaction_id);

create table public.report_templates (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.organizations(id) on delete restrict,
  name text not null,
  file_path text not null,
  mapping jsonb not null default '{}'::jsonb,
  approved_by uuid references auth.users(id) on delete restrict,
  approved_at timestamptz,
  created_at timestamptz not null default now()
);

create index idx_report_templates_org_id on public.report_templates (org_id);

create table public.periods (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.organizations(id) on delete restrict,
  month text not null check (month ~ '^\d{4}-(0[1-9]|1[0-2])$'),
  status text not null default 'open' check (status in ('open', 'closed')),
  closed_by uuid references auth.users(id) on delete restrict,
  closed_at timestamptz,
  created_at timestamptz not null default now(),
  unique (org_id, month)
);

create index idx_periods_org_id on public.periods (org_id);

-- ============================================================================
-- 2. IMMUTABILITY & UPDATED_AT TRIGGERS
-- ============================================================================

create or replace function public.set_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

create trigger trg_receipts_updated_at
  before update on public.receipts
  for each row
  execute function public.set_updated_at();

-- T-16: audit_logs MUST NEVER be updated or deleted, even by privileged roles.
create or replace function public.prevent_audit_logs_mutation()
returns trigger
language plpgsql
as $$
begin
  raise exception 'audit_logs bersifat immutable dan tidak boleh diubah atau dihapus';
end;
$$;

create trigger trg_audit_logs_immutable
  before update or delete on public.audit_logs
  for each row
  execute function public.prevent_audit_logs_mutation();

-- Receipts must never be deleted (use status = 'rejected' instead).
create or replace function public.prevent_receipt_deletion()
returns trigger
language plpgsql
as $$
begin
  raise exception 'Nota tidak boleh dihapus; ubah status menjadi rejected';
end;
$$;

create trigger trg_receipts_no_delete
  before delete on public.receipts
  for each row
  execute function public.prevent_receipt_deletion();

-- ============================================================================
-- 3. RLS HELPER FUNCTIONS
-- ============================================================================

create or replace function public.is_org_member(target_org_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.members m
    where m.org_id = target_org_id
      and m.user_id = auth.uid()
  );
$$;

create or replace function public.is_org_owner(target_org_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.members m
    where m.org_id = target_org_id
      and m.user_id = auth.uid()
      and m.role = 'owner'
  );
$$;

revoke all on function public.is_org_member(uuid) from public;
grant execute on function public.is_org_member(uuid) to authenticated;

revoke all on function public.is_org_owner(uuid) from public;
grant execute on function public.is_org_owner(uuid) to authenticated;

-- ============================================================================
-- 4. ENABLE ROW LEVEL SECURITY ON ALL 18 TABLES
-- ============================================================================

alter table public.organizations enable row level security;
alter table public.members enable row level security;
alter table public.cost_centers enable row level security;
alter table public.staff enable row level security;
alter table public.messages enable row level security;
alter table public.vendors enable row level security;
alter table public.coa enable row level security;
alter table public.budgets enable row level security;
alter table public.receipts enable row level security;
alter table public.receipt_items enable row level security;
alter table public.audit_findings enable row level security;
alter table public.reference_prices enable row level security;
alter table public.audit_logs enable row level security;
alter table public.invoices enable row level security;
alter table public.bank_transactions enable row level security;
alter table public.matches enable row level security;
alter table public.report_templates enable row level security;
alter table public.periods enable row level security;

-- Enforce privileges: audit_logs is append-only; receipts cannot be deleted.
revoke update, delete, truncate on public.audit_logs from anon, authenticated;
revoke delete, truncate on public.receipts from anon, authenticated;
revoke delete, truncate on public.receipt_items from anon, authenticated;

-- ============================================================================
-- 5. RLS POLICIES (TENANT ISOLATION + ROLE ENFORCEMENT)
-- ============================================================================

-- organizations
create policy "organizations_select_member"
  on public.organizations for select
  to authenticated
  using (public.is_org_member(id));

create policy "organizations_update_owner"
  on public.organizations for update
  to authenticated
  using (public.is_org_owner(id))
  with check (public.is_org_owner(id));

-- members
create policy "members_select_member"
  on public.members for select
  to authenticated
  using (public.is_org_member(org_id));

create policy "members_insert_owner"
  on public.members for insert
  to authenticated
  with check (public.is_org_owner(org_id));

create policy "members_update_owner"
  on public.members for update
  to authenticated
  using (public.is_org_owner(org_id))
  with check (public.is_org_owner(org_id));

create policy "members_delete_owner"
  on public.members for delete
  to authenticated
  using (public.is_org_owner(org_id));

-- cost_centers
create policy "cost_centers_select_member"
  on public.cost_centers for select
  to authenticated
  using (public.is_org_member(org_id));

create policy "cost_centers_insert_owner"
  on public.cost_centers for insert
  to authenticated
  with check (public.is_org_owner(org_id));

create policy "cost_centers_update_owner"
  on public.cost_centers for update
  to authenticated
  using (public.is_org_owner(org_id))
  with check (public.is_org_owner(org_id));

-- staff
create policy "staff_select_member"
  on public.staff for select
  to authenticated
  using (public.is_org_member(org_id));

create policy "staff_insert_owner"
  on public.staff for insert
  to authenticated
  with check (public.is_org_owner(org_id));

create policy "staff_update_owner"
  on public.staff for update
  to authenticated
  using (public.is_org_owner(org_id))
  with check (public.is_org_owner(org_id));

-- messages
create policy "messages_select_member"
  on public.messages for select
  to authenticated
  using (public.is_org_member(org_id));

-- vendors
create policy "vendors_select_member"
  on public.vendors for select
  to authenticated
  using (public.is_org_member(org_id));

create policy "vendors_insert_member"
  on public.vendors for insert
  to authenticated
  with check (public.is_org_member(org_id));

create policy "vendors_update_member"
  on public.vendors for update
  to authenticated
  using (public.is_org_member(org_id))
  with check (public.is_org_member(org_id));

-- coa
create policy "coa_select_member"
  on public.coa for select
  to authenticated
  using (public.is_org_member(org_id));

create policy "coa_insert_owner"
  on public.coa for insert
  to authenticated
  with check (public.is_org_owner(org_id));

create policy "coa_update_owner"
  on public.coa for update
  to authenticated
  using (public.is_org_owner(org_id))
  with check (public.is_org_owner(org_id));

-- budgets (Owner only for write)
create policy "budgets_select_member"
  on public.budgets for select
  to authenticated
  using (public.is_org_member(org_id));

create policy "budgets_insert_owner"
  on public.budgets for insert
  to authenticated
  with check (public.is_org_owner(org_id));

create policy "budgets_update_owner"
  on public.budgets for update
  to authenticated
  using (public.is_org_owner(org_id))
  with check (public.is_org_owner(org_id));

create policy "budgets_delete_owner"
  on public.budgets for delete
  to authenticated
  using (public.is_org_owner(org_id));

-- receipts (no DELETE)
create policy "receipts_select_member"
  on public.receipts for select
  to authenticated
  using (public.is_org_member(org_id));

create policy "receipts_insert_member"
  on public.receipts for insert
  to authenticated
  with check (public.is_org_member(org_id));

create policy "receipts_update_member"
  on public.receipts for update
  to authenticated
  using (public.is_org_member(org_id))
  with check (public.is_org_member(org_id));

-- receipt_items (no DELETE)
create policy "receipt_items_select_member"
  on public.receipt_items for select
  to authenticated
  using (public.is_org_member(org_id));

create policy "receipt_items_insert_member"
  on public.receipt_items for insert
  to authenticated
  with check (public.is_org_member(org_id));

create policy "receipt_items_update_member"
  on public.receipt_items for update
  to authenticated
  using (public.is_org_member(org_id))
  with check (public.is_org_member(org_id));

-- audit_findings
create policy "audit_findings_select_member"
  on public.audit_findings for select
  to authenticated
  using (public.is_org_member(org_id));

create policy "audit_findings_insert_member"
  on public.audit_findings for insert
  to authenticated
  with check (public.is_org_member(org_id));

-- reference_prices (Owner only for write)
create policy "reference_prices_select_member"
  on public.reference_prices for select
  to authenticated
  using (public.is_org_member(org_id));

create policy "reference_prices_insert_owner"
  on public.reference_prices for insert
  to authenticated
  with check (public.is_org_owner(org_id));

create policy "reference_prices_update_owner"
  on public.reference_prices for update
  to authenticated
  using (public.is_org_owner(org_id))
  with check (public.is_org_owner(org_id));

create policy "reference_prices_delete_owner"
  on public.reference_prices for delete
  to authenticated
  using (public.is_org_owner(org_id));

-- audit_logs (SELECT + INSERT only)
create policy "audit_logs_select_member"
  on public.audit_logs for select
  to authenticated
  using (public.is_org_member(org_id));

create policy "audit_logs_insert_member"
  on public.audit_logs for insert
  to authenticated
  with check (public.is_org_member(org_id));

-- invoices
create policy "invoices_select_member"
  on public.invoices for select
  to authenticated
  using (public.is_org_member(org_id));

create policy "invoices_insert_member"
  on public.invoices for insert
  to authenticated
  with check (public.is_org_member(org_id));

create policy "invoices_update_member"
  on public.invoices for update
  to authenticated
  using (public.is_org_member(org_id))
  with check (public.is_org_member(org_id));

-- bank_transactions
create policy "bank_transactions_select_member"
  on public.bank_transactions for select
  to authenticated
  using (public.is_org_member(org_id));

create policy "bank_transactions_insert_member"
  on public.bank_transactions for insert
  to authenticated
  with check (public.is_org_member(org_id));

-- matches
create policy "matches_select_member"
  on public.matches for select
  to authenticated
  using (public.is_org_member(org_id));

create policy "matches_insert_member"
  on public.matches for insert
  to authenticated
  with check (public.is_org_member(org_id));

create policy "matches_update_member"
  on public.matches for update
  to authenticated
  using (public.is_org_member(org_id))
  with check (public.is_org_member(org_id));

create policy "matches_delete_member"
  on public.matches for delete
  to authenticated
  using (public.is_org_member(org_id));

-- report_templates
create policy "report_templates_select_member"
  on public.report_templates for select
  to authenticated
  using (public.is_org_member(org_id));

create policy "report_templates_insert_member"
  on public.report_templates for insert
  to authenticated
  with check (public.is_org_member(org_id));

create policy "report_templates_update_member"
  on public.report_templates for update
  to authenticated
  using (public.is_org_member(org_id))
  with check (public.is_org_member(org_id));

-- periods (Owner only for write)
create policy "periods_select_member"
  on public.periods for select
  to authenticated
  using (public.is_org_member(org_id));

create policy "periods_insert_owner"
  on public.periods for insert
  to authenticated
  with check (public.is_org_owner(org_id));

create policy "periods_update_owner"
  on public.periods for update
  to authenticated
  using (public.is_org_owner(org_id))
  with check (public.is_org_owner(org_id));

-- ============================================================================
-- 6. PRIVATE STORAGE BUCKET & RLS FOR RECEIPTS
-- Path convention: {org_id}/{yyyy-mm}/{receipt_id}.jpg
-- ============================================================================

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'receipts',
  'receipts',
  false,
  10485760,
  array[
    'image/jpeg',
    'image/png',
    'image/webp',
    'application/pdf',
    'audio/ogg',
    'audio/mpeg',
    'audio/mp4',
    'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
  ]
)
on conflict (id) do update
set
  public = excluded.public,
  file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

create policy "storage_receipts_select_member"
  on storage.objects for select
  to authenticated
  using (
    bucket_id = 'receipts'
    and (storage.foldername(name))[1] ~ '^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$'
    and public.is_org_member(((storage.foldername(name))[1])::uuid)
  );

create policy "storage_receipts_insert_member"
  on storage.objects for insert
  to authenticated
  with check (
    bucket_id = 'receipts'
    and (storage.foldername(name))[1] ~ '^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$'
    and public.is_org_member(((storage.foldername(name))[1])::uuid)
  );

create policy "storage_receipts_update_member"
  on storage.objects for update
  to authenticated
  using (
    bucket_id = 'receipts'
    and (storage.foldername(name))[1] ~ '^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$'
    and public.is_org_member(((storage.foldername(name))[1])::uuid)
  )
  with check (
    bucket_id = 'receipts'
    and (storage.foldername(name))[1] ~ '^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$'
    and public.is_org_member(((storage.foldername(name))[1])::uuid)
  );
