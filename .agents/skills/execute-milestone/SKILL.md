---
name: execute-milestone
description: Protokol eksekusi otomatis milestone Closr (M1-M6) di Antigravity dengan delegasi subagent hemat token dan gerbang kualitas minim revisi. Gunakan saat pengguna memerintahkan "kerjakan M1" sampai "kerjakan M6".
---

# Protokol Eksekusi Otomatis Milestone Closr (M1–M6)

Saat pengguna memberi perintah singkat seperti `"kerjakan M1"` (atau M2–M6), jalankan seluruh tahap di bawah secara mandiri sampai siap direview, tanpa menanyakan detail kecil yang sudah terjawab di dokumen proyek.

## 1. Peta Dokumen, *Skill*, & Delegasi per Milestone

Hanya baca dokumen yang tercantum pada milestone berjalan (hemat input token) dan muat maksimal **1–2 *skill*** paling relevan.

| Milestone | Dokumen Wajib Dibaca | *Skill* yang Diprioritaskan (pilih 1–2) | Delegasi `invoke_subagent` (`Model`) |
|---|---|---|---|
| **M1** Proyek, skema, RLS, *login*, `seed` | `docs/PRD.md`, `docs/ARCHITECTURE.md`, `docs/DESIGN.md`, `docs/TESTING.md` | `lean-build`, `security-review` | - Utama (`pro`/`inherit`): skema 17 tabel, migrasi, RLS, auth<br>- `flash_lite`: scaffold `package.json`/config, skrip `seed` sintetis<br>- `flash`: tes isolasi perusahaan A vs B (T-17) |
| **M2** Webhook WhatsApp/Telegram, media, ekstraksi (F1–F3) | `docs/PRD.md`, `docs/ARCHITECTURE.md`, `docs/AI_PIPELINE.md`, `docs/DESIGN.md`, `docs/TESTING.md` | `lean-build`, `verify-and-stop` | - Utama (`inherit`/`pro`): kontrak `channels/`, validasi Zod, prompt `v1`<br>- `flash`: webhook handler, `sharp` pHash, Storage, `@google/genai`, tes T-02/T-10/T-11/T-14 |
| **M3** Audit, tinjauan, jejak audit, anggaran (F4–F7) | `docs/PRD.md`, `docs/AUDIT_RULES.md`, `docs/ARCHITECTURE.md`, `docs/DESIGN.md`, `docs/TESTING.md` | `ui-visual-composition`, `security-review` | - Utama (`pro`/`inherit`): TDD aturan D/M/B/Q + `transition()` + UI `/review`<br>- `flash`: Server Actions, anggaran, `audit_logs`, tes T-01..T-16 |
| **M4** *Invoice*, rekonsiliasi, daftar periksa (F8, F9, F12) | `docs/PRD.md`, `docs/ARCHITECTURE.md`, `docs/DESIGN.md`, `docs/TESTING.md` | `forms-inputs-checkout`, `verify-and-stop` | - Utama (`inherit`): logika pencocokan CSV ±3 hari<br>- `flash`: Papa Parse, UI rekonsiliasi, *invoice*, checklist, tes T-18/T-19 |
| **M5** Laporan & *template* (F10, F11) | `docs/PRD.md`, `docs/AI_PIPELINE.md`, `docs/ARCHITECTURE.md`, `docs/TESTING.md` | `lean-build`, `verify-and-stop` | - Utama (`pro`/`inherit`): *template mapper* & sanitasi formula Excel (`=+-@`)<br>- `flash`: ExcelJS, pratinjau 10 baris, *template* bawaan, tes T-20..T-22 |
| **M6** F13–F15 & data demo | `docs/PRD.md`, `docs/AI_PIPELINE.md`, `docs/DESIGN.md`, `docs/TESTING.md` | `tiny-stepping`, `verify-and-stop` | - `flash`: *voice note*/teks, PDF *invoice*, tutup periode<br>- `flash_lite`: lengkapi data demo sintetis |

> **Aturan Model:** Hanya gunakan keluarga **Neon / Helium / Hydrogen** (via `pro` / `flash` / `flash_lite` / `inherit`). **Jangan gunakan Carbon.**

## 2. Alur Kerja Wajib (Agar Minim Revisi)

1. **Kunci ruang lingkup:** Buat checklist langkah (`update_steps`) khusus deliverable milestone ini. Tolak semua fitur di bagian `Non-Goals` pada `docs/PRD.md`.
2. **Cek API terbaru:** Sebelum mengintegrasikan SDK pihak ketiga (`@google/genai`, `@supabase/supabase-js`, WhatsApp Cloud API, Next.js `after()`), verifikasi API terbaru agar tidak memakai sintaks usang.
3. **TDD untuk logika uang & status:** Tulis unit test terlebih dahulu untuk semua aturan audit, nilai batas, dan `transition()` sebelum implementasi.
4. **Batasi perubahan & jaga arsitektur:**
   - `src/domain/` murni (tanpa impor Next.js, Supabase, atau SDK AI).
   - Semua uang = integer rupiah (`bigint` di DB); waktu = UTC di DB, `Asia/Jakarta` di UI.
   - Semua input eksternal divalidasi dengan Zod.
   - Teks UI & balasan WhatsApp berbahasa Indonesia sesuai `docs/DESIGN.md`.
   - Catat library tambahan atau keputusan baru di `docs/DECISIONS.md`.
5. **Gerbang Verifikasi Wajib (satu kali di akhir milestone sebelum commit & push):**
   - **Tunda semua eksekusi tes (`pnpm lint`, `pnpm typecheck`, `pnpm test`, `pnpm build`, `pnpm check`) selama proses implementasi atau perbaikan di dalam milestone.** Jangan menjalankan tes berulang kali di setiap edit.
   - Jalankan `pnpm check` **satu kali di akhir milestone** tepat sebelum `commit` dan `push`. Jika ada error, perbaiki seluruhnya baru jalankan ulang sampai lolos 100%.
   - Lakukan *self-audit* terhadap tabel **Larangan** di `AGENTS.md`:
     - Tidak ada `UPDATE`/`DELETE` pada `audit_logs`.
     - Tidak ada penghapusan item/nota (gunakan `rejected`).
     - Tidak ada API key/token di kode, tes, atau log; tidak ada rahasia berawalan `NEXT_PUBLIC_`.
     - RLS aktif di semua tabel & bucket; setiap kueri server dengan *secret key* menyertakan `org_id`.
     - Tidak ada LLM yang menentukan bendera/keputusan.
     - Hanya data sintetis.
   - Pastikan **Kriteria terima** milestone di `AGENTS.md` terbukti lewat tes otomatis atau langkah verifikasi konkret.

## 3. Format Laporan Akhir ke Pengguna

Akhiri eksekusi milestone dengan laporan ringkas siap tinjau:
1. **Ringkasan hasil** (apa yang selesai dibangun).
2. **Daftar file utama** (dengan tautan yang bisa diklik).
3. **Bukti verifikasi** (hasil `pnpm check` + status kriteria terima milestone).
4. **Tindakan manual pengguna** (jika ada, mis. mengisi nilai di `.env.local` atau menjalankan `pnpm supabase db push`).
