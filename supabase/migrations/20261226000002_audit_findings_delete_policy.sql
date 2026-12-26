-- Izinkan anggota organisasi menghapus temuan lama pada nota saat audit dihitung ulang
-- (misalnya setelah koreksi data atau persetujuan). Tabel audit_logs tetap immutable.
create policy "audit_findings_delete_member"
  on public.audit_findings for delete
  to authenticated
  using (public.is_org_member(org_id));
