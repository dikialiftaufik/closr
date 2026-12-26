-- Closr M6 Period Lock (F15): prevent mutations on receipts, invoices,
-- bank_transactions, matches, and monthly budgets belonging to a closed period.

create or replace function public.is_period_closed(
  target_org_id uuid,
  target_month text
)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.periods p
    where p.org_id = target_org_id
      and p.month = target_month
      and p.status = 'closed'
  );
$$;

revoke all on function public.is_period_closed(uuid, text) from public;
grant execute on function public.is_period_closed(uuid, text) to authenticated;

create or replace function public.enforce_receipt_period_open()
returns trigger
language plpgsql
as $$
declare
  old_month text;
  new_month text;
begin
  if tg_op = 'UPDATE' and old.doc_date is not null then
    old_month := to_char(old.doc_date, 'YYYY-MM');
    if public.is_period_closed(old.org_id, old_month) then
      raise exception 'Periode % sudah ditutup dan terkunci; nota tidak dapat diubah', old_month;
    end if;
  end if;

  if new.doc_date is not null then
    new_month := to_char(new.doc_date, 'YYYY-MM');
    if public.is_period_closed(new.org_id, new_month) then
      raise exception 'Periode % sudah ditutup dan terkunci; nota tidak dapat disimpan pada periode tersebut', new_month;
    end if;
  end if;

  return new;
end;
$$;

drop trigger if exists trg_receipts_period_lock on public.receipts;
create trigger trg_receipts_period_lock
  before insert or update on public.receipts
  for each row
  execute function public.enforce_receipt_period_open();

create or replace function public.enforce_invoice_period_open()
returns trigger
language plpgsql
as $$
declare
  old_month text;
  new_month text;
begin
  if tg_op = 'UPDATE' and old.issued_date is not null then
    old_month := to_char(old.issued_date, 'YYYY-MM');
    if public.is_period_closed(old.org_id, old_month) then
      raise exception 'Periode % sudah ditutup dan terkunci; invoice tidak dapat diubah', old_month;
    end if;
  end if;

  if new.issued_date is not null then
    new_month := to_char(new.issued_date, 'YYYY-MM');
    if public.is_period_closed(new.org_id, new_month) then
      raise exception 'Periode % sudah ditutup dan terkunci; invoice tidak dapat disimpan pada periode tersebut', new_month;
    end if;
  end if;

  return new;
end;
$$;

drop trigger if exists trg_invoices_period_lock on public.invoices;
create trigger trg_invoices_period_lock
  before insert or update on public.invoices
  for each row
  execute function public.enforce_invoice_period_open();

create or replace function public.enforce_bank_txn_period_open()
returns trigger
language plpgsql
as $$
declare
  target_org uuid;
  target_month text;
begin
  if tg_op = 'DELETE' then
    target_org := old.org_id;
    target_month := to_char(old.txn_date, 'YYYY-MM');
  else
    target_org := new.org_id;
    target_month := to_char(new.txn_date, 'YYYY-MM');
  end if;

  if target_month is not null and public.is_period_closed(target_org, target_month) then
    raise exception 'Periode % sudah ditutup dan terkunci; mutasi bank tidak dapat diubah', target_month;
  end if;

  if tg_op = 'DELETE' then
    return old;
  end if;
  return new;
end;
$$;

drop trigger if exists trg_bank_txns_period_lock on public.bank_transactions;
create trigger trg_bank_txns_period_lock
  before insert or update or delete on public.bank_transactions
  for each row
  execute function public.enforce_bank_txn_period_open();

create or replace function public.enforce_match_period_open()
returns trigger
language plpgsql
as $$
declare
  target_org uuid;
  target_txn_id uuid;
  target_month text;
begin
  if tg_op = 'DELETE' then
    target_org := old.org_id;
    target_txn_id := old.bank_transaction_id;
  else
    target_org := new.org_id;
    target_txn_id := new.bank_transaction_id;
  end if;

  select to_char(bt.txn_date, 'YYYY-MM')
    into target_month
  from public.bank_transactions bt
  where bt.id = target_txn_id
    and bt.org_id = target_org;

  if target_month is not null and public.is_period_closed(target_org, target_month) then
    raise exception 'Periode % sudah ditutup dan terkunci; rekonsiliasi tidak dapat diubah', target_month;
  end if;

  if tg_op = 'DELETE' then
    return old;
  end if;
  return new;
end;
$$;

drop trigger if exists trg_matches_period_lock on public.matches;
create trigger trg_matches_period_lock
  before insert or update or delete on public.matches
  for each row
  execute function public.enforce_match_period_open();

create or replace function public.enforce_budget_period_open()
returns trigger
language plpgsql
as $$
begin
  if (tg_op = 'UPDATE' or tg_op = 'DELETE') and old.month is not null then
    if public.is_period_closed(old.org_id, old.month) then
      raise exception 'Periode % sudah ditutup dan terkunci; anggaran bulanan tidak dapat diubah', old.month;
    end if;
  end if;

  if (tg_op = 'INSERT' or tg_op = 'UPDATE') and new.month is not null then
    if public.is_period_closed(new.org_id, new.month) then
      raise exception 'Periode % sudah ditutup dan terkunci; anggaran bulanan tidak dapat disimpan', new.month;
    end if;
  end if;

  if tg_op = 'DELETE' then
    return old;
  end if;
  return new;
end;
$$;

drop trigger if exists trg_budgets_period_lock on public.budgets;
create trigger trg_budgets_period_lock
  before insert or update or delete on public.budgets
  for each row
  execute function public.enforce_budget_period_open();
