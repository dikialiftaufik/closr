-- Aktifkan Supabase Realtime untuk tabel public.receipts agar dashboard
-- otomatis memperbarui daftar & antrean saat nota baru masuk atau berubah status.
do $$
begin
  if not exists (
    select 1
    from pg_publication_tables
    where pubname = 'supabase_realtime'
      and schemaname = 'public'
      and tablename = 'receipts'
  ) then
    alter publication supabase_realtime add table public.receipts;
  end if;
end $$;
